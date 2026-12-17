// The prediction beside the observation (F3.S3, fix/lang-v2-report-figures-contract, item 5): each numbered line of the registered `prediction.md` is shown beside what the series observed, and a line the series contradicts is reported as contradicted, as the file's own
// last section says ("The report shows each line beside its observation. A line that the series contradicts is reported as contradicted."). The observation is computed from the data file's figures only. The rules are the registered words of each line:
//   1. every per-task CPC ratio is defined; contradicted when one is not.
//   2. daemon tasks: C# higher in 0 of 3 and the per-kind median below 1; contradicted by one task where C# is higher, or a median that is not below 1.
//   3. web tasks: no stack cheaper on all three; C# higher on 04 and 06, cheaper on 08; contradicted when one stack is cheaper on all three, or a direction differs.
//   4. overall: the median of the six ratios below 1 and C# higher in 2 of 6; contradicted by a median that is not below 1, or (all six defined) a count other than 2.
//   5. time (the per-task median wall of each stack's data attempts): C# shorter on each daemon task, and the web tasks mixed; contradicted when C# fails to be shorter on at least one daemon task, or one stack is shorter on all three web tasks.
// "Higher" is a ratio above 1, "cheaper" or "shorter" one below 1; a ratio of exactly 1 is neither. A ratio that is not defined cannot contradict a direction; the observation says how many were defined. Pure.
import { KINDS } from './record-constants.mjs';
import { DASH, ratio, table } from './render-format.mjs';

const TASKS = Object.freeze([...KINDS.daemon, ...KINDS.web].toSorted());
const WEB_DIRECTION = Object.freeze({ '04': 'higher', '06': 'higher', '08': 'lower' });
const PREDICTED_HIGHER = 2;

const outcomesOf = (fig, tasks, measure) => tasks.map(task => ({ task, ...fig.tasks[task].outcomes[measure] }));
const isDefined = o => o.case === 'defined';
const higher = o => isDefined(o) && o.value > 1;
const lower = o => isDefined(o) && o.value < 1;
const shown = o => `${o.task} ${isDefined(o) ? ratio(o.value) : 'undefined'}`;
const listOf = outs => outs.map(shown).join(', ');
const definedCount = outs => outs.filter(isDefined).length;
const countOf = (outs, test) => outs.filter(test).length;
const medianText = s => (s.median === null ? DASH : ratio(s.median));
const notBelowOne = s => s.median !== null && s.median >= 1;
/** All the ratios of a list are defined and all on one side of 1. */
const allOnOneSide = outs => definedCount(outs) === outs.length && (outs.every(lower) || outs.every(higher));

function line1(fig) {
  const outs = outcomesOf(fig, TASKS, 'cpc');
  return { contradicted: definedCount(outs) < outs.length, observation: `${definedCount(outs)} of ${outs.length} per-task CPC ratios are defined` };
}

function line2(fig) {
  const outs = outcomesOf(fig, KINDS.daemon, 'cpc');
  const s = fig.perKind.daemon.cpc;
  return { contradicted: countOf(outs, higher) > 0 || notBelowOne(s), observation: `CPC ratios C#/TS ${listOf(outs)}; C# higher in ${countOf(outs, higher)} of ${definedCount(outs)} defined; median ${medianText(s)}` };
}

/** A web task whose ratio is defined and is not on the side the line gives. */
const directionFails = o => isDefined(o) && (WEB_DIRECTION[o.task] === 'higher' ? !higher(o) : !lower(o));

function line3(fig) {
  const outs = outcomesOf(fig, KINDS.web, 'cpc');
  return { contradicted: allOnOneSide(outs) || outs.some(directionFails), observation: `CPC ratios C#/TS ${listOf(outs)}; C# cheaper in ${countOf(outs, lower)} of ${definedCount(outs)} defined` };
}

function line4(fig) {
  const s = fig.overall.cpc;
  const countWrong = s.k === s.n && s.higher !== PREDICTED_HIGHER;
  return { contradicted: notBelowOne(s) || countWrong, observation: `median of the ratios ${medianText(s)} over ${s.k} of ${s.n} tasks; C# higher in ${s.higher} of ${s.k}` };
}

function line5(fig) {
  const [daemon, web] = [outcomesOf(fig, KINDS.daemon, 'wallMs'), outcomesOf(fig, KINDS.web, 'wallMs')];
  return { contradicted: daemon.some(o => isDefined(o) && !lower(o)) || allOnOneSide(web), observation: `median wall ratios C#/TS, daemon ${listOf(daemon)}; web ${listOf(web)}` };
}

const RULES = Object.freeze([line1, line2, line3, line4, line5]);

/** The five lines judged over the figures of one reading and one set (`data.figures.<reading>.all`): `[{ contradicted, observation }]` in the order of the registered lines. */
export const judgeLines = fig => RULES.map(rule => rule(fig));

const NUMBERED = /^(\d+)\. /;

const joinText = (previous, text) => (previous === undefined ? text : `${previous} ${text}`);
/** The number of the line a text line belongs to: its own number, the number before it for an indented continuation, else none. */
const keyOf = (line, current) => NUMBERED.exec(line)?.[1] ?? (/^\s+\S/.test(line) ? current : null);

/** The numbered lines of the registered text: `{ <number>: text }`; a line that continues on the next lines (indented) is one text. */
export function numberedLinesOf(lines) {
  const found = {};
  let current = null;
  for (const line of lines) {
    current = keyOf(line, current);
    if (current !== null) found[current] = joinText(found[current], line.replace(NUMBERED, '').trim());
  }
  return found;
}

/** The numbers 1 to 5 of the registered lines that the text does not hold (a refusal of the render, naming them). */
export const missingLines = lines => RULES.map((_, i) => String(i + 1)).filter(n => numberedLinesOf(lines)[n] === undefined);

const READINGS = Object.freeze(['primary', 'revised']);
const VERDICT = Object.freeze({ true: 'contradicted', false: 'not contradicted' });

/** The prediction block: the registered text, then each line beside its observation and its verdict, for both readings. */
export function prediction(data) {
  const quoted = data.prediction.lines.map(l => `> ${l}`.trimEnd()).join('\n');
  const texts = numberedLinesOf(data.prediction.lines);
  const judged = READINGS.map(reading => [reading, judgeLines(data.figures[reading].all)]);
  const rows = RULES.flatMap((_, i) => judged.map(([reading, lines]) => [i + 1, texts[i + 1], reading, lines[i].observation, VERDICT[lines[i].contradicted]]));
  return `${quoted}\n\nEach line beside its observation, over all pairs:\n\n${table(['Line', 'Prediction', 'Reading', 'Observation', 'Verdict'], rows)}`;
}
