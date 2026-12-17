// The twin spread beside the ratios (F3.S3, fix/lang-v2-report-figures-contract, item 4; the pre-registration's row G-9, `analysis-contract.md`, lines 294-297): "recorded, shown beside every ratio as a reference (n = 1, not a threshold), and never gates". The ratios are
// the ones the pilot's GO table recorded for the two A/A twins (`pilot.twinSpread`, which the extraction takes from the table's rows G-9 and G-19); nothing here is computed from the sessions. Pure.
import { ratio } from './render-format.mjs';

const PREFIX = 'Twin spread, a reference (n = 1, never a threshold)';
/** The measures G-9 records a ratio of: the words the report prints and the key of the ratio in row G-9. */
const RATIOS = Object.freeze({
  cpc: ['cost ratio', 'costRatio'], cpcAll: ['cost ratio', 'costRatio'], wallMs: ['wall ratio', 'wallRatio'], modelApiMs: ['model_api ratio', 'modelApiRatio'], activeMinusModelApiMs: ['active − model_api ratio', 'activeMinusModelApiRatio'],
});
/** The twins' names in brackets, or nothing when the row names none (a row that holds the ratios as an object). */
const pairText = pair => (pair === '' ? '' : ` (${pair})`);
const heldoutOf = ({ ratios, pair }) => `G-9 held-out difference ${ratios.heldoutPercentDiff} percent, ${ratios.heldoutDefectsDiff} defects${pairText(pair)}`;

/** The reference line under the ratios of one measure: the G-9 ratio of that measure, the held-out difference for the success rate, and for a measure G-9 holds no ratio of (the tokens) the words that say so, with G-19's spread when it was run. */
export function twinReference(data, measure) {
  const { g9, g19 } = data.pilot.twinSpread;
  const named = RATIOS[measure];
  if (named !== undefined) return `${PREFIX}: G-9 ${named[0]} ${ratio(g9.ratios[named[1]])}${pairText(g9.pair)}.`;
  if (measure === 'successRate') return `${PREFIX}: ${heldoutOf(g9)}.`;
  return `${PREFIX}: G-9 holds no ratio of the tokens${g19 === null ? '' : `; G-19: ${g19}`}.`;
}

/** The whole of G-9 in one line, for the tables that carry every measure: each ratio the row records, and the held-out difference. */
export function twinSummary(data) {
  const { g9 } = data.pilot.twinSpread;
  const names = Object.values(RATIOS).filter((r, i, all) => all.findIndex(x => x[1] === r[1]) === i);
  return `${PREFIX}: G-9, ${names.map(([words, key]) => `${words} ${ratio(g9.ratios[key])}`).join(', ')}; ${heldoutOf(g9)}.`;
}
