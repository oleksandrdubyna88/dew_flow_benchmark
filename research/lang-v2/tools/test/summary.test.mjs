// The figures of the record (F3.S3, PR 13; scenarios 106 to 111, 118e, 118f; T-L18, T-L27): per cell the cost per correct solution over `cpcBoth` (the one source), the other measures by the same rule, the ratio over the five cases of the parent's section 9,
// and the summaries (the median, the geometric mean and the count of the defined ratios, each with its denominator and its line of undefined outcomes). Pure: the rows are values; no series, no file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellFigures } from '../cell-figures.mjs';
import { figuresOf } from '../record-figures.mjs';
import { ratioOutcome, summarise } from '../summary.mjs';

const leaf = value => ({ known: true, value });
const unknownLeaf = { known: false, why: 'not captured' };
/** The part of a session record the figures read: the class, `data`, the headline and stop-rule cost, the tokens and the three times. */
const rec = ({ usd = 1, cls = 'completed', data = true, wall = 100, api = 60, active = 40, tokens = 1000 } = {}) => ({
  class: cls, data,
  cost: { headlineUsd: leaf({ usd, exact: true, basis: 'test' }), stopRuleUsd: leaf(usd), tokens: tokens === null ? unknownLeaf : leaf({ opus: { input: tokens / 2, output: tokens / 2, cacheRead: 0, cacheWrite: 0 } }) },
  time: { wallMs: leaf(wall), modelApiMs: leaf(api), activeMinusModelApiMs: leaf(active) },
});
let n = 0;
/** A row of a cell: the run-map entry, the record and the accepted flag of the primary reading. */
const row = ({ task = '04', stack = 'csharp', accepted = false, verdict = accepted ? 'accepted' : 'rejected', ...over } = {}) => ({ entry: { rid: `r${n++}`, task, stack, attempt: 1, kind: 'data', pair: 1, data: over.data ?? true }, record: rec(over), accepted, verdict });
const acceptedOf = r => r.accepted;
const cell = rows => cellFigures({ rows, acceptedOf });

test('Three_attempts_costing_2_3_and_4_with_one_accepted_give_a_CPC_of_9_and_none_accepted_gives_no_correct_solution_with_its_spend', () => {
  const one = cell([row({ usd: 2 }), row({ usd: 3, accepted: true }), row({ usd: 4 })]);
  assert.equal(one.figures.cpc.value, 9, 'the summed cost of the data attempts over the accepted ones');
  assert.deepEqual([one.attempts, one.dataAttempts, one.accepted], [3, 3, 1]);
  const none = cell([row({ usd: 2 }), row({ usd: 3 }), row({ usd: 4 })]);
  assert.equal(none.figures.cpc.value, null, 'no division by zero, no CPC');
  assert.equal(none.figures.cpc.noSolution, true, 'it says no correct solution');
  assert.equal(none.figures.cpc.spendUsd, 9, 'with its spend');
  assert.equal(none.accepted, 0);
});

test('A_void_is_outside_CPC_and_inside_CPC_all_and_a_session_killed_at_the_cap_counts_its_censored_cost', () => {
  const voided = cell([row({ usd: 2, accepted: true }), row({ usd: 5, cls: 'void: harness', data: false })]);
  assert.equal(voided.figures.cpc.value, 2, 'a void is outside CPC');
  assert.equal(voided.figures.cpcAll.value, 7, 'and inside CPC_all: what the series actually paid');
  assert.deepEqual([voided.attempts, voided.dataAttempts, voided.voids], [2, 1, 1]);
  const mapSays = row({ usd: 5, cls: 'void: harness' });
  const byMap = cell([row({ usd: 2, accepted: true }), { ...mapSays, entry: { ...mapSays.entry, data: false } }]);
  assert.deepEqual([byMap.dataAttempts, byMap.voids], [1, 1], 'data-ness is the run-map entry\'s: a record that says data is not asked');
  const killed = cell([row({ usd: 50, cls: 'killed: cap' }), row({ usd: 2, accepted: true })]);
  assert.equal(killed.figures.cpc.value, 52, 'a session killed at the cap counts its censored cost in the numerator');
  assert.equal(killed.figures.cpc.censored, true, 'and the figure says a censored session is in it');
  assert.equal(killed.dataAttempts, 2, 'a killed session is a data attempt');
});

test('A_rejected_and_an_intermittently_incorrect_session_add_cost_to_the_numerator_and_nothing_to_the_denominator', () => {
  const c = cell([row({ usd: 3, verdict: 'rejected' }), row({ usd: 4, verdict: 'intermittently incorrect' }), row({ usd: 2, accepted: true })]);
  assert.equal(c.figures.cpc.value, 9, 'the cost of all three over the one accepted');
  assert.equal(c.accepted, 1, 'neither adds to the denominator');
  assert.deepEqual([c.verdicts.rejected, c.verdicts['intermittently incorrect'], c.verdicts.accepted], [1, 1, 1], 'and each is counted by its verdict');
  assert.equal(c.figures.successRate.value, 1 / 3, 'the success rate is accepted over the data attempts');
});

test('An_unscored_environment_session_is_on_the_void_line_and_in_neither_part_of_the_primary_CPC', () => {
  const c = cell([row({ usd: 6, cls: 'void: unscored environment', data: false, verdict: null }), row({ usd: 2, accepted: true })]);
  assert.equal(c.figures.cpc.value, 2, 'not in the numerator of the primary CPC');
  assert.equal(c.dataAttempts, 1, 'and not in the data attempts that the denominator and the success rate count');
  assert.equal(c.figures.cpcAll.value, 8, 'it is in CPC_all, which counts what was paid');
  assert.equal(c.verdicts['unscored: environment'], 1, 'it is counted on the unscored: environment line of its stack');
});

/** One task's two cells from the stack lists of rows. */
const task = (id, csharp, node) => [...csharp.map(r => row({ task: id, stack: 'csharp', ...r })), ...node.map(r => row({ task: id, stack: 'node', ...r }))];

test('A_task_with_no_accepted_attempt_in_one_stack_reads_undefined_with_the_stack_its_attempts_and_its_spend_and_never_a_bound', () => {
  const rows = [
    ...task('a', [{ usd: 2, accepted: true }], [{ usd: 1 }, { usd: 2 }, { usd: 3 }]), ...task('b', [{ usd: 1 }, { usd: 1 }], [{ usd: 4, accepted: true }]),
    ...task('c', [{ usd: 1 }], [{ usd: 2 }]), ...task('d', [{ usd: 2, accepted: true }], []), ...task('e', [{ usd: 2, accepted: true }], [{ usd: 4, accepted: true }]),
  ];
  const { tasks } = figuresOf({ rows, tasks: ['a', 'b', 'c', 'd', 'e'], kinds: { x: ['a', 'b', 'c', 'd', 'e'] }, acceptedOf });
  const at = id => tasks[id].outcomes.cpc;
  assert.equal(at('a').case, 'ts-none', 'TS has no accepted attempt');
  assert.deepEqual([at('a').node.attempts, at('a').node.spendUsd, at('a').csharp.value], [3, 6, 2], 'it names the stack, its attempts and its spend, and shows the other stack\'s CPC beside it');
  assert.equal(at('a').value, null, 'no ratio is derived from the spend of a stack with no correct solution: never a bound');
  assert.equal(at('b').case, 'cs-none');
  assert.deepEqual([at('b').csharp.attempts, at('b').csharp.spendUsd, at('b').node.value], [2, 2, 4]);
  assert.equal(at('c').case, 'neither');
  assert.deepEqual([at('c').csharp.spendUsd, at('c').node.spendUsd], [1, 2], 'neither: both spends');
  assert.equal(at('d').case, 'not-run', 'a stack with no attempt at all is not run');
  assert.equal(at('d').node.ran, false);
  assert.equal(at('d').node.spendUsd, null, 'and its spend is no attempt, never a zero cost');
  assert.deepEqual([at('e').case, at('e').value], ['defined', 0.5], 'both stacks have an accepted attempt: the ratio C# over TS');
});

test('The_median_the_geometric_mean_and_the_count_are_over_the_defined_ratios_only_and_each_states_its_denominator', () => {
  const defined = value => ({ case: 'defined', value });
  const outcomes = [defined(0.5), defined(2), defined(1), defined(4), { case: 'ts-none', value: null }, { case: 'not-run', value: null }];
  const s = summarise(outcomes);
  assert.deepEqual([s.k, s.n], [4, 6], 'the denominator: k of n tasks');
  assert.equal(s.median, 1.5, 'the median of the four defined ratios');
  assert.ok(Math.abs(s.geomean - 2 ** 0.5) < 1e-12, `the geometric mean of the four: ${s.geomean}`);
  assert.equal(s.higher, 2, 'C# higher in two of the four');
  assert.deepEqual([s.undefinedCases.tsNone, s.undefinedCases.csNone, s.undefinedCases.neither, s.undefinedCases.notRun], [1, 0, 0, 1], 'the line of undefined outcomes');
  const none = summarise([{ case: 'neither', value: null }]);
  assert.deepEqual([none.k, none.median, none.geomean, none.higher], [0, null, null, 0], 'no defined ratio: no figure, never a zero');
});

test('Every_measure_has_its_median_geometric_mean_and_count_with_its_own_denominator_and_not_CPC_alone', () => {
  const rows = [...task('a', [{ usd: 2, accepted: true }], [{ usd: 4, accepted: true }]), ...task('b', [{ usd: 3, accepted: true, tokens: null }], [{ usd: 3, accepted: true }])];
  const { overall } = figuresOf({ rows, tasks: ['a', 'b'], kinds: { x: ['a', 'b'] }, acceptedOf, models: ['opus'] });
  assert.deepEqual(Object.keys(overall).sort(), ['activeMinusModelApiMs', 'cpc', 'cpcAll', 'modelApiMs', 'successRate', 'tokens:opus:cacheRead', 'tokens:opus:cacheWrite', 'tokens:opus:input', 'tokens:opus:output', 'wallMs'], 'the measures of the parent\'s section 9, the tokens one measure for each model and kind');
  for (const [measure, s] of Object.entries(overall)) assert.deepEqual(Object.keys(s).filter(k => ['k', 'n', 'median', 'geomean', 'higher'].includes(k)).sort(), ['geomean', 'higher', 'k', 'median', 'n'], measure);
  assert.deepEqual([overall.cpc.k, overall.cpc.n], [2, 2]);
  assert.deepEqual([overall['tokens:opus:input'].k, overall['tokens:opus:input'].n], [1, 2], 'a measure that is not known for a task has its own denominator');
  assert.equal(overall.cpc.median, 0.75, 'the ratios of the cost per correct solution are 0.5 and 1');
});

test('Each_kind_has_the_same_figures_over_its_three_tasks_and_a_kind_with_an_undefined_task_reads_k_of_3', () => {
  const rows = [
    ...task('05', [{ usd: 2, accepted: true }], [{ usd: 4, accepted: true }]), ...task('07', [{ usd: 3, accepted: true }], [{ usd: 3, accepted: true }]), ...task('10', [{ usd: 3 }], [{ usd: 3, accepted: true }]),
    ...task('04', [{ usd: 2, accepted: true }], [{ usd: 1, accepted: true }]), ...task('06', [{ usd: 2, accepted: true }], [{ usd: 1, accepted: true }]), ...task('08', [{ usd: 2, accepted: true }], [{ usd: 2, accepted: true }]),
  ];
  const kinds = { daemon: ['05', '07', '10'], web: ['04', '06', '08'] };
  const { perKind, overall } = figuresOf({ rows, tasks: ['05', '07', '10', '04', '06', '08'], kinds, acceptedOf });
  assert.deepEqual([perKind.daemon.cpc.k, perKind.daemon.cpc.n], [2, 3], 'median over 2 of 3: the task with no correct solution in C# is left out and says so');
  assert.deepEqual([perKind.web.cpc.k, perKind.web.cpc.n], [3, 3]);
  assert.equal(perKind.daemon.cpc.median, 0.75, 'the median of 0.5 and 1');
  assert.equal(perKind.web.cpc.median, 2, 'the median of 2, 2 and 1');
  assert.deepEqual(Object.keys(perKind.daemon).sort(), Object.keys(overall).sort(), 'the same measures per kind as over the six tasks');
  assert.deepEqual([overall.cpc.k, overall.cpc.n], [5, 6]);
  assert.deepEqual(overall.cpc.undefinedTasks, [{ task: '10', case: 'cs-none' }], 'the undefined line names the task');
});
