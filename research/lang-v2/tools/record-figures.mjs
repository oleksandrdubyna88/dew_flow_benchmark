// The figures of the whole record for one reading (F3.S3, PR 13; the parent's section 9 and the pre-registration's per-task and overall lines): the cell of every task in both stacks, the ratio of every task for every measure, and the summaries over the six
// tasks and again per kind, each over the defined ratios only with its denominator. The reading is the caller's: `acceptedOf` is the primary one (`explore.accepted`) or the revised one (`revisedAccepted`), the same functions over the same sessions
// and the same costs. `keep(row)` drops the sessions of the pairs a caller leaves out (the lines "without flagged pairs"); `models` are the models of the data attempts (one token measure for each model and kind); when omitted they are derived from `rows`, never silently none. Pure.
import { cellFigures, tokenModelsOf } from './cell-figures.mjs';
import { STACK_IDS, measureIdsOf } from './record-constants.mjs';
import { ratioOutcome, summarise } from './summary.mjs';

/** The cells of a task, one per stack, and the outcome of the ratio for every measure. */
function taskFigures({ rows, acceptedOf, measures, models }) {
  const cells = Object.fromEntries(STACK_IDS.map(stack => [stack, cellFigures({ rows: rows.filter(r => r.entry.stack === stack), acceptedOf, models })]));
  return { cells, outcomes: Object.fromEntries(measures.map(measure => [measure, ratioOutcome({ csharp: cells.csharp, node: cells.node, measure })])) };
}

/** The summary of every measure over the tasks of `list`. */
const summariesOf = ({ list, perTask, measures }) => Object.fromEntries(measures.map(measure => [measure, summarise(list.map(task => ({ ...perTask[task].outcomes[measure], task })))]));

/**
 * `{ tasks, overall, perKind }`: `tasks[id]` is `{ cells, outcomes }`, `overall[measure]` the summary over `tasks`, `perKind[kind][measure]` the summary over the tasks of that kind that the run holds. `rows` are `[{ entry, record, verdict }]` of the
 * `data` kind (every attempt, voids and re-runs included).
 */
export function figuresOf({ rows, tasks, kinds, acceptedOf, keep = () => true, models = tokenModelsOf(rows) }) {
  const [kept, measures] = [rows.filter(keep), measureIdsOf(models)];
  const perTask = Object.fromEntries(tasks.map(task => [task, taskFigures({ rows: kept.filter(r => r.entry.task === task), acceptedOf, measures, models })]));
  const perKind = Object.fromEntries(Object.entries(kinds).map(([kind, list]) => [kind, summariesOf({ list: list.filter(task => perTask[task] !== undefined), perTask, measures })]));
  return { tasks: perTask, overall: summariesOf({ list: tasks, perTask, measures }), perKind };
}
