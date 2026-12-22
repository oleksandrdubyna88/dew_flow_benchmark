// What the extraction reads of a session, and how it refuses (F3.S3, PR 13, the coai code gate; findings 1, 2, 4, 5, 6, 10, 12 and 14): one helper reads the pass files once and gives the first completed attempt of each pass; a stored file that is not JSON is a
// refusal naming it; the data-ness of a session has one source, the run-map; the summary and the revised file must both be complete; the revised rows must agree with the run-map and the record. Fixture series only; no private file.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { extract } from '../extract.mjs';
import { scoringCulture } from '../extract-facts.mjs';
import { memoryOf } from '../extract-memory.mjs';
import { completedPassesOf } from '../extract-passes.mjs';
import { defaultSpecs, recordFixture } from './fixture-record.mjs';

const refused = async (f, word) => { const r = await extract(f.options); assert.equal(r.exit, 4, `a refusal (exit 4), got ${r.exit}: ${r.lines.join(' | ')}`); assert.match(r.lines.join('\n'), word); return r; };
const put = (file, value) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, typeof value === 'string' ? value : `${JSON.stringify(value)}\n`); };
const BOX = { known: true, LANG: 'de_DE.UTF-8', LC_ALL: 'de_DE.UTF-8' };
const completed = cases => ({ kind: 'completed', box: BOX, record: { cases } });

test('One_helper_lists_the_pass_files_fails_on_one_that_is_not_JSON_and_takes_the_first_completed_attempt_of_each_pass', () => {
  const dir = tmpDir('lv2-passes');
  const at = (name, body) => put(path.join(dir, 'score', 'passes', name), body);
  at('p01-2cpu-a1.json', { kind: 'environment', reason: 'x' });
  at('p01-2cpu-a2.json', completed([{ id: 'c1', status: 'PASS' }]));
  at('p01-2cpu-a3.json', completed([{ id: 'c1', status: 'FAIL', reason: 'memory limit' }]));
  at('p02-8cpu-a1.json', { kind: 'environment', reason: 'x' });
  at('notes.json', 'not json at all');
  const found = completedPassesOf({ dir, rid: 's1' });
  assert.equal(found.ok, true, JSON.stringify(found));
  assert.deepEqual(found.value.map(p => [p.n, p.attempt]), [[1, 2]], 'the first completed attempt of pass 1 (a2); pass 2 has none; a file that is no pass name is ignored');
  at('p03-2cpu-a1.json', '{"kind": "comp');
  const bad = completedPassesOf({ dir, rid: 's1' });
  assert.equal(bad.ok, false);
  assert.match(bad.reason, /s1: the pass file p03-2cpu-a1\.json is not JSON/);
  assert.deepEqual(completedPassesOf({ dir: path.join(dir, 'none'), rid: 's1' }), { ok: true, value: [] }, 'no folder, no pass');
});

test('The_culture_and_the_memory_counts_take_the_parsed_passes_and_read_no_file', () => {
  const passes = [{ n: 1, attempt: 1, file: 'p01-2cpu-a1.json', body: completed([{ id: 'c1', status: 'FAIL', reason: 'memory limit', lifecycle: { memory: { oomKill: 1 } } }]) }];
  const culture = scoringCulture({ passes, rid: 's1' });
  assert.deepEqual(culture.value, { known: true, LANG: 'de_DE.UTF-8', LC_ALL: 'de_DE.UTF-8' });
  const memory = memoryOf({ passes, rid: 's1' });
  assert.equal(memory.value.counts['kernel kill'], 1);
  assert.equal(scoringCulture({ passes: [], rid: 's1' }).value.known, false, 'no completed pass: the scoring box is not known');
});

test('A_stored_file_that_is_not_JSON_is_a_refusal_naming_it_and_not_a_missing_fact', async () => {
  for (const [rel, word] of [['stage-facts.json', /05c1: stage-facts\.json cannot be read as JSON/], [path.join('score', 'build.json'), /05c1: score\/build\.json cannot be read as JSON/]]) {
    const f = await recordFixture();
    writeFileSync(path.join(f.series, 's', '05c1', rel), '{"agent": ');
    await refused(f, word);
  }
  const noInputs = await recordFixture();
  writeFileSync(path.join(noInputs.series, 'inputs.json'), '{"templateHashes": ');
  await refused(noInputs, /inputs\.json cannot be read as JSON/);
});

test('The_data_ness_of_a_session_has_one_source_the_run_map_and_a_record_that_disagrees_is_refused', async () => {
  const recordSays = await recordFixture({ specs: defaultSpecs(({ task, stack }) => (task === '05' && stack === 'csharp' ? { recordData: false } : {})) });
  await refused(recordSays, /05c1: the run-map says data true, record\.json says data false/);
  const mapSays = await recordFixture({ specs: defaultSpecs(({ task, stack }) => (task === '05' && stack === 'csharp' ? { data: false, accepted: false, recordData: true } : {})) });
  await refused(mapSays, /05c1: the run-map says data false, record\.json says data true/);
});

test('The_summary_file_must_be_complete_like_the_revised_file_and_the_refusal_names_the_file', async () => {
  const f = await recordFixture({ adjudicationOver: { summary: { complete: false } } });
  await refused(f, /adjudication\/summary\.json holds 12 row\(s\) and is not complete/);
});

test('A_revised_row_that_names_another_identity_or_primary_verdict_than_the_run_map_and_the_record_is_refused_naming_the_rid_and_the_field', async () => {
  const cases = [['round', 2], ['attempt', 2], ['task', '07'], ['stack', 'node'], ['primaryVerdict', 'rejected']];
  for (const [field, value] of cases) {
    const f = await recordFixture();
    const file = path.join(f.series, 'adjudication', 'revised.json');
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    const rows = parsed.rows.map(r => (r.rid === '05c1' ? { ...r, [field]: value, ...(field === 'primaryVerdict' ? { primaryAccepted: false } : {}) } : r));
    writeFileSync(file, `${JSON.stringify({ ...parsed, rows })}\n`);
    await refused(f, new RegExp(`05c1: .*${field}`));
  }
});
