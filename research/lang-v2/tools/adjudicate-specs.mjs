// The frozen specs the packets quote (F3.S3, PR 12; rule `packets-evidence`: "the sentences of the requirement ids the case cites (from the frozen spec's text)"). The registered `spec-states.json` at the tag names, for each task, the spec's path and sha256 and
// the freeze tag of the task repository; the spec is read from that tag with `git cat-file`, held to the sha256, and parsed by the harness's own reader (`parseSpec`, as the conformance check reads it), so a requirement's sentence is the paragraph the harness sees.
// The task repository is the operator's (`--task-repo`, or the one the series recorded). Errors are values.
import { createHash } from 'node:crypto';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { parseSpec } from '../../../spikes/lang-bench/lib/conformance-spec.mjs';
import { tagReader } from './tag-read.mjs';

export const SPEC_STATES_FILE = 'spikes/lang-bench/inputs/specs.d/spec-states.json';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

/** The requirements of a spec's bytes by id (`R<n>`): `ok(Map(id -> sentence))` | `fail`. */
function requirementsOf({ task, bytes }) {
  const spec = parseSpec(bytes);
  if (!spec.ok) return fail(`the frozen spec of task ${task} cannot be read: ${spec.reason}`);
  return ok(new Map(spec.value.requirements.map(r => [`R${r.n}`, r.text])));
}

/** One task's spec from the task repository's freeze tag: `ok(Map)` | `fail`. */
async function specOf({ task, row, freezeTag, taskRepo }) {
  const reader = await tagReader({ repo: taskRepo, tag: freezeTag });
  if (!reader.ok) return reader;
  const bytes = await reader.value.bytes(row.path);
  if (!bytes.ok) return bytes;
  const held = sha256(bytes.value);
  return held === row.sha256 ? requirementsOf({ task, bytes: bytes.value }) : fail(`the spec of task ${task} at the freeze tag ${freezeTag} has sha256 ${held}, not the registered ${row.sha256}: the packets quote the frozen spec only`);
}

/** The registered row of a task and the freeze tag, or a `fail`. */
function rowOf({ states, task }) {
  const row = states?.specs?.[task];
  const tag = states?.freeze?.tag;
  return row !== undefined && typeof row.path === 'string' && typeof tag === 'string' ? ok({ row, tag }) : fail(`${SPEC_STATES_FILE} at the tag holds no frozen spec for task ${task}: the packets quote the frozen spec`);
}

/** One task's requirements: `ok(Map)` | `fail`. */
async function taskSpec({ task, states, taskRepo }) {
  const row = rowOf({ states, task });
  return row.ok ? specOf({ task, row: row.value.row, freezeTag: row.value.tag, taskRepo }) : row;
}

/** The specs of `tasks` from the registered states: `ok(Map(task -> Map(id -> sentence)))` | the first `fail`. */
async function specsOf({ states, taskRepo, tasks }) {
  const specs = await Promise.all(tasks.map(task => taskSpec({ task, states, taskRepo })));
  return specs.find(s => !s.ok) ?? ok(new Map(tasks.map((task, i) => [task, specs[i].value])));
}

const noRepo = taskRepo => typeof taskRepo !== 'string' || taskRepo === '';

/** The specs of the tasks `tasks`: `ok(Map(task -> Map(id -> sentence)))` | `fail`. `reader` is the pre-registration tag's reader, `taskRepo` the task repository's folder (or null). */
export async function loadSpecs({ reader, taskRepo, tasks }) {
  if (tasks.length === 0) return ok(new Map());
  if (noRepo(taskRepo)) return fail('no task repository was given (--task-repo, or the series\' recorded one): the packets quote the frozen specs, which it holds');
  const states = await reader.json(SPEC_STATES_FILE);
  return states.ok ? specsOf({ states: states.value, taskRepo, tasks }) : states;
}
