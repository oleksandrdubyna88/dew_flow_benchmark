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

/** The measures that can leave an unknown out (C:153-160): the three times and each token measure. A cost is known for every scored attempt and a verdict is always known, so CPC, CPC_all and the success rate carry a count only when an attempt's cost is not known. */
export const CAN_BE_MISSING = measure => !COST_MEASURES.includes(measure) && measure !== 'successRate';

/** The "missing" count beside a value: how many data attempts were left out because the measure was not known for them, printed for a measure that can leave one out even when it is none (`missing 0`). */
export const missingNote = ({ figure, measure }) => (CAN_BE_MISSING(measure) || figure.missing > 0 ? `missing ${figure.missing}` : null);

/** The text of a figure that has no value: a dash with its reason and the attempts left out. */
const dashText = ({ figure, measure }) => `${DASH} (${[figure.unknownWhy ?? 'not known', missingNote({ figure, measure })].filter(Boolean).join('; ')})`;

/** The text of a figure with a value: the value, a note for a session cut at the cap, and the attempts left out of it. */
const valueText = ({ figure, measure }) => {
  const note = missingNote({ figure, measure });
  return `${formatOf(measure)(figure.value)}${censoredNote(figure)}${note === null ? '' : ` (${note})`}`;
};

const hasValue = figure => figure.value !== null && figure.value !== undefined;

/** The text of a stack's figure for a measure: only a cost measure of a stack with no correct solution says so (the other measures are medians over the data attempts, which exist without one). */
function figureText({ cell, measure }) {
  const figure = cell.figures[measure];
  if (COST_MEASURES.includes(measure) && cell.accepted === 0) return noSolutionText(cell);
  return hasValue(figure) ? valueText({ figure, measure }) : dashText({ figure, measure });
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

/** The words of the direction of a ratio, for each kind of measure: C# above the TS value, or below it. */
const DIRECTION_WORDS = Object.freeze({ cost: ['C# higher', 'C# cheaper'], rate: ['C# higher', 'C# lower'], time: ['C# longer', 'C# shorter'], tokens: ['C# more', 'C# fewer'] });

/** The kind of a measure, as the words of its direction are chosen. */
function kindOfMeasure(measure) {
  if (isTokenMeasure(measure)) return 'tokens';
  if (COST_MEASURES.includes(measure)) return 'cost';
  return measure === 'successRate' ? 'rate' : 'time';
}

/** A ratio that prints as 1.00 (a value that is not a number never does). */
const printsAsOne = value => has(value) && ratio(value) === ratio(1);

/**
 * The words of the direction beside a ratio that prints as one and is not exactly one (the printed value hides what the line is judged on), or null. `sign` is the order of the UNROUNDED values: 1 when C# is above TS, -1 when below, 0 when equal (nothing to say). A ratio that prints as another
 * value needs no word.
 */
export function directionOf({ measure, value, sign }) {
  if (!printsAsOne(value) || sign === 0) return null;
  return DIRECTION_WORDS[kindOfMeasure(measure)][sign > 0 ? 0 : 1];
}

/** The order of the two unrounded values a defined outcome divides (the numerator and denominator medians, or the two costs): 1, -1 or 0. */
export const sideSign = outcome => Math.sign(outcome.csharp.value - outcome.node.value);

/** A ratio with its direction in brackets when it prints as one and is not exactly one. */
const withDirection = ({ value, note }) => (note === null ? ratio(value) : `${ratio(value)} (${note})`);

/** The cell of a task's ratio: the ratio C# over TS with its direction word when it prints as one and is not one (from the unrounded values of the two stacks), or the outcome itself. */
export const ratioCell = ({ outcome, measure }) => (outcome.case === CASES.defined ? withDirection({ value: outcome.value, note: directionOf({ measure, value: outcome.value, sign: sideSign(outcome) }) }) : UNDEFINED[outcome.case](outcome));

/** A statistic of the ratios of a summary (the median, the geometric mean), with its direction when it prints as one and is not exactly one; the order is that of the unrounded statistic against one. */
export const statText = ({ x, measure }) => withDirection({ value: x, note: directionOf({ measure, value: x, sign: Math.sign(x - 1) }) });

/** The denominator of a summary, as the pre-registration states it: "median over k of n tasks; m undefined". */
export const summaryOver = s => `median over ${s.k} of ${s.n} tasks; ${s.n - s.k} undefined`;

/** The cells of a summary: "k of n", the median, the geometric mean, "C# higher in j of k". */
export const summaryCells = ({ s, measure }) => [`${s.k} of ${s.n}`, s.k > 0 ? statText({ x: s.median, measure }) : DASH, s.k > 0 ? statText({ x: s.geomean, measure }) : DASH, `${s.higher} of ${s.k}`];

/** The undefined line of a summary: how many tasks each undefined case holds. */
export const undefinedLine = s => {
  const c = s.undefinedCases;
  const parts = [[c.csNone, 'C# alone had no correct solution'], [c.tsNone, 'TS alone had none'], [c.neither, 'neither stack had one'], [c.notRun, 'not run'], [c.unknown, 'no known value'], [c.tsZero, 'a TS value of 0']];
  const named = parts.filter(([n]) => n > 0).map(([n, text]) => `${text} in ${noun(n, 'task')}`);
  return named.length === 0 ? 'none undefined' : named.join('; ');
};
