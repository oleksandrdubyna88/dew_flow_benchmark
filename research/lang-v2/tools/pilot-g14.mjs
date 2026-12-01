// G-14 of the GO table (F3.S2, PR 7): the free rehearsal series of step T (`pilot-rules.json`, row G-14). It is the Stage 1 series `r-<yyyymmdd>-<4 hex>` whose `explore-series.json` has stage 1 and no pre-registration tag and which was made at
// the tag's commit (its `inputs.json` holds the harness identity of the tag's manifest). For task 10 and task 04, in round 1, in each stack, the last attempt of the slot's session is scored, its record lacks no path of
// `missingPaths(record, true, true)` and its `run.harnessIdentity` is the manifest's. The stub programs' verdict is not read. The series is named with `--rehearsal`, or found beside the series the tool is run over; two that qualify are a refusal.
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { leaf } from '../../../spikes/minigit-bench/lib/aa-check.mjs';
import { missingPaths } from '../../../spikes/lang-explore/lib/records.mjs';
import { isRehearsal, isStageState, STACK_ORDER } from '../../../spikes/lang-explore/lib/series.mjs';
import { STAGE_PILOT } from '../../../spikes/lang-explore/lib/stage-lists.mjs';
import { jsonOr } from './session-facts.mjs';

/** Does the folder hold a Stage 1 rehearsal series made at the tag's harness identity? */
export function qualifies({ dir, harness }) {
  const state = jsonOr(path.join(dir, 'explore-series.json'), null);
  return isStageState(state) && state.preregTag === null && isRehearsal(dir) && jsonOr(path.join(dir, 'inputs.json'), null)?.harnessIdentity === harness;
}

/** The series under `parent` that qualify, as paths. */
export function rehearsalCandidates({ parent, harness }) {
  const dirs = existsSync(parent) ? readdirSync(parent).sort().map(name => path.join(parent, name)) : [];
  return dirs.filter(dir => existsSync(path.join(dir, 'explore-series.json')) && qualifies({ dir, harness }));
}

const lastOf = list => list.toSorted((a, b) => a.attempt - b.attempt).at(-1);

/** The last attempt of the slot's session of `task` in `stack` in round 1, or undefined. */
const sessionOf = ({ map, task, stack }) => lastOf(Object.values(map.sessions ?? {}).filter(s => s.kind === 'data' && s.round === 1 && s.task === task && s.stack === stack));

const recordOf = ({ dir, session }) => (session?.status === 'scored' ? jsonOr(path.join(dir, 's', session.rid, 'record.json'), null) : null);

/** The sentences for a scored session's record that lacks a path or is not at the tag's harness identity. */
function recordProblems({ record, session, harness }) {
  const absent = missingPaths(record, true, true);
  return [...(absent.length === 0 ? [] : [`${session.rid}: the record lacks ${absent.join(', ')}`]), ...(leaf(record, 'run', 'harnessIdentity') === harness ? [] : [`${session.rid}: run.harnessIdentity is not the manifest's`])];
}

/** What one cell of the rehearsal lacks or gets wrong: `{ lacking }` (not exercised) or `{ problems }`. */
function cellFacts({ dir, map, task, stack, harness }) {
  const session = sessionOf({ map, task, stack });
  const record = recordOf({ dir, session });
  return record === null ? { lacking: [`task ${task} in ${stack} has no scored session with a record in round 1`] } : { problems: recordProblems({ record, session, harness }) };
}

/** The records of the session cells G-14 reads, as paths from the rehearsal series. */
const rehearsalRecordRels = map => [STAGE_PILOT.daemon, STAGE_PILOT.web].flatMap(task => STACK_ORDER.map(stack => sessionOf({ map, task, stack }))).filter(Boolean).map(s => path.join('s', s.rid, 'record.json'));

/** The facts of G-14 over the rehearsal series `dir`: `{ dir, lacking: [sentence], problems: [sentence] }`. */
export function g14Facts({ dir, harness }) {
  const map = jsonOr(path.join(dir, 'run-map.json'), null);
  if (map === null) return { dir, lacking: ['the rehearsal series has no readable run-map.json'], problems: [] };
  const cells = [STAGE_PILOT.daemon, STAGE_PILOT.web].flatMap(task => STACK_ORDER.map(stack => cellFacts({ dir, map, task, stack, harness })));
  return { dir, lacking: cells.flatMap(c => c.lacking ?? []), problems: cells.flatMap(c => c.problems ?? []), reads: ['run-map.json', ...rehearsalRecordRels(map)] };
}

const g14Base = { id: 'G-14', title: 'the free rehearsal series of step T, for both stacks', stopIfRefuted: false, replacing: null };

const heldText = dir => `${path.basename(dir)}: round 1 of tasks ${STAGE_PILOT.daemon} and ${STAGE_PILOT.web} is scored in both stacks, each record complete at the tag's harness identity`;

/** The verdict and the words of a rehearsal series that has every cell scored. */
const settled = facts => (facts.problems.length === 0 ? { verdict: 'holds', observed: heldText(facts.dir) } : { verdict: 'refuted', observed: `${path.basename(facts.dir)}: ${facts.problems.join('; ')}` });

/** The row: `facts` is `g14Facts`' result, or null when no series qualifies. */
export function g14Row(facts) {
  if (facts === null) return { ...g14Base, verdict: 'not exercised', observed: 'no Stage 1 rehearsal series made at the tag\'s harness identity was found' };
  if (facts.lacking.length > 0) return { ...g14Base, verdict: 'not exercised', observed: `${path.basename(facts.dir)}: ${facts.lacking.join('; ')}` };
  return { ...g14Base, ...settled(facts) };
}
