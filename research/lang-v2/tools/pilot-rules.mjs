// The registered `pilot-rules.json`, read at the tag's commit, and the check that the tool can apply it as written (F3.S2, PR 7; stories document section 3, condition 1). The file is the contract: a row id the tool does not know, a row
// the file leaves open (a missing field, an empty rule, a mode or a stop rule the tool was not built for) and a rule section that is missing are each a REFUSAL naming the row and the field, never a default. `ROW_SPEC` is what the tool
// implements for each row; the file's own words must say the same, so a row whose rule changed after the tool was written is refused instead of read in a way the file no longer says.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { sha256Of } from './boundary.mjs';

export const RULES_FILE = 'spikes/lang-explore/inputs/prereg/pilot-rules.json';

/** The sha256 of the registered rules file the tool implements (the tag's blob; the manifest's `pilotRules` identity). */
export const IMPLEMENTED_RULES_SHA256 = '568a22905a8db0eb7bbfbf3d941beedbf0c2e4347dbb6cc0a02bda1f9466e350';

/** For each row the tool implements: its `mode` and the kind of its `notExercised` and `stopsWhenRefuted` fields in the file (`false`, `true`, or `text` for a sentence). */
export const ROW_SPEC = Object.freeze({
  'G-1': { mode: 'computed', notExercised: 'false', stops: 'false' }, 'G-2': { mode: 'computed', notExercised: 'false', stops: 'true' }, 'G-3': { mode: 'computed', notExercised: 'false', stops: 'false' },
  'G-4': { mode: 'computed', notExercised: 'text', stops: 'false' }, 'G-5': { mode: 'computed', notExercised: 'false', stops: 'false' }, 'G-6': { mode: 'computed', notExercised: 'false', stops: 'false' },
  'G-7': { mode: 'computed', notExercised: 'false', stops: 'text' }, 'G-8': { mode: 'computed', notExercised: 'false', stops: 'true' }, 'G-9': { mode: 'recorded', notExercised: 'text', stops: 'false' },
  'G-10': { mode: 'by hand', notExercised: 'false', stops: 'false' }, 'G-11': { mode: 'computed', notExercised: 'false', stops: 'false' }, 'G-12': { mode: 'computed', notExercised: 'text', stops: 'true' },
  'G-13': { mode: 'by hand', notExercised: 'false', stops: 'false' }, 'G-14': { mode: 'computed', notExercised: 'false', stops: 'false' }, 'G-16': { mode: 'by hand', notExercised: 'false', stops: 'false' },
  'G-17': { mode: 'computed', notExercised: 'false', stops: 'false' }, 'G-18': { mode: 'computed', notExercised: 'false', stops: 'false' },
});

const GO_FIELDS = Object.freeze(['rowPasses', 'definition', 'noGo', 'stop', 'exit', 'line']);
const ROW_TEXTS = Object.freeze(['askedOf', 'evidence', 'threshold', 'whenMissing']);
const PILOT_FIELDS = Object.freeze(['sessions', 'attempts', 'words', 'explained', 'evidenceRoot', 'sampler', 'quietGap']);

const isText = v => typeof v === 'string' && v.trim() !== '';

/** The kind of a `notExercised` or `stopsWhenRefuted` value: `'false'`, `'true'`, `'text'` (a sentence), or `'open'`. */
const kindOf = v => (v === false ? 'false' : v === true ? 'true' : isText(v) ? 'text' : 'open');

/** The sentences for a row the file leaves open or says in a way the tool does not implement. */
function rowProblems(row) {
  const spec = ROW_SPEC[row.id];
  const open = ROW_TEXTS.filter(k => !isText(row[k])).map(k => `row ${row.id}: ${k} is missing or empty`);
  const kinds = [['notExercised', spec.notExercised], ['stopsWhenRefuted', spec.stops]].filter(([k, want]) => kindOf(row[k]) !== want).map(([k, want]) => `row ${row.id}: ${k} is ${kindOf(row[k])} in the file, the tool implements ${want}`);
  return [...open, ...kinds, ...(row.mode === spec.mode ? [] : [`row ${row.id}: mode is ${JSON.stringify(row.mode)} in the file, the tool implements ${spec.mode}`])];
}

const missingSection = (section, fields, where) => (section === null || typeof section !== 'object' ? [`${where} is missing`] : fields.filter(k => !isText(section[k]) && !Array.isArray(section[k])).map(k => `${where}.${k} is missing or empty`));

/** Every sentence for what the file leaves open, in order; empty when the tool can apply the file as written. */
export function rulesProblems(rules) {
  const rows = Array.isArray(rules?.rows) ? rules.rows : [];
  const unknown = rows.filter(r => ROW_SPEC[r?.id] === undefined).map(r => `row ${r?.id}: the tool does not know this row`);
  const absent = Object.keys(ROW_SPEC).filter(id => !rows.some(r => r?.id === id)).map(id => `row ${id}: the file does not hold it`);
  return [...missingSection(rules?.go, GO_FIELDS, 'go'), ...missingSection(rules?.pilot, PILOT_FIELDS, 'pilot'), ...unknown, ...absent, ...rows.filter(r => ROW_SPEC[r?.id] !== undefined).flatMap(rowProblems)];
}

/** The bytes of the rules file at the tag, bound to the file the tool implements: `ok(Buffer)` | `fail` naming both hashes. `expected` is the seam of a test. */
export async function registeredRulesBytes(reader, expected = IMPLEMENTED_RULES_SHA256) {
  const bytes = await reader.bytes(RULES_FILE);
  if (!bytes.ok) return bytes;
  const actual = sha256Of(bytes.value);
  return actual === expected ? bytes : fail(`${RULES_FILE} at the tag has sha256 ${actual}, the tool implements the file whose sha256 is ${expected}: the consequential values of another file are not the semantics the tool states, so it refuses`);
}

/** The rules from the tag: `ok({ rules, rowOf(id), bytes })` | `fail` naming what the file leaves open. */
export async function loadPilotRules(reader, expected) {
  const bytes = await registeredRulesBytes(reader, expected);
  if (!bytes.ok) return bytes;
  const json = await reader.json(RULES_FILE);
  if (!json.ok) return json;
  const problems = rulesProblems(json.value);
  if (problems.length > 0) return fail(`${RULES_FILE} at the tag leaves open what the tool needs, so the tool refuses and applies no default: ${problems.join('; ')}`);
  return ok({ rules: json.value, rowOf: id => json.value.rows.find(r => r.id === id), bytes: bytes.value });
}
