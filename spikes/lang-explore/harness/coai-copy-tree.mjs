// The private copy's file walk (E10 PR 2, spec 5.3): runs INSIDE the copy box, node builtins only; `coai-copy.mjs` is the entry. It copies the agent's working files as NEW files, with no link followed, no hard link kept and no nested `.git`, and it
// keeps what it saw so a second walk can show that nothing changed (spec 5.3 steps 6 and 7).
//
// Every read opens with O_RDONLY | O_NOFOLLOW | O_NONBLOCK and looks at the kind on the DESCRIPTOR, so a folder swapped for a link between the listing and the open is read as nothing; names are handled as bytes; every stat is a bigint stat. `ctx.fs` and `ctx.onCopied` are
// the tests' seams: `ctx.fs` replaces the file system, `ctx.onCopied(relPath)` is called after each file is written.
import nodeFs from 'node:fs';

const { O_NOFOLLOW, O_NONBLOCK, O_RDONLY, O_WRONLY, O_CREAT, O_EXCL } = nodeFs.constants;
const READ_FLAGS = O_RDONLY | O_NOFOLLOW | O_NONBLOCK;
const NEW_FLAGS = O_WRONLY | O_CREAT | O_EXCL;
const MAX_LINK_TEXT = 4096;
const READ_TRIES = 3;
const SEP = Buffer.from('/');

/** A pass that cannot go on: `rule` is one of the copy rules, `detail` a short fixed sentence (never a file name), `git` the name of the git subcommand that ended it, when one did, `bound` the key of `COPY_BOUNDS` that `copy-bound` reached (`git` for a git call that ended by a limit). */
export class CopyStop extends Error {
  constructor(rule, detail, git = null, bound = null) {
    super(`${rule}: ${detail}`);
    this.rule = rule;
    this.detail = detail;
    this.git = git;
    this.bound = bound;
  }
}

/** The `copy-bound` stop of the bound `name` (a key of `COPY_BOUNDS`). */
export const boundStop = (name, detail, git = null) => new CopyStop('copy-bound', detail, git, name);

export const joinB = (dir, name) => Buffer.concat([dir, SEP, name]);
export const keyOf = rel => rel.toString('latin1');
const kindOf = st => (st.isFile() ? 'file' : st.isDirectory() ? 'dir' : st.isSymbolicLink() ? 'link' : 'special');
export const snapOf = st => ({ kind: kindOf(st), size: st.size, mtimeNs: st.mtimeNs, ctimeNs: st.ctimeNs, ino: st.ino });
const SNAP_KEYS = Object.freeze(['kind', 'size', 'mtimeNs', 'ctimeNs', 'ino']);
const sameSnap = (a, b) => SNAP_KEYS.every(k => a[k] === b[k]);
const isGitName = name => name.toString('latin1').toLowerCase() === '.git';
const modeOf = st => (Number(st.mode) & 0o111 ? 0o755 : 0o644);
const torn = detail => new CopyStop('copy-torn', detail);
const bound = boundStop;

export const lstatB = (ctx, p) => ctx.fs.lstatSync(p, { bigint: true });

/** The error codes that say "nothing readable is there": a missing entry, a part of the path that is not a folder, a link met with `O_NOFOLLOW`, a folder opened as a file, a socket. Any other code (`EIO`, `EACCES`, `EMFILE` ...) is a failure and is thrown. */
const ABSENT_CODES = new Set(['ENOENT', 'ENOTDIR', 'ELOOP', 'EISDIR', 'ENXIO']);
export const isAbsent = e => ABSENT_CODES.has(e?.code);

/** The names in a folder, as bytes, in byte order. */
export const namesOf = (ctx, dir) => ctx.fs.readdirSync(dir, { encoding: 'buffer' }).sort(Buffer.compare);

/** The names in a REAL folder (not a link to one), or none when it is missing or is something else; the kind comes from `lstat`. */
export function dirNamesOf(ctx, dir) {
  try {
    return lstatB(ctx, dir).isDirectory() ? namesOf(ctx, dir) : [];
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

/** The bytes of a file read between two `fstat` calls: `{ bytes, before, after }`. The kind is read from the descriptor. */
function readOnce(ctx, p) {
  const fd = ctx.fs.openSync(p, READ_FLAGS);
  try {
    const before = ctx.fs.fstatSync(fd, { bigint: true });
    if (!before.isFile()) throw torn('an entry changed its kind');
    if (before.size > BigInt(ctx.bounds.fileBytes)) throw bound('fileBytes', 'a file is over the size bound');
    const bytes = ctx.fs.readFileSync(fd);
    return { bytes, before: snapOf(before), after: snapOf(ctx.fs.fstatSync(fd, { bigint: true })), mode: before.mode };
  } finally {
    ctx.fs.closeSync(fd);
  }
}

/** A file's bytes with its last `fstat` values; a change in size, time or inode between the two `fstat` calls means one more read, `READ_TRIES` at most, then `copy-torn`. */
export function readStable(ctx, p) {
  for (let attempt = 0; attempt < READ_TRIES; attempt += 1) {
    const r = readOnce(ctx, p);
    if (sameSnap(r.before, r.after) && BigInt(r.bytes.length) === r.after.size) return { bytes: r.bytes, snap: r.after, mode: r.mode };
  }
  throw torn('a file changed while it was read');
}

const smallBytes = (ctx, fd, max) => {
  const st = ctx.fs.fstatSync(fd, { bigint: true });
  return st.isFile() && st.size <= BigInt(max) ? ctx.fs.readFileSync(fd) : null;
};

function closeQuietly(ctx, fd) {
  if (fd !== null) ctx.fs.closeSync(fd);
}

/** A small file's bytes, or `null` when it is missing, a link, not a regular file, or over `max` (`isAbsent` codes only; any other error is thrown); never waits on a FIFO. */
export function readSmall(ctx, p, max) {
  let fd = null;
  try {
    fd = ctx.fs.openSync(p, READ_FLAGS);
    return smallBytes(ctx, fd, max);
  } catch (e) {
    if (isAbsent(e)) return null;
    throw e;
  } finally {
    closeQuietly(ctx, fd);
  }
}

/** Write `bytes` as a NEW file (O_EXCL), with exactly `mode` (no umask). */
export function writeNew(ctx, dest, bytes, mode) {
  const fd = ctx.fs.openSync(dest, NEW_FLAGS, mode);
  try {
    ctx.fs.writeSync(fd, bytes);
    ctx.fs.fchmodSync(fd, mode);
  } finally {
    ctx.fs.closeSync(fd);
  }
}

/** Add to the byte total of the copy; over the bound is `copy-bound`. */
export function addBytes(ctx, n) {
  ctx.counts.bytes += n;
  if (ctx.counts.bytes > ctx.bounds.copyBytes) throw bound('copyBytes', 'the copy is over the byte bound');
}

function addEntry(ctx) {
  ctx.counts.entries += 1;
  if (ctx.counts.entries > ctx.bounds.entries) throw bound('entries', 'the working folders are over the entry bound');
}

function copyFile(ctx, { src, dst, relKey }) {
  const r = readStable(ctx, src);
  addBytes(ctx, r.bytes.length);
  writeNew(ctx, dst, r.bytes, modeOf({ mode: r.mode }));
  ctx.snaps.set(relKey, r.snap);
  ctx.onCopied?.(relKey);
}

/** The text of a link; `EINVAL` means the entry stopped being a link after its `lstat`: the agent changed it, so the pass is torn. */
function readLinkText(ctx, src) {
  try {
    return ctx.fs.readlinkSync(src, { encoding: 'buffer' });
  } catch (e) {
    if (e?.code === 'EINVAL') throw torn('a link was replaced after it was listed');
    throw e;
  }
}

/** A link becomes a regular file that holds the link's target text (4096 bytes at most; a longer target leaves the link out). */
function copyLink(ctx, { src, dst, relKey }, st) {
  const text = readLinkText(ctx, src);
  if (text.length > MAX_LINK_TEXT) return leaveOut(ctx, relKey, st, 'special');
  addBytes(ctx, text.length);
  writeNew(ctx, dst, text, 0o644);
  ctx.snaps.set(relKey, snapOf(st));
  ctx.counts.links += 1;
  ctx.onCopied?.(relKey);
  return undefined;
}

function leaveOut(ctx, relKey, st, counter) {
  ctx.counts[counter] += 1;
  ctx.snaps.set(relKey, { kind: kindOf(st), left: true });
}

function copyDir(ctx, e, st, depth) {
  ctx.fs.mkdirSync(e.dst, { mode: 0o755 });
  ctx.snaps.set(e.relKey, snapOf(st));
  walkCopy(ctx, e, depth + 1);
}

const COPIERS = { dir: copyDir, file: (ctx, e) => copyFile(ctx, e), link: (ctx, e, st) => copyLink(ctx, e, st) };

function copyEntry(ctx, e, depth) {
  const st = lstatB(ctx, e.src);
  if (isGitName(e.name)) return leaveOut(ctx, e.relKey, st, 'nestedGit');
  addEntry(ctx);
  const copier = COPIERS[kindOf(st)];
  return copier === undefined ? leaveOut(ctx, e.relKey, st, 'special') : copier(ctx, e, st, depth);
}

const skipsGit = (depth, name) => depth === 0 && isGitName(name);
const entryOf = (dir, name) => ({ name, src: joinB(dir.src, name), dst: joinB(dir.dst, name), rel: joinB(dir.rel, name), relKey: keyOf(joinB(dir.rel, name)) });

/** The first walk of one folder: every entry, in byte order, copied or left out. The top `.git` is not walked (it is copied apart); `dir` = `{ src, dst, rel }` as bytes. */
export function walkCopy(ctx, dir, depth) {
  if (depth > ctx.bounds.depth) throw bound('depth', 'the working folders are deeper than the bound');
  for (const name of namesOf(ctx, dir.src)) {
    if (!skipsGit(depth, name)) copyEntry(ctx, entryOf(dir, name), depth);
  }
}

/** Copy one work tree: the root folder's values are taken before its listing; `{ src, dst }` are bytes. */
export function copyRoot(ctx, { src, dst, rel }) {
  const root = { src: Buffer.from(src), dst: Buffer.from(dst), rel: Buffer.from(rel) };
  ctx.snaps.set(keyOf(root.rel), snapOf(lstatB(ctx, root.src)));
  walkCopy(ctx, root, 0);
}

const isWalkable = was => was.kind === 'dir' && was.left !== true;

function checkEntry(ctx, e, seen) {
  const st = lstatB(ctx, e.src);
  const was = ctx.snaps.get(e.relKey);
  seen.add(e.relKey);
  if (was === undefined) throw torn('an entry appeared after it was listed');
  if (was.left === true ? was.kind !== kindOf(st) : !sameSnap(was, snapOf(st))) throw torn('an entry changed after its read');
  return was;
}

/** The second walk of one folder: lists again, takes `lstat` of each entry, no content; the names, kinds and the four values must equal the first walk's. */
function verifyDir(ctx, dir, depth, seen) {
  for (const name of namesOf(ctx, dir.src)) {
    if (skipsGit(depth, name)) continue;
    const e = entryOf(dir, name);
    if (isWalkable(checkEntry(ctx, e, seen))) verifyDir(ctx, e, depth + 1, seen);
  }
}

/** The second walk of one work tree; after it every entry the first walk saw must have been seen again (a deletion is a difference too). */
export function verifyRoot(ctx, { src, rel }, seen) {
  const root = { src: Buffer.from(src), dst: Buffer.alloc(0), rel: Buffer.from(rel) };
  const rootKey = keyOf(root.rel);
  const was = ctx.snaps.get(rootKey);
  if (was === undefined || !sameSnap(was, snapOf(lstatB(ctx, root.src)))) throw torn('a work folder changed after its listing');
  seen.add(rootKey);
  verifyDir(ctx, root, 0, seen);
}

/** After every root was verified: no entry of the first walk is unseen. */
export function verifyAllSeen(ctx, seen) {
  if (seen.size !== ctx.snaps.size) throw torn('an entry was deleted after its read');
}
