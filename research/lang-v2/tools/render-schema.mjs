// What the render needs of a data file, checked at its boundary (F3.S3, fix/lang-v2-report-figures-contract, plan finding G1): every key the blocks read, each with the type the blocks use it as, is checked before any block runs, so a data file of an older or damaged shape is a
// refusal that names the key, never a TypeError inside a block and never a fallback text. The checks: the top-level keys, the entries of the lists the blocks walk, the figures of both readings and both sets that the prediction reads, and the nested fields of the twin spread
// (every ratio the reference lines print). A key may hold an empty list or object; it may not be absent, null or of another type. The registered prediction is bound to the rules that judge it (`predictionProblem`). Pure.
import { KINDS, STACK_IDS } from './record-constants.mjs';
import { SETS } from './render-format.mjs';
import { predictionProblem } from './render-prediction.mjs';
import { countsProblem } from './render-schema-counts.mjs';

const READINGS = Object.freeze(['primary', 'revised']);
const TASKS = Object.freeze(Object.values(KINDS).flat().toSorted());
const RATIO_KEYS = Object.freeze(['costRatio', 'wallRatio', 'modelApiRatio', 'activeMinusModelApiRatio', 'heldoutPercentDiff', 'heldoutDefectsDiff']);

const TOP = Object.freeze([
  ['head', 'object'], ['series', 'object'], ['sessions', 'array'], ['pairs', 'array'], ['flaggedSlots', 'array'], ['tokenModels', 'array'], ['culture', 'object'], ['runSh', 'object'], ['memory', 'object'], ['memoryWithoutFlagged', 'object'],
  ['adjudication', 'object'], ['identities', 'object'], ['controls', 'array'], ['quotes', 'object'], ['figures', 'object'], ['prediction', 'object'], ['prediction.lines', 'array'], ['prediction.sha256', 'string'], ['pilot', 'object'], ['pilot.rows', 'array'],
  ['amendments', 'object'], ['amendments.byHand', 'array'], ['amendments.instrument', 'array'], ['amendments.inputs', 'array'], ['memoryEvidence', 'object'], ['memoryEvidence.thresholdPercent', 'number'], ['spend', 'object'],
  ['spend.lines', 'object'], ['spend.sessions', 'object'], ['spend.sessions.other', 'array'], ['spend.chargeByRid', 'object'], ['spend.cpcAllCostByRid', 'object'], ['adjudication.counts', 'object'], ['adjudication.counts.revised', 'object'], ['adjudication.counts.revised.droppedCasesPerTask', 'object'], ['adjudication.counts.summary', 'object'], ['adjudication.counts.summary.rows', 'array'], ['adjudication.counts.harnessByTaskStack', 'array'], ['adjudication.counts.revised.droppedPacketsPerTask', 'object'], ['adjudication.counts.withoutFlagged', 'object'], ['adjudication.counts.withoutFlagged.revised', 'object'], ['adjudication.counts.withoutFlagged.revised.droppedPacketsPerTask', 'object'], ['adjudication.counts.withoutFlagged.summary', 'object'], ['adjudication.counts.withoutFlagged.summary.rows', 'array'], ['adjudication.counts.withoutFlagged.harnessByTaskStack', 'array'], ['spend.otherEntry', 'stringOrNull'], ['spend.recordedTwins', 'array'], ['spend.other', 'number'], ['spend.ledgerTotal', 'number'], ['spend.withoutFlagged', 'object'], ['spend.withoutFlagged.lines', 'object'], ['replay', 'object'], ['replay.voids', 'array'],
  ['replay.foundByTheScan', 'array'], ['replay.scan', 'object'], ['passRuns', 'object'],
]);

/** The paths of the culture and `run.sh` counts over the second set of pairs: per stack the sessions, the sessions that held and the exceptions (the first set's are read where the block always read them). */
const setCountPaths = () => ['culture', 'runSh'].flatMap(block => [[`${block}.withoutFlagged`, 'object'], [`${block}.withoutFlagged.perStack`, 'object'], ...STACK_IDS.flatMap(stack => {
  const at = `${block}.withoutFlagged.perStack.${stack}`;
  return [[at, 'object'], [`${at}.sessions`, 'number'], [`${at}.holding`, 'number'], [`${at}.exceptions`, 'array']];
})]);

/** The paths of the pass-level counts, for each set and stack: five counts, the number of sessions and the sessions that hold an event. */
const PASS_RUN_NUMBERS = Object.freeze(['sessions', 'environmentPasses', 'environmentAttempts', 'rerunPasses', 'rerunAttempts']);
const passRunPaths = () => SETS.flatMap(([set]) => STACK_IDS.flatMap(stack => {
  const at = `passRuns.${set}.${stack}`;
  return [[`passRuns.${set}`, 'object'], [at, 'object'], ...PASS_RUN_NUMBERS.map(k => [`${at}.${k}`, 'number']), [`${at}.environmentRids`, 'array'], [`${at}.rerunRids`, 'array']];
}));

const TWIN = Object.freeze([['pilot.twinSpread', 'object'], ['pilot.twinSpread.g9', 'object'], ['pilot.twinSpread.g9.pair', 'string'], ['pilot.twinSpread.g9.ratios', 'object'], ['pilot.twinSpread.g19', 'objectOrNull'], ['pilot.g18', 'objectOrNull'], ...RATIO_KEYS.map(k => [`pilot.twinSpread.g9.ratios.${k}`, 'number'])]);

/** The figures the prediction reads, for each reading and set: the tasks' cpc and wall outcomes, and the summaries of the lines. */
const figuresPaths = () => READINGS.flatMap(reading => SETS.flatMap(([set]) => {
  const base = `figures.${reading}.${set}`;
  const tasks = TASKS.flatMap(t => [[`${base}.tasks.${t}.outcomes.cpc`, 'object'], [`${base}.tasks.${t}.outcomes.wallMs`, 'object'], ...STACK_IDS.map(stack => [`${base}.tasks.${t}.outcomes.wallMs.${stack}.missing`, 'number'])]);
  return [...tasks, [`${base}.overall.cpc`, 'object'], [`${base}.perKind.daemon.cpc`, 'object'], [`${base}.perKind.web.cpc`, 'object']];
}));

/** Every required path with its type: `[[dotted path, type]]`. */
export const REQUIRED = Object.freeze([...TOP, ...TWIN, ...passRunPaths(), ...setCountPaths(), ...figuresPaths()]);
export const REQUIRED_KEYS = Object.freeze(REQUIRED.map(([key]) => key));

const valueAt = (data, dotted) => dotted.split('.').reduce((x, k) => (x === undefined || x === null ? undefined : x[k]), data);
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const TYPES = Object.freeze({
  array: Array.isArray, object: isObject, objectOrNull: x => x === null || isObject(x), stringOrNull: x => x === null || typeof x === 'string', numberOrNull: x => x === null || (typeof x === 'number' && Number.isFinite(x)), string: x => typeof x === 'string', number: x => typeof x === 'number' && Number.isFinite(x),
});
const absent = (x, type) => x === undefined || (x === null && !type.endsWith('OrNull'));

/** The fields of a row G-19 that was read (it is checked only when the row is there): its text and, for each stack, the wall and cost spread (a number, or null for a twin the row records as missing). */
const G19 = 'pilot.twinSpread.g19';
const G19_PATHS = Object.freeze([[`${G19}.text`, 'string'], [`${G19}.perStack`, 'object'], ...STACK_IDS.flatMap(stack => [[`${G19}.perStack.${stack}`, 'object'], ...['wall', 'cost'].map(word => [`${G19}.perStack.${stack}.${word}`, 'numberOrNull'])])]);

/** The paths of each clause of G-18: an object with a rid, a quiet gap and a note (each text or a number, or null). */
const G18 = 'pilot.g18';
const clausePaths = clauses => (Array.isArray(clauses) ? clauses.flatMap((_, i) => [[`${G18}.clauses.${i}`, 'object'], [`${G18}.clauses.${i}.rid`, 'stringOrNull'], [`${G18}.clauses.${i}.gapMs`, 'numberOrNull'], [`${G18}.clauses.${i}.note`, 'stringOrNull']]) : []);

/** The fields of a row G-18 that was read (they are checked only when the row is there): the clauses of the sessions and the cross-check figures with the cap. */
const g18Paths = data => (isObject(data.pilot?.g18) ? [[`${G18}.clauses`, 'array'], [`${G18}.crossCheck`, 'object'], [`${G18}.crossCheck.daemon`, 'numberOrNull'], [`${G18}.crossCheck.web`, 'numberOrNull'], [`${G18}.crossCheck.capUsd`, 'number'], ...clausePaths(data.pilot.g18.clauses)] : []);

/** The sentence for the first path of the list that is absent or of another type, or null. */
function pathProblem({ data, paths }) {
  const bad = paths.find(([key, type]) => !TYPES[type](valueAt(data, key)));
  if (bad === undefined) return null;
  const [key, type] = bad;
  return absent(valueAt(data, key), type) ? `the data file lacks ${key}: extract it again with this version of the extract tool` : `the data file holds ${key} as the wrong type (expected: ${type}): extract it again with this version of the extract tool`;
}

/** The entries of the lists the blocks walk: each a non-null object, holding the fields the blocks read. */
const ENTRY_RULES = Object.freeze([['pairs', 'task', 'string'], ['pairs', 'flags', 'array'], ['sessions', 'rid', 'string'], ['sessions', 'flags', 'array'], ['sessions', 'runFlags', 'array'], ['pilot.rows', 'readUnder', 'stringOrNull']]);

function entryProblem(data) {
  const bad = ENTRY_RULES.find(([list, field, type]) => valueAt(data, list).some(e => !isObject(e) || !TYPES[type](e[field])));
  return bad === undefined ? null : `the data file lacks ${bad[0]}[].${bad[1]} in an entry (a ${bad[2]} is read), or holds an entry that is not an object: extract it again with this version of the extract tool`;
}

/** The paths of what each session's cost entry holds (the cost `CPC_all` summed, its basis and the headline recompute), for the sessions the data file lists. */
const costPaths = data => data.sessions.flatMap(({ rid }) => {
  const at = `spend.cpcAllCostByRid.${rid}`;
  return [[at, 'object'], [`${at}.usd`, 'numberOrNull'], [`${at}.basis`, 'stringOrNull'], [`${at}.headlineUsd`, 'numberOrNull']];
});

/** The first problem of the checks, run in order, or null: each check takes the data file and gives a sentence or null. */
const firstProblem = ({ checks, data }) => checks.reduce((problem, check) => problem ?? check(data), null);

/** The checks of a data file, in the order they run: the keys, the twin spread's row G-19 when it was read, the entries of the lists, the sessions' costs, the adjudication counts and the registered prediction. */
const CHECKS = Object.freeze([
  data => pathProblem({ data, paths: REQUIRED }),
  data => pathProblem({ data, paths: isObject(data.pilot?.twinSpread?.g19) ? G19_PATHS : [] }),
  data => pathProblem({ data, paths: g18Paths(data) }),
  entryProblem, data => pathProblem({ data, paths: costPaths(data) }), countsProblem, data => predictionProblem(data.prediction),
]);

/** The sentence refusing a data file, or null: the first key the blocks read that is absent or mistyped (a refusal naming it), an entry of a list that lacks a field, a registered prediction the rules do not match. */
export const schemaProblem = data => (isObject(data) ? firstProblem({ checks: CHECKS, data }) : 'the data file is not an object');
