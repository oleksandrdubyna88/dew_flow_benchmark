// The figures of one cell, a task in one stack (F3.S3, PR 13; the pre-registration's section 2, `analysis-contract.md`, lines 143-163): the cost per correct solution from `cpcBoth` (`spikes/lang-explore/lib/records.mjs`, the one source), and for the other measures
// the MEDIAN of the measure over the cell's DATA attempts (a void is outside every measure but `CPC_all`, which counts what was paid). The tokens are a measure of their own for each model and kind, as the record holds them; no sum over models or kinds exists. An attempt
// whose value is not known is left out of the measure and counted (`missing`), never read as a zero. The success rate is accepted over the data attempts. `rows` are the cell's attempts, `[{ entry, record, verdict }]`; `acceptedOf(row)` says which reading is asked
// for (the primary one or the revised one); `models` are the models of the run's data attempts (`tokenModelsOf`). Pure.
import { sessionMeasure } from '../../../spikes/minigit-bench/lib/bare-record.mjs';
import { cpcBoth } from '../../../spikes/lang-explore/lib/records.mjs';
import { median } from '../../minigit/tools/pairs.mjs';
import { TOKEN_KINDS, UNSCORED_CLASS, VERDICT_WORDS, tokenMeasureId } from './record-constants.mjs';

const isNumber = x => typeof x === 'number' && Number.isFinite(x);
const knownLeaf = leaf => (leaf?.known === true ? leaf.value : null);
const killed = record => String(record.class).startsWith('killed');
const isData = row => row.entry.data === true;

/** The tokens a record holds per model, or null when the record does not know them. */
const tokensOf = record => knownLeaf(record.cost?.tokens);

/** One kind of one model of a record: `{ value, censored }`, or null when the record holds no such figure (an unknown record, a model the attempt did not use, a kind the entry lacks). */
function tokenValue({ record, model, field }) {
  const value = tokensOf(record)?.[model]?.[field];
  return isNumber(value) ? { value, censored: killed(record) } : null;
}

/** The models the data attempts used, sorted: the union of the model keys of every data attempt whose tokens are known. */
export function tokenModelsOf(rows) {
  const models = rows.filter(isData).flatMap(r => Object.keys(tokensOf(r.record) ?? {}));
  return [...new Set(models)].toSorted();
}

/** The reader of each secondary measure over a record: `(record) => { value, censored } | null`. */
const READERS = Object.freeze(['wallMs', 'modelApiMs', 'activeMinusModelApiMs'].map(measure => [measure, record => sessionMeasure(record, measure)]));

/** The figure of one measure: the median over the data attempts' known values, the count of the attempts left out, and why there is no value. `parts` is `{ value, censored } | null` for each data attempt. */
function medianFigure(parts) {
  const known = parts.filter(p => p !== null);
  const missing = parts.length - known.length;
  if (known.length === 0) return { value: null, missing, censored: false, unknownWhy: parts.length === 0 ? 'the stack has no data attempt' : 'no data attempt has a known value' };
  return { value: median(known.map(p => p.value)), missing, censored: known.some(p => p.censored) };
}

/** Every secondary figure of a cell: the three times and the tokens of each model and kind. */
function secondaryFigures({ data, models }) {
  const times = READERS.map(([measure, read]) => [measure, medianFigure(data.map(r => read(r.record)))]);
  const tokens = models.flatMap(model => TOKEN_KINDS.map(k => [tokenMeasureId({ model, kind: k.kind }), medianFigure(data.map(r => tokenValue({ record: r.record, model, field: k.field })))]));
  return Object.fromEntries([...times, ...tokens]);
}

/** The figure of a cost-per-correct-solution leaf: `{ value, spendUsd, censored, noSolution, missing }`, or the reason it is not known; `missing` counts the attempts whose cost is not known. */
function figureOfCpc({ cpc, spendUsd }, missing) {
  if (!cpc.known) return { value: null, unknownWhy: cpc.why, missing };
  return { value: cpc.value, spendUsd: cpc.value === null ? cpc.spendUsd : (spendUsd.value ?? null), censored: cpc.bound === '>=' || spendUsd.bound === '>=', noSolution: cpc.value === null, missing };
}

const costMissing = rows => rows.filter(r => sessionMeasure(r.record, 'costUsd') === null).length;

/** The count of each verdict word over the cell: the verdict of the ten passes, and `unscored: environment` from the run-map class of a void whose scoring the environment exhausted. */
function verdictCounts(rows) {
  const word = row => (row.record.class === UNSCORED_CLASS ? 'unscored: environment' : row.verdict);
  return Object.fromEntries(VERDICT_WORDS.map(w => [w, rows.filter(r => word(r) === w).length]));
}

/** The summed cost of every attempt of the cell (the spend the report shows beside an undefined ratio), or null when a cost is not known. */
function spendOf(rows) {
  const costs = rows.map(r => sessionMeasure(r.record, 'costUsd'));
  return costs.includes(null) ? null : costs.reduce((sum, c) => sum + c.value, 0);
}

/**
 * The cell of a task in a stack: `{ ran, attempts, dataAttempts, voids, accepted, spendUsd, verdicts, figures }`, `figures` holding the measures of `measuresOf(models)`. `ran` is false for a cell with no attempt at all (a round that did not run).
 */
export function cellFigures({ rows, acceptedOf, models = [] }) {
  const data = rows.filter(isData);
  const accepted = data.filter(r => acceptedOf(r) === true).length;
  const both = cpcBoth(rows.map(r => ({ record: r.record, accepted: acceptedOf(r) === true })));
  const rate = data.length === 0 ? { value: null, unknownWhy: 'the stack has no data attempt' } : { value: accepted / data.length };
  return {
    ran: rows.length > 0, attempts: rows.length, dataAttempts: data.length, voids: rows.length - data.length, accepted, spendUsd: spendOf(rows), verdicts: verdictCounts(rows),
    figures: { cpc: figureOfCpc(both.cpc, costMissing(data)), cpcAll: figureOfCpc(both.cpcAll, costMissing(rows)), successRate: rate, ...secondaryFigures({ data, models }) },
  };
}
