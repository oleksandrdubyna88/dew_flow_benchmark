// The control flow of the host measurement (E10 PR 1, spec 5 steps 2-6), with scripted passes: no box, no network.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measureHosts } from '../lib/coai-measure.mjs';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';

const refused = host => ({ verdict: 'refused', host, port: 443, status: 403 });
const answer = (lines, verdict = 'proceed', model = 'm1') => ok({ lines: lines.map(refused), answered: verdict !== 'not_reviewed', verdict, model });

/** A runPass that answers from a script by call number and records what it was asked. */
function script(answers) {
  const asked = [];
  const runPass = async req => { asked.push(req); const a = answers[asked.length - 1]; return typeof a === 'function' ? a(req) : a; };
  return { asked, runPass };
}

test('Two_hosts_are_found_over_two_passes_and_the_confirming_pass_with_exactly_them_passes', async () => {
  const s = script([answer(['a.googleapis.com', 'play.googleapis.com'], 'not_reviewed'), answer(['b.google.com'], 'not_reviewed'), answer([], 'proceed'), answer([], 'revise')]);
  const r = await measureHosts({ runPass: s.runPass });
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(r.value.hosts, ['a.googleapis.com', 'b.google.com']);
  assert.deepEqual(r.value.knownRefused, ['play.googleapis.com']);
  assert.equal(r.value.passes, 4);
  assert.deepEqual(s.asked.map(a => [a.allow, a.confirming]), [[[], false], [['a.googleapis.com'], false], [['a.googleapis.com', 'b.google.com'], false], [['a.googleapis.com', 'b.google.com'], true]]);
});

test('A_host_outside_the_vendor_names_stops_the_measurement_with_exit_2_and_names_it', async () => {
  const s = script([answer(['a.googleapis.com', 'evil.example.net'], 'not_reviewed')]);
  const r = await measureHosts({ runPass: s.runPass });
  assert.equal(r.ok, false);
  assert.equal(r.exit, 2);
  assert.deepEqual(r.outside, ['evil.example.net']);
  assert.equal(s.asked.length, 1);
});

test('No_refused_host_and_no_answer_stops_and_says_dns', async () => {
  const r = await measureHosts({ runPass: script([answer([], 'not_reviewed')]).runPass });
  assert.equal(r.exit, 2);
  assert.match(r.reason, /name resolution/);
});

test('A_pass_that_adds_nothing_and_gets_no_answer_stops_so_the_loop_cannot_spin', async () => {
  const r = await measureHosts({ runPass: script([answer(['a.googleapis.com'], 'not_reviewed'), answer(['play.googleapis.com'], 'not_reviewed')]).runPass });
  assert.equal(r.ok, false);
  assert.match(r.reason, /added no host/);
});

test('Six_passes_without_an_answer_stop', async () => {
  const hosts = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(x => `${x}.googleapis.com`);
  const s = script(hosts.map(h => answer([h], 'not_reviewed')));
  const r = await measureHosts({ runPass: s.runPass });
  assert.equal(r.ok, false);
  assert.match(r.reason, /6 passes/);
  assert.equal(s.asked.length, 6);
});

test('A_confirming_pass_that_finds_a_new_host_or_gets_no_answer_or_cannot_run_publishes_nothing', async () => {
  const first = answer(['a.googleapis.com'], 'not_reviewed');
  const found = answer([], 'proceed');
  for (const confirming of [answer(['c.googleapis.com'], 'proceed'), answer([], 'not_reviewed'), fail('the box died')]) {
    const r = await measureHosts({ runPass: script([first, found, confirming]).runPass });
    assert.equal(r.ok, false);
    assert.equal(r.exit, 2);
  }
});

test('A_pass_that_cannot_run_stops_with_its_reason_and_an_answer_with_an_empty_allow_list_is_not_a_list', async () => {
  assert.match((await measureHosts({ runPass: script([fail('no login')]).runPass })).reason, /pass 1 could not run: no login/);
  assert.match((await measureHosts({ runPass: script([answer([], 'proceed')]).runPass })).reason, /empty allow list/);
});

test('The_known_refused_of_the_confirming_pass_are_kept_too', async () => {
  const r = await measureHosts({ runPass: script([answer(['a.googleapis.com'], 'not_reviewed'), answer(['crash.google.com'], 'proceed'), answer(['telemetry.google.com'], 'good_enough', 'm2')]).runPass });
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(r.value.knownRefused, ['crash.google.com', 'telemetry.google.com']);
  assert.equal(r.value.model, 'm2');
});
