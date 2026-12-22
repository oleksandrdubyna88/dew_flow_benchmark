// The process-arm stub `claude` (E10 PR 2 fix round): both children it starts (the MCP server of `--mcp-config`, the base stub) go through the shared launcher (`spawnTracked`, a byte copy of `policy-ab-quick/lib/proc.mjs` carried inside the stub's one file) with a timeout, so a child that hangs, or one
// that ignores the end of its stdin, is killed with its whole process tree and never outlives the stub.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';
import { processStubClaude } from '../lib/process-stub-cli.mjs';

const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } };
const sleepMs = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async (check, ms = 5000) => { for (let t = 0; t < ms && !check(); t += 25) await sleepMs(25); return check(); };

/** The stub as a child with a bound of its own (the test's: a stub that hangs is killed and reported, never waited for). -> `{ code, signal, hung }`. */
function runStub(dir, { env, limitMs = 15_000 }) {
  const stub = processStubClaude(dir);
  return new Promise(resolve => {
    const child = spawn(process.execPath, [stub, '--tools', 'Read', '--mcp-config', path.join(dir, 'mcp.json')], { env: { PATH: '/usr/bin:/bin', ...env }, stdio: ['ignore', 'ignore', 'ignore'] });
    const timer = setTimeout(() => { child.kill('SIGKILL'); resolve({ code: null, signal: 'SIGKILL', hung: true }); }, limitMs);
    child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, hung: false }); });
  });
}

/** An MCP server that never answers and ignores the end of its stdin; it writes its pid first. */
function stubbornServer(dir) {
  const script = path.join(dir, 'stubborn.cjs');
  writeFileSync(script, `require('node:fs').writeFileSync(${JSON.stringify(path.join(dir, 'server.pid'))}, String(process.pid));\nprocess.stdin.resume();\nsetInterval(() => {}, 1000);\n`);
  writeFileSync(path.join(dir, 'mcp.json'), JSON.stringify({ mcpServers: { coai: { command: process.execPath, args: [script] } } }));
  return path.join(dir, 'server.pid');
}

test('an_mcp_server_that_ignores_the_end_of_its_stdin_does_not_outlive_the_stub', async () => {
  const dir = tmpDir('stub-mcp');
  const pidFile = stubbornServer(dir);
  const ran = await runStub(dir, { env: { STUB_MCP_TIMEOUT_MS: '300', ANTHROPIC_BASE_URL: 'http://127.0.0.1:9', STUB_BASE_TIMEOUT_MS: '3000' } });
  assert.equal(ran.hung, false, 'the stub ended by itself');
  assert.equal(existsSync(pidFile), true, 'the server started');
  const pid = Number(readFileSync(pidFile, 'utf8'));
  try {
    assert.equal(await until(() => !alive(pid)), true, 'the server of the stub is still running after the stub ended');
  } finally {
    if (alive(pid)) process.kill(pid, 'SIGKILL');
  }
});

test('a_base_stub_that_never_gets_an_answer_is_killed_at_the_bound_and_the_stub_ends_with_a_failure', async () => {
  const dir = tmpDir('stub-base');
  writeFileSync(path.join(dir, 'mcp.json'), JSON.stringify({ mcpServers: {} }));
  const sockets = new Set();
  const hang = net.createServer(socket => { sockets.add(socket); socket.on('data', () => {}); socket.on('close', () => sockets.delete(socket)); socket.on('error', () => {}); });
  await new Promise(resolve => hang.listen(0, '127.0.0.1', resolve));
  try {
    const env = { ANTHROPIC_BASE_URL: `http://127.0.0.1:${hang.address().port}`, CLAUDE_CODE_OAUTH_TOKEN: 'x', CLAUDE_CONFIG_DIR: dir, OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:9', STUB_BASE_TIMEOUT_MS: '500' };
    const ran = await runStub(dir, { env, limitMs: 10_000 });
    assert.equal(ran.hung, false, 'the stub waited for a base stub that never answers');
    assert.notEqual(ran.code, 0, 'the stub reports the failure');
    assert.equal(await until(() => sockets.size === 0), true, 'the base stub is gone: its connection to the broker is closed');
  } finally {
    for (const s of sockets) s.destroy();
    await new Promise(resolve => hang.close(resolve));
  }
});
