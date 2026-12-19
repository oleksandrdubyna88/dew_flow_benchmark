// The copy script's hardening after the code gate (E10 PR 2 fix round): which errors are "absent" and which are failures, the names a session worktree may have, a malformed tree object, the limits of the loose-ref listing, the byte count of a link text, the object-size bound in `COPY_BOUNDS`, and the kill of git's whole process tree. The script's functions on temp folders; no bwrap.
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import nodeFs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { COPY_BOUNDS } from '../lib/coai-copy-box.mjs';
import { killTree } from '../../policy-ab-quick/lib/proc.mjs';
import { makeCtx } from '../harness/coai-copy.mjs';
import { runGit } from '../harness/coai-copy-git.mjs';
import { addWorktree, commitFiles, copyNow, makeSource, scriptFolder, specOf } from './coai-copy-fixture.mjs';

const rulesOf = r => [r.ok, r.rule];
const eio = () => Object.assign(new Error('EIO: i/o error'), { code: 'EIO' });
const endsWith = (p, tail) => Buffer.from(p).toString().endsWith(tail);

/** A wrapper of `fs` whose `name` call throws EIO for a path that ends with `tail`. */
const failingFs = (name, tail) => ({ ...nodeFs, [name]: (p, ...rest) => (endsWith(p, tail) ? (() => { throw eio(); })() : nodeFs[name](p, ...rest)) });

function simple(prefix) {
  const src = makeSource(prefix);
  commitFiles(src, { 'a.txt': 'a\n' });
  return src;
}

test('a_read_error_that_is_not_an_absent_file_is_thrown_by_the_small_read_the_directory_test_and_the_identity_read_and_never_makes_a_ref_vanish', () => {
  const src = simple('h2');
  assert.throws(() => copyNow(src, { seams: { fs: failingFs('openSync', '/refs/heads/main') } }), { code: 'EIO' }, 'a small read');
  assert.throws(() => copyNow(src, { seams: { fs: failingFs('lstatSync', '/work/.git') } }), { code: 'EIO' }, 'the directory test');
  writeFileSync(path.join(src.live.work, '.git', 'packed-refs'), '');
  assert.throws(() => copyNow(src, { seams: { fs: failingFs('lstatSync', '/packed-refs') } }), { code: 'EIO' }, 'the identity read');
});

test('an_absent_file_is_still_absent_for_the_small_read_the_directory_test_and_the_identity_read', () => {
  const src = simple('h2-ok');
  const r = copyNow(src);
  assert.equal(r.ok, true, JSON.stringify(r));
});

/** The linked worktree `wt1` of the source, with its `.git` file rewritten to name the metadata id `id`. */
function worktreeNamed(src, id, folder = 'wt1') {
  addWorktree(src, 'wt1');
  const dir = path.join(src.live.wt, 'wt1');
  if (folder !== 'wt1') nodeFs.renameSync(dir, path.join(src.live.wt, folder));
  writeFileSync(path.join(src.live.wt, folder, '.git'), `gitdir: ${src.final.work}/.git/worktrees/${id}\n`);
}

for (const id of ['.', '..']) {
  test(`a_worktree_whose_metadata_id_is_${id === '.' ? 'one_dot' : 'two_dots'}_is_not_accepted_and_is_counted_as_foreign_with_a_good_pass`, () => {
    const src = simple(`h9-${id.length}`);
    worktreeNamed(src, id);
    const r = copyNow(src);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual([r.counts.worktrees, r.counts.foreignWt], [0, 1]);
  });
}

test('a_worktree_folder_or_metadata_id_that_starts_with_a_dot_or_a_dash_is_not_accepted', () => {
  const src = simple('h9-dot');
  worktreeNamed(src, 'wt1', '.hidden');
  const dotted = copyNow(src);
  assert.deepEqual([dotted.ok, dotted.counts.worktrees, dotted.counts.foreignWt], [true, 0, 1], 'a folder with a leading dot');
  const other = simple('h9-dash');
  worktreeNamed(other, '-x');
  const dashed = copyNow(other);
  assert.deepEqual([dashed.ok, dashed.counts.worktrees, dashed.counts.foreignWt], [true, 0, 1], 'an id with a leading dash');
});

test('an_EEXIST_while_the_worktree_metadata_is_written_is_copy_shape_and_not_a_harness_error', () => {
  const src = simple('h9-eexist');
  addWorktree(src, 'wt1');
  const fs = { ...nodeFs, mkdirSync: (p, ...rest) => (endsWith(p, '/wt1') ? (() => { throw Object.assign(new Error('EEXIST'), { code: 'EEXIST' }); })() : nodeFs.mkdirSync(p, ...rest)) };
  assert.deepEqual(rulesOf(copyNow(src, { seams: { fs } })), [false, 'copy-shape']);
});

/** What `treeEntries` does with `bytes`, in a child process with a timeout: a loop that never ends is a failure of the test, not a hang. */
function treeEntriesInChild(bytes) {
  const code = `import { treeEntries } from ${JSON.stringify(pathToFileURL(path.join(scriptFolder(), 'coai-copy-git.mjs')).href)};
try { treeEntries(Buffer.from(${JSON.stringify(bytes.toString('latin1'))}, 'latin1')); console.log('returned'); } catch (e) { console.log(e.rule + '|' + e.git); }`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL' });
  return r.error?.code === 'ETIMEDOUT' ? 'loops' : r.stdout.trim();
}

test('a_tree_object_with_no_NUL_or_with_a_short_tail_is_copy_torn_from_cat_file_and_never_loops', () => {
  assert.equal(treeEntriesInChild(Buffer.from('100644 name-without-nul')), 'copy-torn|cat-file', 'no NUL');
  assert.equal(treeEntriesInChild(Buffer.concat([Buffer.from('100644 a\0'), Buffer.alloc(10)])), 'copy-torn|cat-file', 'a tail of 10 bytes');
  assert.equal(treeEntriesInChild(Buffer.from('no-space-at-all')), 'copy-torn|cat-file', 'no space');
  assert.equal(treeEntriesInChild(Buffer.concat([Buffer.from('100644 a\0'), Buffer.alloc(20)])), 'returned', 'a whole entry');
});

test('the_loose_ref_listing_is_copy_bound_over_refDepth_and_refEntries_and_passes_at_them', () => {
  const deep = (name, bounds) => {
    const src = simple(`h11-${name}`);
    src.git('branch', 'a/b/c/d');
    return copyNow(src, { bounds });
  };
  assert.equal(deep('d-ok', { refDepth: 3 }).ok, true);
  assert.deepEqual(rulesOf(deep('d-over', { refDepth: 2 })), [false, 'copy-bound']);
  const many = (name, n) => {
    const src = simple(`h11-${name}`);
    for (let i = 0; i < n; i += 1) src.git('branch', `x${i}`);
    return copyNow(src, { bounds: { refEntries: 5 } });
  };
  assert.equal(many('e-ok', 4).ok, true, 'main and 4 branches are 5 names');
  assert.deepEqual(rulesOf(many('e-over', 5)), [false, 'copy-bound']);
});

test('the_refs_hash_reads_no_loose_ref_or_HEAD_file_over_1024_bytes_and_only_packed_refs_may_be_large', () => {
  const src = simple('h11-small');
  writeFileSync(path.join(src.live.work, '.git', 'refs', 'heads', 'big'), 'x'.repeat(2 * 1024 * 1024));
  writeFileSync(path.join(src.live.work, '.git', 'packed-refs'), `# pack-refs\n${'#'.repeat(2048)}\n`);
  const reads = [];
  const fs = { ...nodeFs, readFileSync: (f, ...rest) => { const b = nodeFs.readFileSync(f, ...rest); if (typeof f === 'number') reads.push(b.length); return b; } };
  const r = copyNow(src, { seams: { fs } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(!reads.includes(2 * 1024 * 1024), `the 2 MiB loose ref was read; reads over 1024 bytes: ${JSON.stringify(reads.filter(n => n > 1024))}`);
  assert.ok(reads.some(n => n > 1024), 'the packed-refs file may be large (the check can see a large read)');
});

test('the_text_of_a_link_counts_in_the_byte_bound_of_the_copy', () => {
  const base = copyNow(simple('h12-base')).counts.bytes;
  const run = (name, text) => {
    const src = simple(`h12-${name}`);
    nodeFs.symlinkSync(text, path.join(src.live.work, 'l'));
    return copyNow(src, { bounds: { copyBytes: base + 10 } });
  };
  assert.equal(run('ok', 'x'.repeat(10)).ok, true);
  assert.deepEqual(rulesOf(run('over', 'x'.repeat(11))), [false, 'copy-bound']);
});

test('the_object_size_bound_is_objectBytes_of_COPY_BOUNDS_and_the_default_is_64_MiB', () => {
  assert.equal(COPY_BOUNDS.objectBytes, 64 * 1024 * 1024);
  const run = (name, size) => {
    const src = makeSource(`h8-${name}`);
    commitFiles(src, { 'a.txt': 'x'.repeat(size) });
    return copyNow(src, { bounds: { objectBytes: 500 } });
  };
  assert.equal(run('ok', 500).ok, true);
  assert.deepEqual(rulesOf(run('over', 501)), [false, 'copy-bound']);
});

test('a_git_call_that_ends_by_a_timeout_or_a_signal_has_its_whole_process_tree_killed_through_the_shared_killTree', () => {
  const src = simple('h7-unit');
  const killed = [];
  const spawn = () => ({ error: Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' }), status: null, signal: 'SIGKILL', pid: 4321, stderr: '' });
  const r = copyNow(src, { seams: { spawn, killTree: pid => killed.push(pid) } });
  assert.deepEqual(rulesOf(r), [false, 'copy-bound']);
  assert.deepEqual(killed, [4321]);
});

/** A `git` that starts a background `sleep` and then waits: its grandchild outlives it unless the group is killed. */
function slowGit(dir) {
  const file = path.join(dir, 'slow-git.sh');
  writeFileSync(file, `#!/bin/sh\nsleep 300 &\necho $! > "${dir}/sleeper.pid"\nwait\n`);
  chmodSync(file, 0o755);
  return file;
}

const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } };

test('a_git_that_runs_past_gitTimeoutMs_is_killed_with_the_child_it_started', async () => {
  const src = simple('h7-real');
  const dir = src.at('slow');
  mkdirSync(dir);
  const spec = { ...specOf(src, { gitTimeoutMs: 1000 }), git: slowGit(dir) };
  const ctx = makeCtx(spec, { killTree, env: { PATH: '/usr/bin:/bin' } });
  assert.throws(() => runGit(ctx, 'fsck', ['x'], { cwd: dir }), { rule: 'copy-bound' });
  const pid = Number(nodeFs.readFileSync(path.join(dir, 'sleeper.pid'), 'utf8'));
  try {
    for (let i = 0; i < 40 && alive(pid); i += 1) await new Promise(r => setTimeout(r, 50));
    assert.equal(alive(pid), false, 'the grandchild of git is still running');
  } finally {
    if (alive(pid)) process.kill(pid, 'SIGKILL');
  }
});

test('a_pass_without_the_shared_kill_module_refuses_to_run_git_instead_of_running_it_unbounded', () => {
  const src = simple('h7-nokill');
  const ctx = makeCtx(specOf(src), { killTree: null, spawn: () => ({ status: 0, stdout: Buffer.alloc(0), stderr: '' }) });
  assert.throws(() => runGit(ctx, 'fsck', ['x'], { cwd: src.root }), /shared kill/);
});
