// coai's box (E10 PR 1, spec 2): the bwrap argv, the environment and the git wrapper of the box that runs `coai-mcp`. Pure: arrays, objects and text in, the same out; nothing here starts a process (`coai-launch.mjs` does).
//
// Why a box of its own: a vendor reviewer reads and writes the disk it is given, and its CLI holds a login. So coai runs with its own network namespace (it leaves only through the egress proxy to the measured vendor hosts), a root that is
// read-only, the operator's home, /mnt, /run, /tmp, /var/tmp AND the other host data folders hidden, and only these binds back in: the pinned programs, the private copy of the session's repository (read-write, E10 PR 2), coai's own
// data folder, and one per-session copy of the agy login written to a tmpfs (`--file <fd>`), so it is on no disk. The agent box never binds `cbox/` or `coai/`.
import path from 'node:path';
import { bind, chdir, devProc, hiddenPaths, isolation, roBind, roRoot, tmpfs } from '../../minigit-bench/lib/bwrap.mjs';
import { shellQuote } from '../../minigit-bench/capture/capture-plan.mjs';
import { BOX_PROXY_PORT } from '../../minigit-bench/lib/sandbox.mjs';

/** Host data folders beyond the shared hide list that coai's box also hides (each only when the host has it): the box's root is read-only and these would show the rest of the host's users and data. */
export const COAI_EXTRA_HIDDEN = Object.freeze(['/home', '/root', '/srv', '/media', '/opt', '/var', '/boot', '/snap']);

/** The one literal key list of coai's environment, sorted (a test diffs it against `coaiEnv`'s keys; `extra` may add its own). */
export const COAI_ENV_KEYS = Object.freeze([
  'BENCH_CELL', 'COAI_DATA_DIR', 'GIT_ATTR_NOSYSTEM', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_KEY_1', 'GIT_CONFIG_KEY_2', 'GIT_CONFIG_NOSYSTEM', 'GIT_CONFIG_VALUE_0', 'GIT_CONFIG_VALUE_1', 'GIT_CONFIG_VALUE_2',
  'GIT_TERMINAL_PROMPT', 'GODEBUG', 'HOME', 'HTTPS_PROXY', 'HTTP_PROXY', 'LANG', 'NO_PROXY', 'PATH', 'TMPDIR', 'XDG_DATA_HOME',
]);

/** Go's switch that stops `crypto/tls` from sending a GREASE encrypted_client_hello: agy is Go, and the egress proxy refuses any ECH (live run, 2026-12-18). The proxy stays strict. */
const GODEBUG_NO_ECH_GREASE = 'tlsechgrease=0';

/** The host-owned `.git/config` bound read-only over the agent's (spec 3.1): exactly these lines. Nothing in it can run a program, include a file or name a driver. */
export const COAI_GIT_CONFIG = '[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n\tbare = false\n\tlogallrefupdates = true\n\thooksPath = /dev/null\n\tfsmonitor = false\n\tsymlinks = false\n';

/**
 * The environment of `coai-mcp` (spec 2.2): a fixed allow-list, never the parent's. `HOME` is the operator's real home PATH (inside the box it is an empty tmpfs holding only the login copy, the agy binary and what agy and coai write). The git keys (`core.hooksPath`, `core.fsmonitor`, and `safe.bareRepository=explicit`, so a git that agy starts in a folder holding an embedded bare repository does not read that repository's config)
 * reach every git and agy child (coai passes its whole environment on), the proxy keys send every HTTPS call to the proxy, and `PATH` puts the guard's `git` first. `extra` may only ADD keys (a key of the base, in any case, throws).
 */
export function coaiEnv({ layout, operatorHome, cellId, extra = {} }) {
  const proxy = `http://127.0.0.1:${BOX_PROXY_PORT}`;
  const base = {
    BENCH_CELL: cellId, COAI_DATA_DIR: layout.coai, GIT_ATTR_NOSYSTEM: '1', GIT_CONFIG_COUNT: '3', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_KEY_0: 'core.hooksPath', GIT_CONFIG_KEY_1: 'core.fsmonitor', GIT_CONFIG_KEY_2: 'safe.bareRepository',
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_VALUE_0: '/dev/null', GIT_CONFIG_VALUE_1: 'false', GIT_CONFIG_VALUE_2: 'explicit', GIT_TERMINAL_PROMPT: '0', GODEBUG: GODEBUG_NO_ECH_GREASE, HOME: operatorHome, HTTPS_PROXY: proxy, HTTP_PROXY: proxy, LANG: 'C.UTF-8',
    NO_PROXY: '127.0.0.1,localhost', PATH: `${layout.cbox}/bin:/usr/bin:/bin`, TMPDIR: '/tmp', XDG_DATA_HOME: `${layout.coai}/local`,
  };
  const byLower = new Map(Object.keys(base).map(k => [k.toLowerCase(), k]));
  const clash = Object.keys(extra).filter(k => byLower.has(k.toLowerCase()));
  if (clash.length > 0) throw new Error(`coaiEnv: extra may only ADD keys; ${clash.map(k => (byLower.get(k.toLowerCase()) === k ? k : `${k} (the base key ${byLower.get(k.toLowerCase())}, in another case)`)).join(', ')} ${clash.length === 1 ? 'is' : 'are'} already set by the base environment`);
  return Object.freeze({ ...base, ...extra });
}

const perms = (mode, ...flagAndOperands) => ['--perms', mode, ...flagAndOperands];

/** The agy login's folders (always, so an unlogged box has the same shape) and, when a descriptor is given, the login file copied from it to the tmpfs (mode 0600). */
function loginArgs({ operatorHome, loginFd }) {
  const dir = `${operatorHome}/.gemini/antigravity-cli`;
  return [
    ...perms('0700', '--dir', `${operatorHome}/.gemini`), ...perms('0700', '--dir', dir),
    ...(loginFd === null ? [] : perms('0600', '--file', String(loginFd), `${dir}/antigravity-oauth-token`)),
  ];
}

/**
 * The session's repository in coai's box (E10 PR 2, spec 5.1): ONE read-write bind of the private copy's `live/` folder at the parent of the work folder, so `<session>/box` in the box holds only `work` and `wt`, and both are the copy. The agent's own folders are
 * never a bind source here. The bind is on the parent, so the swap of a refresh shows in a running box. Then coai's data folder and its settings file. `work` and `wt` must have one parent.
 */
function workArgs(layout) {
  if (path.dirname(layout.work) !== path.dirname(layout.wt)) throw new Error('coaiBoxArgv: layout.work and layout.wt must have the same parent');
  return ['--bind', path.join(layout.crepo, 'live'), path.dirname(layout.work), ...bind(layout.coai), ...roBind(layout.files.coaiSettings)];
}

/**
 * The argv of coai's box (spec 2.1), in the order the spec gives: root read-only; the hide list as empty tmpfs (the shared list, then the extra host data folders); the login folders and copy; the agy binary at
 * `$HOME/.local/bin/agy` (where coai looks); the pinned programs and coai's own folder read-only; `extraRo` (tests only); the work folders; the namespaces; then `node box-init.mjs 3128:<proxy socket> -- <command>`. No `--setenv`: the environment is
 * the spawn's `env`. `command` (tests) replaces `coai-mcp`; `exists` is injected so a directory the host lacks is not mounted over (bwrap cannot create it on a read-only root).
 */
export function coaiBoxArgv({ layout, operatorHome, nodeDir, coaiMcpDir, agyBinary, loginFd = null, command = null, extraRo = [], exists }) {
  return Object.freeze([
    'bwrap', ...roRoot(), ...devProc(),
    ...hiddenPaths({ operatorHome, exists }).flatMap(tmpfs),
    ...COAI_EXTRA_HIDDEN.filter(p => exists(p)).flatMap(tmpfs),
    ...loginArgs({ operatorHome, loginFd }),
    '--ro-bind', agyBinary, `${operatorHome}/.local/bin/agy`,
    ...[nodeDir, coaiMcpDir, layout.cbox, ...extraRo].flatMap(roBind),
    ...workArgs(layout),
    ...isolation(), '--unshare-ipc', ...chdir(layout.coai), '--',
    `${nodeDir}/bin/node`, layout.files.cboxInit, `${BOX_PROXY_PORT}:${layout.sockets.coaiProxy}`, '--', ...(command ?? [`${coaiMcpDir}/coai-mcp`]),
  ]);
}

/** The text of `cbox/bin/git` (spec 3.3): a `/bin/sh` wrapper that runs the guard with the real git, the session's `.git` folder and coai's data folder; every path single-quoted when it needs it. */
export function coaiGitBin({ layout, nodeDir, realGit }) {
  const args = [`${nodeDir}/bin/node`, layout.files.coaiGitGuard, realGit, `${layout.work}/.git`, layout.coai].map(shellQuote);
  return `#!/bin/sh\nexec ${args.join(' ')} -- "$@"\n`;
}
