// The pass-level environment attempts and re-runs, per stack (F3.S3, fix/lang-v2-report-fourth-reading, item 3; C:39 and D71: a pass with an environment failure is run again whole, each attempt recorded; the T6/T9 sentence says environment failures are counted per stack).
// The harness records the class of each attempt in the attempt file (`kind`: `completed` or `environment`), `extract-sessions.mjs` keeps it as a count for each pass, and this module counts, over the data-kind sessions of a stack (the voids included, as every attempt is in the
// report) and over all the pairs and without the flagged ones: the passes with at least one environment attempt, the environment attempts, the passes that ran more than once and the attempts after the first of those. A pass with one attempt is no re-run, however it ended. Pure.
import { DATA_KIND } from './extract-series.mjs';
import { STACK_IDS } from './record-constants.mjs';

const sum = (list, pick) => list.reduce((n, item) => n + pick(item), 0);
const reruns = p => Math.max(0, p.attempts - 1);

const isEnvironment = p => p.environment > 0;
const isRerun = p => p.attempts > 1;

/** A session of the run-map's data kind, a void included: the boundary of the counts, held here so that no caller can widen it. */
const isDataKind = r => r.runKind === DATA_KIND;

const byCode = (a, b) => (a < b ? -1 : Number(a > b));
const ridsOf = (rows, holds) => rows.filter(r => r.passes.some(holds)).map(r => r.rid).toSorted(byCode);

/** The counts of the sessions `rows` of one stack, with two lists of sessions, sorted: the sessions that hold an environment attempt and the sessions that hold a pass run more than once (a session may be in both). */
function countsOf(rows) {
  const passes = rows.flatMap(r => r.passes);
  return {
    sessions: rows.length, environmentPasses: passes.filter(isEnvironment).length, environmentAttempts: sum(passes, p => p.environment),
    rerunPasses: passes.filter(isRerun).length, rerunAttempts: sum(passes, reruns), environmentRids: ridsOf(rows, isEnvironment), rerunRids: ridsOf(rows, isRerun),
  };
}

const perStack = rows => Object.fromEntries(STACK_IDS.map(stack => [stack, countsOf(rows.filter(r => r.stack === stack))]));

/** `{ all, withoutFlagged }`, each `{ csharp, node }` of counts: `rows` are the rows of the sessions (`passes`, `stack`, `slot`, `rid`, `runKind`), of which only those of the data kind are counted; `flagged` are the slots a "without the flagged pairs" line leaves out. */
export function passRunsOf({ rows, flagged }) {
  const own = rows.filter(isDataKind);
  return { all: perStack(own), withoutFlagged: perStack(own.filter(r => !flagged.includes(r.slot))) };
}
