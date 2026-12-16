// What an extraction does to every value before it is written (F3.S3, PR 13; D41, v1's `tidyPath`): the home is written as `~`, and a value that is a case id or the shape of a token is a refusal naming the session. The data file is built from counts
// and names, never from a case, so this is the check that it stayed so. Pure.
const TOKEN = /sk-[a-z]{2,10}-[A-Za-z0-9_-]{6,}/;
const SHORT_ID = 6;

const isObject = x => x !== null && typeof x === 'object';

/** Every string of a value (keys and values), depth first. */
export function stringsOf(value) {
  if (typeof value === 'string') return [value];
  if (!isObject(value)) return [];
  return Array.isArray(value) ? value.flatMap(stringsOf) : Object.entries(value).flatMap(([k, v]) => [k, ...stringsOf(v)]);
}

const escaped = text => text.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
const trimmed = home => (typeof home === 'string' ? home.replace(/\/+$/, '') : '');

/** The pattern of a home folder as a path: not preceded by a name character and not followed by one (a separator, a space, a quote or the end), so `/home/ab` is not `/home/a`; null when the home is empty or the root. */
const homePattern = home => (trimmed(home) === '' ? null : new RegExp(`(?<![\\w.~-])${escaped(trimmed(home))}(?![\\w.-])`, 'g'));

const tidyText = (text, home) => {
  const pattern = homePattern(home);
  return pattern === null ? text : text.replaceAll(pattern, '~');
};

/** The value with `home` written as `~` in every string (and every key). */
export function tidy(value, home) {
  if (typeof value === 'string') return tidyText(value, home);
  if (!isObject(value)) return value;
  return Array.isArray(value) ? value.map(v => tidy(v, home)) : Object.fromEntries(Object.entries(value).map(([k, v]) => [tidyText(k, home), tidy(v, home)]));
}

/** The test of a string against the case ids: an exact match through the Set, and a substring match against the long ids, listed once per call. */
export function isIdIn(ids) {
  const exact = ids instanceof Set ? ids : new Set(ids);
  const long = [...exact].filter(id => id.length >= SHORT_ID);
  return text => exact.has(text) || long.some(id => text.includes(id));
}

/** The sentence refusing the strings of `value` that hold a token or a case id of `ids`, or null. `who` names what the value belongs to. */
export function leakProblem({ value, ids, who }) {
  const strings = stringsOf(value);
  if (strings.some(s => TOKEN.test(s))) return `${who}: a value has the shape of a token (sk-...): the data file keeps no token`;
  return strings.some(isIdIn(ids)) ? `${who}: a value is a case id: the data file keeps counts, never a case` : null;
}

/** The ids of every case a record holds (the cases of `explore` and the list of the held-out defects). */
export function caseIdsOf(record) {
  const cases = record.explore?.cases?.known === true ? record.explore.cases.value.map(c => c.id) : [];
  const defects = record.quality?.heldout?.known === true ? (record.quality.heldout.value.defects?.cases ?? []) : [];
  return [...cases, ...defects].filter(id => typeof id === 'string');
}
