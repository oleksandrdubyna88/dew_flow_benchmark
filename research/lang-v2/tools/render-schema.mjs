// What the render needs of a data file, checked at its boundary (F3.S3, fix/lang-v2-report-figures-contract, plan G1): every key the template's blocks read that a data file of an older shape lacks is a refusal naming the key, never a fallback text. Pure.
import { missingLines } from './render-prediction.mjs';

/** The keys, as dotted paths, that the blocks added by the contract fix read; a key may hold an empty list, never be absent or null. */
export const REQUIRED_KEYS = Object.freeze([
  'prediction.lines', 'tokenModels', 'flaggedSlots', 'pilot.twinSpread.g9.ratios', 'spend.sessions', 'spend.withoutFlagged.lines', 'memoryWithoutFlagged', 'memoryEvidence.thresholdPercent', 'replay.voids', 'amendments.byHand', 'amendments.instrument', 'amendments.inputs',
]);

const valueAt = (data, dotted) => dotted.split('.').reduce((x, k) => (x === undefined || x === null ? undefined : x[k]), data);
const absent = x => x === undefined || x === null;

/** The sentence refusing a data file, or null: the first required key it lacks, a pair record without its task, a registered prediction that lacks one of its numbered lines. */
export function schemaProblem(data) {
  const key = REQUIRED_KEYS.find(k => absent(valueAt(data, k)));
  if (key !== undefined) return `the data file lacks ${key}: extract it again with this version of the extract tool`;
  if (data.pairs.some(p => typeof p.task !== 'string')) return 'the data file lacks pairs[].task: extract it again with this version of the extract tool';
  const lines = missingLines(data.prediction.lines);
  return lines.length === 0 ? null : `the registered prediction in the data file has no line numbered ${lines.join(', ')}`;
}
