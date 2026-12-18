// The set-up of one live measuring pass (E10 PR 1, spec 5 step 2), without the vendor: the session folder, the stub
// repository, coai's folders and the settings snapshot are all in place before the box would start. Found by the first live
// run (2026-12-18): the settings were written before `coai/` existed, so pass 1 stopped with ENOENT.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { readySession } from '../lib/coai-measure-pass.mjs';
import { loadCoaiSettings, snapshotBytes } from '../lib/coai-settings.mjs';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';

test('A_pass_session_has_coai_folders_the_stub_repository_and_the_written_settings_snapshot', async () => {
  const view = loadCoaiSettings();
  assert.equal(view.ok, true, view.reason);
  const ready = await readySession({ runDir: tmpDir('measure-pass'), k: 1, view: view.value, nodeDir: path.dirname(path.dirname(process.execPath)) });
  assert.equal(ready.ok, true, ready.reason);
  const layout = ready.value;
  assert.equal(readFileSync(layout.files.coaiSettings, 'utf8'), snapshotBytes(view.value.snapshot));
  assert.equal(existsSync(path.join(layout.work, '.git', 'config')), true);
  assert.equal(existsSync(layout.files.coaiGitConfig), true);
});

test('The_model_of_a_pass_is_the_one_coai_recorded_for_the_answered_agy_review', async () => {
  // Found by the live run of 2026-12-18: the providers answer has no model, so the published list said "unknown".
  const { answeredModel } = await import('../lib/coai-measure-pass.mjs');
  const line = o => JSON.stringify({ provider: 'antigravity', role: 'PlanCritique', ...o });
  assert.equal(answeredModel([line({ model: 'x', outcome: 'exit 1: no' }), line({ model: 'gemini-4-neon-low', outcome: 'ok' })].join('\n')), 'gemini-4-neon-low');
  assert.equal(answeredModel(line({ model: 'x', outcome: 'exit 1: no' })), null);
  assert.equal(answeredModel('not json\n'), null);
  assert.equal(answeredModel(line({ model: 'bad name with spaces', outcome: 'ok' })), null);
});
