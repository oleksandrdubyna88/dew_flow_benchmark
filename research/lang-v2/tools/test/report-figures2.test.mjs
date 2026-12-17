// The second reading of the report against the registered analysis contract C (F3.S3, fix/lang-v2-report-blinding-limit; the fix plan's items 1 to 5 and its accepted gate findings G0 to G3): the blinding limit of section 13, the spend lines of C:215-220, the second twin
// spread (G-19) beside the first, the direction words of a ratio that rounds to one, and the five presentation faults. Every expected value is worked out by hand in its test. The pure blocks are called with hand-built data; the report is the render of the fixture series of
// `report-world.mjs`. A module that a branch lacks is loaded inside the test, so its absence is a failing test and not a failing file.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { extract } from '../extract.mjs';
import { render } from '../render.mjs';
import { G19_OBSERVED, G9_OBSERVED, defaultSpecs, recordFixture } from './fixture-record.mjs';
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
  assert.match(section, /The spend is shown on the contract's five spend lines: pilot, A\/A, data, void, re-run, and an `other` line for the recorded A\/A of the other stack, so that the lines add up to the ledger\./);
  assert.deepEqual(rowsOf(section, 'other'), ['| other | 1 | $4.0000 | $4.0000 |'], 'one session, 4 usd, and 4 without the flagged pairs (rt1 is no data slot)');
  assert.equal(/A\/A line holds the twins, the recorded A\/A of the other stack included/.test(section), false, 'the prose no longer puts the recorded twins on the A/A line');
  assert.match(section, /The A\/A line holds the two twins of the A\/A\./);
  const none = (await world()).text;
  assert.equal(sectionOf(none, 11).includes('`other`'), false, 'no session on the other line: no clause');
  assert.deepEqual(rowsOf(sectionOf(none, 11), 'other'), [], 'and no row');
  assert.match(sectionOf(none, 11), /The spend is shown on the contract's five spend lines: pilot, A\/A, data, void, re-run\.\n/);
});

test('A_report_with_no_session_on_the_other_line_does_not_mention_an_other_line_anywhere', async () => {
  const { text, data } = await world();
  assert.deepEqual(data.spend.sessions.other, [], 'the default series has no session on the other line');
  assert.equal(/\bother\b/i.test(sectionOf(text, 11)), false, 'neither the block nor the template prose of the spend names an other line');
  assert.equal(/an other line/.test(text), false, 'and no other section does');
  assert.match((await spendFixture()).text, /and an `other` line for the recorded A\/A of the other stack/, 'with a session on it the block names it');
});

const ZERO = { pilot: 0, 'A/A': 0, data: 0, void: 0, 're-run': 0 };
const spendData = ({ other, recordedTwins, otherEntry = null }) => ({ sessions: [], spend: { lines: ZERO, chargeByRid: {}, otherEntry, sessions: { pilot: [], 'A/A': [], data: [], void: [], 're-run': [], other }, other: 2.5, ledgerTotal: 2.5, recordedTwins, withoutFlagged: { lines: ZERO, other: 1.5, ledgerTotal: 1.5 } } });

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

const RATIOS = { costRatio: 1.25, wallRatio: 1.1, modelApiRatio: 1.5, activeMinusModelApiRatio: 2, heldoutPercentDiff: 0, heldoutDefectsDiff: 0 };
const twinData = g19 => ({ pilot: { twinSpread: { g9: { pair: 'a against b', ratios: RATIOS }, g19 } } });
const SECOND = 'Second twin spread, a reference (n = 1, never a threshold; G-9 is the registered one)';
/** The spread of G-19's row as the extraction reads it (hand-written from `G19_OBSERVED`: C# wall 1.32x and cost 1.22x, TS wall 1.10x and cost 1.01x). */
const spreadOf = perStack => ({ perStack, text: G19_OBSERVED });
const BOTH = spreadOf({ csharp: { wall: 1.32, cost: 1.22 }, node: { wall: 1.1, cost: 1.01 } });
const NOT_RUN = { wall: null, cost: null };

test('The_G_19_spread_of_each_stack_stands_beside_the_G_9_ratios_of_cost_and_wall_both_labelled_as_references', async () => {
  const { twinReference } = await import('../render-twin.mjs');
  const cost = twinReference(twinData(BOTH), 'cpc');
  assert.equal(cost, `Twin spread, a reference (n = 1, never a threshold): G-9 cost ratio 1.25 (a against b). ${SECOND}: G-19 cost spread of the A/A twins, C# 1.22x, TS 1.01x.`);
  assert.equal(twinReference(twinData(BOTH), 'cpcAll').endsWith('G-19 cost spread of the A/A twins, C# 1.22x, TS 1.01x.'), true, 'CPC_all: the same cost spread');
  assert.equal(twinReference(twinData(BOTH), 'wallMs').endsWith(`${SECOND}: G-19 wall spread of the A/A twins, C# 1.32x, TS 1.10x.`), true, 'wall: the wall spread of each stack');
  assert.equal(twinReference(twinData(BOTH), 'modelApiMs').includes('G-19'), false, 'G-19 holds no model_api spread');
});

test('A_G_19_that_was_not_run_or_has_a_twin_recorded_as_missing_is_shown_as_not_recorded_with_no_NaN_and_no_throw', async () => {
  const { twinReference, twinSummary } = await import('../render-twin.mjs');
  const absent = twinReference(twinData(null), 'cpc');
  assert.ok(absent.endsWith(`${SECOND}: G-19: not recorded.`), absent);
  const missing = twinReference(twinData(spreadOf({ csharp: NOT_RUN, node: { wall: 1.1, cost: 1.01 } })), 'cpc');
  assert.ok(missing.endsWith('G-19 cost spread of the A/A twins, C# not recorded, TS 1.01x.'), missing);
  const dash = twinReference(twinData(spreadOf({ csharp: NOT_RUN, node: { wall: null, cost: 1.01 } })), 'wallMs');
  assert.ok(dash.endsWith('G-19: not recorded.'), dash);
  for (const text of [absent, missing, dash, twinSummary(twinData(null)), twinReference(twinData(null), 'tokens:M:output')]) assert.equal(/NaN|undefined|null/.test(text), false, text);
  assert.ok(twinReference(twinData(null), 'tokens:M:output').endsWith('G-9 holds no ratio of the tokens; G-19: not recorded.'));
  assert.ok(twinReference(twinData(BOTH), 'tokens:M:output').endsWith(`G-9 holds no ratio of the tokens; G-19: ${G19_OBSERVED}.`), 'the tokens line prints the row as it stands');
  assert.ok(twinSummary(twinData(BOTH)).includes('G-19 cost spread of the A/A twins, C# 1.22x, TS 1.01x; G-19 wall spread of the A/A twins, C# 1.32x, TS 1.10x.'));
});

test('Section_4_and_section_5_hold_the_G_19_sentence_beside_the_prediction_and_the_ratios', async () => {
  const { text } = await spendFixture();
  assert.match(sectionOf(text, 4), /G-19 wall spread of the A\/A twins, C# 1\.32x, TS 1\.10x\./);
  assert.match(sectionOf(text, 4), /G-19 cost spread of the A\/A twins, C# 1\.22x, TS 1\.01x\./);
  assert.match(sectionOf(text, 5), /Second twin spread, a reference \(n = 1, never a threshold; G-9 is the registered one\)/);
});

const GO = observed => [{ id: 'G-1', verdict: 'holds' }, { id: 'G-9', verdict: 'recorded', observed: G9_OBSERVED }, ...(observed === undefined ? [] : [{ id: 'G-19', verdict: 'recorded', observed }])];
const twinSpreadOfRow = async observed => JSON.parse(readFileSync((await world({ rules: GO(observed) })).dataFile, 'utf8')).pilot.twinSpread.g19;
const NODE = G19_OBSERVED.split(' | ')[0];

test('The_extraction_reads_the_wall_and_cost_spread_of_each_stack_of_row_G_19_into_numbers', async () => {
  assert.deepEqual(await twinSpreadOfRow(G19_OBSERVED), BOTH, 'the row as written: the numbers worked out by hand, and the text as it stands');
  const noSession = await twinSpreadOfRow(`recorded as missing: the recorded A/A (csharp) has no session; ${NODE}`);
  assert.deepEqual(noSession.perStack, { csharp: NOT_RUN, node: { wall: 1.1, cost: 1.01 } }, 'the row says the recorded A/A has no session: not recorded, not zero');
  const twinGone = await twinSpreadOfRow(`${NODE} | csharp: a 200deb: wall 6.8 min; b no session; recorded as missing: twin b`);
  assert.deepEqual(twinGone.perStack.csharp, NOT_RUN, 'a twin recorded as missing');
  const dash = await twinSpreadOfRow(NODE.replace('wall 1.10x', 'wall —') + ' | csharp: a x: wall —; recorded as missing: twin a');
  assert.deepEqual(dash.perStack, { csharp: NOT_RUN, node: { wall: null, cost: 1.01 } }, 'a spread the row shows as a dash is null');
});

test('A_row_G_19_that_is_present_and_does_not_read_is_a_refusal_naming_the_row_and_an_absent_row_is_not_recorded', async () => {
  for (const observed of ['garbage', NODE, `${NODE} | csharp: a x: wall 6.8 min`, G19_OBSERVED.replace('spread wall 1.10x, cost 1.01x', 'spread wall 1.10x, price 1.01x'), 5, null]) {
    const f = await recordFixture({ rules: GO(observed) });
    const r = await extract(f.options);
    assert.equal(r.exit, 4, `${JSON.stringify(observed)}: ${r.lines.join(' | ')}`);
    assert.match(r.lines.join('\n'), /row G-19 of the GO table is present and cannot be read/);
  }
  assert.equal(await twinSpreadOfRow(undefined), null, 'no row G-19: the recorded A/A was not run');
  const { text } = await world({ rules: GO(undefined) });
  assert.match(sectionOf(text, 4), /Second twin spread, a reference \(n = 1, never a threshold; G-9 is the registered one\): G-19: not recorded\./);
});

const refused = async (change, word) => {
  const { data } = await spendFixture();
  const copy = JSON.parse(JSON.stringify(data));
  change(copy.pilot.twinSpread);
  const file = path.join(tmpDir('lv2-figures2-schema'), 'data.json');
  writeFileSync(file, JSON.stringify(copy));
  const r = render({ data: file, out: tmpDir('lv2-figures2-schema-out') });
  assert.equal(r.exit, 4, r.lines.join(' | '));
  assert.match(r.lines.join('\n'), word);
};

test('The_render_refuses_a_G_19_of_the_wrong_shape_naming_the_field', async () => {
  await refused(t => { t.g19 = 'node: a x'; }, /pilot\.twinSpread\.g19 as the wrong type/);
  await refused(t => { delete t.g19.perStack.csharp; }, /lacks pilot\.twinSpread\.g19\.perStack\.csharp/);
  await refused(t => { t.g19.perStack.node.wall = '1.1'; }, /pilot\.twinSpread\.g19\.perStack\.node\.wall as the wrong type/);
  await refused(t => { delete t.g19.perStack.node.cost; }, /lacks pilot\.twinSpread\.g19\.perStack\.node\.cost/);
  await refused(t => { delete t.g19.text; }, /lacks pilot\.twinSpread\.g19\.text/);
});

// ---- item 4: a ratio that rounds to one

/** The two stacks' unrounded values behind a ratio (the TS value is 1, so the C# value is the ratio) and the attempts each median leaves out. */
const sidesOf = ratio => ({ csharp: { missing: 0, value: ratio }, node: { missing: 0, value: 1 } });
const task = (cpc, wallMs) => ({ outcomes: { cpc: { case: 'defined', value: cpc, ...sidesOf(cpc) }, wallMs: { case: 'defined', value: wallMs, ...sidesOf(wallMs) } } });
const figOf = ({ cpc05 = 0.8, wall05 = 0.8 } = {}) => ({
  tasks: { '05': task(cpc05, wall05), '07': task(0.8, 0.8), 10: task(0.8, 0.8), '04': task(0.8, 0.8), '06': task(0.8, 0.8), '08': task(0.8, 0.8) },
  perKind: { daemon: { cpc: { median: 0.8 } }, web: { cpc: { median: 0.8 } } }, overall: { cpc: { k: 6, n: 6, median: 0.8, higher: 0 } },
});
const wallLine = async wall05 => (await import('../render-prediction.mjs')).judgeLines(figOf({ wall05 }))[4].observation;
const cpcLine = async cpc05 => (await import('../render-prediction.mjs')).judgeLines(figOf({ cpc05 }))[1].observation;
const NONE = '(missing C# 0, TS 0)';
const REST = `07 0.80 ${NONE}, 10 0.80 ${NONE}; web 04 0.80 ${NONE}, 06 0.80 ${NONE}, 08 0.80 ${NONE}`;

test('A_wall_ratio_that_rounds_to_one_but_is_not_one_carries_the_direction_word_from_the_unrounded_value', async () => {
  assert.equal(await wallLine(419.7 / 419.3), `median wall ratios C#/TS, daemon 05 1.00 (C# longer; missing C# 0, TS 0), ${REST}`, '419.7 over 419.3 is 1.00095: above one, printed 1.00');
  assert.equal(await wallLine(419.3 / 419.7), `median wall ratios C#/TS, daemon 05 1.00 (C# shorter; missing C# 0, TS 0), ${REST}`, '419.3 over 419.7 is 0.99905: below one, printed 1.00');
  assert.equal(await wallLine(419.5 / 419.5), `median wall ratios C#/TS, daemon 05 1.00 ${NONE}, ${REST}`, 'exactly one is neither: no word');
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

test('The_flags_of_a_pair_are_those_of_its_sessions_each_with_its_session_and_a_pair_with_none_says_none', async () => {
  const { text, data } = await world({ specs: FLAGGED });
  assert.deepEqual(data.pairs.find(p => p.slot === 1).flags, ['harness core contended'], 'the pair record holds the run flags alone');
  assert.ok(text.includes('| pair 1 | 05 | 05c1: scored under load; 05n1: harness core contended | paired |'), 'each flag with the session that carries it: the run flag of TS once and the session flag of C# the pair record lacks');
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
