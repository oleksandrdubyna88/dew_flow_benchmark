// The ratio of a task and the summaries over the tasks (F3.S3, PR 13; the parent's section 9, the five cases and "per task (D28)"): pure functions over cells and ratio outcomes, for every measure alike. The orientation is C# over TS. The median is v1's
// `median` (imported, never copied). A ratio is defined only when both stacks have an accepted attempt; the spend of a stack with no correct solution bounds nothing, so no ratio is derived from it. Every summary states its denominator (k of n)
// and its line of undefined outcomes; none stands for all the tasks.
import { median } from '../../minigit/tools/pairs.mjs';
import { CASES } from './record-constants.mjs';

const isNumber = x => typeof x === 'number' && Number.isFinite(x);

const figureOf = (cell, measure) => cell.figures[measure]?.value;
const usable = (cell, measure) => isNumber(figureOf(cell, measure));

/** The case of two cells that both ran and both have a correct solution: the figures decide (a ratio needs two figures and a TS figure above zero). */
const figuredCase = ({ csharp, node, measure }) => (usable(csharp, measure) && usable(node, measure) && figureOf(node, measure) > 0 ? CASES.defined : CASES.unknown);

/** The case of a task for one measure, from the two cells (`{ ran, accepted, figures }`): not run first, then the stack that has no correct solution, then the figure. */
function caseOf({ csharp, node, measure }) {
  const [csNone, tsNone] = [csharp.accepted === 0, node.accepted === 0];
  const ranBoth = csharp.ran && node.ran;
  const early = [[!ranBoth, CASES.notRun], [csNone && tsNone, CASES.neither], [tsNone, CASES.tsNone], [csNone, CASES.csNone]].find(([holds]) => holds);
  return early === undefined ? figuredCase({ csharp, node, measure }) : early[1];
}

/** What a stack says beside an undefined ratio: its attempts, its spend (null for a stack that did not run: no attempt is never a zero cost) and its figure for the measure. */
const sideOf = ({ cell, measure }) => ({
  ran: cell.ran, attempts: cell.attempts, accepted: cell.accepted, spendUsd: cell.ran ? (cell.spendUsd ?? null) : null, value: cell.figures[measure]?.value ?? null,
});

/** The outcome of one task for one measure: `{ case, value, csharp, node }`. `value` is the ratio C# over TS, and only a `defined` case has one. */
export function ratioOutcome({ csharp, node, measure }) {
  const found = caseOf({ csharp, node, measure });
  const value = found === CASES.defined ? csharp.figures[measure].value / node.figures[measure].value : null;
  return { case: found, value, csharp: sideOf({ cell: csharp, measure }), node: sideOf({ cell: node, measure }) };
}

const geometricMean = values => (values.length === 0 ? null : Math.exp(values.reduce((sum, v) => sum + Math.log(v), 0) / values.length));

const countOf = (outcomes, word) => outcomes.filter(o => o.case === word).length;

/** The line of undefined outcomes: how many tasks each case holds ("C# alone had no correct solution in x tasks, TS alone in y, both in z"). */
const undefinedCases = outcomes => ({
  csNone: countOf(outcomes, CASES.csNone), tsNone: countOf(outcomes, CASES.tsNone), neither: countOf(outcomes, CASES.neither), notRun: countOf(outcomes, CASES.notRun), unknown: countOf(outcomes, CASES.unknown),
});

const medianOf = values => (values.length === 0 ? null : median(values));
const definedValues = outcomes => outcomes.filter(o => o.case === CASES.defined).map(o => o.value);

/**
 * The summary of the outcomes of a set of tasks for one measure: the median, the geometric mean and the count of tasks where C# is higher, all over the DEFINED ratios only, with the denominator (`k` defined of `n` tasks) and the undefined line. `outcomes` is
 * `[{ case, value, task? }]`. No defined ratio gives `null` for the figures, never a zero.
 */
export function summarise(outcomes) {
  const defined = definedValues(outcomes);
  return {
    k: defined.length, n: outcomes.length, median: medianOf(defined), geomean: geometricMean(defined), higher: defined.filter(v => v > 1).length,
    undefinedCases: undefinedCases(outcomes), undefinedTasks: outcomes.filter(o => o.case !== CASES.defined).map(o => ({ task: o.task, case: o.case })),
  };
}
