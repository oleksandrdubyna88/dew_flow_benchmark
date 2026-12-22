// The set-up of one live measuring pass (E10 PR 1, spec 5 step 2; E10 PR 2 step 7), without the vendor: the session folder and the stub repository, and the plan that `startCoaiSession` takes. Found by the first live run (2026-12-18): the settings
// were written before `coai/` existed, so pass 1 stopped with ENOENT; since PR 2 the shared start makes coai's folders and settings in the right order, and T-EP8 (`process-launch`) runs it.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { livePass, passPlan, prepareSession } from '../lib/coai-measure-pass.mjs';
import { loadCoaiSettings } from '../lib/coai-settings.mjs';
import { homeDir, sandboxGate, tmpDir } from '../../minigit-bench/test/helpers.mjs';

test('A_pass_session_has_the_stub_repository_and_its_plan_names_coais_part_for_the_shared_start', async () => {
  const view = loadCoaiSettings();
  assert.equal(view.ok, true, view.reason);
  const nodeDir = path.dirname(path.dirname(process.execPath));
  const ready = await prepareSession({ runDir: tmpDir('measure-pass'), k: 1 });
  assert.equal(ready.ok, true, ready.reason);
  const layout = ready.value;
  assert.equal(existsSync(path.join(layout.work, '.git', 'config')), true);
  assert.match(readFileSync(path.join(layout.work, 'PLAN.md'), 'utf8'), /^# Plan/);
  // coai's folders and settings are made by `startCoaiSession` (T-EP8): the pass makes none of them itself, so they are made once.
  assert.equal(existsSync(layout.files.coaiGitConfig), false);
  const plan = passPlan({ layout, home: '/h', nodeDir, pin: { p: 1 }, view: view.value, allow: ['a.googleapis.com'] });
  assert.deepEqual(plan, { layout, cellId: `measure-${layout.rid}`, nodeDir, operatorHome: '/h', coai: { view: view.value, hosts: ['a.googleapis.com'], pin: { p: 1 }, login: 'agy' } });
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

test('A_live_pass_with_no_login_stops_after_the_first_copy_with_a_sentence_and_leaves_no_copy_folder_no_proxy_and_no_process', async t => {
  // No vendor and no real login: the home is empty, so the pass fails at the agy login AFTER the shared start made the folders, the settings and the first copy (the real copy box). Everything it started is stopped.
  if (!sandboxGate(t)) return;
  const view = loadCoaiSettings().value;
  const runDir = tmpDir('measure-live');
  const run = livePass({ home: homeDir('measure-empty'), nodeDir: path.dirname(path.dirname(process.execPath)), pin: null, view, runDir });
  const r = await run({ allow: ['a.googleapis.com'], k: 1 });
  assert.equal(r.ok, false);
  assert.match(r.reason, /agy login/i);
  const dir = path.join(runDir, 'p1');
  assert.equal(existsSync(path.join(dir, 'crepo')), false, 'crepo/ is removed');
  assert.equal(existsSync(path.join(dir, 'cbox', 'gitconfig')), true, 'the shared start made coai\'s folders');
  assert.equal(existsSync(path.join(dir, 'coai', 'settings.json')), true, 'and wrote the settings snapshot');
  assert.equal(existsSync(path.join(dir, 'coai-copy.ndjson')), true, 'the first copy ran (its log stays)');
  assert.equal(existsSync(path.join(dir, 'cbox', 'px.sock')), false, 'the proxy socket is gone');
});
