// ONE live pass of the host measurement (E10 PR 1, spec 5 step 2): a session folder with a stub repository, the egress proxy with the given allow list, coai's box with the agy login copy, the bridge, and one plan round through the bridge. THIS CALLS THE VENDOR
// (through the proxy and agy): only `explore.mjs coai-measure --live --quiet-confirmed` runs it, and no unit test does. The result is `{ lines, answered, verdict, model }`: the proxy's log lines, whether a reviewer answered, the verdict string and the model name.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { egressProxy } from '../../minigit-bench/lib/egress.mjs';
import { runBounded } from '../../minigit-bench/lib/run.mjs';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { sessionLayout } from '../../minigit-bench/lib/sandbox.mjs';
import { startBridge } from './coai-bridge.mjs';
import { LineReader, MAX_LINE_BYTES, payloadOf } from './coai-bridge-wire.mjs';
import { stageAgyLogin } from './coai-login.mjs';
import { prepareCoaiDirs, startCoaiBox } from './coai-launch.mjs';
import { writeCoaiSettings } from './coai-settings.mjs';

const HARNESS = { boxInit: fileURLToPath(new URL('../../minigit-bench/harness/box-init.mjs', import.meta.url)), coaiGit: fileURLToPath(new URL('../harness/coai-git.mjs', import.meta.url)) };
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

async function startAll({ layout, home, nodeDir, pin, allow, lines }) {
  const login = stageAgyLogin({ operatorHome: home });
  if (!login.ok) return login;
  const proxy = await egressProxy({ socketPath: layout.sockets.coaiProxy, allow, log: line => { lines.push(line); appendFileSync(layout.files.coaiEgressLog, `${JSON.stringify(line)}\n`, { mode: 0o600 }); } });
  const box = startCoaiBox({ layout, operatorHome: home, nodeDir, pin, login: login.value, cellId: `measure-${layout.rid}` });
  if (!box.ok) { await proxy.close(); return box; }
  const bridge = await startBridge({ socketPath: layout.sockets.coai, upstream: box.value.upstream, logPath: layout.files.coaiBridgeLog, work: layout.work, wt: layout.wt });
  return ok({ proxy, box: box.value, bridge });
}

/** The session folder of one pass: layout and stub repository (coai's folders need the repository's `.git/config`). */
async function prepareSession({ runDir, k }) {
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

/** The session of one pass, ready, in this order: folder and repository, coai's folders, then the settings snapshot inside `coai/`. */
export async function readySession({ runDir, k, view, nodeDir }) {
  const session = await prepareSession({ runDir, k });
  if (!session.ok) return session;
  const dirs = prepareCoaiDirs({ layout: session.value, nodeDir, harnessSources: HARNESS });
  if (!dirs.ok) return dirs;
  const written = writeCoaiSettings({ layout: session.value, view });
  return written.ok ? ok(session.value) : written;
}

/**
 * Make the `runPass` seam of `measureHosts` for one measurement run: `{ home, nodeDir, pin, view, runDir }` (`view` = `loadCoaiSettings()`). Each pass is its own session folder `<runDir>/p<k>`; everything it started is stopped
 * before it returns, an error included. -> `ok({ lines, answered, verdict, model })` or `fail(sentence)`.
 */
export const livePass = ({ home, nodeDir, pin, view, runDir }) => async ({ allow, k }) => {
  const ready = await readySession({ runDir, k, view, nodeDir });
  if (!ready.ok) return ready;
  const lines = [];
  const started = await startAll({ layout: ready.value, home, nodeDir, pin, allow, lines });
  if (!started.ok) return started;
  try {
    return await runConversation({ layout: ready.value, allow, lines });
  } finally {
    await started.value.bridge.close();
    await started.value.box.stop();
    await started.value.proxy.close();
  }
};
