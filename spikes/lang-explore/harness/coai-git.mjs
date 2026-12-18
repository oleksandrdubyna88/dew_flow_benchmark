// The git guard of coai's box (E10 PR 1, spec 3.3): `node coai-git.mjs <realGit> <sessionGitDir> <coaiDir> -- <git args>`, run by `cbox/bin/git` (which is first on coai's PATH), so every `git` that `coai-mcp` and agy start goes through it. Node builtins only.
//
// Why: the read-only bind over `.git/config` sits on a directory entry that the agent can change from its own box, and a rename over a mount point of another mount namespace removes that mount on Linux (each `git config` write is a lock file
// renamed over `config`). So before git runs, the guard checks that the repository IS the session's and that its config is still the host-owned one. A second layer, not a proof: there is a window of microseconds between the check and git's own read.
//
//   1. `--version` / `version` alone -> the real git.     2. GIT_DIR, GIT_COMMON_DIR, GIT_WORK_TREE in the environment, or --git-dir / --work-tree before the subcommand -> exit 128.
//   3. no repository here (the probe fails) -> the real git.     4. the common dir under <coaiDir>/ or /tmp/ -> the real git (coai's own folders).
//   5. the common dir is not the session's `.git` -> exit 128.     6. the session's `.git/config` differs from `gitconfig` beside this script -> exit 128.     7. else the real git, same arguments and stdio.
//
// Time bounds (this file runs inside coai's box and cannot import the lib launcher): the repository probe ends after 30 s and the forwarded git after 20 minutes; either ends with exit 128 and a sentence on stderr. A probe that timed out is a refusal, never "no repository".
// The forwarded git runs in a process group of its own, and on the timeout or a signal the whole tree is killed through the shared `killTree`. `BENCH_GIT_GUARD_PROBE_TIMEOUT_MS` and `BENCH_GIT_GUARD_FORWARD_TIMEOUT_MS` can only make a bound SHORTER (tests).
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, constants as fsConstants, fstatSync, openSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { constants } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

// The one shared kill of the three spikes (policy-ab-quick/lib/proc.mjs, node built-ins only) is a byte copy beside this script: `prepareCoaiDirs` writes
// `cbox/proc.mjs` next to `cbox/coai-git.mjs`. Without it the guard refuses (exit 128): it never forwards a git it could not kill.
const killTree = await import(pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), 'proc.mjs')).href)
  .then(m => m.killTree, () => { process.stderr.write('coai-git: the shared kill module proc.mjs is not beside the guard\n'); process.exit(128); });

const sep = process.argv.indexOf('--');
const [realGit, sessionGitDir, coaiDir] = process.argv.slice(2, sep);
const args = process.argv.slice(sep + 1);
const HOST_CONFIG = path.join(path.dirname(fileURLToPath(import.meta.url)), 'gitconfig');
const FORBIDDEN_ENV = Object.freeze(['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE']);
const FORBIDDEN_OPTIONS = Object.freeze(['--git-dir', '--work-tree']);
const PROBE_TIMEOUT_MS = 30_000;
const FORWARD_TIMEOUT_MS = 20 * 60_000;

/** A bound from the environment may only be shorter than the built-in one; anything else (not a positive integer, longer) is the built-in. */
function boundOf(name, builtIn) {
  const wanted = Number(process.env[name]);
  return Number.isInteger(wanted) && wanted > 0 && wanted < builtIn ? wanted : builtIn;
}
const seconds = ms => (ms >= 1000 ? `${Math.round(ms / 1000)} s` : `${ms} ms`);

function die(message) {
  process.stderr.write(`bench git guard: ${message}\n`);
  process.exit(128);
}

// a check that cannot be made (a missing session folder, an unreadable config) is a refusal, never a pass
process.on('uncaughtException', e => die(`a check could not be made (${e.code ?? 'error'})`));

/** Run the real git with the same arguments and stdio; its exit code, or 128 plus the signal number. It leads a process group of its own; past the bound the whole group is killed and the guard ends with 128. */
function runGit() {
  const limit = boundOf('BENCH_GIT_GUARD_FORWARD_TIMEOUT_MS', FORWARD_TIMEOUT_MS);
  const child = spawn(realGit, args, { stdio: 'inherit', detached: true });
  const killGroup = () => killTree(child.pid);
  const timer = setTimeout(() => { killGroup(); die(`git ran longer than ${seconds(limit)} and was killed`); }, limit);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => { killGroup(); });
  child.on('error', e => die(`could not run ${realGit} (${e.code ?? 'error'})`));
  child.on('exit', (code, signal) => { clearTimeout(timer); process.exit(code ?? 128 + (constants.signals[signal] ?? 1)); });
}

const isVersion = list => list.length === 1 && (list[0] === '--version' || list[0] === 'version');
const nameOfOption = a => a.split('=')[0];

const takesValue = a => a === '-C' || a === '-c';

/** The global options before the subcommand, each as its words (`-C <path>` and `-c <key=value>` are two): the first word that is no option ends them. */
function leadingOptions(list) {
  const options = [];
  let i = 0;
  while (i < list.length && list[i].startsWith('-')) {
    const width = takesValue(list[i]) ? 2 : 1;
    options.push(list.slice(i, i + width));
    i += width;
  }
  return options;
}

const forbiddenEnv = () => FORBIDDEN_ENV.find(k => process.env[k] !== undefined);
const forbiddenOption = options => options.map(o => nameOfOption(o[0])).find(n => FORBIDDEN_OPTIONS.includes(n));
const underDir = (p, dir) => p === dir || p.startsWith(`${dir}/`);

/** The real path of the repository's common git dir for the current directory and `-C` pairs, or null when there is no repository. */
function commonDirOf(options) {
  const dashC = options.filter(o => o[0] === '-C').flat();
  const limit = boundOf('BENCH_GIT_GUARD_PROBE_TIMEOUT_MS', PROBE_TIMEOUT_MS);
  const probe = spawnSync(realGit, [...dashC, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', timeout: limit, killSignal: 'SIGKILL' });
  if (probe.error?.code === 'ETIMEDOUT') die(`the repository probe ran longer than ${seconds(limit)} and was killed`);
  if (probe.error !== undefined) die(`the repository probe could not run (${probe.error.code ?? 'error'})`);
  return probe.status === 0 ? realpathSync(probe.stdout.trim()) : null;
}

const OPEN_NO_BLOCK_NO_LINK = fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW | fsConstants.O_NONBLOCK;

const NOT_HOST_CONFIG = 'the repository config is not the host-owned one';

/**
 * Why the session's config cannot be the host-owned one, or null. It is looked at BEFORE the real git is asked anything (the probe reads `.git/config` too), and before it is read: the agent owns the entry, and a FIFO (a read that never ends) or a link to /dev/zero
 * (a read that never ends and fills memory) is a refusal by its kind and its size. The kind and size come from the opened descriptor (no link followed, no waiting on a FIFO), so the file cannot be swapped between the look and the read. `compareBytes`: also read it.
 */
function configRefusal(sessionConfig, hostConfig, compareBytes) {
  const fd = openConfig(sessionConfig);
  if (typeof fd === 'string') return fd;
  try {
    return refusalOfOpened(fd, hostConfig, compareBytes);
  } finally {
    closeSync(fd);
  }
}

/** The descriptor of the session's config, opened without following a link or waiting on a FIFO; or the refusal when it is a link. */
function openConfig(sessionConfig) {
  try {
    return openSync(sessionConfig, OPEN_NO_BLOCK_NO_LINK);
  } catch (e) {
    if (e.code === 'ELOOP') return 'the repository config is a link, not a regular file';
    throw e;
  }
}

function refusalOfOpened(fd, hostConfig, compareBytes) {
  const seen = fstatSync(fd);
  if (!seen.isFile()) return 'the repository config is not a regular file';
  if (seen.size !== statSync(hostConfig).size) return NOT_HOST_CONFIG;
  return compareBytes ? bytesRefusal(fd, hostConfig) : null;
}

const bytesRefusal = (fd, hostConfig) => (readFileSync(fd).equals(readFileSync(hostConfig)) ? null : NOT_HOST_CONFIG);

const preRefusal = options => {
  const bad = forbiddenEnv() ?? forbiddenOption(options);
  if (bad !== undefined) return `${bad} is not allowed`;
  return configRefusal(path.join(sessionGitDir, 'config'), HOST_CONFIG, false);
};
const isOwn = common => common === null || underDir(common, coaiDir) || underDir(common, '/tmp');
const repoRefusal = common => {
  if (common !== realpathSync(sessionGitDir)) return "the repository is not the session's repository";
  return configRefusal(path.join(sessionGitDir, 'config'), HOST_CONFIG, true);
};

/** The reason to refuse this call, or null. */
function refusalFor(options) {
  const pre = preRefusal(options);
  if (pre !== null) return pre;
  const common = commonDirOf(options);
  return isOwn(common) ? null : repoRefusal(common);
}

function main() {
  if (isVersion(args)) return runGit();
  const why = refusalFor(leadingOptions(args));
  if (why !== null) die(why);
  return runGit();
}

main();
