// The spread of the recorded A/A of the other stack, read from the GO table's row G-19 (F3.S3, fix/lang-v2-report-blinding-limit, plan gate findings 0 and 1): the row holds one text, `<stack>: a <rid>: ...; b <rid>: ...; spread wall 1.10x, cost 1.01x, ... | <stack>: ...`, written
// by `pilot-g19.mjs`. The extraction reads the wall and cost spread of each stack here, once, into numbers, so the render formats values and never reads prose: a row that is present and does not read is a refusal naming the row, and only a twin the row itself records as missing
// (no session, no data, a figure shown as a dash) is a value that is not recorded (`null`). Pure.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { STACK_IDS } from './record-constants.mjs';

const WORDS = Object.freeze(['wall', 'cost']);
const NOT_RECORDED = Object.freeze({ wall: null, cost: null });

/** The part of the row that one stack wrote (the stacks are joined by " | "), or undefined: the row names its stack at the start of the part. */
const partOf = ({ text, stack }) => text.split(' | ').find(part => new RegExp(`(?:^|[\\s;])${stack}: `).test(part));

/** The spread of one word in a part: a number (`1.22x`), `null` for a dash, `undefined` when the part holds no such spread. */
function spreadOf({ part, word }) {
  const found = new RegExp(`spread\\b[^|]*?\\b${word} (?:(\\d+(?:\\.\\d+)?)x|—)`).exec(part);
  if (found === null) return undefined;
  return found[1] === undefined ? null : Number(found[1]);
}

/** Does the row say that a stack's twin is missing: its part ends `recorded as missing: twin <a|b>`. */
const twinMissing = part => /recorded as missing: twin [ab]/.test(part);

/** Does the row say that the whole recorded A/A of a stack has no session (the text names it before the stacks' parts). */
const stackMissing = ({ text, stack }) => text.includes(`recorded as missing: the recorded A/A (${stack}) has no session`);

/** The spread of a stack's part: `ok({ wall, cost })` when the part holds both, `ok(NOT_RECORDED)` when it records a twin as missing, else `fail(why)`. */
function partSpread({ part, stack }) {
  const [wall, cost] = WORDS.map(word => spreadOf({ part, word }));
  if (wall !== undefined && cost !== undefined) return ok({ wall, cost });
  return twinMissing(part) ? ok(NOT_RECORDED) : fail(`the part of ${stack} holds no "spread wall ..., cost ..." and does not record a twin as missing`);
}

/** One stack's spread: `ok({ wall, cost })` | `fail(why)`; a stack with no part is not recorded only when the row says its recorded A/A has no session. */
function stackSpread({ text, stack }) {
  const part = partOf({ text, stack });
  if (part !== undefined) return partSpread({ part, stack });
  return stackMissing({ text, stack }) ? ok(NOT_RECORDED) : fail(`the row has no part for ${stack}`);
}

const refuse = why => fail(`row G-19 of the GO table is present and cannot be read (${why}): the recorded A/A's spread has no source`);

/** The spreads of all the stacks: `ok({ <stack>: { wall, cost } })` | `fail(why)` of the first stack that does not read. */
function perStackOf(text) {
  const found = STACK_IDS.map(stack => [stack, stackSpread({ text, stack })]);
  const bad = found.find(([, spread]) => !spread.ok);
  return bad === undefined ? ok(Object.fromEntries(found.map(([stack, spread]) => [stack, spread.value]))) : fail(bad[1].reason);
}

/**
 * The row G-19's observed text as values: `ok({ perStack: { <stack>: { wall, cost } }, text })` | `fail` naming the row. `text` is the row as it stands (the tokens' line prints it); a spread the row shows as a dash, or a twin it records as missing, is `null`.
 */
export function g19Of(observed) {
  if (typeof observed !== 'string') return refuse('its observed value is not a text');
  const perStack = perStackOf(observed);
  return perStack.ok ? ok({ perStack: perStack.value, text: observed }) : refuse(perStack.reason);
}
