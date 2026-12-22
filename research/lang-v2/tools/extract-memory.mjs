// The memory causes of the cases, from the completed passes of a session (F3.S3, PR 13, T-L54; the parent's measurement rules). The harness stores them per case in each pass file `score/passes/pNN-<profile>-aK.json`, in the runner's record
// (`record.cases[].lifecycle.memory`: `oomKill`, `runtimeAbort` null | `dotnet` | `v8`, `abortBelowEvidence`, `childAbortLine`; `rs_report.py`, `rs_abort.py`). Only COUNTS leave this module: the pass file is read for the counts it gives, and no
// case id, name or text is taken from it (D41). The passes counted are the ones `extract-passes.mjs` gives: the first completed attempt of each pass number, as the harness's verdict takes it; an environment attempt holds no record and is never counted.
//
// A case ended `memory limit` by the harness's own rule (`score-quick.mjs`: a case that did not PASS and whose reason names memory). Its cause is the runtime's own abort when `runtimeAbort` names one (.NET or V8), else the kernel's kill when
// `oomKill` is above zero, else `unattributed` (the harness gives every memory limit one of the two, so a count here is a finding, never a guess). The two flags are counted over every case that carries them: a flag marks a case that is NOT a
// memory limit by its reason (an exit 134 below the evidence, a child's abort line), so a count limited to memory-limit cases would be zero by construction.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { CAUSES, COUNT_KEYS, FLAG_NAMES } from './record-constants.mjs';


const RUNTIME_CAUSE = Object.freeze({ dotnet: CAUSES.dotnetAbort, v8: CAUSES.v8Abort });
const PASSED = 'PASS';
const MEMORY_REASON = /memory/i;
const zero = () => Object.fromEntries(COUNT_KEYS.map(key => [key, 0]));

const memoryOfCase = c => c?.lifecycle?.memory ?? {};
const isMemoryLimit = c => c?.status !== PASSED && MEMORY_REASON.test(c?.reason ?? '');

/** The cause of one memory-limit case. */
function causeOf(memory) {
  if (RUNTIME_CAUSE[memory.runtimeAbort] !== undefined) return RUNTIME_CAUSE[memory.runtimeAbort];
  return memory.oomKill > 0 ? CAUSES.kernelKill : CAUSES.unattributed;
}

const add = (counts, key) => ({ ...counts, [key]: counts[key] + 1 });

/** The counts of one case added to `counts`. */
function countCase(counts, c) {
  const memory = memoryOfCase(c);
  const caused = isMemoryLimit(c) ? add(counts, causeOf(memory)) : counts;
  return FLAG_NAMES.reduce((now, name) => (memory[name] === true ? add(now, name) : now), caused);
}

const sumCounts = (list) => list.reduce((total, one) => Object.fromEntries(COUNT_KEYS.map(key => [key, total[key] + one[key]])), zero());

/** The counts of the cases of one pass record: `ok(counts)` | `fail` when the record holds no case list. */
function passCounts({ record, rid, file }) {
  return Array.isArray(record?.record?.cases) ? ok(record.record.cases.reduce(countCase, zero())) : fail(`${rid}: the completed pass ${file} holds no case list (record.cases)`);
}

/**
 * The counts of one session from its completed passes (`completedPassesOf`, read once by the caller): `ok({ known: true, passes, counts })` | `ok({ known: false, why })` for a session with no completed pass | `fail` for a pass with no case list.
 * `counts` is `{ kernel kill, .NET abort, V8 abort, unattributed, abortBelowEvidence, childAbortLine }`, each over the cases of the passes.
 */
export function memoryOf({ passes, rid }) {
  if (passes.length === 0) return ok({ known: false, why: 'the session has no completed pass' });
  const counted = passes.map(f => passCounts({ record: f.body, rid, file: f.file }));
  const bad = counted.find(c => !c.ok);
  return bad ?? ok({ known: true, passes: passes.length, counts: sumCounts(counted.map(c => c.value)) });
}

/** The counts of a (task, stack, arm) cell: the sum over the sessions whose counts are known; `counts` is `null` when none is (absent is not zero). */
export function memoryCell(memories) {
  const known = memories.filter(m => m.known);
  return { sessions: memories.length, withoutPasses: memories.length - known.length, counts: known.length === 0 ? null : sumCounts(known.map(m => m.counts)) };
}

const byKey = ([a], [b]) => a.localeCompare(b);
const grouped = (list, pick) => [...Map.groupBy(list, pick).entries()].toSorted(byKey);

/** `{ <task>: { <stack>: { <arm>: cell } } }` over the data sessions `[{ task, stack, arm, memory }]`. */
export function memoryByTask(sessions) {
  const stacks = rows => Object.fromEntries(grouped(rows, s => s.stack).map(([stack, own]) => [stack, Object.fromEntries(grouped(own, s => s.arm).map(([arm, cell]) => [arm, memoryCell(cell.map(s => s.memory))]))]));
  return Object.fromEntries(grouped(sessions, s => s.task).map(([task, rows]) => [task, stacks(rows)]));
}
