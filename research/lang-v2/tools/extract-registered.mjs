// What the extraction reads from the pre-registration's tag (F3.S3, PR 13; every registered file is read at the tag's commit with git, never from the working tree): the registered locale, the manifest's identities (measurement rule 6), the prediction's text and the
// two exploratory controls' names with their sha256. The controls are cited outside the claim and never pooled. Read only.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { PREREG_DIR } from '../../../spikes/lang-explore/lib/stage-lists.mjs';
import { sha256Of } from './boundary.mjs';
import { EXPLORE_FILE } from './tag-inputs.mjs';

const MANIFEST_FILE = `${PREREG_DIR}/manifest.json`;
const PREDICTION_FILE = `${PREREG_DIR}/prediction.md`;
const CONTRACT_FILE = `${PREREG_DIR}/analysis-contract.md`;
/** The two exploratory runs the report cites as controls outside the claim: the olympiad run and the quick run. */
export const CONTROL_FILES = Object.freeze(['research/lang-v2/EXPLORE_olympiad_2026-11-01_analysis.md', 'research/lang-v2/EXPLORE_quick_2026-11-06_analysis.md']);

/** The controls' names with the sha256 of their bytes at the tag: `ok([{ file, sha256 }])` | `fail`. */
async function controlsOf(reader) {
  const found = await Promise.all(CONTROL_FILES.map(async file => ({ file, bytes: await reader.bytes(file) })));
  const lacking = found.find(f => !f.bytes.ok);
  return lacking === undefined ? ok(found.map(f => ({ file: f.file, sha256: sha256Of(f.bytes.value) }))) : fail(`the exploratory control ${lacking.file} is not at the tag: ${lacking.bytes.reason}`);
}

/** The evidence threshold of the memory causes (D56), as the registered contract states it ("the 50 % evidence threshold of D56", section 10): `ok(percent)` | `fail`. */
export function thresholdOf(text) {
  const found = /(\d+) % evidence threshold/.exec(String(text).replace(/\s+/g, ' '));
  return found === null ? fail('the registered analysis contract names no "<n> % evidence threshold" (the memory causes of its section 10)') : ok(Number(found[1]));
}

/** `ok({ locale, identities, prediction: { sha256, lines }, memoryEvidence, controls })` | the first `fail`. */
export async function registeredOf(reader) {
  const [explore, manifest, prediction, controls, contract] = [await reader.json(EXPLORE_FILE), await reader.json(MANIFEST_FILE), await reader.text(PREDICTION_FILE), await controlsOf(reader), await reader.text(CONTRACT_FILE)];
  const bad = [explore, manifest, prediction, controls, contract].find(r => !r.ok);
  if (bad) return bad;
  if (typeof explore.value.locale !== 'string') return fail(`${EXPLORE_FILE} at the tag names no locale`);
  const threshold = thresholdOf(contract.value);
  if (!threshold.ok) return threshold;
  return ok({ locale: explore.value.locale, identities: manifest.value.identities, prediction: { sha256: sha256Of(prediction.value), lines: prediction.value.split('\n') }, memoryEvidence: { thresholdPercent: threshold.value, source: 'analysis-contract.md' }, controls: controls.value });
}
