// The control flow of the vendor host measurement (E10 PR 1, spec 5 steps 2-6): pass after pass from an empty allow list, each pass teaches the hosts the proxy refused, until a plan round gets an answer; then ONE confirming pass with exactly the
// found hosts. `runPass` is the seam: the live pass starts a box (`coai-measure-pass.mjs`), a unit test gives scripted answers. Nothing is published here: the caller writes the file only from an `ok` result.
import { ok } from '../../minigit-bench/lib/result.mjs';
import { measureStep } from './coai-hosts.mjs';

export const MAX_PASSES = 6;
/** The verdicts that mean a reviewer answered the plan round (`not_reviewed` means nobody did). */
export const ANSWERED_VERDICTS = Object.freeze(['proceed', 'revise', 'good_enough']);

const list = hosts => `[${hosts.join(', ')}]`;
const refusedCount = step => step.add.length + step.knownRefused.length + step.outside.length;

/** Progress lines (a pass is a minute of a real vendor session): said BEFORE a pass runs with what it may reach, and AFTER it with its verdict, how many hosts it saw refused and which it added. */
const announce = (say, label, allow) => say(`${label}: allow ${list(allow)}`);
const report = (say, label, step, result) => say(`${label}: verdict ${result.verdict ?? 'none'}, ${refusedCount(step)} refused host${refusedCount(step) === 1 ? '' : 's'}, added ${list(step.add)}`);

const union = (a, b) => [...new Set([...a, ...b])].sort();
export const passed = result => result.answered === true && ANSWERED_VERDICTS.includes(result.verdict);
const stop = (reason, extra = {}) => ({ ok: false, exit: 2, reason, outside: [], ...extra });
const nothingSeen = (step, result) => !result.answered && [step.add, step.knownRefused, step.outside].every(l => l.length === 0);

const outsideStop = step => (step.outside.length > 0 ? stop(`the proxy refused hosts that are not vendor hosts: ${step.outside.join(', ')}; the owner decides`, { outside: step.outside }) : null);
const dnsStop = (step, result) => (nothingSeen(step, result) ? stop('no host was refused and no round was answered: agy may need local name resolution (spec risk 9)') : null);
const spinStop = (step, result) => (!passed(result) && step.add.length === 0 ? stop('a pass added no host and still got no answer: the hosts the measurement can add are used up') : null);

/** What to do after a pass: a reason to stop, or null to go on. */
const stopAfter = (step, result) => outsideStop(step) ?? dnsStop(step, result) ?? spinStop(step, result);

/** Why the confirming pass does not count, or null. A refused host already known (held back, or not needed by the answering pass) is not new. */
function confirmProblem(step, result, knownRefused) {
  const fresh = [...step.add.filter(h => !knownRefused.includes(h)), ...step.outside];
  if (fresh.length > 0) return `new hosts: ${fresh.join(', ')}`;
  return passed(result) ? null : `verdict: ${result.verdict ?? 'none'}`;
}

/** The confirming pass: exactly `hosts`, must pass with nothing new. -> `ok({ hosts, knownRefused, passes, model })` or a stop. */
async function confirm({ runPass, say, hosts, knownRefused, passes }) {
  const label = `confirming pass ${passes + 1}`;
  announce(say, label, hosts);
  const r = await runPass({ allow: hosts, k: passes + 1, confirming: true });
  if (!r.ok) return stop(`the confirming pass could not run: ${r.reason}`);
  const step = measureStep({ lines: r.value.lines, allow: hosts });
  report(say, label, step, r.value);
  const problem = confirmProblem(step, r.value, knownRefused);
  if (problem !== null) return stop(`the confirming pass did not pass with exactly the found hosts (${problem})`, { outside: step.outside });
  return ok({ hosts, knownRefused: union(knownRefused, step.knownRefused), passes: passes + 1, model: r.value.model ?? 'unknown' });
}

const finished = (allow, known) => (allow.length > 0 ? { done: { hosts: allow, known } } : { stop: stop('a round was answered with an empty allow list: there is no host list to publish') });

/** One pass of the search: -> `{ next: { allow, known } }`, `{ done: { hosts, known } }` or `{ stop }`. */
async function search({ runPass, say, allow, known, k }) {
  announce(say, `pass ${k}`, allow);
  const r = await runPass({ allow, k, confirming: false });
  if (!r.ok) return { stop: stop(`pass ${k} could not run: ${r.reason}`) };
  const step = measureStep({ lines: r.value.lines, allow });
  report(say, `pass ${k}`, step, r.value);
  const knownNow = union(known, step.knownRefused);
  const why = stopAfter(step, r.value);
  if (why !== null) return { stop: why };
  // A candidate refused in the pass that answered was not needed: it stays refused, as a known host.
  return passed(r.value) ? finished(allow, union(knownNow, step.add)) : { next: { allow: union(allow, step.add), known: knownNow } };
}

/** The whole measurement; `say` gets the progress lines (default: none). -> `ok({ hosts, knownRefused, passes, model })` or `{ ok: false, exit: 2, reason, outside }`. */
export async function measureHosts({ runPass, maxPasses = MAX_PASSES, say = () => {} }) {
  let state = { allow: [], known: [] };
  for (let k = 1; k <= maxPasses; k += 1) {
    const step = await search({ runPass, say, ...state, k });
    if (step.stop) return step.stop;
    if (step.done) return confirm({ runPass, say, hosts: step.done.hosts, knownRefused: step.done.known, passes: k });
    state = step.next;
  }
  return stop(`no round was answered in ${maxPasses} passes`);
}
