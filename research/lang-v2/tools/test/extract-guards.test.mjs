// The guards of the extraction (F3.S3, PR 13, the coai code gate; findings 3, 7, 8, 9 and 13): one list of the series' inputs for the link guard and the fingerprints, the links on the way to a session file, the home written as `~` only as a path, the
// case ids matched through a Set, and an output that may never lie inside the series. Fixture series only; no private file.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { extract } from '../extract.mjs';
import { isIdIn, tidy } from '../extract-clean.mjs';
import { DERIVED_DIR, SERIES_INPUTS, SESSION_FILES } from '../extract-series.mjs';
import { recordFixture } from './fixture-record.mjs';

const refused = async (f, word, over = {}) => { const r = await extract({ ...f.options, ...over }); assert.equal(r.exit, 4, `a refusal (exit 4), got ${r.exit}: ${r.lines.join(' | ')}`); assert.match(r.lines.join('\n'), word); return r; };
const treeOf = root => Object.fromEntries(readdirSync(root, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => [path.join(e.parentPath, e.name), createHash('sha256').update(readFileSync(path.join(e.parentPath, e.name))).digest('hex')]));

/** Move `rel` of the series aside and put a link to it in its place. */
function linkAt(series, rel) {
  const [at, aside] = [path.join(series, rel), `${path.join(series, rel)}.real`];
  renameSync(at, aside);
  symlinkSync(aside, at);
}

test('Every_input_of_the_series_the_extraction_reads_is_in_the_one_list_and_a_link_at_any_of_them_is_refused', async () => {
  const READ = ['explore-series.json', 'inputs.json', 'run-map.json', 'ledger.ndjson', 'aliases.json', 'pairs', 'adjudication/summary.json', 'adjudication/revised.json'];
  assert.deepEqual([...SERIES_INPUTS].sort(), READ.sort(), 'the list holds every top-level input the extraction reads (a new read is added to the list on purpose)');
  for (const rel of [...SERIES_INPUTS, DERIVED_DIR]) {
    const f = await recordFixture();
    linkAt(f.series, rel);
    await refused(f, new RegExp(`${rel.replace('.', '\\.')} is a link`));
  }
  const f = await recordFixture();
  const done = await extract(f.options);
  assert.equal(done.exit, 0, done.lines.join('\n'));
  const paths = JSON.parse(readFileSync(f.options.out, 'utf8')).head.reads.map(r => r.path);
  for (const rel of SERIES_INPUTS) assert.ok(paths.some(p => p === rel || p.startsWith(`${rel}/`)), `${rel} is fingerprinted: the list the guard uses is the list the reads use`);
});

test('A_link_on_the_way_to_a_session_file_or_at_a_session_file_is_refused_the_session_folder_and_the_score_folders_included', async () => {
  for (const rel of ['s', 's/05c1', 's/05c1/score', 's/05c1/score/passes', ...SESSION_FILES.map(file => `s/05c1/${file}`)]) {
    const f = await recordFixture();
    linkAt(f.series, rel);
    await refused(f, new RegExp(`${rel.replaceAll('.', '\\.')} is a link`));
  }
});

test('The_home_is_written_as_a_tilde_only_as_a_path_and_never_when_it_is_empty_or_the_root', () => {
  const home = '/home/a';
  assert.equal(tidy('/home/a/x and /home/a', home), '~/x and ~');
  assert.equal(tidy('/home/ab/x', home), '/home/ab/x', 'a longer name is not the home');
  assert.equal(tidy('/data/home/a/x', home), '/data/home/a/x', 'a name that only ends in the home is not the home');
  assert.deepEqual(tidy({ '/home/a/k': ['/home/a/'] }, home), { '~/k': ['~/'] }, 'keys and nested values');
  assert.equal(tidy('/x/y', ''), '/x/y', 'an empty home changes nothing');
  assert.equal(tidy('/x/y', '/'), '/x/y', 'the root as a home changes nothing');
  assert.equal(tidy('/x/y', undefined), '/x/y');
});

test('The_case_ids_are_matched_through_the_Set_and_the_long_ids_are_listed_once_per_predicate', () => {
  let walks = 0;
  class Counting extends Set { [Symbol.iterator]() { walks += 1; return super[Symbol.iterator](); } }
  const found = isIdIn(new Counting(['short', 'hx05long']));
  const texts = Array.from({ length: 50 }, (_, i) => `text ${i}`);
  assert.equal(texts.some(found), false);
  assert.equal(found('short'), true, 'an exact id of any length');
  assert.equal(found('a hx05long b'), true, 'a long id inside a text');
  assert.equal(found('a short b'), false, 'a short id only as a whole value');
  assert.ok(walks <= 1, `the ids are walked once per predicate, not once per string (${walks} walks)`);
});

test('An_output_inside_the_series_by_its_name_or_through_a_link_is_refused_before_anything_is_read_and_nothing_is_written', async () => {
  const f = await recordFixture();
  const before = treeOf(f.series);
  await refused(f, /inside the series folder/, { out: path.join(f.series, 'data', 'x.json') });
  await refused(f, /inside the series folder/, { out: f.series });
  const elsewhere = tmpDir('lv2-out-link');
  symlinkSync(f.series, path.join(elsewhere, 'lnk'));
  await refused(f, /inside the series folder.*real path/, { out: path.join(elsewhere, 'lnk', 'data', 'x.json') });
  const linkedSeries = path.join(elsewhere, 'series-link');
  symlinkSync(f.series, linkedSeries);
  await refused(f, /inside the series folder/, { series: linkedSeries, out: path.join(f.series, 'y.json') });
  assert.deepEqual(treeOf(f.series), before, 'nothing was written into the series');
  mkdirSync(path.join(elsewhere, 'ok'), { recursive: true });
  const fine = await extract({ ...f.options, out: path.join(elsewhere, 'ok', 'x.json') });
  assert.equal(fine.exit, 0, fine.lines.join('\n'));
});
