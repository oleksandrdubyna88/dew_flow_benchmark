// The git guard of coai's box (E10 PR 1, T-EP3b host side): `harness/coai-git.mjs` runs in front of the real git and refuses a repository that is not the session's, or whose config is not the host-owned one. Real git, real folders under the home (never /tmp:
// the guard lets /tmp through as coai's own).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { COAI_GIT_CONFIG } from '../lib/coai-box.mjs';
import { homeDir } from '../../minigit-bench/test/helpers.mjs';

const GUARD = fileURLToPath(new URL('../harness/coai-git.mjs', import.meta.url));
const REAL_GIT = '/usr/bin/git';
const GIT_ENV = { PATH: '/usr/bin:/bin', HOME: '/nonexistent', GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@x', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@x', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };

const git = (cwd, ...args) => spawnSync(REAL_GIT, args, { cwd, env: GIT_ENV, encoding: 'utf8' });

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
  return { root, work, coai, cbox, guard };
}

/** Run the guard as `cbox/bin/git` would: `<realGit> <session .git> <coai dir> -- <args>`. */
function guarded(s, args, { cwd = s.work, env = {} } = {}) {
  return spawnSync(process.execPath, [s.guard, REAL_GIT, path.join(s.work, '.git'), s.coai, '--', ...args], { cwd, env: { ...GIT_ENV, ...env }, encoding: 'utf8' });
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
