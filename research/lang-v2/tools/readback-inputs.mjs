// The registered inputs the read-back compares a pair's stored facts with, all at the tag's commit (F3.S2, PR 7; `pilot-rules.json`, section `readback`): `explore.json` (the CLI pin, the cap, the culture), `manifest.json` (the identities),
// `schedule.json` (the masks and the scoring profiles), `prompts-lang.json` (the hash list at W), `stacks-lang.json` (the toolchain folders), `cache-snapshots-lang.json` (the snapshots' hashes and package lists), `memory-limit.json` (the memory value
// the scoring box's heap keys derive from) and `specs.d/spec-states.json` (the frozen specs' hashes). One that is not at the tag is a refusal naming it.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { PREREG_DIR } from '../../../spikes/lang-explore/lib/stage-lists.mjs';
import { exploreWithCaps } from './explore-caps.mjs';
import { fingerprintOfTagText } from './reads.mjs';

export const READBACK_INPUTS = Object.freeze({
  explore: 'spikes/lang-explore/inputs/explore.json', manifest: `${PREREG_DIR}/manifest.json`, schedule: `${PREREG_DIR}/schedule.json`, prompts: `${PREREG_DIR}/prompts-lang.json`,
  stacks: 'spikes/lang-bench/inputs/stacks-lang.json', snapshots: 'spikes/lang-bench/inputs/cache-snapshots-lang.json', memoryLimit: 'spikes/lang-explore/inputs/memory-limit.json', specStates: 'spikes/lang-bench/inputs/specs.d/spec-states.json',
});

/** One input: `ok({ name, file, bytes, json })` | `fail`. */
async function readOne({ reader, name, file }) {
  const bytes = await reader.bytes(file);
  if (!bytes.ok) return bytes;
  const json = await reader.json(file);
  return json.ok ? ok({ name, file, bytes: bytes.value, json: json.value }) : json;
}

const { explore: EXPLORE_FILE, ...AT_THE_TAG } = READBACK_INPUTS;

/** `ok({ explore, manifest, ..., tagReads })` | `fail` naming the first input that is not there or is not JSON. `explore.json` is the tag's with only its two caps taken from the checkout `root` (it is amendable in those two fields), the others are read at the tag. */
export async function readbackInputs(reader, root) {
  const explore = await exploreWithCaps({ reader, root, file: EXPLORE_FILE });
  const read = await Promise.all(Object.entries(AT_THE_TAG).map(([name, file]) => readOne({ reader, name, file })));
  const refused = [explore, ...read].find(r => !r.ok);
  if (refused) return fail(refused.reason);
  return ok({ explore: explore.value.json, ...Object.fromEntries(read.map(r => [r.value.name, r.value.json])), tagReads: [...explore.value.fingerprints, ...read.map(r => fingerprintOfTagText({ file: r.value.file, bytes: r.value.bytes }))] });
}
