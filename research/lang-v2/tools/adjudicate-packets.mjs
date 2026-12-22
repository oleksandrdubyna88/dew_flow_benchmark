// The packets of the blind adjudication (F3.S3, PR 12; rules `packets-evidence`, `masks-order` and `memory-cause`). One packet for each case of each data session that failed in at least one completed pass: the blind id, the case, the sentences of the requirement
// ids it cites (from the frozen spec), the evidence of the FIRST failing completed pass as the runner recorded it, and the pattern over the two profiles. Every text is masked (`adjudicate-masking.mjs`). A `memory limit` case shows its cause as `kernel kill` or
// `runtime abort` with the two flags, never the runtime's name. A packet holds nothing of the stack, the arm or the session: the session's rid, arm and stack are masked as literals and the packet's own keys name none. Pure but for the blind ids the seam makes.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { maskedValue, maskersOf } from './adjudicate-masking.mjs';
import { failingCases, isFailed } from './adjudicate-reader.mjs';

const MEMORY_REASON = /memory/i;
/** What the runner records for a runtime that aborted itself, and the two causes the rule names (the runtime's own name is shown only after the reveal). */
const RUNTIME_ABORTS = Object.freeze(['dotnet', 'v8']);
export const CAUSE_WORDS = Object.freeze({ kernelKill: 'kernel kill', runtimeAbort: 'runtime abort' });
/** The memory flags of the runner's record and the words the packet shows them as (the registered words, in this order). */
const MEMORY_FLAGS = Object.freeze([['abortBelowEvidence', 'abort-below-evidence'], ['childAbortLine', 'child-abort-line']]);
const MAX_BLIND_TRIES = 1000;

const memoryRecordOf = c => c?.lifecycle?.memory ?? {};
const isMemoryLimit = c => isFailed(c) && MEMORY_REASON.test(c.reason ?? '');

/** The cause of a memory limit: the runtime's own abort, else the kernel's kill, else none (the harness gives every memory limit one of the two). */
function causeOf(memory) {
  if (RUNTIME_ABORTS.includes(memory.runtimeAbort)) return CAUSE_WORDS.runtimeAbort;
  return memory.oomKill > 0 ? CAUSE_WORDS.kernelKill : null;
}

/** The memory part of a packet: `ok(null)` for a case that is no memory limit, `ok({ cause, flags })`, or a `fail` for a memory limit the registered words do not name. */
function memoryPartOf({ c, rid }) {
  if (!isMemoryLimit(c)) return ok(null);
  const memory = memoryRecordOf(c);
  const cause = causeOf(memory);
  if (cause === null) return fail(`${rid}: a memory limit case is neither a kernel kill nor a runtime abort in the runner's record: the rule \`memory-cause\` has no word for it`);
  return ok({ cause, flags: MEMORY_FLAGS.filter(([key]) => memory[key] === true).map(([, word]) => word) });
}

/** The sentences of the requirement ids a case cites: `ok([{ id, text }])` | `fail` for an id the frozen spec of the task does not hold. */
function requirementsOf({ c, session, specs }) {
  const spec = specs.get(session.task) ?? new Map();
  const ids = Array.isArray(c.rIds) ? c.rIds : [];
  const missing = ids.find(id => !spec.has(id));
  return missing === undefined ? ok(ids.map(id => ({ id, text: spec.get(id) }))) : fail(`${session.rid}: a case cites the requirement ${missing}, which the frozen spec of task ${session.task} does not hold`);
}

const stderrTailOf = c => (c.lifecycle?.stderr?.known === true && typeof c.lifecycle.stderr.tail === 'string' ? c.lifecycle.stderr.tail : null);

/** The evidence of the first failing pass, every string masked: the pass number, the reason, the comparison, the first mismatch, the observations and the stderr tail. */
function evidenceOf({ failure, masker }) {
  const { n, c } = failure.first;
  const shown = maskedValue({ value: { reason: c.reason ?? '', comparison: c.comparison ?? null, firstMismatch: c.firstMismatch ?? null, entries: c.entries ?? null }, masker });
  const tail = stderrTailOf(c);
  return { pass: n, ...shown, stderr: tail === null ? null : masker.stderr(tail) };
}

/** A packet before its blind id: `ok({ unblinded, entry })` | `fail`. */
function unblindedOf({ session, failure, specs, added }) {
  const { c } = failure.first;
  const masker = maskersOf({ added, literals: [session.rid, session.arm, session.stack] });
  const [requirements, memory] = [requirementsOf({ c, session, specs }), memoryPartOf({ c, rid: session.rid })];
  const bad = [requirements, memory].find(r => !r.ok);
  if (bad !== undefined) return bad;
  const text = r => ({ id: r.id, text: masker.text(r.text) });
  const part = { case: { id: failure.caseId, set: failure.set }, requirements: requirements.value.map(text), evidence: evidenceOf({ failure, masker }), pattern: failure.pattern, ...(memory.value === null ? {} : { memory: memory.value }) };
  return ok({ unblinded: part, entry: { rid: session.rid, task: session.task, stack: session.stack, round: session.round, attempt: session.attempt, caseId: failure.caseId } });
}

/** The blind ids gathered so far plus one more, until there are `count` that differ: `ok([id])` | `fail` when the source does not make that many (nothing is changed in place: each step makes a new list). */
function gatherIds({ ids, count, newBlindId, tries }) {
  if (ids.length >= count) return ok(ids);
  if (tries > MAX_BLIND_TRIES + count) return fail(`the blind ids cannot be made: ${ids.length} of ${count} after ${tries} tries`);
  const next = newBlindId();
  return gatherIds({ ids: ids.includes(next) ? ids : [...ids, next], count, newBlindId, tries: tries + 1 });
}

const blindIdsOf = ({ count, newBlindId }) => gatherIds({ ids: [], count, newBlindId, tries: 0 });

/**
 * The packets of the data `sessions`: `ok({ packets, entries, buildFailed })` | `fail`. `packets` are sorted by blind id; `entries` is the map `{ blindId: { rid, task, stack, round, attempt, caseId } }`; `buildFailed` the number of sessions whose build failed (they give no
 * packet and are counted apart). `specs` is `Map(task -> Map(id -> sentence))`, `added` the file's compiled added rules, `newBlindId` the source of blind ids.
 */
export function buildPackets({ sessions, specs, added, newBlindId }) {
  const made = sessions.flatMap(session => failingCases(session).map(failure => unblindedOf({ session, failure, specs, added })));
  const bad = made.find(m => !m.ok);
  if (bad !== undefined) return bad;
  const ids = blindIdsOf({ count: made.length, newBlindId });
  if (!ids.ok) return ids;
  const packets = made.map((m, i) => ({ blindId: ids.value[i], ...m.value.unblinded })).toSorted((a, b) => (a.blindId < b.blindId ? -1 : 1));
  const entries = Object.fromEntries(made.map((m, i) => [ids.value[i], m.value.entry]));
  return ok({ packets, entries, buildFailed: sessions.filter(s => s.buildFailed).length });
}
