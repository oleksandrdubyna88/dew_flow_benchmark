// The third reading of the report against the registered analysis contract C (F3.S3, fix/lang-v2-report-third-reading; the fix plan's items 1 to 8 and its round 1 and round 2 findings). Every expected value is worked out by hand in its test. The pure blocks are called
// with hand-built data; the report is the render of a fixture series (`report-world.mjs`). A module that `main` lacks is loaded inside the test, so its absence is a failing test and not a failing file. No case id, blind id or case text is read or printed (D41).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { G19_OBSERVED, G9_OBSERVED, defaultSpecs, specOf } from './fixture-record.mjs';
import { SPEND_EXTRA, rowsOf, sectionOf, spendSpecs, world } from './report-world.mjs';

const lineOf = (text, start) => text.split('\n').find(l => l.startsWith(start));

// ---- item 1: the voids' cost views and checks

/** Two voids: 08 on TS (ledger charge 1.0704, headline recompute 0.8195, so the two differ by 0.2509) and 06 on C# (ledger charge 1, no cost view known); each with its re-run, which is a data attempt. */
const VOID_SPECS = () => [
  ...defaultSpecs(({ task, stack }) => {
    if (task === '08' && stack === 'node') return { cls: 'void: contaminated', data: false, accepted: false, reach: true, usd: 1.0704, headline: 0.8195 };
    return task === '06' && stack === 'csharp' ? { cls: 'void: harness', data: false, accepted: false, usd: 1, costUnknown: true } : {};
  }),
  specOf({ slot: 6, task: '08', stack: 'node', attempt: 2, usd: 1 }), specOf({ slot: 5, task: '06', stack: 'csharp', attempt: 2, usd: 1 }),
];
let voidWorld;
const voidFixture = () => { voidWorld ??= world({ specs: VOID_SPECS() }); return voidWorld; };

test('Section_9_lists_the_voids_with_their_cost_views_and_cost_check_statuses_marked_as_voids', async () => {
  const { text } = await voidFixture();
  const section = sectionOf(text, 9);
  const rows = rowsOf(section, '08n1 \\(void\\)');
  assert.ok(rows.some(l => l.startsWith('| 08n1 (void) | $1.0704 | $1.0704 | $0.8195 | $1.0704 |')), 'the cost views of the void: CLI total, broker, headline and stop rule, each as the record holds it');
  assert.ok(rows.includes('| 08n1 (void) | p | p | p | p | p |'), 'and its five cost checks');
  const dataRows = rowsOf(section, '05c1');
  assert.ok(dataRows.length >= 1 && dataRows.every(l => !l.includes('(void)')), 'a data session is not marked');
});

test('A_void_whose_cost_is_not_known_is_listed_with_a_dash_and_missing_never_a_zero_and_never_NaN', async () => {
  const { text } = await voidFixture();
  const row = rowsOf(sectionOf(text, 9), '06c1 \\(void\\)').find(l => l.includes('(missing)'));
  assert.ok(row?.startsWith('| 06c1 (void) | — (missing) | — (missing) | — (missing) | — (missing) |'), row);
  assert.equal(/NaN|undefined/.test(sectionOf(text, 9)), false);
  assert.equal(/\$0\.0000/.test(row), false, 'an unknown cost is no zero');
});

test('The_cost_checks_table_lists_the_voids_and_the_data_rows_and_counts_are_those_of_the_data_sessions_alone', async () => {
  const { costChecks } = await import('../render-v1.mjs');
  const { data } = await voidFixture();
  const withVoids = costChecks(data).split('\n');
  const without = costChecks({ ...data, sessions: data.sessions.filter(s => s.data) }).split('\n');
  assert.deepEqual(withVoids.filter(l => !l.includes('(void)')), without, 'the rows of the data sessions, the header and the separator are identical with and without the void rows');
  assert.deepEqual(withVoids.filter(l => l.includes('(void)')).map(l => l.split(' | ')[0]).toSorted(), ['| 06c1 (void)', '| 08n1 (void)'], 'the two voids are listed, marked');
  assert.equal(without.length, data.sessions.filter(s => s.data).length + 2, 'one row for each data session, a header and a separator');
});

test('CPC_all_uses_the_headline_recompute_of_the_void_and_the_spend_line_the_ledger_charge_and_one_sentence_gives_the_difference', async () => {
  const { text, data } = await voidFixture();
  const section5 = sectionOf(text, 5);
  const cpcAll = section5.slice(section5.indexOf('**CPC_all**'), section5.indexOf('**success rate**'));
  assert.ok(cpcAll.includes('| 08 | web | $2.00 | $1.82 | 1.10 |'), 'TS: (1 re-run + 0.8195 headline of the void) over one accepted = 1.8195; C# 2.00; the ratio 2 / 1.8195 = 1.0992');
  const cpc = section5.slice(section5.indexOf('**CPC**'), section5.indexOf('**CPC_all**'));
  assert.ok(cpc.includes('| 08 | web | $2.00 | $1.00 | 2.00 |'), 'CPC leaves the void out: 1 over 1');
  assert.deepEqual(rowsOf(sectionOf(text, 11), 'void'), ['| void | 2 | $2.0704 | $0.0000 |'], 'the spend line adds the ledger charges: 1.0704 + 1 = 2.0704, not the headline (both voids are in flagged slots, so none without them)');
  assert.equal(data.spend.chargeByRid?.['08n1'], 1.0704, 'the data file keeps the ledger charge of each session');
  const sentence = 'CPC_all adds the cost of each void as the figure of the record that the cost per correct solution takes (the headline recompute when it is known and the session was not killed, else the stop-rule figure), and the spend lines add the charge the ledger holds for each session; for the voids they are: 06c1 ledger charge $1.0000, headline recompute not known (missing), CPC_all adds not known (missing); 08n1 ledger charge $1.0704, headline recompute $0.8195, difference $0.2509, CPC_all adds $0.8195 (the headline recompute).';
  assert.ok(cpcAll.includes(sentence), 'beside CPC_all');
  assert.ok(sectionOf(text, 11).includes(sentence), 'beside the spend lines');
});

test('A_series_with_no_void_says_so_beside_CPC_all_and_the_spend_lines_and_lists_no_void_row', async () => {
  const { text } = await world();
  const sentence = 'CPC_all adds the cost of each void as the figure of the record that the cost per correct solution takes (the headline recompute when it is known and the session was not killed, else the stop-rule figure), and the spend lines add the charge the ledger holds for each session; the series holds no void.';
  assert.ok(sectionOf(text, 5).includes(sentence) && sectionOf(text, 11).includes(sentence));
  assert.equal(sectionOf(text, 9).includes('(void)'), false);
});

// ---- item 2: the missing count beside every value of a secondary measure

const cellsOf = line => line.slice(1, -1).split(' | ').map(c => c.trim());
/** The text of one measure's block of section 5, from its heading to the next heading. */
const blockOf = (section, label) => { const start = section.indexOf(`**${label}** (`); const next = section.indexOf('\n**', start + 1); return section.slice(start, next === -1 ? undefined : next); };
/** The rows of a table block that start with a task number, as cells. */
const taskRows = block => block.split('\n').filter(l => /^\| \d\d \|/.test(l)).map(cellsOf);
const VALUE_COLUMNS = [2, 3, 5, 6];
const SECONDARY = ['wall', 'model_api', 'active − model_api'];

test('Every_per_task_value_of_a_secondary_measure_carries_its_missing_count_and_missing_0_is_printed_too', async () => {
  const { text, data } = await world();
  const section = sectionOf(text, 5);
  const labels = [...SECONDARY, ...data.tokenModels.flatMap(model => ['input', 'output', 'cache read', 'cache write'].map(kind => `tokens (${model}, ${kind})`))];
  assert.equal(labels.length, 3 + 4 * data.tokenModels.length, 'the three times and four token kinds of each model');
  for (const label of labels) {
    const rows = taskRows(blockOf(section, label));
    assert.equal(rows.length, 12, `${label}: six tasks in each of the two sets`);
    for (const row of rows) for (const i of VALUE_COLUMNS) assert.match(row[i], /\(missing 0\)$/, `${label}, task ${row[0]}, column ${i}: ${row[i]}`);
  }
  for (const label of ['CPC', 'CPC_all']) for (const row of taskRows(blockOf(section, label))) for (const i of VALUE_COLUMNS) assert.equal(row[i].includes('missing'), false, `${label}: a cost is known for every scored attempt, so no count: ${row[i]}`);
});

/** Task 07 on TS holds a second data attempt (a re-run of its pair's slot); its wall time is not known, so one of the two data attempts is left out of the wall median. */
const missingSpecs = (wallUnknownFirst = false) => [...defaultSpecs(({ task, stack }) => (wallUnknownFirst && task === '07' && stack === 'node' ? { wallUnknown: true } : {})), specOf({ slot: 2, task: '07', stack: 'node', attempt: 2, wallUnknown: true })];

test('A_value_that_leaves_one_attempt_out_says_missing_1_and_a_cell_with_no_known_value_says_why_and_how_many', async () => {
  const one = await world({ specs: missingSpecs() });
  const row = taskRows(blockOf(sectionOf(one.text, 5), 'wall')).find(r => r[0] === '07');
  assert.deepEqual([row[2], row[3]], ['1.0 (missing 0)', '1.0 (missing 1)'], 'C#: one attempt, known; TS: the median of the one known wall of 1000 ms is 1.0 s and one attempt is left out');
  const none = await world({ specs: missingSpecs(true) });
  const empty = taskRows(blockOf(sectionOf(none.text, 5), 'wall')).find(r => r[0] === '07');
  assert.equal(empty[3], '— (no data attempt has a known value; missing 2)', 'both TS attempts lack the wall time: no value, why, and the count');
  assert.equal(empty[4], 'undefined: a stack has no known value of the measure', 'and the ratio is undefined, not zero');
  assert.equal(/NaN/.test(none.text), false);
});

const sides = ({ c = 0, n = 0, value = 0.8 }) => ({ csharp: { missing: c, value }, node: { missing: n, value: 1 } });
const wallTask = (value, missing) => ({ outcomes: { cpc: { case: 'defined', value: 0.8, ...sides({}) }, wallMs: { case: 'defined', value, ...missing, csharp: { ...missing.csharp, value } } } });
const wallFig = (v05, m05) => ({
  tasks: { '05': wallTask(v05, m05), '07': wallTask(0.8, sides({})), 10: wallTask(0.8, sides({})), '04': wallTask(0.8, sides({})), '06': wallTask(0.8, sides({})), '08': wallTask(0.8, sides({})) },
  perKind: { daemon: { cpc: { median: 0.8 } }, web: { cpc: { median: 0.8 } } }, overall: { cpc: { k: 6, n: 6, median: 0.8, higher: 0 } },
});

test('The_wall_ratios_of_the_prediction_carry_the_missing_counts_of_the_two_stacks_and_the_cost_ratios_carry_none', async () => {
  const { judgeLines } = await import('../render-prediction.mjs');
  const REST = '07 0.80 (missing C# 0, TS 0), 10 0.80 (missing C# 0, TS 0); web 04 0.80 (missing C# 0, TS 0), 06 0.80 (missing C# 0, TS 0), 08 0.80 (missing C# 0, TS 0)';
  assert.equal(judgeLines(wallFig(0.5, sides({ c: 0, n: 1 })))[4].observation, `median wall ratios C#/TS, daemon 05 0.50 (missing C# 0, TS 1), ${REST}`, 'one TS attempt was left out of the 05 wall median');
  assert.equal(judgeLines(wallFig(0.8, sides({})))[1].observation.includes('missing'), false, 'a cost ratio: no count');
});

test('The_render_refuses_a_data_file_whose_wall_outcome_lacks_the_missing_count_of_a_stack_naming_the_key', async () => {
  const [{ writeFileSync }, path, { tmpDir }, { render }] = await Promise.all([import('node:fs'), import('node:path'), import('../../../../spikes/minigit-bench/test/helpers.mjs'), import('../render.mjs')]);
  const { data } = await world();
  const copy = JSON.parse(JSON.stringify(data));
  delete copy.figures.primary.all.tasks['05'].outcomes.wallMs.node.missing;
  const file = path.join(tmpDir('lv2-third-schema'), 'data.json');
  writeFileSync(file, JSON.stringify(copy));
  const r = render({ data: file, out: tmpDir('lv2-third-schema-out') });
  assert.equal(r.exit, 4, r.lines.join(' | '));
  assert.match(r.lines.join('\n'), /the data file lacks figures\.primary\.all\.tasks\.05\.outcomes\.wallMs\.node\.missing/);
});

// ---- item 3: the direction beside a ratio that prints as 1.00 and is not exactly one, in every ratio table and in the summaries

/** Each task's two stacks differ by a hair in one measure, and one pair of values is equal, so that a ratio prints as 1.00 while it is above one, below one or exactly one. TS is the denominator (cost 1, wall 1000, model_api 600, active 400, 10000 tokens). */
const HAIR = ({ task, stack }) => {
  const c = stack === 'csharp';
  const over = {
    '05': { usd: c ? 1.004 : 1, tokens: c ? 9996 : 10000 }, '07': { usd: c ? 0.996 : 1 }, 10: { usd: 1, active: c ? 401 : 400 }, '04': { wall: c ? 1001 : 1000, api: c ? 599 : 600, usd: 1 }, '06': { wall: c ? 999 : 1000, api: c ? 601 : 600, usd: 1 }, '08': { tokens: c ? 10004 : 10000, usd: 1 },
  };
  return { tokens: 10000, ...over[task] };
};
let hairWorld;
const hairFixture = () => { hairWorld ??= world({ specs: defaultSpecs(HAIR) }); return hairWorld; };
/** The primary and revised ratio cells of a task's row in the first table (all pairs) of a measure's block. */
const ratiosOf = ({ text, label, task }) => { const row = taskRows(blockOf(sectionOf(text, 5), label)).find(r => r[0] === task); return [row[4], row[7]]; };
const BOTH = word => [word, word];

test('A_ratio_that_prints_1_00_and_is_not_one_carries_its_direction_in_every_ratio_table_of_section_5_from_the_unrounded_values', async () => {
  const { text } = await hairFixture();
  assert.deepEqual(ratiosOf({ text, label: 'CPC', task: '05' }), BOTH('1.00 (C# higher)'), 'cost 1.004 over 1');
  assert.deepEqual(ratiosOf({ text, label: 'CPC_all', task: '07' }), BOTH('1.00 (C# cheaper)'), 'cost 0.996 over 1');
  assert.deepEqual(ratiosOf({ text, label: 'CPC', task: '10' }), BOTH('1.00'), 'equal costs: exactly one, no word');
  assert.deepEqual(ratiosOf({ text, label: 'wall', task: '04' }), BOTH('1.00 (C# longer)'), 'wall 1001 over 1000');
  assert.deepEqual(ratiosOf({ text, label: 'wall', task: '06' }), BOTH('1.00 (C# shorter)'), 'wall 999 over 1000');
  assert.deepEqual(ratiosOf({ text, label: 'wall', task: '10' }), BOTH('1.00'), 'equal walls of 1000: exactly one');
  assert.deepEqual(ratiosOf({ text, label: 'model_api', task: '06' }), BOTH('1.00 (C# longer)'), 'model_api 601 over 600');
  assert.deepEqual(ratiosOf({ text, label: 'model_api', task: '04' }), BOTH('1.00 (C# shorter)'), 'model_api 599 over 600');
  assert.deepEqual(ratiosOf({ text, label: 'active − model_api', task: '10' }), BOTH('1.00 (C# longer)'), 'active − model_api 401 over 400');
  assert.deepEqual(ratiosOf({ text, label: 'active − model_api', task: '05' }), BOTH('1.00'), 'equal integers of 400: exactly one');
  const model = 'claude-sonnet-5-5';
  assert.deepEqual(ratiosOf({ text, label: `tokens (${model}, input)`, task: '08' }), BOTH('1.00 (C# more)'), 'input tokens 5002 over 5000');
  assert.deepEqual(ratiosOf({ text, label: `tokens (${model}, output)`, task: '05' }), BOTH('1.00 (C# fewer)'), 'output tokens 2499 over 2500');
  assert.deepEqual(ratiosOf({ text, label: `tokens (${model}, cache read)`, task: '07' }), BOTH('1.00'), 'equal tokens');
  assert.deepEqual(ratiosOf({ text, label: 'CPC', task: '04' }), BOTH('1.00'), 'the other tasks of CPC are exactly one in this series');
});

test('The_known_and_original_listings_of_section_8_carry_the_direction_of_a_CPC_ratio_that_prints_1_00', async () => {
  const { text } = await hairFixture();
  const section = sectionOf(text, 8);
  assert.ok(section.includes('| 05 | daemon | 1.00 (C# higher) | 1.00 (C# higher) |'), 'known task 05: 1.004');
  assert.ok(section.includes('| 07 | daemon | 1.00 (C# cheaper) | 1.00 (C# cheaper) |'), 'original task 07: 0.996');
  assert.ok(section.includes('| 10 | daemon | 1.00 | 1.00 |'), 'original task 10: equal costs');
});

const lineStarting = (text, start) => text.split('\n').find(l => l.startsWith(start));

test('The_median_and_the_geometric_mean_of_a_summary_carry_the_direction_when_they_print_1_00_and_are_not_one', async () => {
  const { text } = await hairFixture();
  const cells = start => cellsOf(lineStarting(text, start)).slice(4, 8);
  assert.deepEqual(cells('| CPC | primary | all pairs | six tasks:'), ['6 of 6', '1.00', '1.00 (C# cheaper)', '1 of 6'], 'six CPC ratios 0.996, 1, 1, 1, 1, 1.004: the median is exactly one; the geometric mean is exp((ln 1.004 + ln 0.996) / 6), about 0.999997, below one');
  assert.deepEqual(cells('| wall | primary | all pairs | six tasks:'), ['6 of 6', '1.00', '1.00 (C# shorter)', '1 of 6'], 'wall ratios 1.001, 0.999 and four exact ones: the geometric mean is exp((ln 1.001 + ln 0.999) / 6), about 0.9999998, below one');
  const { summaryCells } = await import('../render-format.mjs');
  const stats = (median, geomean) => ({ k: 3, n: 6, median, geomean, higher: 2 });
  assert.deepEqual(summaryCells({ s: stats(1.004, 0.996), measure: 'cpc' }), ['3 of 6', '1.00 (C# higher)', '1.00 (C# cheaper)', '2 of 3']);
  assert.deepEqual(summaryCells({ s: stats(1, 1.2), measure: 'wallMs' }), ['3 of 6', '1.00', '1.20', '2 of 3'], 'exactly one carries no word, 1.2 needs none');
  assert.deepEqual(summaryCells({ s: stats(1.0004, 0.9996), measure: 'tokens:M:input' }), ['3 of 6', '1.00 (C# more)', '1.00 (C# fewer)', '2 of 3']);
  assert.deepEqual(summaryCells({ s: { k: 0, n: 6, median: null, geomean: null, higher: 0 }, measure: 'cpc' }), ['0 of 6', '—', '—', '0 of 0'], 'no defined ratio: dashes, no word');
});

test('An_undefined_ratio_prints_its_reason_and_no_direction', async () => {
  const [{ writeFileSync }, path, { tmpDir }, { render }] = await Promise.all([import('node:fs'), import('node:path'), import('../../../../spikes/minigit-bench/test/helpers.mjs'), import('../render.mjs')]);
  const { data } = await hairFixture();
  const copy = JSON.parse(JSON.stringify(data));
  copy.figures.primary.all.tasks['04'].outcomes.wallMs = { case: 'ts-zero', value: null, csharp: { missing: 0, value: 1.001 }, node: { missing: 0, value: 0 } };
  const file = path.join(tmpDir('lv2-third-undefined'), 'data.json');
  writeFileSync(file, JSON.stringify(copy));
  const r = render({ data: file, out: tmpDir('lv2-third-undefined-out') });
  assert.equal(r.exit, 0, r.lines.join(' | '));
  const row = taskRows(blockOf(sectionOf(r.text, 5), 'wall')).find(x => x[0] === '04');
  assert.equal(row[4], 'undefined: the TS value is 0', 'the reason, and no word although the C# value is above the TS one');
  assert.equal(row[7], '1.00 (C# longer)', 'the revised reading of the same task is defined and keeps its word');
});

test('The_median_of_the_prediction_lines_carries_the_direction_too', async () => {
  const { judgeLines } = await import('../render-prediction.mjs');
  const base = wallFig(0.8, sides({}));
  const fig = { ...base, perKind: { ...base.perKind, daemon: { ...base.perKind.daemon, cpc: { ...base.perKind.daemon.cpc, median: 0.9996 } } } };
  assert.notEqual(base.perKind.daemon.cpc.median, 0.9996, 'the figure of the helper is a new copy, and the original is as it was');
  assert.ok(judgeLines(fig)[1].observation.endsWith('median 1.00 (C# cheaper)'), judgeLines(fig)[1].observation);
});

// ---- item 4: the GO line names the rows read under a dated plan entry

const G7_UNDER = { id: 'G-7', verdict: 'holds', observed: 'both twins carry every kind [read under plan entry 12.1, the Stage 1 latency left out; the tag\'s text alone says: refuted (a lacks score)]' };
const rowsWith = (...rows) => [{ id: 'G-1', verdict: 'holds' }, ...rows, { id: 'G-9', verdict: 'recorded', observed: G9_OBSERVED }];

test('The_GO_line_names_the_rows_read_under_a_dated_plan_entry_derived_from_the_rows_and_none_when_no_row_is', async () => {
  const { text, data } = await world({ rules: rowsWith(G7_UNDER) });
  assert.deepEqual(data.pilot.rows.map(r => [r.id, r.readUnder]), [['G-1', null], ['G-7', '12.1'], ['G-9', null]], 'the extraction derives the entry from the row\'s own words');
  const line = lineOf(sectionOf(text, 3), 'The GO table is the immutable copy');
  assert.ok(line.endsWith('verdict GO; rows read under a dated entry: G-7 (12.1)).'), line);
  const plain = await world({ rules: rowsWith({ id: 'G-7', verdict: 'holds', observed: 'both twins carry every kind' }) });
  assert.equal(lineOf(sectionOf(plain.text, 3), 'The GO table is the immutable copy').includes('read under'), false, 'no row read under an entry: nothing listed');
});

const pilotData = ({ verdict, rows }) => ({ pilot: { verdictsSha12: 'abcdef012345', computedAt: '2026-12-05T10:00:00.000Z', verdict, rows, twinSpread: { g9: { pair: 'a against b', ratios: RATIOS_HAND }, g19: null } } });
const RATIOS_HAND = { costRatio: 1.25, wallRatio: 1.1, modelApiRatio: 1.5, activeMinusModelApiRatio: 2, heldoutPercentDiff: 0, heldoutDefectsDiff: 0 };
const hand = (id, readUnder) => ({ id, title: 't', verdict: 'holds', observed: 'o', readUnder });

test('The_rows_read_under_a_dated_entry_are_listed_in_the_order_of_the_table_for_GO_and_NO_GO_alike', async () => {
  const { pilot } = await import('../render-records.mjs');
  const rows = [hand('G-6', null), hand('G-7', '12.1'), hand('G-19', '12.2')];
  assert.ok(pilot(pilotData({ verdict: 'GO', rows })).split('\n')[0].endsWith('verdict GO; rows read under a dated entry: G-7 (12.1), G-19 (12.2)).'));
  assert.ok(pilot(pilotData({ verdict: 'NO GO', rows })).split('\n')[0].endsWith('verdict NO GO; rows read under a dated entry: G-7 (12.1), G-19 (12.2)).'), 'a NO GO says the same');
  assert.ok(pilot(pilotData({ verdict: 'GO', rows: [hand('G-7', null)] })).split('\n')[0].endsWith('verdict GO).'), 'none: the line is as it was');
});

test('The_entry_a_row_was_read_under_is_taken_from_its_words_only_when_they_say_so', async () => {
  const { readUnderOf } = await import('../extract-pilot.mjs');
  assert.equal(typeof readUnderOf, 'function', 'the extraction reads the entry a row was read under');
  assert.equal(readUnderOf('x [read under plan entry 12.1, the Stage 1 latency left out; y]'), '12.1');
  assert.equal(readUnderOf('x [read under plan entry 13.20]'), '13.20', 'two-digit parts');
  assert.equal(readUnderOf('the plan entry 12.2 is mentioned, no reading under it'), null, 'a mention is not a reading');
  assert.equal(readUnderOf({ costRatio: 1 }), null, 'a row that holds an object');
});

test('The_render_refuses_a_GO_table_row_with_no_readUnder_naming_the_key', async () => {
  const [{ writeFileSync }, path, { tmpDir }, { render }] = await Promise.all([import('node:fs'), import('node:path'), import('../../../../spikes/minigit-bench/test/helpers.mjs'), import('../render.mjs')]);
  const { data } = await world();
  const copy = JSON.parse(JSON.stringify(data));
  delete copy.pilot.rows[0].readUnder;
  const file = path.join(tmpDir('lv2-third-go'), 'data.json');
  writeFileSync(file, JSON.stringify(copy));
  const r = render({ data: file, out: tmpDir('lv2-third-go-out') });
  assert.equal(r.exit, 4, r.lines.join(' | '));
  assert.match(r.lines.join('\n'), /pilot\.rows\[\]\.readUnder/);
});

// ---- item 5: the spend header

const G19_TITLED = { id: 'G-19', title: 'the recorded A/A of the other stack: each stack\'s twin spread (entry 12.2; recorded, never gating)', verdict: 'recorded', observed: G19_OBSERVED };
const GO_WITH_ENTRY = [{ id: 'G-1', verdict: 'holds' }, { id: 'G-9', verdict: 'recorded', observed: G9_OBSERVED }, G19_TITLED];
const SPEND_HEADER = lines => `The spend is shown on the contract's five spend lines: pilot, A/A, data, void, re-run${lines}`;

test('The_spend_header_names_the_contracts_spend_lines_in_words_and_the_plan_entry_of_the_other_line_from_the_data_where_it_is_recorded', async () => {
  const entry = await world({ specs: spendSpecs(), extra: SPEND_EXTRA, rules: GO_WITH_ENTRY });
  assert.equal(entry.data.spend.otherEntry, '12.2', 'the extraction reads the entry from the title of row G-19');
  assert.ok(sectionOf(entry.text, 11).includes(`${SPEND_HEADER(', and an `other` line under plan entry 12.2 for the recorded A/A of the other stack, so that the lines add up to the ledger.')}\n`));
  const bare = await world({ specs: spendSpecs(), extra: SPEND_EXTRA });
  assert.equal(bare.data.spend.otherEntry, null, 'no row G-19 with an entry: none');
  assert.ok(sectionOf(bare.text, 11).includes(SPEND_HEADER(', and an `other` line for the recorded A/A of the other stack, so that the lines add up to the ledger.')), 'the entry is not guessed');
  const none = await world();
  assert.ok(sectionOf(none.text, 11).includes(`${SPEND_HEADER('.')}\n`), 'no session on the other line: no clause, the register reference in words');
  assert.equal(/shown on \d/.test(sectionOf(none.text, 11)), false, 'no typed count');
});

test('A_stray_session_on_the_other_line_is_described_as_such_even_when_the_entry_of_the_recorded_A_A_is_known', async () => {
  const { spend } = await import('../render-audit.mjs');
  const ZERO = { pilot: 0, 'A/A': 0, data: 0, void: 0, 're-run': 0 };
  const data = ({ other, recordedTwins }) => ({ sessions: [], spend: { lines: ZERO, chargeByRid: {}, otherEntry: '12.2', sessions: { pilot: [], 'A/A': [], data: [], void: [], 're-run': [], other }, other: 2.5, ledgerTotal: 2.5, recordedTwins, withoutFlagged: { lines: ZERO, other: 1.5, ledgerTotal: 1.5 } } });
  assert.ok(spend(data({ other: ['t1'], recordedTwins: ['t1'] })).includes(SPEND_HEADER(', and an `other` line under plan entry 12.2 for the recorded A/A of the other stack, so that')));
  assert.ok(spend(data({ other: ['t1', 'z9'], recordedTwins: ['t1'] })).includes(SPEND_HEADER(', and an `other` line for sessions no registered line names, so that')), 'a session that is no recorded twin: the entry does not describe it');
});

test('The_render_refuses_a_data_file_with_no_otherEntry_in_its_spend_naming_the_key', async () => {
  const [{ writeFileSync }, path, { tmpDir }, { render }] = await Promise.all([import('node:fs'), import('node:path'), import('../../../../spikes/minigit-bench/test/helpers.mjs'), import('../render.mjs')]);
  const { data } = await world();
  const copy = JSON.parse(JSON.stringify(data));
  delete copy.spend.otherEntry;
  const file = path.join(tmpDir('lv2-third-spend'), 'data.json');
  writeFileSync(file, JSON.stringify(copy));
  const r = render({ data: file, out: tmpDir('lv2-third-spend-out') });
  assert.equal(r.exit, 4, r.lines.join(' | '));
  assert.match(r.lines.join('\n'), /the data file lacks spend\.otherEntry/);
});

// ---- item 6: the pair table's flags, each with its session

const CONTENDED = 'harness core contended';
const BOTH_FLAGGED = defaultSpecs(({ slot, stack }) => {
  if (slot !== 1) return {};
  return stack === 'csharp' ? { flags: ['scored under load', CONTENDED], runFlags: [CONTENDED] } : { flags: [CONTENDED], runFlags: [CONTENDED] };
});

test('A_flag_both_sessions_of_a_pair_carry_is_shown_for_both_each_with_its_rid_and_identical_strings_are_not_merged_across_sessions', async () => {
  const { text } = await world({ specs: BOTH_FLAGGED });
  assert.ok(text.includes(`| pair 1 | 05 | 05c1: scored under load; 05c1: ${CONTENDED}; 05n1: ${CONTENDED} | paired |`), 'C# carries two flags (the run flag once, though the record holds it too), TS one: three entries, two of them the same string');
  assert.ok(text.includes('| pair 2 | 07 | none | paired |'), 'a pair whose sessions carry no flag says none');
});

test('A_flag_of_the_pair_record_that_no_session_carries_is_shown_as_the_pair_records_own', async () => {
  const { quiet } = await import('../render-records.mjs');
  const data = { pairs: [{ slot: 1, task: '05', flags: ['x', 'y'], unpaired: false }], sessions: [{ rid: 'a', slot: 1, task: '05', label: 'paired', flags: ['x'], runFlags: [] }] };
  assert.ok(quiet(data).includes('| pair 1 | 05 | a: x; pair record: y | paired |'), 'x belongs to the session a; y is on the pair record alone');
});

// ---- item 7: the harness counts per task and stack, counts only (D41)

/** Hand-made packets by class: task 10 on TS holds one session whose only packet is a harness case (pivotal); task 10 on C# one session with two harness and one product packet; task 04 on TS two sessions: three packets (one harness... see below) and a second with a pivotal harness case. */
const HARNESS_SPECS = () => [
  ...defaultSpecs(({ task, stack }) => {
    if (task === '10' && stack === 'node') return { accepted: false, harness: 1, harnessPivotal: true };
    if (task === '10' && stack === 'csharp') return { accepted: false, harness: 2, product: 1 };
    return task === '04' && stack === 'node' ? { accepted: false, harness: 1, product: 2, specAmbiguity: 1 } : {};
  }),
  specOf({ slot: 4, task: '04', stack: 'node', attempt: 2, accepted: false, harness: 1, harnessPivotal: true }),
];
const DROPPED = { '05': 0, '07': 0, 10: 0, '04': 1, '06': 0, '08': 0 };
const harnessWorld = () => world({ specs: HARNESS_SPECS(), adjudicationOver: { revised: { droppedCasesPerTask: DROPPED } } });
let harnessMemo;
const harnessFixture = () => { harnessMemo ??= harnessWorld(); return harnessMemo; };

/** The row of the task and stack in the first table of section 13 (all stacks and tasks listed once): `[task, stack, judged, spec-ambiguity, not-ambiguous, product, harness, pivotal]`. */
const countsRowOf = ({ text, task, stack }) => sectionOf(text, 13).split('\n').filter(l => l.startsWith(`| ${task} | ${stack} |`)).map(cellsOf)[0];

test('The_extraction_counts_the_harness_cases_and_the_pivotal_ones_per_task_and_stack_from_the_sessions_rows', async () => {
  const { data } = await harnessFixture();
  const none = ['04', '05', '06', '07', '08', '10'].flatMap(task => ['csharp', 'node'].map(stack => ({ task, stack, harness: 0, pivotal: 0 })));
  const expected = none.map(r => {
    if (r.task === '04' && r.stack === 'node') return { ...r, harness: 2, pivotal: 1 };
    if (r.task === '10' && r.stack === 'csharp') return { ...r, harness: 2, pivotal: 0 };
    return r.task === '10' && r.stack === 'node' ? { ...r, harness: 1, pivotal: 1 } : r;
  });
  assert.deepEqual(data.adjudication.counts.harnessByTaskStack, expected, 'task 04 on TS: 1 + 1 harness cases of its two sessions, the second pivotal; task 10 on C#: 2, none pivotal (three packets); task 10 on TS: 1, pivotal');
});

test('The_report_shows_per_task_and_stack_the_harness_cases_the_step_one_exclusions_and_the_pivotal_ones_and_says_at_which_grain', async () => {
  const { text } = await harnessFixture();
  const { GRAIN } = await import('../render-adjudication.mjs');
  const section = sectionOf(text, 13);
  assert.ok(section.includes(GRAIN) && /finest grain the adjudication's two files hold/.test(GRAIN), 'the sentence says the grain and why');
  assert.deepEqual(countsRowOf({ text, task: '04', stack: 'TS' }), ['04', 'TS', '4', '1', '3', '2', '2', '1'], 'packets 3 + 1; step 1: one spec-ambiguity, three not ambiguous; step 2: two product, two harness; one pivotal');
  assert.deepEqual(countsRowOf({ text, task: '10', stack: 'C#' }), ['10', 'C#', '3', '0', '3', '1', '2', '0'], 'three packets, one product and two harness, none pivotal');
  const named = ([task, stack, judged, specAmbiguity, notAmbiguous, product, harness, pivotal]) => ({ task, stack, judged, specAmbiguity, notAmbiguous, product, harness, pivotal });
  assert.deepEqual(named(countsRowOf({ text, task: '10', stack: 'TS' })), { pivotal: '1', harness: '1', product: '0', notAmbiguous: '1', specAmbiguity: '0', judged: '1', stack: 'TS', task: '10' }, 'the task-ten row: its single packet is the pivotal harness case');
  assert.deepEqual(countsRowOf({ text, task: '05', stack: 'C#' }), ['05', 'C#', '0', '0', '0', '0', '0', '0'], 'a task with no case prints zeros');
  assert.ok(rowsOf(section, '04').includes('| 04 | 1 | 1 |'), 'the cases excluded at step 1 of task 04: one, and one packet dropped (the one judged spec-ambiguity)');
  assert.ok(rowsOf(section, '10').includes('| 10 | 0 | 0 |'), 'and none of task 10, no packet dropped');
});

const sentinelFiles = [['adjudication/map.json', '{"entries":{"BLINDSENTINEL1":{"rid":"05c1","caseId":"CASESENTINEL1"}}}'], ['adjudication/step2-BLINDSENTINEL1.json', '{"verdict":"harness","reason":"REASONSENTINEL zqv-alpha zqv-beta"}'], ['adjudication-packets/BLINDSENTINEL1.md', '# CASESENTINEL1\nPACKETSENTINEL zqv-gamma zqv-delta']];
const SENTINELS = ['BLINDSENTINEL1', 'CASESENTINEL1', 'REASONSENTINEL', 'PACKETSENTINEL'];

test('The_counts_hold_no_case_id_no_blind_id_and_no_case_text_though_the_private_folder_beside_them_does', async () => {
  const [{ readFileSync, writeFileSync, mkdirSync }, path] = await Promise.all([import('node:fs'), import('node:path')]);
  const { extract } = await import('../extract.mjs');
  const { render } = await import('../render.mjs');
  const { tmpDir } = await import('../../../../spikes/minigit-bench/test/helpers.mjs');
  const { recordFixture } = await import('./fixture-record.mjs');
  const f = await recordFixture({ specs: HARNESS_SPECS(), adjudicationOver: { revised: { droppedCasesPerTask: DROPPED } } });
  for (const [rel, body] of sentinelFiles) { mkdirSync(path.dirname(path.join(f.series, rel)), { recursive: true }); writeFileSync(path.join(f.series, rel), body); }
  const done = await extract(f.options);
  assert.equal(done.exit, 0, done.lines.join('\n'));
  const json = readFileSync(f.options.out, 'utf8');
  const r = render({ data: f.options.out, out: tmpDir('lv2-third-d41') });
  assert.equal(r.exit, 0, r.lines.join(' | '));
  assert.deepEqual(countsRowOf({ text: r.text, task: '04', stack: 'TS' }), ['04', 'TS', '4', '1', '3', '2', '2', '1'], 'the counts are there');
  for (const word of SENTINELS) { assert.equal(json.includes(word), false, `the data file holds ${word}`); assert.equal(r.text.includes(word), false, `the report holds ${word}`); assert.equal(done.lines.join('\n').includes(word), false, `the extract output holds ${word}`); }
});

test('The_extraction_refuses_a_summary_whose_harness_cases_are_not_the_revised_rows_naming_the_task_and_stack', async () => {
  const [{ readFileSync, writeFileSync }, path] = await Promise.all([import('node:fs'), import('node:path')]);
  const { extract } = await import('../extract.mjs');
  const { recordFixture } = await import('./fixture-record.mjs');
  const f = await recordFixture({ specs: HARNESS_SPECS() });
  const file = path.join(f.series, 'adjudication', 'summary.json');
  const summary = JSON.parse(readFileSync(file, 'utf8'));
  summary.rows.find(r => r.task === '04' && r.stack === 'node').step2.harness = 3;
  writeFileSync(file, JSON.stringify(summary));
  const done = await extract(f.options);
  assert.equal(done.exit, 4, done.lines.join(' | '));
  assert.match(done.lines.join('\n'), /task 04, stack node: summary\.json counts 3 harness case\(s\) and revised\.json 2/);
});

const refusedCounts = async (change, key) => {
  const [{ writeFileSync }, path, { tmpDir }, { render }] = await Promise.all([import('node:fs'), import('node:path'), import('../../../../spikes/minigit-bench/test/helpers.mjs'), import('../render.mjs')]);
  const { data } = await harnessFixture();
  const copy = JSON.parse(JSON.stringify(data));
  change(copy.adjudication.counts);
  const file = path.join(tmpDir('lv2-third-counts'), 'data.json');
  writeFileSync(file, JSON.stringify(copy));
  const r = render({ data: file, out: tmpDir('lv2-third-counts-out') });
  assert.equal(r.exit, 4, `${key}: ${r.lines.join(' | ')}`);
  const said = r.lines.join('\n');
  assert.ok(said.includes(`the data file lacks ${key}`) || said.includes(`the data file holds ${key}`), `the refusal names ${key}: ${said}`);
};

test('The_render_refuses_a_data_file_that_lacks_a_count_the_harness_tables_print_naming_the_key_and_never_prints_a_zero_for_it', async () => {
  await refusedCounts(c => { delete c.harnessByTaskStack; }, 'adjudication.counts.harnessByTaskStack');
  await refusedCounts(c => { c.harnessByTaskStack = c.harnessByTaskStack.filter(h => !(h.task === '04' && h.stack === 'node')); }, 'adjudication.counts.harnessByTaskStack for task 04, stack node');
  await refusedCounts(c => { delete c.summary.rows[1].step2.harness; }, 'adjudication.counts.summary.rows[1].step2.harness');
  await refusedCounts(c => { delete c.summary.rows[3].step1['spec-ambiguity']; }, 'adjudication.counts.summary.rows[3].step1.spec-ambiguity');
  await refusedCounts(c => { delete c.revised.droppedCasesPerTask['04']; }, 'adjudication.counts.revised.droppedCasesPerTask.04');
});

// ---- item 8: presentation (G-18's figures, an amendment's scope, T3 beside every ratio table)

/** The text of the report rendered from a copy of the world's data file that `change` altered. */
const renderedFrom = async change => {
  const [{ writeFileSync }, path, { tmpDir }, { render }] = await Promise.all([import('node:fs'), import('node:path'), import('../../../../spikes/minigit-bench/test/helpers.mjs'), import('../render.mjs')]);
  const { data } = await world();
  const copy = JSON.parse(JSON.stringify(data));
  change(copy);
  const file = path.join(tmpDir('lv2-third-present'), 'data.json');
  writeFileSync(file, JSON.stringify(copy));
  const r = render({ data: file, out: tmpDir('lv2-third-present-out') });
  assert.equal(r.exit, 0, r.lines.join(' | '));
  return r.text;
};

const G18_RAW = 'ac304d: longest quiet gap 19468.831787109375 ms; 14c363: longest quiet gap 2700 ms; the cross-check figure (twice the larger settled cost of the pair) of the daemon tasks is 3.3332472000000015 and of the web tasks 1.925386, beside the fixed cap $50; it binds nothing';
const g18Rule = observed => rowsWith({ id: 'G-18', title: 'the stall above every quiet gap', verdict: 'holds', observed });
const g18Line = text => sectionOf(text, 3).split('\n').find(l => l.startsWith('| G-18 |'));
const refusedExtraction = async options => {
  const { extract } = await import('../extract.mjs');
  const { recordFixture } = await import('./fixture-record.mjs');
  const f = await recordFixture(options);
  const done = await extract(f.options);
  assert.equal(done.exit, 4, done.lines.join(' | '));
  return done.lines.join('\n');
};

test('G_18_is_read_at_the_extraction_into_numbers_and_the_report_prints_them_in_whole_milliseconds_and_in_dollars', async () => {
  const { data, text } = await world({ rules: g18Rule(G18_RAW) });
  assert.deepEqual(data.pilot.g18, { clauses: [{ rid: 'ac304d', gapMs: 19468.831787109375, note: null }, { rid: '14c363', gapMs: 2700, note: null }], crossCheck: { daemon: 3.3332472000000015, web: 1.925386, capUsd: 50 } }, 'the figures as numbers, at full precision');
  const row = g18Line(text);
  assert.ok(row.includes('ac304d: longest quiet gap 19469 ms; 14c363: longest quiet gap 2700 ms;'), '19468.83 ms rounds to 19469, a whole figure stays');
  assert.ok(row.includes('of the daemon tasks is $3.33 and of the web tasks $1.93, beside the fixed cap $50; it binds nothing'), '3.3332472000000015 is $3.33 and 1.925386 is $1.93');
  assert.equal(/\d\.\d{4,}/.test(row), false, 'no long fraction is left in the row');
});

test('A_G_18_row_of_a_session_that_does_not_hold_and_a_cross_check_that_is_not_known_are_read_and_printed_as_they_say', async () => {
  const observed = 'wb1: its longest quiet gap 2700000 ms is not below the stall 2700000 ms; wb2: its stamped stream cannot be read; the cross-check figure (twice the larger settled cost of the pair) of the daemon tasks is not known and of the web tasks 80, beside the fixed cap $50; it binds nothing';
  const { data, text } = await world({ rules: g18Rule(observed) });
  assert.deepEqual(data.pilot.g18.clauses, [{ rid: 'wb1', gapMs: null, note: 'its longest quiet gap 2700000 ms is not below the stall 2700000 ms' }, { rid: 'wb2', gapMs: null, note: 'its stamped stream cannot be read' }]);
  assert.deepEqual(data.pilot.g18.crossCheck, { daemon: null, web: 80, capUsd: 50 }, 'not known is null, never a zero');
  assert.ok(g18Line(text).includes('wb1: its longest quiet gap 2700000 ms is not below the stall 2700000 ms; wb2: its stamped stream cannot be read; the cross-check figure (twice the larger settled cost of the pair) of the daemon tasks is not known (missing) and of the web tasks $80.00, beside the fixed cap $50; it binds nothing'));
});

test('A_G_18_row_that_is_present_and_cannot_be_read_is_refused_naming_G_18_and_an_absent_row_gives_no_field', async () => {
  assert.match(await refusedExtraction({ rules: g18Rule('ac304d: longest quiet gap 19468.8 ms') }), /row G-18 of the GO table is present and cannot be read/, 'no cross-check clause');
  assert.match(await refusedExtraction({ rules: g18Rule(5) }), /row G-18 of the GO table is present and cannot be read/, 'no text');
  assert.match(await refusedExtraction({ rules: g18Rule('ac304d: longest quiet gap 19468.8 ms; the cross-check figure (twice the larger settled cost of the pair) of the daemon tasks is lots and of the web tasks 2, beside the fixed cap $50; it binds nothing') }), /row G-18 of the GO table is present and cannot be read/, 'a figure that is no number');
  assert.match(await refusedExtraction({ rules: g18Rule('; the cross-check figure (twice the larger settled cost of the pair) of the daemon tasks is 1 and of the web tasks 2, beside the fixed cap $50; it binds nothing') }), /row G-18 of the GO table is present and cannot be read/, 'a cross-check figure with no session before it');
  const { data, text } = await world();
  assert.equal(data.pilot.g18, null, 'the table holds no row G-18: no field');
  assert.equal(g18Line(text), undefined, 'and the report shows none');
});

test('The_render_refuses_a_data_file_whose_G_18_field_lacks_a_figure_naming_the_key_and_prints_the_row_from_the_field_alone', async () => {
  const { render } = await import('../render.mjs');
  const [{ writeFileSync }, path, { tmpDir }] = await Promise.all([import('node:fs'), import('node:path'), import('../../../../spikes/minigit-bench/test/helpers.mjs')]);
  const { data } = await world({ rules: g18Rule(G18_RAW) });
  const ran = change => { const copy = JSON.parse(JSON.stringify(data)); change(copy); const file = path.join(tmpDir('lv2-third-g18'), 'data.json'); writeFileSync(file, JSON.stringify(copy)); return render({ data: file, out: tmpDir('lv2-third-g18-out') }); };
  const lacking = ran(d => { delete d.pilot.g18.crossCheck.web; });
  assert.equal(lacking.exit, 4, lacking.lines.join(' | '));
  assert.match(lacking.lines.join('\n'), /the data file lacks pilot\.g18\.crossCheck\.web/);
  const typed = ran(d => { d.pilot.g18.clauses[1].gapMs = 'x'; });
  assert.equal(typed.exit, 4, typed.lines.join(' | '));
  assert.match(typed.lines.join('\n'), /pilot\.g18\.clauses\.1\.gapMs as the wrong type/);
  const edited = ran(d => { d.pilot.g18.clauses[0].gapMs = 1234.5; d.pilot.rows.find(r => r.id === 'G-18').observed = 'the text of the row is no source'; });
  assert.equal(edited.exit, 0, edited.lines.join(' | '));
  assert.ok(g18Line(edited.text).includes('ac304d: longest quiet gap 1235 ms;'), 'the field is the source: 1234.5 rounds to 1235 and the row\'s own text is not read');
});

const SCOPES = [['pilot', 'pilot'], ['aa-csharp', 'recorded A/A, C#'], ['aa-node', 'recorded A/A, TS'], [{ from: 1, to: 5 }, 'rounds 1 to 5'], [{ unknown: 'x', other: 2 }, 'unknown x, other 2']];

test('The_scope_of_an_owner_go_line_is_printed_as_words_never_as_a_raw_JSON_value', async () => {
  const text = await renderedFrom(data => { data.amendments.ownerGo = SCOPES.map(([scope], i) => ({ date: `2026-12-0${i + 1}`, scope, words: 'go' })); });
  const section = sectionOf(text, 3);
  SCOPES.forEach(([, words], i) => assert.ok(section.includes(`| 2026-12-0${i + 1} | owner-go | ${words} | go |`), `scope ${i + 1} reads ${words}`));
  assert.equal(/owner-go \| [{"]/.test(section), false, 'no brace and no quote mark stands where the scope is');
});

test('The_sentence_of_threat_T3_stands_beside_the_ratios_of_every_measure_of_section_5_and_not_once_for_the_section', async () => {
  const { data, text } = await world();
  const sentence = `> ${data.quotes.threats.T3.sentence}`;
  const section = sectionOf(text, 5);
  const blocks = section.split(/\n(?=\*\*[^\n]*the ratio is C# over TS\))/).slice(1);
  assert.ok(blocks.length >= 5, 'cost, cost with voids, success, wall and more: one block each');
  blocks.forEach((block, i) => assert.equal(block.split('\n').filter(l => l === sentence).length, 1, `block ${i + 1} holds the sentence once`));
  assert.equal(section.split('\n').filter(l => l === sentence).length, blocks.length, 'and the section holds it for no other reason');
  assert.equal(section.slice(0, section.indexOf(blocks[0])).includes(sentence), false, 'not once above the blocks');
  assert.ok(blocks.every(block => block.indexOf(sentence) < block.indexOf('| Task |')), 'the sentence stands above the tables');
});

// ---- the code gate's findings (coai, accepted): the cost CPC_all summed, G-18 as fields, guards and a flat schema check

/** Three voids and a killed data session: 08 on TS (ledger 1.0704, headline 0.8195), 06 on C# (no cost known), 10 on TS (ledger 2.5, headline not known, stop rule 2.5); 05 on C# is killed (ledger 3, headline 2.8, the stop rule 3), and 07 on TS is killed with a headline equal to its stop rule (1). */
const COST_SPECS = () => [
  ...defaultSpecs(({ task, stack }) => {
    if (task === '08' && stack === 'node') return { cls: 'void: contaminated', data: false, accepted: false, reach: true, usd: 1.0704, headline: 0.8195 };
    if (task === '06' && stack === 'csharp') return { cls: 'void: harness', data: false, accepted: false, usd: 1, costUnknown: true };
    if (task === '10' && stack === 'node') return { cls: 'void: harness', data: false, accepted: false, usd: 2.5, headlineUnknown: true };
    if (task === '05' && stack === 'csharp') return { cls: 'killed: cap', accepted: false, usd: 3, headline: 2.8 };
    return task === '07' && stack === 'node' ? { cls: 'killed: cap', accepted: false, usd: 1 } : {};
  }),
  specOf({ slot: 6, task: '08', stack: 'node', attempt: 2, usd: 1 }), specOf({ slot: 5, task: '06', stack: 'csharp', attempt: 2, usd: 1 }), specOf({ slot: 3, task: '10', stack: 'node', attempt: 2, usd: 1 }),
];
let costWorld;
const costFixture = () => { costWorld ??= world({ specs: COST_SPECS() }); return costWorld; };

test('The_extraction_records_for_each_session_the_cost_CPC_all_summed_its_basis_and_the_headline_recompute_apart', async () => {
  const { data } = await costFixture();
  const by = data.spend.cpcAllCostByRid;
  assert.deepEqual(by?.['08n1'], { usd: 0.8195, basis: 'headline', headlineUsd: 0.8195 }, 'the headline is known and the session not killed: it is the figure');
  assert.deepEqual(by?.['10n1'], { usd: 2.5, basis: 'stop-rule', headlineUsd: null }, 'the headline is not known: the stop-rule figure is taken and named so; the headline is null, not a zero');
  assert.deepEqual(by?.['06c1'], { usd: null, basis: null, headlineUsd: null }, 'no figure of any basis');
  assert.deepEqual(by?.['05c1'], { usd: 3, basis: 'stop-rule', headlineUsd: 2.8 }, 'a killed session takes the stop rule (a lower bound), though its headline is known and is kept apart');
  assert.deepEqual(by?.['07n1'], { usd: 1, basis: 'stop-rule', headlineUsd: 1 }, 'a killed session whose headline equals its stop rule is still the stop rule: the basis is not read from the values');
  assert.deepEqual(by?.['07c1'], { usd: 2, basis: 'headline', headlineUsd: 2 }, 'an ordinary session: the headline');
  assert.deepEqual(Object.keys(by ?? {}), data.sessions.map(s => s.rid).toSorted(), 'every session, in the order of the rids');
});

test('The_cost_of_a_session_in_the_sentence_is_the_value_the_cell_of_CPC_all_summed', async () => {
  const { data } = await costFixture();
  const by = data.spend.cpcAllCostByRid ?? {};
  const cell = (task, stack) => data.figures.primary.all.tasks[task].cells[stack].spendUsd;
  const sum = (task, stack) => { const costs = data.sessions.filter(s => s.task === task && s.stack === stack).map(s => by[s.rid]?.usd); return costs.includes(null) || costs.includes(undefined) ? null : costs.reduce((a, b) => a + b, 0); };
  assert.equal(cell('10', 'node'), 3.5, 'the void 2.5 and its re-run 1');
  assert.equal(sum('10', 'node'), 3.5, 'the recorded values add up to the cell');
  for (const [task, stack] of [['08', 'node'], ['06', 'csharp'], ['05', 'csharp'], ['07', 'csharp']]) assert.equal(sum(task, stack), cell(task, stack), `${task} ${stack}: the recorded values add up to the cell of CPC_all`);
  assert.equal(cell('06', 'csharp'), null, 'a void with no known cost makes the cell not known');
});

test('The_sentence_gives_for_each_void_the_ledger_charge_the_headline_the_cost_CPC_all_adds_and_names_a_stop_rule_figure_as_such', async () => {
  const { text } = await costFixture();
  const section = sectionOf(text, 5);
  const cpcAll = section.slice(section.indexOf('**CPC_all**'), section.indexOf('**success rate**'));
  assert.ok(cpcAll.includes('06c1 ledger charge $1.0000, headline recompute not known (missing), CPC_all adds not known (missing); '), 'an unknown headline reads as missing, with no difference');
  assert.ok(cpcAll.includes('08n1 ledger charge $1.0704, headline recompute $0.8195, difference $0.2509, CPC_all adds $0.8195 (the headline recompute); '), 'the headline: 1.0704 - 0.8195 = 0.2509');
  assert.ok(cpcAll.includes('10n1 ledger charge $2.5000, headline recompute not known (missing), CPC_all adds $2.5000 (the stop-rule figure, which is not a headline recompute).'), 'a stop-rule fallback is not called a headline recompute, and there is no difference');
  assert.equal(/difference \$[^,;.]*, CPC_all adds \$2\.5000/.test(cpcAll), false);
});

test('The_render_refuses_a_data_file_that_lacks_the_cost_of_a_session_CPC_all_summed_naming_the_key', async () => {
  const { render } = await import('../render.mjs');
  const [{ writeFileSync }, path, { tmpDir }] = await Promise.all([import('node:fs'), import('node:path'), import('../../../../spikes/minigit-bench/test/helpers.mjs')]);
  const { data } = await costFixture();
  const ran = change => { const copy = JSON.parse(JSON.stringify(data)); change(copy); const file = path.join(tmpDir('lv2-third-cost'), 'data.json'); writeFileSync(file, JSON.stringify(copy)); return render({ data: file, out: tmpDir('lv2-third-cost-out') }); };
  const whole = ran(d => { delete d.spend.cpcAllCostByRid; });
  assert.equal(whole.exit, 4, whole.lines.join(' | '));
  assert.match(whole.lines.join('\n'), /the data file lacks spend\.cpcAllCostByRid/);
  const one = ran(d => { delete d.spend.cpcAllCostByRid['10n1']; });
  assert.equal(one.exit, 4, one.lines.join(' | '));
  assert.match(one.lines.join('\n'), /the data file lacks spend\.cpcAllCostByRid\.10n1/);
  const typed = ran(d => { d.spend.cpcAllCostByRid['10n1'].usd = 'x'; });
  assert.equal(typed.exit, 4, typed.lines.join(' | '));
  assert.match(typed.lines.join('\n'), /spend\.cpcAllCostByRid\.10n1\.usd as the wrong type/);
});

test('The_schema_check_runs_its_validators_in_order_and_reports_the_first_problem_only', async () => {
  const { schemaProblem } = await import('../render-schema.mjs');
  const { data } = await world();
  const copy = () => JSON.parse(JSON.stringify(data));
  const both = copy();
  delete both.culture;
  both.prediction.sha256 = 5;
  assert.match(schemaProblem(both), /lacks culture/, 'a missing key comes before a prediction that does not match');
  const next = copy();
  next.sessions[0].flags = 'x';
  delete next.spend.cpcAllCostByRid[next.sessions[1].rid];
  assert.match(schemaProblem(next), /sessions\[\]\.flags/, 'an entry of a list comes before a session\'s cost');
  const last = copy();
  delete last.spend.cpcAllCostByRid[last.sessions[1].rid];
  assert.ok(String(schemaProblem(last)).includes(`lacks spend.cpcAllCostByRid.${last.sessions[1].rid}`), 'a session\'s cost is checked');
  assert.equal(schemaProblem(data), null, 'a whole file has none');
});

// ---- the code gate: the charges grouped in one pass, no fixture changed in place, an entry of the counts that is no object is refused

test('The_charge_of_each_session_is_the_sum_of_its_own_charges_in_the_order_of_the_rids_and_foreign_charges_and_events_are_left_out', async () => {
  const { spendOf } = await import('../extract-spend.mjs');
  const map = { sessions: { b2: { kind: 'data', pair: 2 }, a1: { kind: 'data', pair: 1 }, p1: { kind: 'pilot' } } };
  const ledger = [{ rid: 'b2', usd: 0.5 }, { rid: 'p1', usd: 2 }, { rid: 'a1', usd: 0.25 }, { rid: 'b2', usd: 0.25 }, { rid: 'a1', usd: 1, fromSeries: 'other' }, { event: 'note', rid: 'a1', usd: 9 }, { rid: 'zz', usd: 3 }];
  const { chargeByRid } = spendOf({ state: {}, map, ledger, flagged: [] });
  assert.deepEqual(Object.entries(chargeByRid), [['a1', 0.25], ['b2', 0.75], ['p1', 2], ['zz', 3]], 'a1: 0.25 (the foreign charge and the event are not its own); b2: 0.5 + 0.25; sorted by rid');
  assert.deepEqual(Object.keys(spendOf({ state: {}, map, ledger: [...ledger].reverse(), flagged: [] }).chargeByRid), ['a1', 'b2', 'p1', 'zz'], 'the order of the keys does not depend on the order of the ledger');
  assert.deepEqual(spendOf({ state: {}, map, ledger: [], flagged: [] }).chargeByRid, {}, 'an empty ledger holds no charge');
});

test('An_entry_of_the_summary_rows_or_of_the_harness_counts_that_is_not_an_object_is_refused_naming_its_index', async () => {
  await refusedCounts(c => { c.summary.rows[1] = null; }, 'adjudication.counts.summary.rows[1]');
  await refusedCounts(c => { c.summary.rows[2] = 5; }, 'adjudication.counts.summary.rows[2]');
  await refusedCounts(c => { c.harnessByTaskStack[3] = null; }, 'adjudication.counts.harnessByTaskStack[3]');
  await refusedCounts(c => { c.harnessByTaskStack[0] = [1]; }, 'adjudication.counts.harnessByTaskStack[0]');
});
