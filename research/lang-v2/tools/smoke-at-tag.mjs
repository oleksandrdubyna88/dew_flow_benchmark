// The smoke fixture's B-T1 for G-4's replacing evidence (F3.S2, PR 7; `pilot-rules.json`, row G-4): the folder `spikes/minigit-bench/test/fixtures/real/claude-<version>-bare-smoke/` at the tag's commit, whose `meta.json` cliVersion
// must equal the pinned CLI, with its row B-T1 recomputed by v1's `smokeEvidence` over `loadSmoke` and `computeSmokeVerdicts`, at the pre-registration's own price table and crosscheck policy. The fixture and the two files are read in the
// checkout; the fixture and the price file only after `treeProblem` has shown they are the tag's bytes, and the policy as it is in force (its free fields can change by a dated line). -> `{ ok, cli, fixture, observed }` or null (a replacement that cannot be shown replaces nothing).
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { smokeEvidence } from '../../../spikes/minigit-bench/lib/aa-facts.mjs';
import { loadSmoke } from '../../../spikes/minigit-bench/lib/smoke-load.mjs';
import { computeSmokeVerdicts } from '../../../spikes/minigit-bench/lib/smoke-verdicts.mjs';
import { crosscheckPolicyFrom } from '../../../spikes/minigit-bench/capture/policy-input.mjs';
import { PREREG_DIR } from '../../../spikes/lang-explore/lib/stage-lists.mjs';
import { treeProblem } from './boundary.mjs';

export const FIXTURES = 'spikes/minigit-bench/test/fixtures/real';
const PRICES = /^prices-\d{4}-\d{2}-\d{2}\.json$/;

/** The one price file of the pre-registration folder at the tag, or null when there is not exactly one. */
async function priceFile(reader) {
  const names = await reader.names(PREREG_DIR);
  const found = names.ok ? names.value.filter(n => PRICES.test(n)) : [];
  return found.length === 1 ? `${PREREG_DIR}/${found[0]}` : null;
}

/** What the evidence names when the fixture or the policy cannot be loaded: a value that says so (`ok: false`, so it replaces nothing), never a throw and never a bare null. */
const unloadable = ({ fixture, reason }) => ({ ok: false, cli: 'not read', fixture, observed: `the smoke fixture or the policy cannot be loaded (${reason})` });

/** The verdict rows of the loaded fixture under the registered price table and the policy in force: `ok(rows)` | `fail`. */
function verdictsOf({ dir, files }) {
  const loaded = loadSmoke(dir);
  const table = crosscheckPolicyFrom('', files);
  if (!loaded.ok || !table.ok) return fail(loaded.ok ? table.reason : loaded.reason);
  return ok(computeSmokeVerdicts(loaded.value, table.value));
}

/** Are the fixture and the price file the tag's bytes (so they may be read in the checkout)? */
async function areTagsBytes({ reader, root, fixture, prices }) {
  return prices !== null && (await treeProblem({ root, tag: reader.tag, paths: [fixture, prices] })) === null;
}

/** The evidence of the loaded fixture, or the value that says it cannot be loaded; null when v1's reading of the fixture gives none. */
function evidenceFor({ root, fixture, prices, policy }) {
  const rows = verdictsOf({ dir: path.join(root, fixture), files: { prices: path.join(root, prices), policy: path.join(root, policy) } });
  return rows.ok ? smokeEvidence({ fixtureDir: path.join(root, fixture), compute: () => rows.value }) : unloadable({ fixture: path.posix.join('test/fixtures/real', path.posix.basename(fixture)), reason: rows.reason });
}

/** B-T1 of the fixture of the pinned CLI: `{ ok, cli, fixture, observed, readRels, inForceRels }`, or null when the fixture or the price file is not the tag's (nothing can be shown). A fixture or policy that cannot be loaded is `ok: false` with the reason. */
export async function smokeAtTag({ reader, root, explore }) {
  const fixture = `${FIXTURES}/claude-${explore.cli.version}-bare-smoke`;
  const [prices, policy] = [await priceFile(reader), `${PREREG_DIR}/crosscheck-policy.json`];
  if (!(await areTagsBytes({ reader, root, fixture, prices }))) return null;
  const evidence = evidenceFor({ root, fixture, prices, policy });
  return evidence === null ? null : { ...evidence, readRels: [fixture, prices], inForceRels: [policy] };
}
