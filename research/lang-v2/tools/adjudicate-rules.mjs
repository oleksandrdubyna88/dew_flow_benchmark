// The registered rules of the blind adjudication, as the tool reads them (F3.S3, PR 12; stories document section 3, condition 1): `adjudication-rules.json` at the TAG's commit, never the working tree. The tool decides nothing of its own: a rule the file does not
// hold is a refusal naming it. The file gives the ordered mask list (v1's rules, held to the blob id it names, then its own added rules) and the rule ids the steps below implement. Errors are values: `ok(rules)` | `fail(sentence)`.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { maskRules } from '../../../spikes/minigit-bench/lib/adjudicate-mask.mjs';
import { TOOL_ROOT, blobIdOf, sha256Of } from './boundary.mjs';

export const RULES_FILE = 'spikes/lang-explore/inputs/prereg/adjudication-rules.json';
/** The registered manifest at the tag: its `identities.adjudicationRules` is the sha256 of the rule file. */
export const MANIFEST_FILE = 'spikes/lang-explore/inputs/prereg/manifest.json';
const SHA256 = /^[0-9a-f]{64}$/;
/** The one v1 file the tool imports its masks from: the rule file must name exactly it. */
export const V1_MASK_FILE = 'spikes/minigit-bench/lib/adjudicate-mask.mjs';
/** The rules of the file that a step implements; one the file lacks is a refusal. */
export const RULE_IDS = Object.freeze(['packets-sessions', 'packets-cases', 'packets-evidence', 'packets-build-failed', 'masks-order', 'memory-cause', 'step-one', 'step-two', 'exclusion', 'revised-verdict', 'harness-class']);
const BLOB = /^[0-9a-f]{40}$/;

const isText = x => typeof x === 'string' && x !== '';
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);

/** The sentences for the rules of the brief that the file lacks, or whose text is empty. */
const missingRules = file => {
  const held = new Map((Array.isArray(file.rules) ? file.rules : []).map(r => [r?.id, r?.text]));
  return RULE_IDS.filter(id => !isText(held.get(id))).map(id => `the file holds no rule ${id}: a rule the registered file does not hold is a refusal`);
};

const v1Named = v1 => isObject(v1) && v1.file === V1_MASK_FILE && BLOB.test(v1.blob ?? '');

/** v1's mask file as the tool imports it must be the blob the file names. */
function v1Problems(masks) {
  const v1 = masks?.v1;
  if (!v1Named(v1)) return [`masks.v1: the file names ${V1_MASK_FILE} and its blob id, as the tool imports it`];
  const bytes = readFileSync(path.join(TOOL_ROOT, V1_MASK_FILE));
  return blobIdOf(bytes) === v1.blob ? [] : [`masks.v1.blob: the v1 mask file at the checkout is blob ${blobIdOf(bytes)}, not that id (${v1.blob}): a v1 file whose blob is not the registered id is a refusal`];
}

const wellFormed = rule => isObject(rule) && [rule.name, rule.pattern].every(isText) && typeof rule.replacement === 'string' && typeof rule.flags === 'string';

/** One added rule compiled: `ok({ name, replacement, regexp })` | `fail`. */
function compiled(rule) {
  if (!wellFormed(rule)) return fail('an added mask rule has a name, a replacement, a pattern and flags');
  try { return ok({ name: rule.name, replacement: rule.replacement, regexp: new RegExp(rule.pattern, rule.flags) }); } catch { return fail(`masks.added rule ${rule.name} is no pattern`); }
}

/** The added rules, in the file's order: `ok([rule])` | the first `fail`. */
function addedOf(masks) {
  if (!Array.isArray(masks?.added)) return fail('masks.added is not a list: the file holds the rules the tool adds after v1\'s');
  const rules = masks.added.map(compiled);
  return rules.find(r => !r.ok) ?? ok(rules.map(r => r.value));
}

/** The first sentence the file's shape gives, or null. */
function shapeProblem(file) {
  if (!isObject(file)) return 'the rule file is not an object';
  return [...missingRules(file), ...v1Problems(file.masks), ...(isText(file.conditionFive) ? [] : ['conditionFive: the sentence of condition 5 is missing'])][0] ?? null;
}

/** The parsed file: `ok(object)` | `fail` naming the file when it is not JSON. */
function parsed(text) {
  try { return ok(JSON.parse(text)); } catch (e) { return fail(`${RULES_FILE} at the tag is not JSON (${e.message})`); }
}

/** The rules of a parsed file: `ok({ conditionFive, added, maskList })` | `fail`. */
function rulesOf(file) {
  const problem = shapeProblem(file);
  if (problem !== null) return fail(problem);
  const added = addedOf(file.masks);
  if (!added.ok) return added;
  const maskList = [...maskRules, ...added.value].map(({ name, replacement }) => ({ name, replacement }));
  return ok({ conditionFive: file.conditionFive, added: added.value, maskList });
}

/** The sentence refusing a rule file whose sha256 is not the one the registered manifest names for it, or null. */
function registeredProblem({ held, manifest }) {
  const registered = manifest?.identities?.adjudicationRules;
  if (!SHA256.test(registered ?? '')) return `${MANIFEST_FILE} at the tag names no sha256 for the rule file (identities.adjudicationRules): the rules are bound to the registered content`;
  return held === registered ? null : `${RULES_FILE} at the tag has sha256 ${held}, not the ${registered} that ${MANIFEST_FILE} registers: the tool applies the registered rules only`;
}

/** The text of the rule file at the tag, held to the manifest's sha256: `ok(text)` | `fail`. */
async function boundText(reader) {
  const [text, manifest] = [await reader.text(RULES_FILE), await reader.json(MANIFEST_FILE)];
  if (!text.ok) return text;
  if (!manifest.ok) return manifest;
  const problem = registeredProblem({ held: sha256Of(text.value), manifest: manifest.value });
  return problem === null ? text : fail(problem);
}

/** The registered rules at the tag: `ok({ file, sha256, conditionFive, added, maskList })` | `fail`. `reader` is the tag's reader (`tag-read.mjs`). The file's sha256 must be the one of the registered manifest at the same tag. */
export async function loadRules(reader) {
  const text = await boundText(reader);
  const file = text.ok ? parsed(text.value) : text;
  const rules = file.ok ? rulesOf(file.value) : file;
  return rules.ok ? ok({ file: RULES_FILE, sha256: sha256Of(text.value), ...rules.value }) : rules;
}
