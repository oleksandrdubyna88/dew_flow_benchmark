// What the host makes for coai's box (E10 PR 1): the folders, the host-owned git config, the wrapper `git`, and the refusals. The box itself is started by the sandbox tests (coai-bridge-box, coai-git-box).
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { COAI_GIT_CONFIG } from '../lib/coai-box.mjs';
import { loadCoaiPin } from '../lib/coai-pin.mjs';
import { PROC_SOURCE, hostAgyCheck, prepareCoaiDirs, startCoaiBox } from '../lib/coai-launch.mjs';
import { layoutPaths } from '../../minigit-bench/lib/sandbox.mjs';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';

const harness = name => fileURLToPath(new URL(`../harness/${name}`, import.meta.url));
const SOURCES = { boxInit: fileURLToPath(new URL('../../minigit-bench/harness/box-init.mjs', import.meta.url)), coaiGit: harness('coai-git.mjs') };
const mode = p => statSync(p).mode & 0o777;

function bare() {
  const layout = layoutPaths(tmpDir('launch'), 's1');
  mkdirSync(path.join(layout.work, '.git'), { recursive: true });
  writeFileSync(path.join(layout.work, '.git', 'config'), '[core]\n');
  return layout;
}

test('The_folders_and_files_are_made_with_the_modes_the_spec_gives_and_the_git_config_is_the_host_text', () => {
  const layout = bare();
  const made = prepareCoaiDirs({ layout, nodeDir: '/opt/node', harnessSources: SOURCES });
  assert.equal(made.ok, true, made.reason);
  assert.equal(mode(layout.wt), 0o755);
  for (const d of [layout.coai, path.join(layout.coai, 'local'), layout.cbox, path.join(layout.cbox, 'bin')]) assert.equal(mode(d), 0o700, d);
  assert.equal(readFileSync(layout.files.coaiGitConfig, 'utf8'), COAI_GIT_CONFIG);
  assert.equal(mode(layout.files.coaiGitConfig), 0o444);
  assert.equal(mode(layout.files.coaiGitBin), 0o555);
  assert.equal(mode(layout.files.coaiGitGuard), 0o444);
  assert.equal(readFileSync(layout.files.cboxInit, 'utf8'), readFileSync(SOURCES.boxInit, 'utf8'));
  assert.equal(readFileSync(layout.files.coaiGitGuard, 'utf8'), readFileSync(SOURCES.coaiGit, 'utf8'));
});

test('The_wrapper_git_runs_the_guard_with_the_real_git_the_session_git_dir_and_coais_folder_and_quotes_every_word', () => {
  const layout = bare();
  prepareCoaiDirs({ layout, nodeDir: '/opt/no de', harnessSources: SOURCES, realGit: '/usr/bin/git' });
  const text = readFileSync(layout.files.coaiGitBin, 'utf8');
  assert.equal(text, `#!/bin/sh\nexec '/opt/no de/bin/node' ${layout.files.coaiGitGuard} /usr/bin/git ${layout.work}/.git ${layout.coai} -- "$@"\n`);
});

test('A_work_folder_whose_dot_git_is_a_link_a_file_or_missing_or_whose_config_is_not_a_regular_file_is_refused_and_nothing_is_made', () => {
  const asLink = bare();
  const real = path.join(path.dirname(asLink.dir), 'elsewhere-git');
  mkdirSync(real);
  writeFileSync(path.join(real, 'config'), '');
  const linked = layoutPaths(tmpDir('launch'), 's1');
  mkdirSync(linked.work, { recursive: true });
  symlinkSync(real, path.join(linked.work, '.git'));
  const asFile = layoutPaths(tmpDir('launch'), 's1');
  mkdirSync(asFile.work, { recursive: true });
  writeFileSync(path.join(asFile.work, '.git'), 'gitdir: x\n');
  const none = layoutPaths(tmpDir('launch'), 's1');
  mkdirSync(none.work, { recursive: true });
  const configDir = layoutPaths(tmpDir('launch'), 's1');
  mkdirSync(path.join(configDir.work, '.git', 'config'), { recursive: true });
  for (const layout of [linked, asFile, none, configDir]) {
    const r = prepareCoaiDirs({ layout, nodeDir: '/opt/node', harnessSources: SOURCES });
    assert.equal(r.ok, false);
    assert.match(r.reason, /is not a real directory with a regular config file/);
    assert.throws(() => statSync(layout.cbox), 'no folder was made');
  }
});

test('A_second_call_for_the_same_session_is_refused_and_changes_nothing', () => {
  const layout = bare();
  assert.equal(prepareCoaiDirs({ layout, nodeDir: '/opt/node', harnessSources: SOURCES }).ok, true);
  chmodSync(layout.files.coaiGitConfig, 0o444);
  const again = prepareCoaiDirs({ layout, nodeDir: '/opt/node', harnessSources: SOURCES });
  assert.equal(again.ok, false);
  assert.match(again.reason, /prepared before/);
});

test('The_box_does_not_start_when_the_pin_is_not_in_place_and_no_process_is_spawned', () => {
  const layout = bare();
  prepareCoaiDirs({ layout, nodeDir: '/opt/node', harnessSources: SOURCES });
  const loaded = loadCoaiPin();
  assert.equal(loaded.ok, true, loaded.reason);
  const pin = loaded.value;
  const r = startCoaiBox({ layout, operatorHome: tmpDir('home'), nodeDir: '/opt/node', pin, cellId: 'c1' });
  assert.equal(r.ok, false);
  assert.match(r.reason, /pinned coai-mcp and agy are not in place/);
});

test('The_host_agy_check_passes_on_exit_0_with_any_answer_and_fails_on_a_sign_in_error', async () => {
  // Found by the live run of 2026-12-18: agy in plan mode answers with a plan, not the word OK, so the old check failed on a
  // working login. The check is about the sign-in, not about the answer's words.
  const dir = tmpDir('hostcheck');
  const fake = (name, body) => { const p = path.join(dir, name); writeFileSync(p, `#!/bin/sh\n${body}\n`); chmodSync(p, 0o755); return p; };
  const plan = await hostAgyCheck({ operatorHome: dir, agyBinary: fake('plan', 'echo "I have created the implementation plan."; exit 0') });
  assert.equal(plan.ok && plan.value.passed, true);
  const auth = await hostAgyCheck({ operatorHome: dir, agyBinary: fake('auth', 'echo "error: authentication required" >&2; exit 1') });
  assert.equal(auth.ok && auth.value.passed, false);
  const silent = await hostAgyCheck({ operatorHome: dir, agyBinary: fake('silent', 'exit 0') });
  assert.equal(silent.ok && silent.value.passed, false);
  const authZero = await hostAgyCheck({ operatorHome: dir, agyBinary: fake('auth0', 'echo "x"; echo "Please sign in: authentication required" >&2; exit 0') });
  assert.equal(authZero.ok && authZero.value.passed, false);
});

test('The_box_gets_a_byte_copy_of_the_shared_kill_module_beside_the_git_guard', () => {
  // The guard kills the forwarded git's tree through the one shared killTree (no-shell test of minigit-bench): in coai's box it imports the copy beside it.
  const layout = bare();
  assert.equal(prepareCoaiDirs({ layout, nodeDir: '/opt/node', harnessSources: SOURCES }).ok, true);
  const copy = path.join(layout.cbox, 'proc.mjs');
  assert.equal(readFileSync(copy, 'utf8'), readFileSync(PROC_SOURCE, 'utf8'));
  assert.equal(mode(copy), 0o444);
});
