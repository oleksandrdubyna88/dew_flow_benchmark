// `adjudicate.mjs`, the tool as a whole (F3.S3, PR 12; scenarios 101i and the end to end one, and condition 5 of the stories document): what it changes, what its imports must be, what it says of itself, and the files it writes read by PR 13's `extract` over a ten-pass series.
// A synthetic series (`adjudicate-fixture.mjs`); no private file.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../../../../spikes/lang-explore/lib/paths.mjs';
import { CONDITION_FIVE, STEPS, helpLines } from '../adjudicate.mjs';
import { runBounded } from '../../../../spikes/minigit-bench/lib/run.mjs';
import { extract } from '../extract.mjs';
import { writeFiles } from './fixture.mjs';
import { RULES_REL, TAG, adjFixture, failing, filesUnder, must, refused, toRevised } from './adjudicate-fixture.mjs';

const CLI_TIMEOUT_MS = 120_000;
const TOOL_FILE = path.join(REPO, 'research', 'lang-v2', 'tools', 'adjudicate.mjs');
const plan = ({ spec, n }) => {
  if (spec.rid === '05c1') return [failing('hq05x1', { rIds: ['R1'] })];
  if (spec.rid === '05n1') return n <= 4 ? [failing('hq05x1', { rIds: ['R1'] })] : [];
  return spec.rid === '07c1' && n === 3 ? [failing('s01', { rIds: ['R2'] })] : [];
};
const outside = series => Object.fromEntries(Object.entries(filesUnder(series)).filter(([rel]) => !/^adjudication(-packets)?[/\\]/.test(rel)));
const withoutGit = root => Object.fromEntries(Object.entries(filesUnder(root)).filter(([rel]) => !rel.startsWith('.git')));

test('The_tool_changes_no_file_outside_the_two_adjudication_folders_and_refuses_when_an_imported_harness_file_is_not_the_tags_blob', async () => {
  const f = await adjFixture({ plan });
  const before = { series: outside(f.series), taskRepo: withoutGit(f.taskRepo), toolRepo: withoutGit(f.tool.repo) };
  await toRevised(f, { step1: { '05c1/hq05x1': 'spec-ambiguity' }, step2: { '07c1/s01': 'harness' } });
  await must(f, 'revised');
  await must(f, 'revised', { now: () => new Date('2026-12-18T09:15:30Z') });
  assert.deepEqual(outside(f.series), before.series, 'the series outside adjudication/ and adjudication-packets/ is byte for byte as it was');
  assert.deepEqual([withoutGit(f.taskRepo), withoutGit(f.tool.repo)], [before.taskRepo, before.toolRepo], 'the task repository and the repository holding the tag are as they were');

  const moved = await adjFixture({ plan });
  const file = 'spikes/lang-explore/lib/dummy.mjs';
  writeFiles(moved.tool.repo, { [file]: 'export const dummy = 2;\n' });
  const sentence = await refused(moved, 'packets', { harnessFiles: [file] });
  assert.match(sentence, new RegExp(`not the blob of the tag.*${file}`, 's'), 'a harness file the tool imports that is not the tag\'s blob');
  assert.deepEqual(Object.keys(filesUnder(path.join(moved.series, 'adjudication'))), [], 'nothing is written');
  assert.equal(Object.keys(filesUnder(path.join(moved.series, 'adjudication-packets'))).length, 0);
});

/** The real command, as a child process through the repository's bounded launcher: the flags a person types (the tag's checkout, the tag, the harness checkout, the amendments and the task repository are documented flags). -> `{ code, lines }`. */
async function cli(f, step, extra = []) {
  const flags = ['--series', f.series, '--step', step, '--repo', f.tool.repo, '--root', f.tool.repo, '--tag', TAG, '--amendments', f.amendments, '--task-repo', f.taskRepo, ...extra];
  const ran = await runBounded(process.execPath, [TOOL_FILE, ...flags], { timeoutMs: CLI_TIMEOUT_MS, env: process.env });
  assert.equal(ran.ok, true, ran.reason);
  assert.equal(ran.value.timedOut, false, `${step} timed out`);
  return { code: ran.value.code, lines: ran.value.stdout.trim().split('\n') };
}
const cliOk = async (...args) => { const r = await cli(...args); assert.equal(r.code, 0, r.lines.join(' | ')); return r; };

test('A_whole_ten_pass_series_runs_every_step_through_the_real_command_and_extract_reads_the_two_files_and_refuses_them_when_a_score_file_changes', async () => {
  const f = await adjFixture({ plan, harness: true });
  await cliOk(f, 'packets');
  const ids = Object.keys(JSON.parse(readFileSync(path.join(f.series, 'adjudication', 'map.json'), 'utf8')).entries);
  const entries = JSON.parse(readFileSync(path.join(f.series, 'adjudication', 'map.json'), 'utf8')).entries;
  assert.equal(ids.length, 3, 'three packets: the case of two sessions of task 05 and the one of 07c1');
  for (const id of ids) await cliOk(f, 'classify', ['--blind-id', id, '--verdict', entries[id].caseId === 'hq05x1' && entries[id].rid === '05c1' ? 'spec-ambiguity' : 'not-ambiguous', '--reason', 'REASON-ONE']);
  const shown = await cliOk(f, 'reveal');
  assert.match(shown.lines.join('\n'), /revealed 3 packet\(s\)/);
  for (const id of ids) await cliOk(f, 'class', ['--blind-id', id, '--verdict', entries[id].rid === '07c1' ? 'harness' : 'product', '--reason', 'REASON-TWO']);
  const last = await cliOk(f, 'revised');
  assert.match(last.lines.join('\n'), /revised\.json is written last/);
  const bad = await cli(f, 'class', ['--blind-id', ids[0], '--verdict', 'product']);
  assert.deepEqual([bad.code, /--reason is required/.test(bad.lines.join(' '))], [4, true], 'the command refuses with exit 4 and names the flag');
  const read = await extract(f.extractOptions);
  assert.equal(read.exit, 0, read.lines.join(' | '));
  const data = JSON.parse(readFileSync(f.extractOptions.out, 'utf8'));
  const counts = data.adjudication.counts.revised;
  assert.deepEqual([counts.rows, counts.packets, counts.rejectedToAccepted, counts.acceptedToRejected], [12, 3, 2, 0], 'the counts of the command\'s own files appear: both 05 sessions fail only the case judged ambiguous, so both turn accepted');
  assert.deepEqual([counts.droppedCasesPerTask['05'], counts.harnessSessions, counts.harnessPivotalSessions], [1, ['07c1'], ['07c1']], 'the dropped case, and the harness case that was the only one of its session');
  assert.deepEqual(data.sessions.filter(s => s.task === '05').map(s => [s.rid, s.revised.verdict]).toSorted(), [['05c1', 'accepted'], ['05n1', 'accepted']], 'a session\'s revised verdict is the one of the file');
  const text = readFileSync(f.extractOptions.out, 'utf8');
  for (const id of ['hq05x1', 's01', 'REASON-ONE', 'REASON-TWO', ...ids]) assert.equal(text.includes(id), false, `the data file holds ${id}`);
  const score = path.join(f.series, 's', '07n1', 'score', 'score.json');
  writeFileSync(score, `${readFileSync(score, 'utf8')} `);
  const stale = await extract(f.extractOptions);
  assert.equal(stale.exit, 4, 'a re-score after the adjudication: a refusal');
  assert.match(stale.lines.join('\n'), /the revised file is stale: it holds 12 row\(s\)/, 'the revised file is stale');
});

test('The_tool_says_condition_five_in_the_words_of_the_registered_file_and_its_command_refuses_without_a_series', () => {
  const registered = JSON.parse(readFileSync(path.join(REPO, RULES_REL), 'utf8'));
  assert.equal(CONDITION_FIVE, registered.conditionFive, 'the sentence the tool says is the registered one, word for word');
  assert.ok(helpLines().includes(registered.conditionFive), '--help says it');
  assert.ok(readFileSync(TOOL_FILE, 'utf8').includes(registered.conditionFive), 'and the head of the source says it');
  assert.deepEqual([...STEPS], ['packets', 'classify', 'reveal', 'class', 'revised']);
  const help = spawnSync('node', [TOOL_FILE, '--help'], { encoding: 'utf8', timeout: 20000 });
  assert.deepEqual([help.status, help.stdout.includes(registered.conditionFive)], [0, true], 'the command prints it');
  const none = spawnSync('node', [TOOL_FILE, '--step', 'packets'], { encoding: 'utf8', timeout: 20000 });
  assert.equal(none.status, 4, 'a command without --series is a refusal (exit 4)');
  const other = spawnSync('node', [TOOL_FILE, '--series', '/nowhere', '--step', 'bogus'], { encoding: 'utf8', timeout: 20000 });
  assert.deepEqual([other.status, /--step is one of packets, classify, reveal, class, revised/.test(other.stdout)], [4, true], 'an unknown step lists the legal ones');
});
