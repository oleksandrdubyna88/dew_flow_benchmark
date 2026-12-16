// The figures of one cell, a task in one stack (F3.S3, PR 13; the parent's section 9, "Primary metric, exactly (D24)"): the cost per correct solution from `cpcBoth` (`spikes/lang-explore/lib/records.mjs`, the one source), and every other measure by the same
// rule over the same sessions: the sum over the DATA attempts per accepted attempt (a void is outside every measure but `CPC_all`, which counts what was paid). The success rate is accepted over the data attempts. `rows` are the cell's attempts,
// `[{ entry, record, verdict }]`; `acceptedOf(row)` says which reading is asked for (the primary one or the revised one). Pure.
import { sessionMeasure } from '../../../spikes/minigit-bench/lib/bare-record.mjs';
import { cpcBoth } from '../../../spikes/lang-explore/lib/records.mjs';
import { UNSCORED_CLASS, VERDICT_WORDS } from './record-constants.mjs';

const knownLeaf = leaf => (leaf?.known === true ? leaf.value : null);

/** The tokens of a record, all models and all kinds (input, output, cache read, cache write): `{ value, censored }` or null when the record does not know them. */
function tokensMeasure(record) {
  const perModel = knownLeaf(record.cost?.tokens);
  if (perModel === null) return null;
  const sum = Object.values(perModel).reduce((total, t) => total + (t.input ?? 0) + (t.output ?? 0) + (t.cacheRead ?? 0) + (t.cacheWrite ?? 0), 0);
  return { value: sum, censored: String(record.class).startsWith('killed') };
}

const MEASURE_OF = Object.freeze({
  tokens: tokensMeasure, wallMs: r => sessionMeasure(r, 'wallMs'), modelApiMs: r => sessionMeasure(r, 'modelApiMs'), activeMinusModelApiMs: r => sessionMeasure(r, 'activeMinusModelApiMs'),
});

/** The figure of a cost-per-correct-solution leaf: `{ value, spendUsd, censored, noSolution }`, or the reason it is not known. */
function figureOfCpc({ cpc, spendUsd }) {
  if (!cpc.known) return { value: null, unknownWhy: cpc.why };
  return { value: cpc.value, spendUsd: cpc.value === null ? cpc.spendUsd : (spendUsd.value ?? null), censored: cpc.bound === '>=' || spendUsd.bound === '>=', noSolution: cpc.value === null };
}

/** A measure per accepted attempt, over the data attempts: `{ value, censored }`; unknown when a session's figure is not known, no value when nothing is accepted. */
function perAccepted({ rows, accepted, measure }) {
  const parts = rows.map(r => MEASURE_OF[measure](r.record));
  if (parts.includes(null)) return { value: null, unknownWhy: `${measure} is not known for a data attempt` };
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  return { value: accepted === 0 ? null : total / accepted, censored: parts.some(p => p.censored) };
}

const isData = row => row.entry.data === true;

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
 * The cell of a task in a stack: `{ ran, attempts, dataAttempts, voids, accepted, spendUsd, verdicts, figures }`, `figures` holding the seven measures. `ran` is false for a cell with no attempt at all (a round that did not run).
 */
export function cellFigures({ rows, acceptedOf }) {
  const data = rows.filter(isData);
  const accepted = data.filter(r => acceptedOf(r) === true).length;
  const both = cpcBoth(rows.map(r => ({ record: r.record, accepted: acceptedOf(r) === true })));
  const others = Object.fromEntries(Object.keys(MEASURE_OF).map(m => [m, perAccepted({ rows: data, accepted, measure: m })]));
  const rate = data.length === 0 ? { value: null } : { value: accepted / data.length };
  return {
    ran: rows.length > 0, attempts: rows.length, dataAttempts: data.length, voids: rows.length - data.length, accepted, spendUsd: spendOf(rows), verdicts: verdictCounts(rows),
    figures: { cpc: figureOfCpc(both.cpc), cpcAll: figureOfCpc(both.cpcAll), successRate: rate, ...others },
  };
}
