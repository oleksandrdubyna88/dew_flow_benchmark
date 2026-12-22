// T-EP13, the script's part 2 (E10 PR 2, spec 5.3 and 5.4): the bounds of the source, what git can make from a small source, and the host's own check of the staging folder (`copyProblems`). The script's functions on temp folders; no bwrap, no vendor, no network.
import assert from 'node:assert/strict';
import nodeFs, { linkSync, mkdirSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { COPY_BOUNDS } from '../lib/coai-copy-box.mjs';
import { copyProblems } from '../lib/coai-copy.mjs';
import { addWorktree, commitFiles, copyNow, git, listing, makeSource, writeTree } from './coai-copy-fixture.mjs';

const MIB = 1024 * 1024;
const rulesOf = r => [r.ok, r.rule];

/** One bound: a source one over it must give `copy-bound`, a source one under (or at) it must pass. `build(src, over)` makes the source. */
function overAndUnder(label, bounds, build) {
  test(`bounds_${label}_one_over_is_copy_bound_and_one_under_passes`, async () => {
    const under = makeSource(`ep13-b-${label}-u`);
    build(under, false);
    const passed = await copyNow(under, { bounds });
    assert.equal(passed.ok, true, `under: ${JSON.stringify(passed)}`);
    const over = makeSource(`ep13-b-${label}-o`);
    build(over, true);
    const stopped = await copyNow(over, { bounds });
    assert.deepEqual([stopped.ok, stopped.rule, stopped.bound], [false, 'copy-bound', label], 'over');
  });
}

const files = (n, prefix = 'f') => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${prefix}${i}.txt`, 'x']));

overAndUnder('entries', { entries: 5 }, (src, over) => writeTree(src.live.work, files(over ? 6 : 5)));
overAndUnder('copyBytes', { copyBytes: 100 }, (src, over) => writeTree(src.live.work, { 'a.txt': 'x'.repeat(over ? 101 : 100) }));
overAndUnder('fileBytes', { fileBytes: 10 }, (src, over) => writeTree(src.live.work, { 'a.txt': 'x'.repeat(over ? 11 : 10) }));
overAndUnder('depth', { depth: 3 }, (src, over) => writeTree(src.live.work, { [over ? 'a/b/c/d/f.txt' : 'a/b/c/f.txt']: 'x' }));
overAndUnder('refs', { refs: 2 }, (src, over) => {
  commitFiles(src, { 'a.txt': 'a\n' });
  src.git('branch', 'x');
  if (over) src.git('branch', 'y');
});
overAndUnder('packs', { packs: 1 }, (src, over) => {
  commitFiles(src, { 'a.txt': 'a\n' });
  src.git('repack', '-q', '-a', '-d');
  if (over) {
    commitFiles(src, { 'b.txt': 'b\n' });
    src.git('repack', '-q', '-d');
  }
});
overAndUnder('worktrees', { worktrees: 1 }, (src, over) => {
  commitFiles(src, { 'a.txt': 'a\n' });
  addWorktree(src, 'wt1');
  if (over) addWorktree(src, 'wt2');
});
overAndUnder('looseObjects', { looseObjects: 3 }, (src, over) => {
  commitFiles(src, { 'a.txt': 'a\n' });
  if (over) commitFiles(src, { 'b.txt': 'b\n' });
});

/** A repository whose one pack is small and holds a big file of zeros (the file is in an old commit; the working tree has none): what a small source can make git do. */
function zerosPack(src, mib) {
  commitFiles(src, { 'a.txt': 'a\n' });
  writeFileSync(path.join(src.live.work, 'big.bin'), Buffer.alloc(mib * MIB));
  src.git('add', 'big.bin');
  src.git('commit', '-q', '-m', 'big');
  src.git('rm', '-q', 'big.bin');
  src.git('commit', '-q', '-m', 'no big');
  src.git('gc', '-q', '--prune=now');
  const packs = listing(path.join(src.live.work, '.git', 'objects', 'pack')).filter(([p]) => p.endsWith('.pack'));
  assert.equal(packs.length, 1);
  const size = Number(spawnSync('/usr/bin/stat', ['-c', '%s', path.join(src.live.work, '.git', 'objects', 'pack', packs[0][0])], { encoding: 'utf8', timeout: 30_000, killSignal: 'SIGKILL' }).stdout);
  assert.ok(size < MIB, `the pack is ${size} bytes: a small source`);
}

test('git_limits_a_pack_under_1_MiB_that_holds_one_80_MiB_file_of_zeros_is_copy_bound_for_an_object_over_64_MiB', async () => {
  const src = makeSource('ep13-git-80');
  zerosPack(src, 80);
  const r = await copyNow(src);
  assert.deepEqual(rulesOf(r), [false, 'copy-bound'], JSON.stringify(r));
  assert.equal(r.bound, 'objectBytes');
});

test('git_limits_a_pack_with_one_300_MiB_file_of_zeros_and_gitMemBytes_at_100_MiB_is_copy_bound_from_index_pack_and_the_script_still_gives_its_result_line', async () => {
  const src = makeSource('ep13-git-300');
  zerosPack(src, 300);
  const r = await copyNow(src, { bounds: { gitMemBytes: 100 * MIB } });
  assert.deepEqual(rulesOf(r), [false, 'copy-bound'], JSON.stringify(r));
  assert.deepEqual([r.git, r.bound], ['index-pack', 'git']);
});

test('git_limits_gitFileBytes_at_1000_is_copy_bound_when_index_pack_ends_by_SIGXFSZ', async () => {
  const src = makeSource('ep13-git-fsize');
  commitFiles(src, { 'a.txt': 'a\n' });
  src.git('gc', '-q', '--prune=now');
  const r = await copyNow(src, { bounds: { gitFileBytes: 1000 } });
  assert.deepEqual(rulesOf(r), [false, 'copy-bound'], JSON.stringify(r));
  assert.deepEqual([r.git, r.bound], ['index-pack', 'git']);
});

const blobOf = src => git(src.live.work, ['hash-object', '-w', '--stdin'], { home: src.root, input: 'x' });
const mktree = (src, lines) => git(src.live.work, ['mktree'], { home: src.root, input: `${lines.join('\n')}\n` });

/** A commit of the given tree on `main`; the work folder stays empty. */
function commitTree(src, tree) {
  src.git('update-ref', 'refs/heads/main', git(src.live.work, ['commit-tree', tree, '-m', 'c'], { home: src.root }));
}

/** A commit whose tree is `levels` levels of 10 entries that all name the SAME lower tree: 10 tree objects that name 10^levels files. */
function explodingCommit(src, levels) {
  const blob = blobOf(src);
  let tree = mktree(src, Array.from({ length: 10 }, (_, i) => `100644 blob ${blob}\tf${i}`));
  for (let level = 1; level < levels; level += 1) tree = mktree(src, Array.from({ length: 10 }, (_, i) => `040000 tree ${tree}\td${i}`));
  commitTree(src, tree);
}

test('git_limits_a_commit_whose_tree_is_8_levels_of_10_entries_of_the_same_tree_names_10_to_the_8_files_and_is_copy_bound_in_under_5_seconds', async () => {
  const src = makeSource('ep13-git-bomb');
  explodingCommit(src, 8);
  const started = Date.now();
  const r = await copyNow(src);
  assert.deepEqual(rulesOf(r), [false, 'copy-bound'], JSON.stringify(r));
  assert.equal(r.bound, 'treeEntries');
  assert.ok(Date.now() - started < 5000, `took ${Date.now() - started} ms`);
});

test('git_limits_a_commit_with_20001_names_of_one_small_blob_is_copy_bound_and_20000_passes', async () => {
  for (const [n, expected] of [[20_000, [true, null]], [20_001, [false, 'copy-bound']]]) {
    const src = makeSource(`ep13-git-names-${n}`);
    const blob = blobOf(src);
    commitTree(src, mktree(src, Array.from({ length: n }, (_, i) => `100644 blob ${blob}\tn${i}`)));
    const r = await copyNow(src);
    assert.deepEqual(rulesOf(r), expected, `${n} names`);
    if (!r.ok) assert.equal(r.bound, 'treeEntries');
  }
});

/** A good copy: a commit in a pack, a loose commit, a worktree; `dir` = the staging folder. */
async function goodCopy() {
  const src = makeSource('ep13-check');
  commitFiles(src, { 'keep.txt': 'k\n', 'd/x.txt': 'x\n' });
  src.git('gc', '-q');
  commitFiles(src, { 'loose.txt': 'l\n' });
  const { id } = addWorktree(src, 'wt1');
  const r = await copyNow(src);
  assert.equal(r.ok, true, JSON.stringify(r));
  const dir = path.join(src.root, 'stage');
  return { src, dir, id, problems: (bounds = COPY_BOUNDS) => copyProblems(dir, { final: src.final, bounds }) };
}

test('the_host_check_finds_none_in_a_good_copy', async () => {
  const g = await goodCopy();
  assert.deepEqual(g.problems(), []);
});

/** The name of one loose-object folder of a good copy (the good copy holds a loose commit made after `gc`). */
const looseFolder = g => readdirSync(path.join(g.dir, 'work', '.git', 'objects')).find(n => /^[0-9a-f]{2}$/.test(n));

const PLANTS = Object.freeze({
  'a symbolic link': (g) => symlinkSync('keep.txt', path.join(g.dir, 'work', 'lnk')),
  'a FIFO': (g) => assert.equal(spawnSync('/usr/bin/mkfifo', [path.join(g.dir, 'work', 'pipe')], { timeout: 30_000, killSignal: 'SIGKILL' }).status, 0),
  'a regular file with nlink over 1': (g) => linkSync(path.join(g.dir, 'work', 'keep.txt'), path.join(g.dir, 'work', 'hard.txt')),
  'a nested .git folder': (g) => mkdirSync(path.join(g.dir, 'work', 'd', '.git')),
  'a nested .GIT file in a worktree': (g) => writeFileSync(path.join(g.dir, 'wt', 'wt1', '.GIT'), 'x'),
  'a name in .git outside the list': (g) => mkdirSync(path.join(g.dir, 'work', '.git', 'hooks')),
  'a name in a worktree folder outside the list': (g) => writeFileSync(path.join(g.dir, 'work', '.git', 'worktrees', g.id, 'logs'), 'x'),
  'a name in objects/pack that is not a pack': (g) => writeFileSync(path.join(g.dir, 'work', '.git', 'objects', 'pack', 'evil.txt'), 'x'),
  'a config that is not the host text': (g) => { const f = path.join(g.dir, 'work', '.git', 'config'); rmSync(f); writeFileSync(f, '[core]\n\tfsmonitor = /bin/true\n'); },
  'a config that is a link': (g) => { const f = path.join(g.dir, 'work', '.git', 'config'); rmSync(f); symlinkSync('/etc/hostname', f); },
  'a worktree .git file that is not the host text': (g) => writeFileSync(path.join(g.dir, 'wt', 'wt1', '.git'), 'gitdir: /elsewhere\n'),
  'a commondir that is not the host text': (g) => writeFileSync(path.join(g.dir, 'work', '.git', 'worktrees', g.id, 'commondir'), '../../..\n'),
  'a gitdir that is not the host text': (g) => writeFileSync(path.join(g.dir, 'work', '.git', 'worktrees', g.id, 'gitdir'), '/elsewhere/.git\n'),
  'a name at the top that is not work or wt': (g) => writeFileSync(path.join(g.dir, 'extra'), 'x'),
  'a file in objects that is not a loose object or a pack folder': (g) => writeFileSync(path.join(g.dir, 'work', '.git', 'objects', 'evil'), 'x'),
  'a folder objects/info': (g) => mkdirSync(path.join(g.dir, 'work', '.git', 'objects', 'info')),
  'a file in a loose object folder whose name is not 38 hex': (g) => writeFileSync(path.join(g.dir, 'work', '.git', 'objects', looseFolder(g), 'evil'), 'x'),
  'a folder inside a loose object folder': (g) => mkdirSync(path.join(g.dir, 'work', '.git', 'objects', looseFolder(g), 'sub')),
  'a folder in objects/pack': (g) => mkdirSync(path.join(g.dir, 'work', '.git', 'objects', 'pack', 'sub')),
  'a folder under refs that is not heads or tags': (g) => mkdirSync(path.join(g.dir, 'work', '.git', 'refs', 'remotes')),
  'a file directly under refs': (g) => writeFileSync(path.join(g.dir, 'work', '.git', 'refs', 'stash'), `${'a'.repeat(40)}\n`),
  'a loose ref that is not 41 bytes': (g) => writeFileSync(path.join(g.dir, 'work', '.git', 'refs', 'heads', 'bad'), 'ref: refs/heads/main\n'),
  'a loose ref of 41 bytes that is not hex': (g) => writeFileSync(path.join(g.dir, 'work', '.git', 'refs', 'heads', 'bad'), `${'z'.repeat(40)}\n`),
  'a worktree folder with no listed worktree behind it': (g) => { mkdirSync(path.join(g.dir, 'wt', 'extra')); writeFileSync(path.join(g.dir, 'wt', 'extra', '.git'), `gitdir: ${g.src.final.work}/.git/worktrees/${g.id}\n`); },
  'a file in the wt folder': (g) => writeFileSync(path.join(g.dir, 'wt', 'file.txt'), 'x'),
  'a worktree id with a leading dot': (g) => renameSync(path.join(g.dir, 'work', '.git', 'worktrees', g.id), path.join(g.dir, 'work', '.git', 'worktrees', '.hid')),
});

test('the_host_check_finds_each_problem_of_the_spec_when_it_is_planted', async () => {
  const missed = [];
  const wrongRule = [];
  for (const [label, plant] of Object.entries(PLANTS)) {
    const g = await goodCopy();
    plant(g);
    const found = g.problems();
    if (found.length === 0) missed.push(label);
    else if (!found.every(p => p.rule === 'copy-verify')) wrongRule.push(`${label}: ${JSON.stringify(found)}`);
  }
  assert.deepEqual(missed, [], 'planted and not found');
  assert.deepEqual(wrongRule, [], 'found with another rule');
});

test('a_staging_folder_over_stagedBytes_or_stagedEntries_is_copy_bound_from_the_host_check', async () => {
  const g = await goodCopy();
  assert.deepEqual(g.problems({ ...COPY_BOUNDS, stagedBytes: 10 }).map(p => [p.rule, p.bound]), [['copy-bound', 'stagedBytes']]);
  assert.deepEqual(g.problems({ ...COPY_BOUNDS, stagedEntries: 3 }).map(p => [p.rule, p.bound]), [['copy-bound', 'stagedEntries']]);
  assert.deepEqual(g.problems({ ...COPY_BOUNDS }), []);
});

test('the_host_check_looks_at_each_entry_of_the_staging_folder_once_and_still_counts_its_entries_and_bytes', async () => {
  const g = await goodCopy();
  const seen = new Map();
  const fs = { ...nodeFs, lstatSync: (p, ...rest) => { seen.set(String(p), (seen.get(String(p)) ?? 0) + 1); return nodeFs.lstatSync(p, ...rest); } };
  assert.deepEqual(copyProblems(g.dir, { final: g.src.final, bounds: COPY_BOUNDS, fs }), []);
  assert.deepEqual([...seen].filter(([, n]) => n > 1).map(([p]) => p), [], 'an entry was looked at more than once');
  assert.ok(seen.size > 10, 'the walk saw the entries');
  assert.deepEqual(copyProblems(g.dir, { final: g.src.final, bounds: { ...COPY_BOUNDS, stagedEntries: 3 } }).map(p => p.bound), ['stagedEntries']);
});
