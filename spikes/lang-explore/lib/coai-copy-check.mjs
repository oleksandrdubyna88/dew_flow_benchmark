// The host's own check of the staging folder (E10 PR 2, spec 5.4 step 3): `lstat` only, never a follow of a link. The script handled hostile input in its box, so its word is not enough: what coai's box will bind is looked at again here, by the host.
// A problem is a value `{ rule, problem }`: `copy-verify` for a shape that must not be there, `copy-bound` for a staging folder over `stagedBytes` or `stagedEntries`. `problem` is a fixed sentence, never a name or a content.
import nodeFs from 'node:fs';
import path from 'node:path';
import { COAI_GIT_CONFIG } from './coai-box.mjs';
import { COPY_BOUNDS } from './coai-copy-box.mjs';

const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = nodeFs.constants;
const TOP = new Set(['work', 'wt']);
const GIT_FILES = new Set(['HEAD', 'config', 'index']);
const WORKTREE_META = new Set(['HEAD', 'commondir', 'gitdir', 'index']);
const PACK_FILE = /^pack-[0-9a-f]{40}\.(pack|idx|rev)$/;
const HEX2 = /^[0-9a-f]{2}$/;
const HEX38 = /^[0-9a-f]{38}$/;
const REF_TEXT = /^[0-9a-f]{40}\n$/;
const REF_BYTES = 41;
/** The id of a worktree: the first character is a letter, a digit or `_` (so `.` and `..` are never an id). */
const WORKTREE_ID = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;
const isGit = name => name.toLowerCase() === '.git';
const verify = problem => ({ rule: 'copy-verify', problem });

const inWork = parts => parts[0] === 'work' && parts[1] === '.git';
const PLACES = Object.freeze([
  [parts => inWork(parts) && parts.length === 2, 'git'],
  [parts => inWork(parts), 'in-git'],
  [parts => parts[0] === 'wt' && parts[2] === '.git' && parts.length === 3, 'wt-git'],
]);

/** Where an entry is, by its path under the staging folder: `['work', '.git', 'objects', 'pack', 'x']`. */
const kindOfPath = parts => PLACES.find(([test]) => test(parts))?.[1] ?? 'plain';

const GIT_ALLOWED = { git: (st, name) => isGit(name) && st.isDirectory(), 'wt-git': (st, name) => isGit(name) && st.isFile() };
const gitNameOk = (place, st, name) => !isGit(name) || GIT_ALLOWED[place]?.(st, name) === true;

/** The kind checks, each `[test, sentence]`: the entry has the problem when the test says so. */
const KIND_CHECKS = Object.freeze([
  [(st) => st.isSymbolicLink(), 'a symbolic link is in the copy'],
  [(st) => !st.isFile() && !st.isDirectory() && !st.isSymbolicLink(), 'a special file is in the copy'],
  [(st) => st.isFile() && st.nlink > 1, 'a file has more than one hard link'],
]);

/** The problem of one entry from its own `lstat` and its place; `null` when there is none. */
function entryProblem(st, parts) {
  const name = parts[parts.length - 1];
  const place = kindOfPath(parts);
  const kind = KIND_CHECKS.find(([test]) => test(st));
  if (kind !== undefined) return verify(kind[1]);
  if (!gitNameOk(place, st, name)) return verify('an entry named .git is where none may be');
  return place === 'in-git' ? gitShapeProblem(parts, st) : null;
}

// The allow-list below `work/.git` (spec 5.4 step 3): a shape that is not listed here is a problem. Each area gives `(rest, st) => allowed`, `rest` = the parts below the area folder (never empty).
const isFolder = st => st.isDirectory();
const looseName = ([folder, file]) => HEX2.test(folder) && HEX38.test(file);
const objectFile = (st, rest) => st.isFile() && (rest[0] === 'pack' ? PACK_FILE.test(rest[1]) : looseName(rest));
const OBJECT_SHAPES = Object.freeze([(st, [a]) => isFolder(st) && (a === 'pack' || HEX2.test(a)), objectFile]);
const refFile = st => st.isFile() && st.size === REF_BYTES;
const REF_SHAPES = Object.freeze([(st, [kind]) => isFolder(st) && (kind === 'heads' || kind === 'tags')]);
const WORKTREE_SHAPES = Object.freeze([(st, [id]) => isFolder(st) && WORKTREE_ID.test(id), (st, [, file]) => st.isFile() && WORKTREE_META.has(file)]);

/** `shapes` is indexed by the depth below the area; `deeper` answers for a depth the list does not reach. */
const areaOk = (shapes, deeper) => (rest, st) => {
  const shape = shapes[rest.length - 1];
  return shape === undefined ? deeper(st) : shape(st, rest);
};

const never = () => false;
const AREAS = new Map([
  ['objects', areaOk(OBJECT_SHAPES, never)],
  ['refs', areaOk(REF_SHAPES, st => isFolder(st) || refFile(st))],
  ['worktrees', areaOk(WORKTREE_SHAPES, never)],
]);

/** `work/.git/<name>` with nothing below it: the three areas are folders, `HEAD`, `config` and `index` are files, any other name is not allowed. */
const topOk = (name, st) => (AREAS.has(name) ? isFolder(st) : GIT_FILES.has(name) && st.isFile());

function gitShapeProblem(parts, st) {
  const [area, ...rest] = parts.slice(2);
  const ok = rest.length === 0 ? topOk(area, st) : (AREAS.get(area) ?? never)(rest, st);
  return ok ? null : verify('a name or a kind in .git is not one the copy may hold');
}

/** Every entry under `dir`, depth first, as `{ parts, st }`. */
function* entries(fs, dir, parts = []) {
  for (const name of fs.readdirSync(path.join(dir, ...parts)).sort()) {
    const here = [...parts, name];
    const st = fs.lstatSync(path.join(dir, ...here));
    yield { parts: here, st };
    if (st.isDirectory()) yield* entries(fs, dir, here);
  }
}

const readNoFollow = (fs, p) => {
  let fd = null;
  try {
    fd = fs.openSync(p, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
    return fs.fstatSync(fd).isFile() ? fs.readFileSync(fd) : null;
  } catch (e) {
    return null;
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
};

const textOf = (fs, p) => readNoFollow(fs, p)?.toString('utf8') ?? null;

function configProblem(fs, dir) {
  const got = readNoFollow(fs, path.join(dir, 'work', '.git', 'config'));
  return got !== null && got.equals(Buffer.from(COAI_GIT_CONFIG)) ? [] : [verify('the repository config is not the host text')];
}

function topProblems(fs, dir) {
  return fs.readdirSync(dir).filter(n => !TOP.has(n)).map(() => verify('the staging folder holds a name that is not work or wt'));
}

const names = (fs, p) => {
  try {
    return fs.readdirSync(p);
  } catch (e) {
    return [];
  }
};

const escapeRe = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const gitdirRe = final => new RegExp(`^${escapeRe(final.wt)}/([^/\\n]+)/\\.git\\n$`);

const gitdirMatch = (fs, meta, final) => gitdirRe(final).exec(textOf(fs, path.join(meta, 'gitdir')) ?? '');
const idProblem = (id, match) => (WORKTREE_ID.test(id) && match !== null ? [] : [verify('a worktree gitdir is not the host text')]);
const commondirProblem = (fs, meta) => (textOf(fs, path.join(meta, 'commondir')) === '../..\n' ? [] : [verify('a worktree commondir is not the host text')]);

function dotGitProblem(fs, dir, final, { id, match }) {
  if (match === null) return [];
  const want = `gitdir: ${final.work}/.git/worktrees/${id}\n`;
  return textOf(fs, path.join(dir, 'wt', match[1], '.git')) === want ? [] : [verify('a worktree .git file is not the host text')];
}

/** The texts of one linked worktree, which only the host writes: the `.git` file of its folder and the `commondir` and `gitdir` of its metadata. */
function worktreeProblems(fs, dir, final, id) {
  const meta = path.join(dir, 'work', '.git', 'worktrees', id);
  const match = gitdirMatch(fs, meta, final);
  return [...idProblem(id, match), ...commondirProblem(fs, meta), ...dotGitProblem(fs, dir, final, { id, match })];
}

function linkedProblems(fs, dir, final) {
  return names(fs, path.join(dir, 'work', '.git', 'worktrees')).flatMap(id => worktreeProblems(fs, dir, final, id));
}


const isRefFile = ({ parts, st }) => st.isFile() && parts.length >= 5 && parts.slice(0, 3).join('/') === 'work/.git/refs';

/** A loose ref file is 40 hex and a line feed. */
function refTextProblem(fs, dir, e) {
  if (!isRefFile(e)) return [];
  return REF_TEXT.test(textOf(fs, path.join(dir, ...e.parts)) ?? '') ? [] : [verify('a loose ref is not 40 hex and a line feed')];
}

/** The folders of `wt/` that the metadata of a listed worktree names. */
function listedFolders(fs, dir, final) {
  const metaDir = path.join(dir, 'work', '.git', 'worktrees');
  const ids = names(fs, metaDir).filter(id => WORKTREE_ID.test(id));
  return new Set(ids.map(id => gitdirMatch(fs, path.join(metaDir, id), final)?.[1]));
}

/** Every name in `wt/` must be the folder of a listed worktree; any other name there is a problem. */
function wtProblems(fs, dir, final) {
  const listed = listedFolders(fs, dir, final);
  return names(fs, path.join(dir, 'wt')).filter(n => !listed.has(n)).map(() => verify('a name in wt is not the folder of a listed worktree'));
}

/** The staging bound over the totals `t` = `{ count, bytes }` that the one walk counted. */
function sizeProblems(t, bounds) {
  if (t.count > bounds.stagedEntries) return [{ rule: 'copy-bound', problem: 'the copy is over the staging entry bound', bound: 'stagedEntries' }];
  return t.bytes > bounds.stagedBytes ? [{ rule: 'copy-bound', problem: 'the copy is over the staging byte bound', bound: 'stagedBytes' }] : [];
}

/**
 * Every problem of the staging folder `dir`, by `lstat` only (spec 5.4 step 3): a symbolic link; a FIFO, socket or device; a regular file with `nlink` over 1; an entry named `.git` other than `work/.git` (a folder) and `wt/<name>/.git` (a file); a name in
 * `work/.git` outside `HEAD`, `config`, `index`, `objects`, `refs`, `worktrees`; a name in `worktrees/<id>/` outside `HEAD`, `commondir`, `gitdir`, `index`; a name in `objects/pack` that is not a pack, `.idx` or `.rev`; `work/.git/config` (opened with
 * `O_NOFOLLOW`) not byte-equal to `COAI_GIT_CONFIG`; a `.git` file, `commondir` or `gitdir` that is not the expected host text (`final` = the final paths of the work and wt folders). The staging bound comes with `copy-bound`.
 */
export function copyProblems(dir, { final, bounds = COPY_BOUNDS, fs = nodeFs }) {
  const found = [...topProblems(fs, dir), ...configProblem(fs, dir), ...linkedProblems(fs, dir, final), ...wtProblems(fs, dir, final)];
  let totals = { count: 0, bytes: 0 };
  for (const e of entries(fs, dir)) {
    totals = { count: totals.count + 1, bytes: totals.bytes + (e.st.isFile() ? e.st.size : 0) };
    const problem = entryProblem(e.st, e.parts);
    if (problem !== null) found.push(problem);
    found.push(...refTextProblem(fs, dir, e));
  }
  return [...found, ...sizeProblems(totals, bounds)];
}
