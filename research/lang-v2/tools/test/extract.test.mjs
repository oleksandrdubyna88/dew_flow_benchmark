// `extract.mjs` (F3.S3, PR 13; scenarios 117, 118, 118b, 118c, 118d, 118g, 118h, 118j and the plan round's findings): the data file from a fixture series, read only, with the adjudication's two files of the registered shape. Fixture series built in a temp
// home (`fixture-record.mjs`); no private file, no case id of a real task.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { replayArgs, replayRuns, seriesMatcher } from '../../../minigit/tools/replay.mjs';
import { extract } from '../extract.mjs';
import { defaultSpecs, recordFixture, specOf, writeAdjudication } from './fixture-record.mjs';
import { writeFiles } from './fixture.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const dataOf = f => JSON.parse(readFileSync(f.options.out, 'utf8'));
const bytesOfTree = root => Object.fromEntries(readdirSync(root, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => [path.join(e.parentPath, e.name), sha(readFileSync(path.join(e.parentPath, e.name)))]));
const run = async (f, over = {}) => extract({ ...f.options, ...over });
const ok = async (f, over) => { const r = await run(f, over); assert.equal(r.exit, 0, r.lines.join('\n')); return r; };
const refused = async (f, word, over) => { const r = await run(f, over); assert.equal(r.exit, 4, `a refusal (exit 4), got ${r.exit}: ${r.lines.join(' | ')}`); assert.match(r.lines.join('\n'), word); return r; };
const allCaseIds = specs => specs.flatMap(s => [0, 1, 2, 3].map(i => `hx${s.rid}${i}`));

test('The_schema_holds_arm_and_model_for_every_session', async () => {
  const f = await recordFixture();
  await ok(f);
  const data = dataOf(f);
  assert.equal(data.sessions.length, 12, 'one row for each of the twelve sessions of the run-map, and none for the pilot session');
  for (const s of data.sessions) assert.deepEqual([s.arm, s.model], ['bare', 'claude-sonnet-5-5'], `${s.rid}: arm and model are there`);
  assert.ok(data.sessions.every(s => ['05', '07', '10', '04', '06', '08'].includes(s.task) && ['daemon', 'web'].includes(s.kind) && Number.isInteger(s.round)), 'the kind, task and round of each');
  assert.equal(data.sessions.some(s => s.rid === 'pl0001'), false, 'a pilot session is never read');
  const bad = await recordFixture({ specs: defaultSpecs(({ task, stack }) => (task === '05' && stack === 'node' ? { model: null } : {})) });
  await refused(bad, /05n1.*model/s);
});

const withFlag = flag => defaultSpecs(({ task, stack }) => (task === '05' && stack === 'csharp' ? { flags: [flag] } : {}));

test('The_data_file_holds_no_case_id_no_home_path_and_no_token', async () => {
  const f = await recordFixture();
  await ok(f);
  const text = readFileSync(f.options.out, 'utf8');
  for (const id of allCaseIds(f.specs)) assert.equal(text.includes(id), false, `the case id ${id} is not in the data file`);
  assert.equal(/"s0[0-2]"/.test(text), false, 'neither is a visible case id');
  assert.equal(text.includes(f.home), false, 'no absolute home path');
  assert.equal(/sk-ant-/.test(text), false, 'no token shape');
  const homed = await recordFixture({ specs: withFlag('seen @HOME@/rsd/x') });
  const recFile = path.join(homed.series, 's', '05c1', 'record.json');
  writeFileSync(recFile, readFileSync(recFile, 'utf8').replace('@HOME@', homed.home));
  await ok(homed);
  assert.match(readFileSync(homed.options.out, 'utf8'), /seen ~\/rsd\/x/, 'the home is written as ~');
  assert.equal(readFileSync(homed.options.out, 'utf8').includes(homed.home), false);
  const tokened = await recordFixture({ specs: withFlag('key sk-ant-api03-abcdef') });
  await refused(tokened, /05c1.*token/s);
  assert.equal(readdirSync(path.dirname(tokened.options.out), { recursive: true }).length, 0, 'a refused extraction writes no data file');
  const ided = await recordFixture({ specs: withFlag('seen hx05c10 in a call') });
  await refused(ided, /05c1.*case id/s);
});

test('The_data_file_carries_the_revised_verdict_per_session_and_nothing_else_of_the_adjudication_but_counts', async () => {
  const f = await recordFixture({ specs: defaultSpecs(({ task, stack }) => (task === '10' && stack === 'node' ? { accepted: false, harness: 2, harnessPivotal: true } : {})), revised: { '10n1': 'accepted' } });
  await ok(f);
  const data = dataOf(f);
  const row = data.sessions.find(s => s.rid === '10n1');
  assert.deepEqual(row.revised, { verdict: 'accepted', accepted: true, packets: 2, droppedCases: 0, buildFailed: false, harnessCases: 2, harnessPivotal: true }, 'the revised verdict, revisedAccepted, the counts of its packets (two harness cases are two packets, none dropped), the failed-build flag, harnessCases and harnessPivotal by rid');
  assert.equal(row.verdict, 'rejected', 'the primary verdict stays what the session\'s record says');
  assert.deepEqual(Object.keys(data.adjudication).sort(), ['counts', 'revisedSha256', 'summarySha256'], 'the adjudication block: counts and the file named by its sha256');
  assert.equal(data.adjudication.revisedSha256, sha(readFileSync(path.join(f.series, 'adjudication', 'revised.json'))), 'the report names the private file by its sha256');
  const text = JSON.stringify(data.adjudication.counts);
  assert.equal(/"(reason|case|blind|requirement)/i.test(text), false, 'no reason, case, blind id or requirement id');
  assert.deepEqual(data.adjudication.counts.revised.harnessPivotalSessions, ['10n1'], 'the sessions with a harness case and whether it was pivotal are listed by rid');
});

test('The_revised_CPC_is_computed_from_the_per_session_revised_verdicts_and_stands_beside_the_primary', async () => {
  const f = await recordFixture({ specs: defaultSpecs(({ task, stack }) => (task === '05' && stack === 'csharp' ? { accepted: false, usd: 2 } : {})), revised: { '05c1': 'accepted' } });
  await ok(f);
  const { figures } = dataOf(f);
  const cell = r => figures[r].all.tasks['05'].cells.csharp;
  assert.equal(cell('primary').figures.cpc.value, null, 'the primary CPC is unchanged: no correct solution');
  assert.equal(cell('primary').figures.cpc.spendUsd, 2, 'with its spend');
  assert.equal(cell('revised').figures.cpc.value, 2, 'the revised one counts the session in its denominator');
  assert.equal(figures.primary.all.tasks['05'].outcomes.cpc.case, 'cs-none');
  assert.equal(figures.revised.all.tasks['05'].outcomes.cpc.case, 'defined', 'and the ratio is defined in the revised reading only');
  assert.deepEqual([figures.revised.all.overall.cpc.k, figures.primary.all.overall.cpc.k], [6, 5], 'k of 6 in the revised reading, 5 in the primary one');
});

test('Extraction_refuses_an_absent_incomplete_or_stale_revised_file_and_one_whose_rows_are_not_the_data_sessions', async () => {
  const absent = await recordFixture({ adjudication: false });
  const r = await refused(absent, /revised\.json.*(absent|no such|cannot be read)/is);
  assert.equal(readdirSync(path.dirname(absent.options.out), { recursive: true }).length, 0, 'nothing is written');
  assert.ok(r.lines.join('\n').includes('12'), 'the refusal names the count of data sessions it needed rows for');
  const open = await recordFixture({ adjudicationOver: { revised: { complete: false } } });
  await refused(open, /12 row\(s\) and is not complete/);
  const stale = await recordFixture();
  writeFileSync(path.join(stale.series, 's', '05c1', 'score', 'score.json'), '{"rescored":true}\n');
  await refused(stale, /stale.*12 row\(s\).*re-score/s);
  const fewer = await recordFixture();
  const file = path.join(fewer.series, 'adjudication', 'revised.json');
  const parsed = JSON.parse(readFileSync(file, 'utf8'));
  writeFileSync(file, `${JSON.stringify({ ...parsed, rows: parsed.rows.slice(1) })}\n`);
  await refused(fewer, /not exactly the 12 data session\(s\).*1 data session\(s\) have no row: 05c1/s);
  const noSummary = await recordFixture({ adjudicationOver: {} });
  writeAdjudication({ series: noSummary.series, specs: noSummary.specs, skip: ['adjudication/summary.json'] });
  writeFileSync(path.join(noSummary.series, 'adjudication', 'summary.json'), '{"note":"a case reads x"}\n');
  await refused(noSummary, /summary\.json/);
});

test('The_culture_of_both_boxes_and_the_run_sh_fact_are_in_the_data_for_every_session_and_a_session_without_them_fails_the_extraction', async () => {
  const f = await recordFixture();
  await ok(f);
  for (const s of dataOf(f).sessions) {
    assert.deepEqual(s.culture, { agentBox: { known: true, LANG: 'de_DE.UTF-8', LC_ALL: 'de_DE.UTF-8' }, scoringBox: { known: true, LANG: 'de_DE.UTF-8', LC_ALL: 'de_DE.UTF-8' } }, `${s.rid}: LANG and LC_ALL of both boxes`);
    assert.deepEqual(Object.keys(s.runSh).sort(), ['frozen', 'restored', 'sha256'], `${s.rid}: the run.sh fact`);
  }
  const noAgent = await recordFixture({ specs: defaultSpecs(({ task, stack }) => (task === '07' && stack === 'node' ? { culture: { agent: null } } : {})) });
  await refused(noAgent, /07n1.*culture/s);
  const noRunSh = await recordFixture({ specs: defaultSpecs(({ task, stack }) => (task === '07' && stack === 'csharp' ? { runSh: { sha256: null } } : {})) });
  await refused(noRunSh, /07c1.*run\.sh/s);
  const noScoring = await recordFixture({ specs: defaultSpecs(({ task, stack }) => (task === '10' && stack === 'csharp' ? { culture: { scoring: null } } : {})) });
  await refused(noScoring, /10c1.*(scoring|culture)/s);
});

test('A_session_whose_culture_or_run_sh_differs_is_listed_by_rid_and_never_counted_as_holding', async () => {
  const more = [2, 3].map(round => specOf({ slot: 6 + round, round, task: '06', stack: 'node', rid: `06n${round}` }));
  const f = await recordFixture({ specs: [...defaultSpecs(({ task, stack }) => {
    if (task === '04' && stack === 'csharp') return { culture: { scoring: 'en_US.UTF-8' } };
    return task === '06' && stack === 'node' ? { runSh: { sha256: '9'.repeat(64) } } : {};
  }), ...more] });
  await ok(f);
  const { culture, runSh } = dataOf(f);
  assert.deepEqual(culture.perStack.csharp, { sessions: 6, holding: 5, exceptions: ['04c1'] }, 'one C# session had another culture in the scoring box: listed by rid and not counted');
  assert.deepEqual(culture.perStack.node, { sessions: 8, holding: 8, exceptions: [] });
  assert.deepEqual(runSh.perStack.node.exceptions, ['06n1'], 'the run.sh that is not the registered one is listed by rid');
  assert.equal(runSh.perStack.node.holding, 7, 'and not counted as the frozen file');
  assert.equal(runSh.perStack.csharp.holding, 6);
});

test('A_run_sh_that_differs_from_the_registered_hash_is_not_the_frozen_one_even_when_every_session_of_the_cell_shares_it_and_a_cell_without_a_registered_hash_fails_naming_the_cell', async () => {
  const other = '8'.repeat(64);
  const f = await recordFixture({ specs: defaultSpecs(({ task, stack }) => (task === '06' && stack === 'node' ? { runSh: { sha256: other } } : {})) });
  await ok(f);
  const { runSh, sessions } = dataOf(f);
  assert.deepEqual(runSh.perStack.node.exceptions, ['06n1'], 'the one session of its cell holds a sha the whole cell shares, and it is not the registered one: listed by rid');
  assert.equal(runSh.perStack.node.holding, 5, 'a sha every session of the cell shares is not enough: it is not counted as holding');
  assert.equal(sessions.find(s => s.rid === '06n1').runSh.frozen, false);
  assert.equal(sessions.find(s => s.rid === '05n1').runSh.frozen, true, 'a session whose sha is the registered one is the frozen one');
  const lacking = await recordFixture({ hashes: { 'node/web/run.sh': null } });
  await refused(lacking, /templateHashes has no entry for node\/web\/run\.sh/);
  const none = await recordFixture();
  const inputs = path.join(none.series, 'inputs.json');
  writeFileSync(inputs, `${JSON.stringify({ ...JSON.parse(readFileSync(inputs, 'utf8')), templateHashes: undefined })}\n`);
  await refused(none, /inputs\.json stores no templateHashes/);
});

test('The_verdict_copy_the_GO_line_names_is_read_and_a_rewritten_pilot_verdicts_changes_nothing_and_a_tampered_copy_is_refused', async () => {
  const f = await recordFixture();
  await ok(f);
  const before = readFileSync(f.options.out, 'utf8');
  assert.equal(JSON.parse(before).pilot.verdictsSha12, f.pilot.hex12, 'the data names the copy by the GO line\'s 12 hex');
  writeFileSync(path.join(f.series, 'derived', 'pilot-verdicts.json'), '{"rewritten":true}\n');
  await ok(f);
  assert.equal(readFileSync(f.options.out, 'utf8'), before, 'a later run of the tool that rewrote pilot-verdicts.json changes nothing the extraction reads');
  const bad = await recordFixture({ tamper: true });
  await refused(bad, new RegExp(`${bad.pilot.hex12}.*(not|differs|hash)`, 's'));
  const noGo = await recordFixture({ noGo: true });
  await refused(noGo, /GO line/);
});

test('The_extraction_is_read_only_deterministic_dated_by_the_ledger_and_opens_no_packet_and_no_verdict_file', async () => {
  const f = await recordFixture();
  mkdirSync(path.join(f.series, 'adjudication-packets'), { recursive: true });
  writeFileSync(path.join(f.series, 'adjudication-packets', 'p1.json'), '{"blind":"b1"}\n');
  writeFileSync(path.join(f.series, 'adjudication', 'step1-verdicts.json'), '{"b1":"spec-ambiguity","reason":"a case"}\n');
  const before = bytesOfTree(f.series);
  chmodSync(path.join(f.series, 'adjudication', 'step1-verdicts.json'), 0);
  chmodSync(path.join(f.series, 'adjudication-packets'), 0);
  await ok(f);
  const first = readFileSync(f.options.out, 'utf8');
  await ok(f, { now: () => new Date('2027-01-01T00:00:00Z') });
  assert.equal(readFileSync(f.options.out, 'utf8'), first, 'a second run gives the same bytes whatever the clock says');
  assert.equal(JSON.parse(first).series.date, '2026-12-06', 'the date is the date of the series\' last ledger entry, never the clock');
  chmodSync(path.join(f.series, 'adjudication-packets'), 0o700);
  chmodSync(path.join(f.series, 'adjudication', 'step1-verdicts.json'), 0o600);
  assert.deepEqual(bytesOfTree(f.series), before, 'not one byte of the series changed');
});

test('The_data_names_the_pairs_their_masks_stamps_and_flags_the_five_spend_lines_and_the_replay_with_the_scans_identity', async () => {
  const specs = defaultSpecs(({ task, stack }) => (task === '08' && stack === 'node' ? { cls: 'void: contaminated', data: false, accepted: false, reach: true, usd: 4 } : {}));
  const f = await recordFixture({ specs: [...specs, specOf({ slot: 6, task: '08', stack: 'node', attempt: 2, usd: 1 })] });
  await ok(f);
  const data = dataOf(f);
  assert.equal(data.pairs.length, 6);
  assert.deepEqual(Object.keys(data.pairs[0]).sort(), ['barrierAtMs', 'flags', 'labels', 'masks', 'round', 'skewsMs', 'slot', 'spawnStamps', 'task', 'unpaired']);
  assert.equal(data.pairs.find(p => p.slot === 6).unpaired, true, 'a pair that holds a re-run is unpaired');
  assert.deepEqual(Object.keys(data.spend.lines), ['pilot', 'A/A', 'data', 'void', 're-run']);
  const lineSum = Object.values(data.spend.lines).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(lineSum - data.spend.ledgerTotal) < 1e-9, 'the five spend lines sum to the ledger');
  assert.deepEqual(data.replay.voids.map(v => [v.rid, v.recordedClass, v.high > 0]), [['08n1', 'void: contaminated', true]], 'the void replayed with the current scan: the scan finds the reach');
  assert.ok(Object.keys(data.replay.scan).length > 3 && Object.values(data.replay.scan).every(h => /^[0-9a-f]{12}$/.test(h)), 'the data names the scan\'s identity');
});

test('A_harness_file_the_tool_imports_that_is_not_the_tags_blob_is_refused_and_nothing_is_written', async () => {
  const f = await recordFixture();
  const file = 'spikes/lang-explore/lib/dummy.mjs';
  writeFiles(f.repo, { [file]: 'export const dummy = 2;\n' });
  await refused(f, new RegExp(`not the blob of the tag.*${file}`, 's'), { harnessFiles: [file] });
  assert.equal(readdirSync(path.dirname(f.options.out), { recursive: true }).length, 0);
});

test('The_quotes_are_read_from_the_parent_at_the_commit_the_pre_registration_quoted_and_are_the_text_byte_for_byte', async () => {
  const f = await recordFixture();
  await ok(f);
  const data = dataOf(f);
  const parent = readFileSync(path.join(f.repo, 'todo', 'PLAN_lang_comparison_v2.md'), 'utf8');
  const claim = data.quotes.blocks['The claim and its stated limit (D73)'];
  assert.ok(claim.length >= 4 && claim.every(line => parent.includes(line)), 'every line of the claim is a line of the parent');
  assert.equal(data.quotes.commit, f.parent, 'the commit the pre-registration quoted');
  assert.deepEqual(Object.keys(data.quotes.threats).sort(), ['T23', 'T25', 'T26', 'T27', 'T28', 'T3', 'T5', 'T6, T9']);
  assert.ok(data.quotes.threats.T26.sentence.includes('task 07'), 'the sentence on the quick run\'s task 07');
});

test('V1_replay_takes_a_series_by_its_exact_name_on_the_command_line_and_never_a_regular_expression', () => {
  const m = seriesMatcher('x-1.a');
  assert.equal(m.test('x-1.a'), true, 'the exact name matches');
  assert.equal(m.test('x-1Xa'), false, 'a dot in the name is a dot, not any character');
  assert.equal(m.test('x-1.a0'), false, 'the name is matched whole');
  assert.equal(replayArgs(['--series', 'x-(1']).pattern.test('x-(1'), true, '--series takes the exact name, also one with a regex character');
  assert.throws(() => replayArgs(['--series-pattern', '^x-']), /unknown argument --series-pattern/, 'a regular expression from the command line is no longer taken');
});

test('V1_replay_keeps_its_default_series_pattern_and_takes_another_as_an_argument', async () => {
  const f = await recordFixture();
  const runs = path.dirname(f.series);
  assert.deepEqual(replayRuns(runs, f.home).series, [], 'by default only v1\'s bare series (s-...) are replayed: the series of this comparison is not');
  assert.deepEqual(replayRuns(runs, f.home, /^x-/).series, [path.basename(f.series)], 'a caller\'s pattern names its own');
  assert.deepEqual(replayRuns(runs, f.home, new RegExp(`^${path.basename(f.series)}$`)).rows.length, 12, 'and replays that series\' sessions that have a stream');
});

// The fix of 2026-12-17: `record.json`'s `explore.passes` is the COUNT of passes completed and `explore.kind` the session's kind (`data`); the real series crashed both tools, whose fixtures had the other shape.
test('A_row_takes_its_attempts_from_the_pass_files_and_its_kind_from_the_task_and_a_pass_file_missing_or_an_unknown_task_is_refused', async () => {
  const f = await recordFixture();
  await ok(f);
  const row = dataOf(f).sessions.find(s => s.rid === '05c1');
  assert.equal(row.kind, 'daemon', 'the task\'s kind, never the record\'s explore.kind (data)');
  assert.deepEqual(row.passes.map(p => [p.n, p.attempts, p.completed]), Array.from({ length: 10 }, (_, i) => [i + 1, 1, 1]), 'one completed attempt in each of the ten passes, from the pass files');
  const missing = await recordFixture();
  const passes = path.join(missing.series, 's', '05c1', 'score', 'passes');
  rmSync(path.join(passes, readdirSync(passes).sort().at(-1)));
  await refused(missing, /05c1: 9 pass\(es\) have a completed attempt file, and record\.json says 10 completed/);
  const unknown = await recordFixture();
  const mapFile = path.join(unknown.series, 'run-map.json');
  const map = JSON.parse(readFileSync(mapFile, 'utf8'));
  writeFileSync(mapFile, JSON.stringify({ ...map, sessions: { ...map.sessions, '05c1': { ...map.sessions['05c1'], task: '09' } } }));
  await refused(unknown, /05c1: task 09 is not a task of the series: the tasks are 04, 05, 06, 07, 08, 10/);
});
