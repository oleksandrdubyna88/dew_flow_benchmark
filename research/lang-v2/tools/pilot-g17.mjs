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
    if (records[task] === null) return [];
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

/** Every sentence of G-17, or `[]` when the registry and the frozen record hold. `runProblems` are the package runs no registry row identifies. */
export const g17Problems = ({ reg, records, gated, runProblems = [] }) => [...referenceProblems(reg), ...runProblems, ...witnessProblems({ reg, records }), ...frozenProblems({ reg, gated })];

// ---- the reads --------------------------------------------------------------------------------------------------------------

const RUN_NAME = /^\d{8}T\d{6}Z-[0-9a-f]{4,}$/;

/** Key-sorted JSON, so two values are equal when they say the same. */
const isPlain = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const sortedKeys = x => Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)));
const canon = value => JSON.stringify(value, (_key, x) => (isPlain(x) ? sortedKeys(x) : x));

/** The fields a registry row copies from the record of its package run (`package-registry.mjs`, `entryOf`): the material's hashes and counts, the memory value, the reference verdicts, the load, the pins and the gate. */
const MATERIAL_FIELDS = Object.freeze(['specSha256', 'formatSha256', 'heldoutTreeSha256', 'manifestSha256', 'refsTreeSha256', 'witnessesTreeSha256', 'twinsTreeSha256', 'counts']);
const RECORD_FIELDS = Object.freeze(['memoryBytes', 'referenceVerdicts', 'load', 'pins', 'gate']);

/** The fields of a registry row that are NOT copied from the package record (`package-registry.mjs`, `entryOf`): the archive's hash (once sealed), the duration derived from `load`, the identity and the date. */
const OWN_FIELDS = Object.freeze(['archiveSha256', 'loadDurationS', 'identity', 'validatedOn']);

/** The sentences for a registry row that carries a field the matcher does not know: a new copied field would otherwise be ignored in silence. */
const unknownFields = ({ task, entry }) => Object.keys(entry ?? {}).filter(k => ![...MATERIAL_FIELDS, ...RECORD_FIELDS, ...OWN_FIELDS].includes(k)).map(k => `the registry row of task ${task} carries ${k}, which the record matcher does not know: it cannot say the record holds it`);

/** Every field the row copies must be there in the record and equal: an empty material, or one that lacks a field, matches nothing. */
const copiedFrom = (record, entry) => [...MATERIAL_FIELDS.map(k => [record.material?.[k], entry[k]]), ...RECORD_FIELDS.map(k => [record[k], entry[k]])].every(([a, b]) => a !== undefined && canon(a) === canon(b));

/** The complete runs of a task's package folder (`~/rsd/lang-v2/explore/package-NN/<run>/record.json`), oldest first: `[{ run, rel, record }]`. */
function completeRuns({ home, task }) {
  const root = path.join(exploreRoot(home), `package-${task}`);
  const names = (existsSync(root) ? readdirSync(root) : []).filter(n => RUN_NAME.test(n) && existsSync(path.join(root, n, 'record.json'))).sort();
  return names.map(run => ({ run, rel: path.relative(home, path.join(root, run, 'record.json')), record: jsonOr(path.join(root, run, 'record.json'), null) }));
}

/**
 * The run the registry row of `task` was written from: the one complete run whose record holds everything the row copied from it (the material's hashes, the memory value, the verdicts, the load, the pins, the gate). Never "the newest": the
 * newest run may be a later one that the registry does not name. `{ run, rel, record }`, or `{ problem }` when no run, or more than one, matches. (This replaces a rewrite of `latestRecord`; `package-record.mjs` is not imported because it reaches the
 * shared rules' submodule, whose files are no blob of the tag's tree.)
 */
const oneRun = ({ task, found }) => (found.length === 1 ? found[0] : { problem: runProblem({ task, found }) });

export function registeredRun({ home, task, entry }) {
  const unknown = unknownFields({ task, entry });
  return unknown.length > 0 ? { problem: unknown.join('; ') } : oneRun({ task, found: completeRuns({ home, task }).filter(r => r.record !== null && entry !== undefined && copiedFrom(r.record, entry)) });
}

const runProblem = ({ task, found }) => (found.length === 0
  ? `no complete run of the package of task ${task} holds what the registry row of task ${task} copied from its record`
  : `the registry row of task ${task} is matched by more than one run (${found.map(r => r.run).join(', ')}): the tool does not choose`);

/** The runs of the six tasks: `{ records: { [task]: record | null }, rels: [path from the home], problems: [sentence] }`. */
export function packageRuns({ home, packages }) {
  const runs = FREEZE_TASKS.map(task => [task, registeredRun({ home, task, entry: packages?.[task] })]);
  return { records: Object.fromEntries(runs.map(([task, r]) => [task, r.record ?? null])), rels: runs.flatMap(([, r]) => (r.rel === undefined ? [] : [r.rel])), problems: runs.flatMap(([, r]) => (r.problem === undefined ? [] : [r.problem])) };
}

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
