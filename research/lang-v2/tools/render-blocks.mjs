// The registry of the report's placeholders (F3.S3, PR 13, item 4): each `{{block:<name>}}` is a function of the data file, each `{{quote:<name>}}` a quotation stored in it. A name that is not here fails the render and lists the legal ones. Pure.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { knownOriginal, outcomes, overall, perTask } from './render-figures.mjs';
import { memory, replay, spend } from './render-audit.mjs';
import { passRuns } from './render-pass-runs.mjs';
import { prediction } from './render-prediction.mjs';
import { adjudication, amendments, attempts, controls, culture, identities, pilot, quiet } from './render-records.mjs';
import { costChecks, v1Metrics } from './render-v1.mjs';

/** The blocks, by name. */
export const BLOCKS = Object.freeze({
  identities, pilot, amendments, prediction, 'per-task': perTask, outcomes, 'pass-runs': passRuns, overall, 'known-original': knownOriginal, 'v1-metrics': v1Metrics, 'cost-checks': costChecks, memory, culture, attempts, quiet, spend, replay, adjudication, controls,
});

const CLAIM = 'The claim and its stated limit (D73)';
const OUTSIDE = 'Outside the claim';
const blockquote = lines => lines.map(l => `> ${l}`.trimEnd()).join('\n');

const THREAT = 'threat:';
const legalQuotes = q => `no such quotation; the legal ones are claim, outside and ${Object.keys(q.threats).map(t => `${THREAT}${t}`).join(', ')}`;

/** The quotations, by name: each is the Stage 1 text (never §9's older paragraph). A threat is `threat:T<n>` (`threat:T6, T9`). */
function quoteOf({ data, name }) {
  const q = data.quotes;
  const lines = { claim: q.blocks[CLAIM], outside: q.blocks[OUTSIDE], ...Object.fromEntries(Object.entries(q.threats).map(([id, t]) => [`${THREAT}${id}`, [t.sentence]])) };
  return lines[name] === undefined ? fail(legalQuotes(q)) : ok(blockquote(lines[name]));
}

/** The resolver of a template over a data file: `(kind, name) => ok(text) | fail`. */
export const resolverOf = data => (kind, name) => {
  if (kind === 'quote') return quoteOf({ data, name });
  const block = BLOCKS[name];
  return block === undefined ? fail(`no such block; the legal ones are ${Object.keys(BLOCKS).join(', ')}`) : ok(block(data));
};
