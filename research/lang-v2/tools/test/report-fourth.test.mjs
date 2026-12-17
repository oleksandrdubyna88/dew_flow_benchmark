// The fourth reading of the report against the registered analysis contract C (F3.S3, fix/lang-v2-report-fourth-reading; the fix plan's items 1 to 3 and its accepted gate findings G0 to G5). Every expected value is worked out by hand in its test. The pure blocks are called
// with hand-built data; the report is the render of a fixture series (`report-world.mjs`). A module that `main` lacks is loaded inside the test, so its absence is a failing test and not a failing file. No case id, blind id or case text is read or printed (D41).
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { render } from '../render.mjs';
import { defaultSpecs, specOf } from './fixture-record.mjs';
import { LOADED, hairFixture, sectionOf, world } from './report-world.mjs';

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
    csharp: { sessions: 6, environmentPasses: 2, environmentAttempts: 2, rerunPasses: 0, rerunAttempts: 0, environmentRids: ['05c1'], rerunRids: [] },
    node: { sessions: 6, environmentPasses: 1, environmentAttempts: 1, rerunPasses: 1, rerunAttempts: 2, environmentRids: ['07n1'], rerunRids: ['07n1'] },
  }, 'C#: two passes of one attempt each, both environment, neither run again; TS: one pass of three attempts, one environment, two after the first');
  assert.deepEqual(data.passRuns?.withoutFlagged, {
    csharp: { sessions: 5, environmentPasses: 2, environmentAttempts: 2, rerunPasses: 0, rerunAttempts: 0, environmentRids: ['05c1'], rerunRids: [] },
    node: { sessions: 5, environmentPasses: 0, environmentAttempts: 0, rerunPasses: 0, rerunAttempts: 0, environmentRids: [], rerunRids: [] },
  }, 'slot 2 is flagged and the whole pair is out, both sessions of task 07: five sessions of each stack, and no event on TS');
});

test('A_pass_of_one_attempt_that_did_not_complete_is_no_re_run_and_a_pass_of_three_attempts_of_which_one_completed_is_one_pass_and_two_re_run_attempts', async () => {
  const { passRunsOf } = await import('../extract-pass-runs.mjs');
  const row = (rid, passes) => ({ rid, stack: 'csharp', slot: 1, data: true, runKind: 'data', passes });
  const one = passRunsOf({ rows: [row('a1', [{ n: 1, attempts: 1, completed: 0, environment: 1 }])], flagged: [] }).all.csharp;
  assert.deepEqual([one.environmentPasses, one.environmentAttempts, one.rerunPasses, one.rerunAttempts], [1, 1, 0, 0], 'attempts 1, completed 0: an environment attempt, no re-run');
  const three = passRunsOf({ rows: [row('b2', [{ n: 1, attempts: 3, completed: 1, environment: 2 }])], flagged: [] }).all.csharp;
  assert.deepEqual([three.environmentPasses, three.environmentAttempts, three.rerunPasses, three.rerunAttempts], [1, 2, 1, 2], 'attempts 3, completed 1: one pass, two environment attempts, two attempts after the first');
  const none = passRunsOf({ rows: [row('c3', [{ n: 1, attempts: 0, completed: 0, environment: 0 }, { n: 2, attempts: 1, completed: 1, environment: 0 }])], flagged: [] }).all.csharp;
  assert.deepEqual([none.environmentPasses, none.environmentAttempts, none.rerunPasses, none.rerunAttempts, none.environmentRids, none.rerunRids], [0, 0, 0, 0, [], []], 'a pass with no attempt and a pass that completed at once hold no event, and the session is not listed');
});

test('A_session_that_is_no_data_kind_session_is_in_none_of_the_counts_nor_the_lists_while_a_data_void_is', async () => {
  const { passRunsOf } = await import('../extract-pass-runs.mjs');
  const row = ({ rid, runKind, data = true }) => ({ rid, stack: 'node', slot: 1, data, runKind, passes: [{ n: 1, attempts: 3, completed: 1, environment: 2 }] });
  const rows = [row({ rid: 'p1', runKind: 'pilot' }), row({ rid: 'a1', runKind: 'aa' }), row({ rid: 'v1', runKind: 'data', data: false })];
  const node = passRunsOf({ rows, flagged: [] });
  for (const set of [node.all.node, node.withoutFlagged.node]) {
    assert.deepEqual([set.sessions, set.environmentPasses, set.environmentAttempts, set.rerunPasses, set.rerunAttempts, set.environmentRids, set.rerunRids], [1, 1, 2, 1, 2, ['v1'], ['v1']], 'only the data-kind void (a data session that is not a data attempt): one session, one pass, two environment and two re-run attempts; the pilot and the A/A twin are in none');
  }
});

test('The_sessions_with_an_environment_attempt_and_the_sessions_with_a_re_run_pass_are_two_lists_a_pass_run_again_without_an_environment_attempt_is_in_the_second_only', async () => {
  const { passRunsOf } = await import('../extract-pass-runs.mjs');
  const row = (rid, passes) => ({ rid, stack: 'csharp', slot: 1, data: true, runKind: 'data', passes });
  const rows = [row('e1', [{ n: 1, attempts: 1, completed: 0, environment: 1 }]), row('r2', [{ n: 1, attempts: 2, completed: 2, environment: 0 }]), row('b3', [{ n: 1, attempts: 2, completed: 1, environment: 1 }])];
  const c = passRunsOf({ rows, flagged: [] }).all.csharp;
  assert.deepEqual([c.environmentRids, c.rerunRids], [['b3', 'e1'], ['b3', 'r2']], 'e1: an environment attempt, no re-run; r2: two attempts, none environment; b3: both; each list sorted');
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
  assert.deepEqual(rows, ['| C# | 6 | 2 | 2 | 0 | 0 | 05c1 | none |', '| TS | 6 | 1 | 1 | 1 | 2 | 07n1 | 07n1 |', '| C# | 5 | 2 | 2 | 0 | 0 | 05c1 | none |', '| TS | 5 | 0 | 0 | 0 | 0 | none | none |'], 'all pairs, then without the flagged pairs');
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

// ---- item 2: section 13, the culture table and the run.sh table shown over both sets of pairs (audit G1; C:499)

const cellsOf = line => line.slice(1, -1).split(' | ').map(c => c.trim());
const rowsStarting = (section, start) => section.split('\n').filter(l => l.startsWith(start)).map(cellsOf);
const RAW_ROW = { harness: 0, product: 0 };

/**
 * Packets by class and the number of packets whose case was dropped at step 1, all of them hand-made. Task 05 on C#: 05c1 (slot 1) holds two packets, one harness and one product, one judged spec-ambiguity (dropped 1); 05c2 (slot 7, ran unpaired, so the pair is flagged) two
 * product packets, one judged spec-ambiguity (dropped 1). Task 06 on C#: 06c1 (slot 5) one product packet judged not ambiguous whose case was dropped because it was judged ambiguous in another session's packet (dropped 1); 06c2 (slot 8, unpaired, flagged) one product
 * packet, dropped 0. Task 06 on TS: 06n1 (slot 5) one product packet judged spec-ambiguity (dropped 1). Culture: 06c2's scoring box was at another culture, and 05c2 scored another run.sh, both in flagged slots.
 */
const SETS_SPECS = () => [
  ...defaultSpecs(({ task, stack }) => {
    if (task === '05' && stack === 'csharp') return { accepted: false, harness: 1, product: 1, specAmbiguity: 1 };
    if (task === '06' && stack === 'csharp') return { accepted: false, product: 1, specAmbiguity: 0, dropped: 1 };
    return task === '06' && stack === 'node' ? { accepted: false, product: 1, specAmbiguity: 1 } : {};
  }),
  specOf({ slot: 7, task: '05', stack: 'csharp', attempt: 2, accepted: false, product: 2, specAmbiguity: 1, runSh: { sha256: 'a'.repeat(64) } }),
  specOf({ slot: 8, task: '06', stack: 'csharp', attempt: 2, accepted: false, product: 1, specAmbiguity: 0, culture: { scoring: 'en_US.UTF-8' } }),
];
const SETS_DROPPED = { '05': 1, '07': 0, 10: 0, '04': 0, '06': 1, '08': 0 };
let setsWorld;
const setsFixture = () => { setsWorld ??= world({ specs: SETS_SPECS(), revised: { '05c1': 'accepted', '05c2': 'accepted' }, adjudicationOver: { revised: { droppedCasesPerTask: SETS_DROPPED } } }); return setsWorld; };

test('The_revised_reading_of_a_session_keeps_its_packets_the_packets_dropped_at_step_1_and_its_failed_build_flag_for_the_sets_of_pairs', async () => {
  const { data } = await setsFixture();
  const of = rid => { const r = data.sessions.find(s => s.rid === rid).revised; return [r.packets, r.droppedCases, r.buildFailed]; };
  assert.deepEqual(['05c1', '05c2', '06c1', '06c2', '06n1', '10c1'].map(of), [[2, 1, false], [2, 1, false], [1, 1, false], [1, 0, false], [1, 1, false], [0, 0, false]]);
});

test('The_counts_without_the_flagged_pairs_are_derived_from_the_sessions_rows_and_a_step_1_count_is_given_only_where_the_files_determine_it', async () => {
  const { data } = await setsFixture();
  const all = data.adjudication.counts;
  const without = data.adjudication.counts.withoutFlagged;
  const dropped = c => c.droppedPacketsPerTask;
  assert.deepEqual([all.revised.rows, all.revised.rejectedToAccepted, all.revised.acceptedToRejected, all.revised.packets, all.revised.buildFailed, all.revised.harnessSessions, all.revised.harnessPivotalSessions], [14, 2, 0, 7, 0, ['05c1'], []],
    'fourteen data sessions; 05c1 and 05c2 turn to accepted; packets 2 + 2 + 1 + 1 + 1 = 7');
  assert.deepEqual([without?.revised.rows, without?.revised.rejectedToAccepted, without?.revised.acceptedToRejected, without?.revised.packets, without?.revised.buildFailed, without?.revised.harnessSessions, without?.revised.harnessPivotalSessions], [12, 1, 0, 4, 0, ['05c1'], []],
    'slots 7 and 8 are flagged (a session ran unpaired): twelve sessions; only 05c1 turns; packets 2 + 1 + 1 = 4');
  assert.deepEqual([dropped(all.revised), dropped(without?.revised ?? {})], [{ '04': 0, '05': 2, '06': 2, '07': 0, '08': 0, 10: 0 }, { '04': 0, '05': 1, '06': 2, '07': 0, '08': 0, 10: 0 }], 'packets dropped: task 05 1 + 1, task 06 1 + 0 + 1; without slots 7 and 8 task 05 has 1');
  const row = (rows, task, stack) => rows.find(r => r.task === task && r.stack === stack);
  assert.deepEqual(row(without?.summary.rows ?? [], '05', 'csharp'), { task: '05', stack: 'csharp', packets: 2, step1: { 'spec-ambiguity': 1, 'not-ambiguous': 1 }, step2: { product: 1, harness: 1 } },
    'the group dropped 1 + 1 = 2 packets and the file counts 2 judged ambiguous, so each session equals its bound: 05c1 alone has 1 judged ambiguous, 2 - 1 not ambiguous; step 2: 2 packets, 1 harness, 1 product');
  assert.deepEqual(row(without?.summary.rows ?? [], '06', 'csharp'), { task: '06', stack: 'csharp', packets: 1, step1: { 'spec-ambiguity': null, 'not-ambiguous': null }, step2: { product: 1, harness: 0 } },
    'the group dropped 1 + 0 = 1 packet and the file counts 0 judged ambiguous: a subset of it has no determined count, so none is given (never a guess)');
  assert.deepEqual(row(without?.summary.rows ?? [], '06', 'node'), { task: '06', stack: 'node', packets: 1, step1: { 'spec-ambiguity': 1, 'not-ambiguous': 0 }, step2: { product: 1, harness: 0 } }, 'a group kept whole has the files\' counts');
  assert.deepEqual(row(without?.summary.rows ?? [], '04', 'csharp'), { task: '04', stack: 'csharp', packets: 0, step1: { 'spec-ambiguity': 0, 'not-ambiguous': 0 }, step2: { product: 0, harness: 0 } });
  assert.deepEqual(without?.harnessByTaskStack.filter(h => h.harness + h.pivotal > 0), [{ task: '05', stack: 'csharp', harness: 1, pivotal: 0 }]);
  assert.deepEqual(Object.keys(without?.revised ?? {}).includes('droppedCasesPerTask'), false, 'the distinct cases excluded at step 1 have no session grain and are not derived');
});

test('When_no_pair_is_flagged_the_counts_without_the_flagged_pairs_are_the_counts_of_all_the_pairs', async () => {
  const specs = defaultSpecs(({ task, stack }) => {
    if (task === '04' && stack === 'node') return { accepted: false, harness: 1, product: 2, specAmbiguity: 1 };
    if (task === '10') return { accepted: false, harness: 1, product: 1 };
    if (task === '06') return { accepted: false, product: 1, specAmbiguity: stack === 'node' ? 1 : 0, dropped: 1 };
    return {};
  });
  const { data } = await world({ specs, adjudicationOver: { revised: { droppedCasesPerTask: { '05': 0, '07': 0, 10: 0, '04': 1, '06': 1, '08': 0 } } } });
  assert.deepEqual(data.flaggedSlots, [], 'the premise: no flagged pair');
  const { withoutFlagged: w, ...all } = data.adjudication.counts;
  assert.deepEqual(w?.harnessByTaskStack, all.harnessByTaskStack);
  assert.deepEqual(w?.summary.rows, all.summary.rows.map(({ task, stack, packets, step1, step2 }) => ({ task, stack, packets, step1, step2 })));
  assert.deepEqual(w?.summary.rows.find(r => r.task === '06' && r.stack === 'csharp').step1, { 'spec-ambiguity': 0, 'not-ambiguous': 1 }, 'a group kept whole has the files\' counts even where its sessions\' bounds do not add up to them (06 on C#: one packet dropped, none judged ambiguous)');
  const { droppedCasesPerTask, ...revised } = all.revised;
  assert.deepEqual(w?.revised, revised, 'every count of the sessions is the same');
});

test('Section_13_shows_its_counts_and_tables_twice_and_the_cases_excluded_at_step_1_over_all_the_pairs_only_with_the_packets_dropped_for_both', async () => {
  const { text } = await setsFixture();
  const section = sectionOf(text, 13);
  assert.deepEqual(rowsStarting(section, '| sessions with a revised row |'), [['sessions with a revised row', '14'], ['sessions with a revised row', '12']]);
  assert.deepEqual(rowsStarting(section, '| rejected, accepted on revision |'), [['rejected, accepted on revision', '2'], ['rejected, accepted on revision', '1']]);
  assert.deepEqual(rowsStarting(section, '| packets |'), [['packets', '7'], ['packets', '4']]);
  assert.deepEqual(rowsStarting(section, '| 05 | C# |'), [['05', 'C#', '4', '2', '2', '3', '1', '0'], ['05', 'C#', '2', '1', '1', '1', '1', '0']], 'task 05 on C#: judged 4, then 2 without slot 7');
  assert.deepEqual(rowsStarting(section, '| 06 | C# |'), [['06', 'C#', '2', '0', '2', '2', '0', '0'], ['06', 'C#', '1', '—', '—', '1', '0', '0']], 'task 06 on C#: the step-1 cells of a subset the files do not determine are dashes, never zeros');
  assert.deepEqual(rowsStarting(section, '| 06 | TS |'), [['06', 'TS', '1', '1', '0', '1', '0', '0'], ['06', 'TS', '1', '1', '0', '1', '0', '0']]);
  assert.deepEqual(rowsStarting(section, '| 04 | C# |'), [['04', 'C#', '0', '0', '0', '0', '0', '0'], ['04', 'C#', '0', '0', '0', '0', '0', '0']]);
  assert.deepEqual([...rowsStarting(section, '| 05 | 1 |'), ...rowsStarting(section, '| 05 | — |')], [['05', '1', '2'], ['05', '—', '1']], 'task 05: one case excluded, two packets dropped; without the flagged pairs one packet, and the distinct count is a dash');
  assert.deepEqual([...rowsStarting(section, '| 06 | 1 |'), ...rowsStarting(section, '| 06 | — |')], [['06', '1', '2'], ['06', '—', '2']]);
  assert.ok(section.includes('has no session grain') && section.includes('cannot be derived'), 'a generated sentence says what is not shown and why');
  assert.equal(section.split('*Without the flagged pairs (slots 7, 8)*').length, 2, 'the caption names the flagged slots once for the section\'s counts');
});

test('The_culture_and_run_sh_tables_are_shown_for_all_the_pairs_and_without_the_flagged_pairs_with_the_exceptions_by_rid', async () => {
  const { text, data } = await setsFixture();
  assert.deepEqual(data.culture.withoutFlagged?.perStack, { csharp: { sessions: 6, holding: 6, exceptions: [] }, node: { sessions: 6, holding: 6, exceptions: [] } });
  assert.deepEqual(data.runSh.withoutFlagged?.perStack, { csharp: { sessions: 6, holding: 6, exceptions: [] }, node: { sessions: 6, holding: 6, exceptions: [] } });
  assert.deepEqual(data.culture.perStack.csharp, { sessions: 8, holding: 7, exceptions: ['06c2'] });
  assert.deepEqual(data.runSh.perStack.csharp, { sessions: 8, holding: 7, exceptions: ['05c2'] });
  const section = sectionOf(text, 10);
  assert.deepEqual(rowsStarting(section, '| both boxes at'), [['both boxes at de_DE.UTF-8', 'C#', '7 of 8', '06c2'], ['both boxes at de_DE.UTF-8', 'TS', '6 of 6', 'none'], ['both boxes at de_DE.UTF-8', 'C#', '6 of 6', 'none'], ['both boxes at de_DE.UTF-8', 'TS', '6 of 6', 'none']]);
  assert.deepEqual(rowsStarting(section, '| scored run.sh was the frozen file |'), [['scored run.sh was the frozen file', 'C#', '7 of 8', '05c2'], ['scored run.sh was the frozen file', 'TS', '6 of 6', 'none'], ['scored run.sh was the frozen file', 'C#', '6 of 6', 'none'], ['scored run.sh was the frozen file', 'TS', '6 of 6', 'none']]);
  assert.ok(section.includes('*All pairs*') && section.includes('*Without the flagged pairs (slots 7, 8)*'));
});

const refuseCopy = async ({ change, key }) => {
  const { data } = await setsFixture();
  const copy = JSON.parse(JSON.stringify(data));
  change(copy);
  const file = path.join(tmpDir('lv2-fourth-sets'), 'data.json');
  writeFileSync(file, JSON.stringify(copy));
  const r = render({ data: file, out: tmpDir('lv2-fourth-sets-out') });
  assert.equal(r.exit, 4, `${key}: ${r.lines.join(' | ')}`);
  assert.ok(r.lines.join('\n').includes(key), `the refusal names ${key}: ${r.lines.join(' | ')}`);
};

test('The_render_refuses_a_data_file_that_lacks_a_count_of_the_second_set_naming_the_key_and_prints_no_zero_for_it', async () => {
  await refuseCopy({ change: d => { delete d.adjudication.counts.withoutFlagged; }, key: 'adjudication.counts.withoutFlagged' });
  await refuseCopy({ change: d => { delete d.adjudication.counts.withoutFlagged.revised.packets; }, key: 'adjudication.counts.withoutFlagged.revised.packets' });
  await refuseCopy({ change: d => { delete d.adjudication.counts.withoutFlagged.summary.rows[1].step2.harness; }, key: 'adjudication.counts.withoutFlagged.summary.rows[1].step2.harness' });
  await refuseCopy({ change: d => { d.adjudication.counts.withoutFlagged.summary.rows[0].step1['spec-ambiguity'] = 'one'; }, key: 'adjudication.counts.withoutFlagged.summary.rows[0].step1.spec-ambiguity' });
  await refuseCopy({ change: d => { delete d.adjudication.counts.revised.droppedPacketsPerTask['05']; }, key: 'adjudication.counts.revised.droppedPacketsPerTask.05' });
  await refuseCopy({ change: d => { delete d.culture.withoutFlagged; }, key: 'culture.withoutFlagged' });
  await refuseCopy({ change: d => { d.runSh.withoutFlagged.perStack.node.holding = 'six'; }, key: 'runSh.withoutFlagged.perStack.node.holding' });
});

// ---- item 1: every measure of every known and original task, listed (C:146, C:169-170, D29)

const MODEL = 'claude-sonnet-5-5';
/** The table rows of a group listing of section 8 for one measure label and a task: cells `[measure, task, kind, C# primary, TS primary, ratio primary, C# revised, TS revised, ratio revised]`, in the order of the sets. */
const listingRows = ({ section, label, task }) => section.split('\n').filter(l => l.startsWith(`| ${label} | ${task} |`)).map(cellsOf);
const ratiosIn = rows => rows.map(r => [r[5], r[8]]);

test('Section_8_lists_every_measure_for_each_known_and_original_task_in_both_sets_with_the_direction_words_and_the_missing_counts', async () => {
  const { text } = await hairFixture();
  const section = sectionOf(text, 8);
  assert.deepEqual(ratiosIn(listingRows({ section, label: 'CPC', task: '05' })), [['1.00 (C# higher)', '1.00 (C# higher)'], ['1.00 (C# higher)', '1.00 (C# higher)']], 'known task 05, cost 1.004 over 1, in both sets');
  assert.deepEqual(ratiosIn(listingRows({ section, label: 'CPC_all', task: '07' })), [['1.00 (C# cheaper)', '1.00 (C# cheaper)'], ['1.00 (C# cheaper)', '1.00 (C# cheaper)']], 'original task 07, 0.996 over 1');
  assert.deepEqual(ratiosIn(listingRows({ section, label: 'wall', task: '04' }))[0], ['1.00 (C# longer)', '1.00 (C# longer)'], 'original task 04, wall 1001 over 1000');
  assert.deepEqual(ratiosIn(listingRows({ section, label: 'wall', task: '06' }))[0], ['1.00 (C# shorter)', '1.00 (C# shorter)'], 'known task 06, wall 999 over 1000');
  assert.deepEqual(ratiosIn(listingRows({ section, label: 'model_api', task: '06' }))[0], ['1.00 (C# longer)', '1.00 (C# longer)'], 'model_api 601 over 600');
  assert.deepEqual(ratiosIn(listingRows({ section, label: 'active − model_api', task: '10' }))[0], ['1.00 (C# longer)', '1.00 (C# longer)'], 'active − model_api 401 over 400');
  assert.deepEqual(ratiosIn(listingRows({ section, label: `tokens (${MODEL}, input)`, task: '08' }))[0], ['1.00 (C# more)', '1.00 (C# more)'], 'input tokens 5002 over 5000');
  assert.deepEqual(ratiosIn(listingRows({ section, label: `tokens (${MODEL}, output)`, task: '05' }))[0], ['1.00 (C# fewer)', '1.00 (C# fewer)'], 'output tokens 2499 over 2500');
  assert.deepEqual(listingRows({ section, label: 'success rate', task: '10' })[0].slice(3, 6), ['1 of 1', '1 of 1', '1.00'], 'the success rate: accepted over data attempts, both stacks accepted the one attempt');
  assert.ok(listingRows({ section, label: 'wall', task: '04' })[0][3].endsWith('(missing 0)') && listingRows({ section, label: 'wall', task: '04' })[0][4].endsWith('(missing 0)'), 'the missing count stands beside the value of a time, none included');
});

test('Section_8_holds_one_row_for_each_measure_and_task_of_each_group_and_each_set_and_no_summary_line', async () => {
  const { text, data } = await hairFixture();
  const section = sectionOf(text, 8);
  const labels = ['CPC', 'CPC_all', 'success rate', 'wall', 'model_api', 'active − model_api', ...['input', 'output', 'cache read', 'cache write'].map(k => `tokens (${MODEL}, ${k})`)];
  assert.deepEqual(data.tokenModels, [MODEL], 'the premise: one model, so ten measures');
  let group = null;
  const found = [];
  for (const line of section.split('\n')) {
    if (line.startsWith('**Known tasks')) group = 'known';
    if (line.startsWith('**Original tasks')) group = 'original';
    const cells = line.startsWith('| ') ? cellsOf(line) : [];
    if (group !== null && labels.includes(cells[0])) found.push([group, cells[1]]);
  }
  const count = (g, tasks) => found.filter(([group, task]) => group === g && tasks.includes(task)).length;
  assert.equal(count('known', ['05', '06']), 2 * 10 * 2, 'two sets, ten measures, two known tasks');
  assert.equal(count('original', ['04', '07', '08', '10']), 2 * 10 * 4, 'two sets, ten measures, four original tasks');
  assert.equal(found.length, 2 * 10 * 2 + 2 * 10 * 4, 'and each group lists its own tasks only');
  assert.equal(/\bmedian\b|geometric mean/i.test(section), false, 'no summary line');
  const plain = section.split('\n').filter(l => l.startsWith('| ')).join('\n').replaceAll('undefined: ', '');
  assert.equal(['NaN', 'Infinity', 'undefined'].some(word => plain.includes(word)), false, 'no NaN, no Infinity, no undefined value');
});

/** Task 04: TS wall 0 with C# at 1000 (the TS value is zero); task 06: both walls 0 (both zero). */
const ZERO_SPECS = () => defaultSpecs(({ task, stack }) => {
  if (task === '04') return { wall: stack === 'csharp' ? 1000 : 0 };
  return task === '06' ? { wall: 0 } : {};
});

test('A_ratio_with_a_TS_value_of_zero_and_one_with_both_values_zero_are_undefined_with_their_reason_in_the_listings_never_one_and_never_Infinity', async () => {
  const { text } = await world({ specs: ZERO_SPECS() });
  const section = sectionOf(text, 8);
  assert.deepEqual(ratiosIn(listingRows({ section, label: 'wall', task: '04' })), [['undefined: the TS value is 0', 'undefined: the TS value is 0'], ['undefined: the TS value is 0', 'undefined: the TS value is 0']], 'C# 1000 over TS 0');
  assert.deepEqual(ratiosIn(listingRows({ section, label: 'wall', task: '06' })), [['undefined: the TS value is 0', 'undefined: the TS value is 0'], ['undefined: the TS value is 0', 'undefined: the TS value is 0']], 'both zero: undefined, not 1.00');
  assert.equal(/Infinity|NaN/.test(section), false);
  assert.ok(ratiosIn(listingRows({ section, label: 'model_api', task: '04' })).every(([p, r]) => p === '1.00' && r === '1.00'), 'the other measures of the same task are untouched');
});
