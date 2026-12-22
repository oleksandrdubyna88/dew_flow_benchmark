// What a session's stored files say of its two boxes and its `run.sh` (F3.S3, PR 13, item 2; the parent's Definition of Done; D35, D38): the culture (`LANG` and `LC_ALL`) of the agent box (`stage-facts.json`, `agent.culture`) and of the scoring box (the
// completed passes' `box`), and the sha256 of the scored tree's `run.sh` with the harness's own `restored` fact (`score/build.json`, `runSh`). Read only; a file that cannot be read is a refusal naming the session and the fact, never a default.
// Whether the file was the frozen one is decided by `frozenOf`: its sha256 equals the hash the harness registered in the series' `inputs.json` (`templateHashes`, key `<stack>/<kind>/run.sh`).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';

/** A stored JSON file: `ok(value)` | `fail` naming the session and the file (a file that cannot be read or parsed is never an absent fact). `rel` is the file's name for the sentence. */
const jsonOf = ({ file, rid, rel }) => {
  try { return ok(JSON.parse(readFileSync(file, 'utf8'))); } catch { return fail(`${rid}: ${rel} cannot be read as JSON`); }
};
const isText = x => typeof x === 'string' && x !== '';
const cultureOf = box => (box?.known === true && isText(box.LANG) && isText(box.LC_ALL) ? { LANG: box.LANG, LC_ALL: box.LC_ALL } : null);

/** The sentence refusing the cultures of the completed passes (one lacks it, or two differ), or null. */
function passesProblem({ found, rid }) {
  if (found.includes(null)) return `${rid}: a completed pass stores no culture of the scoring box (score/passes/*, box.LANG and box.LC_ALL)`;
  const same = found.every(c => c.LANG === found[0].LANG && c.LC_ALL === found[0].LC_ALL);
  return same ? null : `${rid}: the passes of the session stored different cultures of the scoring box`;
}

/** The scoring box's culture from the completed passes (`completedPassesOf`, read once by the caller): `ok({ known: true, LANG, LC_ALL })`, `ok({ known: false, why })` for a session with no completed pass, or a `fail` when a pass lacks it or two passes differ. */
export function scoringCulture({ passes, rid }) {
  if (passes.length === 0) return ok({ known: false, why: 'the session has no completed pass' });
  const found = passes.map(p => cultureOf(p.body.box));
  const bad = passesProblem({ found, rid });
  return bad === null ? ok({ known: true, ...found[0] }) : fail(bad);
}

/** The agent box's culture: `ok({ known: true, LANG, LC_ALL })` | `fail`. */
export function agentCulture({ dir, rid }) {
  const stored = jsonOf({ file: path.join(dir, 'stage-facts.json'), rid, rel: 'stage-facts.json' });
  if (!stored.ok) return stored;
  const found = cultureOf(stored.value?.agent?.culture);
  return found === null ? fail(`${rid}: stage-facts.json stores no culture of the agent box (agent.culture)`) : ok({ known: true, ...found });
}

/** The `run.sh` fact of a build record's value: `{ sha256, restored }` when it is stored whole, else null. */
const runShFact = build => {
  const fact = build?.runSh;
  return fact?.known === true && isText(fact.sha256) && typeof fact.restored === 'boolean' ? { sha256: fact.sha256, restored: fact.restored } : null;
};

/** The `run.sh` fact of the build record: `ok({ sha256, restored })` | `fail`. */
export function runShOf({ dir, rid }) {
  const build = jsonOf({ file: path.join(dir, 'score', 'build.json'), rid, rel: 'score/build.json' });
  if (!build.ok) return build;
  const fact = runShFact(build.value);
  return fact === null ? fail(`${rid}: score/build.json stores no run.sh fact (runSh: the sha256 and whether the restore put it back)`) : ok(fact);
}

/** The two culture facts and the `run.sh` fact of a session (`passes` are its completed passes, read once): `ok({ culture: { agentBox, scoringBox }, runSh })` | the first `fail`. */
export function sessionFacts({ series, rid, passes }) {
  const dir = path.join(series, 's', rid);
  const [agent, scoring, runSh] = [agentCulture({ dir, rid }), scoringCulture({ passes, rid }), runShOf({ dir, rid })];
  const bad = [agent, scoring, runSh].find(r => !r.ok);
  return bad ?? ok({ culture: { agentBox: agent.value, scoringBox: scoring.value }, runSh: runSh.value });
}

/** Does a session hold the culture of the registered locale in both boxes? A scoring box that is not known never holds. */
export const holdsCulture = ({ culture, locale }) => [culture.agentBox, culture.scoringBox].every(b => b.known === true && b.LANG === locale && b.LC_ALL === locale);

/** The key of the registered hash of a frozen file: `<stack>/<kind>/run.sh`, as the series' `inputs.json` stores it (`templateHashes`). */
export const runShKey = ({ stack, kind }) => `${stack}/${kind}/run.sh`;

/**
 * `ok({ <rid>: boolean })` | `fail` naming the cell: a session's `run.sh` was the frozen file when its sha256 equals the hash the harness registered for its (stack, kind) cell (`inputs.json`, `templateHashes`). A cell with no registered hash is a
 * refusal; the sessions of a cell never vote (a hash all of them share is still not the frozen one when it differs from the registered one).
 */
export function frozenOf({ sessions, hashes }) {
  const lacking = sessions.map(runShKey).find(key => !isText(hashes[key]));
  if (lacking !== undefined) return fail(`inputs.json templateHashes has no entry for ${lacking}: the frozen run.sh of that cell cannot be told`);
  return ok(Object.fromEntries(sessions.map(s => [s.rid, s.runSh.sha256 === hashes[runShKey(s)]])));
}

const isMap = x => x !== null && typeof x === 'object' && !Array.isArray(x);

/** The registered hashes of the frozen files, as the series' `inputs.json` stores them: `ok({ '<stack>/<kind>/<file>': sha256 })` | `fail`. */
export function templateHashesOf(series) {
  const stored = jsonOf({ file: path.join(series, 'inputs.json'), rid: 'the series', rel: 'inputs.json' });
  if (!stored.ok) return fail('inputs.json cannot be read as JSON');
  return isMap(stored.value?.templateHashes) ? ok(stored.value.templateHashes) : fail('inputs.json stores no templateHashes: the registered hash of the frozen run.sh is not known');
}
