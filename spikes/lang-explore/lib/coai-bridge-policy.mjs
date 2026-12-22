// The rules of the coai bridge (E10 PR 1, spec 4; EP-D5 and EP-D7), PURE over a parsed message and the session's work folders: what may pass from the agent to `coai-mcp`, and the refusal with its rule's name for everything else.
// The only outside reads are file-system lookups through the injected `fs` (realpath, lstat, the `.git` file of a worktree), so a test can run it on a temp folder.
//
// The check is NOT the boundary. A path that a link swaps after the check still resolves to nothing outside the work folders, because coai's box binds only them (T-EP3c). The check keeps a reviewer from being sent a call that would
// waste a round, and keeps the agent from naming a tool or an argument that the gate does not have.
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';

/** The refusal rules and the JSON-RPC code each answers with. A refusal's message is `bench bridge: <rule>: '<the argument or tool name>'`, never an argument's value. */
export const RULES = Object.freeze({
  'argument-type': -32001, 'unknown-argument': -32001, 'missing-argument': -32001, 'ref-shape': -32001, 'repo-outside': -32001, 'repo-not-session': -32001, 'path-dotdot': -32001, 'path-link-outside': -32001,
  'unknown-tool': -32001, 'method-not-allowed': -32601, oversized: -32600, 'reserved-id': -32600, 'invalid-request': -32600, 'second-client': -32001, 'upstream-closed': -32001, 'status-timeout': null, 'status-untrusted': null, 'status-session-changed': null,
  // E10 PR 2 (spec 5.4 and 6): the six refusals of the private copy (a refresh that failed), and the two rules that are only logged (`copy-abort`: the session is ending, no answer is sent; `gate-timeout`: the queue moved on).
  'copy-shape': -32001, 'copy-bound': -32001, 'copy-torn': -32001, 'copy-verify': -32001, 'copy-error': -32001, 'copy-recover': -32001, 'copy-abort': null, 'gate-timeout': null,
});

/** The methods forwarded as they are; every `notifications/*` is forwarded too. `tools/call` goes through the table below. */
export const FORWARD_METHODS = Object.freeze(['initialize', 'ping', 'tools/list', 'prompts/list']);

const t = (required = false) => ({ kind: 'text', required });
const ref = (required = false) => ({ kind: 'ref', required });
const repo = { kind: 'repo', required: true };
const pth = { kind: 'path', required: false };
const bool = { kind: 'bool', required: false };

/**
 * The ten tools of coai's gate that a session may call, with each argument's kind (`repo` an absolute repository path, `path` a path inside it, `paths` a string that holds a JSON array of paths, `ref` a git ref, `text`, `bool`) and whether it is
 * required. A name that is not here is refused `unknown-tool`, so the hidden aliases (`consult`, `close_consult`, `ask_consultants`) and `review_feature`, `ask_human`, `roles` and the rest are refused too. T-EP5 (a) compares this table with the
 * unfiltered `tools/list` of the pinned `coai-mcp`: the fixture wins.
 */
export const GATE_TOOLS = Object.freeze({
  providers: {},
  open: { repoPath: repo, branch: ref(true), callerModel: t() },
  review_plan: { repoPath: repo, branch: ref(true), planText: t(), committedPlan: pth, expectedCommit: ref(), workItem: pth },
  review_code: { repoPath: repo, branch: ref(true), baseRef: ref(true), planText: t(true), again: bool, workItem: pth },
  review_document: { repoPath: repo, branch: ref(true), purposeText: t(true), documentPath: pth, documentText: t(), documentName: t(), newReview: bool, workItem: pth },
  resolve: { repoPath: repo, branch: ref(true), decisions: t(true), document: pth, feature: pth },
  status: { repoPath: repo, branch: ref(true), document: pth, feature: pth },
  cons: { repoPath: repo, problem: t(true), suspectedFiles: { kind: 'paths', required: false }, consultationId: t(), workItem: pth },
  cons_close: { repoPath: repo, consultationId: t(true), outcome: t(true), note: t() },
  consask: { repoPath: repo, question: t(true), context: t(true), document: pth, feature: pth, workItem: pth },
});

/** The six tools after which coai reads the repository: each is preceded by a refresh of the private copy (E10 PR 2, spec 3 and 6). */
export const REFRESH_TOOLS = Object.freeze(['open', 'review_plan', 'review_code', 'review_document', 'cons', 'consask']);

/** The reviews whose round the bridge ties to a session by its own `status` calls (spec 4.5). */
export const REVIEW_TOOLS = Object.freeze(['review_plan', 'review_code', 'review_document']);

const REF_SHAPE = /^[A-Za-z0-9][A-Za-z0-9._/@^~{}-]{0,199}$/;
/** The shape of a name that may appear in a log line or an error message (a tool, a method, an argument); anything else is shown as `<odd name>`. */
export const NAME_SHAPE = /^[A-Za-z0-9_./-]{1,64}$/;

/** The prefix of the ids of the bridge's own `status` calls: a client may not use it (`reserved-id`), and an upstream reply carrying it is the bridge's own. */
export const BRIDGE_ID_PREFIX = 'bench-bridge/';
export const isReservedId = id => typeof id === 'string' && id.startsWith(BRIDGE_ID_PREFIX);
const WORKTREE_ID = /^[A-Za-z0-9._-]+$/;
const GITDIR_LINE = /^gitdir: (.+?)\r?\n?$/;
const STRING_KINDS = new Set(['text', 'ref', 'repo', 'path', 'paths']);

const refuse = (rule, arg = null) => ({ action: 'refuse', code: RULES[rule], rule, arg: arg === null ? null : NAME_SHAPE.test(arg) ? arg : '<odd name>' });
/** `null` when nothing was found, else the refusal naming what was. */
const named = (name, rule) => (name === undefined ? null : refuse(rule, name));
/** The first refusal a list of checks (each a function) gives; `null` when every one passes. A check runs only when the ones before it passed. */
function firstRefusal(checks) {
  for (const check of checks) {
    const found = check();
    if (found !== null) return found;
  }
  return null;
}
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const absent = v => v === undefined || v === null;
const inside = (p, root) => p === root || p.startsWith(root === '/' ? '/' : `${root}/`);
const segmentsOf = p => p.split('/');
const absoluteClean = v => path.isAbsolute(v) && !segmentsOf(v).includes('..');

/** Whether a value has the type its kind needs. */
const typeOk = (kind, v) => (kind === 'bool' ? typeof v === 'boolean' : STRING_KINDS.has(kind) && typeof v === 'string');

/** Rule 1: the arguments' names and types, `null` when they hold, else the refusal. */
const shapeRefusal = (row, args) => firstRefusal([
  () => named(Object.keys(args).find(k => !Object.hasOwn(row, k)), 'unknown-argument'),
  () => named(Object.keys(row).find(k => row[k].required && absent(args[k])), 'missing-argument'),
  () => named(Object.keys(args).find(k => args[k] !== null && !typeOk(row[k].kind, args[k])), 'argument-type'),
]);

const badRef = (kind, v) => kind === 'ref' && typeof v === 'string' && (!REF_SHAPE.test(v) || v.includes('..'));
/** Rule 2: a ref is plain; it can never carry an option or a `..` to git. */
const refRefusal = (row, args) => named(Object.keys(args).find(k => badRef(row[k].kind, args[k])), 'ref-shape');

const tryRealpath = (fs, p) => {
  try {
    return fs.realpathSync(p);
  } catch (e) {
    return null;
  }
};
const tryLstat = (fs, p) => {
  try {
    return fs.lstatSync(p);
  } catch (e) {
    return null;
  }
};

/** `from` and each folder above it, up to and including `root` (or the file-system root). */
function ancestorsUpTo(from, root) {
  const out = [];
  for (let cur = from; ; cur = path.dirname(cur)) {
    out.push(cur);
    if (cur === root || cur === path.dirname(cur)) return out;
  }
}

/** The first folder up from `from` (stopping at `root`) that holds a `.git` entry, or null. */
const anchorOf = (fs, from, root) => ancestorsUpTo(from, root).find(d => tryLstat(fs, path.join(d, '.git')) !== null) ?? null;

/** The `gitdir:` line of a worktree's `.git` file (a regular file of 4 KiB or less), or undefined. */
function gitdirOf(fs, anchor) {
  const file = path.join(anchor, '.git');
  const st = tryLstat(fs, file);
  return st?.isFile() && st.size <= 4096 ? GITDIR_LINE.exec(fs.readFileSync(file, 'utf8'))?.[1] : undefined;
}

/** Whether `<anchor>/.git` is the file of a worktree of the session's repository: `gitdir: <work>/.git/worktrees/<id>`. */
function isSessionWorktree(fs, anchor, realWork) {
  const gitdir = gitdirOf(fs, anchor);
  const prefix = `${realWork}/.git/worktrees/`;
  return gitdir !== undefined && gitdir.startsWith(prefix) && WORKTREE_ID.test(gitdir.slice(prefix.length));
}

/** Whether the anchor of a path inside the work folder is the work repository itself, with `.git` a real directory. */
const isSessionWork = (fs, anchor, realWork) => anchor === realWork && tryLstat(fs, path.join(realWork, '.git'))?.isDirectory() === true;

/** A worktree of the session is a DIRECT child of `wt` whose `.git` file points into the work repository. */
const isChildWorktree = (fs, anchor, realWt, realWork) => path.dirname(anchor) === realWt && isSessionWorktree(fs, anchor, realWork);

const rootOf = (real, roots) => roots.find(r => r !== null && inside(real, r));

/** Where a repository path really is: `{ real, realWork, realWt, root }` when it is under the work folder or `wt`, else null (not absolute, a `..`, missing, or elsewhere). */
function locate(ctx, value) {
  if (!absoluteClean(value)) return null;
  const real = tryRealpath(ctx.fs, value);
  if (real === null) return null;
  const roots = [tryRealpath(ctx.fs, ctx.work), tryRealpath(ctx.fs, ctx.wt)];
  const root = rootOf(real, roots);
  return root === undefined ? null : { real, realWork: roots[0], realWt: roots[1], root };
}

/** The anchor of a located path when it is the session's work repository or one of its worktrees, else null. */
function sessionAnchor(fs, { real, realWork, realWt, root }) {
  const anchor = anchorOf(fs, real, root);
  if (anchor === null) return null;
  const sessionOk = root === realWork ? isSessionWork(fs, anchor, realWork) : isChildWorktree(fs, anchor, realWt, realWork);
  return sessionOk ? anchor : null;
}

/** Rule 3: `{ anchor }` for a repository path that is the session's work repository or one of its worktrees under `wt`, else `{ refusal }` (`repo-outside` outside both folders, `repo-not-session` inside with another anchor). */
function repoVerdict(value, ctx) {
  const where = locate(ctx, value);
  if (where === null) return { refusal: refuse('repo-outside', 'repoPath') };
  const anchor = sessionAnchor(ctx.fs, where);
  return anchor === null ? { refusal: refuse('repo-not-session', 'repoPath') } : { anchor };
}

/** The `realpath` of the lowest ancestor of `full` that exists (a path not yet there passes by its parent), or null when a link cannot be resolved. */
function lowestRealpath(fs, full) {
  for (let cur = full; ; cur = path.dirname(cur)) {
    if (tryLstat(fs, cur) !== null) return tryRealpath(fs, cur);
    if (cur === path.dirname(cur)) return null;
  }
}

const contained = (full, low, anchor) => inside(full, anchor) && low !== null && inside(low, anchor);

/** Rule 4 for one path value: no `..` left after normalising, and the real path of its lowest existing ancestor is the anchor or under it. `null` when it holds. */
function onePathRefusal(value, anchor, fs, name) {
  if (path.posix.normalize(value).split('/').includes('..')) return refuse('path-dotdot', name);
  const full = path.resolve(anchor, value);
  return contained(full, lowestRealpath(fs, full), anchor) ? null : refuse('path-link-outside', name);
}

const stringList = list => (Array.isArray(list) && list.every(x => typeof x === 'string') ? list : null);
function jsonStrings(value) {
  try {
    return stringList(JSON.parse(value));
  } catch (e) {
    return null;
  }
}
/** The path values of one argument: the string itself, or the elements of a `paths` JSON array; `null` when a `paths` value is not an array of strings. */
const valuesOf = (kind, value) => (kind === 'path' ? [value] : jsonStrings(value));

function argPathRefusal(name, kind, value, anchor, fs) {
  const values = valuesOf(kind, value);
  if (values === null) return refuse('argument-type', name);
  return values.map(v => onePathRefusal(v, anchor, fs, name)).find(r => r !== null) ?? null;
}

const pathNames = (row, args) => Object.keys(args).filter(k => (row[k].kind === 'path' || row[k].kind === 'paths') && typeof args[k] === 'string');

/** Rule 4 over every path argument. */
const pathsRefusal = (row, args, anchor, fs) => firstRefusal(pathNames(row, args).map(n => () => argPathRefusal(n, row[n].kind, args[n], anchor, fs)));

/** `{ action: 'forward', anchor }` or the refusal, for the arguments of a known tool (rules 1 to 4, in order). */
function checkArguments(row, args, ctx) {
  const first = shapeRefusal(row, args) ?? refRefusal(row, args);
  if (first !== null) return first;
  if (args.repoPath === undefined) return { action: 'forward', anchor: null };
  const verdict = repoVerdict(args.repoPath, ctx);
  if (verdict.refusal) return verdict.refusal;
  return pathsRefusal(row, args, verdict.anchor, ctx.fs) ?? { action: 'forward', anchor: verdict.anchor };
}

const nameRefusal = p => (isObject(p) && typeof p.name === 'string' ? null : refuse('argument-type', 'name'));
const toolRefusal = p => (Object.hasOwn(GATE_TOOLS, p.name) ? null : refuse('unknown-tool', p.name));
const argumentsRefusal = p => (p.arguments === undefined || isObject(p.arguments) ? null : refuse('argument-type', 'arguments'));

/** A `tools/call` request's verdict: the tool must be named in the table; its arguments an object. */
function checkToolCall(params, ctx) {
  const bad = firstRefusal([() => nameRefusal(params), () => toolRefusal(params), () => argumentsRefusal(params)]);
  if (bad !== null) return bad;
  const checked = checkArguments(GATE_TOOLS[params.name], params.arguments ?? {}, ctx);
  return checked.action === 'forward' ? { ...checked, tool: params.name } : checked;
}

/** The default file-system seams of the policy. */
export const REAL_FS = Object.freeze({ realpathSync, lstatSync, readFileSync });

const isForwarded = m => FORWARD_METHODS.includes(m) || m.startsWith('notifications/');
const notAllowed = msg => (msg.id === undefined ? { action: 'drop', rule: 'method-not-allowed', method: msg.method } : { ...refuse('method-not-allowed', msg.method), method: msg.method });

const envelopeRefusal = msg => (!isObject(msg) || msg.jsonrpc !== '2.0' ? refuse('invalid-request') : isReservedId(msg.id) ? refuse('reserved-id', 'id') : null);

/** The verdict on one client request or notification, by its method. */
function checkMethod(msg, ctx) {
  if (isForwarded(msg.method)) return { action: 'forward', method: msg.method, tool: null, anchor: null };
  return msg.method === 'tools/call' && msg.id !== undefined ? { ...checkToolCall(msg.params, ctx), method: msg.method } : notAllowed(msg);
}

/**
 * The verdict on one message from the client, as `{ action: 'forward' | 'refuse' | 'drop', ... }`: `forward` carries `method`, `tool` and the `anchor` of a checked repository; `refuse` the `code`, `rule` and `arg`; `drop` a `rule`
 * (a notification of a method that may not pass, or a response the client had no business to send). `ctx` = `{ work, wt, fs }`.
 */
export function checkMessage(msg, ctx) {
  const bad = envelopeRefusal(msg);
  if (bad !== null) return bad;
  if (typeof msg.method !== 'string') return { action: 'drop', rule: 'client-response' };
  return checkMethod(msg, { fs: REAL_FS, ...ctx });
}

/** `result` with only the tools of `GATE_TOOLS` (other fields pass); a result with no `tools` list is returned as it is. */
export const filterToolsList = result => (Array.isArray(result?.tools) ? { ...result, tools: result.tools.filter(x => Object.hasOwn(GATE_TOOLS, x?.name)) } : result);

/** Two review calls with the same key are forwarded one at a time: the checked anchor's real path, the branch and the document (spec 4.5). */
export const roundKeyOf = (tool, args, anchor) => [anchor, args.branch, tool === 'review_document' ? (args.documentPath ?? args.documentName ?? '') : ''].join('\u0000');

/** The arguments of the bridge's own `status` call before and after a review. */
export function statusArgsOf(tool, args) {
  const base = { repoPath: args.repoPath, branch: args.branch };
  const document = args.documentPath ?? args.documentName;
  return tool === 'review_document' && document !== undefined ? { ...base, document } : base;
}
