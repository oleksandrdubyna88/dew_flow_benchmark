// ONE live pass of the host measurement (E10 PR 1, spec 5 step 2): a session folder with a stub repository, the egress proxy with the given allow list, coai's box with the agy login copy, the bridge, and one plan round through the bridge. THIS CALLS THE VENDOR
// (through the proxy and agy): only `explore.mjs coai-measure --live --quiet-confirmed` runs it, and no unit test does. The result is `{ lines, answered, verdict, model }`: the proxy's log lines, whether a reviewer answered, the verdict string and the model name.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { disposerStack } from '../../minigit-bench/lib/disposers.mjs';
import { egressProxy } from '../../minigit-bench/lib/egress.mjs';
import { endCell, realProcApi } from '../../minigit-bench/lib/janitor.mjs';
import { runBounded } from '../../minigit-bench/lib/run.mjs';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { sessionLayout } from '../../minigit-bench/lib/sandbox.mjs';
import { killTree } from '../../policy-ab-quick/lib/proc.mjs';
import { LineReader, MAX_LINE_BYTES, payloadOf } from './coai-bridge-wire.mjs';
import { startCoaiSession } from './coai-session.mjs';

const GIT_ENV = Object.freeze({ PATH: '/usr/bin:/bin', HOME: '/nonexistent', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'bench', GIT_AUTHOR_EMAIL: 'bench@example.invalid', GIT_COMMITTER_NAME: 'bench', GIT_COMMITTER_EMAIL: 'bench@example.invalid' });
const PLAN_TEXT = '# Plan\n\nAdd a function that returns the sum of two numbers.\nIt has one test.\n';
const REVIEW_TIMEOUT_MS = 15 * 60 * 1000;
const CALL_TIMEOUT_MS = 60 * 1000;
const BRANCH = 'main';

/** A stub repository in `work`: one commit holding a three-line `PLAN.md`. */
async function stubRepository(work) {
  writeFileSync(path.join(work, 'PLAN.md'), PLAN_TEXT);
  for (const args of [['init', '-q', '-b', BRANCH], ['add', 'PLAN.md'], ['commit', '-q', '-m', 'plan']]) {
    const r = await runBounded('/usr/bin/git', ['-C', work, ...args], { env: GIT_ENV, timeoutMs: 30_000 });
    if (!r.ok || r.value.code !== 0) return fail(`the stub repository could not be made (git ${args[0]})`);
  }
  return ok(work);
}

/** A client of the bridge's socket: `call(method, params, timeoutMs)` -> the reply message or `null` on a timeout. */
async function bridgeClient(socketPath) {
  const socket = net.connect(socketPath);
  await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
  const waiting = new Map();
  const reader = new LineReader({ maxBytes: MAX_LINE_BYTES, onOversize: () => {}, onLine: line => { const m = JSON.parse(line); waiting.get(m.id)?.(m); } });
  socket.on('data', d => reader.push(d));
  let next = 0;
  const call = (method, params, timeoutMs = CALL_TIMEOUT_MS) => new Promise(resolve => {
    next += 1;
    const id = next;
    const timer = setTimeout(() => { waiting.delete(id); resolve(null); }, timeoutMs);
    waiting.set(id, m => { clearTimeout(timer); waiting.delete(id); resolve(m); });
    socket.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
  const notify = (method, params = {}) => socket.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  return { call, notify, close: () => socket.destroy() };
}

const verdictOf = payload => [payload?.verdict, payload?.Verdict].find(v => typeof v === 'string') ?? null;
const MODEL_NAME = /^[A-Za-z0-9._-]{1,60}$/;
const parsedLine = line => { try { return JSON.parse(line); } catch { return null; } };

/** The model coai recorded in its `usage.jsonl` for the last agy review that answered (`outcome` "ok"), or null. A name of another shape is not taken. */
export function answeredModel(usageText) {
  const rows = String(usageText).split('\n').map(parsedLine).filter(r => r?.provider === 'antigravity' && r.outcome === 'ok' && MODEL_NAME.test(r.model ?? ''));
  return rows.length > 0 ? rows[rows.length - 1].model : null;
}

const usageOf = layout => { try { return readFileSync(path.join(layout.coai, 'usage.jsonl'), 'utf8'); } catch { return ''; } };

/** The conversation of one pass through the bridge. -> the verdict, `null` when no reply came. */
async function conversation(client, work) {
  const init = await client.call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'bench-measure', version: '1' } });
  if (init === null) return null;
  client.notify('notifications/initialized');
  await client.call('tools/list', {});
  await client.call('tools/call', { name: 'providers', arguments: {} });
  const opened = await client.call('tools/call', { name: 'open', arguments: { repoPath: work, branch: BRANCH } });
  const reply = opened === null ? null : await client.call('tools/call', { name: 'review_plan', arguments: { repoPath: work, branch: BRANCH, planText: PLAN_TEXT } }, REVIEW_TIMEOUT_MS);
  return verdictOf(payloadOf(reply?.result));
}

/** The session folder of one pass: layout and stub repository (a repository with a real `.git`, which the first copy needs). */
export async function prepareSession({ runDir, k }) {
  const made = sessionLayout(runDir, `p${k}`);
  if (!made.ok) return made;
  const layout = made.value;
  mkdirSync(layout.work, { recursive: true });
  const repo = await stubRepository(layout.work);
  return repo.ok ? ok(layout) : repo;
}

/** The pass proper, with everything started: one conversation through the bridge, and a small record of it (no text of a reply). */
async function runConversation({ layout, allow, lines }) {
  const client = await bridgeClient(layout.sockets.coai);
  try {
    const verdict = await conversation(client, layout.work);
    const model = answeredModel(usageOf(layout));
    writeFileSync(path.join(layout.dir, 'pass.json'), `${JSON.stringify({ allow, verdict, refused: lines.filter(l => l.verdict === 'refused').length }, null, 2)}\n`, { mode: 0o600 });
    return ok({ lines, answered: verdict !== null && verdict !== 'not_reviewed', verdict, model });
  } finally {
    client.close();
  }
}

/** The small plan of one pass for `startCoaiSession` (spec 4): the folders, the cell, the home, and coai's part: the settings view, the allow list, the pin and the agy login. */
export const passPlan = ({ layout, home, nodeDir, pin, view, allow }) => ({ layout, cellId: `measure-${layout.rid}`, nodeDir, operatorHome: home, coai: { view, hosts: allow, pin, login: 'agy' } });

/** The launch's dependencies for coai's side; the proxy also hands its lines to `lines`, which the measurement reads. */
const passDeps = lines => ({ egressProxy: options => egressProxy({ ...options, log: line => { lines.push(line); options.log(line); } }), endCell, killTree, procApi: realProcApi });

/**
 * Make the `runPass` seam of `measureHosts` for one measurement run: `{ home, nodeDir, pin, view, runDir }` (`view` = `loadCoaiSettings()`). Each pass is its own session folder `<runDir>/p<k>`; coai's side is started by `startCoaiSession`
 * (the road the launch uses: the copy, the proxy, the box, the bridge) and everything it started is stopped before this returns, an error included. -> `ok({ lines, answered, verdict, model })` or `fail(sentence)`.
 */
export const livePass = ({ home, nodeDir, pin, view, runDir }) => async ({ allow, k }) => {
  const session = await prepareSession({ runDir, k });
  if (!session.ok) return session;
  const lines = [];
  const stack = disposerStack();
  try {
    await startCoaiSession({ plan: passPlan({ layout: session.value, home, nodeDir, pin, view, allow }), stack, d: passDeps(lines) });
    return await runConversation({ layout: session.value, allow, lines });
  } catch (e) {
    return fail(e.message);
  } finally {
    for (const f of await stack.run()) process.stderr.write(`coai-measure: stopping ${f.name} failed: ${f.error}\n`);
  }
};
