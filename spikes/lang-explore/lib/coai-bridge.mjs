// The host half of the coai bridge (E10 PR 1, spec 4; EP-D5): a unix socket `net/coai.sock` that ONE client (the agent box's `coai-pipe.mjs`) connects to, and `coai-mcp`'s stdio behind it. Every line from the client is checked
// by `coai-bridge-policy.mjs` before coai sees a byte; a refusal is a JSON-RPC error that names the rule and never an argument's value. The check runs HERE, in the host process, because the agent has Bash and can reach the socket without the pipe.
//
// What the log `coai-bridge.ndjson` holds (spec 4.4): names, hashes, ids, times and the session and round ids of coai's own `status` answers; never an argument value and never a reply text. coai's replies carry neither a session id nor a round
// number (spec F1), so around each review call the bridge sends its own `status` calls (ids `bench-bridge/<n>`, never shown to the client) and ties the call to the ONE round that appeared. Reviews of one key are forwarded one at a time.
import { appendFileSync, chmodSync, rmSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { BRIDGE_ID_PREFIX, NAME_SHAPE, REAL_FS, REFRESH_TOOLS, REVIEW_TOOLS, checkMessage, filterToolsList, isReservedId, roundKeyOf, statusArgsOf } from './coai-bridge-policy.mjs';
import { Gate, ruleOfRefresh, sentenceOf, worktreeMissing } from './coai-bridge-gate.mjs';
import { LineReader, MAX_LINE_BYTES, argsSha256, isErrorAnswer, newRounds, refusalMessage, rpcError, sessionOf, statusKind, toolUseIdOf } from './coai-bridge-wire.mjs';

export const STATUS_TIMEOUT_MS = 30_000;
export const GATE_HOLD_MS = 30 * 60_000;
const UPSTREAM_MAX_LINE_BYTES = 64 * 1024 * 1024;

const FIELDS = ['t', 'seq', 'kind', 'id', 'method', 'tool', 'verdict', 'rule', 'arg', 'argNames', 'argsSha256', 'toolUseId', 'ms', 'isError', 'sessionId', 'round', 'rounds'];
const idOf = id => (typeof id === 'string' || typeof id === 'number' ? id : null);
const keyOfId = id => JSON.stringify(id);
const parseLine = text => {
  try {
    return JSON.parse(text);
  } catch (e) {
    return undefined;
  }
};

/** An upstream made of a child process: `{ send(line), onLine(cb), onClose(cb) }` over its stdin and stdout (lines of one JSON object each). A line over 64 MiB, or the end of its stdout, closes it. */
class ChildUpstream {
  #lineCbs = [];
  #closeCbs = [];
  #closed = false;

  constructor(child) {
    this.child = child;
    const reader = new LineReader({ maxBytes: UPSTREAM_MAX_LINE_BYTES, onLine: text => this.#lineCbs.forEach(cb => cb(text)), onOversize: () => this.#close() });
    child.stdout.on('data', chunk => reader.push(chunk));
    child.stdout.on('end', () => this.#close());
    child.stdout.on('close', () => this.#close());
    child.stdin.on('error', () => {});
  }

  send(line) {
    if (!this.#closed && !this.child.stdin.destroyed) this.child.stdin.write(`${line}\n`);
  }

  onLine(cb) {
    this.#lineCbs.push(cb);
  }

  onClose(cb) {
    this.#closeCbs.push(cb);
  }

  #close() {
    if (this.#closed) return;
    this.#closed = true;
    for (const cb of this.#closeCbs) cb();
  }
}

export const upstreamOfChild = child => new ChildUpstream(child);

const realpathOrNull = (fs, p) => {
  try {
    return fs.realpathSync(p);
  } catch (e) {
    return null;
  }
};
const isObj = v => v !== null && typeof v === 'object';
const safeName = v => (typeof v === 'string' ? (NAME_SHAPE.test(v) ? v : '<odd name>') : null);
const toolArgs = msg => (msg?.method === 'tools/call' && isObj(msg.params?.arguments) ? msg.params.arguments : null);
const SESSION_TOOLS = Object.freeze(['open', 'status']);
const kindOf = (method, tool) => (REVIEW_TOOLS.includes(tool) ? 'review' : SESSION_TOOLS.includes(tool) ? 'session' : method === 'tools/list' ? 'list' : 'plain');

/** The names, hashes and ids of one client message that go into a `call` line: never a value. */
function callFacts(msg) {
  const args = toolArgs(msg);
  return {
    id: idOf(msg?.id), method: safeName(msg?.method), tool: msg?.method === 'tools/call' ? safeName(msg.params?.name) : null,
    argNames: args === null ? null : Object.keys(args).map(safeName).sort(), argsSha256: args === null ? null : argsSha256(args), toolUseId: toolUseIdOf(msg?.params),
  };
}

const anyTimedOut = (...statuses) => statuses.some(x => x.timedOut);
const sessionMoved = (before, after) => { const ids = [before.session, after.session].filter(x => x !== null).map(x => x.sessionId); return ids.length === 2 && ids[0] !== ids[1]; };

/** Why the new round of a review cannot be named, or null. Only a `status` before the review that is a session or a clean "no session yet" says which rounds were there, and only the same session in both can have a new round. */
function distrustOf(before, after) {
  if (anyTimedOut(before, after)) return 'status-timeout';
  if (before.kind === 'untrusted') return 'status-untrusted';
  return sessionMoved(before, after) ? 'status-session-changed' : null;
}

const sessionIdOf = (before, after) => after.session?.sessionId ?? before.session?.sessionId ?? null;

/** The ids a review's reply line carries, from the `status` answers before and after it (spec 4.5): the ONE new round, else `round: null` and the list of the new ones (no list when the answers cannot say which rounds are new: then `rule` says why). */
function reviewFacts(before, after) {
  const rule = distrustOf(before, after);
  const fresh = rule === null ? newRounds(before.session, after.session) : [];
  return { sessionId: sessionIdOf(before, after), round: fresh.length === 1 ? fresh[0] : null, rounds: fresh.length > 1 ? fresh : null, rule };
}

class Bridge {
  #client = null;
  #pending = new Map();
  #internal = new Map();
  #queues = new Map();
  #seq = 0;
  #statusN = 0;
  #upstreamClosed = false;
  #closing = false;
  #refreshing = null;

  constructor({ socketPath, upstream, logPath, work, wt, now = Date.now, fs = REAL_FS, statusTimeoutMs = STATUS_TIMEOUT_MS, refresh = null, gateHoldMs = GATE_HOLD_MS }) {
    this.socketPath = socketPath;
    this.upstream = upstream;
    this.logPath = logPath;
    this.ctx = { work, wt, fs };
    this.now = now;
    this.statusTimeoutMs = statusTimeoutMs;
    this.refresh = refresh;
    this.abort = new AbortController();
    this.gate = refresh === null ? null : new Gate({ holdMs: gateHoldMs, onHold: info => this.#log({ kind: 'gate', id: info.id, tool: info.tool, verdict: 'answered', rule: 'gate-timeout' }), onError: e => this.#log({ kind: 'reply', verdict: 'answered', rule: `bridge-error:${e?.code ?? 'error'}` }) });
    upstream.onLine(text => this.#onUpstreamLine(text));
    upstream.onClose(() => this.#onUpstreamClosed());
  }

  async listen() {
    rmSync(this.socketPath, { force: true });
    this.server = net.createServer(socket => this.#onConnection(socket));
    await new Promise((resolve, reject) => { this.server.once('error', reject); this.server.listen(this.socketPath, resolve); });
    chmodSync(this.socketPath, 0o600);
  }

  /** Take no new line, abort the refresh (its `signal`), drop the calls that wait in the queue, AWAIT the refresh in flight (it ends as `copy-abort`: a log line, nothing upstream), then close the socket (spec 6 step 8). Returns only then. */
  async close() {
    this.#closing = true;
    this.gate?.close();
    this.abort.abort();
    await this.#refreshing;
    this.#client?.destroy();
    await new Promise(resolve => this.server.close(resolve));
    rmSync(this.socketPath, { force: true });
  }

  /** One line of the log: the fields of the spec, `null` where one does not apply. Nothing but names, hashes, ids and numbers is ever passed in. */
  #log(fields) {
    const record = Object.fromEntries(FIELDS.map(k => [k, null]));
    Object.assign(record, fields, { t: new Date(this.now()).toISOString(), seq: this.#seq });
    this.#seq += 1;
    appendFileSync(this.logPath, `${JSON.stringify(record)}\n`);
  }

  #toClient(line) {
    if (this.#client !== null && !this.#client.destroyed) this.#client.write(`${line}\n`);
  }

  #onConnection(socket) {
    if (this.#client !== null) {
      this.#log({ kind: 'client', verdict: 'refused', rule: 'second-client' });
      socket.on('error', () => {}); // a second client that is gone before it reads the refusal is nothing to the first
      socket.end(`${rpcError(null, -32001, refusalMessage('second-client'))}\n`);
      return;
    }
    this.#client = socket;
    this.#log({ kind: 'client', verdict: 'answered', rule: 'connect' });
    const reader = new LineReader({ maxBytes: MAX_LINE_BYTES, onLine: text => this.#onClientLine(text), onOversize: () => this.#oversized() });
    socket.on('data', chunk => reader.push(chunk));
    socket.on('error', () => {});
    socket.on('close', () => this.#onClientClosed(socket));
  }

  #onClientClosed(socket) {
    if (this.#client !== socket) return;
    this.#client = null;
    this.#log({ kind: 'client', verdict: 'answered', rule: 'close' });
  }

  #oversized() {
    this.#log({ kind: 'malformed', verdict: 'refused', rule: 'oversized' });
    this.#toClient(rpcError(null, -32600, refusalMessage('oversized')));
  }

  #onClientLine(text) {
    if (this.#closing) return;
    const msg = parseLine(text);
    if (msg === undefined) {
      this.#log({ kind: 'malformed', verdict: 'refused', rule: 'not-json' });
      this.#toClient(rpcError(null, -32700, 'bench bridge: not-json'));
      return;
    }
    this.#decide(msg, text);
  }

  #decide(msg, text) {
    const verdict = checkMessage(msg, this.ctx);
    if (verdict.action === 'refuse') return this.#refused(msg, verdict);
    if (verdict.action === 'drop') return this.#dropped(msg, verdict);
    if (this.#upstreamClosed) return this.#refused(msg, { rule: 'upstream-closed', code: -32001, arg: null, method: verdict.method });
    return this.#forward(msg, text, verdict);
  }

  #refused(msg, verdict) {
    this.#log({ kind: 'call', ...callFacts(msg), verdict: 'refused', rule: verdict.rule, arg: verdict.arg });
    if (msg?.id !== undefined || verdict.rule === 'invalid-request') this.#toClient(rpcError(idOf(msg?.id), verdict.code, refusalMessage(verdict.rule, verdict.arg)));
  }

  #dropped(msg, verdict) {
    this.#log({ kind: verdict.rule === 'client-response' ? 'client-response' : 'call', ...callFacts(msg), verdict: 'dropped', rule: verdict.rule });
  }

  #forward(msg, text, verdict) {
    if (msg.id === undefined) return this.#forwardNow(msg, text, verdict, null);
    const kind = kindOf(msg.method, verdict.tool);
    const entry = { id: msg.id, method: msg.method, tool: verdict.tool, t0: this.now(), kind, args: msg.params?.arguments, anchor: verdict.anchor, waiter: null, release: null };
    this.#pending.set(keyOfId(msg.id), entry);
    if (this.gate !== null && REFRESH_TOOLS.includes(verdict.tool)) return this.#enqueueGated(msg, text, verdict, entry);
    if (kind === 'review') return this.#enqueue(roundKeyOf(verdict.tool, entry.args, verdict.anchor), () => this.#forwardReview(msg, text, verdict, entry));
    return this.#forwardNow(msg, text, verdict, entry);
  }

  #forwardNow(msg, text, verdict) {
    this.#log({ kind: 'call', ...callFacts(msg), verdict: 'forwarded' });
    this.upstream.send(text);
  }

  /** A checked call of a refreshing tool joins the ONE queue of the session (spec 6 step 2). */
  #enqueueGated(msg, text, verdict, entry) {
    return this.gate.run({ info: { id: idOf(msg.id), tool: verdict.tool }, step: () => this.#gatedStep(msg, text, verdict, entry), skip: () => this.#skipped(msg) });
  }

  /** At its turn: refresh the copy, then PR 1's steps (a review: `status`, the forward, the reply, `status`; any other call: the forward and the reply). */
  async #gatedStep(msg, text, verdict, entry) {
    const phase = this.#refreshPhase(msg, verdict);
    this.#refreshing = phase;
    const proceed = await phase;
    this.#refreshing = null;
    if (!proceed || this.#closing || this.#upstreamClosed) return;
    if (entry.kind === 'review') return this.#forwardReview(msg, text, verdict, entry);
    const answered = new Promise(resolve => { entry.release = resolve; });
    this.#forwardNow(msg, text, verdict);
    return answered;
  }

  /** The refresh and what a failure does (spec 6 step 3): the call is logged `refused` with the rule, the client gets `-32001` (but not for `copy-abort`: the session is ending), nothing goes upstream. -> whether the call goes on. */
  async #refreshPhase(msg, verdict) {
    const answer = await this.#callRefresh(msg, verdict);
    const rule = ruleOfRefresh(answer) ?? (this.#worktreeGone(verdict, answer.value) ? 'copy-shape' : null);
    if (rule === null) return true;
    this.#pending.delete(keyOfId(msg.id));
    this.#log({ kind: 'call', ...callFacts(msg), verdict: 'refused', rule, arg: 'repoPath' });
    if (rule !== 'copy-abort') this.#toClient(rpcError(idOf(msg.id), -32001, refusalMessage(rule, 'repoPath', sentenceOf(rule, answer?.bound))));
    return false;
  }

  /** The caller's `refresh({ tool, id, signal })`; a throw or a rejection is `copy-error`, never a crash. */
  async #callRefresh(msg, verdict) {
    try {
      return await this.refresh({ tool: verdict.tool, id: idOf(msg.id), signal: this.abort.signal });
    } catch (e) {
      return { ok: false, reason: 'copy-error' };
    }
  }

  #worktreeGone(verdict, value) {
    const real = realpathOrNull(this.ctx.fs, this.ctx.wt);
    return worktreeMissing({ anchor: verdict.anchor, realWt: real, names: value?.worktrees });
  }

  /** A call that waited when the bridge closed: dropped, logged `copy-abort`, no answer. */
  #skipped(msg) {
    this.#pending.delete(keyOfId(msg.id));
    this.#log({ kind: 'call', ...callFacts(msg), verdict: 'refused', rule: 'copy-abort' });
  }

  /** Serialise the review calls of one key: the next starts when the previous one has been answered. A failure of a step is logged and never stops the chain. */
  #enqueue(key, step) {
    const run = (this.#queues.get(key) ?? Promise.resolve()).then(step).catch(e => this.#log({ kind: 'reply', verdict: 'answered', rule: `bridge-error:${e?.code ?? 'error'}` }));
    this.#queues.set(key, run);
    run.then(() => { if (this.#queues.get(key) === run) this.#queues.delete(key); });
    return run;
  }

  async #forwardReview(msg, text, verdict, entry) {
    if (this.#upstreamClosed) return;
    const statusArgs = statusArgsOf(verdict.tool, entry.args);
    const before = await this.#statusOf(statusArgs);
    if (this.#upstreamClosed) return;
    const answered = new Promise(resolve => { entry.waiter = resolve; });
    this.#forwardNow(msg, text, verdict);
    const reply = await answered;
    if (reply === null) return;
    const after = await this.#statusOf(statusArgs);
    this.#finishReview(entry, reply, before, after);
  }

  /** The reply line of a review, logged with the ids the two `status` calls found, then delivered unchanged. */
  #finishReview(entry, reply, before, after) {
    this.#logReply(entry, reply, reviewFacts(before, after));
    this.#toClient(reply.text);
  }

  #logReply(entry, reply, extra = {}) {
    this.#pending.delete(keyOfId(entry.id));
    this.#log({ kind: 'reply', id: idOf(entry.id), method: entry.method, tool: entry.tool, verdict: 'forwarded', ms: this.now() - entry.t0, isError: isErrorAnswer(reply.msg), ...extra });
  }

  /** One `status` call of the bridge's own: `{ session, timedOut, kind }` (`kind`: see `statusKind`); an error answer is `session: null`, kind `'untrusted'`. */
  #statusOf(args) {
    const id = `${BRIDGE_ID_PREFIX}${++this.#statusN}`;
    this.upstream.send(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'status', arguments: args } }));
    return new Promise(resolve => {
      const timer = setTimeout(() => { this.#internal.delete(id); this.#log({ kind: 'bridge-status', id, verdict: 'answered', rule: 'status-timeout' }); resolve({ session: null, timedOut: true, kind: 'untrusted' }); }, this.statusTimeoutMs);
      this.#internal.set(id, { resolve, timer });
    });
  }

  #onInternal(msg) {
    const waiting = this.#internal.get(msg.id);
    if (waiting === undefined) return;
    this.#internal.delete(msg.id);
    clearTimeout(waiting.timer);
    const session = sessionOf(msg.result);
    this.#log({ kind: 'bridge-status', id: msg.id, verdict: 'answered', isError: isErrorAnswer(msg), sessionId: session?.sessionId ?? null, rounds: session?.rounds ?? null });
    waiting.resolve({ session, timedOut: false, kind: statusKind(msg) });
  }

  #onUpstreamLine(text) {
    const msg = parseLine(text);
    if (!isObj(msg)) return this.#log({ kind: 'malformed', verdict: 'dropped', rule: 'upstream-not-json' });
    return msg.method === undefined ? this.#onUpstreamReply(msg, text) : this.#onUpstreamMethod(msg, text);
  }

  /** A notification of coai is forwarded; a REQUEST of coai (it may not ask the client anything) is answered `-32601` and logged. */
  #onUpstreamMethod(msg, text) {
    if (msg.id === undefined) return this.#toClient(text);
    this.#log({ kind: 'upstream-request', id: idOf(msg.id), method: safeName(String(msg.method)), verdict: 'refused', rule: 'method-not-allowed' });
    return this.upstream.send(rpcError(msg.id, -32601, refusalMessage('method-not-allowed', 'upstream-request')));
  }

  #onUpstreamReply(msg, text) {
    if (isReservedId(msg.id)) return this.#onInternal(msg);
    const entry = this.#pending.get(keyOfId(msg.id));
    if (entry === undefined) return this.#log({ kind: 'reply', id: idOf(msg.id), verdict: 'dropped', rule: 'unknown-id' });
    if (entry.kind === 'review') return entry.waiter?.({ msg, text });
    this.#deliver(entry, msg, text);
    return entry.release?.();
  }

  #deliver(entry, msg, text) {
    const session = entry.kind === 'session' ? sessionOf(msg.result) : null;
    this.#logReply(entry, { msg }, { sessionId: session?.sessionId ?? null });
    this.#toClient(entry.kind === 'list' ? JSON.stringify({ ...msg, result: filterToolsList(msg.result) }) : text);
  }

  #onUpstreamClosed() {
    this.#upstreamClosed = true;
    for (const entry of [...this.#pending.values()]) this.#answerClosed(entry);
    for (const waiting of this.#internal.values()) { clearTimeout(waiting.timer); waiting.resolve({ session: null, timedOut: false, kind: 'untrusted' }); }
    this.#internal.clear();
    this.#client?.end();
  }

  #answerClosed(entry) {
    this.#pending.delete(keyOfId(entry.id));
    this.#log({ kind: 'reply', id: idOf(entry.id), method: entry.method, tool: entry.tool, verdict: 'refused', rule: 'upstream-closed' });
    this.#toClient(rpcError(entry.id, -32001, refusalMessage('upstream-closed')));
    entry.waiter?.(null);
    entry.release?.();
  }
}

/** Start the bridge: listen on `socketPath` (mode 0600, any old socket file removed) and put the checked client in front of `upstream`. `{ close() }` stops listening and drops the client; the upstream is the caller's. */
export async function startBridge(options) {
  const bridge = new Bridge(options);
  await bridge.listen();
  return { close: () => bridge.close() };
}
