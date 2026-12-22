// The cells of a ten-pass series, as the blind adjudication reads them (F3.S3, PR 12; rules `packets-sessions`, `packets-cases`, `packets-build-failed`). The data sessions are the run-map's, as PR 13's extraction reads them (`dataEntries`, `data: true`): a pilot
// session is of another kind, a void is `data: false`, so neither is here. From a session's stored files only: `record.json` (its verdict), every attempt of its passes from the pass files, `score/build.json` and the completed passes, which `completedPassesOf` gives as the FIRST completed
// attempt of each pass number (an environment attempt is no pass). A case failed in a pass when the runner's status is not PASS. Read only; errors are values.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { PROFILES } from '../../../spikes/lang-explore/lib/verdict.mjs';
import { attemptsProblem, sessionPassesOf } from './extract-passes.mjs';
import { dataEntries, sessionPaths } from './extract-series.mjs';
import { linkProblem } from './reads.mjs';

const PASSED = 'PASS';
const PROFILE_OF_FILE = /^p\d\d-(\w+)-a\d+\.json$/;
const VISIBLE_PREFIX = 's';

/** The data sessions of the run-map's entries, in its order. */
export const dataSessionEntries = map => dataEntries(map).filter(e => e.data === true);

const known = leaf => (leaf?.known === true ? leaf.value : null);
export const isFailed = c => c.status !== PASSED;
export const setOf = id => (id.startsWith(VISIBLE_PREFIX) ? 'visible' : 'heldout');

function readJson({ file, what }) {
  try { return ok(JSON.parse(readFileSync(file, 'utf8'))); } catch { return fail(`${what} cannot be read as JSON`); }
}

/** One completed pass: `ok({ n, attempt, profile, cases })` | `fail`. The profile is the one in the file's name, and one the harness runs. */
function passOf({ pass, rid }) {
  const profile = PROFILE_OF_FILE.exec(pass.file)?.[1];
  if (!PROFILES.some(p => p.name === profile)) return fail(`${rid}: the pass file ${pass.file} names a profile (${profile}) the harness does not run`);
  const cases = pass.body?.record?.cases;
  const listed = Array.isArray(cases) && cases.every(c => typeof c?.id === 'string');
  return listed ? ok({ n: pass.n, attempt: pass.attempt, profile, cases }) : fail(`${rid}: the completed pass ${pass.file} holds no case list (record.cases)`);
}

/** The passes of a session: `ok({ passes, attempts })`, the completed passes checked and every attempt of the ten passes (`sessionPassesOf`) | `fail`. */
function passesOf({ dir, rid }) {
  const found = sessionPassesOf({ dir, rid });
  if (!found.ok) return found;
  const passes = found.value.completed.map(pass => passOf({ pass, rid }));
  return passes.find(p => !p.ok) ?? ok({ passes: passes.map(p => p.value), attempts: found.value.attempts });
}

/** The first `fail` of the results, or null. */
const firstFail = results => results.find(r => !r.ok) ?? null;

/** A session whose build failed ran no pass: its verdict stands and its pass files, if any, are never read (`storedProblem`), so they are not compared either. Otherwise `attemptsProblem`. */
const comparedAttempts = ({ dir, rid, build, attempts, record }) => (build.ok === false ? null : attemptsProblem({ dir, rid, attempts, recorded: known(record.explore?.passes) }));

/** The session an entry names: `ok({ rid, task, stack, round, attempt, arm, build, buildFailed, primaryVerdict, attempts, passes })` | `fail` naming the session. */
export function readSession({ series, entry }) {
  const { rid } = entry;
  const dir = path.join(series, 's', rid);
  const [record, build, passes] = [readJson({ file: path.join(dir, 'record.json'), what: `${rid}: record.json` }), readJson({ file: path.join(dir, 'score', 'build.json'), what: `${rid}: score/build.json` }), passesOf({ dir, rid })];
  const bad = firstFail([record, build, passes]);
  if (bad !== null) return bad;
  const verdict = known(record.value.explore?.verdict);
  if (verdict === null) return fail(`${rid}: a data session has no verdict in its record: the adjudication reads the verdict the harness stored`);
  const against = comparedAttempts({ dir, rid, build: build.value, attempts: passes.value.attempts, record: record.value });
  if (against !== null) return fail(against);
  return ok({ rid, task: entry.task, stack: entry.stack, round: entry.round, attempt: entry.attempt, arm: entry.arm, build: build.value, buildFailed: build.value.ok === false, primaryVerdict: verdict, attempts: passes.value.attempts, passes: passes.value.passes });
}

/** The sentence refusing a link on the way to a file of a data session, or null (a tool reads no file through a link). */
export const sessionLinkProblem = ({ series, entries }) => linkProblem({ root: series, rels: ['run-map.json', ...entries.flatMap(sessionPaths)] });

/** The data sessions of a series: `ok([session])` | the first `fail`. */
export function readSessions({ series, entries }) {
  const linked = sessionLinkProblem({ series, entries });
  if (linked !== null) return fail(linked);
  const sessions = entries.map(entry => readSession({ series, entry }));
  return sessions.find(s => !s.ok) ?? ok(sessions.map(s => s.value));
}

const patternOf = rows => Object.fromEntries(PROFILES.map(({ name }) => {
  const mine = rows.filter(r => r.profile === name);
  return [name, { failed: mine.filter(r => isFailed(r.c)).length, completed: mine.length }];
}));

/** One failing case of a session: the first failing completed pass (its number and the runner's record of the case), the pattern over the profiles and the counts over all passes. */
function failureOf({ id, rows }) {
  const failed = rows.filter(r => isFailed(r.c));
  const first = failed.toSorted((a, b) => a.n - b.n)[0];
  return { caseId: id, set: setOf(id), first, pattern: patternOf(rows), failedPasses: failed.length, completedPasses: rows.length };
}

/** The cases of a session that failed in at least one completed pass, in the order of the case id. A session whose build failed has no pass and so none (it is counted apart). */
export function failingCases(session) {
  const rows = session.passes.flatMap(p => p.cases.map(c => ({ n: p.n, profile: p.profile, c })));
  const ids = [...new Set(rows.filter(r => isFailed(r.c)).map(r => r.c.id))].sort();
  return session.buildFailed ? [] : ids.map(id => failureOf({ id, rows: rows.filter(r => r.c.id === id) }));
}

/** Every case id the completed passes of a session hold: its suite as the runner judged it. */
export const suiteOfSession = session => new Set(session.passes.flatMap(p => p.cases.map(c => c.id)));
