// The host's own check of the staging folder (E10 PR 2, spec 5.4 step 3): `lstat` only, never a follow of a link. The script handled hostile input in its box, so its word is not enough: what coai's box will bind is looked at again here, by the host.
// A problem is a value `{ rule, problem }`: `copy-verify` for a shape that must not be there, `copy-bound` for a staging folder over `stagedBytes` or `stagedEntries`. `problem` is a fixed sentence, never a name or a content.
import nodeFs from 'node:fs';
import path from 'node:path';
import { COAI_GIT_CONFIG } from './coai-box.mjs';
import { COPY_BOUNDS } from './coai-copy-box.mjs';

const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = nodeFs.constants;
const TOP = new Set(['work', 'wt']);
const GIT_TOP = new Set(['HEAD', 'config', 'index', 'objects', 'refs', 'worktrees']);
const WORKTREE_META = new Set(['HEAD', 'commondir', 'gitdir', 'index']);
const PACK_FILE = /^pack-[0-9a-f]{40}\.(pack|idx|rev)$/;
const WORKTREE_ID = /^[A-Za-z0-9._-]{1,100}$/;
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
  return place === 'in-git' ? gitNameProblem(parts) : null;
}

/** The name rules inside `work/.git`: `[applies, allowed, sentence]`, `inner` = the parts below `work/.git`. */
const NAME_RULES = Object.freeze([
  [(inner) => inner.length === 1, (name) => GIT_TOP.has(name), 'a name in .git is not one the copy may hold'],
  [(inner) => inner[0] === 'worktrees' && inner.length === 3, (name) => WORKTREE_META.has(name), 'a name in a worktree folder is not one the copy may hold'],
  [(inner) => inner[0] === 'objects' && inner[1] === 'pack' && inner.length === 3, (name) => PACK_FILE.test(name), 'a name in objects/pack is not a pack or its index'],
]);

function gitNameProblem(parts) {
  const name = parts[parts.length - 1];
  const inner = parts.slice(2);
  const broken = NAME_RULES.find(([applies, allowed]) => applies(inner) && !allowed(name));
  return broken === undefined ? null : verify(broken[2]);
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

const totalsOf = (fs, dir) => [...entries(fs, dir)].reduce((t, { st }) => ({ count: t.count + 1, bytes: t.bytes + (st.isFile() ? st.size : 0) }), { count: 0, bytes: 0 });

function sizeProblems(fs, dir, bounds) {
  const t = totalsOf(fs, dir);
  return t.count > bounds.stagedEntries || t.bytes > bounds.stagedBytes ? [{ rule: 'copy-bound', problem: 'the copy is over the staging bound' }] : [];
}

/**
 * Every problem of the staging folder `dir`, by `lstat` only (spec 5.4 step 3): a symbolic link; a FIFO, socket or device; a regular file with `nlink` over 1; an entry named `.git` other than `work/.git` (a folder) and `wt/<name>/.git` (a file); a name in
 * `work/.git` outside `HEAD`, `config`, `index`, `objects`, `refs`, `worktrees`; a name in `worktrees/<id>/` outside `HEAD`, `commondir`, `gitdir`, `index`; a name in `objects/pack` that is not a pack, `.idx` or `.rev`; `work/.git/config` (opened with
 * `O_NOFOLLOW`) not byte-equal to `COAI_GIT_CONFIG`; a `.git` file, `commondir` or `gitdir` that is not the expected host text (`final` = the final paths of the work and wt folders). The staging bound comes with `copy-bound`.
 */
export function copyProblems(dir, { final, bounds = COPY_BOUNDS, fs = nodeFs }) {
  const found = [...topProblems(fs, dir), ...configProblem(fs, dir), ...linkedProblems(fs, dir, final)];
  for (const { st, parts } of entries(fs, dir)) {
    const problem = entryProblem(st, parts);
    if (problem !== null) found.push(problem);
  }
  return [...found, ...sizeProblems(fs, dir, bounds)];
}
