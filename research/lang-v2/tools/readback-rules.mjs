// The read-back's rules in the registered `pilot-rules.json` (section `readback`), read at the tag and checked as the GO table's rows are (F3.S2, PR 7; stories document section 3, condition 1): the eight fields the tool compares must each be in the
// file by their exact name with their stored and compared-with words, and nothing the tool does not compare may be there; `row`, `difference`, `missingField`, `lines` and `gate` must be stated. What the file leaves open is a refusal.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { FIELDS } from './readback-fields.mjs';
import { RULES_FILE, registeredRulesBytes } from './pilot-rules.mjs';

const isText = v => typeof v === 'string' && v.trim() !== '';
const SECTION_TEXTS = Object.freeze(['pairs', 'difference', 'missingField', 'lines', 'gate']);

/** The sentences for the fields the file lists against the fields the tool compares. */
function fieldProblems(listed) {
  const names = FIELDS.map(f => f.field);
  return [
    ...names.filter(n => !listed.some(f => f?.field === n)).map(n => `readback.fields does not hold "${n}"`),
    ...listed.filter(f => !names.includes(f?.field)).map(f => `readback.fields holds "${f?.field}", which the tool does not compare`),
    ...listed.filter(f => !isText(f?.stored) || !isText(f?.comparedWith)).map(f => `readback.fields "${f?.field}" has no stored or comparedWith words`),
  ];
}

/** The sentences for the words of the section itself: the row, the texts and the word of a difference. */
const sectionProblems = section => [
  [section.row === 'G-1', `readback.row is ${JSON.stringify(section.row)}, the tool implements G-1`], [section.difference === 'refuted', `readback.difference is ${JSON.stringify(section.difference)}, the tool implements refuted`],
  ...SECTION_TEXTS.map(k => [isText(section[k]), `readback.${k} is missing or empty`]),
].filter(([good]) => !good).map(([, why]) => why);

/** The sentences for what the file leaves open, or says in a way the tool does not compare. */
export const readbackRulesProblems = section => (section === null || typeof section !== 'object' ? ['the readback section is missing'] : [...sectionProblems(section), ...fieldProblems(Array.isArray(section.fields) ? section.fields : [])]);

/** The read-back's rules from the tag: `ok({ rules, bytes })` | `fail`. */
export async function loadReadbackRules(reader, expected) {
  const bytes = await registeredRulesBytes(reader, expected);
  const json = bytes.ok ? await reader.json(RULES_FILE) : bytes;
  if (!json.ok) return json;
  const problems = readbackRulesProblems(json.value.readback);
  return problems.length === 0 ? ok({ rules: json.value.readback, bytes: bytes.value }) : fail(`${RULES_FILE} at the tag leaves open what the read-back needs, so the tool refuses and applies no default: ${problems.join('; ')}`);
}
