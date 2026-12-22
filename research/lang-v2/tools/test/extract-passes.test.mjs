// The passes of a session as the record tools read them (the fix of 2026-12-17, its plan gate findings 1 to 3): every attempt of the ten passes comes from the pass files, in numeric order, a pass
// with no file having none; the attempts are compared with the record's count and with the harness's own snapshot `score/verdict.json`; and files the harness's own writer makes are read right.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { writeAttempt } from '../../../../spikes/lang-explore/lib/score-files.mjs';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { attemptsProblem, sessionPassesOf } from '../extract-passes.mjs';

const folder = () => {
  const dir = tmpDir('lv2-passes');
  mkdirSync(path.join(dir, 'score', 'passes'), { recursive: true });
  return dir;
};
const put = (dir, name, body) => writeFileSync(path.join(dir, 'score', 'passes', name), JSON.stringify(body));
const flat = attempts => attempts.map(p => [p.n, p.profile, p.attempts.map(a => [a.attempt, a.kind])]);
const snapshotOf = attempts => ({ passes: attempts.map(p => ({ n: p.n, profile: p.profile ?? (p.n % 2 === 1 ? '2cpu' : '8cpu'), attempts: p.attempts })) });

test('Every_attempt_of_the_ten_passes_comes_from_the_pass_files_in_numeric_order_and_a_pass_with_no_file_has_none', () => {
  const dir = folder();
  put(dir, 'p01-2cpu-a10.json', { kind: 'completed', record: { cases: [] } });
  put(dir, 'p01-2cpu-a2.json', { kind: 'completed', record: { cases: [] } });
  put(dir, 'p01-2cpu-a1.json', { kind: 'environment', reason: 'the box was not ready' });
  put(dir, 'p03-2cpu-a1.json', { kind: 'completed', record: { cases: [] } });
  writeFileSync(path.join(dir, 'score', 'passes', 'notes.json'), '{}');
  const read = sessionPassesOf({ dir, rid: 'r1' });
  assert.equal(read.ok, true, read.reason);
  const passes = flat(read.value.attempts);
  assert.equal(passes.length, 10, 'always the ten passes');
  assert.deepEqual(passes[0], [1, '2cpu', [[1, 'environment'], [2, 'completed'], [10, 'completed']]], 'a retry and a tenth attempt, in numeric order (a2 before a10)');
  assert.deepEqual(passes[1], [2, null, []], 'a pass with no file: no attempt and no profile');
  assert.deepEqual(passes[2], [3, '2cpu', [[1, 'completed']]]);
  assert.deepEqual(read.value.completed.map(p => [p.n, p.attempt]), [[1, 2], [3, 1]], 'the first completed attempt of each pass number, never the environment one');
  const none = sessionPassesOf({ dir: path.join(dir, 'absent'), rid: 'r2' });
  assert.deepEqual([none.ok, none.value.completed.length, none.value.attempts.every(p => p.attempts.length === 0)], [true, 0, true], 'no score/passes folder: no attempt');
  writeFileSync(path.join(dir, 'score', 'passes', 'p04-8cpu-a1.json'), '{ not json');
  assert.match(sessionPassesOf({ dir, rid: 'r3' }).reason, /^r3: the pass file p04-8cpu-a1\.json is not JSON/, 'a pass file that is not JSON is a refusal naming it');
});

test('The_attempts_are_compared_with_the_records_count_and_with_the_harnesss_own_snapshot_and_a_difference_is_a_refusal', () => {
  const dir = folder();
  put(dir, 'p01-2cpu-a1.json', { kind: 'environment', reason: 'x' });
  put(dir, 'p01-2cpu-a2.json', { kind: 'completed', record: { cases: [] } });
  put(dir, 'p02-8cpu-a1.json', { kind: 'completed', record: { cases: [] } });
  const { attempts } = sessionPassesOf({ dir, rid: 'r1' }).value;
  const snapshot = file => writeFileSync(path.join(dir, 'score', 'verdict.json'), JSON.stringify(file));
  assert.match(attemptsProblem({ dir, rid: 'r1', attempts, recorded: 2 }), /^r1: score\/verdict\.json cannot be read as JSON/, 'no snapshot: refused');
  snapshot(snapshotOf(attempts));
  assert.equal(attemptsProblem({ dir, rid: 'r1', attempts, recorded: 2 }), null, 'the same attempts and the same count');
  assert.match(attemptsProblem({ dir, rid: 'r1', attempts, recorded: 3 }), /^r1: 2 pass\(es\) have a completed attempt file, and record\.json says 3 completed/, 'a pass file missing for the count');
  assert.match(attemptsProblem({ dir, rid: 'r1', attempts, recorded: null }), /^r1: record\.json holds no known count of completed passes/, 'no count in the record: its own sentence');
  const other = attempts.map(p => (p.n === 1 ? { ...p, attempts: p.attempts.map(a => ({ ...a, kind: 'completed' })) } : p));
  snapshot(snapshotOf(other));
  assert.match(attemptsProblem({ dir, rid: 'r1', attempts, recorded: 2 }), /^r1: pass 1: the attempts read from the pass files .* are not the ones the harness stored in score\/verdict\.json/, 'the harness judged an attempt otherwise: the pass is named');
  snapshot(snapshotOf(attempts.map(p => (p.n === 2 ? { ...p, profile: '2cpu' } : p))));
  assert.match(attemptsProblem({ dir, rid: 'r1', attempts, recorded: 2 }), /^r1: pass 2: /, 'a pass file renamed to the other profile');
  snapshot({ passes: [null] });
  assert.match(attemptsProblem({ dir, rid: 'r1', attempts, recorded: 2 }), /score\/verdict\.json holds no list of passes with their attempts/, 'a damaged snapshot is a refusal, never a crash');
  snapshot({ passes: [{ n: 1, attempts: [null] }] });
  assert.match(attemptsProblem({ dir, rid: 'r1', attempts, recorded: 2 }), /score\/verdict\.json holds no list of passes/);
  snapshot({ verdict: 'accepted' });
  assert.match(attemptsProblem({ dir, rid: 'r1', attempts, recorded: 2 }), /score\/verdict\.json holds no list of passes/);
});

test('Pass_files_the_harnesss_own_writer_makes_are_read_with_their_number_profile_attempt_and_kind', () => {
  const dir = folder();
  const work = path.join(dir, 'score');
  writeAttempt({ work, n: 1, profile: '2cpu', attempt: 1, body: { kind: 'environment', reason: 'the box was not ready' } });
  writeAttempt({ work, n: 1, profile: '2cpu', attempt: 2, body: { kind: 'completed', record: { cases: [] } } });
  writeAttempt({ work, n: 10, profile: '8cpu', attempt: 1, body: { kind: 'completed', record: { cases: [] } } });
  const read = sessionPassesOf({ dir, rid: 'r1' });
  assert.equal(read.ok, true, read.reason);
  const passes = flat(read.value.attempts);
  assert.deepEqual([passes[0], passes[9]], [[1, '2cpu', [[1, 'environment'], [2, 'completed']]], [10, '8cpu', [[1, 'completed']]]], 'the harness names its files pNN-<profile>-aK.json and the reader parses them');
});
