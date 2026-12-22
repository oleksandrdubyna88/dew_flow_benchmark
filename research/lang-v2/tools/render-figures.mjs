// The blocks of the figures (F3.S3, PR 13, item 6; the parent's section 9; fix/lang-v2-report-figures-contract): the per-task table of every measure with the primary and the revised reading side by side, the counts of verdicts per stack with the deviations beside
// `accepted`, the figures over the tasks and per kind, and the known and original tasks as listings (D29) that no line sums. Every table is shown twice, over all the pairs and without the flagged pairs (the pre-registration's section 10), and the twin spread stands
// beside the ratios as a reference. Every cell is from the data file. Pure.
import { KNOWN_TASKS, ORIGINAL_TASKS, STACK_IDS, measuresOf } from './record-constants.mjs';
import { STACK_LABEL, SETS, ratioCell, setCaption, stackCell, summaryCells, summaryOver, table, undefinedLine } from './render-format.mjs';
import { costBasis } from './render-cost-basis.mjs';
import { twinReference, twinSummary } from './render-twin.mjs';

const TASKS = Object.freeze([...KNOWN_TASKS, ...ORIGINAL_TASKS].toSorted());
const kindOf = (data, task) => data.sessions.find(s => s.task === task)?.kind ?? '—';
const taskOf = ({ data, reading, set, task }) => data.figures[reading][set].tasks[task];

/** The tables of a block for each set, each under its caption. */
const perSet = ({ data, make }) => SETS.map(([set]) => `${setCaption({ data, set })}\n\n${make(set)}`).join('\n\n');

const MEASURE_HEAD = Object.freeze(['Task', 'Kind', 'C# (primary)', 'TS (primary)', 'C#/TS (primary)', 'C# (revised)', 'TS (revised)', 'C#/TS (revised)']);

/** The cells of one task of one measure over one set: the kind, and for each reading the two stacks' values and the ratio. */
function measureRow({ data, measure, set, task }) {
  const [p, r] = [taskOf({ data, reading: 'primary', set, task }), taskOf({ data, reading: 'revised', set, task })];
  const cells = t => [stackCell({ cell: t.cells.csharp, measure }), stackCell({ cell: t.cells.node, measure }), ratioCell({ outcome: t.outcomes[measure], measure })];
  return [task, kindOf(data, task), ...cells(p), ...cells(r)];
}

/** One measure's table over one set: a row per task, the stacks' cells and the ratio under both readings. */
const measureTable = ({ data, measure, set }) => table(MEASURE_HEAD, TASKS.map(task => measureRow({ data, measure, set, task })));

/** The sentence of the cost basis, in its own paragraph, under `CPC_all` alone (the measure that adds the voids' cost). */
const costBasisOf = ({ data, measure }) => (measure === 'cpcAll' ? `\n\n${costBasis(data)}` : '');

/** The limit of the claim, the sentence of threat T3, as a quotation: it stands beside the ratios of every measure, as the twin spread does. */
const limitOf = data => `> ${data.quotes.threats.T3.sentence}`;

/** The per-task blocks: a heading, the twin spread as a reference and a table for each set, for each measure. */
export const perTask = data => measuresOf(data.tokenModels).map(m => `**${m.label}** (${m.means}; the ratio is C# over TS)\n\n${twinReference(data, m.id)}\n\n${limitOf(data)}${costBasisOf({ data, measure: m.id })}\n\n${perSet({ data, make: set => measureTable({ data, measure: m.id, set }) })}`).join('\n\n');

/** The deviations of the data sessions of a stack in a task, over the pairs of a set. */
const ownData = ({ s, task, stack }) => s.task === task && s.stack === stack && s.data;
const inSet = ({ data, set, s }) => set === 'all' || !data.flaggedSlots.includes(s.slot);
const deviationsOf = ({ data, task, stack, set }) => data.sessions.filter(s => ownData({ s, task, stack }) && inSet({ data, set, s })).reduce((n, s) => n + (s.deviations?.count ?? 0), 0);

/** The counts of the attempts and the verdicts of each stack in each task over one set, and the deviations beside `accepted`. */
function outcomesTable({ data, set }) {
  const head = ['Task', 'Stack', 'Attempts', 'Data attempts', 'Voids', 'Accepted', 'Rejected', 'Intermittently incorrect', 'Unscored: environment', 'Deviations (all data sessions)'];
  const rows = TASKS.flatMap(task => STACK_IDS.map(stack => {
    const cell = taskOf({ data, reading: 'primary', set, task }).cells[stack];
    return [task, STACK_LABEL[stack], cell.attempts, cell.dataAttempts, cell.voids, cell.verdicts.accepted, cell.verdicts.rejected, cell.verdicts['intermittently incorrect'], cell.verdicts['unscored: environment'], deviationsOf({ data, task, stack, set })];
  }));
  return table(head, rows);
}

export const outcomes = data => perSet({ data, make: set => outcomesTable({ data, set }) });

const READINGS = Object.freeze([['primary', 'primary'], ['revised', 'revised']]);

/** The rows of the summaries for one measure: over the six tasks and per kind, under both readings, with and without the flagged pairs; each line states its denominator. */
function summaryRows({ data, measure }) {
  return READINGS.flatMap(([reading, rname]) => SETS.flatMap(([set, sname]) => {
    const fig = data.figures[reading][set];
    const lines = [['six tasks', fig.overall[measure.id]], ...Object.entries(fig.perKind).map(([kind, m]) => [`${kind} tasks`, m[measure.id]])];
    return lines.map(([name, s]) => [measure.label, rname, sname, `${name}: ${summaryOver(s)}`, ...summaryCells({ s, measure: measure.id }), undefinedLine(s)]);
  }));
}

/** The figures over the tasks: the median, the geometric mean and the count, each with its denominator and its line of undefined tasks, and the twin spread as a reference. */
export function overall(data) {
  const head = ['Measure', 'Reading', 'Pairs', 'Over', 'Defined', 'Median', 'Geometric mean', 'C# higher', 'Undefined'];
  return `${twinSummary(data)}\n\n${table(head, measuresOf(data.tokenModels).flatMap(measure => summaryRows({ data, measure })))}`;
}

/** The rows of a listing over one set: every measure of the report for each task of the group, the measure named first (a listing, never a summary line). */
const listingRows = ({ data, set, tasks }) => measuresOf(data.tokenModels).flatMap(m => tasks.map(task => [m.label, ...measureRow({ data, measure: m.id, set, task })]));

/** The known and the original tasks as two listings of every measure's per-task values and ratio under both readings, over one set; no line sums either group. */
function listingsOf({ data, set }) {
  const listing = (title, tasks) => `**${title}**\n\n${table(['Measure', ...MEASURE_HEAD], listingRows({ data, set, tasks }))}`;
  return [listing('Known tasks (the model may know them)', KNOWN_TASKS), listing('Original tasks', ORIGINAL_TASKS)].join('\n\n');
}

export const knownOriginal = data => `${twinSummary(data)}\n\n${perSet({ data, make: set => listingsOf({ data, set }) })}`;
