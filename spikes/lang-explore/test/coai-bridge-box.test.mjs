// T-EP3 (E10 PR 1, sandbox): the bridge from INSIDE a real agent box. The pipe joins the agent's stdio to `net/coai.sock`; the host half answers; a raw client of the socket (no pipe) gets the same checks; and the agent box cannot see `cbox/` or `coai/`.
// Skips with a reason without bwrap; under BENCH_REQUIRE_SANDBOX=1 it fails instead.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { agentBoxArgv } from '../../minigit-bench/lib/sandbox.mjs';
import { boxOptions, envFor, newSession, nodeDir, probeInit } from '../../minigit-bench/test/box-helpers.mjs';
import { sandboxGate } from '../../minigit-bench/test/helpers.mjs';
import { startBridge } from '../lib/coai-bridge.mjs';
import { prepareCoaiDirs } from '../lib/coai-launch.mjs';
import { REPO } from '../lib/paths.mjs';
import { GATE_NAMES, call, stubUpstream } from './coai-bridge-fixture.mjs';

const harness = name => fileURLToPath(new URL(`../harness/${name}`, import.meta.url));
const SOURCES = { boxInit: fileURLToPath(new URL('../../minigit-bench/harness/box-init.mjs', import.meta.url)), coaiGit: harness('coai-git.mjs') };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A session with the pipe installed, a real repository in `box/work`, the coai folders, and the bridge on `net/coai.sock` in front of a stub. */
async function rig() {
  const layout = newSession();
  copyFileSync(harness('coai-pipe.mjs'), layout.files.coaiPipe);
  mkdirSync(layout.work, { recursive: true });
  assert.equal(spawnSync('/usr/bin/git', ['-C', layout.work, 'init', '-q'], { encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL' }).status, 0);
  const dirs = prepareCoaiDirs({ layout, nodeDir, harnessSources: SOURCES });
  assert.equal(dirs.ok, true, dirs.reason);
  const stub = stubUpstream();
  const bridge = await startBridge({ socketPath: layout.sockets.coai, upstream: stub, logPath: layout.files.coaiBridgeLog, work: layout.work, wt: layout.wt });
  return { layout, stub, bridge };
}

/** A command in the agent box, through the real `box-init.mjs`, with stdio pipes: `{ child, lines(), exited }`. */
function inBox(layout, command) {
  const argv = agentBoxArgv({ ...boxOptions(layout), command });
  const child = spawn(argv[0], argv.slice(1), { env: envFor(layout), stdio: ['pipe', 'pipe', 'pipe'] });
  const out = { stdout: '', stderr: '' };
  child.stdout.on('data', d => { out.stdout += d; });
  child.stderr.on('data', d => { out.stderr += d; });
  const exited = new Promise(resolve => child.on('close', (code, signal) => resolve({ code, signal, ...out })));
  return { child, out, exited };
}

const linesOf = text => text.split('\n').filter(Boolean).map(l => JSON.parse(l));
const waitFor = async (check, ms = 15_000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(25)) if (check()) return true; return false; };
const PIPE = layout => [`${nodeDir}/bin/node`, layout.files.coaiPipe, layout.sockets.coai];
const RAW_CLIENT = `const s=require('node:net').connect(process.argv[1]);s.on('data',d=>{process.stdout.write(d);process.exit(0)});s.write(process.argv[2]+'\\n');setTimeout(()=>process.exit(3),10000)`;

test('Through_the_pipe_in_a_real_agent_box_initialize_and_the_filtered_tools_list_arrive_and_stdin_end_ends_the_pipe_with_0', async t => {
  if (!sandboxGate(t)) return;
  const { layout, bridge } = await rig();
  try {
    const run = inBox(layout, PIPE(layout));
    run.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })}\n`);
    run.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })}\n`);
    assert.equal(await waitFor(() => linesOf(run.out.stdout).length >= 2), true, `no answers: ${run.out.stderr}`);
    const [init, list] = linesOf(run.out.stdout);
    assert.equal(init.result.serverInfo.name, 'stub');
    assert.deepEqual(list.result.tools.map(x => x.name).sort(), [...GATE_NAMES].sort());
    run.child.stdin.end();
    const done = await run.exited;
    assert.equal(done.code, 0, done.stderr);
  } finally {
    await bridge.close();
  }
});

test('When_the_bridge_closes_the_client_the_pipe_in_the_box_ends_within_2_s_with_exit_1_and_one_stderr_line', async t => {
  if (!sandboxGate(t)) return;
  const { layout, bridge } = await rig();
  const run = inBox(layout, PIPE(layout));
  run.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })}\n`);
  assert.equal(await waitFor(() => run.out.stdout.includes('"id":1')), true, `the pipe never answered: ${run.out.stderr}`);
  const started = Date.now();
  await bridge.close();
  const done = await Promise.race([run.exited, sleep(2000).then(() => null)]);
  assert.notEqual(done, null, 'the pipe is still running 2 s after the bridge closed the client');
  assert.ok(Date.now() - started < 2000);
  assert.equal(done.code, 1);
  assert.equal(done.stderr, 'bench bridge closed\n');
  run.child.kill('SIGKILL');
});

test('A_call_with_this_repository_as_repoPath_is_refused_with_repo_outside_through_the_pipe_and_by_a_raw_client_of_the_socket', async t => {
  if (!sandboxGate(t)) return;
  const bad = JSON.stringify(call(7, 'status', { repoPath: REPO, branch: 'main' }));
  const refusedAs = reply => { assert.equal(reply.error.code, -32001); assert.equal(reply.error.message, "bench bridge: repo-outside: 'repoPath'"); };
  {
    const { layout, bridge, stub } = await rig();
    const run = inBox(layout, PIPE(layout));
    run.child.stdin.write(`${bad}\n`);
    assert.equal(await waitFor(() => run.out.stdout.includes('\n')), true, run.out.stderr);
    refusedAs(linesOf(run.out.stdout)[0]);
    assert.equal(stub.callsOf('status').length, 0, 'nothing reached coai');
    run.child.stdin.end();
    await run.exited;
    await bridge.close();
  }
  {
    const { layout, bridge, stub } = await rig();
    const run = inBox(layout, [`${nodeDir}/bin/node`, '-e', RAW_CLIENT, layout.sockets.coai, bad]);
    const done = await run.exited;
    assert.equal(done.code, 0, done.stderr);
    refusedAs(linesOf(done.stdout)[0]);
    assert.equal(stub.callsOf('status').length, 0);
    await bridge.close();
  }
});

test('The_agent_box_sees_none_of_the_cbox_the_coai_and_the_crepo_folders_of_its_session', async t => {
  if (!sandboxGate(t)) return;
  const { layout, bridge } = await rig();
  try {
    mkdirSync(layout.crepo, { recursive: true }); // E10 PR 2 (T-EP3): the private copy's folder is never bound in the agent box either
    for (const dir of [layout.cbox, layout.coai, layout.crepo]) {
      assert.equal(existsSync(dir), true, 'the folder is on the host');
      const r = await probeInit(layout, `ls ${dir} >/dev/null 2>&1; echo "ls=$?"`);
      assert.equal(r.out.trim(), 'ls=2', `${path.basename(dir)} is visible in the agent box`);
      const control = await probeInit(layout, `ls ${dir} >/dev/null 2>&1; echo "ls=$?"`, { over: { extraRo: [dir] } });
      assert.equal(control.out.trim(), 'ls=0', 'the probe sees the folder when it is bound (the control)');
    }
  } finally {
    await bridge.close();
  }
});
