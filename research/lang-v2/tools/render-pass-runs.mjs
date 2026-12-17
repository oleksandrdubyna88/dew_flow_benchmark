// The pass-level environment attempts and re-runs of the report (F3.S3, fix/lang-v2-report-fourth-reading, item 3; C:39, D71, and the T6/T9 sentence): per stack, over all the pairs and without the flagged pairs, the passes with an environment attempt, the environment attempts,
// the passes run more than once and the attempts after the first, with the sessions that hold each of the two events. The counts are the extraction's (`extract-pass-runs.mjs`); every cell is from the data file. Pure.
import { STACK_IDS } from './record-constants.mjs';
import { SETS, STACK_LABEL, setCaption, table } from './render-format.mjs';

const HEAD = Object.freeze(['Stack', 'Sessions', 'Passes with an environment attempt', 'Environment attempts', 'Passes run more than once', 'Re-run attempts', 'Sessions with an environment attempt', 'Sessions with a re-run pass']);

const listOf = rids => (rids.length === 0 ? 'none' : rids.join(', '));

const rowOf = ({ stack, c }) => [STACK_LABEL[stack], c.sessions, c.environmentPasses, c.environmentAttempts, c.rerunPasses, c.rerunAttempts, listOf(c.environmentRids), listOf(c.rerunRids)];

/** The pass-level counts of each set, each under its caption. */
export const passRuns = data => SETS.map(([set]) => `${setCaption({ data, set })}\n\n${table(HEAD, STACK_IDS.map(stack => rowOf({ stack, c: data.passRuns[set][stack] })))}`).join('\n\n');
