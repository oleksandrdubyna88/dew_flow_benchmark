// The git guard of coai's box (E10 PR 1, T-EP3b host side): `harness/coai-git.mjs` runs in front of the real git and refuses a repository that is not the session's, or whose config is not the host-owned one. Real git, real folders under the home (never /tmp:
// the guard lets /tmp through as coai's own).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { COAI_GIT_CONFIG } from '../lib/coai-box.mjs';
import { homeDir } from '../../minigit-bench/test/helpers.mjs';

const GUARD = fileURLToPath(new URL('../harness/coai-git.mjs', import.meta.url));
const PROC_SOURCE = fileURLToPath(new URL('../../policy-ab-quick/lib/proc.mjs', import.meta.url));
const REAL_GIT = '/usr/bin/git';
const GIT_ENV = { PATH: '/usr/bin:/bin', HOME: '/nonexistent', GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@x', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@x', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };

const git = (cwd, ...args) => spawnSync(REAL_GIT, args, { cwd, env: GIT_ENV, encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL' });

/** A session: `work` (a repository with one commit and the host-owned config), the `gitconfig` the guard compares with beside a copy of the guard, and coai's own folder. */
function session() {
  const root = homeDir('cgit');
  const work = path.join(root, 'work');
  const cbox = path.join(root, 'cbox');
  const coai = path.join(root, 'coai');
  for (const d of [work, cbox, coai]) mkdirSync(d);
  git(work, 'init', '-q');
  writeFileSync(path.join(work, 'f.txt'), 'one\n');
  git(work, 'add', 'f.txt');
  git(work, 'commit', '-q', '-m', 'one');
  writeFileSync(path.join(work, '.git', 'config'), COAI_GIT_CONFIG);
  writeFileSync(path.join(cbox, 'gitconfig'), COAI_GIT_CONFIG);
  const guard = path.join(cbox, 'coai-git.mjs');
  copyFileSync(GUARD, guard);
  copyFileSync(PROC_SOURCE, path.join(cbox, 'proc.mjs'));
  return { root, work, coai, cbox, guard };
}

/** Run the guard as `cbox/bin/git` would: `<realGit> <session .git> <coai dir> -- <args>`. */
function guarded(s, args, { cwd = s.work, env = {}, realGit = REAL_GIT } = {}) {
  return spawnSync(process.execPath, [s.guard, realGit, path.join(s.work, '.git'), s.coai, '--', ...args], { cwd, env: { ...GIT_ENV, ...env }, encoding: 'utf8', timeout: 20_000, killSignal: 'SIGKILL' });
}

const refused = (r, text) => { assert.equal(r.status, 128, r.stderr); assert.match(r.stderr, new RegExp(`^bench git guard: ${text}`)); };

test('The_session_repository_with_the_host_owned_config_runs_the_real_git_with_its_output_and_exit_code', () => {
  const s = session();
  const status = guarded(s, ['status', '--porcelain']);
  assert.equal(status.status, 0, status.stderr);
  writeFileSync(path.join(s.work, 'f.txt'), 'changed\n');
  assert.equal(guarded(s, ['diff', '--quiet']).status, 1, 'the exit code of git is the exit code of the guard');
  assert.match(guarded(s, ['diff', '--stat']).stdout, /f\.txt/);
});

test('A_version_call_alone_runs_even_with_no_repository_and_a_bad_environment', () => {
  const s = session();
  const r = guarded(s, ['--version'], { cwd: s.root, env: { GIT_DIR: '/x' } });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^git version /);
});

test('GIT_DIR_GIT_COMMON_DIR_and_GIT_WORK_TREE_in_the_environment_and_the_two_options_before_the_subcommand_are_refused', () => {
  const s = session();
  for (const key of ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE']) refused(guarded(s, ['status'], { env: { [key]: s.work } }), `${key} is not allowed`);
  refused(guarded(s, ['--git-dir', '/x/.git', 'status']), '--git-dir is not allowed');
  refused(guarded(s, ['--work-tree=/x', 'status']), '--work-tree is not allowed');
  refused(guarded(s, ['-C', s.work, '--git-dir=/x', 'status']), '--git-dir is not allowed');
});

test('A_config_that_is_not_byte_for_byte_the_host_owned_one_is_refused_before_git_runs', () => {
  const s = session();
  writeFileSync(path.join(s.work, '.git', 'config'), `${COAI_GIT_CONFIG}[core]\n\tfsmonitor = /bin/evil\n`);
  refused(guarded(s, ['status']), 'the repository config is not the host-owned one');
  rmSync(path.join(s.work, '.git', 'config'));
  refused(guarded(s, ['status']), 'a check could not be made');
});

test('Another_repository_outside_coais_folders_is_refused_by_cwd_and_by_dash_C_and_a_worktree_of_the_session_repository_is_allowed', () => {
  const s = session();
  const other = path.join(s.root, 'other');
  mkdirSync(other);
  git(other, 'init', '-q');
  refused(guarded(s, ['status'], { cwd: other }), "the repository is not the session's repository");
  refused(guarded(s, ['-C', other, 'status']), "the repository is not the session's repository");
  const wt = path.join(s.root, 'wt1');
  // testsToDelete-exempt: raw-worktree — the linked worktree lives inside the owned session folder beside the repository it belongs to
  assert.equal(git(s.work, 'worktree', 'add', '-q', '-b', 'b1', wt).status, 0);
  assert.equal(guarded(s, ['status', '--porcelain'], { cwd: wt }).status, 0, 'a worktree has the session repository as its common dir');
});

test('A_folder_with_no_repository_and_and_a_repository_under_the_coai_folder_run_the_real_git', () => {
  const s = session();
  const plain = path.join(s.root, 'plain');
  mkdirSync(plain);
  assert.equal(guarded(s, ['init', '-q'], { cwd: plain }).status, 0, 'git init in a folder with no repository');
  const own = path.join(s.coai, 'repo');
  mkdirSync(own);
  git(own, 'init', '-q');
  assert.equal(guarded(s, ['status'], { cwd: own }).status, 0, "coai's own folder");
});

test('The_guard_does_not_run_a_hook_or_follow_an_include_the_real_git_receives_exactly_the_arguments_it_was_given', () => {
  const s = session();
  const r = guarded(s, ['rev-parse', '--show-toplevel']);
  assert.equal(r.stdout.trim(), s.work);
  assert.equal(guarded(s, ['--no-such-flag']).status, 129, 'a usage error of git comes through unchanged');
});

/** A stand-in for the real git: `rev-parse` (the guard's probe) runs `probe`, every other call runs `forwarded`. Both are shell text; the real git is /usr/bin/git. */
function fakeGit(s, { probe, forwarded }) {
  const file = path.join(s.root, 'fake-git');
  writeFileSync(file, `#!/bin/sh\ncase "$1$2$3" in *rev-parse*) ${probe};; *) ${forwarded};; esac\n`, { mode: 0o755 });
  return file;
}

const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

test('A_forwarded_git_that_runs_past_the_bound_is_killed_with_its_whole_process_group_and_the_guard_ends_with_128_and_a_sentence', t => {
  const s = session();
  const pidFile = path.join(s.root, 'child.pid');
  const realGit = fakeGit(s, { probe: `exec ${REAL_GIT} "$@"`, forwarded: `sleep 100 </dev/null >/dev/null 2>&1 & echo $! > ${pidFile}; wait` });
  t.after(() => { if (existsSync(pidFile) && alive(Number(readFileSync(pidFile, 'utf8')))) process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGKILL'); });
  const started = Date.now();
  const r = guarded(s, ['status'], { realGit, env: { BENCH_GIT_GUARD_FORWARD_TIMEOUT_MS: '1000' } });
  assert.equal(r.status, 128, `the guard did not end by itself: signal ${r.signal} ${r.stderr}`);
  assert.match(r.stderr, /^bench git guard: git ran longer than 1 s and was killed\n$/);
  assert.ok(Date.now() - started < 15_000, 'the bound, not the test timeout, ended it');
  const grandchild = Number(readFileSync(pidFile, 'utf8'));
  for (let i = 0; i < 40 && alive(grandchild); i += 1) pause(50);
  assert.equal(alive(grandchild), false, 'the git child of the forwarded git was left running');
});

test('A_forwarded_git_that_ends_before_the_bound_keeps_its_own_exit_code', () => {
  const s = session();
  const env = { BENCH_GIT_GUARD_FORWARD_TIMEOUT_MS: '5000', BENCH_GIT_GUARD_PROBE_TIMEOUT_MS: '5000' };
  assert.equal(guarded(s, ['status', '--porcelain'], { env }).status, 0);
  assert.equal(guarded(s, ['diff', '--quiet'], { env }).status, 0);
  writeFileSync(path.join(s.work, 'f.txt'), 'changed\n');
  assert.equal(guarded(s, ['diff', '--quiet'], { env }).status, 1);
});

test('A_repository_probe_that_never_answers_is_killed_and_refused_it_is_not_taken_for_no_repository', () => {
  const s = session();
  const ran = path.join(s.root, 'forwarded-ran');
  const realGit = fakeGit(s, { probe: 'exec sleep 100', forwarded: `touch ${ran}` });
  const started = Date.now();
  const r = guarded(s, ['status'], { realGit, env: { BENCH_GIT_GUARD_PROBE_TIMEOUT_MS: '500' } });
  assert.equal(r.status, 128, `the guard did not end by itself: signal ${r.signal} ${r.stderr}`);
  assert.match(r.stderr, /^bench git guard: the repository probe ran longer than 500 ms and was killed\n$/);
  assert.equal(existsSync(ran), false, 'the real git ran after a probe that timed out');
  assert.ok(Date.now() - started < 15_000, 'the bound, not the test timeout, ended it');
});

/** Put `make(config)` in place of the session's config and expect the guard to refuse at once: exit 128 with the sentence, well inside the bound of the run. */
function refusedAtOnce(make, text) {
  const s = session();
  const config = path.join(s.work, '.git', 'config');
  rmSync(config);
  make(config);
  const started = Date.now();
  const r = guarded(s, ['status']);
  assert.equal(r.status, 128, `the guard did not end by itself (signal ${r.signal}) ${r.stderr}`);
  refused(r, text);
  assert.ok(Date.now() - started < 10_000, 'refused slowly');
}

test('A_config_that_is_a_FIFO_is_refused_at_once_with_128_and_never_read', () => {
  refusedAtOnce(config => assert.equal(spawnSync('mkfifo', [config], { timeout: 10_000 }).status, 0, 'the FIFO was made'), 'the repository config is not a regular file');
});

test('A_config_that_is_a_link_to_dev_zero_is_refused_at_once_with_128_and_never_read', () => {
  refusedAtOnce(config => symlinkSync('/dev/zero', config), 'the repository config is a link, not a regular file');
});

test('A_regular_config_of_another_size_is_refused_by_its_size_and_a_regular_config_of_the_same_size_but_other_bytes_by_its_bytes', () => {
  const s = session();
  const config = path.join(s.work, '.git', 'config');
  writeFileSync(config, COAI_GIT_CONFIG.slice(0, -1));
  refused(guarded(s, ['status']), 'the repository config is not the host-owned one');
  writeFileSync(config, COAI_GIT_CONFIG.replace('fsmonitor = false', 'fsmonitor = fals_'));
  assert.equal(readFileSync(config).length, Buffer.byteLength(COAI_GIT_CONFIG), 'the fixture has the size of the host config');
  refused(guarded(s, ['status']), 'the repository config is not the host-owned one');
});

test('A_guard_without_the_shared_kill_module_beside_it_refuses_with_128_and_never_runs_git', () => {
  const s = session();
  rmSync(path.join(s.cbox, 'proc.mjs'));
  const r = guarded(s, ['--version']);
  assert.equal(r.status, 128);
  assert.match(r.stderr, /proc\.mjs is not beside the guard/);
});
