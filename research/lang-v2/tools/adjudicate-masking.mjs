// The masking of a packet's texts (F3.S3, PR 12; rule `masks-order`): v1's own functions, unchanged (`maskText`, `maskStderr`, `maskExit` of `spikes/minigit-bench/lib/adjudicate-mask.mjs`, held to the blob the rule file names), then the added rules of the
// registered file in the file's order. The tool has no mask of its own: with no added rule in the file only v1's run. The literals v1 passes (the cell, the session id, the arm, the stack) are the session's rid, arm and stack here. Pure.
import { maskExit, maskStderr, maskText } from '../../../spikes/minigit-bench/lib/adjudicate-mask.mjs';

/** The added rules applied to a text in the file's order. */
const addedApplied = ({ text, added }) => added.reduce((now, rule) => now.replace(rule.regexp, rule.replacement), text);

/** The masks of one session: `{ text(string), stderr(string) }`, v1's function first, then the file's added rules. */
export function maskersOf({ added, literals }) {
  return { text: text => addedApplied({ text: maskText(text, literals), added }), stderr: text => addedApplied({ text: maskStderr(text, literals), added }) };
}

/** The key whose strings are a stderr tail: v1 keeps one plain line of it and replaces anything longer whole. */
export const STDERR_KEY = 'tail';
const EXIT_KEY = 'exit';

const maskedString = ({ value, key, masker }) => (key === STDERR_KEY ? masker.stderr(value) : masker.text(value));
const maskedNumber = ({ value, key }) => (key === EXIT_KEY ? maskExit(value) : value);

function maskedLeaf(args) {
  if (typeof args.value === 'string') return maskedString(args);
  return typeof args.value === 'number' ? maskedNumber(args) : args.value;
}

/** The value with every string masked (the keys are the runner's own and stay): an array and an object are walked, a number is kept but for an exit code, which v1 normalises. */
export function maskedValue({ value, key = '', masker }) {
  if (Array.isArray(value)) return value.map(item => maskedValue({ value: item, key, masker }));
  if (value === null || typeof value !== 'object') return maskedLeaf({ value, key, masker });
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskedValue({ value: v, key: k, masker })]));
}
