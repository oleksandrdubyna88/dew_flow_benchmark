// Shared builders of the sandbox tests of coai's box (E10 PR 1): a session with a real repository, the coai folders, fake programs (so no pin is needed), and a runner of a shell script in coai's real box with the environment `coaiEnv` gives.
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { egressProxy } from '../../minigit-bench/lib/egress.mjs';
import { newSession, nodeDir, withoutBind } from '../../minigit-bench/test/box-helpers.mjs';
import { homeDir } from '../../minigit-bench/test/helpers.mjs';
import { coaiBoxArgv, coaiEnv } from '../lib/coai-box.mjs';
import { prepareCopy, refreshCopy } from '../lib/coai-copy.mjs';
import { PROC_SOURCE, prepareCoaiDirs } from '../lib/coai-launch.mjs';
import { loadCoaiSettings, writeCoaiSettings } from '../lib/coai-settings.mjs';

const harness = name => fileURLToPath(new URL(`../harness/${name}`, import.meta.url));
export const SOURCES = {
  boxInit: fileURLToPath(new URL('../../minigit-bench/harness/box-init.mjs', import.meta.url)), coaiGit: harness('coai-git.mjs'),
  coaiCopy: harness('coai-copy.mjs'), coaiCopyGit: harness('coai-copy-git.mjs'), coaiCopyTree: harness('coai-copy-tree.mjs'), coaiCopyProc: PROC_SOURCE,
};
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export const OPERATOR_HOME = os.homedir();
const GIT_ENV = { PATH: '/usr/bin:/bin', HOME: '/nonexistent', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@x', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@x' };

/** A git command on the HOST in `cwd` (a plain environment: used before an agent-written config is in place, never after). */
export const hostGit = (cwd, ...args) => spawnSync('/usr/bin/git', args, { cwd, env: GIT_ENV, encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL' });

/** The marker files (`MARK-*`) coai's data folder holds: what a command run by a hostile config would leave. */
export const markers = layout => readdirSync(layout.coai).filter(n => n.startsWith('MARK-')).sort();

/** A new session folder whose `box/work` is a repository with two commits (the coai folders are not made). */
export function sessionWithRepo() {
  const layout = newSession();
  mkdirSync(layout.work, { recursive: true });
  hostGit(layout.work, 'init', '-q');
  for (const n of ['one', 'two']) { writeFileSync(path.join(layout.work, 'f.txt'), `${n}\n`); hostGit(layout.work, 'add', 'f.txt'); hostGit(layout.work, 'commit', '-q', '-m', n); }
  return layout;
}

/** A session whose `box/work` is a repository with two commits, the coai folders and settings made (`view` = the settings view, default the committed one), and the fake programs. `{ layout, programs, argv(command, over), env, run(script, options) }`. */
export function coaiRig({ view = null } = {}) {
  const layout = sessionWithRepo();
  const made = prepareCoaiDirs({ layout, nodeDir, harnessSources: SOURCES });
  if (!made.ok) throw new Error(made.reason);
  const written = writeCoaiSettings({ layout, view: view ?? loadCoaiSettings().value });
  if (!written.ok) throw new Error(written.reason);
  const copy = prepareCopy({ layout, harnessSources: SOURCES });
  if (!copy.ok) throw new Error(copy.reason);
  /** A new private copy of the agent's folders, made in the REAL copy box and swapped in (E10 PR 2); the box binds `crepo/live`, which is empty until this is called. */
  const refresh = (over = {}) => refreshCopy({ layout, operatorHome: OPERATOR_HOME, nodeDir, cellId: `cell-${layout.rid}-coai`, tool: 'test', id: null, ...over });
  const fakes = homeDir('fakecoai');
  const agyBinary = path.join(fakes, 'agy');
  writeFileSync(agyBinary, '#!/bin/sh\nexit 0\n');
  chmodSync(agyBinary, 0o755);
  const programs = { coaiMcpDir: fakes, agyBinary };
  const env = () => coaiEnv({ layout, operatorHome: OPERATOR_HOME, cellId: `cell-${layout.rid}` });
  const argv = (command, over = {}) => coaiBoxArgv({ layout, operatorHome: OPERATOR_HOME, nodeDir, ...programs, command, exists: existsSync, ...over });
  const spawnBox = (command, { env: environment = env(), args = argv(command) } = {}) => {
    const child = spawn(args[0], args.slice(1), { env: environment, stdio: ['pipe', 'pipe', 'pipe'] });
    const out = { stdout: '', stderr: '' };
    child.stdout.on('data', d => { out.stdout += d; });
    child.stderr.on('data', d => { out.stderr += d; });
    const exited = new Promise(resolve => child.on('close', (code, signal) => resolve({ code, signal, ...out })));
    return { child, out, exited };
  };
  const run = (script, options) => spawnBox(['sh', '-c', script], options).exited;
  return { layout, programs, env, argv, spawnBox, run, refresh };
}

/** The proxy of a rig, with no allowed host (what the box's forwarder reaches when it is used). */
export async function rigProxy(layout) {
  const lines = [];
  const proxy = await egressProxy({ socketPath: layout.sockets.coaiProxy, allow: [], log: l => lines.push(l) });
  return { lines, close: () => proxy.close() };
}

export { nodeDir, withoutBind };

/** Wait until `check()` is true, at most `ms`. */
export const waitFor = async (check, ms = 20_000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(25)) if (check()) return true; return false; };
