// The pass-level environment attempts and re-runs, per stack (F3.S3, fix/lang-v2-report-fourth-reading, item 3; C:39 and D71: a pass with an environment failure is run again whole, each attempt recorded; the T6/T9 sentence says environment failures are counted per stack).
// The harness records the class of each attempt in the attempt file (`kind`: `completed` or `environment`), `extract-sessions.mjs` keeps it as a count for each pass, and this module counts, over the data-kind sessions of a stack (the voids included, as every attempt is in the
// report) and over all the pairs and without the flagged ones: the passes with at least one environment attempt, the environment attempts, the passes that ran more than once and the attempts after the first of those. A pass with one attempt is no re-run, however it ended. Pure.
import { STACK_IDS } from './record-constants.mjs';

const sum = (list, pick) => list.reduce((n, item) => n + pick(item), 0);
const reruns = p => Math.max(0, p.attempts - 1);

/** The passes of a session that hold an event: an environment attempt, or more than one attempt. */
const eventful = p => p.environment > 0 || p.attempts > 1;

/** The counts of the sessions `rows` of one stack. `rids` are the sessions that hold an event, sorted. */
function countsOf(rows) {
  const passes = rows.flatMap(r => r.passes);
  const ids = rows.filter(r => r.passes.some(eventful)).map(r => r.rid).toSorted((a, b) => (a < b ? -1 : Number(a > b)));
  return {
    sessions: rows.length, environmentPasses: passes.filter(p => p.environment > 0).length, environmentAttempts: sum(passes, p => p.environment),
    rerunPasses: passes.filter(p => p.attempts > 1).length, rerunAttempts: sum(passes, reruns), rids: ids,
  };
}

const perStack = rows => Object.fromEntries(STACK_IDS.map(stack => [stack, countsOf(rows.filter(r => r.stack === stack))]));

/** `{ all, withoutFlagged }`, each `{ csharp, node }` of counts: `rows` are the data-kind sessions' rows (`passes`, `stack`, `slot`, `rid`), `flagged` the slots a "without the flagged pairs" line leaves out. */
export const passRunsOf = ({ rows, flagged }) => ({ all: perStack(rows), withoutFlagged: perStack(rows.filter(r => !flagged.includes(r.slot))) });
