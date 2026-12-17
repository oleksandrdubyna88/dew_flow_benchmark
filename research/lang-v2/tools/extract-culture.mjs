// The culture and `run.sh` block of the data (F3.S3, PR 13, item 2; D35, D38): per stack, how many data sessions had both boxes at the registered culture and how many scored the frozen `run.sh`, with every exception listed by rid. A session whose scoring box is not
// known (it had no completed pass), or whose `run.sh` differs from the hash the harness registered for its cell, never counts as holding. Pure over the rows.
import { ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { holdsCulture, frozenOf } from './extract-facts.mjs';
import { STACK_IDS } from './record-constants.mjs';

const sorted = list => list.toSorted((a, b) => (a < b ? -1 : Number(a > b)));

/** The count per stack: `{ sessions, holding, exceptions }`. `holds(row)` says whether a session holds. */
function perStack({ rows, holds }) {
  return Object.fromEntries(STACK_IDS.map(stack => {
    const own = rows.filter(r => r.stack === stack);
    const yes = own.filter(holds);
    return [stack, { sessions: own.length, holding: yes.length, exceptions: sorted(own.filter(r => !holds(r)).map(r => r.rid)) }];
  }));
}

/**
 * The rows with `runSh.frozen` set, and the two blocks: `ok({ rows, culture: { locale, perStack }, runSh: { perStack } })` | `fail`. `rows` are the data sessions' rows; `hashes` the registered `templateHashes` of the series.
 */
export function cultureBlocks({ rows, locale, hashes }) {
  const frozen = frozenOf({ sessions: rows, hashes });
  if (!frozen.ok) return frozen;
  const withFrozen = rows.map(r => ({ ...r, runSh: { sha256: r.runSh.sha256, frozen: frozen.value[r.rid], restored: r.runSh.restored } }));
  return ok({
    rows: withFrozen,
    culture: { locale, perStack: perStack({ rows: withFrozen, holds: r => holdsCulture({ culture: r.culture, locale }) }) },
    runSh: { perStack: perStack({ rows: withFrozen, holds: r => r.runSh.frozen }) },
  });
}

/** The culture and `run.sh` counts over the pairs a "without the flagged pairs" line keeps: `{ culture: { perStack }, runSh: { perStack } }`. `rows` are the data sessions' rows with `runSh.frozen` set (`cultureBlocks`), `flagged` the slots left out. */
export function withoutFlaggedBlocks({ rows, locale, flagged }) {
  const kept = rows.filter(r => !flagged.includes(r.slot));
  return { culture: { perStack: perStack({ rows: kept, holds: r => holdsCulture({ culture: r.culture, locale }) }) }, runSh: { perStack: perStack({ rows: kept, holds: r => r.runSh.frozen }) } };
}
