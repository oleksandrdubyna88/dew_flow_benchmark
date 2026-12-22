// The cost each session adds to `CPC_all`, as the figure calculation sums it (F3.S3, fix/lang-v2-report-third-reading, plan gate findings 1, 3, 6 and 8): the render must not rebuild the figure, so the extraction records, for each session, the value `sessionMeasure` gives
// (the very helper `cell-figures.mjs` sums), the basis it came from (the headline recompute, or the stop-rule figure when the headline is not known or the session was killed) and the headline recompute apart. A value that is not known is `null`, never a zero. Pure.
import { sessionMeasure } from '../../../spikes/minigit-bench/lib/bare-record.mjs';

/** The headline recompute of a record in dollars, or null when it is not known. */
const headlineOf = record => (record.cost?.headlineUsd?.known === true ? record.cost.headlineUsd.value.usd : null);

/** The basis of the figure the calculation took: `headline` when it is the headline recompute (a killed session's is a lower bound read from the stop rule), `stop-rule` otherwise, null when no figure is known. */
function basisOf({ record, usd, headlineUsd }) {
  if (usd === null) return null;
  return usd === headlineUsd && !record.class.startsWith('killed') ? 'headline' : 'stop-rule';
}

/** `{ usd, basis, headlineUsd }` of one session's record: the cost CPC_all sums, where it comes from, and the headline recompute. */
export function cpcAllCostOf(record) {
  const usd = sessionMeasure(record, 'costUsd')?.value ?? null;
  const headlineUsd = headlineOf(record);
  return { usd, basis: basisOf({ record, usd, headlineUsd }), headlineUsd };
}

/** `{ <rid>: { usd, basis, headlineUsd } }` for every session, in the order of the rids. */
export const cpcAllCostByRid = sessions => Object.fromEntries(sessions.map(s => [s.row.rid, cpcAllCostOf(s.record)]).toSorted(([a], [b]) => (a < b ? -1 : 1)));
