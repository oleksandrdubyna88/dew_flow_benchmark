// The registry of published material (plan research/PLAN_lang_comparison_v2_publication.md, §5): `spikes/lang-explore/inputs/published.json` names the private files the owner decided to make public, each by its place in the task repository and by the
// sha256 of its bytes. This module is the ONE parser of that file, read by `leakcheck` and by the push check alike (a second reader would be a second opinion about what is public). It is pure: text in, `ok(registry)` or a
// refusal out. A refusal names the registry's path and the entry by its number, never a value. It lives in the bench's library because the push check reads the same registry and the bench never imports the engine; the explore spike imports it through `lang-explore/lib/leak-published.mjs`. The reading at `origin/main` is `leak-published-read.mjs` (explore) or `push-published.mjs` (the push check); the verification against the private copies is `leak-published-verify.mjs`.
//
// Shape (every other key, and every other word in `pushExempt`, is a refusal): `{ schema: 1, decision: { by, on }, files: [{ task, kind, source, public, sha256, pushExempt? }] }`. Only two kinds of file can ever be made public:
// `reference` (a file under `refs-NN/`) and `trap-table` (exactly `heldout-NN/manifest.json`), so a registry, however wrong or hostile, can never exempt a case, a witness, a generator or an oracle file.
import { createHash } from 'node:crypto';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';

/** Where the registry is in the bench repository (read at `origin/main`, never from the working tree). */
export const PUBLISHED_PATH = 'spikes/lang-explore/inputs/published.json';
export const KINDS = Object.freeze(['reference', 'trap-table']);
/** The checks of the push check a registered file may be exempt from, at its exact path and bytes; `secrets` is never one of them. */
export const PUSH_EXEMPT_WORDS = Object.freeze(['run-base-text', 'family-names', 'leakcheck']);
export const TRAP_TABLE_SOURCE = 'manifest.json';

const TOP_KEYS = Object.freeze(['schema', 'decision', 'files']);
const DECISION_KEYS = Object.freeze(['by', 'on']);
const ENTRY_KEYS = Object.freeze(['task', 'kind', 'source', 'public', 'sha256', 'pushExempt']);
const REQUIRED_KEYS = Object.freeze(['task', 'kind', 'source', 'public', 'sha256']);
const SEGMENT = /^[A-Za-z0-9._@+-]+$/;
const PATH_MAX = 240;
const HASH = /^[0-9a-f]{64}$/;
const TASK = /^\d{2}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const REFERENCE_PLACE = /^tasks\/(\d{2})-([A-Za-z0-9._@+-]+)\/reference\/(.+)$/;
const TRAP_TABLE_PLACE = /^tasks\/(\d{2})-([A-Za-z0-9._@+-]+)\/trap-table\.json$/;

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The sha256 of bytes, as 64 lower-case hex digits. */
export const sha256Of = bytes => createHash('sha256').update(bytes).digest('hex');

/** The sentence of a refusal of the registry as a whole. */
const refusal = problem => fail(`the published registry (${PUBLISHED_PATH}) is refused: ${problem}`);

/** The sentence of a refusal of one entry, named by its number (1-based): never a value. */
export const entryRefusal = (n, problem) => refusal(`entry ${n}: ${problem}`);

const safeSegment = segment => SEGMENT.test(segment) && segment !== '.' && segment !== '..';

/** True when `value` is a relative path of safe segments joined by `/`: no empty segment, no `.` or `..`, at most 240 characters. */
export const isSafePath = value => typeof value === 'string' && value.length > 0 && value.length <= PATH_MAX && value.split('/').every(safeSegment);

const unknownKey = (object, allowed) => Object.keys(object).find(k => !allowed.includes(k));

/** The sentence of the first rule of a table `[[isBad, sentence]]` that `value` breaks, or null. The tables below are the registry's shape, one row per rule, in the order the rules are told. */
const firstProblem = (rules, value) => rules.find(([isBad]) => isBad(value))?.[1] ?? null;

const placeRegex = entry => (entry.kind === 'reference' ? REFERENCE_PLACE : TRAP_TABLE_PLACE);
const wrongSource = (entry, match) => entry.kind === 'reference' && match[3] !== entry.source;

/** The slug and the shape of an entry's public place, or null when `public` is not the place its kind and task require. */
function placeOf(entry) {
  const match = placeRegex(entry).exec(entry.public);
  if (match === null || match[1] !== entry.task) return null;
  return wrongSource(entry, match) ? null : { slug: match[2] };
}

const FIELD_RULES = [
  [e => !TASK.test(e.task ?? ''), 'task must be two digits'],
  [e => !KINDS.includes(e.kind), `kind must be one of ${KINDS.join(', ')}`],
  [e => !isSafePath(e.source), 'source is not a relative path of safe segments'],
  [e => !isSafePath(e.public), 'public is not a relative path of safe segments'],
  [e => !HASH.test(e.sha256 ?? ''), 'sha256 must be 64 lower-case hex digits'],
  [e => e.kind === 'trap-table' && e.source !== TRAP_TABLE_SOURCE, `a trap-table entry's source must be exactly ${TRAP_TABLE_SOURCE}`],
  [e => placeOf(e) === null, 'public is not the place of this task and kind (tasks/<NN>-<slug>/reference/<source> or tasks/<NN>-<slug>/trap-table.json)'],
];

const PUSH_EXEMPT_RULES = [
  [list => !Array.isArray(list), 'pushExempt must be a list'],
  [list => list.some(w => !PUSH_EXEMPT_WORDS.includes(w)), `pushExempt may hold only ${PUSH_EXEMPT_WORDS.join(', ')}`],
  [list => new Set(list).size !== list.length, 'pushExempt holds a word twice'],
];

/** The sentence about `pushExempt`, or null: a list without repeats of the legal words only (`secrets`, and any other word, are refused). */
const pushExemptProblem = list => (list === undefined ? null : firstProblem(PUSH_EXEMPT_RULES, list));

/** The sentence of the first thing wrong in one entry, or null. */
function entryProblem(entry) {
  if (!isObject(entry)) return 'it is not an object';
  if (unknownKey(entry, ENTRY_KEYS) !== undefined) return `it has a key that is not one of ${ENTRY_KEYS.join(', ')}`;
  const missing = REQUIRED_KEYS.find(k => entry[k] === undefined);
  if (missing !== undefined) return `the key ${missing} is missing`;
  return firstProblem(FIELD_RULES, entry) ?? pushExemptProblem(entry.pushExempt);
}

/** The entry (as a plain value) the rest of the check works with. */
const normalised = (entry, i) => Object.freeze({ n: i + 1, task: entry.task, kind: entry.kind, source: entry.source, public: entry.public, sha256: entry.sha256, pushExempt: Object.freeze([...(entry.pushExempt ?? [])]) });

/** The number of the second entry that repeats a public path or a (task, kind, source), or null. */
function repeatedAt(files) {
  const seen = { public: new Set(), key: new Set() };
  const at = files.findIndex(f => {
    const key = `${f.task}\0${f.kind}\0${f.source}`;
    const twice = seen.public.has(f.public) || seen.key.has(key);
    seen.public.add(f.public);
    seen.key.add(key);
    return twice;
  });
  return at === -1 ? null : at + 1;
}

/** The first entry problem as `[number, sentence]`, or null. */
function firstEntryProblem(files) {
  for (const [i, entry] of files.entries()) {
    const problem = entryProblem(entry);
    if (problem !== null) return [i + 1, problem];
  }
  return null;
}

const decisionBad = decision => !isObject(decision) || unknownKey(decision, DECISION_KEYS) !== undefined || typeof decision.by !== 'string' || !DATE.test(decision.on ?? '');

const TOP_RULES = [
  [r => !isObject(r), 'it is not a JSON object'],
  [r => unknownKey(r, TOP_KEYS) !== undefined, `it has a key that is not one of ${TOP_KEYS.join(', ')}`],
  [r => r.schema !== 1, 'schema must be 1'],
  [r => decisionBad(r.decision), 'decision must be { by, on } with a date'],
  [r => !Array.isArray(r.files), 'files must be a list'],
];

/** The refusal of the first thing wrong in the shape of the registry or of one entry, or null. */
function shapeRefusal(registry) {
  const top = firstProblem(TOP_RULES, registry);
  if (top !== null) return refusal(top);
  const bad = firstEntryProblem(registry.files);
  return bad === null ? null : entryRefusal(bad[0], bad[1]);
}

const parsedJson = text => { try { return JSON.parse(text); } catch { return undefined; } };

/**
 * The registry of `text`: `ok({ decision, files: [entry] })` | a refusal that names the registry's path and the entry's number. `files` holds the entries as `{ n, task, kind, source, public, sha256, pushExempt }` (`n` is the entry's
 * number in the file, `pushExempt` a list, empty when the entry has none).
 */
export function parsePublished(text) {
  const registry = parsedJson(text);
  if (registry === undefined) return refusal('it is not JSON');
  const refused = shapeRefusal(registry);
  if (refused !== null) return refused;
  const files = registry.files.map(normalised);
  const repeat = repeatedAt(files);
  return repeat === null ? ok({ decision: registry.decision, files }) : entryRefusal(repeat, 'its public path, or its (task, kind, source), is already in an earlier entry');
}

/** The task's folder name in the task repository as an entry's public path names it (`04-rule-api` in `tasks/04-rule-api/...`); the verification compares it with the pins' own folder name. */
export const folderOf = entry => `${entry.task}-${placeOf(entry)?.slug}`;
