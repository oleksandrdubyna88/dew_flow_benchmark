// G-17 of the GO table (F3.S2, PR 7): computed from the registry and the frozen record, all read at the tag's commit (`pilot-rules.json`, row G-17). Three parts, each a list of sentences naming the file and the field; the row holds when
// all three are empty:
//   (1) the twelve references: `memory-limit.json` registers a real date and exactly twelve references, one for each task of the freeze and each stack, each equal to the registry's tree hash; the memory value is the registered 536870912 bytes
//       and every package carries it; every reference verdict of both stacks is accepted;
//   (2) the witnesses: for each task, the private package record the registry row was written from says every witness was caught, and the count equals the registry's;
//   (3) the frozen specs: the freeze is accepted and `freezeProblems` over the frozen record is empty; every spec is frozen; and the freeze's own check `gatedProblems` is empty for each task.
// Nothing here prints a case id or a trap name: the private records are read for their counts only.
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { freezeProblems } from '../../../spikes/lang-explore/lib/freeze-consumers.mjs';
import { gatedProblems } from '../../../spikes/lang-bench/lib/freeze-pins.mjs';
import { factsOf } from '../../../spikes/lang-bench/lib/freeze-rows.mjs';
import { exploreRoot } from '../../../spikes/lang-explore/lib/paths.mjs';
import { STACK_ORDER } from '../../../spikes/lang-explore/lib/series.mjs';
import { isCalendarDate } from '../../../spikes/lang-explore/lib/stage-schedule.mjs';
import { blobAt, FREEZE_TASKS } from '../../../spikes/lang-explore/lib/workspaces-sources.mjs';
import { ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { jsonOr } from './session-facts.mjs';

/** The registered memory value (`pilot-rules.json`, G-17 (1)). */
export const REGISTERED_MEMORY_BYTES = 536870912;
const REFERENCES = FREEZE_TASKS.length * STACK_ORDER.length;

// ---- (1) the twelve references ----------------------------------------------------------------------------------------------

const referenceOf = ({ memoryLimit, task, stack }) => (memoryLimit?.registration?.references ?? []).filter(r => r?.task === task && r?.stack === stack);

function oneReference({ reg, task, stack }) {
  const found = referenceOf({ memoryLimit: reg.memoryLimit, task, stack });
  if (found.length !== 1) return [`memory-limit.json registration holds ${found.length} reference(s) for task ${task} in ${stack}, not one`];
  return found[0].treeSha256 === reg.packages?.[task]?.refsTreeSha256?.[stack] ? [] : [`memory-limit.json registration: the tree hash of task ${task} in ${stack} is not packages.json ${task}.refsTreeSha256.${stack}`];
}

const packageProblems = ({ reg, task }) => [
  ...(reg.packages?.[task]?.memoryBytes === reg.memoryLimit?.bytes ? [] : [`packages.json ${task}.memoryBytes is not the memory value of memory-limit.json`]),
  ...STACK_ORDER.filter(stack => reg.packages?.[task]?.referenceVerdicts?.[stack] !== 'accepted').map(stack => `packages.json ${task}.referenceVerdicts.${stack} is not accepted`),
];

/** The sentences for the registration itself: its date, its count and the one memory value. */
function registrationProblems({ memoryLimit }) {
  const refs = memoryLimit?.registration?.references;
  return [
    [isCalendarDate(String(memoryLimit?.registration?.date)), 'memory-limit.json registration has no real date'], [Array.isArray(refs) && refs.length === REFERENCES, `memory-limit.json registration does not hold exactly ${REFERENCES} references`],
    [memoryLimit?.bytes === REGISTERED_MEMORY_BYTES, `memory-limit.json bytes is not ${REGISTERED_MEMORY_BYTES}`],
  ].filter(([good]) => !good).map(([, why]) => why);
}

/** The sentences for part (1). */
export const referenceProblems = reg => [...registrationProblems(reg), ...FREEZE_TASKS.flatMap(task => [...STACK_ORDER.flatMap(stack => oneReference({ reg, task, stack })), ...packageProblems({ reg, task })])];

// ---- (2) the witnesses ------------------------------------------------------------------------------------------------------

const witnessProblem = ({ w, registered }) => [
  [w.ok === true, 'ok is not true'], [w.witnesses > 0 && w.caught === w.witnesses, 'not every witness was caught, or there is none'], [w.witnesses === registered, 'the count is not the registry\'s counts.witnesses'],
  [Array.isArray(w.notCaught) && w.notCaught.length === 0, 'notCaught is not empty'],
].filter(([good]) => !good).map(([, why]) => why);

/** The sentences for part (2): `records` is `{ [task]: the package record or null }`. */
export function witnessProblems({ reg, records }) {
  return FREEZE_TASKS.flatMap(task => {
    const w = records[task]?.items?.witnesses;
    if (w === undefined) return [`the package record of task ${task} holds no items.witnesses`];
    return witnessProblem({ w, registered: reg.packages?.[task]?.counts?.witnesses }).map(why => `the package record of task ${task}, items.witnesses: ${why}`);
  });
}

// ---- (3) the frozen specs ---------------------------------------------------------------------------------------------------

/** The sentences for part (3): `gated` is `{ [task]: [sentence] }` from `gatedFromTaskRepo`. */
export function frozenProblems({ reg, gated }) {
  const record = { specStates: reg.specStates, heldoutFrozen: reg.heldoutFrozen, memoryLimit: reg.memoryLimit };
  return [
    ...(reg.specStates?.freeze?.state === 'accepted' ? [] : ['spec-states.json freeze.state is not accepted']),
    ...freezeProblems(record),
    ...FREEZE_TASKS.filter(task => reg.specStates?.specs?.[task]?.state !== 'frozen').map(task => `spec-states.json specs.${task}.state is not frozen`),
    ...FREEZE_TASKS.flatMap(task => gated[task] ?? [`the gated text of task ${task} was not checked`]),
  ];
}

/** Every sentence of G-17, or `[]` when the registry and the frozen record hold. */
export const g17Problems = ({ reg, records, gated }) => [...referenceProblems(reg), ...witnessProblems({ reg, records }), ...frozenProblems({ reg, gated })];

// ---- the reads --------------------------------------------------------------------------------------------------------------

const RUN_NAME = /^\d{8}T\d{6}Z-[0-9a-f]{4,}$/;

/**
 * The record of the newest complete run of a task's package (`~/rsd/lang-v2/explore/package-NN/<run>/record.json`), as its path from the home, or null. This is `latestRecord` of `package-record.mjs`; that module is not imported because it reaches the shared rules'
 * submodule, whose files are no blob of the tag's tree, so the boundary could not hold the import list equal to the tag (condition 3).
 */
export function latestPackageRecordRel({ home, task }) {
  const root = path.join(exploreRoot(home), `package-${task}`);
  const done = (existsSync(root) ? readdirSync(root) : []).filter(n => RUN_NAME.test(n) && existsSync(path.join(root, n, 'record.json'))).sort();
  return done.length === 0 ? null : path.relative(home, path.join(root, done.at(-1), 'record.json'));
}

/** The package records of the six tasks: `{ [task]: record | null }`, and the paths from the home they were read from. */
export const packageRecords = home => Object.fromEntries(FREEZE_TASKS.map(task => [task, latestPackageRecordRel({ home, task })]).map(([task, rel]) => [task, rel === null ? null : jsonOr(path.join(home, rel), null)]));

/** The paths from the home of the six package records that exist. */
export const packageRecordRels = home => FREEZE_TASKS.map(task => latestPackageRecordRel({ home, task })).filter(rel => rel !== null);

/** The spec's bytes and FORMAT's facts at the spec's freeze commit: `ok({ bytes, facts })` | `fail`. */
async function sourcesOf({ spec, taskRepo, formatPath }) {
  const bytes = await blobAt({ repo: taskRepo, sha: spec.commitSha, file: spec.path });
  const format = bytes.ok ? await blobAt({ repo: taskRepo, sha: spec.commitSha, file: formatPath }) : bytes;
  const facts = format.ok ? factsOf(format.value) : format;
  return facts.ok ? ok({ bytes: bytes.value, facts: facts.value }) : facts;
}

/** The freeze's own check for one task: the spec's bytes at its freeze commit, with the Freeze tag row set to the placeholder, hash to the registry's `specSha256`. `[sentence]`. */
async function gatedOne({ reg, taskRepo, task, formatPath }) {
  const spec = reg.specStates?.specs?.[task];
  const sources = spec === undefined ? { ok: false, reason: 'spec-states.json holds no spec' } : await sourcesOf({ spec, taskRepo, formatPath });
  if (!sources.ok) return [`task ${task}: ${sources.reason}`];
  const specs = new Map(Object.entries(reg.packages ?? {}).map(([id, entry]) => [id, entry.specSha256]));
  return gatedProblems({ spec: { task, path: spec.path }, bytes: sources.value.bytes, facts: sources.value.facts, pins: { file: 'packages.json at the tag', specs } });
}

/** The freeze's own check for the six tasks, read from the task repository: `{ [task]: [sentence] }`. A series that names no task repository gives a sentence for each task. */
export async function gatedFromTaskRepo({ reg, taskRepo, explore }) {
  const entries = await Promise.all(FREEZE_TASKS.map(async task => [task, taskRepo === undefined ? [`the series records no task repository, so the gated text of task ${task} cannot be read`] : await gatedOne({ reg, taskRepo, task, formatPath: explore.tasks?.[task]?.format?.path })]));
  return Object.fromEntries(entries);
}
