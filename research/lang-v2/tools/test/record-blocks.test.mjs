// The record's own blocks from a fixture extraction (F3.S3, PR 13; scenarios 113, 114, 116): the memory causes and flags, every attempt with the five spend lines, and every line with and without the flagged pairs.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { extract } from '../extract.mjs';
import { MEASURES } from '../record-constants.mjs';
import { render } from '../render.mjs';
import { defaultSpecs, recordFixture, specOf } from './fixture-record.mjs';

// The cases of a pass: one kernel kill, two .NET aborts, one V8 abort, one memory limit with no cause, an exit 134 below the evidence and a child's abort line (neither a memory limit by its reason). Pass 1 is retried: only its first completed attempt counts, as the harness's verdict takes it.
const MEMORY = [{ oomKill: 2 }, { runtimeAbort: 'dotnet' }, { runtimeAbort: 'dotnet' }, { runtimeAbort: 'v8' }, {}, { reason: 'exit status 134', abortBelowEvidence: true }, { reason: 'exit status 1', childAbortLine: true }];
const RETRY = [{ oomKill: 1 }, { oomKill: 3, childAbortLine: true }];

async function built(options) {
  const f = await recordFixture(options);
  const done = await extract(f.options);
  assert.equal(done.exit, 0, done.lines.join('\n'));
  const data = JSON.parse(readFileSync(f.options.out, 'utf8'));
  return { f, data, text: render({ data: f.options.out, out: tmpDir('lv2-blocks-out') }).text };
}

test('The_memory_causes_and_the_two_flags_are_counted_per_task_stack_and_arm_from_the_completed_passes_and_no_case_leaves_them', async () => {
  const specs = defaultSpecs(({ task, stack }) => {
    if (task === '05' && stack === 'csharp') return { memory: MEMORY, retry: RETRY, passes: 2 };
    return task === '04' && stack === 'node' ? { passes: 0 } : {};
  });
  const { data, text } = await built({ specs });
  const counts = { 'kernel kill': 3, '.NET abort': 2, 'V8 abort': 1, unattributed: 1, abortBelowEvidence: 1, childAbortLine: 2 };
  assert.deepEqual(data.memory['05'].csharp.bare, { sessions: 1, withoutPasses: 0, counts }, 'pass 2 counts every cause and both flags; pass 1 counts its first completed attempt (two kernel kills, one child line), never the environment attempt before it and never the completed attempt after it');
  assert.deepEqual(data.memory['05'].node.bare, { sessions: 1, withoutPasses: 0, counts: { 'kernel kill': 0, '.NET abort': 0, 'V8 abort': 0, unattributed: 0, abortBelowEvidence: 0, childAbortLine: 0 } }, 'a session with completed passes and no memory case counts zero');
  assert.deepEqual(data.memory['04'].node.bare, { sessions: 1, withoutPasses: 1, counts: null }, 'a session with no completed pass is not known: never a zero');
  assert.match(text, /\| 05 \| C# \| bare \| 1 \| 3 \| 2 \| 1 \| 1 \| 1 \| 2 \|/, 'the report shows the counts of the cell');
  assert.match(text, /\| 04 \| TS \| bare \| 0 \| — \| — \| — \| — \| — \| — \|/, 'and the dash where no pass was completed');
  assert.equal(JSON.stringify(data.memory).includes('hxm'), false, 'no case id');
  assert.equal(JSON.stringify(data).includes('hxm'), false, 'and no case id anywhere in the data file');
  assert.equal(data.sessions.find(s => s.rid === '05c1').memory.known, true, 'the row of the session carries its counts');
});

test('A_pass_file_that_cannot_be_read_or_holds_no_case_list_is_a_refusal_naming_the_session_and_never_a_zero', async () => {
  const passFile = f => path.join(f.series, 's', '05c1', 'score', 'passes', 'p01-2cpu-a1.json');
  const broken = await recordFixture();
  writeFileSync(passFile(broken), '{"kind": "comp');
  const first = await extract(broken.options);
  assert.equal(first.exit, 4, first.lines.join('\n'));
  assert.match(first.lines.join('\n'), /05c1: the pass file p01-2cpu-a1\.json is not JSON/);
  const noCases = await recordFixture();
  writeFileSync(passFile(noCases), `${JSON.stringify({ ...JSON.parse(readFileSync(passFile(noCases), 'utf8')), record: {} })}\n`);
  const second = await extract(noCases.options);
  assert.equal(second.exit, 4, second.lines.join('\n'));
  assert.match(second.lines.join('\n'), /05c1: the completed pass p01-2cpu-a1\.json holds no case list/);
});

test('Every_attempt_is_listed_voids_and_re_runs_included_and_the_five_spend_lines_sum_to_the_ledger', async () => {
  const specs = [...defaultSpecs(({ task, stack }) => (task === '08' && stack === 'node' ? { cls: 'void: contaminated', data: false, accepted: false, usd: 4 } : {})), specOf({ slot: 6, task: '08', stack: 'node', attempt: 2, usd: 1 })];
  const { data, text } = await built({ specs });
  assert.equal(data.sessions.length, 13, 'every attempt of the data kind');
  for (const rid of ['08n1', '08n2']) assert.ok(text.includes(`| ${rid} |`), `${rid} is in the list of attempts`);
  assert.match(text, /\| 08n1 \| 6 \| 1 \| 08 \| TS \| 1 \| paired \| void: contaminated \|/, 'the void with its class');
  assert.match(text, /\| 08n2 \| 6 \| 1 \| 08 \| TS \| 2 \| ran unpaired \| completed \|/, 'the re-run with its label');
  const sum = Object.values(data.spend.lines).reduce((a, b) => a + b, 0) + data.spend.other;
  assert.ok(Math.abs(sum - data.spend.ledgerTotal) < 1e-9, 'the five lines (and what no line holds, nothing here) add up to the ledger');
  assert.equal(data.spend.lines['re-run'], 1, 'the charge of the second attempt is the re-run line');
  assert.equal(data.spend.lines.void, 4, 'and the void\'s charge is on the void line');
  assert.equal(text.split('\n').filter(l => /^\| (pilot|A\/A|data|void|re-run|other|ledger total) \|/.test(l)).length, 6, 'the report shows the five lines and the total, and no other line: no session is on it');
});

test('Every_line_is_given_with_and_without_the_pairs_that_hold_an_unpaired_or_a_loaded_session', async () => {
  const loaded = { '07': { runFlags: ['foreign load: 3 cpus busy'] }, 10: { flags: ['foreign load: 2 cpus busy'] } };
  const specs = [...defaultSpecs(({ task, stack }) => (stack === 'node' ? (loaded[task] ?? {}) : {})), specOf({ slot: 1, task: '05', stack: 'node', attempt: 2, usd: 1 })];
  const { data, text } = await built({ specs });
  assert.deepEqual(data.flaggedSlots, [1, 2, 3], 'slot 1 holds a re-run (unpaired), slot 2 a session whose run flags say foreign load and slot 3 one whose record flags do: whole slots, both stacks');
  for (const reading of ['primary', 'revised']) {
    const [all, without] = [data.figures[reading].all, data.figures[reading].withoutFlagged];
    assert.equal(all.overall.cpc.k, 6, `${reading}: all pairs`);
    assert.equal(without.overall.cpc.k, 3, `${reading}: without the flagged pairs, the slots left out are not in any figure`);
    assert.equal(without.tasks['05'].outcomes.cpc.case, 'not-run');
    for (const id of Object.keys(all.overall)) assert.ok(without.overall[id].n === 6 && all.overall[id].n === 6, `${id} has both lines over the six tasks`);
  }
  const rows = text.split('\n').filter(l => /^\| (CPC|CPC_all|success rate|tokens \([^)]*\)|wall|model_api|active − model_api) \| (primary|revised) \| (all pairs|without the flagged pairs) \|/.test(l));
  assert.equal(rows.filter(l => l.includes('| without the flagged pairs |')).length, rows.filter(l => l.includes('| all pairs |')).length, 'every line is there with and without');
  assert.equal(rows.length, (MEASURES.length + 4) * 2 * 2 * 3, 'ten measures (the tokens of one model in four kinds), two readings, two sets, three summaries (six tasks and two kinds)');
});
