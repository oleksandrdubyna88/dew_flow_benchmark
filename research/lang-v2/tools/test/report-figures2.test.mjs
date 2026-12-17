// The second reading of the report against the registered analysis contract C (F3.S3, fix/lang-v2-report-blinding-limit; the fix plan's items 1 to 5 and its accepted gate findings G0 to G3): the blinding limit of section 13, the spend lines of C:215-220, the second twin
// spread (G-19) beside the first, the direction words of a ratio that rounds to one, and the five presentation faults. Every expected value is worked out by hand in its test. The pure blocks are called with hand-built data; the report is the render of the fixture series of
// `report-world.mjs`. A module that a branch lacks is loaded inside the test, so its absence is a failing test and not a failing file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultSpecs } from './fixture-record.mjs';
import { rowsOf, sectionOf, spendFixture, world } from './report-world.mjs';

const lineOf = (text, start) => text.split('\n').find(l => l.startsWith(start));

// ---- item 1: the blinding limit

test('Section_13_states_the_default_error_bodies_are_not_masked_and_the_stack_may_be_inferred_as_a_known_limit_of_the_blinding', async () => {
  const { text } = await spendFixture();
  const section = sectionOf(text, 13);
  assert.match(section, /The default HTTP error bodies of Fastify and of ASP\.NET \(ProblemDetails\) are not masked, because they are the response the case judged/);
  assert.match(section, /A judge may therefore infer the stack from such a body\./);
  assert.match(section, /This is a known limit of the blinding\./);
});

// ---- item 2: the spend lines

test('The_A_A_line_holds_the_two_twins_and_the_recorded_A_A_of_the_other_stack_is_on_the_other_line', async () => {
  const { data } = await spendFixture();
  const { lines, sessions, other, recordedTwins, ledgerTotal } = data.spend;
  assert.deepEqual([lines.pilot, lines['A/A'], other, lines.data, lines.void, lines['re-run']], [4, 16, 4, 17, 4, 1], 'pilot 3 + 1; A/A: the twin aa1 of 16 alone; other: the recorded twin rt1 of 4; data 6 x 2 + 5 x 1; void 4; re-run 1');
  assert.deepEqual(sessions['A/A'], ['aa1']);
  assert.deepEqual(sessions.other, ['rt1']);
  assert.deepEqual(recordedTwins, ['rt1'], 'the recorded twins of the other stack are named, so the render can say what the other line holds');
  assert.equal(Object.values(lines).reduce((a, b) => a + b, 0) + other, ledgerTotal, 'the registered lines and the other line add up to the ledger: 4 + 16 + 17 + 4 + 1 + 4 = 46');
  assert.equal(ledgerTotal, 46);
});

test('The_spend_block_names_the_five_registered_lines_and_an_other_line_only_when_the_other_line_holds_a_session', async () => {
  const { text } = await spendFixture();
  const section = sectionOf(text, 11);
  assert.match(section, /The spend is shown on 5 lines: pilot, A\/A, data, void, re-run, and an `other` line for the recorded A\/A of the other stack, so that the lines add up to the ledger\./);
  assert.deepEqual(rowsOf(section, 'other'), ['| other | 1 | $4.0000 | $4.0000 |'], 'one session, 4 usd, and 4 without the flagged pairs (rt1 is no data slot)');
  assert.equal(/A\/A line holds the twins, the recorded A\/A of the other stack included/.test(section), false, 'the prose no longer puts the recorded twins on the A/A line');
  assert.match(section, /The A\/A line holds the two twins of the A\/A\./);
  const none = (await world()).text;
  assert.equal(sectionOf(none, 11).includes('`other`'), false, 'no session on the other line: no clause');
  assert.deepEqual(rowsOf(sectionOf(none, 11), 'other'), [], 'and no row');
  assert.match(sectionOf(none, 11), /The spend is shown on 5 lines: pilot, A\/A, data, void, re-run\.\n/);
});

const ZERO = { pilot: 0, 'A/A': 0, data: 0, void: 0, 're-run': 0 };
const spendData = ({ other, recordedTwins }) => ({ spend: { lines: ZERO, sessions: { pilot: [], 'A/A': [], data: [], void: [], 're-run': [], other }, other: 2.5, ledgerTotal: 2.5, recordedTwins, withoutFlagged: { lines: ZERO, other: 1.5, ledgerTotal: 1.5 } } });

test('The_other_line_is_described_from_its_sessions_the_recorded_A_A_when_all_are_its_twins_else_sessions_no_registered_line_names', async () => {
  const { spend } = await import('../render-audit.mjs');
  const twins = spend(spendData({ other: ['t1', 't2'], recordedTwins: ['t1', 't2', 't3'] }));
  assert.match(twins, /, and an `other` line for the recorded A\/A of the other stack, so that the lines add up to the ledger\./);
  assert.ok(twins.includes('| other | 2 | $2.5000 | $1.5000 |'));
  const stray = spend(spendData({ other: ['t1', 'z9'], recordedTwins: ['t1'] }));
  assert.match(stray, /, and an `other` line for sessions no registered line names, so that the lines add up to the ledger\./);
  const empty = spend(spendData({ other: [], recordedTwins: ['t1'] }));
  assert.equal(empty.includes('other'), false, 'an empty other bucket: no clause, no row');
});

// ---- item 3: the second twin spread

const G19 = 'node: a ac304d: wall 7.1 min, $1.3708, output 31644 tokens, unattributed 7.3 %; b 14c363: wall 7.8 min, $1.3844, output 34070 tokens, unattributed 3.1 %; spread wall 1.10x, cost 1.01x, output 1.08x, unattributed 2.39x'
  + ' | csharp: a 200deb: wall 6.8 min, $1.5039, output 34992 tokens, unattributed 0.2 %; b 989d1b: wall 9.0 min, $1.8313, output 44106 tokens, unattributed 0.2 %; spread wall 1.32x, cost 1.22x, output 1.26x, unattributed 1.32x';
const RATIOS = { costRatio: 1.25, wallRatio: 1.1, modelApiRatio: 1.5, activeMinusModelApiRatio: 2, heldoutPercentDiff: 0, heldoutDefectsDiff: 0 };
const twinData = g19 => ({ pilot: { twinSpread: { g9: { pair: 'a against b', ratios: RATIOS }, g19 } } });
const SECOND = 'Second twin spread, a reference (n = 1, never a threshold; G-9 is the registered one)';

test('The_G_19_spread_of_each_stack_stands_beside_the_G_9_ratios_of_cost_and_wall_both_labelled_as_references', async () => {
  const { twinReference } = await import('../render-twin.mjs');
  const cost = twinReference(twinData(G19), 'cpc');
  assert.equal(cost, `Twin spread, a reference (n = 1, never a threshold): G-9 cost ratio 1.25 (a against b). ${SECOND}: G-19 cost spread of the A/A twins, C# 1.22x, TS 1.01x.`);
  assert.equal(twinReference(twinData(G19), 'cpcAll').endsWith('G-19 cost spread of the A/A twins, C# 1.22x, TS 1.01x.'), true, 'CPC_all: the same cost spread');
  assert.equal(twinReference(twinData(G19), 'wallMs').endsWith(`${SECOND}: G-19 wall spread of the A/A twins, C# 1.32x, TS 1.10x.`), true, 'wall: the wall spread of each stack');
  assert.equal(twinReference(twinData(G19), 'modelApiMs').includes('G-19'), false, 'G-19 holds no model_api spread');
});

test('A_G_19_that_is_absent_or_incomplete_is_shown_as_not_recorded_with_no_NaN_and_no_throw', async () => {
  const { twinReference, twinSummary } = await import('../render-twin.mjs');
  const absent = twinReference(twinData(null), 'cpc');
  assert.ok(absent.endsWith(`${SECOND}: G-19: not recorded.`), absent);
  const missing = twinReference(twinData(`recorded as missing: the recorded A/A (csharp) has no session; ${G19.split(' | ')[0]}`), 'cpc');
  assert.ok(missing.endsWith('G-19 cost spread of the A/A twins, C# not recorded, TS 1.01x.'), missing);
  const dash = twinReference(twinData('node: a x: wall —; b y: wall —; spread wall —, cost —, output —, unattributed — | csharp: a no session; recorded as missing: twin a'), 'wallMs');
  assert.ok(dash.endsWith('G-19: not recorded.'), dash);
  for (const text of [absent, missing, dash, twinSummary(twinData(null)), twinReference(twinData(null), 'tokens:M:output')]) assert.equal(/NaN|undefined|null/.test(text), false, text);
  assert.ok(twinReference(twinData(null), 'tokens:M:output').endsWith('G-9 holds no ratio of the tokens; G-19: not recorded.'));
  assert.ok(twinSummary(twinData(G19)).includes('G-19 cost spread of the A/A twins, C# 1.22x, TS 1.01x; G-19 wall spread of the A/A twins, C# 1.32x, TS 1.10x.'));
});

test('Section_4_and_section_5_hold_the_G_19_sentence_beside_the_prediction_and_the_ratios', async () => {
  const { text } = await spendFixture();
  assert.match(sectionOf(text, 4), /G-19 wall spread of the A\/A twins, C# not recorded, TS 1\.10x\./, 'the fixture row G-19 holds a node wall spread alone');
  assert.match(sectionOf(text, 4), /G-19: not recorded\./, 'and no cost spread: said, never left out');
  assert.match(sectionOf(text, 5), /Second twin spread, a reference \(n = 1, never a threshold; G-9 is the registered one\)/);
});

// ---- item 4: a ratio that rounds to one

const task = (cpc, wallMs) => ({ outcomes: { cpc: { case: 'defined', value: cpc }, wallMs: { case: 'defined', value: wallMs } } });
const figOf = ({ cpc05 = 0.8, wall05 = 0.8 } = {}) => ({
  tasks: { '05': task(cpc05, wall05), '07': task(0.8, 0.8), 10: task(0.8, 0.8), '04': task(0.8, 0.8), '06': task(0.8, 0.8), '08': task(0.8, 0.8) },
  perKind: { daemon: { cpc: { median: 0.8 } }, web: { cpc: { median: 0.8 } } }, overall: { cpc: { k: 6, n: 6, median: 0.8, higher: 0 } },
});
const wallLine = async wall05 => (await import('../render-prediction.mjs')).judgeLines(figOf({ wall05 }))[4].observation;
const cpcLine = async cpc05 => (await import('../render-prediction.mjs')).judgeLines(figOf({ cpc05 }))[1].observation;
const REST = '07 0.80, 10 0.80; web 04 0.80, 06 0.80, 08 0.80';

test('A_wall_ratio_that_rounds_to_one_but_is_not_one_carries_the_direction_word_from_the_unrounded_value', async () => {
  assert.equal(await wallLine(419.7 / 419.3), `median wall ratios C#/TS, daemon 05 1.00 (C# longer), ${REST}`, '419.7 over 419.3 is 1.00095: above one, printed 1.00');
  assert.equal(await wallLine(419.3 / 419.7), `median wall ratios C#/TS, daemon 05 1.00 (C# shorter), ${REST}`, '419.3 over 419.7 is 0.99905: below one, printed 1.00');
  assert.equal(await wallLine(419.5 / 419.5), `median wall ratios C#/TS, daemon 05 1.00, ${REST}`, 'exactly one is neither: no word');
});

test('A_cost_ratio_that_rounds_to_one_but_is_not_one_says_higher_or_cheaper_and_a_ratio_that_rounds_to_another_value_says_nothing', async () => {
  assert.equal(await cpcLine(1.0004), 'CPC ratios C#/TS 05 1.00 (C# higher), 07 0.80, 10 0.80; C# higher in 1 of 3 defined; median 0.80');
  assert.equal(await cpcLine(0.9996), 'CPC ratios C#/TS 05 1.00 (C# cheaper), 07 0.80, 10 0.80; C# higher in 0 of 3 defined; median 0.80');
  assert.equal(await cpcLine(1.2), 'CPC ratios C#/TS 05 1.20, 07 0.80, 10 0.80; C# higher in 1 of 3 defined; median 0.80', 'a ratio that is plainly not one needs no word');
});

// ---- item 5: five presentation faults

const TIME_LABELS = ['wall', 'model_api', 'active − model_api'];

test('The_headings_of_the_time_tables_say_the_unit_is_seconds_and_no_other_heading_does', async () => {
  const { text } = await spendFixture();
  const section = sectionOf(text, 5);
  for (const label of TIME_LABELS) assert.match(lineOf(section, `**${label}** (`), /in seconds/, `${label}: the heading names the unit`);
  for (const label of ['CPC', 'CPC_all', 'success rate']) assert.equal(lineOf(section, `**${label}** (`).includes('seconds'), false, `${label} is no time`);
});

/** The header rows of every table of a text: the line before a separator line `|---|...`. */
const headersOf = text => { const lines = text.split('\n'); return lines.flatMap((l, i) => (/^\|(---\|)+$/.test(lines[i + 1] ?? '') ? [l] : [])); };
const cellsOf = line => line.slice(1, -1).split(' | ').map(c => c.replace(/^ | $/g, ''));

test('Every_column_of_every_table_of_the_report_has_a_named_header', async () => {
  const { text } = await spendFixture();
  const headers = headersOf(text);
  assert.ok(headers.some(h => h.startsWith('| Pair | Task |')) && headers.some(h => h.startsWith('| Session | Task |')), 'the scan sees the two quiet-flag tables');
  assert.deepEqual(headers.filter(h => cellsOf(h).some(c => c.trim() === '')), [], 'no header cell is empty');
});

const FLAGGED = defaultSpecs(({ slot, stack }) => {
  if (slot !== 1) return {};
  return stack === 'csharp' ? { flags: ['scored under load'] } : { flags: ['harness core contended'], runFlags: ['harness core contended'] };
});

test('The_flags_of_a_pair_are_the_union_of_its_sessions_flags_each_once_and_a_pair_with_none_says_none', async () => {
  const { text, data } = await world({ specs: FLAGGED });
  assert.deepEqual(data.pairs.find(p => p.slot === 1).flags, ['harness core contended'], 'the pair record holds the run flags alone');
  assert.ok(text.includes('| pair 1 | 05 | harness core contended; scored under load | paired |'), 'the run flag once and the session flag the pair record lacks');
  assert.ok(text.includes('| pair 2 | 07 | none | paired |'), 'no flag on either session: none');
});

test('The_head_of_the_report_names_the_registered_sources_it_quotes_and_not_the_parent_plan_alone', async () => {
  const { text } = await spendFixture();
  const head = text.split('\n\n')[1];
  assert.match(head, /every quotation is the text of a registered source/);
  assert.match(head, /the parent plan, read at the commit the pre-registration quoted/);
  assert.match(head, /a file that the pre-registration registered/);
  assert.equal(head.includes("every quotation is the parent plan's text"), false);
});
