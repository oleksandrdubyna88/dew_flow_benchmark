// T-EP13, the swap and its recovery (E10 PR 2, spec 5.4 steps 1 and 4), with an `fs` seam. The two generations are told apart by a `GEN.txt` working file in `work` and in `wt`: `old` is in `live/`, `new` in `next/`. No bwrap, no vendor, no network.
import assert from 'node:assert/strict';
import nodeFs, { existsSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { recoverSwap, refreshCopy, swapCopy } from '../lib/coai-copy.mjs';
import { copySession, listing, refreshArgs, refreshSeams, stageNew, stubRun } from './coai-copy-fixture.mjs';

class Stop extends Error {}
const isGenRename = (a, b) => [a, b].some(p => /\/(live|next|old)\/(work|wt)$/.test(p));

/** An `fs` whose `renameSync` runs the real rename, then calls `after(n, from, to)`; `before(n, from, to)` runs first. `n` counts the renames of the swap or the recovery (the marker's own rename too). */
function rigged({ before = () => {}, after = () => {} }) {
  let n = 0;
  return { ...nodeFs, renameSync(a, b) { n += 1; before(n, a, b); nodeFs.renameSync(a, b); after(n, a, b); } };
}

const throwsOnGenRename = k => {
  let seen = 0;
  return rigged({ before: (n, a, b) => { if (isGenRename(a, b)) { seen += 1; if (seen === k) throw Object.assign(new Error('rename failed'), { code: 'EIO' }); } } });
};
const stopsAfter = j => rigged({ after: n => { if (n === j) throw new Stop('interrupted'); } });
const marker = s => path.join(s.crepo, 'swapping');

test('T_EP13_swap_a_rename_that_throws_at_each_of_the_four_renames_gives_copy_error_with_the_old_pair_back_and_the_next_swap_passes', () => {
  for (const k of [1, 2, 3, 4]) {
    const s = copySession(`ep13-swap-i${k}`);
    stageNew(s);
    const r = swapCopy({ crepo: s.crepo, fs: throwsOnGenRename(k) });
    assert.deepEqual([r.ok, r.reason], [false, 'copy-error'], `rename ${k}`);
    assert.deepEqual(s.gens(), ['old', 'old'], `rename ${k}: both are the OLD generation`);
    assert.equal(existsSync(marker(s)), false, `rename ${k}: the marker is gone`);
    assert.equal(swapCopy({ crepo: s.crepo }).ok, true, `rename ${k}: the next swap passes`);
    assert.deepEqual(s.gens(), ['new', 'new']);
  }
});

test('T_EP13_swap_an_interruption_after_the_marker_and_after_each_of_the_four_renames_is_restored_by_the_next_refresh_to_one_whole_generation', async () => {
  for (const j of [1, 2, 3, 4, 5]) {
    const s = copySession(`ep13-swap-ii${j}`);
    stageNew(s);
    assert.throws(() => swapCopy({ crepo: s.crepo, fs: stopsAfter(j) }), Stop, `stop ${j}`);
    assert.equal(existsSync(marker(s)), true, `stop ${j}: the marker stays`);
    const back = recoverSwap({ crepo: s.crepo });
    assert.deepEqual([back.ok, back.value.recovered], [true, true], `stop ${j}`);
    assert.deepEqual(s.gens(), ['old', 'old'], `stop ${j}: restored to the old generation, never a mix`);
    assert.equal(existsSync(marker(s)), false);
    // The same cut, then the REFRESH (it recovers first, then makes and swaps a new copy).
    const s2 = copySession(`ep13-swap-ii${j}b`);
    stageNew(s2);
    assert.throws(() => swapCopy({ crepo: s2.crepo, fs: stopsAfter(j) }), Stop);
    const r = await refreshCopy({ ...refreshArgs(s2), seams: refreshSeams(s2, stubRun(s2).run) });
    assert.equal(r.ok, true, `stop ${j}: ${JSON.stringify(r)}`);
    assert.equal(r.value.recovered, true);
    assert.deepEqual(s2.gens(), ['new', 'new'], `stop ${j}: one whole generation`);
    assert.equal(existsSync(marker(s2)), false);
  }
});

test('T_EP13_swap_an_interruption_inside_the_recovery_after_each_of_its_renames_ends_the_same_way_on_the_next_refresh', async () => {
  for (const j of [1, 2, 3, 4]) {
    const s = copySession(`ep13-swap-iii${j}`);
    stageNew(s);
    assert.throws(() => swapCopy({ crepo: s.crepo, fs: stopsAfter(5) }), Stop); // all four renames done, the marker still there
    assert.throws(() => recoverSwap({ crepo: s.crepo, fs: stopsAfter(j) }), Stop, `recovery stop ${j}`);
    const r = await refreshCopy({ ...refreshArgs(s), seams: refreshSeams(s, stubRun(s).run) });
    assert.equal(r.ok, true, `recovery stop ${j}: ${JSON.stringify(r)}`);
    assert.deepEqual(s.gens(), ['new', 'new'], `recovery stop ${j}`);
    assert.equal(existsSync(marker(s)), false);
  }
});

test('T_EP13_swap_a_recovery_whose_rename_throws_is_copy_recover_and_no_file_was_removed', async () => {
  const s = copySession('ep13-swap-iv');
  stageNew(s);
  assert.throws(() => swapCopy({ crepo: s.crepo, fs: stopsAfter(3) }), Stop);
  const before = listing(s.crepo);
  const failing = rigged({ before: () => { throw Object.assign(new Error('rename failed'), { code: 'EIO' }); } });
  const r = recoverSwap({ crepo: s.crepo, fs: failing });
  assert.deepEqual([r.ok, r.reason], [false, 'copy-recover']);
  const viaRefresh = await refreshCopy({ ...refreshArgs(s), seams: refreshSeams(s, stubRun(s).run, { fs: failing }) });
  assert.deepEqual([viaRefresh.ok, viaRefresh.reason], [false, 'copy-recover']);
  assert.deepEqual(listing(s.crepo), before, 'nothing was removed');
});

test('T_EP13_swap_the_first_refresh_of_a_session_passes_with_old_present_and_empty_and_leaves_the_old_pair_in_it', async () => {
  const s = copySession('ep13-swap-v');
  assert.deepEqual(listing(path.join(s.crepo, 'old')), []);
  const r = await refreshCopy({ ...refreshArgs(s), seams: refreshSeams(s, stubRun(s).run) });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(s.gens(), ['new', 'new']);
  const oldGen = ['work/GEN.txt', 'wt/w1/GEN.txt'].map(rel => nodeFs.readFileSync(path.join(s.crepo, 'old', rel), 'utf8'));
  assert.deepEqual(oldGen, ['old', 'old'], 'the swap does not remove the old pair: a process of coai may still use it');
});

test('the_old_pair_is_removed_when_the_next_refresh_stages_and_not_at_the_end_of_the_swap_before_it', async () => {
  const s = copySession('ep13-swap-late-clear');
  const first = await refreshCopy({ ...refreshArgs(s), seams: refreshSeams(s, stubRun(s).run) });
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.notDeepEqual(listing(path.join(s.crepo, 'old')), [], 'after the swap the old pair is still there');
  const seen = [];
  const box = stubRun(s);
  const run = async (...args) => { seen.push(listing(path.join(s.crepo, 'old'))); return box.run(...args); };
  const second = await refreshCopy({ ...refreshArgs(s), seams: refreshSeams(s, run) });
  assert.equal(second.ok, true, JSON.stringify(second));
  assert.deepEqual(seen, [[]], 'the staging of the next refresh emptied old/ before the box ran');
});

test('T_EP13_swap_a_state_the_fixed_order_cannot_give_is_copy_recover', () => {
  const s = copySession('ep13-swap-state');
  stageNew(s);
  for (const n of ['work', 'wt']) nodeFs.mkdirSync(path.join(s.crepo, 'old', n)); // old, live and next all exist for each name
  nodeFs.writeFileSync(marker(s), 'x');
  const r = recoverSwap({ crepo: s.crepo });
  assert.deepEqual([r.ok, r.reason], [false, 'copy-recover']);
  assert.deepEqual(s.gens(), ['old', 'old']);
});

test('T_EP13_swap_with_no_marker_nothing_is_restored', () => {
  const s = copySession('ep13-swap-nomarker');
  stageNew(s);
  nodeFs.mkdirSync(path.join(s.crepo, 'old', 'work'));
  const r = recoverSwap({ crepo: s.crepo });
  assert.deepEqual([r.ok, r.value.recovered], [true, false]);
  assert.equal(existsSync(path.join(s.crepo, 'old', 'work')), true, 'old/work is left as it was');
});
