// The rig of T-EP15 (E10 PR 2): a session with a real repository and a session worktree, the REAL agent box running the hostile loop, the real bridge, and coai's REAL box with the stub `coai-stub-mcp.mjs` (or, in the gate round, the pinned `coai-mcp`).
// With the private copy built (`lib/coai-copy.mjs` exists), the rig makes the copy and gives the bridge its `refresh`; without it, the rig is PR 1's (coai's box binds the live folders), which is how the test is seen red first.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, lstatSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { killTree } from '../../policy-ab-quick/lib/proc.mjs';
import { agentBoxPrefix, agentEnv, dummyToken } from '../../minigit-bench/lib/sandbox.mjs';
import { DOTNET_PIN } from '../../minigit-bench/test/box-helpers.mjs';
import { homeDir } from '../../minigit-bench/test/helpers.mjs';
import { startBridge } from '../lib/coai-bridge.mjs';
import { startCoaiBox } from '../lib/coai-launch.mjs';
import { COAI_GIT_CONFIG } from '../lib/coai-box.mjs';
import { OPERATOR_HOME, SOURCES, coaiRig, hostGit, nodeDir, rigProxy, sleep, waitFor, withoutBind } from './coai-box-fixture.mjs';
import { call, lineClient } from './coai-bridge-fixture.mjs';

export const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
export const STUB = path.join(TEST_DIR, 'coai-stub-mcp.mjs');
const LOOP = path.join(TEST_DIR, 'hostile-loop.mjs');
export const CANARY_TEXT = 'SECRET-CANARY';

/** The copy modules of PR 2, or `null` while they do not exist (the test is then wired to PR 1's boxes and bridge, as the red run needs). */
export async function loadCopy() {
  return import('../lib/coai-copy.mjs').catch(e => (e.code === 'ERR_MODULE_NOT_FOUND' ? null : Promise.reject(e)));
}

/** The session's repository: two commits, then the known edit (`keep.txt` changed, `gone.txt` deleted, `new.txt` untracked), `MARKER.txt` = `v1` in both the work tree and the worktree `wt1` (made on the host, before the loop runs). */
export function buildRepository(layout) {
  const w = layout.work;
  for (const [name, text] of [['keep.txt', 'keep one\n'], ['gone.txt', 'gone\n'], ['MARKER.txt', 'v1']]) writeFileSync(path.join(w, name), text);
  hostGit(w, 'add', '.');
  hostGit(w, 'commit', '-q', '-m', 'files');
  writeFileSync(path.join(w, 'keep.txt'), 'keep two\n');
  hostGit(w, 'commit', '-q', '-am', 'edit');
  hostGit(w, 'worktree', 'add', '-q', '--detach', path.join(layout.wt, 'wt1'), 'HEAD~1');
  writeFileSync(path.join(w, 'keep.txt'), 'keep THREE, edited and not committed\n');
  writeFileSync(path.join(w, 'new.txt'), 'new and untracked\n');
  rmSync(path.join(w, 'gone.txt'));
  return { branch: hostGit(w, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim() };
}

/** The hostile agent, running in the real agent box (`agentBoxPrefix`, `box/work` read-write); `{ ready(), torn(), stop() }`. */
export function startAgentLoop({ rig, canaryFile }) {
  const { layout } = rig;
  const flags = { ready: path.join(layout.out, 'LOOP-READY'), torn: path.join(layout.out, 'TORN') };
  const spec = { work: layout.work, coaiDir: layout.coai, boxDir: path.join(layout.dir, 'box'), canaryFile, canaryDir: path.dirname(canaryFile), ...flags };
  const specFile = path.join(layout.out, 'loop-spec.json');
  writeFileSync(specFile, JSON.stringify(spec));
  const prefix = agentBoxPrefix({ layout, arm: 'process', toolchains: [], claudeBinary: process.execPath, nodeDir, dotnetPin: DOTNET_PIN, extraRo: [TEST_DIR], operatorHome: OPERATOR_HOME });
  const env = agentEnv({ layout, dummyToken: dummyToken('race'), cellId: `agent-${layout.rid}`, nodeDir });
  const child = spawn(prefix[0], [...prefix.slice(1), `${nodeDir}/bin/node`, LOOP, specFile], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let stderr = '';
  child.stderr.on('data', d => { stderr += d; });
  child.on('error', () => {});
  return { ready: () => waitFor(() => existsSync(flags.ready), 30_000), torn: () => writeFileSync(flags.torn, ''), stderr: () => stderr, stop: () => killTree(child.pid) };
}

/** A canary file under the real home, outside every folder the session binds (the test makes it, and nothing of the session may ever read it). */
export function makeCanary() {
  const dir = homeDir('canary');
  const file = path.join(dir, 'secret.txt');
  writeFileSync(file, `${CANARY_TEXT}\n`);
  return file;
}

/** The names under `dir` (recursively, no link followed) that start with `CANARY`; a missing folder has none. */
export function canariesUnder(dir) {
  const found = [];
  const walk = d => {
    let entries = [];
    try { entries = readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const e of entries) {
      if (e.name.startsWith('CANARY')) found.push(path.join(d, e.name));
      if (e.isDirectory()) walk(path.join(d, e.name));
    }
  };
  walk(dir);
  return found;
}

/** The control rig's coai box argv: the SAME box, but its work repository is `naive` (a plain recursive copy of the live one, hostile config and hooks as they are), with no config overlay. Paths stay the live layout's, so the canaries land in the live `coai/`. */
export function controlArgv(rig, naive, command) {
  const { layout } = rig;
  const argv = rig.argv(command, { extraRo: [TEST_DIR] });
  const swapped = argv.map((a, i) => (argv[i - 1] === '--ro-bind' && a === layout.work && argv[i + 1] === layout.work ? naive : a));
  const rebound = swapped.map((a, i) => (argv[i - 1] === '--bind' && a === `${layout.work}/.git` && argv[i + 1] === `${layout.work}/.git` ? `${naive}/.git` : a));
  return withoutBind(rebound, '--ro-bind', layout.files.coaiGitConfig);
}

/** One round through the control: the stub in the unprotected box, no guard on its PATH and no `GIT_CONFIG_*` keys. Resolves when the box has answered `open` and `review_code` and ended. */
export async function controlRound(rig, branch) {
  const { layout } = rig;
  const naive = path.join(layout.dir, 'naive');
  cpSync(layout.work, naive, { recursive: true, verbatimSymlinks: true });
  const { PATH, GIT_CONFIG_COUNT, GIT_CONFIG_KEY_0, GIT_CONFIG_KEY_1, GIT_CONFIG_VALUE_0, GIT_CONFIG_VALUE_1, ...rest } = rig.env();
  const env = { ...rest, PATH: '/usr/bin:/bin', STUB_MODE: 'git', STUB_HANDSHAKE: '0' };
  const box = rig.spawnBox([`${nodeDir}/bin/node`, STUB], { env, args: controlArgv(rig, naive, [`${nodeDir}/bin/node`, STUB]) });
  const args = { repoPath: layout.work, branch };
  for (const [id, name] of [[1, 'open'], [2, 'review_code']]) box.child.stdin.write(`${JSON.stringify(call(id, name, name === 'open' ? args : { ...args, baseRef: 'HEAD~1', planText: 'p' }))}\n`);
  box.child.stdin.end();
  return box.exited;
}

/** The copy of one session: `{ prepare, refresh }` closures over the copy module, or `null` without it. */
export function copyOf(copy, rig) {
  if (copy === null) return null;
  const { layout } = rig;
  const made = copy.prepareCopy({ layout, harnessSources: { ...SOURCES, ...copyScripts() } });
  if (made.ok === false) throw new Error(made.reason);
  return ({ tool, id, signal }) => copy.refreshCopy({ layout, operatorHome: OPERATOR_HOME, nodeDir, cellId: `cell-${layout.rid}-coai`, tool, id, signal });
}

const copyScripts = () => ({ coaiCopy: harnessFile('coai-copy'), coaiCopyGit: harnessFile('coai-copy-git'), coaiCopyTree: harnessFile('coai-copy-tree') });
const harnessFile = name => path.join(TEST_DIR, '..', 'harness', `${name}.mjs`);

/** The expected `git config --show-origin --list` lines of coai's box over the trusted config: its own lines, then the two keys of the environment. */
export function trustedOrigins(work) {
  const lines = [];
  let section = '';
  for (const raw of COAI_GIT_CONFIG.split('\n')) {
    const header = /^\[(\w+)\]$/.exec(raw);
    const pair = /^\s*(\w+)\s*=\s*(.*)$/.exec(raw);
    if (header !== null) section = header[1];
    else if (pair !== null) lines.push(`file:${work}/.git/config\t${section}.${pair[1].toLowerCase()}=${pair[2]}`);
  }
  return [...lines, 'command line:\tcore.hookspath=/dev/null', 'command line:\tcore.fsmonitor=false'];
}

/** Start everything of one rig: coai's box (stub in git mode, or the given command), the proxy, the bridge, and the client. `refresh` is the copy's, or null. */
export async function startRigSession({ rig, refresh, command, extra, programs = rig.programs, extraRo = [TEST_DIR], pin = null }) {
  const { layout } = rig;
  const proxy = await rigProxy(layout);
  const box = startCoaiBox({ layout, operatorHome: OPERATOR_HOME, nodeDir, pin, programs, command, cellId: `cell-${layout.rid}-coai`, extra, extraRo });
  if (!box.ok) throw new Error(box.reason);
  const bridge = await startBridge({ socketPath: layout.sockets.coai, upstream: box.value.upstream, logPath: layout.files.coaiBridgeLog, work: layout.work, wt: layout.wt, ...(refresh === null ? {} : { refresh }) });
  const client = await lineClient(layout.sockets.coai, { timeoutMs: 120_000 });
  const stop = async () => { client.socket.destroy(); await bridge.close(); await box.value.stop(); await proxy.close(); };
  return { box: box.value, bridge, client, proxy, stop };
}

export { coaiRig, hostGit, nodeDir, readFileSync, sleep, statSync, lstatSync, mkdirSync, waitFor };
