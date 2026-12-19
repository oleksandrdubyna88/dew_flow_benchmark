// T-EP13, `refreshCopy` as a whole (E10 PR 2, spec 5.4 steps 2, 3, 5 and 6): the passes, the rules, the abort, the host's check and the log. The box is a stand-in (`stubRun`) except in the abort test, which runs a real child. No bwrap, no vendor, no network.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ok } from '../../minigit-bench/lib/result.mjs';
import { runBounded } from '../../minigit-bench/lib/run.mjs';
import { COPY_BOUNDS, COPY_PASSES, refreshCopy } from '../lib/coai-copy.mjs';
import { copySession, refreshArgs, refreshSeams, stubRun } from './coai-copy-fixture.mjs';

const torn = (git = null) => ({ ok: false, rule: 'copy-torn', git, counts: {} });
const good = { ok: true, rule: null, git: null, counts: { entries: 3 } };
const refresh = (s, run, over = {}, seamsExtra = {}) => refreshCopy({ ...refreshArgs(s, over), seams: refreshSeams(s, run, seamsExtra) });
const logLines = s => readFileSync(s.layout.files.coaiCopyLog, 'utf8').trim().split('\n').map(l => JSON.parse(l));

test('T_EP13_refresh_a_torn_pass_starts_the_next_and_the_third_pass_that_is_good_swaps', async () => {
  const s = copySession('ep13-r-torn');
  const box = stubRun(s, [torn(), torn(), good]);
  const r = await refresh(s, box.run);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.value.passes, 3);
  assert.deepEqual(s.gens(), ['new', 'new']);
});

test('T_EP13_refresh_after_the_third_torn_pass_the_rule_is_copy_torn_and_after_a_git_failure_copy_verify_and_the_old_pair_stays', async () => {
  const s = copySession('ep13-r-torn3');
  const r = await refresh(s, stubRun(s, [torn()]).run);
  assert.deepEqual([r.ok, r.reason, r.passes], [false, 'copy-torn', COPY_PASSES]);
  const viaGit = await refresh(s, stubRun(s, [torn(), torn(), torn('fsck')]).run);
  assert.deepEqual([viaGit.ok, viaGit.reason], [false, 'copy-verify']);
  assert.deepEqual(s.gens(), ['old', 'old']);
});

test('T_EP13_refresh_copy_shape_and_copy_bound_from_the_script_end_it_at_once_and_nothing_is_swapped', async () => {
  for (const rule of ['copy-shape', 'copy-bound']) {
    const s = copySession(`ep13-r-${rule}`);
    const box = stubRun(s, [{ ok: false, rule, git: null, counts: {} }]);
    const r = await refresh(s, box.run);
    assert.deepEqual([r.ok, r.reason, r.passes, box.calls.length], [false, rule, 1, 1]);
    assert.deepEqual(s.gens(), ['old', 'old']);
  }
});

test('T_EP13_refresh_a_box_that_gives_no_line_a_wrong_line_a_non_zero_exit_or_a_timeout_is_copy_error', async () => {
  const cases = {
    'no line': ok({ code: 0, signal: null, timedOut: false, stdout: '', stderr: '' }),
    'a wrong shape': ok({ code: 0, signal: null, timedOut: false, stdout: '{"ok":"yes"}\n', stderr: '' }),
    'an unknown rule': ok({ code: 0, signal: null, timedOut: false, stdout: '{"ok":false,"rule":"copy-nonsense","git":null,"counts":{}}\n', stderr: '' }),
    'a non-zero exit': ok({ code: 1, signal: null, timedOut: false, stdout: '', stderr: '' }),
    'a timeout': ok({ code: null, signal: 'SIGKILL', timedOut: true, stdout: '', stderr: '' }),
  };
  for (const [label, answer] of Object.entries(cases)) {
    const s = copySession('ep13-r-error');
    const r = await refresh(s, async () => answer);
    assert.deepEqual([r.ok, r.reason], [false, 'copy-error'], label);
    assert.deepEqual(s.gens(), ['old', 'old'], label);
  }
});

test('T_EP13_refresh_a_staging_folder_with_a_problem_is_copy_verify_and_is_removed', async () => {
  const s = copySession('ep13-r-verify');
  const evil = async () => {
    const box = stubRun(s);
    const answered = await box.run();
    symlinkSync('/etc/hostname', path.join(s.crepo, 'next', 'work', 'lnk'));
    return answered;
  };
  const r = await refresh(s, evil);
  assert.deepEqual([r.ok, r.reason], [false, 'copy-verify']);
  assert.equal(existsSync(path.join(s.crepo, 'next')), false, 'the staging folder is removed');
  assert.deepEqual(s.gens(), ['old', 'old']);
});

test('T_EP13_refresh_an_aborted_signal_before_a_pass_is_copy_abort_and_the_box_never_starts', async () => {
  const s = copySession('ep13-r-abort0');
  const box = stubRun(s);
  const controller = new AbortController();
  controller.abort();
  const r = await refresh(s, box.run, { signal: controller.signal });
  assert.deepEqual([r.ok, r.reason, box.calls.length], [false, 'copy-abort', 0]);
});

test('T_EP13_refresh_an_abort_while_the_box_runs_kills_its_tree_and_waits_for_its_end_before_it_answers_copy_abort', async () => {
  const s = copySession('ep13-r-abort1');
  let pid = null;
  let ended = false;
  const run = (exe, args, opts) => runBounded(exe, args, { ...opts, onChild: c => { pid = c.pid; opts.onChild(c); } }).then(r => { ended = true; return r; });
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 300);
  const started = Date.now();
  const r = await refreshCopy({ ...refreshArgs(s, { signal: controller.signal }), seams: refreshSeams(s, run, { argv: [process.execPath, '-e', 'setTimeout(() => {}, 120000)'] }) });
  assert.deepEqual([r.ok, r.reason], [false, 'copy-abort']);
  assert.equal(ended, true, 'the end of the box was awaited');
  assert.ok(Date.now() - started < 15_000, 'the abort did not wait for the copy timeout');
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' }, 'the box is gone');
  assert.deepEqual(s.gens(), ['old', 'old']);
});

test('T_EP13_refresh_every_refresh_adds_one_line_to_the_copy_log_with_the_fields_of_the_spec_and_the_file_is_0600', async () => {
  const s = copySession('ep13-r-log');
  await refresh(s, stubRun(s, [good]).run, { tool: 'open', id: 7 });
  await refresh(s, stubRun(s, [torn()]).run, { tool: 'review_code', id: 'x' });
  const lines = logLines(s);
  assert.equal(lines.length, 2);
  assert.deepEqual(lines.map(l => l.seq), [1, 2]);
  assert.deepEqual(Object.keys(lines[0]).sort(), ['bound', 'counts', 'git', 'id', 'ms', 'passes', 'recovered', 'rule', 't', 'tool', 'seq'].sort());
  assert.deepEqual([lines[0].tool, lines[0].id, lines[0].rule, lines[0].passes], ['open', 7, null, 1]);
  assert.deepEqual([lines[1].tool, lines[1].rule, lines[1].passes], ['review_code', 'copy-torn', COPY_PASSES]);
  assert.equal(statSync(s.layout.files.coaiCopyLog).mode & 0o777, 0o600);
  assert.ok(!JSON.stringify(lines).includes(s.root), 'no path of the host in the log');
});

test('T_EP13_refresh_never_throws_a_harness_failure_is_copy_error', async () => {
  const s = copySession('ep13-r-throws');
  const r = await refresh(s, async () => { throw new Error('the launcher broke'); });
  assert.deepEqual([r.ok, r.reason], [false, 'copy-error']);
});

test('a_copy_bound_from_the_script_carries_the_name_of_the_bound_to_the_answer_and_to_the_log', async () => {
  const s = copySession('ep13-r-bound');
  const box = stubRun(s, [{ ok: false, rule: 'copy-bound', git: null, bound: 'refs', counts: {} }]);
  const r = await refresh(s, box.run);
  assert.deepEqual([r.ok, r.reason, r.bound], [false, 'copy-bound', 'refs']);
  assert.equal(logLines(s).at(-1).bound, 'refs');
});

test('a_staging_folder_over_the_staging_bound_is_copy_bound_with_the_bound_named', async () => {
  const s = copySession('ep13-r-staged');
  const r = await refresh(s, stubRun(s).run, {}, { spec: { live: { work: '/l/w', wt: '/l/t' }, final: { work: s.layout.work, wt: s.layout.wt }, bounds: { ...COPY_BOUNDS, stagedEntries: 1 } } });
  assert.deepEqual([r.ok, r.reason, r.bound], [false, 'copy-bound', 'stagedEntries']);
});
