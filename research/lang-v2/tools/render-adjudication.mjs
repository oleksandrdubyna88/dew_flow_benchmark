// The harness counts of the adjudication (F3.S3, fix/lang-v2-report-third-reading, item 7; C:482-486): per task and stack the cases judged, the step-1 `spec-ambiguity` exclusions, the step-2 classes and the harness cases that were pivotal, and per task the cases excluded at step 1.
// The grain is the one the two adjudication files hold (see `extract-harness.mjs`), and a generated sentence says so. Counts only (D41: no case id, blind id or case content); every count is read from the data file, a count it lacks is the schema's refusal (`render-schema-counts.mjs`), never a zero. Pure.
import { STACK_LABEL, table } from './render-format.mjs';

/** The sentence that says at which grain the counts are shown, and why (the files hold no fact about an individual case). */
export const GRAIN = 'The harness counts are shown per task and per stack, which is the finest grain the adjudication\'s two files hold: they count the cases of each task and stack, and say for each session whether its only packet was a harness case, but they hold no task, class or flag of an individual case, because the registered shape forbids a case id, a blind id and a reason. The class is the step-2 class of the registered rule, product or harness. A pivotal harness case is the only packet of its session, so the pivotal count is the number of such sessions, one case each. The step-1 exclusions are counted in the same table, and the cases excluded from every session of their task are counted per task.';

const pivotalOf = ({ counts, row }) => counts.harnessByTaskStack.find(h => h.task === row.task && h.stack === row.stack).pivotal;

const taskStackRow = ({ counts, row }) => [row.task, STACK_LABEL[row.stack], row.packets, row.step1['spec-ambiguity'], row.step1['not-ambiguous'], row.step2.product, row.step2.harness, pivotalOf({ counts, row })];

/** The table of the cases of each task and stack: judged, excluded at step 1, kept, by step-2 class, and the harness cases that were pivotal. */
function perTaskStack(counts) {
  const head = ['Task', 'Stack', 'Cases judged', 'Step 1: spec-ambiguity', 'Step 1: not-ambiguous', 'Step 2: product', 'Step 2: harness', 'Harness cases that were pivotal'];
  return table(head, counts.summary.rows.map(row => taskStackRow({ counts, row })));
}

/** The table of the cases excluded at step 1 of each task (dropped from every session of the task). */
function perTask(counts) {
  const tasks = [...new Set(counts.summary.rows.map(r => r.task))].sort();
  return table(['Task', 'Cases excluded at step 1 (dropped from every session of the task)'], tasks.map(task => [task, counts.revised.droppedCasesPerTask[task]]));
}

/** The harness counts: the sentence of the grain, the table per task and stack and the table per task. */
export const harnessCounts = counts => `${GRAIN}\n\n${perTaskStack(counts)}\n\n${perTask(counts)}`;
