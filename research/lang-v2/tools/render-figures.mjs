// The blocks of the figures (F3.S3, PR 13, item 6; the parent's section 9): the per-task table of every measure with the primary and the revised reading side by side, the counts of verdicts per stack with the deviations beside `accepted`, the figures over the
// tasks and per kind with and without the flagged pairs, and the known and original tasks as listings (D29) that no line sums. Every cell is from the data file. Pure.
import { KNOWN_TASKS, MEASURES, ORIGINAL_TASKS, STACK_IDS } from './record-constants.mjs';
import { STACK_LABEL, ratioCell, stackCell, summaryCells, table, undefinedLine } from './render-format.mjs';

const TASKS = Object.freeze([...KNOWN_TASKS, ...ORIGINAL_TASKS].toSorted());
const kindOf = (data, task) => data.sessions.find(s => s.task === task)?.kind ?? '—';
const taskOf = ({ data, reading, task }) => data.figures[reading].all.tasks[task];

/** One measure's table: a row per task, the stacks' cells and the ratio under both readings. */
function measureTable({ data, measure }) {
  const head = ['Task', 'Kind', 'C# (primary)', 'TS (primary)', 'C#/TS (primary)', 'C# (revised)', 'TS (revised)', 'C#/TS (revised)'];
  const rows = TASKS.map(task => {
    const [p, r] = [taskOf({ data, reading: 'primary', task }), taskOf({ data, reading: 'revised', task })];
    const cells = t => [stackCell({ cell: t.cells.csharp, measure }), stackCell({ cell: t.cells.node, measure }), ratioCell(t.outcomes[measure])];
    return [task, kindOf(data, task), ...cells(p), ...cells(r)];
  });
  return table(head, rows);
}

/** The per-task blocks: a heading and a table for each measure. */
export const perTask = data => MEASURES.map(m => `**${m.label}** (${m.means}; the ratio is C# over TS)\n\n${measureTable({ data, measure: m.id })}`).join('\n\n');

/** The counts of the attempts and the verdicts of each stack in each task, and the deviations beside `accepted`. */
export function outcomes(data) {
  const head = ['Task', 'Stack', 'Attempts', 'Data attempts', 'Voids', 'Accepted', 'Rejected', 'Intermittently incorrect', 'Unscored: environment', 'Deviations (all data sessions)'];
  const rows = TASKS.flatMap(task => STACK_IDS.map(stack => {
    const cell = taskOf({ data, reading: 'primary', task }).cells[stack];
    const dev = data.sessions.filter(s => s.task === task && s.stack === stack && s.data).reduce((n, s) => n + (s.deviations?.count ?? 0), 0);
    return [task, STACK_LABEL[stack], cell.attempts, cell.dataAttempts, cell.voids, cell.verdicts.accepted, cell.verdicts.rejected, cell.verdicts['intermittently incorrect'], cell.verdicts['unscored: environment'], dev];
  }));
  return table(head, rows);
}

const SETS = Object.freeze([['all', 'all pairs'], ['withoutFlagged', 'without the flagged pairs']]);
const READINGS = Object.freeze([['primary', 'primary'], ['revised', 'revised']]);

/** The rows of the summaries for one measure: over the six tasks and per kind, under both readings, with and without the flagged pairs. */
function summaryRows({ data, measure }) {
  return READINGS.flatMap(([reading, rname]) => SETS.flatMap(([set, sname]) => {
    const fig = data.figures[reading][set];
    const lines = [['six tasks', fig.overall[measure.id]], ...Object.entries(fig.perKind).map(([kind, m]) => [`${kind} tasks (median over k of ${m[measure.id].n})`, m[measure.id]])];
    return lines.map(([name, s]) => [measure.label, rname, sname, name, ...summaryCells(s), undefinedLine(s)]);
  }));
}

/** The figures over the tasks: the median, the geometric mean and the count, each with its denominator and its line of undefined tasks. */
export function overall(data) {
  const head = ['Measure', 'Reading', 'Pairs', 'Over', 'Defined', 'Median', 'Geometric mean', 'C# higher', 'Undefined'];
  return table(head, MEASURES.flatMap(measure => summaryRows({ data, measure })));
}

/** The known and the original tasks as two listings of the per-task ratio of CPC under both readings; no line sums either group. */
export function knownOriginal(data) {
  const listing = (title, tasks) => `**${title}**\n\n${table(['Task', 'Kind', 'CPC C#/TS (primary)', 'CPC C#/TS (revised)'], tasks.map(task => [task, kindOf(data, task), ratioCell(taskOf({ data, reading: 'primary', task }).outcomes.cpc), ratioCell(taskOf({ data, reading: 'revised', task }).outcomes.cpc)]))}`;
  return [listing('Known tasks (the model may know them)', KNOWN_TASKS), listing('Original tasks', ORIGINAL_TASKS)].join('\n\n');
}
