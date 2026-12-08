// What one `stage-run` runs (F3.S1 (a), PR 3): the UNIT, chosen by the schedule (`stage-schedule.mjs`), never by a flag that names a data pair. `--what next` is the schedule's next slot (a void's one re-run included, alone, before any later
// slot); `--what aa`, `--what pilot:<NN>` and `--what aa:<stack>` (the recorded A/A, entry 12.2) are steps of the pilot, which must be the step the pilot's own order offers. A unit knows which run-map sessions are its own, how its sessions are planned (the run-map entries), and the step function the
// loop asks (`ctx.stepOf`): launch what is planned of the unit, then score what ended with data. Pure over values.
import { randomBytes } from 'node:crypto';
import { pilotRid } from '../../minigit-bench/lib/bare-plan.mjs';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { planSession } from '../../minigit-bench/lib/run-map.mjs';
import { STACK_ORDER } from './series.mjs';
import { DATA_KIND, isRecordedTwin, nextSlot, pilotStep, recordedWhat, slotsOf } from './stage-schedule.mjs';

export const ARM = 'bare';
/** The `pair` of every session of the A/A and the pilot (v1's own number for its fixed lists); a data slot's is its number 1 to 30. */
export const PILOT_PAIR = 0;

const WHAT = /^pilot:(\d\d)$/;

/** The `--what` of the recorded A/A of the other stack (entry 12.2): `aa:csharp` or `aa:node`; the pilot's order says which one a series runs. */
const RECORDED = /^aa:(csharp|node)$/;

/** `--what` -> `ok('aa' | 'aa:<stack>' | 'next' | 'pilot:<NN>')` | `fail` naming the legal values. */
const isLegalWhat = text => ['aa', 'next'].includes(text) || [WHAT, RECORDED].some(re => re.test(text ?? ''));
export const whatOf = text => (isLegalWhat(text) ? ok(text) : fail(`--what is aa, aa:<stack>, pilot:<NN> or next (got ${text === undefined ? 'nothing' : `'${text}'`}): no flag names another data pair, the schedule offers the next slot`));

const slotUnit = slot => ({
  what: 'next', kind: DATA_KIND, pair: slot.slot, task: slot.task, round: slot.round, slot, action: slot.action, todo: slot.todo, order: [slot.first, ...STACK_ORDER.filter(s => s !== slot.first)],
  belongs: s => s.kind === DATA_KIND && s.pair === slot.slot,
});

const isOf = (kind, task) => s => s.kind === kind && s.task === task;
const isAaOf = ({ aa }) => s => isOf('aa', aa.task)(s) && s.stack === aa.stack;
const isRecorded = what => RECORDED.test(what);
const pilotBelongs = ({ what, pilot }) => {
  if (what === 'aa') return isAaOf(pilot);
  return isRecorded(what) ? isRecordedTwin(pilot.aa) : isOf('pilot', what.slice('pilot:'.length));
};

/** A unit whose sessions are told apart by their twin (the A/A and the recorded A/A), not by their stack. */
const byTwin = what => what === 'aa' || isRecorded(what);
const taskOfStep = ({ what, pilot }) => (byTwin(what) ? pilot.aa.task : what.slice('pilot:'.length));

/** A step of the pilot as a unit: the A/A's twins (`a` before `b`) or a pilot pair (the stacks in order); all its sessions carry pair 0. */
const pilotUnit = ({ step, pilot }) => ({
  what: step.what, kind: step.what === 'aa' ? 'aa' : 'pilot', pair: PILOT_PAIR, task: taskOfStep({ what: step.what, pilot }), round: null, action: step.action, todo: step.todo,
  order: byTwin(step.what) ? ['a', 'b'] : [...STACK_ORDER], byTwin: byTwin(step.what), belongs: pilotBelongs({ what: step.what, pilot }),
});

/** The pilot step a session of the map belongs to: the A/A, the recorded A/A or the pilot pair of its task. */
const whatOfSession = ({ session, pilot }) => {
  if (session.kind === 'aa') return 'aa';
  return isRecordedTwin(pilot.aa)(session) ? recordedWhat(pilot.aa) : `pilot:${session.task}`;
};

/** The unit a session of the map belongs to, as the records of an ENDED unit need it (`belongs`, kind, pair, task, round, the slot's masks): a data slot by its pair, the A/A, or the pilot pair of its task. Nothing is left to run in it (`action: 'done'`). */
export function unitOfSession({ session, state, gates }) {
  if (session.kind === DATA_KIND) return slotUnit(slotsOf({ seed: gates.seed })[session.pair - 1]);
  return pilotUnit({ step: { what: whatOfSession({ session, pilot: state.pilot }), action: 'done', todo: [] }, pilot: state.pilot });
}

const unitOfSlot = next => (next.value ? ok(slotUnit(next.value)) : ok(null));

/** The slot the schedule offers, as a unit: `ok(unit)` | `ok(null)` when the series is done | `fail(sentence)`. */
function nextUnit({ map, gates }) {
  const slots = gates.seedRevealed ? slotsOf({ seed: gates.seed }) : [];
  const next = nextSlot({ map, slots, pilotGo: gates.pilotGo, seedRevealed: gates.seedRevealed, readbackLines: gates.readbackLines });
  return next.ok ? unitOfSlot(next) : next;
}

/** The pilot's step, as a unit, when it is the one `what` names. */
function pilotUnitOf({ what, state, map }) {
  const step = pilotStep({ map, pilot: state.pilot });
  if (!step.ok) return step;
  if (step.value === null) return ok(null);
  return step.value.what === what ? ok(pilotUnit({ step: step.value, pilot: state.pilot })) : fail(`--what ${what}: the pilot's next step is ${step.value.what} (the A/A, the daemon pair, the web pair and the recorded A/A run in that order, each finished before the next)`);
}

/**
 * The unit `what` names, from the run-map and the gates (`{ seed, seedRevealed, pilotGo, readbackLines }`): `ok(unit)` | `ok(null)` when nothing more is to run | `fail(sentence)` (a stopped series, a gate, a step that is not the next one).
 * A unit is `{ what, kind, pair, task, round, action, todo, order, belongs }` (a slot's also `slot`).
 */
export function unitOf({ what, state, map, gates }) {
  return what === 'next' ? nextUnit({ map, gates }) : pilotUnitOf({ what, state, map });
}

const plannedEntry = ({ unit, entry, rand }) => ({
  rid: unit.kind === DATA_KIND ? entry.rid : pilotRid(rand()), pair: unit.pair, stack: entry.stack, phase: 'v1', attempt: entry.attempt, kind: unit.kind, label: entry.label, mask: entry.mask, task: unit.task, round: unit.round, arm: ARM,
  ...(entry.twin === undefined ? {} : { twin: entry.twin }),
});

const collisionSentence = (entry, reason) => `${reason}: the rid ${entry.rid} is already in the run-map, so nothing was planned${entry.kind === DATA_KIND ? ' (a data rid comes from the seed and cannot be drawn again: the schedule names it for this slot, so a session of this series already holds it)' : ' (a pilot rid is drawn at random; run the command again to draw another)'}`;

const isFirstDataPlan = ({ before, after, unit }) => unit.kind === DATA_KIND && !hasDataPlanned(before) && hasDataPlanned(after);
const hasDataPlanned = map => Object.values(map.sessions ?? {}).some(s => s.kind === DATA_KIND);

/**
 * The run-map of a plan with the harness identity the guard accepted recorded in it (`harnessAtFirstData`, 12 hex) and the 12 hex of each instrument input (`inputsAtFirstData`), when this plan is the one that first plans a data session of the series: the acceptance of a dated line is then frozen with the
 * plan, written by the same `commitPlan` write, so a later launch accepts exactly that identity (or the manifest's) and nothing a later line names. Any other plan, and a plan with no identity (a rehearsal, a guard that gave none), leaves the map as it is.
 */
function withHarnessAtFirstData({ before, after, unit, harnessNow, inputsNow }) {
  return typeof harnessNow === 'string' && isFirstDataPlan({ before, after, unit }) ? Object.freeze({ ...after, harnessAtFirstData: harnessNow.slice(0, 12), inputsAtFirstData: inputsNow }) : after;
}

/**
 * The unit's plan: the run-map with every `plan` step of its todo planned (data sessions under the schedule's rids, pilot and A/A sessions under a drawn `pilotRid`), and what was planned or resumed, in the shape `commitPlan` and `settleOpen`
 * of `run.mjs` take. A rid that is already in the run-map fails closed (`planSession`): nothing is planned twice. -> `ok({ map, planned, resumed? })` | `fail`.
 */
export function planUnit({ map, unit, harnessNow = null, inputsNow = {}, rand = () => randomBytes(4).toString('hex') }) {
  let current = map;
  const planned = [];
  for (const entry of unit.todo.filter(e => e.step === 'plan')) {
    const made = plannedEntry({ unit, entry, rand });
    const next = planSession(current, made);
    if (!next.ok) return fail(collisionSentence(made, next.reason));
    current = next.value;
    planned.push(made);
  }
  const resumed = unit.todo.filter(e => e.step !== 'plan').map(e => e.rid);
  return ok({ map: withHarnessAtFirstData({ before: map, after: current, unit, harnessNow, inputsNow }), planned, ...(resumed.length > 0 ? { resumed } : {}) });
}

const refOf = s => ({ stack: s.stack, phase: s.phase, attempt: s.attempt, rid: s.rid });
const rank = (unit, s) => unit.order.indexOf(unit.byTwin ? s.twin : s.stack);
const inOrder = (unit, list) => list.toSorted((a, b) => rank(unit, a) - rank(unit, b));

/**
 * The loop's step for the unit (`ctx.stepOf`, v1's one seam): launch what is planned of THIS unit (the leading stack first), then score what ended with data (in the same order), then done. A session of another unit, a scored one and a void
 * are never in a step, so a scored attempt is never repeated and a void's re-run (a new session) is launched alone.
 */
export const stepOfUnit = unit => map => {
  const mine = Object.values(map.sessions).filter(unit.belongs);
  const planned = inOrder(unit, mine.filter(s => s.status === 'planned'));
  if (planned.length > 0) return { action: 'launch', phase: 'v1', sessions: planned.map(refOf), label: planned[0].label };
  const unscored = inOrder(unit, mine.filter(s => s.status === 'ran' && s.data === true));
  return unscored.length > 0 ? { action: 'score', sessions: unscored.map(refOf) } : { action: 'done' };
};
