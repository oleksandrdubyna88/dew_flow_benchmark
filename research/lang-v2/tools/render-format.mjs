// The words and numbers of the report (F3.S3, PR 13): v1's `format.mjs` (imported; a value that was not captured is `—`, never a zero) and the cells of the figures of this record. Pure; every function takes the data and gives a string.
import { DASH, ratio, sec, table, usd } from '../../minigit/tools/format.mjs';
import { CASES, COST_MEASURES, isTokenMeasure } from './record-constants.mjs';

export { DASH, ratio, sec, table, usd };

export const STACK_LABEL = Object.freeze({ csharp: 'C#', node: 'TS' });

/** The two sets every figure is shown over (the pre-registration's section 10: "Every line is shown twice"): all the pairs, and the pairs without those that hold an unpaired session or a session that ran under foreign load. */
export const SETS = Object.freeze([['all', 'all pairs'], ['withoutFlagged', 'without the flagged pairs']]);

/** The caption of a table of one set: the pairs left out are named by their slots. */
export function setCaption({ data, set }) {
  if (set === 'all') return '*All pairs*';
  return `*Without the flagged pairs (${data.flaggedSlots.length === 0 ? 'no pair is flagged' : `slots ${data.flaggedSlots.join(', ')}`})*`;
}
const has = x => x !== null && x !== undefined;
const whole = x => (has(x) ? String(Math.round(x)) : DASH);
const NOT_RUN = 'not run';
export const noun = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The text of a value of one measure: money to the cent, times in seconds, tokens whole. */
const FORMATS = Object.freeze({ cpc: x => usd(x, 2), cpcAll: x => usd(x, 2), wallMs: sec, modelApiMs: sec, activeMinusModelApiMs: sec });
const formatOf = measure => (isTokenMeasure(measure) ? whole : FORMATS[measure]);

const censoredNote = figure => (figure.censored ? ' (counts a session cut at the cap)' : '');

/** The text of a stack that has no correct solution: its attempts and its spend (never a bound). */
const noSolutionText = cell => `no correct solution (${noun(cell.dataAttempts, 'attempt')}, spend ${usd(cell.spendUsd, 2)})`;

/** The "missing" count beside a value: how many data attempts were left out because the measure was not known for them. */
const missingNote = figure => (figure.missing > 0 ? `missing ${figure.missing}` : null);

/** The text of a figure that has no value: a dash with its reason and the attempts left out. */
const dashText = figure => `${DASH} (${[figure.unknownWhy ?? 'not known', missingNote(figure)].filter(Boolean).join('; ')})`;

/** The text of a figure with a value: the value, a note for a session cut at the cap, and the attempts left out of it. */
const valueText = ({ figure, measure }) => `${formatOf(measure)(figure.value)}${censoredNote(figure)}${figure.missing > 0 ? ` (${missingNote(figure)})` : ''}`;

const hasValue = figure => figure.value !== null && figure.value !== undefined;

/** The text of a stack's figure for a measure: only a cost measure of a stack with no correct solution says so (the other measures are medians over the data attempts, which exist without one). */
function figureText({ cell, measure }) {
  const figure = cell.figures[measure];
  if (COST_MEASURES.includes(measure) && cell.accepted === 0) return noSolutionText(cell);
  return hasValue(figure) ? valueText({ figure, measure }) : dashText(figure);
}

/** The cell of a stack for a measure: the figure, with what stands beside an absent one (the stack's attempts and spend when it has no correct solution); a stack that did not run says `not run` for every measure, the success rate included (never `0 of 0`). */
export function stackCell({ cell, measure }) {
  if (!cell.ran) return NOT_RUN;
  return measure === 'successRate' ? `${cell.accepted} of ${cell.dataAttempts}` : figureText({ cell, measure });
}

/** The sentence of an undefined ratio: which stack had no correct solution, in how many attempts. */
const UNDEFINED = Object.freeze({
  [CASES.tsNone]: o => `undefined: TS had no correct solution in ${noun(o.node.attempts, 'attempt')}`,
  [CASES.csNone]: o => `undefined: C# had no correct solution in ${noun(o.csharp.attempts, 'attempt')}`,
  [CASES.neither]: () => 'undefined: neither stack had a correct solution',
  [CASES.notRun]: () => 'not run',
  [CASES.unknown]: () => 'undefined: a stack has no known value of the measure',
  [CASES.tsZero]: () => 'undefined: the TS value is 0',
});

/** The cell of a task's ratio: the ratio C# over TS, or the outcome itself. */
export const ratioCell = outcome => (outcome.case === CASES.defined ? ratio(outcome.value) : UNDEFINED[outcome.case](outcome));

const MEDIAN_OF = Object.freeze({ true: s => ratio(s.median), false: () => DASH });

/** The denominator of a summary, as the pre-registration states it: "median over k of n tasks; m undefined". */
export const summaryOver = s => `median over ${s.k} of ${s.n} tasks; ${s.n - s.k} undefined`;

/** The cells of a summary: "k of n", the median, the geometric mean, "C# higher in j of k". */
export const summaryCells = s => [`${s.k} of ${s.n}`, MEDIAN_OF[s.k > 0](s), s.k > 0 ? ratio(s.geomean) : DASH, `${s.higher} of ${s.k}`];

/** The undefined line of a summary: how many tasks each undefined case holds. */
export const undefinedLine = s => {
  const c = s.undefinedCases;
  const parts = [[c.csNone, 'C# alone had no correct solution'], [c.tsNone, 'TS alone had none'], [c.neither, 'neither stack had one'], [c.notRun, 'not run'], [c.unknown, 'no known value'], [c.tsZero, 'a TS value of 0']];
  const named = parts.filter(([n]) => n > 0).map(([n, text]) => `${text} in ${noun(n, 'task')}`);
  return named.length === 0 ? 'none undefined' : named.join('; ');
};
