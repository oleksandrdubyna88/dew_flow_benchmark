// The registered inputs the GO table reads besides its rules, all at the tag's commit (F3.S2, PR 7): `explore.json` (the cap, the CLI pin, the wall and the stall), `manifest.json` (the harness identity), `quiet.json` (the sampler's interval) and,
// for G-17, the registry and the frozen record (`memory-limit.json`, `packages.json`, `heldout-frozen.json`, `specs.d/spec-states.json`). A figure the table needs and the file does not state is a refusal: there is no default (a v1 default of
// 5000 ms for the interval would have been read where the registered file says nothing).
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { PREREG_DIR } from '../../../spikes/lang-explore/lib/stage-lists.mjs';
import { exploreWithCaps } from './explore-caps.mjs';
import { fingerprintInForce, readInForce } from './in-force.mjs';
import { fingerprintOfTagText } from './reads.mjs';

export const EXPLORE_FILE = 'spikes/lang-explore/inputs/explore.json';
export const MANIFEST_FILE = `${PREREG_DIR}/manifest.json`;
export const QUIET_FILE = 'spikes/minigit-bench/inputs/quiet.json';
export const REGISTRY_FILES = Object.freeze({
  memoryLimit: 'spikes/lang-explore/inputs/memory-limit.json', packages: 'spikes/lang-explore/inputs/packages.json', heldoutFrozen: 'spikes/lang-explore/inputs/heldout-frozen.json', specStates: 'spikes/lang-bench/inputs/specs.d/spec-states.json',
});

const isNumber = v => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** The sentences for a figure the table needs and the registered file does not state. */
function figureProblems({ explore, manifest, quiet }) {
  const wanted = [
    [isNumber(explore?.caps?.capUsd), `${EXPLORE_FILE} states no caps.capUsd`], [isNumber(explore?.caps?.wallMs), `${EXPLORE_FILE} states no caps.wallMs`], [isNumber(explore?.caps?.stallMs), `${EXPLORE_FILE} states no caps.stallMs`],
    [typeof explore?.cli?.version === 'string', `${EXPLORE_FILE} states no cli.version`], [typeof manifest?.identities?.harness === 'string', `${MANIFEST_FILE} states no identities.harness`], [isNumber(quiet?.intervalMs), `${QUIET_FILE} states no intervalMs`],
  ];
  return wanted.filter(([holds]) => !holds).map(([, why]) => why);
}

const valueOrNull = r => (r.ok ? r.value : null);

/** One file at the tag: `ok({ file, bytes, json })`, `json` null for a registry file that is not there (G-17 names it) and a `fail` for a required one. */
async function readOne({ reader, file, required }) {
  const bytes = await reader.bytes(file);
  const json = bytes.ok ? await reader.json(file) : bytes;
  return json.ok || !required ? ok({ file, bytes: valueOrNull(bytes), json: valueOrNull(json) }) : json;
}

/**
 * `ok({ explore, manifest, quiet, reg, tagReads })` | `fail`. `explore.json` is the tag's with only its two caps taken from the checkout `root` (`explore-caps.mjs`); `quiet.json` is amendable and read in force there (`checkout:<file>`); the manifest and
 * the registry are read at the tag. `reg` holds the four registry files (null for one that is absent at the tag).
 */
export async function tagInputs(reader, root) {
  const [explore, quietFile] = [await exploreWithCaps({ reader, root, file: EXPLORE_FILE }), readInForce({ root, file: QUIET_FILE })];
  const atTag = await readOne({ reader, file: MANIFEST_FILE, required: true });
  const refused = [explore, quietFile, atTag].find(r => !r.ok);
  if (refused) return refused;
  const registry = await Promise.all(Object.values(REGISTRY_FILES).map(file => readOne({ reader, file, required: false })));
  const [manifest, quiet] = [atTag.value.json, quietFile.value.json];
  const problems = figureProblems({ explore: explore.value.json, manifest, quiet });
  if (problems.length > 0) return fail(`the registered inputs leave open what the table needs, so the tool refuses and applies no default: ${problems.join('; ')}`);
  const reg = Object.fromEntries(Object.keys(REGISTRY_FILES).map((name, i) => [name, registry[i].value.json]));
  const read = [atTag, ...registry].map(r => r.value).filter(r => r.bytes !== null);
  return ok({ explore: explore.value.json, manifest, quiet, reg, tagReads: [...explore.value.fingerprints, fingerprintInForce(quietFile.value), ...read.map(r => fingerprintOfTagText({ file: r.file, bytes: r.bytes }))] });
}
