// What the render needs of the adjudication's counts (F3.S3, fix/lang-v2-report-third-reading, item 7, and fix/lang-v2-report-fourth-reading, item 2), checked at the boundary like the rest of `render-schema.mjs`: every count the tables print must be there as a number, for the counts of
// all the pairs and for those without the flagged pairs, so a data file that lacks one is a refusal naming the key, never a zero and never a TypeError inside a block. A count of zero is a count. Over the second set a step-1 count and the step-2 product count may be `null` (the files do not
// determine it, and the table prints a dash), and the distinct cases excluded at step 1 exist over all the pairs only. Pure.
const COUNTS = 'adjudication.counts';
const isCount = x => typeof x === 'number' && Number.isFinite(x);
const isCountOrNull = x => x === null || isCount(x);
const lacks = key => `the data file lacks ${key}: extract it again with this version of the extract tool`;

/** A set of the counts: the path of its counts in the data file, the counts and whether a step-1 or step-2 product count may be `null` (the second set's). */
const SETS_OF_COUNTS = Object.freeze([{ at: COUNTS, pick: c => c, nullable: false, distinct: true }, { at: `${COUNTS}.withoutFlagged`, pick: c => c.withoutFlagged, nullable: true, distinct: false }]);

/** The keys of a summary row that the tables print, each with its value and whether it may be `null`. */
const summaryKeys = ({ row, at, nullable }) => [[`${at}.packets`, row.packets, false], [`${at}.step1.spec-ambiguity`, row.step1?.['spec-ambiguity'], nullable], [`${at}.step1.not-ambiguous`, row.step1?.['not-ambiguous'], nullable], [`${at}.step2.product`, row.step2?.product, nullable], [`${at}.step2.harness`, row.step2?.harness, false]];

/** The first summary count that is not a number (or `null` where that is allowed), as a sentence naming its key, or null. */
function summaryProblem({ rows, at, nullable }) {
  const keys = rows.flatMap((row, i) => summaryKeys({ row, at: `${at}.summary.rows[${i}]`, nullable }));
  const bad = keys.find(([, value, may]) => !(may ? isCountOrNull : isCount)(value));
  return bad === undefined ? null : lacks(bad[0]);
}

const hasCounts = h => isCount(h.harness) && isCount(h.pivotal);

/** The sentence for a summary row that has no (numeric) entry in `harnessByTaskStack`, naming the key, or null. */
function harnessProblem({ rows, harness, at }) {
  const missing = rows.find(row => !harness.some(h => h.task === row.task && h.stack === row.stack && hasCounts(h)));
  return missing === undefined ? null : lacks(`${at}.harnessByTaskStack for task ${missing.task}, stack ${missing.stack}`);
}

/** The sentence for the first task of the summary whose count in `perTask` (a map of task to count) is not a number, naming `key.<task>`, or null. */
function perTaskProblem({ rows, perTask, key }) {
  const task = [...new Set(rows.map(r => r.task))].sort().find(t => !isCount(perTask?.[t]));
  return task === undefined ? null : lacks(`${key}.${task}`);
}

const REVISED_COUNTS = Object.freeze(['rows', 'rejectedToAccepted', 'acceptedToRejected', 'packets', 'buildFailed']);

/** The sentence for the first count of the revised reading that is not a number, or a list of the harness sessions that is not a list, naming its key, or null. */
function revisedProblem({ revised, at }) {
  const bad = REVISED_COUNTS.find(k => !isCount(revised[k])) ?? ['harnessSessions', 'harnessPivotalSessions'].find(k => !Array.isArray(revised[k]));
  return bad === undefined ? null : lacks(`${at}.revised.${bad}`);
}

const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);

/** The sentence for the first entry of a list that is not an object (a null, a number, a list), naming its index, or null: the tables read the fields of every entry. */
function entriesProblem({ list, key }) {
  const at = list.findIndex(entry => !isObject(entry));
  return at < 0 ? null : `the data file holds ${key}[${at}] as the wrong type (expected: object): extract it again with this version of the extract tool`;
}

/** The checks of one set of counts, in the order they run; each takes `{ c, at, nullable, distinct }` and gives a sentence or null. The lists' entries are checked before their fields are read. */
const CHECKS = Object.freeze([
  ({ c, at }) => entriesProblem({ list: c.summary.rows, key: `${at}.summary.rows` }),
  ({ c, at }) => entriesProblem({ list: c.harnessByTaskStack, key: `${at}.harnessByTaskStack` }),
  ({ c, at, nullable }) => summaryProblem({ rows: c.summary.rows, at, nullable }),
  ({ c, at }) => harnessProblem({ rows: c.summary.rows, harness: c.harnessByTaskStack, at }),
  ({ c, at, distinct }) => (distinct ? perTaskProblem({ rows: c.summary.rows, perTask: c.revised.droppedCasesPerTask, key: `${at}.revised.droppedCasesPerTask` }) : null),
  ({ c, at }) => perTaskProblem({ rows: c.summary.rows, perTask: c.revised.droppedPacketsPerTask, key: `${at}.revised.droppedPacketsPerTask` }),
  ({ c, at }) => revisedProblem({ revised: c.revised, at }),
]);

const firstOf = ({ checks, set, counts }) => checks.reduce((problem, check) => problem ?? check({ ...set, c: set.pick(counts) }), null);

/** The sentence refusing a data file whose adjudication counts lack what the tables print (the arrays and objects themselves are checked by `render-schema.mjs` first), or null. */
export const countsProblem = data => SETS_OF_COUNTS.reduce((problem, set) => problem ?? firstOf({ checks: CHECKS, set, counts: data.adjudication.counts }), null);
