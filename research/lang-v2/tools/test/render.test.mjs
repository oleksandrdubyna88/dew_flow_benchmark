// `render.mjs` (F3.S3, PR 13; scenarios 102 to 105, 112, 115, 118i, 118k): the report from a data file that `extract.mjs` wrote from a fixture series. The render reads that file and the template only: scenario 102 runs it as a child with an empty PATH and the series and the
// repository removed. No private file; no case id.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { REQUIRED_PATHS } from '../../../../spikes/lang-explore/lib/records.mjs';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { extract } from '../extract.mjs';
import { V1_PATHS } from '../extract-metrics.mjs';
import { render } from '../render.mjs';
import { V1_COLUMNS, coverageProblem } from '../render-v1.mjs';
import { templateProblems } from '../render-template.mjs';
import { defaultSpecs, recordFixture } from './fixture-record.mjs';

const RENDER = path.resolve(import.meta.dirname, '..', 'render.mjs');
const TEMPLATE = path.resolve(import.meta.dirname, '..', 'report-template.md');
let made;
/** One extraction over the fixture, made once per file: `{ f, dataFile, report }`. */
async function world() {
  made ??= (async () => {
    const f = await recordFixture();
    const done = await extract(f.options);
    assert.equal(done.exit, 0, done.lines.join('\n'));
    const out = tmpDir('lv2-render-out');
    const r = render({ data: f.options.out, out });
    assert.equal(r.exit, 0, r.lines.join('\n'));
    return { f, dataFile: f.options.out, out, text: r.text, data: JSON.parse(readFileSync(f.options.out, 'utf8')) };
  })();
  return made;
}
const sectionOf = (text, n) => { const start = text.indexOf(`\n## ${n}. `); const next = text.indexOf('\n## ', start + 1); return text.slice(start, next === -1 ? undefined : next); };

test('The_report_is_rendered_from_the_data_file_alone_and_a_second_render_gives_the_same_bytes', async () => {
  const f = await recordFixture();
  assert.equal((await extract(f.options)).exit, 0);
  const text = render({ data: f.options.out, out: tmpDir('lv2-render-in-process') }).text;
  const lone = tmpDir('lv2-render-lone');
  cpSync(f.options.out, path.join(lone, 'data.json'));
  rmSync(f.series, { recursive: true });
  rmSync(f.repo, { recursive: true });
  const outA = tmpDir('lv2-render-a');
  const run = out => spawnSync(process.execPath, [RENDER, '--data', path.join(lone, 'data.json'), '--out', out], { env: { PATH: '' }, cwd: lone, encoding: 'utf8' });
  const first = run(outA);
  assert.equal(first.status, 0, `${first.stdout}${first.stderr}`);
  assert.deepEqual(readdirSync(outA), ['RESULTS_lang_v2_stage1_2026-12-06.md'], 'the file name carries the date of the data file, not the clock');
  const bytes = readFileSync(path.join(outA, 'RESULTS_lang_v2_stage1_2026-12-06.md'), 'utf8');
  assert.equal(bytes, text, 'the child with no series, no git and no PATH writes the bytes the in-process render wrote');
  const outB = tmpDir('lv2-render-b');
  assert.equal(run(outB).status, 0);
  assert.equal(readFileSync(path.join(outB, 'RESULTS_lang_v2_stage1_2026-12-06.md'), 'utf8'), bytes, 'a second render gives the same bytes');
  assert.equal(/2026-12-15/.test(bytes), false, 'the clock is not in the report');
});

test('A_digit_in_the_template_outside_a_placeholder_fails', async () => {
  const { dataFile } = await world();
  assert.deepEqual(templateProblems(readFileSync(TEMPLATE, 'utf8')), [], 'the committed template holds no digit outside a placeholder and a heading number');
  const bad = path.join(tmpDir('lv2-render-tpl'), 'template.md');
  writeFileSync(bad, '# Title\n\n## 1. A heading\n\nThere are 3 pairs.\n\n{{block:spend}}\n');
  const r = render({ data: dataFile, out: tmpDir('lv2-render-x'), template: bad });
  assert.equal(r.exit, 4);
  assert.match(r.lines.join('\n'), /template line 5: a digit outside a placeholder/);
  assert.equal(templateProblems('## 12. A heading\n\n{{quote:claim}} and {{block:x}} 9').length, 1, 'a digit after the placeholders is found, a heading\'s number and the digits inside placeholders are not');
  const unknown = path.join(tmpDir('lv2-render-tpl2'), 'template.md');
  writeFileSync(unknown, '{{block:nothing}}\n');
  const u = render({ data: dataFile, out: tmpDir('lv2-render-y'), template: unknown });
  assert.equal(u.exit, 4);
  assert.match(u.lines.join('\n'), /no such block; the legal ones are identities/);
});

test('The_claim_its_limit_and_what_is_outside_it_are_the_operative_parts_text_byte_for_byte_and_the_older_paragraph_is_not_in_the_report', async () => {
  const { f, text, data } = await world();
  const parent = readFileSync(path.join(f.repo, 'todo', 'PLAN_lang_comparison_v2.md'), 'utf8');
  const claim = data.quotes.blocks['The claim and its stated limit (D73)'];
  const outside = data.quotes.blocks['Outside the claim'];
  assert.ok(claim.every(l => parent.includes(l)), 'the claim is the parent\'s own lines');
  assert.ok(text.includes(claim.map(l => `> ${l}`.trimEnd()).join('\n')), 'the claim, line for line');
  assert.ok(text.includes(outside.map(l => `> ${l}`.trimEnd()).join('\n')), 'the part outside the claim, line for line');
  assert.ok(text.includes(data.quotes.threats.T3.sentence), 'the limit, the sentence of threat T3');
  assert.equal(text.includes('What this licenses'), false, 'the older paragraph of section 9 is not in the report');
  assert.equal(text.includes('"accepted k of 3"'), false);
  assert.equal(/ten tasks/.test(text), false, 'and what it says of ten tasks');
});

test('Known_and_original_tasks_are_separate_listings_with_no_summary_line', async () => {
  const { text } = await world();
  const section = sectionOf(text, 8);
  const chunks = section.split('**Known tasks').slice(1);
  assert.equal(chunks.length, 2, 'the listings stand once for all pairs and once without the flagged pairs');
  for (const chunk of chunks) {
    const [known, rest] = chunk.split('**Original tasks**');
    const original = rest.split('*Without')[0];
    assert.ok(/\| 05 \|/.test(known) && /\| 06 \|/.test(known), 'the known tasks, listed');
    assert.equal(/\| (04|07|08|10) \|/.test(known), false, 'and only they');
    assert.ok(['04', '07', '08', '10'].every(t => new RegExp(`\\| ${t} \\|`).test(original)), 'the original tasks, listed');
    assert.equal(/\| (05|06) \|/.test(original), false);
  }
  assert.equal(/\bmedian\b|geometric mean/i.test(section), false, 'neither group has a summary line');
});

test('Every_v1_metric_has_its_column_and_removing_one_from_the_list_fails', async () => {
  const { text, data } = await world();
  const wanted = REQUIRED_PATHS.filter(p => !p.startsWith('explore.'));
  assert.deepEqual(V1_PATHS, wanted, 'the metrics are the harness\'s own list outside the explore section');
  assert.deepEqual(data.v1Paths, wanted, 'and the data file carries that list, so the render needs no harness file');
  assert.equal(coverageProblem(V1_COLUMNS, V1_PATHS), null, 'every path has a column');
  for (const path of wanted) {
    const problem = coverageProblem(V1_COLUMNS.filter(c => c.path !== path), V1_PATHS);
    assert.match(String(problem), new RegExp(path.replaceAll('.', '\\.')), `without the column of ${path} the check names it`);
  }
  for (const column of V1_COLUMNS) assert.ok(text.includes(column.label), `the column ${column.label} is in the report`);
});

test('The_claims_limit_stands_beside_every_ratio_and_the_sentence_on_the_quick_runs_task_07_is_there', async () => {
  const { text, data } = await world();
  for (const n of [5, 7, 8]) assert.ok(sectionOf(text, n).includes(data.quotes.threats.T3.sentence), `section ${n}: the limit stands beside the ratios`);
  assert.ok(text.includes(data.quotes.threats.T26.sentence) && /task 07/.test(data.quotes.threats.T26.sentence), 'the sentence on the quick run\'s task 07');
  for (const id of ['T5', 'T6, T9', 'T23', 'T25', 'T27', 'T28']) assert.ok(text.includes(data.quotes.threats[id].sentence), `the sentence of threat ${id}`);
});

test('The_template_names_threats_and_cost_checks_apart_and_a_bare_T_number_fails', async () => {
  assert.deepEqual(templateProblems('See threat T3 and cost check T1 and Threat T26.'), [], 'the two forms stand');
  assert.match(templateProblems('See T3.')[0], /bare T-number/, 'a bare T-number fails');
  assert.match(templateProblems('Threats T6 and T9.')[0], /bare T-number/, 'a list of T-numbers fails: each is named threat T<n>');
  assert.match(templateProblems('cost check T7')[0], /bare T-number/, 'there are five cost checks');
  const text = readFileSync(TEMPLATE, 'utf8');
  assert.ok(/threat T3/.test(text) && /cost check T1/.test(text) && /cost check T5/.test(text), 'the committed template names both families');
  assert.equal(templateProblems(text).length, 0);
});

test('Render_check_exits_1_on_a_changed_report_and_writes_nothing', async () => {
  const { dataFile } = await world();
  const out = tmpDir('lv2-render-check');
  const file = path.join(out, 'RESULTS_lang_v2_stage1_2026-12-06.md');
  const missing = render({ data: dataFile, out, check: true });
  assert.equal(missing.exit, 1, 'a report that is not committed differs');
  assert.deepEqual(readdirSync(out), [], '--check writes nothing');
  assert.equal(render({ data: dataFile, out }).exit, 0);
  assert.equal(render({ data: dataFile, out, check: true }).exit, 0, 'the committed report is what the render writes');
  const changed = `${readFileSync(file, 'utf8')}\na hand-typed line\n`;
  writeFileSync(file, changed);
  const r = render({ data: dataFile, out, check: true });
  assert.equal(r.exit, 1);
  assert.match(r.lines.join('\n'), /is not what the render writes/);
  assert.equal(readFileSync(file, 'utf8'), changed, 'the changed report is left as it is');
  assert.deepEqual(readdirSync(out), ['RESULTS_lang_v2_stage1_2026-12-06.md'], 'nothing else was written');
  assert.equal(existsSync(`${file}.tmp`), false);
});

test('Each_measure_heading_says_what_the_measure_is_and_a_stack_that_did_not_run_shows_not_run_for_the_success_rate', async () => {
  const { text } = await world();
  assert.match(text, /\*\*CPC_all\*\* \([^)]*voids included/, 'CPC_all includes the cost of the voids');
  assert.match(text, /\*\*CPC\*\* \([^)]*data attempts[^)]*voids are not in it/, 'CPC does not');
  assert.match(text, /\*\*success rate\*\* \(accepted attempts over data attempts[;)]/, 'the success rate is accepted attempts over data attempts');
  assert.doesNotMatch(text, /\*\*success rate\*\* \([^)]*per accepted attempt/, 'and is not a sum per accepted attempt');
  const specs = defaultSpecs().filter(s => !(s.task === '08' && s.stack === 'node'));
  const f = await recordFixture({ specs });
  assert.equal((await extract(f.options)).exit, 0);
  const report = render({ data: f.options.out, out: tmpDir('lv2-render-notrun') }).text;
  const rate = report.slice(report.indexOf('**success rate**'));
  const row = rate.split('\n').find(line => line.startsWith('| 08 |'));
  assert.doesNotMatch(row, /0 of 0/, `the stack that did not run is not "0 of 0": ${row}`);
  assert.match(row, /\| 1 of 1 \| not run \|/, 'it says not run');
  const cpcRow = report.split('\n').find(line => line.startsWith('| 08 |'));
  assert.match(cpcRow, /\| not run \|/, 'and so does the first measure');
});
