// The vendor host list (E10 PR 1, spec 5): the candidate rule, the deny patterns, one measuring step and the shape of the file that the live measurement publishes.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { candidateOk, hostsFileProblems, loadCoaiHosts, measureStep } from '../lib/coai-hosts.mjs';
import { EGRESS_HOSTS } from '../../minigit-bench/lib/egress-hosts.mjs';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';

const refused = host => ({ verdict: 'refused', host, port: 443, status: 403 });
const good = { measuredOn: '2026-12-18', coaiMcpSha256: 'a'.repeat(64), agySha256: 'b'.repeat(64), agyVersion: '1.6.0', model: 'm', hosts: ['antigravity.google', 'cloudcode-pa.googleapis.com'], knownRefused: ['play.googleapis.com'], passes: 3 };

test('A_candidate_ends_in_googleapis_com_or_google_com_or_is_antigravity_google_and_nothing_else_is', () => {
  for (const host of ['cloudcode-pa.googleapis.com', 'oauth2.googleapis.com', 'accounts.google.com', 'antigravity.google']) assert.equal(candidateOk(host), true, host);
  for (const host of ['googleapis.com', 'google.com', 'evilgoogleapis.com', 'x.googleapis.com.evil.net', 'github.com', 'api.anthropic.com', '', 'a b.google.com', 'A.GOOGLE.COM', undefined, 5]) assert.equal(candidateOk(host), false, String(host));
});

test('A_step_splits_the_refused_hosts_into_add_known_refused_and_outside_and_each_list_is_sorted_and_unique', () => {
  const lines = [refused('b.googleapis.com'), refused('a.googleapis.com'), refused('b.googleapis.com'), refused('play.googleapis.com'), refused('update.google.com'), refused('telemetry-x.googleapis.com'),
    refused('evil.example.net'), { verdict: 'allowed', host: 'z.googleapis.com' }, { verdict: 'nonConnect', line: 'GET /' }, { verdict: 'refused' }];
  const step = measureStep({ lines, allow: [] });
  assert.deepEqual(step.add, ['a.googleapis.com', 'b.googleapis.com']);
  assert.deepEqual(step.knownRefused, ['play.googleapis.com', 'telemetry-x.googleapis.com', 'update.google.com']);
  assert.deepEqual(step.outside, ['evil.example.net']);
});

test('Each_deny_pattern_word_holds_a_host_back_and_a_plain_name_with_none_of_them_is_added', () => {
  const held = ['update.googleapis.com', 'telemetry.google.com', 'analytics.google.com', 'crash-reports.google.com', 'firebaselogging-pa.googleapis.com', 'play.googleapis.com', 'dl.google.com', 'storage.googleapis.com'];
  const step = measureStep({ lines: [...held, 'cloudcode-pa.googleapis.com'].map(refused), allow: [] });
  assert.deepEqual(step.knownRefused, [...held].sort());
  assert.deepEqual(step.add, ['cloudcode-pa.googleapis.com']);
});

test('A_host_already_in_the_allow_list_is_not_new_and_an_empty_log_teaches_nothing', () => {
  assert.deepEqual(measureStep({ lines: [refused('a.googleapis.com')], allow: ['a.googleapis.com'] }), { add: [], knownRefused: [], outside: [] });
  assert.deepEqual(measureStep({ lines: [], allow: [] }), { add: [], knownRefused: [], outside: [] });
});

test('A_sound_file_has_no_problems', () => {
  assert.deepEqual(hostsFileProblems(good), []);
});

test('Each_defect_of_a_hosts_file_is_named', () => {
  const cases = [
    [{ ...good, measuredOn: 'today' }, /measuredOn/], [{ ...good, coaiMcpSha256: 'x' }, /sha256/], [{ ...good, agyVersion: 1 }, /agyVersion/], [{ ...good, passes: 1 }, /passes/], [{ ...good, hosts: [] }, /empty/],
    [{ ...good, hosts: ['b.googleapis.com', 'a.googleapis.com'] }, /sorted/], [{ ...good, hosts: ['a.googleapis.com', 'a.googleapis.com'] }, /sorted/], [{ ...good, hosts: ['github.com'] }, /host github\.com is not a vendor host/],
    [{ ...good, hosts: ['crash.googleapis.com'] }, /matches a deny pattern/], [{ ...good, hosts: ['dl.google.com'] }, /matches a deny pattern/], [null, /measuredOn/],
  ];
  for (const [obj, pattern] of cases) assert.match(hostsFileProblems(obj).join(' | '), pattern);
});

test('A_host_that_is_in_an_arms_list_is_refused_even_if_it_were_a_vendor_name', () => {
  const [bare] = EGRESS_HOSTS.bare;
  assert.match(hostsFileProblems({ ...good, hosts: [bare] }).join('|'), /not a vendor host/);
  const arm = Object.freeze({ ...good, hosts: ['antigravity.google'] });
  assert.deepEqual(hostsFileProblems(arm), []);
});

test('loadCoaiHosts_reads_a_sound_file_and_says_what_is_wrong_with_a_missing_a_broken_and_a_defective_one', () => {
  const dir = tmpDir('hosts');
  const write = (name, text) => { const f = path.join(dir, name); writeFileSync(f, text); return f; };
  assert.equal(loadCoaiHosts(write('ok.json', JSON.stringify(good))).ok, true);
  assert.match(loadCoaiHosts(path.join(dir, 'none.json')).reason, /run explore\.mjs coai-measure first/);
  assert.match(loadCoaiHosts(write('bad.json', '{nope')).reason, /not JSON/);
  assert.match(loadCoaiHosts(write('def.json', JSON.stringify({ ...good, hosts: ['github.com'] }))).reason, /not a vendor host/);
});

test('There_is_no_committed_hosts_file_before_the_live_measurement_and_a_committed_one_must_be_sound', async () => {
  const { existsSync } = await import('node:fs');
  const { COAI_HOSTS_FILE } = await import('../lib/coai-hosts.mjs');
  if (existsSync(COAI_HOSTS_FILE)) assert.equal(loadCoaiHosts().ok, true, loadCoaiHosts().reason);
  else assert.match(loadCoaiHosts().reason, /coai-measure first/);
});

test('A_refused_host_under_a_deny_pattern_is_known_refused_even_when_it_is_no_vendor_candidate', () => {
  // Found by the live run of 2026-12-18: agy's auto-updater lives on a run.app host; it stays refused, so it is no owner question.
  const updater = 'antigravity-cli-auto-updater-974169037036.us-central1.run.app';
  const step = measureStep({ lines: [refused(updater), refused('evil.example.net')], allow: [] });
  assert.deepEqual(step.knownRefused, [updater]);
  assert.deepEqual(step.outside, ['evil.example.net']);
  assert.deepEqual(step.add, []);
});

test('Google_user_content_hosts_stay_refused_as_known_and_are_no_owner_question', () => {
  // Found by the live run of 2026-12-18 (agy fetches the account picture): googleusercontent.com serves anyone's content,
  // so it is never allowed; it stays refused and does not stop the measurement.
  const step = measureStep({ lines: [refused('lh3.googleusercontent.com'), refused('aicode.googleapis.com')], allow: [] });
  assert.deepEqual(step.knownRefused, ['lh3.googleusercontent.com']);
  assert.deepEqual(step.add, ['aicode.googleapis.com']);
  assert.deepEqual(step.outside, []);
});
