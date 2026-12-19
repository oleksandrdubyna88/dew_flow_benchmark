// The copy box (E10 PR 2, spec 5.3): the bwrap argv, the environment, the spec and the bounds of the box that runs `harness/coai-copy.mjs`. Pure: arrays, objects and text in, the same out; nothing here starts a process (`coai-copy.mjs` does).
//
// Why a box: a walk on the host can be raced (the agent swaps a folder for a link between the listing and the open, and `O_NOFOLLOW` guards only the last part of a path), so the walk runs where nothing of value can be reached: no login, no network, no
// proxy socket, no `cbox/`, no `coai/`, the operator's home and the other host data folders hidden as in coai's box. The staging folder is bound at the FINAL paths, so every absolute path that git or the script writes is right for coai's box.
import path from 'node:path';
import { chdir, devProc, hiddenPaths, roBind, roRoot, tmpfs } from '../../minigit-bench/lib/bwrap.mjs';
import { COAI_EXTRA_HIDDEN } from './coai-box.mjs';

const MIB = 1024 * 1024;

/** Where the live folders are in the box; the script's spec names them. */
export const COPY_LIVE = Object.freeze({ work: '/tmp/live/work', wt: '/tmp/live/wt' });
export const COPY_GIT = '/usr/bin/git';
export const COPY_PRLIMIT = '/usr/bin/prlimit';

/** The bounds (spec 5.4): one literal object, also in `spec.json`. Over a bound is `copy-bound`, and nothing is swapped. */
export const COPY_BOUNDS = Object.freeze({
  entries: 20_000, copyBytes: 512 * MIB, fileBytes: 64 * MIB, depth: 64, refs: 2000, packs: 50, worktrees: 8, looseObjects: 200_000,
  objects: 200_000, objectBytes: 64 * MIB, readBytes: 256 * MIB, treeEntries: 20_000, treeBytes: 512 * MIB, treeDepth: 64, refDepth: 16, refEntries: 20_000,
  gitMemBytes: 1024 * MIB, gitFileBytes: 256 * MIB, gitCpuSeconds: 60, gitTimeoutMs: 60_000, stagedBytes: 1024 * MIB, stagedEntries: 250_000,
});

/** The one literal key list of the copy box's environment, sorted (a test diffs it against `copyEnv`'s keys). */
export const COPY_ENV_KEYS = Object.freeze([
  'BENCH_CELL', 'GIT_ATTR_NOSYSTEM', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_KEY_1', 'GIT_CONFIG_KEY_2', 'GIT_CONFIG_NOSYSTEM', 'GIT_CONFIG_VALUE_0', 'GIT_CONFIG_VALUE_1', 'GIT_CONFIG_VALUE_2', 'GIT_TERMINAL_PROMPT', 'HOME', 'LANG', 'PATH', 'TMPDIR',
]);

/** The environment of the copy box: a fixed allow-list, never the parent's. The git values are those of coai's box (PR 1 spec 2.2); `HOME` names nothing. */
export function copyEnv({ cellId }) {
  return Object.freeze({
    BENCH_CELL: cellId, GIT_ATTR_NOSYSTEM: '1', GIT_CONFIG_COUNT: '3', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_KEY_0: 'core.hooksPath', GIT_CONFIG_KEY_1: 'core.fsmonitor', GIT_CONFIG_KEY_2: 'safe.bareRepository', GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_VALUE_0: '/dev/null', GIT_CONFIG_VALUE_1: 'false', GIT_CONFIG_VALUE_2: 'explicit', GIT_TERMINAL_PROMPT: '0', HOME: '/nonexistent', LANG: 'C.UTF-8', PATH: '/usr/bin:/bin', TMPDIR: '/tmp',
  });
}

/** The spec the script reads: the live paths in the box, the final paths of coai's box, the bounds, and the two programs. */
export function copySpec({ layout, bounds = COPY_BOUNDS }) {
  return Object.freeze({ live: COPY_LIVE, final: Object.freeze({ work: layout.work, wt: layout.wt }), bounds, git: COPY_GIT, prlimit: COPY_PRLIMIT });
}

/** `crepo/bin` is the folder of the script's byte copies: its three files and the shared `proc.mjs` (the kill of git's tree). */
export const copyBinDir = layout => path.join(layout.crepo, 'bin');
export const copyScriptPath = layout => path.join(copyBinDir(layout), 'coai-copy.mjs');

/**
 * The argv of the copy box (spec 5.3): root read-only; the hide list as empty tmpfs (the shared list, then the extra host data folders); node, the script folder and the spec read-only; the two live folders read-only under `/tmp/live`; the staging
 * folder read-write at the parent of the work folder (the FINAL paths); the namespaces (no network, own pid and ipc); then `node coai-copy.mjs spec.json`. No `--setenv`: the environment is the spawn's `env`. `exists` is injected so a directory the host
 * lacks is not mounted over. `command` (tests) replaces the script's command.
 */
export function copyBoxArgv({ layout, operatorHome, nodeDir, exists, command = null }) {
  if (path.dirname(layout.work) !== path.dirname(layout.wt)) throw new Error('copyBoxArgv: layout.work and layout.wt must have the same parent');
  return Object.freeze([
    'bwrap', ...roRoot(), ...devProc(),
    ...hiddenPaths({ operatorHome, exists }).flatMap(tmpfs),
    ...COAI_EXTRA_HIDDEN.filter(p => exists(p)).flatMap(tmpfs),
    ...[nodeDir, copyBinDir(layout), layout.files.crepoSpec].flatMap(roBind),
    '--ro-bind', layout.work, COPY_LIVE.work, '--ro-bind', layout.wt, COPY_LIVE.wt,
    '--bind', path.join(layout.crepo, 'next'), path.dirname(layout.work),
    '--unshare-net', '--unshare-pid', '--die-with-parent', '--new-session', '--unshare-ipc', ...chdir(layout.work), '--',
    ...(command ?? [`${nodeDir}/bin/node`, '--max-old-space-size=256', copyScriptPath(layout), layout.files.crepoSpec]),
  ]);
}

const WORK_REMEDY = 'remove build output or large files from the work folders and call again';
const HISTORY_REMEDY = 'removing working files will not help: the history or the packs of the repository hold too much';
const B = COPY_BOUNDS;

/**
 * The refusal for the bound that was reached (spec 5.4): it states the limit and a remedy that fits THAT bound. The limits are constants of this file, never a value read from the agent's repository. A remedy of the work folders is of no use for the history or the
 * pack size, and the sentence says so. The keys are those of `COPY_BOUNDS`, plus `git` (a git call of the copy ended by a time, memory or file-size limit).
 */
export const BOUND_SENTENCES = Object.freeze({
  entries: `the work folders hold more than ${B.entries} entries; ${WORK_REMEDY}`,
  copyBytes: `the work folders and the repository hold more than ${B.copyBytes / MIB} MiB; ${WORK_REMEDY}; the history and the packs of the repository count too: if removing working files is not enough, reduce the history or the packs`,
  fileBytes: `a file is over ${B.fileBytes / MIB} MiB; ${WORK_REMEDY}`,
  depth: `the work folders are nested deeper than ${B.depth} levels; ${WORK_REMEDY}`,
  refs: `the repository holds more than ${B.refs} refs; delete branches or tags that you do not need and call again`,
  refDepth: `the branch or tag names are nested deeper than ${B.refDepth} levels; delete branches or tags that you do not need and call again`,
  refEntries: `the refs folders hold more than ${B.refEntries} names; delete branches or tags that you do not need and call again`,
  worktrees: `the session holds more than ${B.worktrees} worktrees; remove worktrees that you do not need (git worktree remove) and call again`,
  packs: `the repository holds more than ${B.packs} pack files; join them with git repack -a -d and call again`,
  looseObjects: `the repository holds more than ${B.looseObjects} loose objects; pack them with git gc and call again`,
  objects: `the repository holds more than ${B.objects} objects; ${HISTORY_REMEDY}`,
  objectBytes: `an object of the repository is over ${B.objectBytes / MIB} MiB; ${HISTORY_REMEDY}`,
  readBytes: `the trees and commits of the repository are over ${B.readBytes / MIB} MiB; ${HISTORY_REMEDY}`,
  treeEntries: `a commit of the repository holds more than ${B.treeEntries} files; ${HISTORY_REMEDY}`,
  treeBytes: `a commit of the repository holds more than ${B.treeBytes / MIB} MiB of files; ${HISTORY_REMEDY}`,
  treeDepth: `a commit of the repository nests folders deeper than ${B.treeDepth} levels; ${HISTORY_REMEDY}`,
  git: `git reached its time, memory or file-size limit on the copy of the repository; ${HISTORY_REMEDY}`,
  stagedBytes: `the copy is over ${B.stagedBytes / MIB} MiB; ${HISTORY_REMEDY}`,
  stagedEntries: `the copy holds more than ${B.stagedEntries} entries; ${HISTORY_REMEDY}`,
});

/** The refusal the agent reads (spec 5.4): a fixed sentence for each rule, never a value. `copy-abort` has none: the session is ending and no answer is sent. `copy-bound` has this general sentence only when the bound is not named (`boundSentence`). */
export const COPY_SENTENCES = Object.freeze({
  'copy-shape': 'the work folder is not a repository with a real .git folder and a HEAD that names a branch or a commit',
  'copy-bound': 'the work folders or the repository are over a bound of the copy (entries, bytes, refs, packs, worktrees, objects or the size of a commit)',
  'copy-torn': 'the repository changed three times while its copy was made; call again when nothing writes to it',
  'copy-verify': 'git could not read the copy of the repository',
  'copy-error': 'the copy of the repository could not be made (a harness error)',
  'copy-recover': 'the copy of the repository is broken after an interrupted refresh (a harness error)',
});

/** The sentence of a `copy-bound` refusal: the one of the named bound, else the general one (a name that is not an own key of the list, `__proto__` too, is not a bound). */
export const boundSentence = bound => (typeof bound === 'string' && Object.hasOwn(BOUND_SENTENCES, bound) ? BOUND_SENTENCES[bound] : COPY_SENTENCES['copy-bound']);
