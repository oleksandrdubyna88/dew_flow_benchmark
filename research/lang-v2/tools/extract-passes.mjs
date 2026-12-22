// The passes of a session (the first completed attempt of each pass number, and every attempt), read ONCE (F3.S3, PR 13, the coai code gate; findings 2 and 10): the one place that lists `score/passes/pNN-<profile>-aK.json`, parses each file and chooses the first completed attempt of each pass number, as the
// harness's verdict does (`verdict.mjs` `completedOf`). The culture of the scoring box (`extract-facts.mjs`) and the memory counts (`extract-memory.mjs`) take this parsed list and open no file. A file whose name is a pass name and that is not JSON is a
// refusal naming it; a file whose name is no pass name is not a pass and is ignored. An environment attempt holds no record and is never chosen.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';

const PASS_FILE = /^p(\d\d)-(\w+)-a(\d+)\.json$/;
const COMPLETED = 'completed';
/** The passes of a ten-pass session (the harness's `PASS_COUNT`); a pass with no file has no attempt. */
const PASS_COUNT = 10;

/** One pass file: `ok({ n, attempt, file, body })` | `fail` naming the file. */
function readPass({ folder, file, rid }) {
  const [, n, profile, attempt] = PASS_FILE.exec(file);
  try { return ok({ n: Number(n), attempt: Number(attempt), profile, file, body: JSON.parse(readFileSync(path.join(folder, file), 'utf8')) }); } catch { return fail(`${rid}: the pass file ${file} is not JSON`); }
}

/** The first completed attempt of each pass number, in the order of the pass number. */
function firstCompleted(passes) {
  const done = passes.filter(p => p.body?.kind === COMPLETED);
  return [...Map.groupBy(done, p => p.n).values()].map(group => group.toSorted((a, b) => a.attempt - b.attempt)[0]).toSorted((a, b) => a.n - b.n);
}

/**
 * Every attempt of the ten passes, as the harness's verdict rule reads them (`score-files.mjs` `readAttempts`: from the attempt files alone): `[{ n, profile, attempts: [{ attempt, kind }] }]`, a pass with no file
 * having no attempt. `record.json`'s `explore.passes` is the COUNT of passes completed, never this list (bench F3 PR 14 found the tools reading it as the list on the real series).
 */
function attemptsOf(read) {
  return Array.from({ length: PASS_COUNT }, (_, i) => {
    const mine = read.filter(p => p.n === i + 1).toSorted((a, b) => a.attempt - b.attempt);
    return { n: i + 1, profile: mine[0]?.profile ?? null, attempts: mine.map(p => ({ attempt: p.attempt, kind: p.body?.kind ?? null })) };
  });
}

/** The pass files of the session folder `dir`, read ONCE: `ok([{ n, attempt, profile, file, body }])` | `fail` naming the pass file that is not JSON. A session with no `score/passes` folder has none. */
function passFilesOf({ dir, rid }) {
  const folder = path.join(dir, 'score', 'passes');
  if (!existsSync(folder)) return ok([]);
  const read = readdirSync(folder).filter(file => PASS_FILE.test(file)).sort().map(file => readPass({ folder, file, rid }));
  return read.find(r => !r.ok) ?? ok(read.map(r => r.value));
}

/**
 * The passes of the session folder `dir`, from one read of its pass files: `ok({ completed, attempts })`, `completed` being the first completed attempt of each pass number (`[{ n, attempt, profile, file, body }]`) and
 * `attempts` every attempt of the ten passes (`attemptsOf`) | `fail` naming the pass file that is not JSON.
 */
export function sessionPassesOf({ dir, rid }) {
  const read = passFilesOf({ dir, rid });
  return read.ok ? ok({ completed: firstCompleted(read.value), attempts: attemptsOf(read.value) }) : read;
}

/** The completed passes of the session folder `dir`: `ok([{ n, attempt, profile, file, body }])` (the first completed attempt of each pass number) | `fail` naming the pass file that is not JSON. */
export function completedPassesOf({ dir, rid }) {
  const read = sessionPassesOf({ dir, rid });
  return read.ok ? ok(read.value.completed) : read;
}

/** One pass as compared: its number, its profile when it has an attempt, and its attempts' numbers and kinds. */
const keyOf = p => JSON.stringify([p.n, p.attempts.length > 0 ? p.profile : null, p.attempts.map(a => [a.attempt, a.kind])]);
const isObject = v => v !== null && typeof v === 'object';
const isAttempt = a => isObject(a) && Number.isInteger(a.attempt) && typeof a.kind === 'string';
const hasAttempts = p => Array.isArray(p.attempts) && p.attempts.every(isAttempt);
const isPass = p => isObject(p) && Number.isInteger(p.n) && hasAttempts(p);

/** The harness's snapshot of the attempts, from `score/verdict.json`: `ok([pass])` | `fail` naming the file. */
function snapshotOf({ dir, rid }) {
  let read;
  try { read = JSON.parse(readFileSync(path.join(dir, 'score', 'verdict.json'), 'utf8')); } catch { return fail(`${rid}: score/verdict.json cannot be read as JSON: the harness's own attempts cannot be compared`); }
  const passes = read?.passes;
  if (!Array.isArray(passes) || !passes.every(isPass)) return fail(`${rid}: score/verdict.json holds no list of passes with their attempts: the harness's own attempts cannot be compared`);
  return ok(passes);
}

/**
 * The sentence refusing a session whose attempts, read from its pass files, are not the harness's own (the fix's plan gate, findings 0 and 2), or null: the number of passes with a completed
 * attempt file must be `record.json`'s `explore.passes` (`recorded`, the count the harness stored), and every pass (number, profile, attempts' numbers and kinds) must be the one of `score/verdict.json`,
 * the snapshot the harness wrote when it scored by judging the same files against the expected cases. The snapshot is compared, never read as a source.
 */
export function attemptsProblem({ dir, rid, attempts, recorded }) {
  const counted = countProblem({ rid, attempts, recorded });
  if (counted !== null) return counted;
  const snapshot = snapshotOf({ dir, rid });
  return snapshot.ok ? passProblem({ rid, attempts, snapshot: snapshot.value }) : snapshot.reason;
}

/** The sentence refusing attempts whose passes with a completed attempt are not the record's count, or a record with no known count, or null. */
function countProblem({ rid, attempts, recorded }) {
  if (!Number.isInteger(recorded)) return `${rid}: record.json holds no known count of completed passes (explore.passes): the pass files cannot be checked against it`;
  const done = attempts.filter(p => p.attempts.some(a => a.kind === COMPLETED)).length;
  return done === recorded ? null : `${rid}: ${done} pass(es) have a completed attempt file, and record.json says ${recorded} completed: a pass file is missing or was added`;
}

/** The sentence naming the first pass whose attempts are not the snapshot's (or a snapshot pass outside the ten), or null. */
function passProblem({ rid, attempts, snapshot }) {
  const theirs = new Map(snapshot.map(p => [p.n, keyOf(p)]));
  const differs = attempts.find(p => keyOf(p) !== (theirs.get(p.n) ?? keyOf({ n: p.n, attempts: [] })));
  const pass = differs?.n ?? snapshot.find(p => p.n < 1 || p.n > PASS_COUNT)?.n;
  if (pass === undefined) return null;
  const mine = differs === undefined ? 'none' : keyOf(differs);
  return `${rid}: pass ${pass}: the attempts read from the pass files (${mine}) are not the ones the harness stored in score/verdict.json when it scored (${theirs.get(pass) ?? 'none'})`;
}
