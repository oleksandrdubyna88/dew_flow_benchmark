// The copy script's hardening after the code gate (E10 PR 2 fix round): which errors are "absent" and which are failures, the names a session worktree may have, a malformed tree object, the limits of the loose-ref listing, the byte count of a link text, the object-size bound in `COPY_BOUNDS`, and the kill of git's whole process tree. The script's functions on temp folders; no bwrap.
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import nodeFs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { COPY_BOUNDS } from '../lib/coai-copy-box.mjs';
import { makeCtx } from '../harness/coai-copy.mjs';
import { runGit } from '../harness/coai-copy-git.mjs';
import { addWorktree, commitFiles, copyNow, makeSource, sharedRun, specOf } from './coai-copy-fixture.mjs';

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

test('a_read_error_that_is_not_an_absent_file_is_thrown_by_the_small_read_the_directory_test_and_the_identity_read_and_never_makes_a_ref_vanish', async () => {
  const src = simple('h2');
  await assert.rejects(() => copyNow(src, { seams: { fs: failingFs('openSync', '/refs/heads/main') } }), { code: 'EIO' }, 'a small read');
  await assert.rejects(() => copyNow(src, { seams: { fs: failingFs('lstatSync', '/work/.git') } }), { code: 'EIO' }, 'the directory test');
  writeFileSync(path.join(src.live.work, '.git', 'packed-refs'), '');
  await assert.rejects(() => copyNow(src, { seams: { fs: failingFs('lstatSync', '/packed-refs') } }), { code: 'EIO' }, 'the identity read');
});

test('an_absent_file_is_still_absent_for_the_small_read_the_directory_test_and_the_identity_read', async () => {
  const src = simple('h2-ok');
  const r = await copyNow(src);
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
  test(`a_worktree_whose_metadata_id_is_${id === '.' ? 'one_dot' : 'two_dots'}_is_not_accepted_and_is_counted_as_foreign_with_a_good_pass`, async () => {
    const src = simple(`h9-${id.length}`);
    worktreeNamed(src, id);
    const r = await copyNow(src);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual([r.counts.worktrees, r.counts.foreignWt], [0, 1]);
  });
}

test('a_worktree_folder_or_metadata_id_that_starts_with_a_dot_or_a_dash_is_not_accepted', async () => {
  const src = simple('h9-dot');
  worktreeNamed(src, 'wt1', '.hidden');
  const dotted = await copyNow(src);
  assert.deepEqual([dotted.ok, dotted.counts.worktrees, dotted.counts.foreignWt], [true, 0, 1], 'a folder with a leading dot');
  const other = simple('h9-dash');
  worktreeNamed(other, '-x');
  const dashed = await copyNow(other);
  assert.deepEqual([dashed.ok, dashed.counts.worktrees, dashed.counts.foreignWt], [true, 0, 1], 'an id with a leading dash');
});

test('an_EEXIST_while_the_worktree_metadata_is_written_is_copy_shape_and_not_a_harness_error', async () => {
  const src = simple('h9-eexist');
  addWorktree(src, 'wt1');
  const fs = { ...nodeFs, mkdirSync: (p, ...rest) => (endsWith(p, '/wt1') ? (() => { throw Object.assign(new Error('EEXIST'), { code: 'EEXIST' }); })() : nodeFs.mkdirSync(p, ...rest)) };
  assert.deepEqual(rulesOf(await copyNow(src, { seams: { fs } })), [false, 'copy-shape']);
});

const TREE_WORKER = new URL('./tree-entries-worker.mjs', import.meta.url);

/**
 * What `treeEntries` does with `bytes`, in a worker thread with its own heap and stack limits and no environment or arguments, ended by `worker.terminate()` after 5 s: a loop that never ends is `loops` (a failure of the test), not a hang.
 */
function treeEntriesInWorker(bytes, { file = TREE_WORKER, timeoutMs = 5000 } = {}) {
  return new Promise(resolve => {
    const worker = new Worker(file, { workerData: { bytes }, env: {}, argv: [], execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 16, stackSizeMb: 2 } });
    const timer = setTimeout(() => { worker.terminate().then(() => resolve('loops')); }, timeoutMs);
    worker.once('message', message => { clearTimeout(timer); worker.terminate().then(() => resolve(message)); });
    worker.once('error', e => { clearTimeout(timer); resolve(`error|${e.message}`); });
  });
}

test('a_worker_that_loops_for_ever_is_ended_by_terminate_and_reported_as_loops_not_waited_for', async () => {
  assert.equal(await treeEntriesInWorker(Buffer.alloc(0), { file: new URL('./loop-worker.mjs', import.meta.url), timeoutMs: 300 }), 'loops');
});

test('a_tree_object_with_no_NUL_or_with_a_short_tail_is_copy_torn_from_cat_file_and_never_loops', async () => {
  assert.equal(await treeEntriesInWorker(Buffer.from('100644 name-without-nul')), 'copy-torn|cat-file', 'no NUL');
  assert.equal(await treeEntriesInWorker(Buffer.concat([Buffer.from('100644 a\0'), Buffer.alloc(10)])), 'copy-torn|cat-file', 'a tail of 10 bytes');
  assert.equal(await treeEntriesInWorker(Buffer.from('no-space-at-all')), 'copy-torn|cat-file', 'no space');
  assert.equal(await treeEntriesInWorker(Buffer.concat([Buffer.from('100644 a\0'), Buffer.alloc(20)])), 'returned', 'a whole entry');
});

test('the_loose_ref_listing_is_copy_bound_over_refDepth_and_refEntries_and_passes_at_them', async () => {
  const deep = async (name, bounds) => {
    const src = simple(`h11-${name}`);
    src.git('branch', 'a/b/c/d');
    return copyNow(src, { bounds });
  };
  assert.equal((await deep('d-ok', { refDepth: 3 })).ok, true);
  assert.deepEqual(rulesOf(await deep('d-over', { refDepth: 2 })), [false, 'copy-bound']);
  const many = async (name, n) => {
    const src = simple(`h11-${name}`);
    for (let i = 0; i < n; i += 1) src.git('branch', `x${i}`);
    return copyNow(src, { bounds: { refEntries: 5 } });
  };
  assert.equal((await many('e-ok', 4)).ok, true, 'main and 4 branches are 5 names');
  assert.deepEqual(rulesOf(await many('e-over', 5)), [false, 'copy-bound']);
});

test('the_refs_hash_reads_no_loose_ref_or_HEAD_file_over_1024_bytes_and_only_packed_refs_may_be_large', async () => {
  const src = simple('h11-small');
  writeFileSync(path.join(src.live.work, '.git', 'refs', 'heads', 'big'), 'x'.repeat(2 * 1024 * 1024));
  writeFileSync(path.join(src.live.work, '.git', 'packed-refs'), `# pack-refs\n${'#'.repeat(2048)}\n`);
  const reads = [];
  const fs = { ...nodeFs, readFileSync: (f, ...rest) => { const b = nodeFs.readFileSync(f, ...rest); if (typeof f === 'number') reads.push(b.length); return b; } };
  const r = await copyNow(src, { seams: { fs } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(!reads.includes(2 * 1024 * 1024), `the 2 MiB loose ref was read; reads over 1024 bytes: ${JSON.stringify(reads.filter(n => n > 1024))}`);
  assert.ok(reads.some(n => n > 1024), 'the packed-refs file may be large (the check can see a large read)');
});

test('the_text_of_a_link_counts_in_the_byte_bound_of_the_copy', async () => {
  const base = (await copyNow(simple('h12-base'))).counts.bytes;
  const run = async (name, text) => {
    const src = simple(`h12-${name}`);
    nodeFs.symlinkSync(text, path.join(src.live.work, 'l'));
    return copyNow(src, { bounds: { copyBytes: base + 10 } });
  };
  assert.equal((await run('ok', 'x'.repeat(10))).ok, true);
  assert.deepEqual(rulesOf(await run('over', 'x'.repeat(11))), [false, 'copy-bound']);
});

test('the_object_size_bound_is_objectBytes_of_COPY_BOUNDS_and_the_default_is_64_MiB', async () => {
  assert.equal(COPY_BOUNDS.objectBytes, 64 * 1024 * 1024);
  const run = async (name, size) => {
    const src = makeSource(`h8-${name}`);
    commitFiles(src, { 'a.txt': 'x'.repeat(size) });
    return copyNow(src, { bounds: { objectBytes: 500 } });
  };
  assert.equal((await run('ok', 500)).ok, true);
  assert.deepEqual(rulesOf(await run('over', 501)), [false, 'copy-bound']);
});

/** A `git` stand-in that starts a background `sleep` (a descendant that holds git's stdout and stderr) and either exits at once (`hang` false) or waits for it (`hang` true). */
function standInGit(dir, hang) {
  const file = path.join(dir, 'stand-in-git.sh');
  writeFileSync(file, `#!/bin/sh\nsleep 25 &\necho $! > "${dir}/sleeper.pid"\n${hang ? 'wait' : 'exit 0'}\n`);
  chmodSync(file, 0o755);
  return file;
}

const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } };

for (const hang of [true, false]) {
  test(`a_git_${hang ? 'that_hangs' : 'that_exits_at_once_and_leaves_a_descendant_holding_its_output'}_ends_the_call_near_gitTimeoutMs_with_copy_bound_and_no_process_is_left`, async () => {
    const src = simple(`h7-real-${hang}`);
    const dir = src.at('slow');
    mkdirSync(dir);
    const spec = { ...specOf(src, { gitTimeoutMs: 1000 }), git: standInGit(dir, hang) };
    const ctx = makeCtx(spec, { run: sharedRun, env: { PATH: '/usr/bin:/bin' } });
    const started = Date.now();
    await assert.rejects(() => runGit(ctx, 'fsck', ['x'], { cwd: dir }), { rule: 'copy-bound', bound: 'git' });
    const took = Date.now() - started;
    const pid = Number(nodeFs.readFileSync(path.join(dir, 'sleeper.pid'), 'utf8'));
    try {
      assert.ok(took < 8000, `the call took ${took} ms: it waited for the descendant that held the pipe`);
      for (let i = 0; i < 40 && alive(pid); i += 1) await new Promise(resolve => setTimeout(resolve, 50));
      assert.equal(alive(pid), false, 'the descendant of git is still running');
    } finally {
      if (alive(pid)) process.kill(pid, 'SIGKILL');
    }
  });
}

test('an_output_past_the_bound_ends_the_call_with_empty_buffers_and_the_parent_never_holds_much_more_than_the_bound', async () => {
  const r = await sharedRun('/usr/bin/yes', ['x'.repeat(100)], { timeoutMs: 20_000, maxBytes: 100_000 });
  assert.deepEqual([r.overflow, r.timedOut, r.code, r.stdout.length, r.stderr.length], [true, false, null, 0, 0], 'the buffers it held are dropped');
  assert.ok(r.peakBytes > 100_000 && r.peakBytes <= 100_000 + 256 * 1024, `the most the parent held at once: ${r.peakBytes} bytes (the bound and one read)`);
});

test('a_call_that_ended_by_a_timeout_an_overflow_or_a_signal_is_judged_before_its_stderr_is_decoded', async () => {
  const src = simple('h7-order');
  const undecodable = { toString() { throw new Error('the stderr was decoded'); } };
  for (const end of [{ timedOut: true, code: 0 }, { overflow: true, code: 0 }, { code: null }]) {
    const ctx = makeCtx(specOf(src), { run: async () => ({ stdout: Buffer.alloc(0), stderr: undecodable, timedOut: false, overflow: false, ...end }) });
    await assert.rejects(() => runGit(ctx, 'fsck', ['x'], { cwd: src.root }), { rule: 'copy-bound', git: 'fsck' }, JSON.stringify(end));
  }
});

test('a_pass_without_the_shared_launcher_refuses_to_run_git_instead_of_running_it_unbounded', async () => {
  const src = simple('h7-nokill');
  const ctx = makeCtx(specOf(src), { run: null });
  await assert.rejects(() => runGit(ctx, 'fsck', ['x'], { cwd: src.root }), /shared launcher/);
});

test('a_git_that_fails_is_copy_torn_and_one_that_is_killed_by_a_signal_is_copy_bound', async () => {
  const src = simple('h7-codes');
  const ctx = makeCtx(specOf(src), { run: async () => ({ code: 1, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0), timedOut: false, overflow: false }) });
  await assert.rejects(() => runGit(ctx, 'fsck', ['x'], { cwd: src.root }), { rule: 'copy-torn', git: 'fsck' });
  const killed = makeCtx(specOf(src), { run: async () => ({ code: null, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0), timedOut: false, overflow: false }) });
  await assert.rejects(() => runGit(killed, 'fsck', ['x'], { cwd: src.root }), { rule: 'copy-bound', bound: 'git' });
  const full = makeCtx(specOf(src), { run: async () => ({ code: null, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0), timedOut: false, overflow: true }) });
  await assert.rejects(() => runGit(full, 'fsck', ['x'], { cwd: src.root }), { rule: 'copy-bound' });
});
