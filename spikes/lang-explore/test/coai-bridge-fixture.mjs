// Shared builders of the bridge tests (E10 PR 1): a session folder with a work repository and `wt`, a stub `coai-mcp` that speaks the shape of coai's answers, and a line client of the bridge's socket.
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { isReservedId } from '../lib/coai-bridge-policy.mjs';
import { layoutPaths } from '../../minigit-bench/lib/sandbox.mjs';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';

export const ALL_TOOLS = ['providers', 'open', 'review_plan', 'review_code', 'review_document', 'review_feature', 'resolve', 'status', 'ask_human', 'cons_close', 'cons', 'consask', 'roles'];
export const GATE_NAMES = ['providers', 'open', 'review_plan', 'review_code', 'review_document', 'resolve', 'status', 'cons', 'cons_close', 'consask'];

/** A session folder under a short temp path (a unix socket path is short): the layout, `box/work` with a real `.git` folder, `box/wt`, and the log file name. */
export function sessionFolder() {
  const root = tmpDir('bridge');
  const layout = layoutPaths(root, 's1');
  mkdirSync(path.join(layout.work, '.git'), { recursive: true });
  mkdirSync(layout.wt, { recursive: true });
  mkdirSync(layout.net, { recursive: true });
  return { layout, root, log: path.join(root, 'bridge.ndjson'), socket: path.join(root, 'b.sock') };
}

/** A worktree of the session's repository under `wt`: a folder whose `.git` is the file git writes (`gitdir: <work>/.git/worktrees/<id>`). */
export function addWorktree(layout, name = 'wt1') {
  const dir = path.join(layout.wt, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, '.git'), `gitdir: ${layout.work}/.git/worktrees/${name}\n`);
  return dir;
}

export const link = (target, at) => symlinkSync(target, at);

const text = obj => ({ content: [{ type: 'text', text: JSON.stringify(obj) }] });

/**
 * A stub of `coai-mcp` behind the bridge's `upstream` seam. It answers `initialize`, `tools/list` (all thirteen tools) and `tools/call`: `status` gives the session's rounds, a review adds one round (unless `addRound` is false),
 * every other tool an empty text. `noSession` is what `status` says before any session: an error answer (the default), a clean answer that says there is no session yet (`'clean'`), or text that is no JSON object (`'garbage'`). `hold` keeps a request unanswered until `release()`; `sent` is every line the bridge sent, in order.
 */
export function stubUpstream({ addRound = true, answerStatus = true, noSession = 'error' } = {}) {
  const lineCbs = [];
  const closeCbs = [];
  const stub = { sent: [], rounds: [], held: [], hold: new Set(), sessionId: 'sess-1' };
  const NO_SESSION = {
    error: { isError: true, content: [{ type: 'text', text: 'no session' }] },
    clean: text({ sessionId: null, stage: null, rounds: [] }),
    garbage: { content: [{ type: 'text', text: 'there is no session yet' }] },
  };
  const emit = o => setImmediate(() => lineCbs.forEach(cb => cb(typeof o === 'string' ? o : JSON.stringify(o))));
  const answer = msg => {
    if (msg.method === 'initialize') return emit({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'stub', version: '0' } } });
    if (msg.method === 'tools/list') return emit({ jsonrpc: '2.0', id: msg.id, result: { tools: ALL_TOOLS.map(name => ({ name, inputSchema: { type: 'object' } })), nextCursor: null } });
    if (msg.method !== 'tools/call') return emit({ jsonrpc: '2.0', id: msg.id, result: {} });
    const { name } = msg.params;
    if (name === 'status') return answerStatus && emit({ jsonrpc: '2.0', id: msg.id, result: stub.rounds.length === 0 && !stub.opened ? NO_SESSION[noSession] : text({ sessionId: stub.sessionId, stage: 'plan', rounds: stub.rounds }) });
    if (name === 'open') { stub.opened = true; return emit({ jsonrpc: '2.0', id: msg.id, result: text({ sessionId: stub.sessionId, stage: 'plan', rounds: stub.rounds }) }); }
    if (name.startsWith('review_') && addRound) stub.rounds.push({ stage: name === 'review_code' ? 'code' : 'plan', number: stub.rounds.length + 1, verdict: 'proceed', status: 'complete' });
    return emit({ jsonrpc: '2.0', id: msg.id, result: text({ findings: [], verdict: 'proceed' }) });
  };
  stub.send = line => {
    stub.sent.push(line);
    const msg = JSON.parse(line);
    if (msg.id === undefined) return;
    if (stub.hold.has(msg.params?.name) && !isReservedId(msg.id)) { stub.held.push(msg); return; }
    answer(msg);
  };
  stub.release = () => { for (const msg of stub.held.splice(0)) answer(msg); };
  stub.onLine = cb => lineCbs.push(cb);
  stub.onClose = cb => closeCbs.push(cb);
  stub.emit = emit;
  stub.close = () => closeCbs.forEach(cb => cb());
  stub.callsOf = name => stub.sent.map(l => JSON.parse(l)).filter(m => m.method === 'tools/call' && m.params.name === name && !isReservedId(m.id));
  return stub;
}

/** A line client of the bridge's socket: `send(object | string)`, `next()` the next line parsed (rejects after `timeoutMs`), `all` every line received, `closed` a promise. */
export async function lineClient(socketPath, { timeoutMs = 3000 } = {}) {
  const socket = net.connect(socketPath);
  await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
  const queue = [];
  const waiters = [];
  const all = [];
  let buf = '';
  socket.on('data', d => {
    buf += d;
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      all.push(line);
      const w = waiters.shift();
      if (w) w(line); else queue.push(line);
    }
  });
  const closed = new Promise(resolve => socket.on('close', resolve));
  socket.on('error', () => {});
  const next = () => new Promise((resolve, reject) => {
    if (queue.length > 0) return resolve(JSON.parse(queue.shift()));
    const timer = setTimeout(() => reject(new Error('no line from the bridge in time')), timeoutMs);
    return waiters.push(line => { clearTimeout(timer); resolve(JSON.parse(line)); });
  });
  const send = o => socket.write(`${typeof o === 'string' ? o : JSON.stringify(o)}\n`);
  return { socket, send, next, all, closed, end: () => socket.end() };
}

export const call = (id, name, args, extra = {}) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args, ...extra } });
