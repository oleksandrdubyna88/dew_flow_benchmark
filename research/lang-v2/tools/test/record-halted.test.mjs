// Scenario 118a (F3.S3, PR 13): the report's half of scenario 54e. A series that was halted, archived, freed, resumed and restored gives the data file and the report of one that never halted; the same with the three cache folders still freed; and the raw
// hash list is refused until `stage-restore` ran, then equals the straight series' list. The harness's own verbs (`archiveSeries`, `freeSeries`, `restoreSeries`) do the halting and the freeing, over fixture series built in a temp home.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ok } from '../../../../spikes/minigit-bench/lib/result.mjs';
import { readRunMap } from '../../../../spikes/minigit-bench/lib/run-map.mjs';
import { runMapFileOf } from '../../../../spikes/lang-explore/lib/series.mjs';
import { archiveSeries, freeSeries, restoreSeries } from '../../../../spikes/lang-explore/lib/stage-archive.mjs';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { extract } from '../extract.mjs';
import { manifestFolder, recordManifest } from '../record-manifest.mjs';
import { render } from '../render.mjs';
import { recordFixture } from './fixture-record.mjs';

const NOW = () => new Date('2026-12-06T10:00:00.000Z');
const reading = series => () => { const map = readRunMap(runMapFileOf(series)); return map.ok ? ok({ map: map.value, unreadSlots: [] }) : map; };
const lists = folder => readFileSync(path.join(folder, 'raw-manifest.tsv'), 'utf8').split('\n').filter(l => l !== '' && !/\t(archive\.json|series\.lock)$/.test(l));
const CACHE = ['box/nuget', 'box/npm', 'box/home/.dotnet'];

/** The data file and the report of a fixture, by the two tools. */
async function reportOf(options) {
  const done = await extract(options);
  assert.equal(done.exit, 0, done.lines.join('\n'));
  const out = tmpDir('lv2-halted-out');
  assert.equal(render({ data: options.out, out }).exit, 0);
  return { data: readFileSync(options.out, 'utf8'), report: readFileSync(path.join(out, 'RESULTS_lang_v2_stage1_2026-12-06.md'), 'utf8') };
}

/** A byte-for-byte copy of the straight series in another home, with the options to extract it. */
function copyOf(straight) {
  const home = tmpDir('lv2-halted-home');
  const series = path.join(home, 'rsd', 'lang-v2', 'explore', path.basename(straight.series));
  mkdirSync(path.dirname(series), { recursive: true });
  cpSync(straight.series, series, { recursive: true });
  const out = path.join(tmpDir('lv2-halted-copy-out'), 'data', path.basename(straight.options.out));
  return { series, options: { ...straight.options, series, home, out } };
}

const seedCaches = series => {
  for (const rid of Object.keys(readRunMap(runMapFileOf(series)).value.sessions).filter(r => r !== 'pl0001')) {
    for (const sub of CACHE) { mkdirSync(path.join(series, 's', rid, sub), { recursive: true }); writeFileSync(path.join(series, 's', rid, sub, 'cache.bin'), 'a cache file'); }
  }
};

test('A_series_that_was_halted_archived_freed_resumed_and_restored_gives_the_data_file_and_the_report_of_one_that_never_halted', async () => {
  const straight = await recordFixture();
  seedCaches(straight.series);
  const halted = copyOf(straight);
  const before = await reportOf(straight.options);
  assert.equal(archiveSeries({ series: halted.series, to: tmpDir('lv2-halted-backup'), now: NOW }).ok, true);
  const freed = freeSeries({ series: halted.series, reading: reading(halted.series) });
  assert.equal(freed.ok, true, freed.reason);
  assert.ok(freed.value.sessions.length >= 12, 'the sessions of the finished slots are freed');
  assert.equal(existsSync(path.join(halted.series, 's', freed.value.sessions[0], 'box', 'nuget')), false, 'the cache folders are gone from the disk');
  const during = await reportOf(halted.options);
  assert.equal(during.data, before.data, 'with the cache folders still freed the data file is the straight series\' file, byte for byte');
  assert.equal(during.report, before.report, 'and so is the report');
  const refused = await recordManifest({ series: halted.series, out: halted.options.out });
  assert.equal(refused.exit, 4, 'the hash list is refused while a session is freed');
  assert.match(refused.lines.join('\n'), /stage-restore/);
  assert.equal(existsSync(manifestFolder({ series: halted.series, out: halted.options.out })), false, 'and nothing is written');
  assert.equal(restoreSeries({ series: halted.series }).ok, true);
  const after = await reportOf(halted.options);
  assert.deepEqual([after.data, after.report], [before.data, before.report], 'after the restore the files are still the same bytes');
  for (const f of [straight, halted]) assert.equal((await recordManifest({ series: f.series ?? f.options.series, out: f.options.out })).exit, 0);
  const [a, b] = [straight, halted].map(f => lists(manifestFolder({ series: f.series ?? f.options.series, out: f.options.out })));
  assert.deepEqual(b, a, 'the hash list of the restored series equals the straight series\' list (but for the archive\'s own two files)');
});

test('The_hash_list_runs_v1_through_the_shared_bounded_launcher_and_a_command_that_outlives_its_ceiling_is_a_refusal', async () => {
  const f = await recordFixture();
  const slow = await recordManifest({ series: f.series, out: f.options.out, timeoutMs: 1 });
  assert.equal(slow.exit, 4, slow.lines.join('\n'));
  assert.match(slow.lines.join('\n'), /timed out/);
  const source = readFileSync(path.resolve(import.meta.dirname, '..', 'record-manifest.mjs'), 'utf8');
  assert.doesNotMatch(source, /child_process|spawnSync|spawn\(/, 'no process is started here: the one launcher is the shared runBounded');
  assert.match(source, /runBounded/);
});
