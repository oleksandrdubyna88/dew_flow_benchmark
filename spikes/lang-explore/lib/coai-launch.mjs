// Starting coai's box (E10 PR 1, spec 2 and 3.1): the folders and files the box binds, the process itself with the agy login copy on its fourth descriptor, and the host's own agy check. I/O only; the argv and the environment
// are `coai-box.mjs` (pure) and the check of what may pass to coai is `coai-bridge.mjs`.
import { spawn } from 'node:child_process';
import { chmodSync, closeSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runBounded } from '../../minigit-bench/lib/run.mjs';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { upstreamOfChild } from './coai-bridge.mjs';
import { COAI_GIT_CONFIG, coaiBoxArgv, coaiEnv, coaiGitBin } from './coai-box.mjs';
import { coaiPinPaths, coaiPinProblems } from './coai-pin.mjs';

export const STOP_WAIT_MS = 10_000;
const LOGIN_FD = 3;

const DIR_MODES = Object.freeze([['wt', 0o755], ['coai', 0o700], ['coai/local', 0o700], ['cbox', 0o700], ['cbox/bin', 0o700]]);

/** Whether `<work>/.git` is a real directory (not a link) and `<work>/.git/config` a regular file: the shape the host-owned config is bound over. */
function gitShape(work) {
  try {
    const dir = lstatSync(path.join(work, '.git'));
    const config = lstatSync(path.join(work, '.git', 'config'));
    return dir.isDirectory() && config.isFile();
  } catch (e) {
    return false;
  }
}

function writeOnce(file, bytes, mode) {
  writeFileSync(file, bytes, { flag: 'wx', mode });
  chmodSync(file, mode);
}

function copyOnce(from, to, mode) {
  copyFileSync(from, to, 1); // COPYFILE_EXCL: a file made by an earlier call is a refusal
  chmodSync(to, mode);
}

const REAL_GIT = '/usr/bin/git';

/** Why the folders cannot be made, or null. */
function dirsRefusal(layout) {
  if (!gitShape(layout.work)) return `${layout.work}/.git is not a real directory with a regular config file: coai's git cannot be given the host-owned config`;
  return existsSync(layout.files.coaiGitConfig) ? `${layout.cbox} was prepared before: a session's coai folders are made once` : null;
}

/** The shared kill module the git guard imports (`killTree`); a byte copy goes beside the guard in `cbox/`. */
export const PROC_SOURCE = fileURLToPath(new URL('../../policy-ab-quick/lib/proc.mjs', import.meta.url));

function writeCoaiFiles({ layout, nodeDir, harnessSources, realGit }) {
  writeOnce(layout.files.coaiGitConfig, COAI_GIT_CONFIG, 0o444);
  copyOnce(harnessSources.boxInit, layout.files.cboxInit, 0o444);
  copyOnce(harnessSources.coaiGit, layout.files.coaiGitGuard, 0o444);
  copyOnce(PROC_SOURCE, path.join(layout.cbox, 'proc.mjs'), 0o444);
  writeOnce(layout.files.coaiGitBin, coaiGitBin({ layout, nodeDir, realGit }), 0o555);
}

/**
 * Make what coai's box binds (spec 1 and 3.1): `box/wt`, `coai/`, `coai/local`, `cbox/`, `cbox/bin`; the host-owned `cbox/gitconfig` (mode 0444), a byte copy of `box-init.mjs` and of the git guard, and `cbox/bin/git` (mode 0555). `harnessSources` =
 * `{ boxInit, coaiGit }`, the two files to copy. Refuses when `<work>/.git` is not a real directory with a regular `config`, or when it was called before. `ok(layout)` or `fail(sentence)`.
 */
export function prepareCoaiDirs({ layout, nodeDir, harnessSources, realGit = REAL_GIT }) {
  const why = dirsRefusal(layout);
  if (why !== null) return fail(why);
  for (const [rel, mode] of DIR_MODES) mkdirSync(path.join(layout.dir, rel === 'wt' ? 'box/wt' : rel), { recursive: true, mode });
  writeCoaiFiles({ layout, nodeDir, harnessSources, realGit });
  return ok(layout);
}

/** The programs the box runs: from the pin (its problems refuse the start) or, in a test that runs another command, as given. */
function programsOf({ pin, programs, operatorHome, command }) {
  if (command !== null) return ok(programs ?? coaiPinPaths(pin, operatorHome));
  const problems = coaiPinProblems({ pin, home: operatorHome });
  return problems.length > 0 ? fail(`the pinned coai-mcp and agy are not in place: ${problems.join('; ')}`) : ok(coaiPinPaths(pin, operatorHome));
}

const loginRecord = facts => ({ vendor: 'antigravity', facts, codex: 'left out: its CLI rotates the refresh login (step 0b)' });

/** `stop()` of a started box: end coai's stdin, wait up to `STOP_WAIT_MS`, then SIGKILL bwrap (`--die-with-parent` ends the rest). Resolves when the process has exited. */
function stopper(child, exited) {
  return async () => {
    child.stdin.end();
    const timer = setTimeout(() => child.kill('SIGKILL'), STOP_WAIT_MS);
    await exited;
    clearTimeout(timer);
  };
}

/** What the host records of the box: its argv, and the login facts (never the login). */
function writeRecords({ layout, argv, login }) {
  writeFileSync(layout.files.coaiArgv, `${JSON.stringify(argv, null, 2)}\n`, { mode: 0o600 });
  if (login !== null) writeFileSync(layout.files.coaiLogin, `${JSON.stringify(loginRecord(login.facts), null, 2)}\n`, { mode: 0o600 });
}

/** Spawn bwrap with coai's stderr in a file and the login copy, when there is one, on descriptor 3; the harness's own descriptor of the login is closed afterwards. */
function spawnBox({ layout, argv, env, login }) {
  const stderrFd = openSync(layout.files.coaiStderr, 'a', 0o600);
  const child = spawn(argv[0], argv.slice(1), { env, shell: false, detached: true, stdio: ['pipe', 'pipe', stderrFd, ...(login === null ? [] : [login.fd])] });
  closeSync(stderrFd);
  if (login !== null) closeSync(login.fd);
  child.on('error', () => {});
  return child;
}

/**
 * Start coai's box and return `ok({ child, upstream, argv, stop, exited })`: the bwrap process, the stdio line seam the bridge takes, the argv it ran (also written to `coai-argv.json`) and the stop. The agy login copy, when given (`login` = the
 * `ok` value of `stageAgyLogin`, `{ fd, facts }`), travels as descriptor 3 (`--file 3 <dest>`: bwrap copies it to the tmpfs); `coai-login.json` holds its facts. With no `command`, the pinned `coai-mcp` runs, and only if `coaiPinProblems` is
 * empty; `command`, `programs` and `extraRo` are the tests' way to run something else in the same box. The proxy and the bridge are the caller's.
 */
export function startCoaiBox({ layout, operatorHome, nodeDir, pin = null, programs = null, login = null, cellId, extra = {}, extraRo = [], command = null, exists = existsSync }) {
  const found = programsOf({ pin, programs, operatorHome, command });
  if (!found.ok) return found;
  const argv = coaiBoxArgv({ layout, operatorHome, nodeDir, coaiMcpDir: found.value.coaiMcpDir, agyBinary: found.value.agyBinary, loginFd: login === null ? null : LOGIN_FD, command, extraRo, exists });
  writeRecords({ layout, argv, login });
  const child = spawnBox({ layout, argv, env: coaiEnv({ layout, operatorHome, cellId, extra }), login });
  const exited = new Promise(resolve => child.once('close', resolve));
  return ok({ child, upstream: upstreamOfChild(child), argv, stop: stopper(child, exited), exited });
}

const HOST_CHECK_ARGS = Object.freeze(['--print', 'Reply with the single word OK.', '--mode', 'plan']);

/**
 * The host's own agy still works (spec 5 step 7 and T-EP4): run the operator's `agy` with its own login in an empty temp folder and look for the word OK in the answer. This is a REAL call to the vendor, on the host: only the live step calls it.
 * Never run by a unit test. `ok({ passed, exit })`: the answer text is not kept.
 */
const SIGN_IN_ERROR = /authentication required|not (?:signed|logged) in|please (?:sign|log) in|unauthenticated|invalid_grant/i;
/** agy answered on the host: exit 0, some answer on stdout, and no sign-in error on stderr (the answer's words do not matter: plan mode answers with a plan). */
const signedIn = ({ code, stdout, stderr }) => code === 0 && String(stdout).trim() !== '' && !SIGN_IN_ERROR.test(String(stderr));

export async function hostAgyCheck({ operatorHome, timeoutMs = 120_000, agyBinary = path.join(operatorHome, '.local', 'bin', 'agy') }) {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'testsToDelete-coai-hostcheck-'));
  try {
    const r = await runBounded(agyBinary, [...HOST_CHECK_ARGS], { cwd, env: { HOME: operatorHome, PATH: '/usr/bin:/bin', LANG: 'C.UTF-8' }, timeoutMs });
    if (!r.ok) return r;
    return ok({ passed: signedIn(r.value), exit: r.value.code });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
