// The cell id of coai's box and its stop (E10 PR 2, spec 7.3). Pure of the launch: it takes the janitor's `endCell` and the shared `killTree` as dependencies (`d`), so a test can record the signals.
//
// The cell marker `BENCH_CELL=<id>` is matched whole (`minigit-bench/lib/janitor.mjs`), so the agent's stop and `endSurvivors` for `<cell>` never touch a process of `<cell>-coai`, and coai's stop never touches the agent (F6).

export const STOP_GRACE_MS = 10_000;
export const CLOSE_WAIT_MS = 5_000;

/** The cell id of coai's box (and of the copy box) for the agent's cell id. */
export const coaiCellOf = cellId => `${cellId}-coai`;

/** Wait for `exited` at most `ms`; the timer never keeps the process alive. */
async function waitClosed(exited, ms) {
  let timer = null;
  const late = new Promise(resolve => { timer = setTimeout(resolve, ms); });
  try {
    await Promise.race([exited, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Stop coai's box: (1) end coai's stdin; (2) `d.endCell` for the cell `cellId` of coai's box (SIGTERM to each inner process, the wait, then the one shared `killTree`, then `endSurvivors`); (3) wait for the `close` of the child, `d.closeWaitMs` at most.
 * -> `endCell`'s record. A copy box that is still running has the same cell id and ends with it.
 */
export async function stopCoai({ child, cellId, exited, d }) {
  child.stdin.end();
  const record = await d.endCell({ cellId, bwrapPid: child.pid, graceMs: d.graceMs ?? STOP_GRACE_MS, killTree: d.killTree, procApi: d.procApi });
  await waitClosed(exited, d.closeWaitMs ?? CLOSE_WAIT_MS);
  return record;
}
