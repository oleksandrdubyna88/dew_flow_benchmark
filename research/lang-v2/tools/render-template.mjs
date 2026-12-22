// The template of the report (F3.S3, PR 13, item 4): prose with two kinds of placeholder, `{{block:<name>}}` (computed from the data file) and `{{quote:<name>}}` (a quotation of the parent plan, read into the data file at extraction). The template holds no digit
// outside a placeholder and a heading's number; the threats are named `threat T<n>` and the cost checks `cost check T<n>`, so the two families are never one word and a bare T-number fails. An unknown placeholder fails and lists the legal ones. Pure.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';

const PLACEHOLDER = /\{\{(block|quote):([^}]+)\}\}/g;
const HEADING_NUMBER = /^(#{1,6})\s+\d+(\.\d+)*\.?(?=\s)/;
const ALLOWED_FORMS = /\b(threat T\d+|cost check T[1-5])\b/gi;
const BARE_T = /\bT\d+\b/;
const DIGIT = /\d/;

/** The template without its placeholders, its headings' numbers and the two allowed T-forms (what is left must hold no digit). */
const prose = line => line.replace(PLACEHOLDER, '').replace(HEADING_NUMBER, '$1').replace(ALLOWED_FORMS, '');

/** The sentences for the lines of the template that hold a digit outside the allowed places; a bare T-number is named as such. */
export function templateProblems(template) {
  return template.split('\n').flatMap((line, i) => {
    const left = prose(line);
    if (BARE_T.test(left)) return [`template line ${i + 1}: a bare T-number; write "threat T<n>" for a threat and "cost check T<n>" for a cost check: ${line.trim()}`];
    return DIGIT.test(left) ? [`template line ${i + 1}: a digit outside a placeholder (the report holds no typed number): ${line.trim()}`] : [];
  });
}

/** The placeholders of a template: `[{ kind, name, text }]`. */
export const placeholdersOf = template => [...template.matchAll(PLACEHOLDER)].map(m => ({ kind: m[1], name: m[2].trim(), text: m[0] }));

/**
 * The template with each placeholder replaced by `resolve(kind, name)` (`ok(text)` | `fail`). -> `ok(text)` | `fail` naming the first problem: a digit in the prose, or a placeholder that does not resolve.
 */
export function fillTemplate({ template, resolve }) {
  const problems = templateProblems(template);
  if (problems.length > 0) return fail(problems.join('\n'));
  const found = placeholdersOf(template).map(p => ({ ...p, got: resolve(p.kind, p.name) }));
  const bad = found.find(p => !p.got.ok);
  if (bad !== undefined) return fail(`${bad.text}: ${bad.got.reason}`);
  const byText = new Map(found.map(p => [p.text, p.got.value]));
  return ok(template.replace(PLACEHOLDER, text => byText.get(text)));
}
