// The GO table's decision, its print and the GO line (F3.S2, PR 7; `pilot-rules.json`, section `go`). Pure over the rows:
//   - a row PASSES when it holds, is explained (G-5, G-6 and G-8 only), is recorded (G-9, and G-19 of entry 12.2, which is not in the rules file and never gates), or is `not exercised` with a rule that allows it and its replacing evidence named;
//   - GO when every row passes; NO GO when one does not; STOP when a row whose rule says `stopsWhenRefuted: true` is refuted, or G-7 is refuted by alias drift (a STOP outranks NO GO);
//   - the GO line is printed ONLY when the verdict is GO and the artefact was written: a NO GO, a STOP and a refusal never print it. The tool writes no line itself.
import { EXIT } from '../../../spikes/minigit-bench/lib/bare-exit.mjs';

/** The rows that may be `explained`, and the rows that are `recorded`: the rules file's words (`pilot.explained`, row G-9) and entry 12.2's G-19. */
const EXPLAINABLE = Object.freeze(['G-5', 'G-6', 'G-8']);
const RECORDED = Object.freeze(['G-9', 'G-19']);

const PASSING = Object.freeze({ holds: () => true, explained: row => EXPLAINABLE.includes(row.id), recorded: row => RECORDED.includes(row.id) });

/** Does the row pass, by the rule of the file? `rule` is the row's entry in `pilot-rules.json`. */
export const rowPasses = ({ row, rule }) => PASSING[row.verdict]?.(row) ?? (row.verdict === 'not exercised' && rule.notExercised !== false && Boolean(row.replacing));

/** Does the row stop the series? Refuted, and the rule says so, or (G-7) the rule says "alias drift only" and the row found drift. */
export function rowStops({ row, rule }) {
  if (row.verdict !== 'refuted') return false;
  return rule.stopsWhenRefuted === true || (typeof rule.stopsWhenRefuted === 'string' && row.stopIfRefuted === true);
}

/** `{ verdict: 'GO' | 'NO GO' | 'STOP', stops: [id], failing: [id] }` of the rows. */
export function decide({ rows, rules }) {
  const ruled = rows.map(row => ({ row, rule: rules.rowOf(row.id) }));
  const stops = ruled.filter(rowStops).map(r => r.row.id);
  const failing = ruled.filter(r => !rowPasses(r)).map(r => r.row.id);
  const verdict = stops.length > 0 ? 'STOP' : failing.length > 0 ? 'NO GO' : 'GO';
  return { verdict, stops, failing };
}

/** The exit code: 0 GO, 2 NO GO or STOP (4, a refusal, is the tool's own). */
export const exitOf = verdict => (verdict === 'GO' ? EXIT.done : EXIT.stop);

const rowLines = r => [`${r.id.padEnd(5)} ${r.verdict.padEnd(13)} ${r.title}`, `        ${r.observed}`, ...(r.replacing ? [`        replacing evidence: ${r.replacing}`] : [])];

const msText = f => (f === null ? 'not known (no session has the stamped stream it needs)' : `${f.ms} ms (${f.rid})`);

/** The wall and the stall, once (item 3 of the brief): the longest quiet gap and the longest wall of the pilot, beside the stall and the wall in force. */
export const wallAndStallLines = ({ figures, wallMs }) => [
  `longest quiet gap of the pilot: ${msText(figures.longestGap)}`,
  `longest wall of the pilot: ${msText(figures.longestWall)}`,
  `the stall in force: ${figures.stallMs} ms; the wall in force: ${wallMs} ms (write one dated caps line with the new wallMs and stallMs for both stacks, or one that keeps these)`,
];

const listed = (label, ids) => (ids.length > 0 ? [`${label}: ${ids.join(', ')}`] : []);

/** What follows the rows: the stops, the rows that do not pass, the lines that were not valid, the verdict. */
const endLines = report => [...listed('STOPS', report.stops), ...listed('rows that do not pass', report.failing), ...report.malformed.map(m => `not counted: ${m.line} (${m.why})`), `VERDICT: ${report.verdict}`];

/** The printed table: a line per row and its observation, the wall and the stall, what failed, the verdict. */
export function renderTable({ report, wallLines }) {
  const sessions = `A/A twins ${report.sessions.twins.join(', ') || 'none'}; pilot sessions ${report.sessions.pilot.join(', ') || 'none'}; recorded A/A twins ${report.sessions.recorded?.join(', ') || 'none'}`;
  return [`pilot-verdicts for ${report.series} (tag ${report.tag.name} ${report.tag.commit.slice(0, 12)}); ${sessions}`, ...report.rows.flatMap(rowLines), `T3 rule: ${report.t3Rule}`, ...wallLines, ...endLines(report)];
}

/** The dated line the team lead writes, with the hash of the immutable copy: `YYYY-MM-DD | pilot | GO | verdicts:<12 hex> | <who>`. */
export const goLine = ({ date, hex12, who }) => `${date} | pilot | GO | verdicts:${hex12} | ${who}`;

/** The lines the tool ends with: the line to write on GO (and only then), preceded by what it means; nothing on any other verdict. `written` is whether the artefact and its immutable copy were written. */
export const endingLines = ({ verdict, written, date, hex12, who }) => (verdict === 'GO' && written ? ['the pilot is GO: the team lead writes this line into the registered amendments (the tool writes no line itself):', goLine({ date, hex12, who })] : []);
