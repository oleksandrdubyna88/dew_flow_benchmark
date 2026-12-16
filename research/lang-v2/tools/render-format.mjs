// The words and numbers of the report (F3.S3, PR 13): v1's `format.mjs` (imported; a value that was not captured is `—`, never a zero) and the cells of the figures of this record. Pure; every function takes the data and gives a string.
import { DASH, ratio, sec, table, usd } from '../../minigit/tools/format.mjs';
import { CASES } from './record-constants.mjs';

export { DASH, ratio, sec, table, usd };

export const STACK_LABEL = Object.freeze({ csharp: 'C#', node: 'TS' });
const has = x => x !== null && x !== undefined;
const whole = x => (has(x) ? String(Math.round(x)) : DASH);
const NOT_RUN = 'not run';
const noun = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The text of a value of one measure: money to the cent, times in seconds, tokens whole. */
const FORMATS = Object.freeze({ cpc: x => usd(x, 2), cpcAll: x => usd(x, 2), tokens: whole, wallMs: sec, modelApiMs: sec, activeMinusModelApiMs: sec });

const censoredNote = figure => (figure.censored ? ' (counts a session cut at the cap)' : '');

/** The text of a stack that has no correct solution: its attempts and its spend (never a bound). */
const noSolutionText = cell => `no correct solution (${noun(cell.dataAttempts, 'attempt')}, spend ${usd(cell.spendUsd, 2)})`;

/** The text of a stack's figure for a measure. */
const figureText = ({ cell, measure }) => (cell.accepted === 0 ? noSolutionText(cell) : `${FORMATS[measure](cell.figures[measure].value)}${censoredNote(cell.figures[measure])}`);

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
  [CASES.unknown]: () => 'undefined: a figure is not known',
});

/** The cell of a task's ratio: the ratio C# over TS, or the outcome itself. */
export const ratioCell = outcome => (outcome.case === CASES.defined ? ratio(outcome.value) : UNDEFINED[outcome.case](outcome));

const MEDIAN_OF = Object.freeze({ true: s => ratio(s.median), false: () => DASH });

/** The cells of a summary: "k of n", the median, the geometric mean, "C# higher in j of k". */
export const summaryCells = s => [`${s.k} of ${s.n}`, MEDIAN_OF[s.k > 0](s), s.k > 0 ? ratio(s.geomean) : DASH, `${s.higher} of ${s.k}`];

/** The undefined line of a summary: how many tasks each undefined case holds. */
export const undefinedLine = s => {
  const c = s.undefinedCases;
  const parts = [[c.csNone, 'C# alone had no correct solution'], [c.tsNone, 'TS alone had none'], [c.neither, 'neither stack had one'], [c.notRun, 'not run'], [c.unknown, 'a figure not known']];
  const named = parts.filter(([n]) => n > 0).map(([n, text]) => `${text} in ${noun(n, 'task')}`);
  return named.length === 0 ? 'none undefined' : named.join('; ');
};
