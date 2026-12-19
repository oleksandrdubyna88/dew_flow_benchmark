// T-EP8 (E10 PR 2, spec 7 and 8): a PROCESS session launched by the real `launchSession` with `d.startCoai = startCoaiSession`, the process stub CLI in the real agent box, and a stub `coai-mcp` (`coai-stub-mcp.mjs`, db mode) in coai's real box. No vendor, no
// network, no model. Sandbox (skip without bwrap, fail under BENCH_REQUIRE_SANDBOX=1): cases (a), (b), (c) and (e); case (d) is a unit test with a recording process API.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { cellProcesses, endCell, endSurvivors, realProcApi } from '../../minigit-bench/lib/janitor.mjs';
import { launchSession } from '../../minigit-bench/lib/session-launch.mjs';
import { EGRESS_HOSTS } from '../../minigit-bench/lib/egress-hosts.mjs';
import { sseAnswer, sseBody, chunksOf, stubUpstream } from '../../minigit-bench/test/broker-stub.mjs';
import { nodeDir, sleep } from '../../minigit-bench/test/box-helpers.mjs';
import { homeDir, sandboxGate, tmpDir } from '../../minigit-bench/test/helpers.mjs';
import { planFor } from '../../minigit-bench/test/launch-fakes.mjs';
import { copyBinDir, copyScriptPath } from '../lib/coai-copy-box.mjs';
import { loadCoaiPin } from '../lib/coai-pin.mjs';
import { loadCoaiSettings } from '../lib/coai-settings.mjs';
import { coaiCellOf, startCoaiSession, stopCoai } from '../lib/coai-session.mjs';
import { processStubClaude } from '../lib/process-stub-cli.mjs';
import { OPERATOR_HOME, hostGit, sessionWithRepo } from './coai-box-fixture.mjs';
import { LONG } from './coai-real-fixture.mjs';

const STUB_MCP = fileURLToPath(new URL('./coai-stub-mcp.mjs', import.meta.url));
const TEST_DIR = path.dirname(STUB_MCP);
const PIPE = fileURLToPath(new URL('../harness/coai-pipe.mjs', import.meta.url));
const wait = async (done, ms = 60_000) => { for (let waited = 0; waited < ms; waited += 50) { if (done()) return true; await sleep(50); } return done(); };

/** The fake programs of coai's box (no pin is needed with a `command`): a folder and an `agy` script that does nothing. */
function fakePrograms() {
  const dir = homeDir('process-fakes');
  const agyBinary = path.join(dir, 'agy');
  writeFileSync(agyBinary, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  return { coaiMcpDir: dir, agyBinary };
}

/** The calls the stub CLI makes through the pipe: `open`, then a plan review. */
const callsOf = (layout, branch) => JSON.stringify([
  { name: 'open', arguments: { repoPath: layout.work, branch } },
  { name: 'review_plan', arguments: { repoPath: layout.work, branch, planText: LONG } },
]);

/** The held copy command of case (e): the real copy script, unless `HOLD` exists in the copy box's script folder, when it sleeps (the test creates `HOLD` after the first copy). */
const heldCopyCommand = layout => [
  '/usr/bin/sh', '-c', 'if [ -e "$1" ]; then exec /usr/bin/sleep 600; fi; shift; exec "$@"', 'sh', path.join(copyBinDir(layout), 'HOLD'),
  `${nodeDir}/bin/node`, '--max-old-space-size=256', copyScriptPath(layout), layout.files.crepoSpec,
];

/**
 * A process launch: a session with a repository, the stub CLI, the real upstream stub behind the broker, coai's side by `startCoaiSession`. `holdMs` is how long the stub CLI waits after its calls. `coai` varies `plan.coai`; `over` the plan; `hold` makes
 * the copy command hang once the first copy is done. -> everything the cases look at.
 */
async function processLaunch(t, { holdMs = 0, coai = {}, over = {}, signal = undefined, hold = false, calls = true } = {}) {
  const layout = sessionWithRepo();
  const branch = hostGit(layout.work, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim();
  const stub = await stubUpstream(sseAnswer(chunksOf(sseBody(), 3), 20));
  t.after(() => stub.close());
  const harnessSources = { ...planFor(layout).harnessSources, coaiPipe: PIPE };
  const plan = planFor(layout, {
    arm: 'process', hideGh: true, allow: EGRESS_HOSTS.process, operatorHome: OPERATOR_HOME, claudeBinary: processStubClaude(tmpDir('process-stub')), upstream: stub.upstream, harnessSources,
    envExtra: { STUB_HOLD_MS: String(holdMs), ...(calls ? { STUB_MCP_CALLS: callsOf(layout, branch) } : {}) },
    coai: { view: loadCoaiSettings().value, hosts: [], pin: null, login: null, programs: fakePrograms(), command: [`${nodeDir}/bin/node`, STUB_MCP], extraRo: [TEST_DIR], extra: { STUB_MODE: 'db' }, copyCommand: hold ? heldCopyCommand(layout) : undefined, ...coai },
    ...over,
  });
  const startCoai = async args => {
    const started = await startCoaiSession(args);
    if (hold) writeFileSync(path.join(copyBinDir(layout), 'HOLD'), '');
    return started;
  };
  const unhandled = [];
  const onUnhandled = e => unhandled.push(String(e));
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));
  const started = Date.now();
  const run = () => launchSession(plan, { startCoai }, { signal });
  return { layout, plan, branch, unhandled, run, elapsed: () => Date.now() - started };
}

/** Nothing of the session is left: no socket, no copy folder, no process with the agent's cell marker or coai's. */
function assertGone({ layout, plan }) {
  for (const sock of Object.values(layout.sockets)) assert.equal(existsSync(sock), false, `${sock} is left`);
  assert.equal(existsSync(layout.crepo), false, 'crepo/ is left');
  for (const cell of [plan.cellId, coaiCellOf(plan.cellId)]) assert.deepEqual(cellProcesses(cell, realProcApi).pids, [], `a process of ${cell} is left`);
}

const stderrOf = layout => (existsSync(layout.files.stderr) ? readFileSync(layout.files.stderr, 'utf8') : '');
const bridgeLog = layout => (existsSync(layout.files.coaiBridgeLog) ? readFileSync(layout.files.coaiBridgeLog, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []);
const lastRound = file => {
  const db = new DatabaseSync(file, { readOnly: true });
  try { return db.prepare('select stage from rounds order by id desc limit 1').get()?.stage ?? null; } finally { db.close(); }
};

test('T_EP8_a_a_process_session_starts_and_ends_the_init_has_coai_connected_the_review_got_its_answer_through_the_pipe_and_the_bridge_and_meta_has_coai_stop_and_the_copied_db', async t => {
  if (!sandboxGate(t)) return;
  const s = await processLaunch(t);
  const result = await s.run();
  assert.equal(result.ok, true, result.reason);
  const { meta } = result.value;
  assert.deepEqual(JSON.parse(readFileSync(s.layout.files.readback, 'utf8')), { ok: true }, 'the init read-back passed: coai connected, its tools carry the prefix');
  assert.equal(meta.stopped, null);
  assert.match(stderrOf(s.layout), /STUB_MCP_CALL review_plan error=false/, 'the stub CLI got the answer to its review through the pipe and the bridge');
  assert.match(readFileSync(s.layout.files.stream, 'utf8'), /"name":"coai","status":"connected"/);
  assert.ok(meta.coai.stop !== null && typeof meta.coai.stop === 'object', 'meta.coai.stop is the record of the stop');
  assert.equal(meta.coai.db.copied, true);
  assert.equal(lastRound(s.layout.files.coaiDbCopy), 'PlanReview', 'the copied database holds the round');
  const lines = bridgeLog(s.layout);
  assert.ok(lines.some(l => l.kind === 'call' && l.tool === 'open' && l.verdict === 'forwarded'), 'the open call went through the gate');
  assert.ok(lines.some(l => l.kind === 'reply' && l.tool === 'review_plan' && l.verdict === 'forwarded' && l.isError === false), 'the review was answered');
  assertGone(s);
  assert.deepEqual(s.unhandled, []);
});

test('T_EP8_b_after_a_cancel_after_the_wall_and_after_a_start_up_failure_the_bridge_coais_box_the_copy_folder_and_every_process_of_both_cells_are_gone', async t => {
  if (!sandboxGate(t)) return;
  // (1) a cancel, once the stub CLI has made its calls and holds
  const ac = new AbortController();
  const cancelled = await processLaunch(t, { holdMs: 120_000, signal: ac.signal });
  const running = cancelled.run();
  assert.equal(await wait(() => /STUB_MCP_CALL review_plan/.test(stderrOf(cancelled.layout))), true, 'the stub CLI made its calls');
  ac.abort();
  const a = await running;
  assert.equal(a.ok, true, a.reason);
  assert.equal(a.value.meta.stopped, 'cancelled');
  assertGone(cancelled);
  // (2) the wall, with the stub CLI still holding
  const walled = await processLaunch(t, { holdMs: 120_000, over: { wallMs: 9_000 } });
  const b = await walled.run();
  assert.equal(b.ok, true, b.reason);
  assert.equal(b.value.meta.stopped, 'wall');
  assertGone(walled);
  // (3) a missing program: the pin is not in place in an empty home, and no command replaces it
  const missing = await processLaunch(t, { calls: false, over: { operatorHome: homeDir('empty-home') }, coai: { command: null, programs: null, pin: loadCoaiPin().value } });
  const c = await missing.run();
  assert.equal(c.ok, false);
  assert.match(c.reason, /pinned coai-mcp and agy are not in place/);
  assertGone(missing);
  // (4) a first copy that fails
  const noCopy = await processLaunch(t, { calls: false, coai: { copyCommand: ['/usr/bin/sh', '-c', 'exit 3'] } });
  const d = await noCopy.run();
  assert.equal(d.ok, false);
  assert.match(d.reason, /the first copy failed/);
  assertGone(noCopy);
});

test('T_EP8_c_after_a_wall_cut_just_after_a_round_was_written_the_copied_db_holds_that_round_the_raw_folder_holds_the_wal_and_the_source_wal_is_unchanged', async t => {
  if (!sandboxGate(t)) return;
  const s = await processLaunch(t, { holdMs: 120_000, over: { wallMs: 12_000 } });
  const result = await s.run();
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.value.meta.stopped, 'wall');
  assert.equal(result.value.meta.coai.db.copied, true);
  assert.equal(lastRound(s.layout.files.coaiDbCopy), 'PlanReview', 'the copied database holds the round written just before the cut');
  const raw = path.join(s.layout.coaiDb, 'raw');
  assert.equal(existsSync(path.join(raw, 'coai.db-wal')), true, 'raw/ holds the -wal file');
  const walNow = createHash('sha256').update(readFileSync(path.join(s.layout.coai, 'coai.db-wal'))).digest('hex');
  assert.equal(walNow, result.value.meta.coai.db.raw['coai.db-wal'].sha256, 'the source -wal is the one that was copied: the copy did not write it');
  assertGone(s);
});

test('T_EP8_d_the_agents_endCell_and_endSurvivors_signal_no_process_of_the_coai_cell_and_coais_stop_signals_only_its_own', async () => {
  const procs = new Map([['100', 'BENCH_CELL=cell-1'], ['200', 'BENCH_CELL=cell-1-coai'], ['300', 'BENCH_CELL=cell-1-coai']]);
  const signalled = [];
  const killed = [];
  const procApi = {
    pids: () => [...procs.keys()],
    read: (pid, file) => (file === 'environ' ? `${procs.get(pid)}\0` : file === 'cmdline' ? 'node\0' : '1 (node) S 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0'),
    signal: (pid, sig) => signalled.push([pid, sig]),
  };
  const sleepNow = async () => {};
  await endCell({ cellId: 'cell-1', bwrapPid: null, graceMs: 20, killTree: pid => killed.push(String(pid)), procApi, sleep: sleepNow });
  await endSurvivors('cell-1', { killTree: pid => killed.push(String(pid)), procApi, sleep: sleepNow });
  assert.deepEqual([...new Set(signalled.map(([pid]) => pid))], ['100'], 'only the agent\'s own process was signalled');
  assert.deepEqual([...new Set(killed)], ['100']);
  signalled.length = 0;
  killed.length = 0;
  const child = { pid: undefined, stdin: { end: () => signalled.push(['stdin', 'end']) } };
  await stopCoai({ child, cellId: coaiCellOf('cell-1'), exited: Promise.resolve(), d: { endCell, killTree: pid => killed.push(String(pid)), procApi, graceMs: 20, sleep: sleepNow } });
  assert.deepEqual(signalled.filter(([pid]) => pid !== 'stdin').map(([pid]) => pid).sort(), ['200', '300'], 'coai\'s stop signals the two processes of its own cell');
  assert.deepEqual(signalled[0], ['stdin', 'end'], 'its stdin ends first');
  assert.equal(signalled.some(([pid]) => pid === '100'), false, 'and never the agent\'s');
});

test('T_EP8_e_a_wall_cut_during_a_refresh_ends_inside_its_bound_leaves_no_process_and_no_crepo_logs_copy_abort_and_sends_nothing_upstream_for_that_call', async t => {
  if (!sandboxGate(t)) return;
  const s = await processLaunch(t, { holdMs: 0, hold: true, over: { wallMs: 9_000 } });
  const result = await s.run();
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.value.meta.stopped, 'wall');
  assert.ok(s.elapsed() < 90_000, `launchSession returned after ${s.elapsed()} ms`);
  assertGone(s);
  assert.deepEqual(s.unhandled, [], 'no unhandled rejection');
  const lines = bridgeLog(s.layout);
  const aborted = lines.filter(l => l.tool === 'open' && l.rule === 'copy-abort');
  assert.equal(aborted.length, 1, `the open call is logged as copy-abort: ${JSON.stringify(lines).slice(0, 600)}`);
  assert.equal(aborted[0].verdict, 'refused');
  assert.equal(lines.some(l => l.tool === 'open' && l.verdict === 'forwarded'), false, 'nothing for that call went upstream');
  assert.equal(existsSync(path.join(s.layout.coai, 'coai.db')), false, 'nothing went upstream: the stub coai never saw open, so it wrote no database');
  assert.deepEqual(result.value.meta.coai.db, { copied: false, why: 'no coai.db' });
});

test('T_EP8_support_the_process_stub_reports_a_failed_server_and_the_launch_stops_on_the_read_back', async t => {
  if (!sandboxGate(t)) return;
  const s = await processLaunch(t, { calls: false, coai: { command: ['/usr/bin/sh', '-c', 'exit 0'] } });
  const result = await s.run();
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.value.meta.stopped, 'readback');
  assert.equal(result.value.meta.outcome.label, 'void: harness');
  const readback = JSON.parse(readFileSync(s.layout.files.readback, 'utf8'));
  assert.ok(readback.mismatches.some(m => m.field === 'mcp_servers.coai' && m.observed === 'failed'), JSON.stringify(readback));
  assertGone(s);
});

