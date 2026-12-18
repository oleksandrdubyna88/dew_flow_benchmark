// The refusals of `explore.mjs coai-measure` and the publishing of the hosts file (E10 PR 1, spec 5). No vendor is called: every case here stops before the first box, and `publishHosts` only writes a file.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { main } from '../explore.mjs';
import { cmdCoaiMeasure, publishHosts } from '../lib/coai-measure-command.mjs';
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
