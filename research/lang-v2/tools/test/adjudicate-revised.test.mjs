// `adjudicate.mjs --step revised` (F3.S3, PR 12; scenarios 98, 101a, 101b, 101c, 101e, 101f and the plan gate's findings 0, 2, 3 and 6, scenarios 101j, 101l and 101m): the revised reading, the two files the record tools read, the private list of harness cases,
// the later dated runs and the order of publication. A synthetic series (`adjudicate-fixture.mjs`); no private file, no real case id.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { REVISED_KEYS, REVISED_ROW_KEYS, SUMMARY_KEYS, SUMMARY_ROW_KEYS, dataRowsProblem, revisedProblems, scoreFingerprint, summaryProblems } from '../adjudication-contract.mjs';
import { writeDerived } from '../boundary.mjs';
import { REASON_ONE, REASON_TWO, adjFixture, adjudicationFile, answerStep1, defaultSpecs, failing, filesUnder, mapOf, must, refused, reseal, run, specOf, suiteOf, toRevised } from './adjudicate-fixture.mjs';

const sha = text => createHash('sha256').update(text).digest('hex');
const treeHash = root => sha(JSON.stringify(filesUnder(root)));
const rowsOf = series => Object.fromEntries(adjudicationFile(series, 'revised.json').rows.map(r => [r.rid, r]));
const adjDir = f => path.join(f.series, 'adjudication');
const DATED = /^(revised|summary|harness-cases)-\d{8}T\d{6}Z\.json$/;

test('The_revised_verdict_drops_an_ambiguous_case_from_every_session_and_never_rewrites_the_primary', async () => {
  const plan = ({ spec, n }) => {
    if (spec.rid === '05c1') return [failing('hq05x1')];
    if (spec.rid === '05n1' && n <= 3) return [failing('hq05x1')];
    return spec.rid === '07c1' ? [failing('hq07x1')] : [];
  };
  const f = await adjFixture({ plan });
  const [seriesBefore, mapBefore] = [treeHash(path.join(f.series, 's')), sha(readFileSync(path.join(f.series, 'run-map.json')))];
  await toRevised(f, { step1: { '05c1/hq05x1': 'spec-ambiguity' } });
  await must(f, 'revised');
  const rows = rowsOf(f.series);
  assert.deepEqual([rows['05c1'].primaryVerdict, rows['05c1'].revisedVerdict], ['rejected', 'accepted'], 'the only failing case of the session is dropped: accepted in the revised reading');
  assert.deepEqual([rows['05c1'].primaryAccepted, rows['05c1'].revisedAccepted], [false, true]);
  assert.deepEqual([rows['05n1'].primaryVerdict, rows['05n1'].revisedVerdict], ['intermittently incorrect', 'accepted'], 'the case was judged in the other stack\'s session and is dropped here too, though this session\'s own packet was not judged ambiguous: a pass whose failing cases are all dropped counts as clean');
  assert.deepEqual([rows['07c1'].primaryVerdict, rows['07c1'].revisedVerdict, rows['07c1'].droppedCases], ['rejected', 'rejected', 0], 'a session whose failing case is not dropped keeps its verdict');
  assert.deepEqual([rows['05c1'].droppedCases, rows['05n1'].droppedCases], [1, 1]);
  assert.deepEqual(adjudicationFile(f.series, 'revised.json').droppedCasesPerTask, { '04': 0, '05': 1, '06': 0, '07': 0, '08': 0, '10': 0 }, 'the number of dropped cases of each task');
  assert.equal(treeHash(path.join(f.series, 's')), seriesBefore, 'the primary reading is never rewritten: no file of any session changed');
  assert.equal(sha(readFileSync(path.join(f.series, 'run-map.json'))), mapBefore, 'nor the run-map');
});

test('The_revised_file_has_one_row_for_every_data_session_and_a_session_with_no_packet_keeps_its_primary_verdict', async () => {
  const void04 = specOf({ slot: 4, task: '04', stack: 'node', attempt: 1, data: false, cls: 'void: host stop' });
  const specs = [...defaultSpecs().filter(s => !['04n1', '10c1'].includes(s.rid)), void04, specOf({ slot: 4, task: '04', stack: 'node', attempt: 2 }), specOf({ slot: 3, task: '10', stack: 'csharp', buildFailed: true })];
  const attempts = ({ spec, n }) => (spec.rid === '07n1' && n === 10 ? ['environment', 'environment', 'environment'] : ['completed']);
  const plan = ({ spec }) => (spec.rid === '05c1' ? [failing('hq05x1')] : []);
  const f = await adjFixture({ specs, plan, attempts });
  await toRevised(f);
  await must(f, 'revised');
  const file = adjudicationFile(f.series, 'revised.json');
  const rids = f.specs.filter(s => s.data === true).map(s => s.rid);
  assert.equal(file.rows.length, 12, 'one row for each of the twelve data sessions');
  assert.equal(dataRowsProblem({ rows: file.rows, rids }), null, 'exactly the data sessions: not the void, and not the pilot session');
  assert.deepEqual(Object.keys(file), [...REVISED_KEYS], 'the keys of the registered file');
  assert.ok(file.rows.every(r => JSON.stringify(Object.keys(r)) === JSON.stringify([...REVISED_ROW_KEYS])), 'and of every row');
  assert.deepEqual(revisedProblems(file), [], 'the shared validator of PR 13 accepts what the writer wrote');
  assert.equal(file.complete, true);
  assert.equal(file.fingerprint, scoreFingerprint({ series: f.series, rids }).value, 'the fingerprint of the score files of the data sessions');
  const rows = rowsOf(f.series);
  assert.deepEqual([rows['04c1'].packets, rows['04c1'].primaryVerdict, rows['04c1'].revisedVerdict, rows['04c1'].revisedAccepted], [0, 'accepted', 'accepted', true], 'a session with no packet keeps its primary verdict');
  assert.deepEqual([rows['07n1'].primaryVerdict, rows['07n1'].revisedVerdict], ['unscored: environment', 'unscored: environment'], 'so does one the harness could not score: its attempts are read as the verdict rule reads them');
  const failedBuild = file.rows.find(r => r.buildFailed);
  assert.deepEqual([failedBuild.primaryVerdict, failedBuild.revisedVerdict, failedBuild.packets], ['rejected', 'rejected', 0], 'a session whose build failed keeps its primary verdict and has no packet');
  const summary = adjudicationFile(f.series, 'summary.json');
  assert.deepEqual(summaryProblems(summary), [], 'the summary is of the registered shape');
  assert.deepEqual(Object.keys(summary), [...SUMMARY_KEYS]);
  const task10 = summary.rows.find(r => r.task === '10' && r.stack === 'csharp');
  assert.deepEqual([task10.buildFailed, task10.packets], [1, 0], 'the failed build is counted apart, in its task and stack');
  assert.ok(summary.rows.every(r => JSON.stringify(Object.keys(r)) === JSON.stringify([...SUMMARY_ROW_KEYS])));
  assert.equal(summary.rows.length, 12, 'a row for each task and stack');
});

test('The_summary_holds_counts_only', async () => {
  const plan = ({ spec, n }) => {
    if (spec.rid === '05c1') return [failing('hq05x1'), ...(n === 1 ? [failing('hq05x2')] : [])];
    return spec.rid === '05n1' && n === 2 ? [failing('s01')] : [];
  };
  const f = await adjFixture({ plan });
  await toRevised(f, { step1: { '05c1/hq05x2': 'spec-ambiguity' }, step2: { '05c1/hq05x1': 'harness' } });
  await must(f, 'revised');
  const summary = adjudicationFile(f.series, 'summary.json');
  const row = (task, stack) => summary.rows.find(r => r.task === task && r.stack === stack);
  assert.deepEqual(row('05', 'csharp'), { task: '05', stack: 'csharp', packets: 2, buildFailed: 0, step1: { 'spec-ambiguity': 1, 'not-ambiguous': 1 }, step2: { product: 1, harness: 1 }, mixed: 1, alwaysFailing: 1 }, 'per task and stack: the packets, each first answer, each class, mixed against always failing');
  assert.deepEqual(row('05', 'node'), { task: '05', stack: 'node', packets: 1, buildFailed: 0, step1: { 'spec-ambiguity': 0, 'not-ambiguous': 1 }, step2: { product: 1, harness: 0 }, mixed: 1, alwaysFailing: 0 });
  assert.equal(summary.complete, true);
  const isCounts = v => Number.isInteger(v) || Object.values(v).every(Number.isInteger);
  for (const r of summary.rows) for (const [key, value] of Object.entries(r)) assert.ok(['task', 'stack'].includes(key) || isCounts(value), `${key} is a count`);
});

test('The_revised_file_holds_no_case_id_no_blind_id_no_reason_and_no_requirement_id', async () => {
  const plan = ({ spec, n }) => (['05', '07'].includes(spec.task) && n === 1 ? [failing('hq05x1', { rIds: ['R1', 'R3'] }), failing('s01', { rIds: ['R2'] })] : []);
  const f = await adjFixture({ plan });
  await toRevised(f, { step1: { '05c1/s01': 'spec-ambiguity' }, step2: { '07n1/hq05x1': 'harness' } });
  await must(f, 'revised');
  const files = { revised: readFileSync(path.join(adjDir(f), 'revised.json'), 'utf8'), summary: readFileSync(path.join(adjDir(f), 'summary.json'), 'utf8') };
  const blinds = Object.keys(mapOf(f.series).entries);
  const caseIds = [...new Set(['05', '07', '10', '04', '06', '08'].flatMap(suiteOf))];
  for (const [name, text] of Object.entries(files)) {
    for (const id of [...blinds, ...caseIds]) assert.equal(text.includes(id), false, `${name}.json holds ${id}`);
    for (const word of [REASON_ONE, REASON_TWO, 'REASON-ONE', 'REASON-TWO', 'dawn', 'Sentence']) assert.equal(text.includes(word), false, `${name}.json holds ${word}`);
    assert.equal(/\bR[1-9]\b/.test(text), false, `${name}.json holds a requirement id`);
  }
  const revised = JSON.parse(files.revised);
  assert.deepEqual(Object.keys(revised), [...REVISED_KEYS], 'only the allowed keys');
  assert.ok(revised.rows.every(r => Object.keys(r).every(k => REVISED_ROW_KEYS.includes(k))));
  const harness = readFileSync(path.join(adjDir(f), 'harness-cases.json'), 'utf8');
  assert.ok(blinds.some(b => harness.includes(b)) && harness.includes('hq05x1') && harness.includes(REASON_TWO), 'a positive control: the private list of harness cases does hold the blind id, the case and the reason, and it is the one file that does');
});

test('The_revised_file_is_refused_until_the_reveal_exists_and_every_packet_has_its_second_class', async () => {
  const f = await adjFixture({ plan: ({ spec, n }) => (spec.rid === '05c1' && n === 1 ? [failing('hq05x1'), failing('s01')] : []) });
  const absent = () => ['revised.json', 'summary.json', 'harness-cases.json'].filter(n => Object.hasOwn(filesUnder(adjDir(f)), n));
  assert.match(await refused(f, 'revised'), /map\.json is absent.*run packets first/s, 'no packets yet');
  await must(f, 'packets');
  assert.match(await refused(f, 'revised'), /needs the reveal/, 'no answers yet');
  await answerStep1(f);
  assert.match(await refused(f, 'revised'), /needs the reveal/, 'every first answer is there but the reveal is not');
  await must(f, 'reveal');
  const [one, two] = Object.keys(mapOf(f.series).entries);
  assert.match(await refused(f, 'revised'), /2 packet\(s\) have no step-2 class/, 'the reveal exists and no class is');
  await must(f, 'class', { blindId: one, verdict: 'product', reason: REASON_TWO });
  assert.match(await refused(f, 'revised'), new RegExp(`1 packet\\(s\\) have no step-2 class: ${two}`), 'one class is missing and the refusal names it');
  assert.deepEqual(absent(), [], 'no refusal wrote a file');
  await must(f, 'class', { blindId: two, verdict: 'product', reason: REASON_TWO });
  await must(f, 'revised');
  assert.deepEqual(absent().toSorted(), ['harness-cases.json', 'revised.json', 'summary.json'], 'and when the last class is there the three files are');
});

test('A_second_revised_run_writes_a_new_dated_file_and_never_changes_the_first', async () => {
  const f = await adjFixture({ plan: ({ spec, n }) => (spec.rid === '05c1' && n === 1 ? [failing('hq05x1')] : []) });
  await toRevised(f);
  const first = await must(f, 'revised', { now: () => new Date('2026-12-17T08:30:00Z') });
  assert.match(first.lines.join('\n'), /adjudication\/revised\.json/);
  const canonical = Object.fromEntries(['revised.json', 'summary.json', 'harness-cases.json'].map(n => [n, readFileSync(path.join(adjDir(f), n), 'utf8')]));
  assert.equal(Object.keys(filesUnder(adjDir(f))).filter(n => DATED.test(n)).length, 0, 'the first run is the canonical set: no clock in its name');
  assert.equal(JSON.stringify(canonical).match(/2026-12-17|20261217/), null, 'and no wall-clock time in its content');
  await must(f, 'revised', { now: () => new Date('2026-12-18T09:15:30Z') });
  const names = Object.keys(filesUnder(adjDir(f))).filter(n => DATED.test(n)).toSorted();
  assert.deepEqual(names, ['harness-cases-20261218T091530Z.json', 'revised-20261218T091530Z.json', 'summary-20261218T091530Z.json'], 'a later run writes a dated set beside the first');
  for (const [name, text] of Object.entries(canonical)) assert.equal(readFileSync(path.join(adjDir(f), name), 'utf8'), text, `${name} is byte for byte as it was`);
  assert.equal(readFileSync(path.join(adjDir(f), 'revised-20261218T091530Z.json'), 'utf8'), canonical['revised.json'], 'over the same files the same bytes: the content is a function of the series and the answers');
  assert.match(await refused(f, 'revised', { now: () => new Date('2026-12-18T09:15:30Z') }), /harness-cases-20261218T091530Z\.json|revised-20261218T091530Z\.json/, 'a repeat in the same second is refused: a name already taken');
  assert.equal(Object.keys(filesUnder(adjDir(f))).filter(n => DATED.test(n)).length, 3, 'and adds nothing');
  await must(f, 'revised', { now: () => new Date('2026-12-18T09:15:31Z') });
  assert.equal(Object.keys(filesUnder(adjDir(f))).filter(n => DATED.test(n)).length, 6, 'a later second is a new set');
});

test('A_case_dropped_in_one_task_changes_no_session_of_another_task', async () => {
  const plan = ({ spec }) => (['05', '07'].includes(spec.task) ? [failing('s01', { rIds: ['R1'] })] : []);
  const f = await adjFixture({ plan });
  await toRevised(f, { step1: { '05c1/s01': 'spec-ambiguity' } });
  await must(f, 'revised');
  const rows = rowsOf(f.series);
  assert.deepEqual(['05c1', '05n1'].map(r => rows[r].revisedVerdict), ['accepted', 'accepted'], 'the case is dropped from every session of the task it was judged in');
  assert.deepEqual(['07c1', '07n1'].map(r => [rows[r].primaryVerdict, rows[r].revisedVerdict, rows[r].droppedCases]), [['rejected', 'rejected', 0], ['rejected', 'rejected', 0]], 'and from no session of the other task that has a case of the same id');
  assert.deepEqual(adjudicationFile(f.series, 'revised.json').droppedCasesPerTask['07'], 0);
});

test('A_task_with_every_case_dropped_is_refused_and_the_revised_file_is_not_written', async () => {
  const everything = suiteOf('05').map(id => failing(id));
  const f = await adjFixture({ plan: ({ spec, n }) => (spec.rid === '05c1' && n === 1 ? everything : []) });
  await toRevised(f, { step1: Object.fromEntries(suiteOf('05').map(id => [`05c1/${id}`, 'spec-ambiguity'])) });
  const sentence = await refused(f, 'revised');
  assert.match(sentence, /task 05/, 'the refusal names the task');
  assert.match(sentence, /not defined.*contract/s, 'and says the registered "not defined" needs a contract value first');
  assert.deepEqual(['revised.json', 'summary.json', 'harness-cases.json'].filter(n => Object.hasOwn(filesUnder(adjDir(f)), n)), [], 'nothing is written');
  const partial = await adjFixture({ plan: ({ spec, n }) => (spec.rid === '05c1' && n === 1 ? everything : []) });
  await toRevised(partial, { step1: Object.fromEntries(suiteOf('05').slice(0, 4).map(id => [`05c1/${id}`, 'spec-ambiguity'])) });
  await must(partial, 'revised');
  assert.equal(rowsOf(partial.series)['05c1'].revisedVerdict, 'intermittently incorrect', 'with one case left in the suite the reading is defined: pass 1 still fails it and the other nine are clean');
});

test('A_harness_case_is_listed_in_the_private_folder_counted_and_pivotal_only_when_it_is_the_sessions_only_failing_case', async () => {
  const plan = ({ spec }) => {
    if (spec.rid === '05c1') return [failing('hq05x1')];
    if (spec.rid === '05n1') return [failing('hq05x1'), failing('hq05x2')];
    return spec.rid === '07c1' ? [failing('hq07x1'), failing('hq07x2')] : [];
  };
  const f = await adjFixture({ plan });
  await toRevised(f, { step1: { '07c1/hq07x2': 'spec-ambiguity' }, step2: { '05c1/hq05x1': 'harness', '05n1/hq05x1': 'harness', '05n1/hq05x2': 'harness', '07c1/hq07x1': 'harness' } });
  await must(f, 'revised');
  const rows = rowsOf(f.series);
  assert.deepEqual([rows['05c1'].harnessCases, rows['05c1'].harnessPivotal], [1, true], 'one harness case and it is the only failing case of the session: pivotal');
  assert.deepEqual([rows['05n1'].harnessCases, rows['05n1'].harnessPivotal], [2, false], 'two harness cases: counted, and neither is the only failing case');
  assert.deepEqual([rows['07c1'].harnessCases, rows['07c1'].harnessPivotal], [1, false], 'a harness case beside a dropped ambiguous one: the session had two failing cases in the primary reading, so it is not pivotal');
  assert.deepEqual(['05c1', '05n1', '07c1'].map(r => rows[r].revisedVerdict), ['rejected', 'rejected', 'rejected'], 'a harness case changes no verdict: it is listed, never removed');
  assert.deepEqual(['05c1', '05n1'].map(r => rows[r].primaryVerdict), ['rejected', 'rejected']);
  const list = adjudicationFile(f.series, 'harness-cases.json');
  assert.deepEqual(Object.keys(list), ['head', 'rows'], 'the private list: the head and the rows');
  const keyed = list.rows.map(r => `${r.rid}/${r.caseId}/${r.pivotal}`).toSorted();
  assert.deepEqual(keyed, ['05c1/hq05x1/true', '05n1/hq05x1/false', '05n1/hq05x2/false', '07c1/hq07x1/false'], 'each harness case with its session, its case and whether it was pivotal');
  assert.deepEqual(Object.keys(list.rows[0]).toSorted(), ['blindId', 'caseId', 'pivotal', 'reason', 'rid', 'stack', 'task']);
  assert.ok(list.rows.every(r => r.reason === REASON_TWO), 'with the reason as written');
  const summary = adjudicationFile(f.series, 'summary.json');
  assert.equal(summary.rows.find(r => r.task === '05' && r.stack === 'node').step2.harness, 2, 'the summary counts them');
});

test('A_kill_between_the_publications_leaves_no_partial_file_and_a_retry_completes_the_set_with_the_same_bytes', async () => {
  const f = await adjFixture({ plan: ({ spec, n }) => (spec.rid === '05c1' && n === 1 ? [failing('hq05x1')] : []) });
  await toRevised(f);
  const dying = limit => { let writes = 0; return args => { writes += 1; if (writes === limit) throw new Error('the process was killed'); return writeDerived(args); }; };
  const present = () => ['harness-cases.json', 'summary.json', 'revised.json'].filter(n => Object.hasOwn(filesUnder(adjDir(f)), n));
  await assert.rejects(run(f, 'revised', { write: dying(2), log: () => {} }), /was killed/, 'killed before the second publication');
  assert.deepEqual(present(), ['harness-cases.json'], 'the private list first; the file the record tools read is not there');
  await assert.rejects(run(f, 'revised', { write: dying(3), log: () => {} }), /was killed/, 'and again, before the last');
  assert.deepEqual(present(), ['harness-cases.json', 'summary.json'], 'revised.json is the last, so it is the mark that the set is whole');
  const [harness, summary] = ['harness-cases.json', 'summary.json'].map(n => readFileSync(path.join(adjDir(f), n), 'utf8'));
  for (const n of present()) assert.doesNotThrow(() => JSON.parse(readFileSync(path.join(adjDir(f), n), 'utf8')), `${n} is whole`);
  await must(f, 'revised');
  assert.deepEqual(present(), ['harness-cases.json', 'summary.json', 'revised.json'], 'the retry completes the canonical set');
  assert.deepEqual(['harness-cases.json', 'summary.json'].map(n => readFileSync(path.join(adjDir(f), n), 'utf8')), [harness, summary], 'the files it found are the bytes it computed: nothing was rewritten');
  assert.equal(Object.keys(filesUnder(adjDir(f))).filter(n => DATED.test(n)).length, 0, 'it was a retry, not a later run: no dated file');
  const other = await adjFixture({ plan: ({ spec, n }) => (spec.rid === '05c1' && n === 1 ? [failing('hq05x1')] : []) });
  await toRevised(other);
  await assert.rejects(run(other, 'revised', { write: dying(3), log: () => {} }), /was killed/);
  writeFileSync(path.join(adjDir(other), 'summary.json'), '{"tampered":true}\n');
  const sentence = await refused(other, 'revised');
  assert.match(sentence, /summary\.json exists with other bytes/, 'a file there that is not the bytes it computes is a refusal naming the file');
  assert.equal(Object.hasOwn(filesUnder(adjDir(other)), 'revised.json'), false, 'and the set is not completed');
});

test('A_stored_verdict_that_the_stored_passes_do_not_give_is_a_refusal', async () => {
  const f = await adjFixture({ plan: ({ spec, n }) => (spec.rid === '05c1' && n === 1 ? [failing('hq05x1')] : []) });
  await toRevised(f);
  const file = path.join(f.series, 's', '05c1', 'record.json');
  const record = JSON.parse(readFileSync(file, 'utf8'));
  record.explore.verdict = { known: true, value: 'accepted' };
  writeFileSync(file, JSON.stringify(record));
  reseal(f);
  assert.match(await refused(f, 'revised'), /05c1: the stored verdict \(accepted\) is not the verdict rule's over its stored passes \(intermittently incorrect\)/, 'the revised reading starts from the stored record, so the two must agree');
  assert.equal(Object.hasOwn(filesUnder(adjDir(f)), 'revised.json'), false);
});

test('A_session_that_changed_after_the_packets_were_made_is_a_refusal_and_nothing_is_written', async () => {
  const f = await adjFixture({ plan: ({ spec, n }) => (spec.rid === '05c1' && n === 1 ? [failing('hq05x1')] : []) });
  await toRevised(f);
  const file = path.join(f.series, 's', '05c1', 'score', 'passes', 'p02-8cpu-a1.json');
  const pass = JSON.parse(readFileSync(file, 'utf8'));
  pass.record.cases = pass.record.cases.map(c => (c.id === 'hq05x2' ? { ...c, status: 'FAIL' } : c));
  writeFileSync(file, JSON.stringify(pass));
  reseal(f);
  assert.match(await refused(f, 'revised'), /05c1: the cases that failed in its completed passes are not the cases the map names/, 'a case that failed after the map was made has no packet, so no answer');
  assert.equal(Object.hasOwn(filesUnder(adjDir(f)), 'revised.json'), false);
});
