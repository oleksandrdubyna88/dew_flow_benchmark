// The report against the registered analysis contract C (F3.S3, fix/lang-v2-report-figures-contract; items 3 to 14 and plan findings G1, G3): the extraction and the render over a fixture series, with the values worked out by hand in each test. The fixture is the one
// home of the series files (`fixture-record.mjs`); no private file, no case id of a real task. The figures of the measures (items 1, 2, 11, F-A, G2) are in `figures-contract.test.mjs`.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { extract } from '../extract.mjs';
import { amendmentsOf } from '../extract-pilot.mjs';
import { thresholdOf } from '../extract-registered.mjs';
import { render } from '../render.mjs';
import { amendments } from '../render-records.mjs';
import { REQUIRED_KEYS } from '../render-schema.mjs';
import { defaultSpecs, recordFixture, specOf } from './fixture-record.mjs';

const sectionOf = (text, n) => { const start = text.indexOf(`\n## ${n}. `); const next = text.indexOf('\n## ', start + 1); return text.slice(start, next === -1 ? undefined : next); };
const rowsOf = (text, word) => text.split('\n').filter(l => new RegExp(`^\\| ${word} \\|`).test(l));

/** The extraction and the render of a fixture: `{ f, data, text, dataFile }`. */
async function world(options = {}) {
  const f = await recordFixture(options);
  const done = await extract(f.options);
  assert.equal(done.exit, 0, done.lines.join('\n'));
  const r = render({ data: f.options.out, out: tmpDir('lv2-contract-out') });
  assert.equal(r.exit, 0, r.lines.join('\n'));
  return { f, dataFile: f.options.out, data: JSON.parse(readFileSync(f.options.out, 'utf8')), text: r.text };
}

/** The series of the spend test: a void (08 TS, 4 usd) with its re-run (1 usd, slot 6 unpaired), slot 2 loaded (foreign load), and the pilot side: two pilot sessions, the recorded A/A twin of the other stack (kind `pilot`) and an A/A twin. */
const SPEND_EXTRA = Object.freeze([{ rid: 'pp1', kind: 'pilot', task: '10', stack: 'csharp', usd: 1 }, { rid: 'rt1', kind: 'pilot', task: '05', stack: 'csharp', usd: 4 }, { rid: 'aa1', kind: 'aa', task: '05', stack: 'node', usd: 16 }]);
const LOADED = 'foreign load: 3 cpus busy';
const spendSpecs = () => [
  ...defaultSpecs(({ task, stack }) => {
    if (task === '08' && stack === 'node') return { cls: 'void: contaminated', data: false, accepted: false, reach: true, usd: 4 };
    return task === '07' && stack === 'node' ? { runFlags: [LOADED], flags: [LOADED] } : {};
  }),
  specOf({ slot: 6, task: '08', stack: 'node', attempt: 2, usd: 1 }),
];
let spendWorld;
const spendFixture = () => { spendWorld ??= world({ specs: spendSpecs(), extra: SPEND_EXTRA }); return spendWorld; };

test('The_spend_lines_hold_exactly_the_sessions_the_contract_names_and_the_recorded_twins_are_on_the_A_A_line', async () => {
  const { data, text } = await spendFixture();
  const { lines } = data.spend;
  assert.deepEqual([lines.pilot, lines['A/A'], lines.data, lines.void, lines['re-run']], [4, 20, 17, 4, 1], 'pilot: 3 + 1 usd; A/A: the twin 16 + the recorded twin of the other stack 4 (run-map kind pilot); data: 6 C# x 2 usd + 5 TS x 1 usd; void: the contaminated session; re-run: its attempt 2');
  const { sessions } = data.spend;
  assert.deepEqual(sessions.pilot, ['pl0001', 'pp1'], 'the pilot line holds the sessions of the pilot pairs');
  assert.deepEqual(sessions['A/A'], ['aa1', 'rt1'], 'the A/A line holds the A/A twin and the recorded twin of the other stack');
  assert.equal(data.spend.ledgerTotal, 46, 'the five lines add up to what the ledger holds');
  assert.deepEqual(sessions['re-run'], ['08n2']);
  assert.deepEqual(sessions.void, ['08n1']);
  assert.match(sectionOf(text, 11), /The spend is shown on 5 lines: pilot, A\/A, data, void, re-run\./);
});

test('Every_spend_line_is_shown_twice_over_all_pairs_and_without_the_flagged_pairs', async () => {
  const { data, text } = await spendFixture();
  assert.deepEqual(data.flaggedSlots, [2, 6], 'slot 2 ran under foreign load, slot 6 holds an unpaired re-run');
  assert.deepEqual(data.spend.withoutFlagged.lines, { pilot: 4, 'A/A': 20, data: 12, void: 0, 're-run': 0 }, 'data without slots 2 and 6: 17 - (2 + 1) - 2 = 12; the void and the re-run are in slot 6');
  assert.equal(data.spend.withoutFlagged.ledgerTotal, 36);
  const rows = rowsOf(sectionOf(text, 11), '(pilot|A\\/A|data|void|re-run|ledger total)').map(l => l.split(' | ').map(c => c.replace(/^\| | \|$/g, '')));
  assert.deepEqual(rows.map(r => [r[0], r[2], r[3]]), [['pilot', '$4.0000', '$4.0000'], ['A/A', '$20.0000', '$20.0000'], ['data', '$17.0000', '$12.0000'], ['void', '$4.0000', '$0.0000'], ['re-run', '$1.0000', '$0.0000'], ['ledger total', '$46.0000', '$36.0000']]);
});

test('A_pair_record_the_harness_wrote_has_no_task_and_the_pair_table_takes_it_from_the_slots_sessions', async () => {
  const { data, text } = await spendFixture();
  assert.deepEqual(data.pairs.map(p => [p.slot, p.task]), [[1, '05'], [2, '07'], [3, '10'], [4, '04'], [5, '06'], [6, '08']], 'the fixture writes no task and no round into a pair record, as the harness does');
  assert.ok(data.pairs.every(p => Number.isInteger(p.round)));
  assert.match(text, /\| pair 2 \| 07 \| foreign load: 3 cpus busy \| paired \|/, 'the quiet table fills the task column');
});

test('A_flag_that_the_record_and_the_run_both_hold_is_shown_once_and_the_flags_column_names_the_flags', async () => {
  const { text } = await spendFixture();
  assert.match(text, /\| 07n1 \| 2 \| 1 \| 07 \| TS \| 1 \| paired \| completed \| accepted \| accepted \| \$1\.00 \| foreign load: 3 cpus busy \|\n/, 'the attempts table names the flag, once, and not a count');
  assert.equal(text.includes(`${LOADED}; ${LOADED}`), false, 'no flag is printed twice');
  assert.match(text, /\| 07n1 \| 07 \| foreign load: 3 cpus busy \| {2}\|/, 'the session table of the quiet block holds the flag once');
});

test('The_G_9_twin_spread_stands_beside_every_ratio_as_a_reference_and_beside_no_other_figure', async () => {
  const { text } = await spendFixture();
  const reference = 'Twin spread, a reference (n = 1, never a threshold)';
  const perTask = sectionOf(text, 5);
  assert.match(perTask, new RegExp(`${reference.replace(/[()]/g, '\\$&')}: G-9 cost ratio 1\\.25 \\(ac304d against 14c363\\)\\.`), 'CPC: the cost ratio of row G-9');
  assert.match(perTask, /G-9 wall ratio 1\.10 /);
  assert.match(perTask, /G-9 model_api ratio 1\.50 /);
  assert.match(perTask, /G-9 active − model_api ratio 2\.00 /);
  assert.match(perTask, /G-9 held-out difference 0 percent, 0 defects/, 'the success rate: the held-out difference');
  assert.match(perTask, /G-9 holds no ratio of the tokens; G-19: node: a ac304d: wall 7\.1 min; spread wall 1\.10x\./, 'the tokens: no ratio, and the other stack\'s spread of G-19');
  for (const n of [7, 8]) assert.ok(sectionOf(text, n).includes(reference), `section ${n} holds the reference beside its ratios`);
  assert.equal(text.includes('The table holds no twin spread.'), false);
});

test('The_extraction_refuses_a_GO_table_with_no_row_G_9_and_names_the_row', async () => {
  const f = await recordFixture({ rules: [{ id: 'G-1', verdict: 'holds' }] });
  const r = await extract(f.options);
  assert.equal(r.exit, 4, r.lines.join('\n'));
  assert.match(r.lines.join('\n'), /no row G-9/);
});

test('The_limit_of_the_claim_T3_stands_in_every_section_that_holds_a_ratio', async () => {
  const { text } = await spendFixture();
  const quoted = /It is the sentence of threat T3:\n\n(> [^\n]+)\n/.exec(sectionOf(text, 1));
  assert.notEqual(quoted, null, 'section 1 quotes the sentence of threat T3');
  for (const n of [4, 5, 7, 8]) assert.ok(sectionOf(text, n).includes(`\n${quoted[1]}\n`), `section ${n} repeats the sentence of threat T3 itself beside its ratios`);
});

const predictionRows = section => rowsOf(section, '[1-5]').map(l => l.split(' | ').map(c => c.replace(/^\| | \|$/g, '')));

test('Each_line_of_the_prediction_is_beside_its_observation_for_both_readings_and_both_sets_and_a_contradicted_line_says_so', async () => {
  const { text } = await spendFixture();
  const [all, without] = sectionOf(text, 4).split('*Without the flagged pairs');
  assert.ok(without !== undefined && all.includes('*All pairs*'), 'a table over all pairs and one without the flagged pairs');
  const rows = predictionRows(all);
  assert.equal(rows.length, 10, 'five lines, two readings');
  const verdicts = (list, reading) => list.filter(r => r[2] === reading).map(r => r[4]);
  const expected = ['not contradicted', 'contradicted', 'contradicted', 'contradicted', 'contradicted'];
  assert.deepEqual(verdicts(rows, 'primary'), expected, 'every CPC ratio is 2 (C# 2 usd, TS 1 usd), so C# is higher everywhere: lines 2, 3 and 4 fail; every wall ratio is 1, so line 5 fails; all six ratios are defined, so line 1 holds');
  assert.deepEqual(verdicts(rows, 'revised'), expected);
  assert.match(rows[2][3], /^CPC ratios C#\/TS 05 2\.00, 07 2\.00, 10 2\.00; C# higher in 3 of 3 defined; median 2\.00$/);
  assert.match(sectionOf(text, 4), /fails to be shorter on at least one of the daemon tasks/, 'the template states how line 5 is read');
  const cut = predictionRows(without);
  assert.equal(cut.length, 10, 'the same five lines, two readings, without slots 2 and 6');
  assert.match(cut[0][3], /^4 of 6 per-task CPC ratios are defined$/, 'without the flagged pairs tasks 07 and 08 hold no data attempt: 4 of 6 defined');
  assert.deepEqual(verdicts(cut, 'primary').slice(0, 1), ['contradicted'], 'so line 1 is contradicted over this set');
  assert.equal(cut[6][4], 'indeterminate (not all six ratios are defined)', 'and line 4 is not judged: 4 of 6 ratios are defined');
});

test('The_G_9_twin_spread_of_cost_and_wall_stands_beside_the_prediction_which_is_judged_on_them', async () => {
  const { text } = await spendFixture();
  const section = sectionOf(text, 4);
  assert.match(section, /Twin spread, a reference \(n = 1, never a threshold\): G-9 cost ratio 1\.25 /);
  assert.match(section, /Twin spread, a reference \(n = 1, never a threshold\): G-9 wall ratio 1\.10 /);
});

test('The_registered_amendments_show_each_line_by_its_own_form_the_by_hand_verdicts_and_the_instrument_lines', async () => {
  const { data, text } = await world({ amendmentsExtra: '2026-12-04 | G-6 | explained | 05c1 | notes/g6.md | the team lead\n' });
  assert.deepEqual(data.amendments.byHand, [{ date: '2026-12-04', g: 'G-6', verdict: 'explained', rid: '05c1', who: 'the team lead' }], 'the evidence path is not kept');
  assert.match(sectionOf(text, 3), /\| 2026-12-04 \| G-6 explained \| 05c1 \| the team lead \|/);
  assert.equal(JSON.stringify(data.amendments).includes('notes/g6.md'), false);
  const lines = amendmentsOf('2026-12-04 | instrument | harness:abcdef012345 | commit:' + 'a'.repeat(40) + ' G-3\n2026-12-04 | instrument | input:quiet.json:0123456789ab | G-4 fix\n');
  assert.deepEqual(lines.instrument.map(l => l.identity), ['abcdef012345']);
  assert.deepEqual(lines.inputs.map(l => [l.file, l.hash12]), [['quiet.json', '0123456789ab']]);
  const shown = amendments({ amendments: { ...data.amendments, ...lines } });
  assert.match(shown, /\| instrument \| harness:abcdef012345 \|/);
  assert.match(shown, /\| instrument \| input:quiet\.json:0123456789ab \|/);
  assert.equal(/No instrument line is registered/.test(shown), false);
  assert.match(amendments({ amendments: data.amendments }), /No instrument line is registered/, 'a series with no instrument line says so');
});

test('The_evidence_threshold_of_the_memory_causes_is_read_from_the_contract_and_printed_with_both_sets', async () => {
  const { data, text } = await spendFixture();
  assert.equal(data.memoryEvidence.thresholdPercent, 50);
  const section = sectionOf(text, 10);
  assert.match(section, /at least 50 % of `memory\.max` \(the evidence threshold of D56/);
  assert.match(section, /\*All pairs\*/);
  assert.match(section, /\*Without the flagged pairs \(slots 2, 6\)\*/);
  assert.deepEqual(Object.keys(data.memoryWithoutFlagged).sort(), ['04', '05', '06', '10'], 'the memory causes without slots 2 and 6 (tasks 07 and 08)');
  assert.deepEqual(Object.keys(data.memory).sort(), ['04', '05', '06', '07', '08', '10'], 'the causes of the data sessions of all the pairs');
});

test('The_threshold_is_found_in_the_contracts_words_whatever_the_line_breaks_and_its_absence_fails', () => {
  assert.deepEqual(thresholdOf('the flags and the 50 % evidence threshold of D56').value, 50);
  assert.deepEqual(thresholdOf('the flags and the 30 %\n  evidence threshold of D56').value, 30, 'a line break in the middle of the words');
  const missing = thresholdOf('a contract that names no threshold');
  assert.equal(missing.ok, false);
  assert.match(missing.error ?? missing.reason ?? JSON.stringify(missing), /evidence threshold/);
});

const replaySpecs = over => defaultSpecs(({ task, stack }) => (task === '08' && stack === 'node' ? over : {}));

test('The_replay_says_which_of_three_cases_the_run_map_is_in_none_no_contaminated_void_or_some', async () => {
  const none = await world();
  assert.deepEqual(none.data.replay.voids, []);
  assert.match(sectionOf(none.text, 12), /The run-map holds no void, so there is no void to replay\./);
  const harness = await world({ specs: replaySpecs({ cls: 'void: harness (interrupted)', data: false, accepted: false }) });
  assert.deepEqual(harness.data.replay.voids.map(v => [v.rid, v.recordedClass, v.contaminated]), [['08n1', 'void: harness (interrupted)', false]], 'every void is listed, whatever its class');
  assert.match(sectionOf(harness.text, 12), /holds 1 void; none of them is `void: contaminated`/);
  const some = await spendFixture();
  assert.deepEqual(some.data.replay.voids.map(v => [v.rid, v.contaminated, v.high > 0]), [['08n1', true, true]]);
  assert.match(sectionOf(some.text, 12), /1 of the 1 void the run-map holds is `void: contaminated`/);
  assert.match(sectionOf(some.text, 12), /\| 08n1 \| TS \| void: contaminated \| yes \| 1 \| 0 \|/, 'the table gives the class and the hits now');
});

/** Remove a dotted key (`pairs[].task` removes the key of every pair) from a copy of the data file. */
function without(data, key) {
  const copy = JSON.parse(JSON.stringify(data));
  const [head, last] = [key.split('.').slice(0, -1), key.split('.').at(-1)];
  const parent = head.reduce((x, k) => x[k], copy);
  delete parent[last];
  return copy;
}

test('A_data_file_that_lacks_a_key_the_blocks_read_is_refused_naming_the_key', async () => {
  const { data } = await spendFixture();
  for (const key of REQUIRED_KEYS) {
    const file = path.join(tmpDir('lv2-contract-g1'), 'data.json');
    writeFileSync(file, JSON.stringify(without(data, key)));
    const r = render({ data: file, out: tmpDir('lv2-contract-g1-out') });
    assert.equal(r.exit, 4, `${key}: ${r.lines.join(' | ')}`);
    assert.ok(r.lines.join('\n').includes(`lacks ${key}`), `the refusal names ${key}: ${r.lines.join(' | ')}`);
  }
  const old = path.join(tmpDir('lv2-contract-g1'), 'old.json');
  writeFileSync(old, JSON.stringify({ ...data, schema: 'record-data/1' }));
  assert.equal(render({ data: old, out: tmpDir('lv2-contract-g1-out') }).exit, 4, 'a data file of the older schema is refused');
});

const refusedFile = (value, word) => {
  const file = path.join(tmpDir('lv2-contract-g1'), 'data.json');
  writeFileSync(file, JSON.stringify(value));
  const r = render({ data: file, out: tmpDir('lv2-contract-g1-out') });
  assert.equal(r.exit, 4, r.lines.join(' | '));
  assert.match(r.lines.join('\n'), word);
};
const copyOf = data => JSON.parse(JSON.stringify(data));

test('A_data_file_whose_prediction_lacks_a_numbered_line_or_whose_pair_has_no_task_is_refused', async () => {
  const { data } = await spendFixture();
  const noLine = copyOf(data);
  noLine.prediction.lines = noLine.prediction.lines.filter(l => !/^3\. /.test(l));
  const noTask = copyOf(data);
  delete noTask.pairs[0].task;
  refusedFile(noLine, /no line numbered 3/);
  refusedFile(noTask, /pairs\[\]\.task/);
});

test('A_data_file_of_a_wrong_shape_is_a_refusal_that_names_the_key_and_never_a_TypeError', async () => {
  const { data } = await spendFixture();
  const set = (key, value) => { const d = copyOf(data); const path = key.split('.'); const last = path.pop(); path.reduce((x, k) => x[k], d)[last] = value; return d; };
  refusedFile(set('pairs', 'x'), /pairs/);
  refusedFile(set('pairs', null), /lacks pairs/);
  refusedFile(set('pairs', [null]), /pairs\[\]/);
  refusedFile(set('pairs', [5]), /pairs\[\]/);
  refusedFile(set('sessions', [null]), /sessions\[\]/);
  refusedFile(set('sessions', {}), /sessions/);
  refusedFile(set('figures', []), /figures/);
  refusedFile(set('figures.primary.all.tasks.05.outcomes', {}), /figures\.primary\.all\.tasks\.05\.outcomes\.cpc/);
  refusedFile(set('culture', null), /lacks culture/);
  refusedFile(set('head', 'x'), /head/);
  refusedFile(set('flaggedSlots', {}), /flaggedSlots/);
  refusedFile(null, /not an object|cannot be read/);
});

test('A_twin_spread_that_is_empty_or_incomplete_or_of_the_wrong_type_is_refused_naming_the_field', async () => {
  const { data } = await spendFixture();
  const withSpread = g9 => { const d = copyOf(data); d.pilot.twinSpread.g9 = g9; return d; };
  refusedFile(withSpread(null), /lacks pilot\.twinSpread\.g9/);
  refusedFile(withSpread({ pair: 'a against b', ratios: {} }), /lacks pilot\.twinSpread\.g9\.ratios\.costRatio/);
  refusedFile(withSpread({ pair: 'a against b', ratios: [] }), /pilot\.twinSpread\.g9\.ratios as the wrong type/);
  refusedFile(withSpread({ pair: 'a against b', ratios: { ...data.pilot.twinSpread.g9.ratios, wallRatio: '1.1' } }), /pilot\.twinSpread\.g9\.ratios\.wallRatio as the wrong type/);
  refusedFile(withSpread({ ratios: data.pilot.twinSpread.g9.ratios }), /lacks pilot\.twinSpread\.g9\.pair/);
});

test('A_data_file_whose_prediction_text_is_not_the_one_the_rules_implement_or_changed_after_the_extraction_is_refused', async () => {
  const { data } = await spendFixture();
  const changed = copyOf(data);
  changed.prediction.lines = changed.prediction.lines.map(l => l.replace('below 1', 'below 2'));
  refusedFile(changed, /was changed after the extraction/);
  const other = copyOf(changed);
  other.prediction.sha256 = createHash('sha256').update(other.prediction.lines.join('\n')).digest('hex');
  refusedFile(other, /is not the text the five prediction rules of render-prediction\.mjs implement/);
});

const FAIL_G9 = [['a row with no brace', 'ac304d against 14c363: no ratios here'], ['a row whose JSON is not an object', 'ac304d against 14c363: {"a":'], ['an observed list', ['x']], ['an observed null', null], ['an observed number', 5]];

test('A_GO_table_whose_row_G_9_holds_no_ratio_object_is_refused_by_the_extraction', async () => {
  for (const [name, observed] of FAIL_G9) {
    const f = await recordFixture({ rules: [{ id: 'G-1', verdict: 'holds' }, { id: 'G-9', verdict: 'recorded', observed }] });
    const r = await extract(f.options);
    assert.equal(r.exit, 4, `${name}: ${r.lines.join(' | ')}`);
    assert.match(r.lines.join('\n'), /row G-9 of the GO table does not hold its ratios as a JSON object/, name);
  }
  const f = await recordFixture({ rules: [{ id: 'G-1', verdict: 'holds' }, { id: 'G-9', verdict: 'recorded', observed: 'ac304d against 14c363: [1,2]' }] });
  assert.equal((await extract(f.options)).exit, 4, 'a JSON list after the brace is not an object');
});

test('The_twin_reference_has_no_empty_brackets_when_the_row_names_no_twins', async () => {
  const { twinReference } = await import('../render-twin.mjs');
  const ratios = { costRatio: 1.25, wallRatio: 1.1, modelApiRatio: 1.5, activeMinusModelApiRatio: 2, heldoutPercentDiff: 0, heldoutDefectsDiff: 0 };
  const named = twinReference({ pilot: { twinSpread: { g9: { pair: 'a against b', ratios }, g19: null } } }, 'cpc');
  assert.match(named, /G-9 cost ratio 1\.25 \(a against b\)\.$/);
  const bare = twinReference({ pilot: { twinSpread: { g9: { pair: '', ratios }, g19: null } } }, 'cpc');
  assert.equal(bare.endsWith('G-9 cost ratio 1.25.'), true, bare);
  assert.equal(bare.includes('()'), false);
  assert.equal(twinReference({ pilot: { twinSpread: { g9: { pair: '', ratios }, g19: null } } }, 'successRate').includes('()'), false);
});

test('A_void_with_no_stream_is_listed_as_not_replayed_and_its_hits_are_not_known', async () => {
  const specs = defaultSpecs(({ task, stack }) => (task === '08' && stack === 'node' ? { cls: 'void: harness (interrupted)', data: false, accepted: false, noStream: true } : {}));
  const { data, text } = await world({ specs });
  assert.deepEqual(data.replay.voids, [{ rid: '08n1', stack: 'node', recordedClass: 'void: harness (interrupted)', contaminated: false, replayed: false, high: null, low: null }], 'the run-map holds the void, the replay had no stream to read: listed, not replayed, no hits');
  const section = sectionOf(text, 12);
  assert.match(section, /\| 08n1 \| TS \| void: harness \(interrupted\) \| no \| not replayed \(no stream\) \| — \|/);
  assert.match(section, /The scan read 0 of them again; 1 had no stream and was not replayed, so its hits are not known\./);
});
