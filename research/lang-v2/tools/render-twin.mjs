// The twin spread beside the ratios (F3.S3, fix/lang-v2-report-figures-contract, item 4; the pre-registration's row G-9, `analysis-contract.md`, lines 294-297): "recorded, shown beside every ratio as a reference (n = 1, not a threshold), and never gates". The ratios are
// the ones the pilot's GO table recorded for the two A/A twins (`pilot.twinSpread`, which the extraction takes from the table's rows G-9 and G-19); nothing here is computed from the sessions. G-9 is the registered reference. G-19, the recorded A/A of each stack (plan entry
// 12.2, a registered GO row that never gates), stands beside it as a second reference: its cost and wall spread of each stack are read from the row's own words ("spread wall 1.10x, cost 1.01x, ..."), and a spread the row does not hold is said to be not recorded. Pure.
import { STACK_IDS } from './record-constants.mjs';
import { STACK_LABEL, ratio } from './render-format.mjs';

const PREFIX = 'Twin spread, a reference (n = 1, never a threshold)';
/** The measures G-9 records a ratio of: the words the report prints and the key of the ratio in row G-9. */
const RATIOS = Object.freeze({
  cpc: ['cost ratio', 'costRatio'], cpcAll: ['cost ratio', 'costRatio'], wallMs: ['wall ratio', 'wallRatio'], modelApiMs: ['model_api ratio', 'modelApiRatio'], activeMinusModelApiMs: ['active − model_api ratio', 'activeMinusModelApiRatio'],
});
/** The twins' names in brackets, or nothing when the row names none (a row that holds the ratios as an object). */
const pairText = pair => (pair === '' ? '' : ` (${pair})`);
const heldoutOf = ({ ratios, pair }) => `G-9 held-out difference ${ratios.heldoutPercentDiff} percent, ${ratios.heldoutDefectsDiff} defects${pairText(pair)}`;

const SECOND = 'Second twin spread, a reference (n = 1, never a threshold; G-9 is the registered one)';
const NOT_RECORDED = 'G-19: not recorded';
/** The words of G-19's spread that a measure of G-9's kind has: the cost per correct solution, with or without the voids, and the wall. */
const SPREADS = Object.freeze({ cpc: 'cost', cpcAll: 'cost', wallMs: 'wall' });
/** The part of G-19's text that one stack wrote (the stacks are joined by " | "), or undefined: the row names its stack at the start of the part. */
const partOf = ({ g19, stack }) => g19.split(' | ').find(part => new RegExp(`(?:^|[\\s;])${stack}: `).test(part));
/** The spread of one measure in a part, such as `1.22x`, or null when the part holds none (a twin missing, or a figure the row shows as a dash). */
const spreadOf = ({ part, word }) => (part === undefined ? null : new RegExp(`spread\\b[^|]*?\\b${word} (\\d+(?:\\.\\d+)?x)`).exec(part)?.[1] ?? null);
/** G-19's words for one spread word, such as `G-19 cost spread of the A/A twins, C# 1.22x, TS 1.01x`, or null when no stack has the spread. */
function g19Part({ g19, word }) {
  const cells = STACK_IDS.map(stack => [STACK_LABEL[stack], spreadOf({ part: partOf({ g19, stack }), word })]);
  return cells.every(([, value]) => value === null) ? null : `G-19 ${word} spread of the A/A twins, ${cells.map(([label, value]) => `${label} ${value ?? 'not recorded'}`).join(', ')}`;
}
/** The second reference: the parts for the given spread words, or the words that say G-19 is not recorded (absent, or with no spread of them). */
function secondReference({ g19, words }) {
  const parts = g19 === null ? [] : [...new Set(words)].map(word => g19Part({ g19, word })).filter(part => part !== null);
  return `${SECOND}: ${parts.length === 0 ? NOT_RECORDED : parts.join('; ')}.`;
}

/** G-19 beside the G-9 ratio of a measure it has a spread of (cost, wall): a space and the second reference; nothing for another measure. */
const secondOf = ({ g19, measure }) => (SPREADS[measure] === undefined ? '' : ` ${secondReference({ g19, words: [SPREADS[measure]] })}`);

/** For the tokens, which G-9 holds no ratio of: the words that say so, and the row G-19 as it stands (or that it is not recorded). */
const tokensText = g19 => `G-9 holds no ratio of the tokens; ${g19 === null ? NOT_RECORDED : `G-19: ${g19}`}.`;

/** The reference line under the ratios of one measure: the G-9 ratio of that measure with G-19's spread of it beside, the held-out difference for the success rate, and for the tokens the words that say G-9 holds no ratio of them. */
export function twinReference(data, measure) {
  const { g9, g19 } = data.pilot.twinSpread;
  const named = RATIOS[measure];
  if (named !== undefined) return `${PREFIX}: G-9 ${named[0]} ${ratio(g9.ratios[named[1]])}${pairText(g9.pair)}.${secondOf({ g19, measure })}`;
  return `${PREFIX}: ${measure === 'successRate' ? `${heldoutOf(g9)}.` : tokensText(g19)}`;
}

/** The whole of G-9 in one line, for the tables that carry every measure: each ratio the row records, and the held-out difference; then G-19's cost and wall spread. */
export function twinSummary(data) {
  const { g9, g19 } = data.pilot.twinSpread;
  const names = Object.values(RATIOS).filter((r, i, all) => all.findIndex(x => x[1] === r[1]) === i);
  return `${PREFIX}: G-9, ${names.map(([words, key]) => `${words} ${ratio(g9.ratios[key])}`).join(', ')}; ${heldoutOf(g9)}. ${secondReference({ g19, words: Object.values(SPREADS) })}`;
}
