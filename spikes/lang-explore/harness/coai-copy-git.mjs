// The private copy's object store and its git calls (E10 PR 2, spec 5.3 steps 4 and 9): runs INSIDE the copy box, node builtins only; `coai-copy.mjs` is the entry.
//
// The loose objects and the pack files are copied as bytes, as NEW files; git in the copy builds each `.idx` and the index, so no index file of the agent ever reaches coai. Every git call runs under `prlimit` (memory, file size, CPU), with a timeout and SIGKILL, because a pack
// of 0.3 MiB can hold a 300 MiB file and ten tree objects can name 10^8 files (spec 2, measured). The expanded-size check bounds what git can make from the copy before coai checks a commit out.
import { CopyStop, addBytes, boundStop, dirNamesOf, joinB, readStable, writeNew } from './coai-copy-tree.mjs';

const HEX2 = /^[0-9a-f]{2}$/;
const HEX38 = /^[0-9a-f]{38}$/;
const PACK_NAME = /^pack-[0-9a-f]{40}\.pack$/;
const OUT_OF_MEMORY = /Out of memory|Cannot allocate memory/i;
const MAX_OUTPUT = 400 * 1024 * 1024;
const bound = boundStop;

// The shared launcher of the three spikes (policy-ab-quick/lib/proc.mjs, node built-ins only) is a byte copy beside this script (`crepo/bin/proc.mjs`): its `spawnTracked` starts git in a process group of its own and its `killTree` ends the whole tree. Without the copy no git runs: a git that
// could not be killed with its children is never started. (The copy is the pinned file: it is not changed for this script, so the timeout and the output bound are kept here, in `launcherOf`.)
const sharedProc = await import('./proc.mjs').then(m => ({ spawnTracked: m.spawnTracked, killTree: m.killTree }), () => null);

/**
 * The async launcher of a git call over the shared `{ spawnTracked, killTree }`: `(exe, args, { cwd, env, input, timeoutMs, maxBytes }) => Promise<{ code, stdout, stderr, timedOut, overflow }>`. At the timeout, or when stdout and stderr together pass `maxBytes`,
 * `killTree` ends the whole tree WHILE the child still runs (what was buffered is dropped at once and later output is ignored: the parent holds the bound and one read at most; `peakBytes` is the most it held), and the promise settles when the child has ended and its streams are closed (the descendant that held a pipe is dead by then). `code` is null for a child that a signal ended. A failure to start rejects.
 */
export const launcherOf = ({ spawnTracked, killTree }) => (exe, args, { cwd, env, input, timeoutMs, maxBytes }) => new Promise((resolve, reject) => {
  const child = spawnTracked(exe, args, { cwd, env });
  const out = [];
  const err = [];
  const state = { timedOut: false, overflow: false, size: 0, peak: 0 };
  const stop = () => killTree(child.pid, { log: line => process.stderr.write(`coai-copy: ${line}\n`) });
  const drop = () => { out.length = 0; err.length = 0; state.size = 0; };
  const timer = setTimeout(() => { state.timedOut = true; drop(); stop(); }, timeoutMs);
  const take = list => chunk => {
    if (state.timedOut || state.overflow) return;
    list.push(chunk);
    state.size += chunk.length;
    state.peak = Math.max(state.peak, state.size);
    if (state.size > maxBytes) { state.overflow = true; drop(); stop(); }
  };
  child.stdout.on('data', take(out));
  child.stderr.on('data', take(err));
  child.on('error', e => { clearTimeout(timer); reject(e); });
  child.on('close', code => {
    clearTimeout(timer);
    resolve({ code, stdout: Buffer.concat(out), stderr: Buffer.concat(err), timedOut: state.timedOut, overflow: state.overflow, peakBytes: state.peak });
  });
  child.stdin.on('error', () => {});
  child.stdin.end(input ?? '');
});

/** The default launcher of the pass: the one over the byte copy of `proc.mjs`, or `null` when it is not beside the script. */
export const defaultRun = sharedProc === null ? null : launcherOf(sharedProc);

/** One loose-object folder (`objects/<2 hex>`): its `<38 hex>` files as new files (mode 0444). */
function copyLooseFolder(ctx, src, dst) {
  const names = dirNamesOf(ctx, src).filter(n => HEX38.test(latin(n)));
  if (names.length === 0) return 0;
  ctx.fs.mkdirSync(dst, { mode: 0o755 });
  for (const name of names) {
    const r = readStable(ctx, joinB(src, name));
    addBytes(ctx, r.bytes.length);
    writeNew(ctx, joinB(dst, name), r.bytes, 0o444);
  }
  return names.length;
}

/** The loose objects (spec 5.2): `objects/<2 hex>/<38 hex>` as bytes; over `looseObjects` is `copy-bound`. */
export function copyLoose(ctx, srcObjects, dstObjects) {
  let total = 0;
  for (const folder of dirNamesOf(ctx, srcObjects).filter(n => HEX2.test(latin(n)))) {
    total += copyLooseFolder(ctx, joinB(srcObjects, folder), joinB(dstObjects, folder));
    if (total > ctx.bounds.looseObjects) throw bound('looseObjects', 'the repository holds more loose objects than the bound');
  }
  ctx.counts.objects = total;
}

/** The packs (`pack-<40 hex>.pack`) as bytes, 50 at most; -> their names. The `.idx` files are not taken: git builds them. */
export function copyPacks(ctx, srcPack, dstPack) {
  const names = dirNamesOf(ctx, srcPack).filter(n => PACK_NAME.test(latin(n)));
  if (names.length > ctx.bounds.packs) throw bound('packs', 'the repository holds more packs than the bound');
  for (const name of names) {
    const r = readStable(ctx, joinB(srcPack, name));
    addBytes(ctx, r.bytes.length);
    writeNew(ctx, joinB(dstPack, name), r.bytes, 0o444);
  }
  ctx.counts.packs = names.length;
  return names.map(latin);
}

const latin = b => b.toString('latin1');
const endedEarly = r => r.timedOut === true || r.overflow === true || r.code === null;
const failedEnd = (r, allowFail) => !(allowFail || r.code === 0);

/** What a git call's ending says: a timeout, a signal, a full output buffer or a memory limit is `copy-bound`; any other failure is `copy-torn`. A failure to start git is thrown by the launcher (a harness error). */
function judge(r, name, allowFail) {
  if (endedEarly(r) || OUT_OF_MEMORY.test(r.stderr.toString('latin1'))) throw bound('git', 'git ended by a timeout, a signal or a memory limit', name);
  if (failedEnd(r, allowFail)) throw new CopyStop('copy-torn', 'git could not read the copy', name);
  return { status: r.code, stdout: r.stdout };
}

/** One git call, as `prlimit --as --fsize --cpu -- git <args>` (exe + argv) through the shared `run`: `gitTimeoutMs` and `MAX_OUTPUT` end it with the kill of its whole process tree, and the call settles when git has ended and its pipes are closed. -> `{ status, stdout }` (stdout is bytes). */
export async function runGit(ctx, name, args, { cwd, input, allowFail = false } = {}) {
  if (typeof ctx.run !== 'function') throw new Error('the shared launcher proc.mjs is not beside the copy script: git is not started');
  const b = ctx.bounds;
  const argv = [`--as=${b.gitMemBytes}`, `--fsize=${b.gitFileBytes}`, `--cpu=${b.gitCpuSeconds}`, '--', ctx.spec.git, ...args];
  const r = await ctx.run(ctx.spec.prlimit, argv, { cwd, env: ctx.env, input, timeoutMs: b.gitTimeoutMs, maxBytes: MAX_OUTPUT });
  return judge(r, name, allowFail);
}

/** `index-pack --threads=1` on each copied pack, in the copy: git writes the `.idx` (and `.rev`) beside it. */
export async function indexPacks(ctx, packNames) {
  for (const name of packNames) await runGit(ctx, 'index-pack', ['index-pack', '--threads=1', `${ctx.spec.final.work}/.git/objects/pack/${name}`], { cwd: ctx.spec.final.work });
}

/** `cat-file --batch-all-objects --batch-check`: every object's type and size. 200,000 objects at most, none over `objectBytes`, 256 MiB of trees and commits in all. -> `{ sizes, trees, commits }`. */
async function listObjects(ctx) {
  const out = (await runGit(ctx, 'cat-file', ['cat-file', '--batch-all-objects', '--batch-check'], { cwd: ctx.spec.final.work })).stdout.toString('latin1');
  const lines = out.split('\n').filter(l => l !== '');
  if (lines.length > ctx.bounds.objects) throw bound('objects', 'the repository holds more objects than the bound');
  const listing = { sizes: new Map(), trees: [], commits: [], bytes: 0 };
  for (const line of lines) addListed(ctx, listing, line.split(' '));
  return listing;
}

const COUNTED = Object.freeze({ tree: 'trees', commit: 'commits' });
const badSize = (ctx, n) => !(n >= 0) || n > ctx.bounds.objectBytes;

function addListed(ctx, listing, [oid, type, size]) {
  const n = Number(size);
  if (badSize(ctx, n)) throw bound('objectBytes', 'an object is over the size bound');
  listing.sizes.set(oid, n);
  const key = COUNTED[type];
  if (key === undefined) return;
  listing[key].push(oid);
  listing.bytes += n;
  if (listing.bytes > ctx.bounds.readBytes) throw bound('readBytes', 'the trees and commits are over the byte bound');
}

/** The objects of a `cat-file --batch` output: `{ oid, type, content }` each; an object that is missing is `copy-torn`. */
function* parseBatch(buf) {
  for (let at = 0; at < buf.length;) {
    const eol = buf.indexOf(10, at);
    const [oid, type, size] = buf.subarray(at, eol).toString('latin1').split(' ');
    if (type === undefined || type === 'missing') throw new CopyStop('copy-torn', 'an object is missing', 'cat-file');
    yield { oid, content: buf.subarray(eol + 1, eol + 1 + Number(size)) };
    at = eol + 1 + Number(size) + 1;
  }
}

/** One `cat-file --batch` for the given objects: -> `Map(oid -> content)`. */
async function fetchObjects(ctx, oids) {
  if (oids.length === 0) return new Map();
  const out = (await runGit(ctx, 'cat-file', ['cat-file', '--batch'], { cwd: ctx.spec.final.work, input: `${oids.join('\n')}\n` })).stdout;
  return new Map([...parseBatch(out)].map(o => [o.oid, o.content]));
}

/** Where the mode, the name and the 20-byte id of the entry at `at` end: `{ space, nul }`; an entry that is cut short is `copy-torn`. */
function entryEnds(raw, at) {
  const space = raw.indexOf(32, at);
  const nul = space < 0 ? -1 : raw.indexOf(0, space);
  if (nul < 0 || nul + 21 > raw.length) throw new CopyStop('copy-torn', 'a tree object is malformed', 'cat-file');
  return { space, nul };
}

/** The entries of a tree object: `{ mode, oid }` each (the names are not needed); a malformed tree is `copy-torn`. */
export function treeEntries(raw) {
  const entries = [];
  for (let at = 0; at < raw.length;) {
    const { space, nul } = entryEnds(raw, at);
    entries.push({ mode: raw.subarray(at, space).toString('latin1'), oid: raw.subarray(nul + 1, nul + 21).toString('hex') });
    at = nul + 21;
  }
  return entries;
}

/** What one entry adds to its tree: a submodule is one entry of 0 bytes, a blob one entry of its size, a tree one entry and what it expands to. */
function entryCost(ctx, known, e, depth) {
  if (e.mode === '160000') return { entries: 1, bytes: 0, depth: 0 };
  if (e.mode === '40000') {
    const c = expand(ctx, known, e.oid, depth + 1);
    return { entries: 1 + c.entries, bytes: c.bytes, depth: c.depth };
  }
  const size = known.sizes.get(e.oid);
  if (size === undefined) throw new CopyStop('copy-torn', 'a tree names a missing object', 'cat-file');
  return { entries: 1, bytes: size, depth: 0 };
}

function expandTree(ctx, known, raw, depth) {
  const total = { entries: 0, bytes: 0, depth: 1 };
  for (const e of treeEntries(raw)) {
    const c = entryCost(ctx, known, e, depth);
    Object.assign(total, { entries: total.entries + c.entries, bytes: total.bytes + c.bytes, depth: Math.max(total.depth, c.depth + 1) });
    checkTotal(ctx, total);
  }
  return total;
}

const checkTotal = (ctx, t) => {
  if (t.entries > ctx.bounds.treeEntries) throw bound('treeEntries', 'a commit expands to more files than the bound');
  if (t.bytes > ctx.bounds.treeBytes) throw bound('treeBytes', 'a commit expands to more bytes than the bound');
};

/** The entries, bytes and levels a tree expands to, computed ONCE per tree (a tree that is met again costs one lookup); over a bound is `copy-bound`, a tree that names a missing object is `copy-torn`. */
function expand(ctx, known, oid, depth) {
  const hit = known.memo.get(oid);
  if (hit !== undefined) return hit;
  if (depth > ctx.bounds.treeDepth) throw bound('treeDepth', 'a tree is deeper than the bound');
  const raw = known.objects.get(oid);
  if (raw === undefined) throw new CopyStop('copy-torn', 'a tree is missing', 'cat-file');
  const total = expandTree(ctx, known, raw, depth);
  known.memo.set(oid, total);
  return total;
}

const rootTreeOf = raw => /^tree ([0-9a-f]{40})\n/.exec(raw.toString('latin1'))?.[1];

/** The expanded-size check (spec 5.3): the root tree of EVERY commit of the copy stays inside the entry, byte and level bounds. */
export async function expandedCheck(ctx) {
  const listing = await listObjects(ctx);
  const objects = await fetchObjects(ctx, [...listing.trees, ...listing.commits]);
  const known = { sizes: listing.sizes, objects, memo: new Map() };
  for (const oid of listing.commits) {
    const root = rootTreeOf(objects.get(oid));
    if (root === undefined) throw new CopyStop('copy-torn', 'a commit has no tree', 'cat-file');
    const c = expand(ctx, known, root, 1);
    ctx.counts.treeEntries = Math.max(ctx.counts.treeEntries, c.entries);
    ctx.counts.treeBytes = Math.max(ctx.counts.treeBytes, c.bytes);
  }
}

/** `fsck --connectivity-only --no-dangling` in the copy. */
export const fsckCopy = async ctx => runGit(ctx, 'fsck', ['fsck', '--connectivity-only', '--no-dangling'], { cwd: ctx.spec.final.work });

/** `read-tree HEAD` in one work tree of the copy when its HEAD names a commit; the index is git's own, built from `HEAD`. */
export async function readTreeIn(ctx, cwd) {
  const head = await runGit(ctx, 'rev-parse', ['rev-parse', '-q', '--verify', 'HEAD^{commit}'], { cwd, allowFail: true });
  if (head.status === 0) await runGit(ctx, 'read-tree', ['read-tree', 'HEAD'], { cwd });
}
