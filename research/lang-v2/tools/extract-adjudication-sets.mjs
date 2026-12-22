// The adjudication's counts without the flagged pairs (F3.S3, fix/lang-v2-report-fourth-reading, item 2 and gate findings G1 and G5; C:499 "Every line is shown twice"). The two files of the adjudication hold, per session, `packets`, `droppedCases` (the session's packets whose case
// was dropped at step 1), `buildFailed`, `harnessCases` and `harnessPivotal`, and, per task and stack, the packets, the step-1 and the step-2 counts. A count of a set of pairs is derived from the sessions' rows, never guessed:
//   - packets, failed builds, harness cases and pivotal cases are sums over the sessions of the set;
//   - the step-2 `product` count is the packets less the harness cases, when the file's two step-2 counts add up to its packets;
//   - the step-1 `spec-ambiguity` count of a session is bounded by its `droppedCases` (a packet judged ambiguous has its case dropped), so where the sum of `droppedCases` over a task and stack equals the file's count, every session of the group equals its bound, and a
//     subset's count is the sum of its bounds; where the two differ the count of a subset is not determined, and it is `null`. A group the set keeps whole has the file's counts.
// The number of distinct cases excluded at step 1 for a task has no session grain (no file holds a case or the sessions it failed in, D41), so it is not derived: the report gives it over all the pairs only. Counts only. Pure.
import { harnessByTaskStack } from './extract-harness.mjs';

const sum = (rows, pick) => rows.reduce((n, r) => n + pick(r), 0);
const ids = rows => rows.map(r => r.rid).toSorted((a, b) => (a < b ? -1 : Number(a > b)));
const addsUp = (counts, total) => sum(Object.values(counts), n => n) === total;

/** The packets dropped at step 1 of each task of `tasks`, over the rows (`{ task, droppedCases }`). */
export const droppedPacketsOf = ({ rows, tasks }) => Object.fromEntries(tasks.map(task => [task, sum(rows.filter(r => r.task === task), r => r.droppedCases)]));

/** A data session's row in the shape of a row of `revised.json`: the primary and the revised acceptance, and the counts. */
const flatOf = r => ({ rid: r.rid, task: r.task, stack: r.stack, slot: r.slot, primaryAccepted: r.accepted, revisedAccepted: r.revised.accepted, packets: r.revised.packets, droppedCases: r.revised.droppedCases, buildFailed: r.revised.buildFailed, harnessCases: r.revised.harnessCases, harnessPivotal: r.revised.harnessPivotal });

/** The counts of the sessions of a set, in the shape of `counts.revised` (but for the distinct cases excluded, which have no session grain). */
function revisedCounts({ rows, tasks }) {
  const harness = rows.filter(r => r.harnessCases > 0);
  return {
    rows: rows.length, rejectedToAccepted: rows.filter(r => !r.primaryAccepted && r.revisedAccepted).length, acceptedToRejected: rows.filter(r => r.primaryAccepted && !r.revisedAccepted).length,
    packets: sum(rows, r => r.packets), buildFailed: rows.filter(r => r.buildFailed).length, droppedPacketsPerTask: droppedPacketsOf({ rows, tasks }), harnessSessions: ids(harness), harnessPivotalSessions: ids(harness.filter(r => r.harnessPivotal)),
  };
}

const NOT_DETERMINED = Object.freeze({ 'spec-ambiguity': null, 'not-ambiguous': null });
const whole = ({ own, kept }) => kept.length === own.length;
const determined = ({ row, own }) => sum(own, r => r.droppedCases) === row.step1['spec-ambiguity'] && addsUp(row.step1, row.packets);

/** The step-1 counts of the sessions `kept` of a group: the file's when the whole group is kept, else the sum of the sessions' bounds where the file determines them, else `null` for both. */
function step1Of({ row, own, kept, packets }) {
  if (whole({ own, kept })) return { ...row.step1 };
  if (!determined({ row, own })) return { ...NOT_DETERMINED };
  const ambiguous = sum(kept, r => r.droppedCases);
  return { 'spec-ambiguity': ambiguous, 'not-ambiguous': packets - ambiguous };
}

/** The step-2 counts of the kept sessions: the harness cases are sums; the product count is derived only where the file's two counts add up to its packets (else `null`). */
function step2Of({ row, kept, packets }) {
  const harness = sum(kept, r => r.harnessCases);
  return { product: addsUp(row.step2, row.packets) ? packets - harness : null, harness };
}

/** The row of a task and stack for the kept sessions: its packets, and its step-1 and step-2 counts. */
function groupRow({ row, own, kept }) {
  const packets = sum(kept, r => r.packets);
  return { task: row.task, stack: row.stack, packets, step1: step1Of({ row, own, kept, packets }), step2: step2Of({ row, kept, packets }) };
}

const inGroup = row => r => r.task === row.task && r.stack === row.stack;

/**
 * The counts of the data sessions whose pair is not in `flagged`: `{ revised, summary: { rows }, harnessByTaskStack }`. `rows` are the rows of the data file's sessions (a data session carries its `revised` reading, with the packets, the packets dropped and the failed-build flag);
 * `summaryRows` the rows of `summary.json` (the groups, and the counts a group kept whole has).
 */
export function withoutFlaggedCounts({ rows, summaryRows, flagged }) {
  const flat = rows.filter(r => r.data && r.revised).map(flatOf);
  const kept = flat.filter(r => !flagged.includes(r.slot));
  const tasks = [...new Set(summaryRows.map(r => r.task))].toSorted();
  return {
    revised: revisedCounts({ rows: kept, tasks }),
    summary: { rows: summaryRows.map(row => groupRow({ row, own: flat.filter(inGroup(row)), kept: kept.filter(inGroup(row)) })) },
    harnessByTaskStack: harnessByTaskStack({ revised: { rows: kept }, summary: { rows: summaryRows } }),
  };
}
