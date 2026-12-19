// Start coai's side of a process session (E10 PR 2, spec 7.2): the folders and the settings, the private copy and its first refresh, coai's egress proxy, coai's box with the agy login copy, and the bridge with the refresh seam. The launch
// (`minigit-bench/lib/session-launch.mjs`, which imports nothing from here) gets it as the dependency `d.startCoai`; the host measurement (`coai-measure-pass.mjs`) calls it too, so both start the copy, the box and the bridge by one road.
//
// Each step pushes its disposer on `stack` the moment the thing exists. The stack runs last in, first out: the bridge, coai's box and then the copy of its database, coai's proxy, the copy folder (`crepo/`, a cache; `coai-copy.ndjson` stays).
import { appendFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBridge } from './coai-bridge.mjs';
import { copyCoaiDb } from './coai-db-copy.mjs';
import { prepareCopy, refreshCopy } from './coai-copy.mjs';
import { PROC_SOURCE, prepareCoaiDirs, startCoaiBox } from './coai-launch.mjs';
import { stageAgyLogin } from './coai-login.mjs';
import { writeCoaiSettings } from './coai-settings.mjs';
import { coaiCellOf, stopCoai } from './coai-stop.mjs';

export { coaiCellOf, stopCoai };

const here = rel => fileURLToPath(new URL(rel, import.meta.url));
/** The harness files coai's side copies into the session folder: the shared box init, the git guard, and the three scripts and the shared `proc.mjs` of the copy box. */
export const COAI_HARNESS = Object.freeze({
  boxInit: here('../../minigit-bench/harness/box-init.mjs'), coaiGit: here('../harness/coai-git.mjs'),
  coaiCopy: here('../harness/coai-copy.mjs'), coaiCopyGit: here('../harness/coai-copy-git.mjs'), coaiCopyTree: here('../harness/coai-copy-tree.mjs'), coaiCopyProc: PROC_SOURCE,
});

const need = (result, what) => {
  if (!result.ok) throw new Error(`coai: ${what}: ${result.reason}`);
  return result.value;
};

/** The keys that the tests' `plan.coai.extra` may add to coai's environment (the stub and the fake CLI read them); no other key, so a seam cannot set a proxy, a secret or a loader variable. */
export const SEAM_EXTRA_KEYS = Object.freeze(['FAKECLI_MODE', 'FAKECLI_STDOUT', 'STUB_HANDSHAKE', 'STUB_HOLD_MS', 'STUB_BASE_TIMEOUT_MS', 'STUB_MCP_CALLS', 'STUB_MCP_LIFETIME_MS', 'STUB_MCP_TIMEOUT_MS', 'STUB_MODE']);
const SEAM_NAMES = Object.freeze(['programs', 'command', 'extraRo', 'copyCommand', 'extra']);

const isSet = value => value !== undefined && value !== null;

/** Why `plan.coai` cannot be used, or `null`: a session with the agy login (a real pass) takes none of the tests' seams, and `extra` takes only `SEAM_EXTRA_KEYS`. */
export function seamsRefusal(coai) {
  const used = SEAM_NAMES.filter(name => isSet(coai[name]));
  if (isSet(coai.login) && used.length > 0) return `coai: the test seams (${used.join(', ')}) are not allowed in a session with a login`;
  const stray = Object.keys(coai.extra ?? {}).filter(key => !SEAM_EXTRA_KEYS.includes(key));
  return stray.length > 0 ? `coai: extra holds a key that is not a listed key (${stray.join(', ')})` : null;
}

/** Remove the copy folder, a fixed child of the session folder. */
function removeCrepo(layout) {
  if (path.dirname(layout.crepo) !== layout.dir) throw new Error(`refusing to remove ${layout.crepo}: it is not a child of the session folder`);
  rmSync(layout.crepo, { recursive: true, force: true });
}

/** Step 1: the folders, the settings snapshot, the copy folders (its disposer at once, before the first refresh), the first copy. -> `refresh(args)`. */
async function startCopy({ plan, stack }) {
  const { layout, nodeDir, coai } = plan;
  const operatorHome = plan.operatorHome ?? os.homedir();
  need(prepareCoaiDirs({ layout, nodeDir, harnessSources: COAI_HARNESS }), 'the folders');
  need(writeCoaiSettings({ layout, view: coai.view }), 'the settings');
  need(prepareCopy({ layout, harnessSources: COAI_HARNESS }), 'the copy folders');
  stack.push('coai-copy', () => removeCrepo(layout));
  const refresh = args => refreshCopy({ layout, operatorHome, nodeDir, cellId: coaiCellOf(plan.cellId), ...(coai.copyCommand ? { command: coai.copyCommand } : {}), ...args });
  const first = await refresh({ tool: 'start', id: null });
  if (!first.ok) throw new Error(`coai: the first copy failed: ${first.reason}`);
  return refresh;
}

/** Step 3: the login copy and coai's box. The disposer stops the box, then copies its database; both outcomes go in `outcome`. */
function startBox({ plan, stack, d, outcome }) {
  const { layout, nodeDir, coai } = plan;
  const operatorHome = plan.operatorHome ?? os.homedir();
  const login = coai.login === 'agy' ? need(stageAgyLogin({ operatorHome }), 'the agy login') : null;
  const box = need(startCoaiBox({
    layout, operatorHome, nodeDir, pin: coai.pin ?? null, programs: coai.programs ?? null, login, cellId: coaiCellOf(plan.cellId), extra: coai.extra ?? {}, extraRo: coai.extraRo ?? [], command: coai.command ?? null, deps: d,
  }), 'the box');
  stack.push('coai-box', async () => {
    outcome.stop = await box.stop();
    const db = await copyCoaiDb({ layout });
    outcome.db = db.ok ? db.value : { error: db.reason };
  });
  return box;
}

/**
 * Start coai's side. `plan.coai` = `{ view, hosts, pin, login: 'agy' | null, programs, command, extraRo, copyCommand, extra }` (the last five are the tests'); `d` = the launch's dependencies (`egressProxy`, `endCell`, `killTree`, `procApi`).
 * Awaits the first copy, so no disposer runs under it. -> `{ summary() }`: `{ stop, db }` once the stack has run (`null` before).
 */
export async function startCoaiSession({ plan, stack, d }) {
  const { layout, coai } = plan;
  const refused = seamsRefusal(coai);
  if (refused !== null) throw new Error(refused);
  const outcome = { stop: null, db: null };
  const refresh = await startCopy({ plan, stack });
  const proxy = await d.egressProxy({ socketPath: layout.sockets.coaiProxy, allow: coai.hosts, log: line => appendFileSync(layout.files.coaiEgressLog, `${JSON.stringify(line)}\n`, { mode: 0o600 }) });
  stack.push('coai-proxy', () => proxy.close());
  const box = startBox({ plan, stack, d, outcome });
  const bridge = await startBridge({ socketPath: layout.sockets.coai, upstream: box.upstream, logPath: layout.files.coaiBridgeLog, work: layout.work, wt: layout.wt, refresh });
  stack.push('coai-bridge', () => bridge.close());
  return { summary: () => ({ stop: outcome.stop, db: outcome.db }) };
}
