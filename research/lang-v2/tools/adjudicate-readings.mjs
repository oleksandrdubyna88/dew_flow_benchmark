// The revised reading and the counts of the blind adjudication (F3.S3, PR 12; rules `exclusion`, `revised-verdict` and `harness-class`). Pure over the sessions the reader gives and the answers of the state: no file is read or written here.
//   - a case judged `spec-ambiguity` in step 1 is dropped from EVERY session of its task, and from no other task's;
//   - a session's revised verdict is the harness's own verdict rule over its stored attempts with the dropped cases read as passed (a pass whose failing cases are all dropped is clean); the primary verdict is never rewritten;
//   - a `harness` case is listed and counted, never removed; it is pivotal when it is the only packet of its session;
//   - a task whose every case would be dropped has no defined revised verdict, and the contract has no value for that: refused.
// Errors are values.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { verdictOf } from '../../../spikes/lang-explore/lib/verdict.mjs';
import { STEP1_WORDS, STEP2_WORDS } from './adjudication-contract.mjs';
import { failingCases, isFailed, suiteOfSession } from './adjudicate-reader.mjs';

const AMBIGUOUS = 'spec-ambiguity';
const HARNESS = 'harness';
const COMPLETED = 'completed';
const ACCEPTED = 'accepted';

/** The packets with their answers: `{ blindId, rid, task, stack, caseId, one, two, reason }` (`one` the current step-1 word, `two` the step-2 word and `reason` its reason). */
export const packetsOf = state => Object.entries(state.map.entries).map(([blindId, e]) => ({ blindId, ...e, one: state.step1.get(blindId)?.verdict, two: state.step2.get(blindId)?.verdict, reason: state.step2.get(blindId)?.reason }));

/** The blind ids that have no step-2 class, sorted. */
export const unclassed = state => Object.keys(state.map.entries).filter(id => !state.step2.has(id)).sort();

/** The cases dropped as ambiguous: `Map(task -> Set(caseId))`. */
export function droppedBy(packets) {
  const dropped = new Map();
  for (const p of packets.filter(q => q.one === AMBIGUOUS)) dropped.set(p.task, new Set([...(dropped.get(p.task) ?? []), p.caseId]));
  return dropped;
}

const suiteOfTask = ({ sessions, task }) => new Set(sessions.filter(s => s.task === task).flatMap(s => [...suiteOfSession(s)]));
const emptied = ({ sessions, task, ids }) => [...suiteOfTask({ sessions, task })].every(id => ids.has(id));

/** The sentence refusing a task whose every case is dropped, or null. */
export function emptyTaskProblem({ sessions, dropped }) {
  const task = [...dropped].find(([name, ids]) => suiteOfTask({ sessions, task: name }).size > 0 && emptied({ sessions, task: name, ids }))?.[0];
  return task === undefined ? null : `task ${task}: every case of its suite is dropped as ambiguous, so its revised verdict is not defined, and the registered contract has no "not defined" value for a row: the contract needs one before this adjudication can be written`;
}

const caseVerdict = ({ c, ids }) => ({ verdict: isFailed(c) && !ids.has(c.id) ? 'fail' : 'pass' });

/** The cases of an attempt the verdict rule reads: the first completed attempt of a pass holds the cases of its file, any other completed attempt is never the one that decides. */
const casesOf = ({ a, pass, ids }) => (pass?.attempt === a.attempt ? pass.cases.map(c => caseVerdict({ c, ids })) : []);

const attemptOf = ({ a, pass, ids }) => (a.kind === COMPLETED ? { attempt: a.attempt, kind: a.kind, cases: casesOf({ a, pass, ids }) } : { attempt: a.attempt, kind: a.kind });

/** The verdict rule's word over a session's stored attempts, the cases in `ids` read as passed: `ok(word)` | `fail` (the rule throws on an attempt of another kind). */
export function verdictOver({ session, ids }) {
  const byN = new Map(session.passes.map(p => [p.n, p]));
  const passes = session.attempts.map(p => ({ n: p.n, attempts: p.attempts.map(a => attemptOf({ a, pass: byN.get(p.n), ids })) }));
  try { return ok(verdictOf({ build: session.build, passes }).verdict); } catch (error) { return fail(`${session.rid}: the stored attempts cannot be read by the verdict rule (${error.message})`); }
}

const NONE = new Set();

/** The sentence refusing a session whose stored verdict is not the rule's over its stored passes (nothing dropped), or null. A session whose build failed has no pass: its verdict stands. */
function storedProblem(session) {
  if (session.buildFailed) return null;
  const held = verdictOver({ session, ids: NONE });
  if (!held.ok) return held.reason;
  return held.value === session.primaryVerdict ? null : `${session.rid}: the stored verdict (${session.primaryVerdict}) is not the verdict rule's over its stored passes (${held.value}): the revised reading starts from the stored record, so the two must agree`;
}

/** The sentence refusing a session whose failing cases are not exactly the cases the map names for it (the series changed after the packets), or null. */
function packetsProblem({ session, packets }) {
  const [held, named] = [failingCases(session).map(f => f.caseId).sort().join(), packets.filter(p => p.rid === session.rid).map(p => p.caseId).sort().join()];
  return held === named ? null : `${session.rid}: the cases that failed in its completed passes are not the cases the map names: something changed in the session after the packets were made`;
}

/** The sentence refusing a map that names a packet of a session that is not one of the data sessions read now (made void, or removed, after the packets), naming the rids, or null. */
function strayProblem({ sessions, packets }) {
  const known = new Set(sessions.map(s => s.rid));
  const stray = [...new Set(packets.map(p => p.rid).filter(rid => !known.has(rid)))].sort();
  return stray.length === 0 ? null : `the map names packets of ${stray.length} session(s) that are not data sessions now (${stray.join(', ')}): something changed in the run-map after the packets were made`;
}

/** The first sentence refusing the sessions against the stored record and the map, or null. */
export const consistencyProblem = ({ sessions, packets }) => strayProblem({ sessions, packets }) ?? sessions.flatMap(session => [storedProblem(session), packetsProblem({ session, packets })]).find(p => p !== null) ?? null;

/** The row of one session: the verdicts, the counts and the flags of the registered row shape (and its key order). */
function rowOf({ session, packets, dropped, revisedVerdict }) {
  const mine = packets.filter(p => p.rid === session.rid);
  const harness = mine.filter(p => p.two === HARNESS).length;
  const ids = dropped.get(session.task) ?? NONE;
  return {
    rid: session.rid, task: session.task, stack: session.stack, round: session.round, attempt: session.attempt,
    primaryVerdict: session.primaryVerdict, revisedVerdict, primaryAccepted: session.primaryVerdict === ACCEPTED, revisedAccepted: revisedVerdict === ACCEPTED,
    packets: mine.length, droppedCases: mine.filter(p => ids.has(p.caseId)).length, buildFailed: session.buildFailed, harnessCases: harness, harnessPivotal: mine.length === 1 && harness === 1,
  };
}

/** The rows of the data sessions, in the order the sessions came: `ok([row])` | `fail`. A session whose build failed keeps its verdict. */
export function rowsOf({ sessions, packets, dropped }) {
  const verdicts = sessions.map(session => (session.buildFailed ? ok(session.primaryVerdict) : verdictOver({ session, ids: dropped.get(session.task) ?? NONE })));
  const bad = verdicts.find(v => !v.ok);
  return bad ?? ok(sessions.map((session, i) => rowOf({ session, packets, dropped, revisedVerdict: verdicts[i].value })));
}

/** The number of dropped cases of each task that has a data session, by task. */
export const droppedPerTask = ({ sessions, dropped }) => Object.fromEntries([...new Set(sessions.map(s => s.task))].sort().map(task => [task, dropped.get(task)?.size ?? 0]));

const countOf = ({ packets, key, word }) => packets.filter(p => p[key] === word).length;
const countsOf = ({ packets, key, words }) => Object.fromEntries(words.map(word => [word, countOf({ packets, key, word })]));

/** One row of the summary: counts only, for the data sessions of a task and a stack. */
function summaryRowOf({ task, stack, sessions, packets }) {
  const mine = packets.filter(p => sessions.some(s => s.rid === p.rid));
  const failing = sessions.flatMap(failingCases);
  return {
    task, stack, packets: mine.length, buildFailed: sessions.filter(s => s.buildFailed).length,
    step1: countsOf({ packets: mine, key: 'one', words: STEP1_WORDS }), step2: countsOf({ packets: mine, key: 'two', words: STEP2_WORDS }),
    mixed: failing.filter(f => f.failedPasses < f.completedPasses).length, alwaysFailing: failing.filter(f => f.failedPasses === f.completedPasses).length,
  };
}

/** The summary rows: one for each task and stack of the data sessions, in the order of the task and then the stack. */
export function summaryRows({ sessions, packets }) {
  const groups = [...new Set(sessions.map(s => `${s.task} ${s.stack}`))].sort();
  return groups.map(group => summaryRowOf({ task: group.split(' ')[0], stack: group.split(' ')[1], sessions: sessions.filter(s => `${s.task} ${s.stack}` === group), packets }));
}

/** The private list of the harness cases: each with its blind id, session, case and reason, and whether it was pivotal (the only packet of its session). */
export const harnessRows = ({ packets, rows }) => packets.filter(p => p.two === HARNESS).map(p => ({ blindId: p.blindId, rid: p.rid, task: p.task, stack: p.stack, caseId: p.caseId, reason: p.reason, pivotal: rows.find(r => r.rid === p.rid)?.harnessPivotal === true })).sort((a, b) => (a.blindId < b.blindId ? -1 : 1));
