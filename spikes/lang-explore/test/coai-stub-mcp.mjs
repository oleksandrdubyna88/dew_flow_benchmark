// A stub `coai-mcp` for the sandbox tests of E10 PR 2 (T-EP8, T-EP15). It runs as the `command` of coai's REAL box, speaks the line JSON-RPC of an MCP server on stdio, and answers the tools the bridge lets through. No vendor, no network.
//
// Modes, from the environment of coai's box (`extra` of `startCoaiBox`):
//   STUB_MODE=db   `open` writes a `sessions` row and each review a `rounds` row to `<COAI_DATA_DIR>/coai.db` in WAL mode with NO checkpoint (the process is never closed cleanly), the way a killed coai leaves its database (T-EP8, T-EP16).
//   STUB_MODE=git  for each `open` and `review_code` the stub runs `git` BY NAME (so through the guard on its PATH) in `repoPath` and returns what it saw: the outputs, the inode of the repository's common dir, and the text of `MARKER.txt` read twice with a
//                  READY/GO handshake in between (T-EP15): it writes `<COAI_DATA_DIR>/READY-<k>` and waits for `<COAI_DATA_DIR>/GO-<k>`, so the test can change the agent's folder while the call is open.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import readline from 'node:readline';

const MODE = process.env.STUB_MODE ?? 'plain';
const DATA = process.env.COAI_DATA_DIR ?? '/tmp';
const TOOLS = ['providers', 'open', 'review_plan', 'review_code', 'review_document', 'review_feature', 'resolve', 'status', 'ask_human', 'cons_close', 'cons', 'consask', 'roles'];
const state = { sessionId: 'stub-session-1', opened: false, rounds: [], calls: 0, db: null };

const GIT_LIST = branch => [
  ['config', '--show-origin', '--list'], ['rev-parse', '--path-format=absolute', '--git-common-dir'], ['status', '--porcelain', '--untracked-files=all'], ['diff', 'HEAD'], ['ls-files', '--others', '--exclude-standard'],
  ['worktree', 'add', '--detach', path.join(DATA, 'local', `rt-${state.calls}`), branch], ['worktree', 'remove', '--force', path.join(DATA, 'local', `rt-${state.calls}`)],
];

const send = obj => process.stdout.write(`${JSON.stringify(obj)}\n`);
const textResult = payload => ({ content: [{ type: 'text', text: JSON.stringify(payload) }] });
const sessionPayload = () => ({ sessionId: state.sessionId, stage: state.opened ? 'plan' : null, rounds: state.rounds });
const sleepMs = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const readMarker = repo => { try { return readFileSync(path.join(repo, 'MARKER.txt'), 'utf8'); } catch (e) { return `unreadable:${e.code}`; } };

function gitRun(repo, args) {
  const r = spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL', maxBuffer: 32 * 1024 * 1024 });
  return { code: r.status ?? (r.error?.code ?? 'signal'), stdout: r.stdout ?? '', stderr: (r.stderr ?? '').slice(0, 2000) };
}

/** Say `READY-<k>` and wait for the host's `GO-<k>` (at most 60 s), unless the environment `STUB_HANDSHAKE=0` or the file `NO-HANDSHAKE` in the data folder says not to. */
function handshake(k) {
  writeFileSync(path.join(DATA, `READY-${k}`), '');
  if (process.env.STUB_HANDSHAKE === '0' || existsSync(path.join(DATA, 'NO-HANDSHAKE'))) return; // the control round and the torn phase do not wait for the host
  for (let i = 0; i < 1200 && !existsSync(path.join(DATA, `GO-${k}`)); i += 1) sleepMs(50);
}

/** What the git mode looks at in one repository, for the call number `k`. */
function probe(repo, branch, k) {
  const outputs = GIT_LIST(branch).map(args => ({ args: args.slice(0, 2).join(' '), ...gitRun(repo, args) }));
  const common = outputs[1].stdout.trim();
  const first = readMarker(repo);
  handshake(k);
  return { outputs, commonDir: common, inode: common === '' ? null : statSync(common).ino, markerFirst: first, markerSecond: readMarker(repo) };
}

function database() {
  if (state.db !== null) return state.db;
  const db = new DatabaseSync(path.join(DATA, 'coai.db'));
  db.exec('pragma journal_mode=wal; pragma wal_autocheckpoint=0; pragma synchronous=full');
  db.exec('create table if not exists sessions(id text primary key, repo_path text, branch text); create table if not exists rounds(id integer primary key autoincrement, session_id text, stage text, number integer, verdict text)');
  state.db = db;
  return db;
}

function writeRow(tool, args) {
  const db = database();
  if (tool === 'open') db.prepare('insert or replace into sessions(id, repo_path, branch) values(?,?,?)').run(state.sessionId, args.repoPath, args.branch);
  else db.prepare('insert into rounds(session_id, stage, number, verdict) values(?,?,?,?)').run(state.sessionId, tool === 'review_code' ? 'CodeReview' : 'PlanReview', state.rounds.length + 1, 'proceed');
}

const isReview = tool => tool.startsWith('review_');

function call(tool, args) {
  if (tool === 'status') return textResult(state.opened || state.rounds.length > 0 ? sessionPayload() : { sessionId: null, stage: null, rounds: [] });
  if (tool === 'open') { state.opened = true; state.calls += 1; }
  if (isReview(tool)) { state.calls += 1; state.rounds.push({ stage: tool === 'review_code' ? 'code' : 'plan', number: state.rounds.length + 1, verdict: 'proceed', status: 'complete' }); }
  if (MODE === 'db' && (tool === 'open' || isReview(tool))) writeRow(tool, args);
  const extra = MODE === 'git' && (tool === 'open' || tool === 'review_code') ? { probe: probe(args.repoPath, args.branch, state.calls), k: state.calls } : {};
  return textResult({ ...sessionPayload(), findings: [], verdict: 'proceed', ...extra });
}

function answer(msg) {
  if (msg.id === undefined) return;
  if (msg.method === 'initialize') return send({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'stub-coai', version: '0' } } });
  if (msg.method === 'tools/list') return send({ jsonrpc: '2.0', id: msg.id, result: { tools: TOOLS.map(name => ({ name, inputSchema: { type: 'object' } })) } });
  if (msg.method !== 'tools/call') return send({ jsonrpc: '2.0', id: msg.id, result: {} });
  return send({ jsonrpc: '2.0', id: msg.id, result: call(msg.params.name, msg.params.arguments ?? {}) });
}

readline.createInterface({ input: process.stdin }).on('line', line => {
  try { answer(JSON.parse(line)); } catch (e) { send({ jsonrpc: '2.0', id: null, error: { code: -32603, message: `stub: ${e.message}` } }); }
}).on('close', () => process.kill(process.pid, 'SIGKILL')); // never a clean close: a clean close checkpoints the WAL
