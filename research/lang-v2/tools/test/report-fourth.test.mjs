// The fourth reading of the report against the registered analysis contract C (F3.S3, fix/lang-v2-report-fourth-reading; the fix plan's items 1 to 3 and its accepted gate findings G0 to G5). Every expected value is worked out by hand in its test. The pure blocks are called
// with hand-built data; the report is the render of a fixture series (`report-world.mjs`). A module that `main` lacks is loaded inside the test, so its absence is a failing test and not a failing file. No case id, blind id or case text is read or printed (D41).
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { render } from '../render.mjs';
import { defaultSpecs } from './fixture-record.mjs';
import { LOADED, sectionOf, world } from './report-world.mjs';

// ---- item 3: the pass-level environment attempts and re-runs, per stack, over both sets of pairs (audit G0)

/**
 * Two sessions carry the events. 05 on C# (slot 1, not flagged): passes 4 and 9 are a single environment attempt each (attempts 1, completed 0, environment 1: an environment failure that was not run again). 07 on TS (slot 2, under foreign load, so flagged):
 * pass 1 holds three attempt files, environment, completed, completed (attempts 3, completed 2, environment 1: one pass run more than once, two attempts after the first).
 */
const RERUN_SPECS = () => defaultSpecs(({ task, stack }) => {
  if (task === '05' && stack === 'csharp') return { envPasses: [4, 9] };
  return task === '07' && stack === 'node' ? { retry: [], runFlags: [LOADED], flags: [LOADED] } : {};
});
let rerunWorld;
const rerunFixture = () => { rerunWorld ??= world({ specs: RERUN_SPECS() }); return rerunWorld; };

test('The_extraction_counts_per_stack_the_passes_with_an_environment_attempt_the_environment_attempts_and_the_passes_run_more_than_once_over_both_sets_of_pairs', async () => {
  const { data } = await rerunFixture();
  assert.deepEqual(data.passRuns?.all, {
    csharp: { sessions: 6, environmentPasses: 2, environmentAttempts: 2, rerunPasses: 0, rerunAttempts: 0, rids: ['05c1'] },
    node: { sessions: 6, environmentPasses: 1, environmentAttempts: 1, rerunPasses: 1, rerunAttempts: 2, rids: ['07n1'] },
  }, 'C#: two passes of one attempt each, both environment, neither run again; TS: one pass of three attempts, one environment, two after the first');
  assert.deepEqual(data.passRuns?.withoutFlagged, {
    csharp: { sessions: 5, environmentPasses: 2, environmentAttempts: 2, rerunPasses: 0, rerunAttempts: 0, rids: ['05c1'] },
    node: { sessions: 5, environmentPasses: 0, environmentAttempts: 0, rerunPasses: 0, rerunAttempts: 0, rids: [] },
  }, 'slot 2 is flagged and the whole pair is out, both sessions of task 07: five sessions of each stack, and no event on TS');
});

test('A_pass_of_one_attempt_that_did_not_complete_is_no_re_run_and_a_pass_of_three_attempts_of_which_one_completed_is_one_pass_and_two_re_run_attempts', async () => {
  const { passRunsOf } = await import('../extract-pass-runs.mjs');
  const row = (rid, passes) => ({ rid, stack: 'csharp', slot: 1, data: true, passes });
  const one = passRunsOf({ rows: [row('a1', [{ n: 1, attempts: 1, completed: 0, environment: 1 }])], flagged: [] }).all.csharp;
  assert.deepEqual([one.environmentPasses, one.environmentAttempts, one.rerunPasses, one.rerunAttempts], [1, 1, 0, 0], 'attempts 1, completed 0: an environment attempt, no re-run');
  const three = passRunsOf({ rows: [row('b2', [{ n: 1, attempts: 3, completed: 1, environment: 2 }])], flagged: [] }).all.csharp;
  assert.deepEqual([three.environmentPasses, three.environmentAttempts, three.rerunPasses, three.rerunAttempts], [1, 2, 1, 2], 'attempts 3, completed 1: one pass, two environment attempts, two attempts after the first');
  const none = passRunsOf({ rows: [row('c3', [{ n: 1, attempts: 0, completed: 0, environment: 0 }, { n: 2, attempts: 1, completed: 1, environment: 0 }])], flagged: [] }).all.csharp;
  assert.deepEqual([none.environmentPasses, none.environmentAttempts, none.rerunPasses, none.rerunAttempts, none.rids], [0, 0, 0, 0, []], 'a pass with no attempt and a pass that completed at once hold no event, and the session is not listed');
});

test('The_extraction_keeps_the_class_of_each_attempt_it_reads_as_a_count_of_environment_attempts_in_each_pass_of_a_session', async () => {
  const { data } = await rerunFixture();
  const passesOf = rid => data.sessions.find(s => s.rid === rid).passes;
  assert.deepEqual(passesOf('07n1').find(p => p.n === 1), { n: 1, profile: '2cpu', attempts: 3, completed: 2, environment: 1 }, 'three attempt files: environment, completed, completed');
  assert.deepEqual(passesOf('05c1').filter(p => p.environment > 0).map(p => [p.n, p.attempts, p.completed, p.environment]), [[4, 1, 0, 1], [9, 1, 0, 1]]);
  assert.ok(passesOf('10c1').every(p => p.environment === 0 && p.attempts === 1), 'a session with no event has none');
});

test('Section_6_shows_the_pass_level_counts_per_stack_for_all_pairs_and_without_the_flagged_pairs_beside_the_whole_session_count_and_says_what_each_is', async () => {
  const { text } = await rerunFixture();
  const section = sectionOf(text, 6);
  const rows = section.split('\n').filter(l => l.startsWith('| C# |') || l.startsWith('| TS |'));
  assert.deepEqual(rows, ['| C# | 6 | 2 | 2 | 0 | 0 | 05c1 |', '| TS | 6 | 1 | 1 | 1 | 2 | 07n1 |', '| C# | 5 | 2 | 2 | 0 | 0 | 05c1 |', '| TS | 5 | 0 | 0 | 0 | 0 | none |'], 'all pairs, then without the flagged pairs');
  assert.ok(section.includes('Passes with an environment attempt') && section.includes('Re-run attempts'), 'the columns are named');
  assert.ok(section.includes('Unscored: environment'), 'the whole-session count stands in the same section');
  assert.ok(section.includes('a pass is run again whole when nothing was judged in it'), 'the sentence says what a pass-level environment failure is and what is done');
});

test('The_render_refuses_a_data_file_that_lacks_the_pass_level_counts_naming_the_key_and_prints_no_zero_for_them', async () => {
  const { data } = await rerunFixture();
  const { passRuns, ...without } = data;
  const bad = path.join(tmpDir('lv2-fourth-bad'), 'data.json');
  writeFileSync(bad, JSON.stringify(without));
  const r = render({ data: bad, out: tmpDir('lv2-fourth-out') });
  assert.equal(r.exit, 4, r.lines.join('\n'));
  assert.ok(r.lines.join('\n').includes('passRuns'), r.lines.join('\n'));
  const wrong = path.join(tmpDir('lv2-fourth-bad'), 'data.json');
  writeFileSync(wrong, JSON.stringify({ ...data, passRuns: { ...passRuns, withoutFlagged: { ...passRuns.withoutFlagged, node: { ...passRuns.withoutFlagged.node, rerunAttempts: 'two' } } } }));
  const r2 = render({ data: wrong, out: tmpDir('lv2-fourth-out') });
  assert.equal(r2.exit, 4, r2.lines.join('\n'));
  assert.ok(r2.lines.join('\n').includes('passRuns.withoutFlagged.node.rerunAttempts'), r2.lines.join('\n'));
});
