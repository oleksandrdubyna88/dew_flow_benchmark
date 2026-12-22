// The agent-box half of the coai bridge (E10 PR 1, T-EP1): `harness/coai-pipe.mjs` joins stdin and stdout to a unix socket, byte for byte, and ends the right way when either side ends.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import net from 'node:net';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';

const PIPE = fileURLToPath(new URL('../harness/coai-pipe.mjs', import.meta.url));

// Every server and child a test makes is closed in `t.after`, also when the test fails or times out: a handle left open keeps this file's process alive, and the runner then waits for it with no sign of which test it was.

/** A socket server that records what it receives; `onConnection(socket)` decides what it does next. It and its connections end with the test. */
async function server(t, onConnection) {
  const sock = path.join(tmpDir('pipe'), 'p.sock');
  const received = [];
  const open = new Set();
  const srv = net.createServer(s => { open.add(s); s.on('data', d => received.push(d)); onConnection(s); });
  await new Promise(resolve => srv.listen(sock, resolve));
  const close = () => { for (const s of open) s.destroy(); return new Promise(resolve => srv.close(() => resolve())); };
  t.after(close);
  return { sock, received, close };
}

function run(t, sock) {
  const child = spawn(process.execPath, [PIPE, sock], { stdio: ['pipe', 'pipe', 'pipe'] });
  t.after(() => { child.kill('SIGKILL'); });
  const out = { stdout: [], stderr: [] };
  child.stdout.on('data', d => out.stdout.push(d));
  child.stderr.on('data', d => out.stderr.push(d));
  const exited = new Promise(resolve => child.on('close', code => resolve({ code, stdout: Buffer.concat(out.stdout), stderr: Buffer.concat(out.stderr).toString() })));
  return { child, exited };
}

test('Bytes_from_stdin_reach_the_socket_and_bytes_from_the_socket_reach_stdout_unchanged_including_binary_and_a_split_character', { timeout: 20_000 }, async t => {
  const bytes = Buffer.from([0xff, 0x00, 0xc3, 0x28, 0x0a, 0x7b]);
  const srv = await server(t, s => s.write(bytes));
  const { child, exited } = run(t, srv.sock);
  child.stdin.write(bytes.subarray(0, 3));
  child.stdin.end(bytes.subarray(3));
  const r = await exited;
  assert.equal(Buffer.concat(srv.received).equals(bytes), true);
  assert.equal(r.stdout.equals(bytes), true);
  assert.equal(r.code, 0, 'stdin ended first: a clean end');
});

test('When_the_bridge_ends_the_connection_the_pipe_drains_stdout_says_bench_bridge_closed_and_exits_1', { timeout: 20_000 }, async t => {
  const srv = await server(t, s => s.end('last line\n'));
  const { exited } = run(t, srv.sock);
  const r = await exited;
  assert.equal(r.code, 1);
  assert.equal(r.stdout.toString(), 'last line\n', 'what was sent before the end is not lost');
  assert.equal(r.stderr, 'bench bridge closed\n');
});

test('A_socket_that_does_not_exist_gives_one_stderr_line_and_exit_1_and_no_path_is_in_it', { timeout: 20_000 }, async t => {
  const { exited } = run(t, path.join(tmpDir('pipe'), 'missing.sock'));
  const r = await exited;
  assert.equal(r.code, 1);
  assert.match(r.stderr, /^bench bridge: ENOENT\n$/);
});

test('Without_a_socket_argument_it_exits_2_with_a_usage_line', { timeout: 20_000 }, async t => {
  const child = spawn(process.execPath, [PIPE], { stdio: ['pipe', 'pipe', 'pipe'] });
  t.after(() => { child.kill('SIGKILL'); });
  const err = [];
  child.stderr.on('data', d => err.push(d));
  const code = await new Promise(resolve => child.on('close', resolve));
  assert.equal(code, 2);
  assert.match(Buffer.concat(err).toString(), /usage/);
});

test('The_pipe_file_uses_node_builtins_only_because_it_runs_in_the_agent_box', { timeout: 20_000 }, async t => {
  const { readFileSync } = await import('node:fs');
  const imports = [...readFileSync(PIPE, 'utf8').matchAll(/^import .* from '([^']+)'/gm)].map(m => m[1]);
  assert.ok(imports.length > 0);
  assert.ok(imports.every(i => i.startsWith('node:')), imports.join(', '));
});
