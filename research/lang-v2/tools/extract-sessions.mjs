// One row per attempt of the run-map's data kind (F3.S3, PR 13, item 1): the run-map entry joined with the session's `record.json` (the v1 metrics of `extract-metrics.mjs`, and the `explore` section: the verdict of the ten passes, the counts of visible and held-out cases
// passed, the defects as counts, the deviations, the time partition with every category and the scoring time apart), the memory causes (from the completed passes' files, counts only), the two culture facts and the `run.sh` fact. Read only. A case id never enters a row: the rows hold counts and names, and
// `leakProblem` checks the finished row. A data session must name its `arm` and `model`, and hold a verdict; a void may lack them, and says why.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { caseIdsOf, leakProblem, tidy } from './extract-clean.mjs';
import { sessionFacts } from './extract-facts.mjs';
import { memoryOf } from './extract-memory.mjs';
import { attemptsProblem, sessionPassesOf } from './extract-passes.mjs';
import { metricsOf } from './extract-metrics.mjs';
import { KINDS } from './record-constants.mjs';

const known = leaf => (leaf?.known === true ? leaf.value : null);
const whyOf = leaf => (leaf?.known === false ? leaf.why : 'absent');
/** The task's kind (daemon or web), from the task alone: `record.json`'s `explore.kind` is the SESSION's kind (`data`, as the stage stored it), never the task's (bench F3 PR 14 found it read as the task's on the real series). */
const kindOfTask = task => Object.keys(KINDS).find(kind => KINDS[kind].includes(task)) ?? null;

/** The refusal for a data session that lacks what the report names (`what` is a field), or null. */
function lackOf({ rid, explore, entry }) {
  const need = { arm: known(explore.arm), model: known(explore.model), verdict: known(explore.verdict), accepted: known(explore.accepted) };
  const lacking = Object.entries(need).find(([, v]) => v === null);
  const bad = lacking !== undefined && entry.data === true;
  return bad ? `${rid}: a data session has no ${lacking[0]} in its record (${whyOf(explore[lacking[0]])}): the report names the arm, the model and the verdict of every one` : null;
}

/** The attempts of a pass whose own `kind` (the class the harness recorded in the attempt file) is `kind`. */
const countKind = (attempts, kind) => attempts.filter(a => a.kind === kind).length;

/** The part of the explore section a row keeps: counts and names; the passes' attempts come from the pass files (`explore.passes` is the count of passes completed). */
function exploreOf({ explore, attempts }) {
  const dev = known(explore.deviations);
  return {
    scoringMs: known(explore.scoringMs), scoringState: known(explore.scoringState), passRate: known(explore.passRate), deviations: dev === null ? null : { count: dev.count, paths: dev.paths ?? [] },
    passes: attempts.map(p => ({ n: p.n, profile: p.profile, attempts: p.attempts.length, completed: countKind(p.attempts, 'completed'), environment: countKind(p.attempts, 'environment') })),
  };
}

/** The time partition with every category, and the scoring time apart. */
const partitionOf = record => { const part = known(record.time?.partition); return part === null ? null : { categories: part.categories, unattributed: part.unattributed }; };

function rowOf({ entry, record, explore, facts, memory, attempts }) {
  return {
    rid: entry.rid, runKind: entry.kind, slot: entry.pair, task: entry.task, kind: kindOfTask(entry.task), round: entry.round, stack: entry.stack, attempt: entry.attempt, label: entry.label, class: record.class, data: entry.data === true,
    arm: known(explore.arm), model: known(explore.model), modelWhy: known(explore.model) === null ? whyOf(explore.model) : null, scored: known(explore.scored) === true, verdict: known(explore.verdict), accepted: known(explore.accepted) === true,
    flags: record.flags ?? [], runFlags: entry.run?.flags ?? [], ...exploreOf({ explore, attempts }), partition: partitionOf(record), memory, culture: facts?.culture ?? null, runSh: facts?.runSh ?? null, metrics: metricsOf(record),
  };
}

/** The record of a session: `ok(record)` | `fail` naming the session. */
function recordOf({ series, entry }) {
  const file = path.join(series, 's', entry.rid, 'record.json');
  if (!existsSync(file)) return fail(`${entry.rid} (${entry.status}) has no record.json: a session of the data kind is recorded before the report`);
  try { return ok(JSON.parse(readFileSync(file, 'utf8'))); } catch (e) { return fail(`${entry.rid}: record.json is not JSON (${e.message})`); }
}

/** The facts of a data session (a refusal when absent, or when the record lacks what the report names); a void keeps what it has. */
function factsOf({ series, entry, explore, passes }) {
  const lacking = lackOf({ rid: entry.rid, explore, entry });
  if (lacking !== null) return fail(lacking);
  const found = sessionFacts({ series, rid: entry.rid, passes });
  if (found.ok) return found;
  return entry.data === true ? found : ok(null);
}

/** The memory counts of a session (the completed passes' files): a data session whose pass cannot be read is a refusal; a void keeps what it has, a count that is not known. */
function memoryFactsOf({ entry, passes }) {
  const found = memoryOf({ passes, rid: entry.rid });
  if (found.ok || entry.data === true) return found;
  return ok({ known: false, why: found.reason });
}

/** The row of a session, the home written as `~`: `ok(row)` | `fail` when it holds a token or a case id. */
function checkedRow({ entry, record, explore, facts, memory, attempts, home }) {
  const row = tidy(rowOf({ entry, record, explore, facts, memory, attempts }), home);
  const leak = leakProblem({ value: row, ids: new Set(caseIdsOf(record)), who: entry.rid });
  return leak === null ? ok(row) : fail(leak);
}

/** Whether the session's build passed, from `score/build.json` (a session whose build failed ran no pass, so its pass files are not compared with the harness's): `ok(boolean)` | `fail` naming the file. */
function buildOkOf({ dir, rid }) {
  try { return ok(JSON.parse(readFileSync(path.join(dir, 'score', 'build.json'), 'utf8')).ok !== false); } catch { return fail(`${rid}: score/build.json cannot be read as JSON`); }
}

/** A data session whose build passed has its attempts compared with the harness's (`attemptsProblem`): the `fail`, or null. Not a data session, or a failed build (no pass ran): null. */
function comparedAttempts({ dir, entry, explore, attempts }) {
  if (entry.data !== true) return null;
  const built = buildOkOf({ dir, rid: entry.rid });
  if (!built.ok) return built;
  return built.value ? againstHarness({ dir, rid: entry.rid, explore, attempts }) : null;
}

const againstHarness = ({ dir, rid, explore, attempts }) => {
  const against = attemptsProblem({ dir, rid, attempts, recorded: known(explore.passes) });
  return against === null ? null : fail(against);
};

/** The facts, the memory counts and the attempts of a session, from its passes read once: `ok({ facts, memory, attempts })` | the first `fail`. */
function readFacts({ series, entry, explore }) {
  const dir = path.join(series, 's', entry.rid);
  const passes = sessionPassesOf({ dir, rid: entry.rid });
  if (!passes.ok) return passes;
  const against = comparedAttempts({ dir, entry, explore, attempts: passes.value.attempts });
  if (against !== null) return against;
  return factsAndMemory({ series, entry, explore, ...passes.value });
}

/** The facts and the memory counts from the completed passes, with the attempts: `ok({ facts, memory, attempts })` | the first `fail`. */
function factsAndMemory({ series, entry, explore, completed, attempts }) {
  const facts = factsOf({ series, entry, explore, passes: completed });
  if (!facts.ok) return facts;
  const memory = memoryFactsOf({ entry, passes: completed });
  return memory.ok ? ok({ facts: facts.value, memory: memory.value, attempts }) : memory;
}

/** The refusal for a session whose record says another data-ness than the run-map (the run-map is the one source), or null. */
const dataProblem = ({ entry, record }) => ((record.data === true) === (entry.data === true) ? null : `${entry.rid}: the run-map says data ${entry.data === true}, record.json says data ${record.data === true}`);

/** The row of a session whose record is read and agrees with the run-map: `ok({ row, record, entry })` | `fail`. */
function rowOfSession({ series, entry, record, home }) {
  const explore = record.explore ?? {};
  if (kindOfTask(entry.task) === null) return fail(`${entry.rid}: task ${entry.task} is not a task of the series: the tasks are ${Object.values(KINDS).flat().sort().join(', ')}`);
  const read = readFacts({ series, entry, explore });
  if (!read.ok) return read;
  const row = checkedRow({ entry, record, explore, ...read.value, home });
  return row.ok ? ok({ row: row.value, record, entry }) : row;
}

/** One session: `ok({ row, record, entry })` | `fail`. A step that fails ends the session's read. */
function sessionOf({ series, entry, home }) {
  const record = recordOf({ series, entry });
  if (!record.ok) return record;
  const disagree = dataProblem({ entry, record: record.value });
  return disagree === null ? rowOfSession({ series, entry, record: record.value, home }) : fail(disagree);
}

/** The rows of every entry, in the run-map's order: `ok([{ row, record, entry }])` | the first `fail`. */
export function sessionsOf({ series, entries, home }) {
  const found = entries.map(entry => sessionOf({ series, entry, home }));
  return found.find(f => !f.ok) ?? ok(found.map(f => f.value));
}

