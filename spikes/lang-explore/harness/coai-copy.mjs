// The private copy's script (E10 PR 2, spec 5.3): `node coai-copy.mjs <spec.json>`, run by the host INSIDE the copy box (no login, no network, nothing of value in reach). Node builtins only. It reads the agent's repository and work folders (bound read-only at
// `spec.live`) and builds, at `spec.final` (the staging folder, bound at the final paths), a repository the agent cannot reach: HEAD, the branch and tag refs, the objects, the session worktrees and the working files, with the host's own config and git's own index.
// One pass, in the order of spec 5.3: shape, the refs hash, HEAD and refs, objects, worktrees, the first walk, the second walk, the refs hash again, git. One JSON line on stdout: `{ ok, rule, git, bound, counts }`; never a file name and never a content.
//
// `runCopy(spec, seams)` is the whole pass for the unit tests; `seams` = `{ fs, run, env, onCopied }` (`run` launches git: the shared `proc.mjs` `run`). A change of the agent's tree while the pass runs is `copy-torn`, a tree that is too large or expands too far is `copy-bound`, a source that is not a repository is `copy-shape`.
import nodeFs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CopyStop, boundStop, copyRoot, dirNamesOf, isAbsent, joinB, lstatB, readSmall, verifyAllSeen, verifyRoot, writeNew } from './coai-copy-tree.mjs';
import { copyLoose, copyPacks, expandedCheck, defaultRun, fsckCopy, indexPacks, readTreeIn } from './coai-copy-git.mjs';

const COUNT_KEYS = Object.freeze(['entries', 'bytes', 'objects', 'packs', 'refs', 'refsDropped', 'worktrees', 'foreignWt', 'links', 'nestedGit', 'special', 'treeEntries', 'treeBytes']);
const REF_PART = /^[A-Za-z0-9_][A-Za-z0-9._@+-]{0,99}$/;
const PACKED_LINE = /^([0-9a-f]{40}) (refs\/(?:heads|tags)\/\S+)$/;
/** A worktree folder name or metadata id: the first character is a letter, a digit or `_`, so `.` and `..` (and a name that git reads as an option) are never accepted. */
const WORKTREE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;
const GITDIR_LINE = /^gitdir: (.+?)\r?\n?$/;
const RACE_CODES = new Set(['ENOENT', 'ENOTDIR', 'EISDIR', 'ELOOP', 'EACCES', 'EPERM', 'ESTALE']);
const SMALL = 1024;
const PACKED_MAX = 16 * 1024 * 1024;

const latin = b => b.toString('latin1');
const shape = detail => new CopyStop('copy-shape', detail);
const freshCounts = () => Object.fromEntries(COUNT_KEYS.map(k => [k, 0]));

/** The context of one pass: the spec, the seams, the counters and the first walk's record. */
export function makeCtx(spec, seams = {}) {
  return { spec, bounds: spec.bounds, fs: seams.fs ?? nodeFs, run: seams.run ?? defaultRun, env: seams.env ?? process.env, onCopied: seams.onCopied, counts: freshCounts(), snaps: new Map(), packNames: [] };
}

export const refNameOk = name => name.length <= 255 && !name.endsWith('.lock') && name.split('/').every(p => REF_PART.test(p));

const SYMBOLIC_HEAD = /^ref: (refs\/heads\/[^\n\0]{1,200})\n?$/;
const DETACHED_HEAD = /^([0-9a-f]{40})\n?$/;

function symbolicHead(text) {
  const m = SYMBOLIC_HEAD.exec(text);
  return m !== null && refNameOk(m[1]) ? { ref: m[1], text: `ref: ${m[1]}\n` } : null;
}

function detachedHead(text) {
  const m = DETACHED_HEAD.exec(text);
  return m === null ? null : { ref: null, text: `${m[1]}\n` };
}

/** `HEAD` as it is allowed to be: `ref: refs/heads/<name>` or 40 hex; -> `{ ref, text }` (the text is written again, in one canonical form), else `copy-shape`. */
export function parseHead(bytes) {
  const text = bytes === null ? '' : latin(bytes);
  const head = symbolicHead(text) ?? detachedHead(text);
  if (head === null) throw shape('HEAD does not name a branch or a commit');
  return head;
}

const isRealDir = (ctx, p) => {
  try {
    return lstatB(ctx, Buffer.from(p)).isDirectory();
  } catch (e) {
    if (isAbsent(e)) return false;
    throw e;
  }
};

const refKind = (name, st) => (REF_PART.test(latin(name)) ? (st.isDirectory() ? 'dir' : st.isFile() ? 'file' : 'bad') : 'bad');

/** `seen` + 1: one more name listed; past `bounds.refEntries` is `copy-bound`. */
function countName(ctx, seen) {
  if (seen + 1 > ctx.bounds.refEntries) throw boundStop('refEntries', 'the refs folders hold more names than the bound');
  return seen + 1;
}

/**
 * The loose ref files under `d.dir` (a folder of refs at `d.depth` folders below `refs/heads` or `refs/tags`; `d.seen` names were listed before it): -> a NEW `{ seen, files, dropped }`, `files` = `{ name, path }` each, `dropped` = what is left out (a bad part, a link, a
 * special file). More than `bounds.refDepth` folders or `bounds.refEntries` names in all is `copy-bound`.
 */
function listLoose(ctx, d) {
  if (d.depth > ctx.bounds.refDepth) throw boundStop('refDepth', 'the refs folders are deeper than the bound');
  const files = [];
  let seen = d.seen;
  let dropped = 0;
  for (const name of dirNamesOf(ctx, d.dir)) {
    const r = listName(ctx, { ...d, seen }, name);
    seen = r.seen;
    dropped += r.dropped;
    for (const f of r.files) files.push(f);
  }
  return { seen, files, dropped };
}

function listName(ctx, d, name) {
  const seen = countName(ctx, d.seen);
  const p = joinB(d.dir, name);
  const full = `${d.prefix}/${latin(name)}`;
  const kind = refKind(name, lstatB(ctx, p));
  if (kind === 'dir') return listLoose(ctx, { dir: p, prefix: full, depth: d.depth + 1, seen });
  return { seen, files: kind === 'file' ? [{ name: full, path: p }] : [], dropped: kind === 'file' ? 0 : 1 };
}

/** The loose ref files of `heads` and then `tags`: -> `{ files, dropped }`; the name count runs on from one to the other. */
function looseFiles(ctx, gitDir) {
  const heads = listLoose(ctx, { dir: Buffer.from(`${gitDir}/refs/heads`), prefix: 'refs/heads', depth: 0, seen: 0 });
  const tags = listLoose(ctx, { dir: Buffer.from(`${gitDir}/refs/tags`), prefix: 'refs/tags', depth: 0, seen: heads.seen });
  return { files: [...heads.files, ...tags.files], dropped: heads.dropped + tags.dropped };
}

function refValue(ctx, p) {
  const bytes = readSmall(ctx, p, SMALL);
  const text = bytes === null ? '' : latin(bytes);
  return /^[0-9a-f]{40}\n?$/.test(text) ? text.trim() : null;
}

const looseValue = (ctx, f) => (refNameOk(f.name) ? refValue(ctx, f.path) : null);

/** The refs of heads and tags: the loose files first (a loose file wins, even a broken one), then the lines of `packed-refs`. -> `{ refs: Map(name -> hex), known: Set }`; over `refs` is `copy-bound`. */
export function readRefs(ctx, gitDir) {
  const loose = looseFiles(ctx, gitDir);
  const drop = { n: loose.dropped };
  const refs = new Map();
  const known = new Set();
  for (const f of loose.files) {
    known.add(f.name);
    const hex = looseValue(ctx, f);
    if (hex === null) drop.n += 1;
    else refs.set(f.name, hex);
  }
  mergePacked(ctx, gitDir, { refs, known, drop });
  ctx.counts.refsDropped += drop.n;
  if (refs.size > ctx.bounds.refs) throw boundStop('refs', 'the repository holds more refs than the bound');
  return { refs, known };
}

const packedPairs = bytes => (bytes === null ? [] : latin(bytes).split('\n').map(l => PACKED_LINE.exec(l)).filter(m => m !== null).map(m => [m[2], m[1]]));

function addPacked({ refs, known, drop }, name, hex) {
  if (known.has(name)) return;
  known.add(name);
  if (refNameOk(name)) refs.set(name, hex);
  else drop.n += 1;
}

function mergePacked(ctx, gitDir, state) {
  for (const [name, hex] of packedPairs(readSmall(ctx, Buffer.from(`${gitDir}/packed-refs`), PACKED_MAX))) addPacked(state, name, hex);
}

/** One ref as a new loose file; a name that cannot be made (a file where a folder is needed) is dropped. -> whether it was written. */
function writeRef(ctx, dstGit, name, hex) {
  const file = `${dstGit}/${name}`;
  try {
    ctx.fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o755 });
    writeNew(ctx, file, `${hex}\n`, 0o644);
    return true;
  } catch (e) {
    if (['ENOTDIR', 'EEXIST', 'EISDIR'].includes(e.code)) return false;
    throw e;
  }
}

function copyRefs(ctx, dstGit, state) {
  const copied = new Set();
  for (const [name, hex] of state.refs) {
    if (writeRef(ctx, dstGit, name, hex)) copied.add(name);
    else ctx.counts.refsDropped += 1;
  }
  ctx.counts.refs = copied.size;
  return copied;
}

/** `HEAD` that names a ref which the copy dropped is `copy-shape`. */
function checkHeadRef(head, state, copied) {
  if (head.ref !== null && state.known.has(head.ref) && !copied.has(head.ref)) throw shape('HEAD names a ref that could not be copied');
}

/** The session worktrees (spec 5.2): direct children of `live.wt` whose `.git` file is `gitdir: <work>/.git/worktrees/<id>`; 8 at most (else `copy-bound`); any other child is counted. */
export function acceptWorktrees(ctx) {
  const accepted = [];
  for (const name of dirNamesOf(ctx, Buffer.from(ctx.spec.live.wt))) {
    const wt = worktreeOf(ctx, latin(name), new Set(accepted.map(w => w.id)));
    if (wt === null) ctx.counts.foreignWt += 1;
    else accepted.push(wt);
  }
  if (accepted.length > ctx.bounds.worktrees) throw boundStop('worktrees', 'the session holds more worktrees than the bound');
  ctx.counts.worktrees = accepted.length;
  return accepted;
}

/** The id in the `gitdir: <work>/.git/worktrees/<id>` line of a worktree folder's `.git` file, or an empty string. */
function worktreeId(ctx, name) {
  const file = readSmall(ctx, Buffer.from(`${ctx.spec.live.wt}/${name}/.git`), 4096);
  const dir = file === null ? undefined : GITDIR_LINE.exec(latin(file))?.[1];
  const prefix = `${ctx.spec.final.work}/.git/worktrees/`;
  return dir?.startsWith(prefix) ? dir.slice(prefix.length) : '';
}

const acceptable = (id, ids) => WORKTREE_NAME.test(id) && !ids.has(id);

function worktreeOf(ctx, name, ids) {
  if (!WORKTREE_NAME.test(name) || !isRealDir(ctx, `${ctx.spec.live.wt}/${name}`)) return null;
  const id = worktreeId(ctx, name);
  return acceptable(id, ids) ? { name, id } : null;
}

/** The worktree's metadata in the copy, written by the host's text only: `HEAD` (after the shape check), `commondir`, `gitdir`, and the `.git` file of the worktree folder. */
function copyWorktreeMeta(ctx, wt, state, copied) {
  try {
    writeWorktreeMeta(ctx, wt, state, copied);
  } catch (e) {
    if (e?.code === 'EEXIST') throw shape('a worktree names a path of the copy that already exists');
    throw e;
  }
}

function writeWorktreeMeta(ctx, wt, state, copied) {
  const { final, live } = ctx.spec;
  const head = parseHead(readSmall(ctx, Buffer.from(`${live.work}/.git/worktrees/${wt.id}/HEAD`), SMALL));
  checkHeadRef(head, state, copied);
  const meta = `${final.work}/.git/worktrees/${wt.id}`;
  ctx.fs.mkdirSync(meta, { recursive: true, mode: 0o755 });
  writeNew(ctx, `${meta}/HEAD`, head.text, 0o644);
  writeNew(ctx, `${meta}/commondir`, '../..\n', 0o644);
  writeNew(ctx, `${meta}/gitdir`, `${final.wt}/${wt.name}/.git\n`, 0o644);
  ctx.fs.mkdirSync(`${final.wt}/${wt.name}`, { mode: 0o755 });
  writeNew(ctx, `${final.wt}/${wt.name}/.git`, `gitdir: ${meta}\n`, 0o644);
}

/** The identity of a file that a rewrite changes: `inode:ctimeNs`, or `absent`. */
function identityOf(ctx, p) {
  try {
    const st = lstatB(ctx, p);
    return `${st.ino}:${st.ctimeNs}`;
  } catch (e) {
    if (isAbsent(e)) return 'absent';
    throw e;
  }
}

/** The refs hash and the identities (spec 5.3 steps 2 and 8): over `HEAD`, each worktree `HEAD`, every ref file of heads and tags, and `packed-refs`. */
export function refsState(ctx, worktrees) {
  const git = `${ctx.spec.live.work}/.git`;
  const files = [['HEAD', Buffer.from(`${git}/HEAD`), SMALL], ['packed-refs', Buffer.from(`${git}/packed-refs`), PACKED_MAX],
    ...worktrees.map(w => [`worktree:${w.id}`, Buffer.from(`${git}/worktrees/${w.id}/HEAD`), SMALL]),
    ...looseFiles(ctx, git).files.map(f => [f.name, f.path, SMALL])];
  const hash = createHash('sha256');
  const ids = new Map();
  for (const [name, p, max] of files) {
    hash.update(`${name}\0`).update(readSmall(ctx, p, max) ?? 'absent').update('\0');
    ids.set(name, identityOf(ctx, p));
  }
  return { digest: hash.digest('hex'), ids: JSON.stringify([...ids]) };
}

/** Steps 3 to 5: `HEAD` and the refs, the loose objects, then the packs, then the worktrees' metadata. (Refs first, loose objects next, packs last: a commit or a gc during the copy cannot leave a copied ref without its objects.) */
function copyMetadata(ctx, worktrees) {
  const { live, final } = ctx.spec;
  const state = readRefs(ctx, `${live.work}/.git`);
  const head = parseHead(readSmall(ctx, Buffer.from(`${live.work}/.git/HEAD`), SMALL));
  const copied = copyRefs(ctx, `${final.work}/.git`, state);
  checkHeadRef(head, state, copied);
  writeNew(ctx, `${final.work}/.git/HEAD`, head.text, 0o644);
  copyLoose(ctx, Buffer.from(`${live.work}/.git/objects`), Buffer.from(`${final.work}/.git/objects`));
  ctx.packNames = copyPacks(ctx, Buffer.from(`${live.work}/.git/objects/pack`), Buffer.from(`${final.work}/.git/objects/pack`));
  for (const wt of worktrees) copyWorktreeMeta(ctx, wt, state, copied);
}

/** Steps 6 and 7: the first walk of every tree, then the second walk, which must find every entry as the first one left it. */
function copyFiles(ctx, worktrees) {
  const { live, final } = ctx.spec;
  const roots = [{ src: live.work, dst: final.work, rel: 'work' }, ...worktrees.map(w => ({ src: `${live.wt}/${w.name}`, dst: `${final.wt}/${w.name}`, rel: `wt/${w.name}` }))];
  for (const r of roots) copyRoot(ctx, r);
  const seen = new Set();
  for (const r of roots) verifyRoot(ctx, r, seen);
  verifyAllSeen(ctx, seen);
}

/** Step 9: git in the copy builds the `.idx` files, the expanded-size check bounds what the commits make, `fsck` checks the objects, `read-tree HEAD` makes each index. */
async function gitSteps(ctx, worktrees) {
  const { final } = ctx.spec;
  await indexPacks(ctx, ctx.packNames);
  await expandedCheck(ctx);
  await fsckCopy(ctx);
  await readTreeIn(ctx, final.work);
  for (const wt of worktrees) await readTreeIn(ctx, `${final.wt}/${wt.name}`);
}

function checkTop(ctx) {
  if (!isRealDir(ctx, ctx.spec.live.work) || !isRealDir(ctx, `${ctx.spec.live.work}/.git`)) throw shape('the work folder is not a repository with a real .git folder');
}

async function copyAll(ctx) {
  checkTop(ctx);
  const worktrees = acceptWorktrees(ctx);
  const before = refsState(ctx, worktrees);
  copyMetadata(ctx, worktrees);
  copyFiles(ctx, worktrees);
  const after = refsState(ctx, worktrees);
  if (before.digest !== after.digest || before.ids !== after.ids) throw new CopyStop('copy-torn', 'a ref moved while the copy was made');
  await gitSteps(ctx, worktrees);
}

const resultOf = (ctx, stop) => ({ ok: stop === null, rule: stop === null ? null : stop.rule, git: stop === null ? null : stop.git, bound: stop === null ? null : stop.bound, counts: { ...ctx.counts } });
const asStop = e => (e instanceof CopyStop ? e : RACE_CODES.has(e?.code) ? new CopyStop('copy-torn', 'a file changed or vanished while it was read') : null);

/** The whole pass: `{ ok, rule, git, counts }`. A stop is a value; a failure of the harness itself is thrown. */
export async function runCopy(spec, seams = {}) {
  const ctx = makeCtx(spec, seams);
  try {
    await copyAll(ctx);
    return resultOf(ctx, null);
  } catch (e) {
    const stop = asStop(e);
    if (stop === null) throw e;
    return resultOf(ctx, stop);
  }
}

/** `node coai-copy.mjs <spec.json>`: one JSON line on stdout, exit 0. */
export async function main(argv = process.argv) {
  const spec = JSON.parse(nodeFs.readFileSync(argv[2], 'utf8'));
  process.stdout.write(`${JSON.stringify(await runCopy(spec))}\n`);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) main();
