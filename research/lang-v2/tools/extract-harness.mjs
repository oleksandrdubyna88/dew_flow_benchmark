// The harness counts of the blind adjudication, per task and per stack (F3.S3, fix/lang-v2-report-third-reading, item 7; C:482-486 `harness-class`: "The public report gives counts only: per task and per class, the number of `harness` cases and how many of them were pivotal").
//
// What the two files hold (checked in `adjudication-contract.mjs`, which is their one validator): `revised.json` has a row for each data session with its `task` and `stack`, `harnessCases` (a count) and `harnessPivotal` (a flag, true exactly when the session's only packet is a harness case); `summary.json` has a row
// for each task and stack with `step1` {spec-ambiguity, not-ambiguous} and `step2` {product, harness} (counts of packets). Neither file holds a fact about an individual case (no task, class or pivotal flag per case: the registered shape forbids a case id, a blind id or a reason, D41), so the finest grain the counts
// can be given at is the task and the stack, with no guessed split below it. "Class" is the step-2 class of the registered rule (`product` or `harness`, `STEP2_WORDS`); a harness case is counted in its task and stack, and a pivotal harness case is the only packet of its session, so the pivotal count is the number
// of such sessions, one case each. Counts only; no rid, case id or blind id leaves this module. Pure; errors are values.

const sumOf = (rows, key) => rows.reduce((n, r) => n + r[key], 0);

/** The harness cases and the pivotal ones of a task and a stack, from the revised rows of its data sessions. */
function countsOfGroup({ rows, task, stack }) {
  const own = rows.filter(r => r.task === task && r.stack === stack);
  return { harness: sumOf(own, 'harnessCases'), pivotal: own.filter(r => r.harnessPivotal).length };
}

/** For each row of the summary, in its order: `{ task, stack, harness, pivotal }`. */
export const harnessByTaskStack = ({ revised, summary }) => summary.rows.map(({ task, stack }) => ({ task, stack, ...countsOfGroup({ rows: revised.rows, task, stack }) }));

/** The sentence refusing a summary row whose harness cases are not the revised rows' (the two files come from one run of the tool), or null. */
const disagreement = ({ revised, row }) => {
  const own = countsOfGroup({ rows: revised.rows, task: row.task, stack: row.stack });
  return own.harness === row.step2.harness ? null : `task ${row.task}, stack ${row.stack}: summary.json counts ${row.step2.harness} harness case(s) and revised.json ${own.harness}: the two files do not come from one run of the adjudication`;
};

/** The sentence refusing revised rows of a task and stack that the summary has no row for, or null. */
function strayRows({ revised, summary }) {
  const known = new Set(summary.rows.map(r => `${r.task} ${r.stack}`));
  const stray = [...new Set(revised.rows.map(r => `${r.task} ${r.stack}`).filter(key => !known.has(key)))].sort();
  return stray.length === 0 ? null : `revised.json has rows of ${stray.join(', ')} that summary.json has no row for: the two files do not come from one run of the adjudication`;
}

/** The first sentence refusing the two files against each other, or null: the harness counts must be one fact told twice. */
export const harnessProblem = ({ revised, summary }) => strayRows({ revised, summary }) ?? summary.rows.map(row => disagreement({ revised, row })).find(p => p !== null) ?? null;
