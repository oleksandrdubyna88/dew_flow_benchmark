// The rig of T-EP13 (E10 PR 2): a source repository and its work folders in a temp folder, the staging folder of the host, and the script's functions run in this process (no bwrap) or as a child process. Real git, real files; no login, no network.
import { spawnSync } from 'node:child_process';
import { copyFileSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';
import { COAI_GIT_CONFIG } from '../lib/coai-box.mjs';
import { layoutPaths } from '../../minigit-bench/lib/sandbox.mjs';
import { ok } from '../../minigit-bench/lib/result.mjs';
import { COPY_BOUNDS } from '../lib/coai-copy-box.mjs';
import { prepareCopy } from '../lib/coai-copy.mjs';
import { runCopy } from '../harness/coai-copy.mjs';
import { killTree, spawnTracked } from '../../policy-ab-quick/lib/proc.mjs';
import { launcherOf } from '../harness/coai-copy-git.mjs';

/** The git launcher of the script over the shared `proc.mjs` (in the box the script finds its byte copy beside it; here the repository's own). */
export const sharedRun = launcherOf({ spawnTracked, killTree });

const HARNESS = fileURLToPath(new URL('../harness/', import.meta.url));
const PROC = fileURLToPath(new URL('../../policy-ab-quick/lib/proc.mjs', import.meta.url));

/** The script folder as the host makes it for the box (`crepo/bin`): the three script files and the byte copy of the shared `proc.mjs`; made once per process. */
let scriptDir = null;
export function scriptFolder() {
  if (scriptDir === null) {
    scriptDir = tmpDir('ep13-bin');
    for (const n of ['coai-copy.mjs', 'coai-copy-git.mjs', 'coai-copy-tree.mjs']) copyFileSync(path.join(HARNESS, n), path.join(scriptDir, n));
    copyFileSync(PROC, path.join(scriptDir, 'proc.mjs'));
  }
  return scriptDir;
}
const GIT = '/usr/bin/git';
const PRLIMIT = '/usr/bin/prlimit';

const gitEnv = home => ({
  PATH: '/usr/bin:/bin', HOME: home, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', LANG: 'C.UTF-8',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid',
});

/** One git call on the host: stdout (trimmed), or a throw with git's stderr. `input` is the stdin text. */
export function git(cwd, args, { home = cwd, input } = {}) {
  const r = spawnSync(GIT, args, { cwd, env: gitEnv(home), input, encoding: 'utf8', timeout: 60_000, maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} in ${cwd}: ${r.stderr}`);
  return r.stdout.trim();
}

/** The source: `live.work` is a repository on branch `main` (no commit yet), `live.wt` an empty folder; `final` is where the staging folder is (outside the source, so the two can be compared). */
export function makeSource(prefix) {
  const root = tmpDir(prefix);
  const at = (...p) => path.join(root, ...p);
  const live = { work: at('src', 'work'), wt: at('src', 'wt') };
  const final = { work: at('stage', 'work'), wt: at('stage', 'wt') };
  for (const d of [live.work, live.wt]) mkdirSync(d, { recursive: true });
  git(live.work, ['init', '-q', '-b', 'main'], { home: root });
  return { root, live, final, at, git: (...args) => git(live.work, args, { home: root }) };
}

/** Write the files of a map `{ 'a/b.txt': 'text' }` below `dir`. */
export function writeTree(dir, files) {
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), text);
  }
}

/** A commit of the given files in the source's work tree. -> the commit id. */
export function commitFiles(src, files, message = 'c') {
  writeTree(src.live.work, files);
  src.git('add', '-A');
  src.git('commit', '-q', '-m', message);
  return src.git('rev-parse', 'HEAD');
}

/** A linked worktree under `live.wt`, written the way the agent's box shows it: its `.git` file names the metadata at the FINAL path (in production the live and final paths are the same). */
export function addWorktree(src, name = 'wt1', rev = 'HEAD') {
  const dir = path.join(src.live.wt, name);
  src.git('worktree', 'add', '-q', '--detach', dir, rev);
  const id = path.basename(src.git('rev-parse', '--git-path', `worktrees/${name}`).trim());
  writeFileSync(path.join(dir, '.git'), `gitdir: ${src.final.work}/.git/worktrees/${id}\n`);
  return { dir, id };
}

/** The staging folder as the host makes it before the box runs (spec 5.3): the folders git needs and the host's config. Made again each call: the old one is removed. */
export function stage(src) {
  rmSync(path.join(src.root, 'stage'), { recursive: true, force: true });
  for (const d of ['work/.git/objects/pack', 'work/.git/refs/heads', 'work/.git/refs/tags', 'wt']) mkdirSync(path.join(src.root, 'stage', d), { recursive: true });
  writeFileSync(path.join(src.final.work, '.git', 'config'), COAI_GIT_CONFIG, { mode: 0o444 });
}

export const specOf = (src, bounds = {}) => ({ live: src.live, final: src.final, bounds: { ...COPY_BOUNDS, ...bounds }, git: GIT, prlimit: PRLIMIT });

/** The script's whole pass, in this process: stage, then `runCopy`. `bounds` overrides some of `COPY_BOUNDS`; `seams` are the script's seams. */
export async function copyNow(src, { bounds = {}, seams = {} } = {}) {
  stage(src);
  return runCopy(specOf(src, bounds), { env: gitEnv(src.root), run: sharedRun, ...seams });
}

/** The script as a CHILD process (`node coai-copy.mjs spec.json`), with a timeout: a walk that waits on a FIFO fails the test and does not hang it. -> `{ line, status, signal }`. */
export function copyInChild(src, { bounds = {}, timeoutMs = 60_000 } = {}) {
  stage(src);
  const specFile = src.at('spec.json');
  writeFileSync(specFile, JSON.stringify(specOf(src, bounds)));
  const r = spawnSync(process.execPath, [path.join(scriptFolder(), 'coai-copy.mjs'), specFile], { env: gitEnv(src.root), encoding: 'utf8', timeout: timeoutMs, killSignal: 'SIGKILL' });
  return { line: r.stdout.trim() === '' ? null : JSON.parse(r.stdout.trim().split('\n').pop()), status: r.status, signal: r.signal, stderr: r.stderr };
}

/** A git call in the staged copy, with the same trusted environment coai's box gives (the guard's keys). */
export const stagedGit = (src, args, cwd = src.final.work) => git(cwd, args, { home: src.root });

/** Every path below `dir` (relative), with its kind: `[['a', 'dir'], ['a/b', 'file']]`, sorted; `lstat` only. */
export function listing(dir, rel = '') {
  return readdirSync(path.join(dir, rel)).sort().flatMap(name => {
    const here = path.join(rel, name);
    const st = lstatSync(path.join(dir, here));
    const kind = st.isSymbolicLink() ? 'link' : st.isDirectory() ? 'dir' : st.isFile() ? 'file' : 'special';
    return [[here, kind], ...(kind === 'dir' ? listing(dir, here) : [])];
  });
}

export const textAt = file => readFileSync(file, 'utf8');
export const staged = (src, ...p) => path.join(src.final.work, ...p);
export const stagedWt = (src, ...p) => path.join(src.final.wt, ...p);

const SCRIPTS = Object.freeze({ coaiCopy: `${HARNESS}coai-copy.mjs`, coaiCopyGit: `${HARNESS}coai-copy-git.mjs`, coaiCopyTree: `${HARNESS}coai-copy-tree.mjs`, coaiCopyProc: PROC });

/** A session's copy folders as `prepareCopy` makes them, with generation `old` in `live/` (`GEN_FILES`: a working file in `work` and one in the worktree `w1`). `layout` is a real layout, so the host functions run on their real paths. */
export function copySession(prefix) {
  const root = tmpDir(prefix);
  const layout = layoutPaths(root, 'r1');
  mkdirSync(layout.dir, { recursive: true });
  const made = prepareCopy({ layout, harnessSources: SCRIPTS });
  if (made.ok === false) throw new Error(made.reason);
  const live = path.join(layout.crepo, 'live');
  mkdirSync(path.join(live, 'wt', 'w1'));
  for (const rel of GEN_FILES) writeFileSync(path.join(live, rel), 'old');
  return { root, layout, crepo: layout.crepo, live, gens: () => GEN_FILES.map(rel => readFileSync(path.join(live, rel), 'utf8')) };
}

/** The two files that tell the generations apart: a working file of `work` and one of the worktree `w1` (a `wt` folder holds worktree folders only, as the host's check demands). */
const GEN_FILES = Object.freeze(['work/GEN.txt', 'wt/w1/GEN.txt']);

/** The staging folder of a swap test, made by hand: generation `new`, with the one worktree `w1` as the script makes it (the host's texts). */
export function stageNew(session) {
  const { layout, crepo } = session;
  const next = path.join(crepo, 'next');
  const meta = path.join(next, 'work', '.git', 'worktrees', 'w1');
  mkdirSync(meta, { recursive: true });
  mkdirSync(path.join(next, 'wt', 'w1'), { recursive: true });
  writeFileSync(path.join(meta, 'commondir'), '../..\n');
  writeFileSync(path.join(meta, 'gitdir'), `${layout.wt}/w1/.git\n`);
  writeFileSync(path.join(next, 'wt', 'w1', '.git'), `gitdir: ${layout.work}/.git/worktrees/w1\n`);
  for (const rel of GEN_FILES) writeFileSync(path.join(next, rel), 'new');
}

const SCRIPT_LINE = { ok: true, rule: null, git: null, counts: {} };

/** A stand-in for the launcher of the box: it builds generation `new` in `next/` (as the script would), and answers with the line `lines[call]` (the last one repeats). */
export function stubRun(session, lines = [SCRIPT_LINE]) {
  const calls = [];
  const run = async () => {
    const line = lines[Math.min(calls.length, lines.length - 1)];
    calls.push(line);
    if (line.ok) stageNew(session);
    return ok({ code: 0, signal: null, timedOut: false, stdout: `${JSON.stringify(line)}\n`, stderr: '' });
  };
  return { run, calls };
}

/** The seams of `refreshCopy` for a test with no bwrap: the final paths are the layout's, the box is the stand-in. */
export const refreshSeams = (session, run, extra = {}) => ({ run, exists: () => true, spec: { live: { work: '/l/w', wt: '/l/t' }, final: { work: session.layout.work, wt: session.layout.wt }, bounds: COPY_BOUNDS }, ...extra });

export const refreshArgs = (session, over = {}) => ({ layout: session.layout, operatorHome: '/h', nodeDir: '/n', cellId: 'cell-r1-coai', tool: 'open', id: 7, ...over });
