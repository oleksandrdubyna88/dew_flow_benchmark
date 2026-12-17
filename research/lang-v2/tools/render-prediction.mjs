// The prediction beside the observation (F3.S3, fix/lang-v2-report-figures-contract, item 5): each numbered line of the registered `prediction.md` is shown beside what the series observed, and a line the series contradicts is reported as contradicted, as the file's own
// last section says ("The report shows each line beside its observation. A line that the series contradicts is reported as contradicted."). The observation is computed from the data file's figures only. The rules are the registered words of each line:
//   1. every per-task CPC ratio is defined; contradicted when one is not.
//   2. daemon tasks: C# higher in 0 of 3 and the per-kind median below 1; contradicted by one task where C# is higher, or a median that is not below 1.
//   3. web tasks: no stack cheaper on all three; C# higher on 04 and 06, cheaper on 08; contradicted when one stack is cheaper on all three, or a direction differs.
//   4. overall: the median of the six ratios below 1 and C# higher in 2 of 6; judged only when all six ratios are defined (then contradicted by a median that is not below 1 or a count other than 2), else indeterminate.
//   5. time (the per-task median wall of each stack's data attempts): C# shorter on each daemon task, and the web tasks mixed; contradicted when C# fails to be shorter on at least one daemon task, or one stack is shorter on all three web tasks.
// "Higher" is a ratio above 1, "cheaper" or "shorter" one below 1; a ratio of exactly 1 is neither. A ratio that prints as 1.00 and is not exactly 1 is printed with the words of its direction beside it ("C# longer", "C# shorter", "C# higher", "C# cheaper"), from the unrounded value. A ratio that is not defined cannot contradict a direction; the observation says how many were defined. Pure.
import { createHash } from 'node:crypto';
import { KINDS } from './record-constants.mjs';
import { CAN_BE_MISSING, DASH, SETS, directionOf, ratio, setCaption, sideSign, statText, table } from './render-format.mjs';
import { twinReference } from './render-twin.mjs';

const TASKS = Object.freeze([...KINDS.daemon, ...KINDS.web].toSorted());
const WEB_DIRECTION = Object.freeze({ '04': 'higher', '06': 'higher', '08': 'lower' });
const PREDICTED_HIGHER = 2;

const outcomesOf = (fig, tasks, measure) => tasks.map(task => ({ task, measure, ...fig.tasks[task].outcomes[measure] }));
const isDefined = o => o.case === 'defined';
const higher = o => isDefined(o) && o.value > 1;
const lower = o => isDefined(o) && o.value < 1;
/** The words for a ratio that prints as 1.00 and is not exactly one (the printed value would hide the direction a line is judged on): from the unrounded values of the two stacks. */
const directionWords = o => (isDefined(o) ? directionOf({ measure: o.measure, value: o.value, sign: sideSign(o) }) : null);
/** The count of the attempts each stack's median leaves out (C:159-160), beside the ratio of a measure that can leave one out. */
const missingWords = o => (CAN_BE_MISSING(o.measure) ? `missing C# ${o.csharp.missing}, TS ${o.node.missing}` : null);
const notesOf = o => [directionWords(o), missingWords(o)].filter(Boolean);
const noteText = o => (notesOf(o).length === 0 ? '' : ` (${notesOf(o).join('; ')})`);
const shown = o => `${o.task} ${isDefined(o) ? ratio(o.value) : 'undefined'}${noteText(o)}`;
const listOf = outs => outs.map(shown).join(', ');
const definedCount = outs => outs.filter(isDefined).length;
const countOf = (outs, test) => outs.filter(test).length;
/** The median of a summary of CPC ratios, with its direction when it prints as one and is not exactly one. */
const medianText = s => (s.median === null ? DASH : statText({ x: s.median, measure: 'cpc' }));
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
  const seen = `median of the ratios ${medianText(s)} over ${s.k} of ${s.n} tasks; C# higher in ${s.higher} of ${s.k}`;
  if (s.k !== s.n) return { contradicted: false, indeterminate: true, observation: `${seen}; not judged, ${s.n - s.k} of the six ratios are undefined` };
  return { contradicted: notBelowOne(s) || s.higher !== PREDICTED_HIGHER, indeterminate: false, observation: seen };
}

function line5(fig) {
  const [daemon, web] = [outcomesOf(fig, KINDS.daemon, 'wallMs'), outcomesOf(fig, KINDS.web, 'wallMs')];
  return { contradicted: daemon.some(o => isDefined(o) && !lower(o)) || allOnOneSide(web), observation: `median wall ratios C#/TS, daemon ${listOf(daemon)}; web ${listOf(web)}` };
}

const RULES = Object.freeze([line1, line2, line3, line4, line5]);

/** The five lines judged over the figures of one reading and one set (`data.figures.<reading>.<set>`): `[{ contradicted, indeterminate, observation }]` in the order of the registered lines. */
export const judgeLines = fig => RULES.map(rule => ({ indeterminate: false, ...rule(fig) }));

const NUMBERED = /^(\d+)\. /;

const joinText = (previous, text) => (previous === undefined ? text : `${previous} ${text}`);
/** The number of the line a text line belongs to: its own number, the number before it for an indented continuation, else none. */
const keyOf = (line, current) => NUMBERED.exec(line)?.[1] ?? (/^\s+\S/.test(line) ? current : null);

/** The numbered lines of the registered text: `{ <number>: text }`; a line that continues on the next lines (indented) is one text. Built by a fold, nothing is changed in place. */
export function numberedLinesOf(lines) {
  const step = ({ found, current }, line) => {
    const key = keyOf(line, current);
    return { current: key, found: key === null ? found : { ...found, [key]: joinText(found[key], line.replace(NUMBERED, '').trim()) } };
  };
  return lines.reduce(step, { found: {}, current: null }).found;
}

/** The numbers 1 to 5 of the registered lines that the text does not hold (a refusal of the render, naming them). */
export const missingLines = lines => RULES.map((_, i) => String(i + 1)).filter(n => numberedLinesOf(lines)[n] === undefined);

const READINGS = Object.freeze(['primary', 'revised']);
const VERDICT = Object.freeze({ true: 'contradicted', false: 'not contradicted' });
const verdictText = line => (line.indeterminate ? 'indeterminate (not all six ratios are defined)' : VERDICT[line.contradicted]);

/** The sha256 of the registered `prediction.md` that the five rules above implement (read at the pre-registration's tag). The rules are bound to this text: another text is refused, never judged by rules written for the old one. */
export const PREDICTION_SHA256 = '933a33fc793fe8841c01e589659fdb10c5c1070746398e4aeac2feba6477bf49';
const shaOf = lines => createHash('sha256').update(lines.join('\n')).digest('hex');

/** The sentence refusing the registered prediction of a data file, or null: a numbered line 1 to 5 is missing, or the text is not the one the rules implement (compared with its sha256, and with the sha256 the data file itself recorded). */
export function predictionProblem(prediction) {
  const missing = missingLines(prediction.lines);
  if (missing.length > 0) return `the registered prediction in the data file has no line numbered ${missing.join(', ')}`;
  const [seen, recorded] = [shaOf(prediction.lines), prediction.sha256];
  if (seen !== recorded) return `the registered prediction in the data file hashes to ${seen.slice(0, 12)}, not to the ${String(recorded).slice(0, 12)} it records: the text was changed after the extraction`;
  return seen === PREDICTION_SHA256 ? null : `the registered prediction (sha256 ${seen.slice(0, 12)}) is not the text the five prediction rules of render-prediction.mjs implement (sha256 ${PREDICTION_SHA256.slice(0, 12)}): the rules must be reviewed against the new text first`;
}

const HEAD = Object.freeze(['Line', 'Prediction', 'Reading', 'Observation', 'Verdict']);

/** The rows of one set of pairs: each line, under each reading, beside its observation and verdict. */
function setRows({ data, set, texts }) {
  const judged = READINGS.map(reading => [reading, judgeLines(data.figures[reading][set])]);
  return RULES.flatMap((_, i) => judged.map(([reading, lines]) => [i + 1, texts[i + 1], reading, lines[i].observation, verdictText(lines[i])]));
}

/** The prediction block: the registered text, the twin spread of the two measures the lines are judged on (cost, wall), then each line beside its observation and its verdict, for both readings and both sets of pairs. */
export function prediction(data) {
  const quoted = data.prediction.lines.map(l => `> ${l}`.trimEnd()).join('\n');
  const texts = numberedLinesOf(data.prediction.lines);
  const tables = SETS.map(([set]) => `${setCaption({ data, set })}\n\n${table(HEAD, setRows({ data, set, texts }))}`).join('\n\n');
  return `${quoted}\n\n${twinReference(data, 'cpc')}\n\n${twinReference(data, 'wallMs')}\n\nEach line beside its observation, over all pairs and without the flagged pairs:\n\n${tables}`;
}
