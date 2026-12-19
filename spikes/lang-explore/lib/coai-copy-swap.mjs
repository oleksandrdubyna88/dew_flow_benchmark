// The swap of the private copy and its recovery (E10 PR 2, spec 5.4 steps 1 and 4). I/O only, all synchronous, so no abort and no other step of the harness runs inside a swap.
//
// `<crepo>/live/{work,wt}` is what coai's box binds; `<crepo>/next/{work,wt}` is the staging folder; `<crepo>/old` is where the old pair waits for the next refresh's staging, which empties it. A marker file (`swapping`) exists from before the first rename to after the last; a
// refresh that finds it knows the last swap was cut and puts the old pair back BEFORE it removes anything (`recoverSwap`). Every rename of the fixed order below can be cut and run again.
//
// An fs error (it has a `code`) is an expected failure and becomes a value with a rule; anything else (a stop thrown by a test seam, a bug) is not caught: it leaves the folders as they are, and the next refresh recovers.
import nodeFs from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';

const NAMES = Object.freeze(['work', 'wt']);
const isFsError = e => typeof e?.code === 'string';

/** The folders of one copy: `live`, `next`, `old` and the marker file. */
export const swapDirs = crepo => Object.freeze({ live: path.join(crepo, 'live'), next: path.join(crepo, 'next'), old: path.join(crepo, 'old'), marker: path.join(crepo, 'swapping') });

function exists(fs, p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch (e) {
    if (e.code === 'ENOENT') return false;
    throw e;
  }
}

const stateError = () => Object.assign(new Error('the swap folders are in a state the fixed order cannot give'), { code: 'ESTATE' });

const pathsOf = (dirs, name) => ({ oldP: path.join(dirs.old, name), liveP: path.join(dirs.live, name), nextP: path.join(dirs.next, name) });

/** The new generation, when it is in `live/<x>`, goes back to `next/<x>`; all three present is a state the fixed order cannot give. */
function stepAside(fs, { liveP, nextP }) {
  if (!exists(fs, liveP)) return;
  if (exists(fs, nextP)) throw stateError();
  fs.renameSync(liveP, nextP);
}

/** One restore, for one name: the pair `old/<x>` is the older generation. */
function restoreOne(fs, dirs, name) {
  const p = pathsOf(dirs, name);
  if (!exists(fs, p.oldP)) return;
  stepAside(fs, p);
  fs.renameSync(p.oldP, p.liveP);
}

const bothLive = (fs, dirs) => NAMES.every(n => exists(fs, path.join(dirs.live, n)));

function restoreIfCut(fs, dirs) {
  const cut = exists(fs, dirs.marker);
  if (cut) NAMES.forEach(name => restoreOne(fs, dirs, name));
  return cut;
}

/**
 * Put the old pair back when the marker says the last swap was cut; with no marker nothing is restored. At the end `live/work` and `live/wt` must both exist. -> `ok({ recovered })` or `fail('copy-recover')`: nothing was removed, and the next refresh
 * starts with this step again. The step can be cut at any rename and run again (the marker goes last).
 */
export function recoverSwap({ crepo, fs = nodeFs }) {
  const dirs = swapDirs(crepo);
  try {
    return finishRecovery(fs, dirs, restoreIfCut(fs, dirs));
  } catch (e) {
    if (!isFsError(e)) throw e;
    return fail('copy-recover', { detail: e.code });
  }
}

function finishRecovery(fs, dirs, cut) {
  if (!bothLive(fs, dirs)) return fail('copy-recover', { detail: 'live/work or live/wt is missing' });
  if (cut) fs.unlinkSync(dirs.marker);
  return ok({ recovered: cut });
}

/** The content of a folder, removed entry by entry; the folder stays. A failure is reported, never swallowed. The refresh calls it for `old/` when it stages. */
export function clearFolder(fs, dir) {
  const left = [];
  for (const name of fs.readdirSync(dir)) {
    try {
      fs.rmSync(path.join(dir, name), { recursive: true, force: true });
    } catch (e) {
      left.push(e.code ?? 'ERR');
    }
  }
  return left;
}

function writeMarker(fs, dirs) {
  const temp = `${dirs.marker}.tmp`;
  fs.writeFileSync(temp, `${Date.now()}\n`, { mode: 0o600 });
  fs.renameSync(temp, dirs.marker);
}

function renameAll(fs, dirs) {
  for (const name of NAMES) {
    fs.renameSync(path.join(dirs.live, name), path.join(dirs.old, name));
    fs.renameSync(path.join(dirs.next, name), path.join(dirs.live, name));
  }
}

/** One failed swap: the old pair is put back at once. */
const failedSwap = (crepo, fs, e) => {
  const back = recoverSwap({ crepo, fs });
  return back.ok ? fail('copy-error', { detail: e.code }) : back;
};

/**
 * The swap (spec 5.4 step 4): the marker, then for `work` and then `wt` `rename(live/<x>, old/<x>)` and `rename(next/<x>, live/<x>)`, then the marker is removed. `old/` is NOT emptied here: a process of coai's box that started before the swap (`resolve`, `status` and
 * `cons_close` do not wait in the gate) may still use the old pair. The next refresh empties `old/` when it stages (`clearFolder`), before its box runs. A rename that fails -> `recoverSwap` at once, so the old pair is back, and `copy-error`; when the recovery
 * fails too -> `copy-recover`. -> `ok({})` or `fail(rule)`.
 */
export function swapCopy({ crepo, fs = nodeFs }) {
  const dirs = swapDirs(crepo);
  try {
    writeMarker(fs, dirs);
    renameAll(fs, dirs);
    fs.unlinkSync(dirs.marker);
  } catch (e) {
    if (!isFsError(e)) throw e;
    return failedSwap(crepo, fs, e);
  }
  return ok({});
}
