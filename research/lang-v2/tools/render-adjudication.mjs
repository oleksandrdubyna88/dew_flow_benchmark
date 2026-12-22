// The adjudication's counts of the report (F3.S3, fix/lang-v2-report-third-reading, item 7, and fix/lang-v2-report-fourth-reading, item 2; C:482-486 and C:499): over each set of pairs (all, and without the flagged pairs) the counts of the revised reading, the sessions with a harness case, and per task
// and stack the cases judged, the step-1 `spec-ambiguity` exclusions, the step-2 classes and the harness cases that were pivotal; per task the cases excluded at step 1 (over all the pairs only: no session grain) and the packets dropped. The grain is the one the two adjudication files
// hold (`extract-harness.mjs`, `extract-adjudication-sets.mjs`), and generated sentences say so. Counts only (D41: no case id, blind id or case content); every count is read from the data file, a count it lacks is the schema's refusal (`render-schema-counts.mjs`), never a zero; a count the
// files do not determine is a dash. Pure.
import { DASH, SETS, STACK_LABEL, setCaption, table } from './render-format.mjs';

/** The sentence that says at which grain the counts are shown, and why (the files hold no fact about an individual case). */
export const GRAIN = 'The harness counts are shown per task and per stack, which is the finest grain the adjudication\'s two files hold: they count the cases of each task and stack, and say for each session whether its only packet was a harness case, but they hold no task, class or flag of an individual case, because the registered shape forbids a case id, a blind id and a reason. The class is the step-2 class of the registered rule, product or harness. A pivotal harness case is the only packet of its session, so the pivotal count is the number of such sessions, one case each. The step-1 exclusions are counted in the same table, and the cases excluded from every session of their task are counted per task.';

/** The sentence that says how the counts without the flagged pairs are derived from the sessions' rows, and when a cell is a dash. */
export const STEP1_NOTE = 'The counts of the two sets come from the same files. Without the flagged pairs a count is derived from the rows of the sessions kept: the packets, the failed builds and the harness cases are sums over those sessions, and the step-2 product count is their packets less their harness cases. A packet judged ambiguous at step 1 has its case dropped, so the number of packets a session has dropped bounds its own judged count; where the sum of those numbers over a task and a stack is exactly the files\' count, each session of the group is equal to its bound and the count of the sessions kept is their sum, and a task and stack kept whole has the files\' counts. Where the files do not determine the count of the sessions kept, the cell is a dash: it is not known, and it is not a zero.';

/** The sentence that says why the cases excluded at step 1 are shown over all the pairs only. */
export const DISTINCT_NOTE = 'The cases excluded at step 1 are counted over a task, one case however many sessions failed it, and no file holds a case or the sessions it failed in (the registered shape forbids it), so this count has no session grain and cannot be derived for a set of pairs: it is shown over all the pairs only, and a dash stands in the other set. The packets dropped at step 1 are counted for each session and are shown for both sets.';

const dashOr = n => (n === null ? DASH : n);

/** What a set shows: the revised counts, the rows of the summary, the harness counts, and the distinct cases excluded (only over all the pairs). */
const viewOf = ({ counts, set }) => (set === 'all'
  ? { revised: counts.revised, rows: counts.summary.rows, harness: counts.harnessByTaskStack, distinct: counts.revised.droppedCasesPerTask }
  : { revised: counts.withoutFlagged.revised, rows: counts.withoutFlagged.summary.rows, harness: counts.withoutFlagged.harnessByTaskStack, distinct: null });

/** The counts of the revised reading over the sessions of a set. */
function countTable(c) {
  const rows = [['sessions with a revised row', c.rows], ['rejected, accepted on revision', c.rejectedToAccepted], ['accepted, rejected on revision', c.acceptedToRejected], ['packets', c.packets], ['sessions whose build failed', c.buildFailed],
    ['sessions with a harness case', c.harnessSessions.length], ['sessions where the harness case was pivotal', c.harnessPivotalSessions.length]];
  return table(['Count', 'Value'], rows);
}

const listsOf = c => `Harness cases: ${c.harnessSessions.join(', ') || 'none'}. Pivotal: ${c.harnessPivotalSessions.join(', ') || 'none'}.`;

const pivotalOf = ({ harness, row }) => harness.find(h => h.task === row.task && h.stack === row.stack).pivotal;

const taskStackRow = ({ harness, row }) => [row.task, STACK_LABEL[row.stack], row.packets, dashOr(row.step1['spec-ambiguity']), dashOr(row.step1['not-ambiguous']), dashOr(row.step2.product), row.step2.harness, pivotalOf({ harness, row })];

/** The table of the cases of each task and stack: judged, excluded at step 1, kept, by step-2 class, and the harness cases that were pivotal. */
function perTaskStack({ rows, harness }) {
  const head = ['Task', 'Stack', 'Cases judged', 'Step 1: spec-ambiguity', 'Step 1: not-ambiguous', 'Step 2: product', 'Step 2: harness', 'Harness cases that were pivotal'];
  return table(head, rows.map(row => taskStackRow({ harness, row })));
}

/** The table of the cases excluded at step 1 of each task (dropped from every session of the task: over all the pairs only) and of the packets dropped. */
function perTask({ rows, revised, distinct }) {
  const tasks = [...new Set(rows.map(r => r.task))].sort();
  return table(['Task', 'Cases excluded at step 1 (dropped from every session of the task)', 'Packets dropped at step 1'], tasks.map(task => [task, distinct === null ? DASH : distinct[task], revised.droppedPacketsPerTask[task]]));
}

/** The counts of one set, under its caption. */
function setBlock({ data, set }) {
  const view = viewOf({ counts: data.adjudication.counts, set });
  return `${setCaption({ data, set })}\n\n${countTable(view.revised)}\n\n${listsOf(view.revised)}\n\n${perTaskStack(view)}\n\n${perTask(view)}`;
}

/** The adjudication's counts: the sentences of the grain, then the counts of each set of pairs. */
export const adjudicationCounts = data => `${GRAIN}\n\n${STEP1_NOTE}\n\n${DISTINCT_NOTE}\n\n${SETS.map(([set]) => setBlock({ data, set })).join('\n\n')}`;
