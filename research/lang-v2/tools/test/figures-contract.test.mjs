// The figures as the registered analysis contract says (fix/lang-v2-report-figures-contract; plan G2 and G5; items 1, 2, 5, 10, 11 and the per-measure undefined cases of C:159-163). Pure: rows are values, no series, no file. Every expected number is a constant worked out by hand in
// the test, never computed by the code under test. New modules are loaded inside the test, so a module that does not exist is a failing test and not a failing file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { cellFigures } from '../cell-figures.mjs';
import { figuresOfReadings } from '../extract-figures.mjs';
import { figuresOf } from '../record-figures.mjs';
import { ratioOutcome, summarise } from '../summary.mjs';

const leaf = value => ({ known: true, value });
const unknownLeaf = { known: false, why: 'not captured' };
const TOKENS = { M: { input: 10, output: 20, cacheRead: 30, cacheWrite: 40 } };
/** The part of a session record the figures read; a wall of `null` is not known. */
const rec = ({ usd = 1, cls = 'completed', data = true, wall = 100, api = 60, active = 40, tokens = TOKENS, headline = true } = {}) => ({
  class: cls, data,
  cost: { headlineUsd: headline ? leaf({ usd, exact: true, basis: 'test' }) : unknownLeaf, stopRuleUsd: headline ? leaf(usd) : unknownLeaf, tokens: tokens === null ? unknownLeaf : leaf(tokens) },
  time: { wallMs: wall === null ? unknownLeaf : leaf(wall), modelApiMs: leaf(api), activeMinusModelApiMs: leaf(active) },
});
let n = 0;
const row = ({ task = '04', stack = 'csharp', accepted = false, data = true, ...over } = {}) => ({ entry: { rid: `r${n++}`, task, stack, attempt: 1, kind: 'data', pair: 1, data }, record: rec({ data, ...over }), verdict: accepted ? 'accepted' : 'rejected', accepted });
const acceptedOf = r => r.accepted;
const cell = (rows, models = ['M']) => cellFigures({ rows, acceptedOf, models });
const outcome = ({ csharp, node, measure, models = ['M'] }) => ratioOutcome({ csharp: cell(csharp, models), node: cell(node, models), measure });
const walls = (list, extra = {}) => list.map(wall => row({ wall, accepted: true, ...extra }));

test('A_secondary_measure_is_the_median_over_the_data_attempts_and_not_a_sum_per_accepted_attempt', () => {
  const c = cell([row({ wall: 1, accepted: true }), row({ wall: 2 }), row({ wall: 100 })]);
  assert.equal(c.figures.wallMs.value, 2, 'the median of 1, 2 and 100 (a sum per accepted attempt would give 103)');
  assert.equal(c.figures.wallMs.missing, 0);
  assert.equal(cell([row({ wall: 1 }), row({ wall: 2 }), row({ wall: 3 }), row({ wall: 10 })]).figures.wallMs.value, 2.5, 'an even count: the mean of the two middle values, 2 and 3');
  assert.equal(c.figures.modelApiMs.value, 60, 'the same rule for model_api');
  assert.equal(c.figures.activeMinusModelApiMs.value, 40, 'and for active minus model_api');
});

test('A_void_attempt_enters_no_secondary_measure_and_an_unknown_value_is_left_out_and_counted', () => {
  const c = cell([row({ wall: 1 }), row({ wall: 2 }), row({ wall: 1000, data: false, cls: 'void: harness' })]);
  assert.equal(c.figures.wallMs.value, 1.5, 'the void\'s wall is not in the median of 1 and 2');
  const left = cell([row({ wall: 1 }), row({ wall: 2 }), row({ wall: null })]);
  assert.deepEqual([left.figures.wallMs.value, left.figures.wallMs.missing], [1.5, 1], 'an unknown wall is left out of the median and counted, never read as 0');
  const none = cell([row({ wall: null }), row({ wall: null }), row({ wall: null })]);
  assert.deepEqual([none.figures.wallMs.value, none.figures.wallMs.missing], [null, 3], 'no known value: no figure and the count of the attempts left out');
  assert.ok(String(none.figures.wallMs.unknownWhy).length > 0, 'and a reason');
});

test('A_secondary_measure_is_defined_for_a_stack_with_no_accepted_attempt_and_its_ratio_is_defined', () => {
  const csharp = walls([10, 20, 30]);
  const node = [5, 10, 15].map(wall => row({ wall }));
  const wall = outcome({ csharp, node, measure: 'wallMs' });
  assert.deepEqual([wall.case, wall.value], ['defined', 2], 'the median wall 20 over 10: the ratio exists although the TS stack has no correct solution');
  assert.equal(outcome({ csharp, node, measure: 'cpc' }).case, 'ts-none', 'while the cost per correct solution keeps the cases of the pre-registration\'s first section');
  const rate = outcome({ csharp, node, measure: 'successRate' });
  assert.equal(rate.case, 'ts-zero', 'a TS success rate of 0 is a known value, and the ratio over it is undefined');
});

test('A_ratio_is_undefined_when_the_TS_value_is_0_or_a_stack_has_no_known_value_and_the_line_counts_each', () => {
  const zero = outcome({ csharp: walls([10, 20, 30]), node: walls([0, 0, 0]), measure: 'wallMs' });
  assert.deepEqual([zero.case, zero.value], ['ts-zero', null], 'a TypeScript median of 0');
  const unknown = outcome({ csharp: walls([10, 20, 30]), node: walls([null, null]), measure: 'wallMs' });
  assert.deepEqual([unknown.case, unknown.value], ['unknown', null], 'no known TS value');
  const s = summarise([zero, unknown, { case: 'defined', value: 2 }].map((o, i) => ({ ...o, task: `t${i}` })));
  assert.deepEqual([s.k, s.n, s.undefinedCases.tsZero, s.undefinedCases.unknown], [1, 3, 1, 1], 'the line of undefined outcomes counts the TS-zero and the no-known-value cases apart');
});

test('Tokens_are_a_measure_of_their_own_for_each_model_and_kind_and_no_sum_over_models_or_kinds_exists', () => {
  const a1 = { M: { input: 10, output: 1, cacheRead: 100, cacheWrite: 5 }, N: { input: 7, output: 2, cacheRead: 3, cacheWrite: 4 } };
  const a2 = { M: { input: 30, output: 3, cacheRead: 300, cacheWrite: 15 } };
  const c = cell([row({ tokens: a1, accepted: true }), row({ tokens: a2 })], ['M', 'N']);
  assert.equal(c.figures['tokens:M:input'].value, 20, 'the median of 10 and 30');
  assert.equal(c.figures['tokens:M:cacheRead'].value, 200, 'the median of 100 and 300');
  assert.deepEqual([c.figures['tokens:N:input'].value, c.figures['tokens:N:input'].missing], [7, 1], 'model N was not used by the second attempt: that attempt is left out of N\'s measure and counted as missing, never read as 0');
  assert.equal(c.figures['tokens:M:input'].missing, 0);
  assert.equal(Object.hasOwn(c.figures, 'tokens'), false, 'no summed token measure');
  assert.deepEqual(Object.keys(c.figures).filter(k => k.startsWith('tokens:')).length, 8, 'two models times four kinds');
});

test('A_kind_a_model_entry_lacks_and_a_record_whose_tokens_are_unknown_are_missing_and_never_zero', () => {
  const part = cell([row({ tokens: { M: { input: 5 } } }), row({ tokens: { M: { input: 9, output: 4, cacheRead: 1, cacheWrite: 1 } } }), row({ tokens: null })]);
  assert.deepEqual([part.figures['tokens:M:input'].value, part.figures['tokens:M:input'].missing], [7, 1], 'input: 5 and 9, the record with unknown tokens left out');
  assert.deepEqual([part.figures['tokens:M:output'].value, part.figures['tokens:M:output'].missing], [4, 2], 'output: the entry without the field and the unknown record are both missing');
});

test('The_models_are_the_sorted_union_over_the_data_attempts_and_a_void_adds_none', async () => {
  const { tokenModelsOf } = await import('../cell-figures.mjs');
  const rows = [row({ tokens: { b: TOKENS.M } }), row({ tokens: { a: TOKENS.M, b: TOKENS.M } }), row({ tokens: { z: TOKENS.M }, data: false, cls: 'void: harness' }), row({ tokens: null })];
  assert.deepEqual(tokenModelsOf(rows), ['a', 'b']);
});

test('The_cost_figures_count_the_attempts_whose_cost_is_not_known_and_keep_the_unknown_sum', () => {
  const c = cell([row({ usd: 2, accepted: true }), row({ headline: false })]);
  assert.equal(c.figures.cpc.value, null, 'one unknown cost makes the sum unknown (the harness\'s own rule)');
  assert.equal(c.figures.cpc.missing, 1, 'and the count of the attempts whose cost is not known is there');
  assert.ok(String(c.figures.cpc.unknownWhy).length > 0);
  assert.equal(cell([row({ usd: 2, accepted: true })]).figures.cpc.missing, 0);
});

test('The_figures_over_the_tasks_carry_the_token_measures_of_the_models_and_no_summed_tokens_measure', () => {
  const rows = ['04', '05'].flatMap(task => [row({ task, stack: 'csharp', wall: 10, accepted: true }), row({ task, stack: 'node', wall: 20, accepted: true })]);
  const { overall, tasks } = figuresOf({ rows, tasks: ['04', '05'], kinds: { x: ['04', '05'] }, acceptedOf, models: ['M'] });
  assert.deepEqual(Object.keys(overall).sort(), ['activeMinusModelApiMs', 'cpc', 'cpcAll', 'modelApiMs', 'successRate', 'tokens:M:cacheRead', 'tokens:M:cacheWrite', 'tokens:M:input', 'tokens:M:output', 'wallMs']);
  assert.equal(overall.wallMs.median, 0.5, 'the ratio of the medians 10 over 20, on both tasks');
  assert.equal(tasks['04'].outcomes['tokens:M:input'].value, 1, 'the same tokens on both stacks');
});

// ---- the prediction beside the observation (item 5) -----------------------------------------------------------------------------------------------------------------------------------------------------

/** The figures of one reading, from per-task ratios by hand: `cpc` and `wall` map a task to a ratio (null: undefined). */
function figures({ cpc, wall }) {
  const kinds = { daemon: ['05', '07', '10'], web: ['04', '06', '08'] };
  const sidesOf = ratio => ({ csharp: { missing: 0, value: ratio }, node: { missing: 0, value: 1 } });
  const outcomeOf = ratio => (ratio === null ? { case: 'ts-none', value: null, ...sidesOf(null) } : { case: 'defined', value: ratio, ...sidesOf(ratio) });
  const tasks = Object.fromEntries(Object.values(kinds).flat().map(t => [t, { outcomes: { cpc: outcomeOf(cpc[t]), wallMs: outcomeOf(wall[t]) } }]));
  const summary = (list, measure) => summarise(list.map(t => ({ ...tasks[t].outcomes[measure], task: t })));
  const perKind = Object.fromEntries(Object.entries(kinds).map(([k, list]) => [k, { cpc: summary(list, 'cpc'), wallMs: summary(list, 'wallMs') }]));
  return { tasks, overall: { cpc: summary(Object.values(kinds).flat(), 'cpc'), wallMs: summary(Object.values(kinds).flat(), 'wallMs') }, perKind };
}
const R = (daemon, web) => ({ 5: daemon[0], 7: daemon[1], 10: daemon[2], 4: web[0], 6: web[1], 8: web[2] });
const byTask = r => ({ '05': r[5], '07': r[7], 10: r[10], '04': r[4], '06': r[6], '08': r[8] });
const judge = async ({ cpc, wall }) => (await import('../render-prediction.mjs')).judgeLines(figures({ cpc: byTask(cpc), wall: byTask(wall) })).map(l => l.contradicted);
const GOOD_WALL = R([0.9, 0.8, 0.7], [0.9, 1.1, 0.8]);

test('A_series_that_matches_every_line_of_the_prediction_contradicts_none', async () => {
  const cpc = R([0.5, 0.6, 0.7], [1.2, 1.3, 0.8]);
  assert.deepEqual(await judge({ cpc, wall: GOOD_WALL }), [false, false, false, false, false], 'the six ratios 0.5, 0.6, 0.7, 1.2, 1.3, 0.8 have the median 0.75 and C# is higher in 2 of 6');
});

test('The_web_line_is_contradicted_when_one_stack_is_cheaper_on_all_three_or_a_direction_differs_from_the_quick_run', async () => {
  const all = await judge({ cpc: R([0.5, 0.6, 0.7], [0.9, 0.9, 0.9]), wall: GOOD_WALL });
  assert.deepEqual([all[2], all[3]], [true, true], 'C# cheaper on all three web tasks: the web line; and C# higher in 0 of 6, not 2: the overall line');
  const direction = await judge({ cpc: R([0.5, 0.6, 0.7], [0.9, 1.3, 0.8]), wall: GOOD_WALL });
  assert.equal(direction[2], true, 'mixed, but task 04 is not higher for C#, which the line says');
});

test('The_daemon_line_is_contradicted_by_one_task_where_C_sharp_is_higher_and_by_a_median_that_is_not_below_1', async () => {
  assert.equal((await judge({ cpc: R([0.5, 1.1, 0.7], [1.2, 1.3, 0.8]), wall: GOOD_WALL }))[1], true, 'C# higher on one of the three');
  const median = await judge({ cpc: R([0.5, 0.6, 0.7], [1.2, 1.3, 0.8]), wall: GOOD_WALL });
  assert.equal(median[1], false);
});

test('The_overall_line_is_contradicted_by_a_median_not_below_1_and_by_a_count_of_higher_other_than_2', async () => {
  const high = await judge({ cpc: R([1.2, 1.3, 1.4], [1.5, 0.5, 0.6]), wall: GOOD_WALL });
  assert.equal(high[3], true, 'the ratios sorted 0.5, 0.6, 1.2, 1.3, 1.4, 1.5: the median 1.25 is not below 1');
  const three = await judge({ cpc: R([0.5, 0.6, 0.7], [1.2, 1.3, 1.1]), wall: GOOD_WALL });
  assert.equal(three[3], true, 'the median 0.9 is below 1 but C# is higher in 3 of 6, not 2');
});

test('A_task_with_no_defined_ratio_contradicts_the_quality_line_and_the_other_lines_judge_what_they_can', async () => {
  const lines = await judge({ cpc: R([null, 0.5, 0.6], [1.2, 1.3, 0.8]), wall: GOOD_WALL });
  assert.equal(lines[0], true, 'a ratio that is not defined');
  assert.equal(lines[1], false, 'the daemon line: no ratio above 1 and the median of 0.5 and 0.6 below 1');
});

test('The_time_line_is_contradicted_when_C_sharp_is_not_shorter_on_one_daemon_task_or_one_stack_is_shorter_on_all_web_tasks', async () => {
  const cpc = R([0.5, 0.6, 0.7], [1.2, 1.3, 0.8]);
  assert.equal((await judge({ cpc, wall: R([0.9, 0.8, 1.0], [0.9, 1.1, 0.8]) }))[4], true, 'a wall ratio of exactly 1 is not shorter');
  assert.equal((await judge({ cpc, wall: R([0.9, 0.8, 0.7], [0.9, 0.5, 0.8]) }))[4], true, 'C# shorter on all three web tasks');
  assert.equal((await judge({ cpc, wall: R([0.9, 0.8, 0.7], [1.2, 1.1, 1.3]) }))[4], true, 'TS shorter on all three web tasks');
});

// ---- the words of the report (items 10 and 11) ---------------------------------------------------------------------------------------------------------------------------------------------------------

test('A_summary_states_its_denominator_as_median_over_k_of_n_tasks_with_the_count_undefined', async () => {
  const { summaryOver } = await import('../render-format.mjs');
  assert.equal(summaryOver({ k: 5, n: 6 }), 'median over 5 of 6 tasks; 1 undefined');
  assert.equal(summaryOver({ k: 2, n: 3 }), 'median over 2 of 3 tasks; 1 undefined');
  assert.equal(summaryOver({ k: 3, n: 3 }), 'median over 3 of 3 tasks; 0 undefined');
});

test('A_value_with_a_missing_count_prints_it_beside_the_value_and_a_dash_carries_its_reason', async () => {
  const { stackCell } = await import('../render-format.mjs');
  const base = { ran: true, attempts: 3, dataAttempts: 3, accepted: 1, spendUsd: 3 };
  assert.equal(stackCell({ cell: { ...base, figures: { wallMs: { value: 6000, missing: 1, censored: false } } }, measure: 'wallMs' }), '6.0 (missing 1)');
  assert.equal(stackCell({ cell: { ...base, figures: { wallMs: { value: 6000, missing: 0, censored: false } } }, measure: 'wallMs' }), '6.0 (missing 0)', 'nothing is missing: the count is still printed, as none');
  const dash = stackCell({ cell: { ...base, accepted: 0, figures: { wallMs: { value: null, missing: 3, unknownWhy: 'no data attempt has a known value' } } }, measure: 'wallMs' });
  assert.equal(dash, '— (no data attempt has a known value; missing 3)', 'a stack with no correct solution still shows its median wall');
  assert.equal(stackCell({ cell: { ...base, figures: { 'tokens:M:input': { value: 20, missing: 0, censored: false } } }, measure: 'tokens:M:input' }), '20 (missing 0)', 'a token measure of a model and kind is shown whole, with its count');
});

// ---- the models of the tokens: one source (findings 2 and 15 of the code gate) -----------------------------------------------------------------------------------------------------------------------

test('The_models_of_the_token_measures_are_derived_from_the_rows_when_figuresOf_is_not_given_them', () => {
  const rows = ['csharp', 'node'].map(stack => row({ stack, accepted: true }));
  const derived = figuresOf({ rows, tasks: ['04'], kinds: { x: ['04'] }, acceptedOf }).overall;
  assert.ok('tokens:M:input' in derived && 'tokens:M:cacheWrite' in derived, 'the rows hold model M, so its four kinds are measures: no silent empty list');
  const none = figuresOf({ rows, tasks: ['04'], kinds: { x: ['04'] }, acceptedOf, models: [] }).overall;
  assert.equal(Object.keys(none).some(k => k.startsWith('tokens:')), false, 'a caller that passes none gets none, on purpose');
});

test('The_extraction_gives_the_one_list_of_models_to_every_reading_and_set', () => {
  const sessions = ['csharp', 'node'].map(stack => { const r = row({ stack, accepted: true }); return { entry: r.entry, record: r.record, row: { rid: r.entry.rid, data: true, verdict: 'accepted', accepted: true } }; });
  const made = figuresOfReadings({ sessions, adjudication: { byRid: {} }, flagged: [], models: ['X'] });
  for (const reading of ['primary', 'revised']) for (const set of ['all', 'withoutFlagged']) {
    const keys = Object.keys(made[reading][set].overall);
    assert.ok(keys.includes('tokens:X:input') && !keys.some(k => k.startsWith('tokens:M:')), `${reading}/${set}: the models are the list the caller computed once (X), not a second list read from the rows (M)`);
  }
});

// ---- the prediction line 4 is judged only over six defined ratios, and the rules are bound to the registered text (findings 11 and 9) -----------------------------------------------------------------

const judgeFull = async ({ cpc, wall }) => (await import('../render-prediction.mjs')).judgeLines(figures({ cpc: byTask(cpc), wall: byTask(wall) }));

test('The_overall_line_is_indeterminate_when_a_ratio_is_undefined_and_judged_when_all_six_are_defined', async () => {
  const some = await judgeFull({ cpc: R([null, 1.5, 1.6], [1.2, 1.3, 1.4]), wall: GOOD_WALL });
  assert.deepEqual([some[3].indeterminate, some[3].contradicted], [true, false], 'five ratios, all above 1: the median is not judged because one ratio is undefined');
  assert.match(some[3].observation, /not judged, 1 of the six ratios are undefined/);
  const all = await judgeFull({ cpc: R([0.5, 0.6, 0.7], [1.2, 1.3, 0.8]), wall: GOOD_WALL });
  assert.deepEqual([all[3].indeterminate, all[3].contradicted], [false, false], 'six defined ratios, median 0.75, C# higher in 2: judged, and holds');
  const bad = await judgeFull({ cpc: R([1.2, 1.3, 1.4], [1.5, 0.5, 0.6]), wall: GOOD_WALL });
  assert.deepEqual([bad[3].indeterminate, bad[3].contradicted], [false, true], 'six defined ratios, median 1.25: judged, and contradicted');
});

const PREDICTION_FILE = path.resolve(import.meta.dirname, '../../../../spikes/lang-explore/inputs/prereg/prediction.md');
const shaOf = lines => createHash('sha256').update(lines.join('\n')).digest('hex');

test('The_prediction_rules_accept_the_registered_text_and_refuse_any_other_text_and_a_text_that_changed_after_the_extraction', async () => {
  const { predictionProblem, PREDICTION_SHA256 } = await import('../render-prediction.mjs');
  const text = readFileSync(PREDICTION_FILE, 'utf8');
  assert.equal(shaOf(text.split('\n')), PREDICTION_SHA256, 'the sha256 the rules implement is the registered file\'s');
  assert.equal(predictionProblem({ lines: text.split('\n'), sha256: PREDICTION_SHA256 }), null);
  const other = text.replace('below 1', 'below 2').split('\n');
  assert.match(predictionProblem({ lines: other, sha256: shaOf(other) }), /is not the text the five prediction rules of render-prediction\.mjs implement/, 'another text, recorded consistently: refused, not judged by rules written for the old one');
  assert.match(predictionProblem({ lines: other, sha256: PREDICTION_SHA256 }), /was changed after the extraction/, 'a text that does not hash to what the data file recorded');
  const short = text.split('\n').filter(l => !/^5\. /.test(l));
  assert.match(predictionProblem({ lines: short, sha256: shaOf(short) }), /no line numbered 5/);
});

test('The_numbered_lines_of_the_registered_text_join_their_indented_continuations_and_ignore_the_rest', async () => {
  const { numberedLinesOf } = await import('../render-prediction.mjs');
  const lines = ['A heading', '1. first', '   goes on', '', 'prose', '2. second', '10. tenth'];
  assert.deepEqual(numberedLinesOf(lines), { 1: 'first goes on', 2: 'second', 10: 'tenth' }, 'a fold over the lines: no state is shared between two calls');
  assert.deepEqual(numberedLinesOf(lines), numberedLinesOf(lines));
});
