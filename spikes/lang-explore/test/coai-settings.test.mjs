// E10 PR 1 (spec 6, EP-D11): the settings snapshot of coai. The committed view is checked by its policy; the writer is shared with the tests' own settings (which add `executablePath` for a fake CLI).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { layoutPaths } from '../../minigit-bench/lib/sandbox.mjs';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';
import { COAI_SETTINGS_FILE, loadCoaiSettings, settingsProblems, snapshotBytes, writeCoaiSettings } from '../lib/coai-settings.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');
const ROW = { id: 'antigravity', runtime: 'antigravity', plan: true, code: true, document: true, feature: false };
const viewOf = snapshot => ({ decidedOn: '2026-12-18', reason: 'test', snapshot, sha256: sha(snapshotBytes(snapshot)) });
const GOOD = { COAI_VENDORS: [ROW], COAI_CONS_ENABLED: '0', COAI_CONSASK_ENABLED: '0' };
const withRow = extra => viewOf({ ...GOOD, COAI_VENDORS: [{ ...ROW, ...extra }] });

test('The_committed_snapshot_is_read_passes_the_policy_and_its_sha256_is_the_hash_of_its_bytes', () => {
  const r = loadCoaiSettings(COAI_SETTINGS_FILE);
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(settingsProblems(r.value), []);
  assert.equal(r.value.sha256, sha(snapshotBytes(r.value.snapshot)));
  assert.deepEqual(r.value.snapshot, { COAI_VENDORS: [{ ...ROW, model: 'gemini-4-neon-low' }], COAI_CONS_ENABLED: '0', COAI_CONSASK_ENABLED: '0' });
});

test('The_snapshot_bytes_are_two_space_indented_json_with_one_final_newline', () => {
  assert.equal(snapshotBytes({ a: 1 }), '{\n  "a": 1\n}\n');
});

test('Each_way_to_widen_the_snapshot_is_one_named_problem', () => {
  const cases = [
    [viewOf({ ...GOOD, COAI_DATA_SIDE: 'x' }), /COAI_DATA_SIDE/],
    [viewOf({ ...GOOD, COAI_VENDORS: [ROW, { ...ROW, id: 'codex', runtime: 'codex' }] }), /exactly one vendor row/],
    [viewOf({ ...GOOD, COAI_VENDORS: [{ ...ROW, runtime: 'codex' }] }), /runtime/],
    [withRow({ key: 'x' }), /'key'/],
    [withRow({ baseUrl: 'http://x' }), /'baseUrl'/],
    [withRow({ executablePath: '/x' }), /'executablePath'/],
    [withRow({ remoteVendor: 'x' }), /'remoteVendor'/],
    [withRow({ apiSecret: 'x' }), /name 'apiSecret'/],
    [{ ...viewOf(GOOD), sha256: '0'.repeat(64) }, /sha256/],
  ];
  for (const [view, pattern] of cases) assert.match(settingsProblems(view).join('|'), pattern, String(pattern));
});

test('A_credential_shaped_value_in_the_snapshot_is_a_problem_that_does_not_echo_it', () => {
  const planted = `${'ya'}29.${'Zz4_-'.repeat(8)}`;
  const problems = settingsProblems(withRow({ model: planted }));
  assert.match(problems.join('|'), /credential/);
  assert.equal(problems.join('|').includes(planted), false);
});

test('A_model_name_is_allowed_on_the_row', () => {
  assert.deepEqual(settingsProblems(withRow({ model: 'some-model-name' })), []);
});

function sessionWithCoaiDir() {
  const layout = layoutPaths(tmpDir('coai-settings'), 's1');
  mkdirSync(layout.coai, { recursive: true });
  return layout;
}

test('The_writer_writes_the_snapshot_bytes_with_mode_0600_and_a_second_write_is_refused', () => {
  const layout = sessionWithCoaiDir();
  const view = viewOf(GOOD);
  const r = writeCoaiSettings({ layout, view });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.value, layout.files.coaiSettings);
  assert.equal(readFileSync(layout.files.coaiSettings, 'utf8'), snapshotBytes(GOOD));
  assert.equal(statSync(layout.files.coaiSettings).mode & 0o777, 0o600);
  const again = writeCoaiSettings({ layout, view });
  assert.equal(again.ok, false);
  assert.match(again.reason, /already exists/);
});

test('The_writer_takes_a_tests_own_settings_with_an_executable_path_because_the_policy_is_the_committed_views_not_the_writers', () => {
  const layout = sessionWithCoaiDir();
  const view = withRow({ executablePath: '/fake/cli' });
  assert.equal(writeCoaiSettings({ layout, view }).ok, true);
  assert.match(readFileSync(layout.files.coaiSettings, 'utf8'), /executablePath/);
});

test('A_view_whose_sha256_is_not_the_hash_of_its_snapshot_is_refused_and_nothing_is_written', () => {
  const layout = sessionWithCoaiDir();
  const r = writeCoaiSettings({ layout, view: { ...viewOf(GOOD), sha256: 'f'.repeat(64) } });
  assert.equal(r.ok, false);
  assert.match(r.reason, /sha256/);
  assert.throws(() => statSync(layout.files.coaiSettings), /ENOENT/);
});

test('An_unreadable_or_malformed_view_file_is_a_refusal_not_a_throw', () => {
  const dir = tmpDir('coai-settings-bad');
  assert.equal(loadCoaiSettings(path.join(dir, 'none.json')).ok, false);
  const bad = path.join(dir, 'bad.json');
  writeFileSync(bad, '{"snapshot": 3}');
  assert.equal(loadCoaiSettings(bad).ok, false);
});

test('The_committed_agy_row_names_the_model_the_operator_s_own_plan_and_code_reviewer_uses', () => {
  // Found by the live run of 2026-12-18: coai's built-in default agy model is unknown to the pinned agy 1.6.0, which then
  // refuses before any review. The row names the model of the operator's own agy reviewer row (plan and code stages).
  const r = loadCoaiSettings(COAI_SETTINGS_FILE);
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.value.snapshot.COAI_VENDORS[0].model, 'gemini-4-neon-low');
});
