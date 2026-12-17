// What the render needs of the adjudication's counts (F3.S3, fix/lang-v2-report-third-reading, item 7), checked at the boundary like the rest of `render-schema.mjs`: every count the harness-count tables print must be there as a number, so a data file that lacks one is a refusal naming the key, never a zero
// and never a TypeError inside a block. A count of zero is a count. Pure.
const COUNTS = 'adjudication.counts';
const isCount = x => typeof x === 'number' && Number.isFinite(x);
const lacks = key => `the data file lacks ${key}: extract it again with this version of the extract tool`;

/** The keys of a summary row that the tables print, each with its value. */
const summaryKeys = (row, at) => [[`${at}.packets`, row.packets], [`${at}.step1.spec-ambiguity`, row.step1?.['spec-ambiguity']], [`${at}.step1.not-ambiguous`, row.step1?.['not-ambiguous']], [`${at}.step2.product`, row.step2?.product], [`${at}.step2.harness`, row.step2?.harness]];

/** The first summary count that is not a number, as a sentence naming its key, or null. */
function summaryProblem(rows) {
  const keys = rows.flatMap((row, i) => summaryKeys(row, `${COUNTS}.summary.rows[${i}]`));
  const bad = keys.find(([, value]) => !isCount(value));
  return bad === undefined ? null : lacks(bad[0]);
}

const hasCounts = h => isCount(h.harness) && isCount(h.pivotal);

/** The sentence for a summary row that has no (numeric) entry in `harnessByTaskStack`, naming the key, or null. */
function harnessProblem({ rows, harness }) {
  const missing = rows.find(row => !harness.some(h => h.task === row.task && h.stack === row.stack && hasCounts(h)));
  return missing === undefined ? null : lacks(`${COUNTS}.harnessByTaskStack for task ${missing.task}, stack ${missing.stack}`);
}

/** The sentence for the first task of the summary whose cases excluded at step 1 are not a number, or null. */
function droppedProblem({ rows, dropped }) {
  const task = [...new Set(rows.map(r => r.task))].sort().find(t => !isCount(dropped[t]));
  return task === undefined ? null : lacks(`${COUNTS}.revised.droppedCasesPerTask.${task}`);
}

const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);

/** The sentence for the first entry of a list that is not an object (a null, a number, a list), naming its index, or null: the tables read the fields of every entry. */
function entriesProblem({ list, key }) {
  const at = list.findIndex(entry => !isObject(entry));
  return at < 0 ? null : `the data file holds ${key}[${at}] as the wrong type (expected: object): extract it again with this version of the extract tool`;
}

/** The checks of the counts, in the order they run; each takes the counts and gives a sentence or null. The lists' entries are checked before their fields are read. */
const CHECKS = Object.freeze([
  c => entriesProblem({ list: c.summary.rows, key: `${COUNTS}.summary.rows` }),
  c => entriesProblem({ list: c.harnessByTaskStack, key: `${COUNTS}.harnessByTaskStack` }),
  c => summaryProblem(c.summary.rows),
  c => harnessProblem({ rows: c.summary.rows, harness: c.harnessByTaskStack }),
  c => droppedProblem({ rows: c.summary.rows, dropped: c.revised.droppedCasesPerTask }),
]);

/** The sentence refusing a data file whose adjudication counts lack what the tables print (the arrays and objects themselves are checked by `render-schema.mjs` first), or null. */
export const countsProblem = data => CHECKS.reduce((problem, check) => problem ?? check(data.adjudication.counts), null);
