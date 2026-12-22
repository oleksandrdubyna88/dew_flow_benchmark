// The refusals of `explore.mjs coai-measure` and the publishing of the hosts file (E10 PR 1, spec 5). No vendor is called: every case here stops before the first box, and `publishHosts` only writes a file.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { main } from '../explore.mjs';
import { cmdCoaiMeasure, publishHosts } from '../lib/coai-measure-command.mjs';
import { ok } from '../../minigit-bench/lib/result.mjs';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';

const GOOD = { measuredOn: '2026-12-18', coaiMcpSha256: 'a'.repeat(64), agySha256: 'b'.repeat(64), agyVersion: '1.6.0', model: 'm', hosts: ['antigravity.google'], knownRefused: [], passes: 3 };

function io(home) {
  const said = [];
  return { said, io: { home, say: line => said.push(line) } };
}

test('Without_both_flags_it_refuses_with_exit_4_and_starts_nothing', async () => {
  for (const values of [{}, { live: true }, { 'quiet-confirmed': true }]) {
    const home = tmpDir('measure');
    const r = io(home);
    assert.equal(await cmdCoaiMeasure(values, r.io), 4);
    assert.match(r.said.join('\n'), /both --live and --quiet-confirmed/);
    assert.deepEqual(readdirSync(home), [], 'no folder was made');
  }
});

test('With_both_flags_but_no_pinned_programs_in_the_home_it_refuses_naming_them_and_makes_no_folder', async () => {
  const home = tmpDir('measure');
  const r = io(home);
  assert.equal(await cmdCoaiMeasure({ live: true, 'quiet-confirmed': true }, r.io), 4);
  assert.match(r.said.join('\n'), /pinned programs are not in place/);
  assert.deepEqual(readdirSync(home), []);
});

test('The_command_is_registered_in_explore_and_the_flags_parse_and_without_them_the_exit_is_4', async () => {
  const code = await main(['coai-measure'], { home: tmpDir('measure'), say: () => {} });
  assert.equal(code, 4);
  const code2 = await main(['coai-measure', '--live', '--quiet-confirmed'], { home: tmpDir('measure'), say: () => {} });
  assert.equal(code2, 4);
});

test('A_sound_candidate_is_published_by_a_rename_and_no_temporary_file_is_left', () => {
  const dir = tmpDir('measure');
  const file = path.join(dir, 'coai-hosts.json');
  const r = publishHosts(GOOD, file);
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), GOOD);
  assert.deepEqual(readdirSync(dir), ['coai-hosts.json']);
});

test('An_unsound_candidate_publishes_nothing_and_an_old_file_stays_as_it_was', () => {
  const dir = tmpDir('measure');
  const file = path.join(dir, 'coai-hosts.json');
  assert.equal(publishHosts(GOOD, file).ok, true);
  const before = readFileSync(file, 'utf8');
  const bad = publishHosts({ ...GOOD, hosts: ['github.com'] }, file);
  assert.equal(bad.ok, false);
  assert.match(bad.reason, /not a vendor host/);
  assert.equal(readFileSync(file, 'utf8'), before);
  assert.equal(existsSync(path.join(dir, 'none')), false);
});

const PIN = { coaiMcp: { exe: 'coai-mcp', files: { 'coai-mcp': 'a'.repeat(64) } }, agy: { version: '1.6.0', sha256: 'b'.repeat(64) } };
const VALUES = { live: true, 'quiet-confirmed': true };
const NOW = Date.UTC(2026, 11, 18, 12);
const refusedLine = host => ({ verdict: 'refused', host, port: 443, status: 403 });
/** The passes of a measurement that finds one host: the first is refused it, the second and the confirming pass are answered. */
const scriptedPasses = () => {
  const answers = [{ lines: [refusedLine('a.googleapis.com')], answered: false, verdict: 'not_reviewed' }, { lines: [], answered: true, verdict: 'proceed', model: 'm1' }, { lines: [], answered: true, verdict: 'proceed', model: 'm1' }];
  const asked = [];
  return { asked, makePass: () => async req => { asked.push(req); return ok(answers[asked.length - 1]); } };
};

/** `cmdCoaiMeasure` with every step that would touch the operator's home or the vendor replaced; `afterChecks` says whether the end checks passed. */
async function runCommand({ afterChecks, hostsFile, home = tmpDir('measure') }) {
  const said = [];
  const passes = scriptedPasses();
  const seams = { prerequisites: () => ok({ pin: PIN, view: {}, facts: {} }), fingerprints: () => ok({ agy: ok('x'), codex: ok('y') }), makePass: passes.makePass, afterChecks: async ({ io }) => { io.say('end checks ran'); return afterChecks; } };
  const code = await cmdCoaiMeasure(VALUES, { home, say: line => said.push(line), nowFn: () => NOW, hostsFile, seams });
  return { code, said, asked: passes.asked, home };
}

test('A_measurement_whose_end_checks_pass_publishes_the_hosts_file_and_exits_0', async () => {
  const hostsFile = path.join(tmpDir('measure-file'), 'coai-hosts.json');
  const r = await runCommand({ afterChecks: true, hostsFile });
  assert.equal(r.code, 0, r.said.join('\n'));
  assert.equal(r.asked.length, 3, 'two passes and the confirming pass ran');
  const published = JSON.parse(readFileSync(hostsFile, 'utf8'));
  assert.deepEqual(published.hosts, ['a.googleapis.com']);
  assert.equal(published.measuredOn, '2026-12-18');
  assert.equal(published.passes, 3);
});

test('A_measurement_whose_end_checks_fail_publishes_nothing_exits_5_and_says_so', async () => {
  const hostsFile = path.join(tmpDir('measure-file'), 'coai-hosts.json');
  const r = await runCommand({ afterChecks: false, hostsFile });
  assert.equal(r.code, 5, r.said.join('\n'));
  assert.equal(r.asked.length, 3, 'the measurement itself ran to its end');
  assert.equal(existsSync(hostsFile), false, 'no hosts file after a failed end check');
  assert.match(r.said.join('\n'), /not published/);
});

test('A_measurement_whose_end_checks_fail_leaves_an_existing_hosts_file_byte_for_byte_as_it_was', async () => {
  const dir = tmpDir('measure-file');
  const hostsFile = path.join(dir, 'coai-hosts.json');
  writeFileSync(hostsFile, `${JSON.stringify(GOOD, null, 2)}\n`);
  const before = readFileSync(hostsFile);
  const r = await runCommand({ afterChecks: false, hostsFile });
  assert.equal(r.code, 5);
  assert.equal(readFileSync(hostsFile).equals(before), true, 'the old list is the list');
  assert.deepEqual(readdirSync(dir), ['coai-hosts.json'], 'no temporary file either');
});

test('The_command_prints_the_progress_lines_of_every_pass_through_its_say_seam_before_the_end_checks_and_the_publishing', async () => {
  const r = await runCommand({ afterChecks: true, hostsFile: path.join(tmpDir('measure-file'), 'coai-hosts.json') });
  const lines = r.said;
  const at = pattern => lines.findIndex(l => pattern.test(l));
  assert.deepEqual(lines.filter(l => /pass \d/.test(l)), [
    'pass 1: allow []',
    'pass 1: verdict not_reviewed, 1 refused host, added [a.googleapis.com]',
    'pass 2: allow [a.googleapis.com]',
    'pass 2: verdict proceed, 0 refused hosts, added []',
    'confirming pass 3: allow [a.googleapis.com]',
    'confirming pass 3: verdict proceed, 0 refused hosts, added []',
  ]);
  assert.ok(at(/^confirming pass 3: verdict/) < at(/^end checks ran/), 'progress comes before the end checks');
  assert.ok(at(/^end checks ran/) < at(/hosts published/));
});
