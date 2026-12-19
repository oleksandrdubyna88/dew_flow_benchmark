// T-EP13, the script's part 1 (E10 PR 2, spec 5.2 and 5.3): what is copied and how, and the torn-copy rules. The script's functions on temp folders; no bwrap, no vendor, no network. The bounds and the host's check are in `coai-copy-bounds.test.mjs`, the swap in `coai-copy-swap.test.mjs`.
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, linkSync, lstatSync, mkdirSync, readFileSync, readlinkSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import nodeFs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { COAI_GIT_CONFIG } from '../lib/coai-box.mjs';
import { addWorktree, commitFiles, copyInChild, copyNow, git, listing, makeSource, stagedGit, staged, stagedWt, textAt, writeTree } from './coai-copy-fixture.mjs';

const kindAt = file => { const st = lstatSync(file); return st.isSymbolicLink() ? 'link' : st.isFile() ? 'file' : st.isDirectory() ? 'dir' : 'special'; };
const noLinks = dir => listing(dir).filter(([, k]) => k === 'link');

/** What a plain recursive copy does: the baseline that must show a defect (links kept, `.git` taken as it is). */
const naiveCopy = (from, to) => cpSync(from, to, { recursive: true, verbatimSymlinks: true });

test('kinds_links_become_regular_files_that_hold_the_target_text_and_no_link_is_in_the_copy', async () => {
  const src = makeSource('ep13-links');
  commitFiles(src, { 'real.txt': 'r\n', 'dir/inner.txt': 'i\n' });
  const w = src.live.work;
  symlinkSync('real.txt', path.join(w, 'l-file'));
  symlinkSync('dir', path.join(w, 'l-dir'));
  symlinkSync('../../outside.txt', path.join(w, 'l-out'));
  symlinkSync('/usr/bin/env', path.join(w, 'l-abs'));
  symlinkSync('nowhere', path.join(w, 'l-broken'));
  const r = await copyNow(src);
  assert.equal(r.ok, true, JSON.stringify(r));
  for (const [name, target] of [['l-file', 'real.txt'], ['l-dir', 'dir'], ['l-out', '../../outside.txt'], ['l-abs', '/usr/bin/env'], ['l-broken', 'nowhere']]) {
    assert.equal(kindAt(staged(src, name)), 'file', name);
    assert.equal(textAt(staged(src, name)), target, name);
  }
  assert.deepEqual(noLinks(src.final.work), []);
  assert.equal(r.counts.links, 5);
});

test('kinds_a_file_with_two_hard_links_gives_a_copy_with_nlink_1_and_another_inode', async () => {
  const src = makeSource('ep13-hard');
  commitFiles(src, { 'a.txt': 'same\n' });
  linkSync(path.join(src.live.work, 'a.txt'), path.join(src.live.work, 'b.txt'));
  assert.equal(statSync(path.join(src.live.work, 'a.txt')).nlink, 2);
  assert.equal((await copyNow(src)).ok, true);
  for (const n of ['a.txt', 'b.txt']) {
    assert.equal(statSync(staged(src, n)).nlink, 1, n);
    assert.notEqual(statSync(staged(src, n)).ino, statSync(path.join(src.live.work, n)).ino, n);
  }
});

test('kinds_a_nested_git_folder_a_git_file_and_a_GIT_folder_are_left_out_and_their_siblings_are_copied', async () => {
  const src = makeSource('ep13-nested');
  commitFiles(src, { 'top.txt': 't\n' });
  const w = src.live.work;
  writeTree(w, { 'sub/.git/config': '[core]\n', 'sub/sibling.txt': 's1\n', 'sub2/.git': 'gitdir: /elsewhere\n', 'sub2/sibling.txt': 's2\n', 'sub3/.GIT/config': '[x]\n', 'sub3/sibling.txt': 's3\n' });
  const r = await copyNow(src);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.counts.nestedGit, 3);
  for (const d of ['sub', 'sub2', 'sub3']) assert.equal(textAt(staged(src, d, 'sibling.txt')), `s${d.slice(3) || '1'}\n`, d);
  const names = listing(src.final.work).map(([p]) => p).filter(p => !p.startsWith('.git'));
  assert.equal(names.some(p => /(^|\/)\.git$/i.test(p)), false, names.join(','));
});

test('kinds_a_FIFO_is_left_out_and_the_walk_does_not_wait_on_it', () => {
  const src = makeSource('ep13-fifo');
  commitFiles(src, { 'a.txt': 'a\n' });
  const made = spawnSync('/usr/bin/mkfifo', [path.join(src.live.work, 'pipe')], { encoding: 'utf8', timeout: 10_000 });
  assert.equal(made.status, 0, made.stderr);
  const r = copyInChild(src, { timeoutMs: 20_000 });
  assert.equal(r.signal, null, 'the script waited on the FIFO and was killed');
  assert.equal(r.line.ok, true, JSON.stringify(r.line));
  assert.equal(r.line.counts.special, 1);
  assert.equal(listing(src.final.work).some(([p]) => p === 'pipe'), false);
});

test('kinds_a_deleted_tracked_file_is_absent_and_an_untracked_file_is_present_and_git_says_so', async () => {
  const src = makeSource('ep13-status');
  commitFiles(src, { 'keep.txt': 'k1\n', 'gone.txt': 'g\n' });
  writeFileSync(path.join(src.live.work, 'keep.txt'), 'k2 edited\n');
  rmSync(path.join(src.live.work, 'gone.txt'));
  writeFileSync(path.join(src.live.work, 'new.txt'), 'n\n');
  assert.equal((await copyNow(src)).ok, true);
  assert.equal(listing(src.final.work).some(([p]) => p === 'gone.txt'), false);
  assert.equal(textAt(staged(src, 'new.txt')), 'n\n');
  assert.deepEqual(stagedGit(src, ['status', '--porcelain']).split('\n').map(l => l.trim()).sort(), ['D gone.txt', 'M keep.txt', '?? new.txt'].sort());
});

test('metadata_a_HEAD_with_a_bad_shape_gives_copy_shape', async () => {
  const src = makeSource('ep13-head');
  commitFiles(src, { 'a.txt': 'a\n' });
  for (const bad of ['ref: ../../etc/passwd\n', 'ref: refs/heads/a b\n', 'not a head\n', 'abc123\n', '']) {
    writeFileSync(path.join(src.live.work, '.git', 'HEAD'), bad);
    const r = await copyNow(src);
    assert.deepEqual([r.ok, r.rule], [false, 'copy-shape'], JSON.stringify(bad));
  }
});

test('metadata_a_ref_with_a_bad_part_is_dropped_and_counted_and_the_good_ones_stay', async () => {
  const src = makeSource('ep13-refname');
  const c = commitFiles(src, { 'a.txt': 'a\n' });
  mkdirSync(path.join(src.live.work, '.git', 'refs', 'heads'), { recursive: true });
  for (const bad of ['-leading-dash', 'has space', 'x.lock']) writeFileSync(path.join(src.live.work, '.git', 'refs', 'heads', bad), `${c}\n`);
  const r = await copyNow(src);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.counts.refsDropped, 3);
  assert.deepEqual(stagedGit(src, ['for-each-ref', '--format=%(refname)']).split('\n'), ['refs/heads/main']);
});

test('metadata_a_packed_ref_becomes_a_loose_file_and_a_loose_file_wins', async () => {
  const src = makeSource('ep13-packed');
  const first = commitFiles(src, { 'a.txt': 'a1\n' });
  src.git('branch', 'b', first);
  src.git('branch', 'c', first);
  src.git('pack-refs', '--all');
  const second = commitFiles(src, { 'a.txt': 'a2\n' });
  src.git('update-ref', 'refs/heads/b', second);
  assert.equal((await copyNow(src)).ok, true);
  assert.equal(textAt(staged(src, '.git', 'refs', 'heads', 'b')).trim(), second, 'the loose value wins over the packed line');
  assert.equal(textAt(staged(src, '.git', 'refs', 'heads', 'c')).trim(), first, 'a packed-only ref is a loose file');
  assert.equal(listing(src.final.work).some(([p]) => p === '.git/packed-refs'), false);
});

test('metadata_the_copys_git_folder_holds_none_of_the_agents_extras_and_its_config_is_the_host_text_even_when_the_source_config_is_hostile', async () => {
  const src = makeSource('ep13-gitdir');
  commitFiles(src, { 'a.txt': 'a\n' });
  const g = path.join(src.live.work, '.git');
  for (const d of ['hooks', 'modules/x', 'info', 'logs']) mkdirSync(path.join(g, d), { recursive: true });
  writeFileSync(path.join(g, 'hooks', 'post-checkout'), '#!/bin/sh\ntouch /tmp/x\n');
  writeFileSync(path.join(g, 'config.worktree'), '[core]\n\tfsmonitor = /bin/true\n');
  writeFileSync(path.join(g, 'info', 'attributes'), '* filter=x\n');
  writeFileSync(path.join(g, 'config'), '[core]\n\tfsmonitor = /bin/true\n[include]\n\tpath = evil\n');
  const r = await copyNow(src);
  assert.equal(r.ok, true, JSON.stringify(r));
  const top = listing(path.join(src.final.work, '.git')).map(([p]) => p).filter(p => !p.includes('/'));
  assert.deepEqual(top.filter(n => !['HEAD', 'config', 'index', 'objects', 'refs', 'worktrees'].includes(n)), []);
  for (const gone of ['hooks', 'modules', 'info', 'packed-refs', 'config.worktree', 'logs']) assert.equal(top.includes(gone), false, gone);
  assert.equal(textAt(staged(src, '.git', 'config')), COAI_GIT_CONFIG);
});

test('metadata_a_worktree_under_wt_is_rebuilt_with_the_host_text_and_a_git_init_repository_under_wt_is_left_out', async () => {
  const src = makeSource('ep13-wt');
  commitFiles(src, { 'a.txt': 'a\n' });
  const { id } = addWorktree(src, 'wt1');
  writeFileSync(path.join(src.live.wt, 'wt1', 'extra.txt'), 'e\n');
  const foreign = path.join(src.live.wt, 'foreign');
  mkdirSync(foreign);
  git(foreign, ['init', '-q'], { home: src.root });
  writeFileSync(path.join(foreign, 'f.txt'), 'f\n');
  const r = await copyNow(src);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.counts.worktrees, r.counts.foreignWt], [1, 1]);
  assert.equal(textAt(stagedWt(src, 'wt1', '.git')), `gitdir: ${src.final.work}/.git/worktrees/${id}\n`);
  const meta = path.join(src.final.work, '.git', 'worktrees', id);
  assert.equal(textAt(path.join(meta, 'commondir')), '../..\n');
  assert.equal(textAt(path.join(meta, 'gitdir')), `${src.final.wt}/wt1/.git\n`);
  assert.equal(textAt(stagedWt(src, 'wt1', 'extra.txt')), 'e\n');
  assert.equal(listing(src.final.wt).some(([p]) => p.startsWith('foreign')), false);
});

/** A wrapper of `fs` whose `fstatSync` on a file named `torn.txt` reports a moved mtime on odd calls: the file "changes during its read". `changes`: how many of those calls lie (all when omitted). */
function tornFs(changes = Infinity) {
  const paths = new Map();
  let calls = 0;
  return {
    ...nodeFs,
    openSync(p, ...rest) {
      const fd = nodeFs.openSync(p, ...rest);
      paths.set(fd, Buffer.from(p).toString());
      return fd;
    },
    closeSync(fd) {
      paths.delete(fd);
      nodeFs.closeSync(fd);
    },
    fstatSync(fd, o) {
      const st = nodeFs.fstatSync(fd, o);
      if (!(paths.get(fd) ?? '').endsWith('torn.txt')) return st;
      calls += 1;
      return calls % 2 === 1 || calls > changes * 2 ? st : Object.assign(Object.create(Object.getPrototypeOf(st)), st, { mtimeNs: st.mtimeNs + 1n });
    },
  };
}

test('torn_a_file_that_changes_during_its_read_is_read_again_and_is_copy_torn_after_three_changes', async () => {
  const src = makeSource('ep13-fstat');
  commitFiles(src, { 'torn.txt': 'x\n' });
  const once = await copyNow(src, { seams: { fs: tornFs(1) } });
  assert.equal(once.ok, true, `one change is read again: ${JSON.stringify(once)}`);
  const thrice = await copyNow(src, { seams: { fs: tornFs(3) } });
  assert.deepEqual([thrice.ok, thrice.rule], [false, 'copy-torn']);
});

test('torn_a_link_that_is_replaced_by_a_regular_file_between_its_lstat_and_its_readlink_is_copy_torn_not_a_harness_error', async () => {
  const src = makeSource('ep13-readlink');
  commitFiles(src, { 'a.txt': 'a\n' });
  symlinkSync('a.txt', path.join(src.live.work, 'l'));
  const fs = { ...nodeFs, readlinkSync: (p, o) => { if (String(p).endsWith('/l')) { const e = new Error('EINVAL: invalid argument, readlink'); e.code = 'EINVAL'; throw e; } return nodeFs.readlinkSync(p, o); } };
  const r = await copyNow(src, { seams: { fs } });
  assert.deepEqual([r.ok, r.rule], [false, 'copy-torn'], JSON.stringify(r));
});

test('torn_a_ref_that_moves_between_the_two_hashes_gives_copy_torn_though_no_file_changed', async () => {
  const src = makeSource('ep13-ref');
  commitFiles(src, { 'a.txt': 'a\n' });
  const second = commitFiles(src, { 'b.txt': 'b\n' });
  src.git('branch', 'side', 'HEAD~1');
  let moved = false;
  const r = await copyNow(src, { seams: { onCopied: () => { if (!moved) { moved = true; src.git('update-ref', 'refs/heads/side', second); } } } });
  assert.deepEqual([r.ok, r.rule], [false, 'copy-torn']);
});

/** The seam cases of the second walk: `change` runs once, right after `work/z.txt` (the last file) is copied. The same source is made each time. */
const CHANGES = Object.freeze({
  'a copied file is changed': w => appendFileSync(path.join(w, 'a.txt'), 'more'),
  'a copied file is changed and its mtime is put back': w => {
    const st = statSync(path.join(w, 'a.txt'));
    writeFileSync(path.join(w, 'a.txt'), 'A-1\n');
    utimesSync(path.join(w, 'a.txt'), st.atime, st.mtime);
  },
  'a file is added to a folder already listed': w => writeFileSync(path.join(w, 'dir', 'added.txt'), 'x'),
  'a copied file is deleted': w => rmSync(path.join(w, 'a.txt')),
  'a copied file is replaced by a rename with the same size': w => {
    writeFileSync(path.join(w, 'a.new'), 'B-2\n');
    renameSync(path.join(w, 'a.new'), path.join(w, 'a.txt'));
  },
});

function sourceForSecondWalk(name) {
  const src = makeSource(name);
  commitFiles(src, { 'a.txt': 'A-1\n', 'dir/in.txt': 'i\n', 'z.txt': 'z\n' });
  return src;
}

test('torn_the_second_walk_finds_each_change_made_after_a_file_was_copied', async () => {
  for (const [label, change] of Object.entries(CHANGES)) {
    const src = sourceForSecondWalk('ep13-walk2');
    let done = false;
    const r = await copyNow(src, { seams: { onCopied: rel => { if (rel === 'work/z.txt' && !done) { done = true; change(src.live.work); } } } });
    assert.deepEqual([r.ok, r.rule], [false, 'copy-torn'], label);
  }
});

test('torn_with_no_change_the_pass_is_good', async () => {
  const src = sourceForSecondWalk('ep13-nochange');
  const r = await copyNow(src, { seams: { onCopied: () => {} } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(textAt(staged(src, 'a.txt')), 'A-1\n');
});

test('the_naive_copy_breaks_each_guarantee_of_the_kinds_and_metadata_groups_so_the_fixture_can_show_a_defect', () => {
  const src = makeSource('ep13-naive');
  commitFiles(src, { 'real.txt': 'r\n' });
  symlinkSync('/usr/bin/env', path.join(src.live.work, 'l-abs'));
  writeTree(src.live.work, { 'sub/.git/config': '[core]\n' });
  mkdirSync(path.join(src.live.work, '.git', 'hooks'), { recursive: true });
  writeFileSync(path.join(src.live.work, '.git', 'hooks', 'post-checkout'), '#!/bin/sh\n');
  writeFileSync(path.join(src.live.work, '.git', 'config'), '[core]\n\tfsmonitor = /bin/true\n');
  const to = src.at('naive');
  naiveCopy(src.live.work, to);
  assert.equal(noLinks(to).length > 0, true, 'the naive copy keeps a link');
  assert.equal(listing(to).some(([p]) => p === 'sub/.git'), true, 'the naive copy keeps a nested .git');
  assert.equal(listing(to).some(([p]) => p === '.git/hooks'), true, 'the naive copy keeps the hooks');
  assert.notEqual(readFileSync(path.join(to, '.git', 'config'), 'utf8'), COAI_GIT_CONFIG, 'the naive copy keeps the hostile config');
  assert.equal(readlinkSync(path.join(to, 'l-abs')), '/usr/bin/env');
});
