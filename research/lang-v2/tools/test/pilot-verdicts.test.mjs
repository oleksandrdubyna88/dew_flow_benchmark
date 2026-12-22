// The pilot's GO table tool (F3.S2, PR 7; scenarios 80 to 89 and 92c of the stories document): the rows are read from the registered `pilot-rules.json` at the tag and computed over a fixture series built here; no private file is read.
import assert from 'node:assert/strict';
import { harnessIdentity } from '../../../../spikes/minigit-bench/lib/prereg-guard.mjs';
import { STAGE_HARNESS_LISTS } from '../../../../spikes/lang-explore/lib/stage-lists.mjs';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { parseStageAmendments } from '../../../../spikes/lang-explore/lib/stage-amendments.mjs';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { REPO } from '../../../../spikes/lang-explore/lib/paths.mjs';
import { PREREG, REGISTERED, SESSIONS, amendmentsFile, capLine, goAmendments, goFixture, goodRecord, handLine } from './fixture.mjs';
import { sha256Of } from '../boundary.mjs';
import { IMPLEMENTED_RULES_SHA256 } from '../pilot-rules.mjs';
import { pilotVerdicts } from '../pilot-verdicts.mjs';
import { pilotFigures } from '../pilot-rows-own.mjs';

const leaf = value => ({ known: true, value });
const GO_LINE = /^2026-12-03 \| pilot \| GO \| verdicts:[0-9a-f]{12} \| the team lead$/;
const hasGoLine = lines => lines.some(l => l.includes('| pilot | GO |'));
const text = result => result.lines.join('\n');
const rowOf = (result, id) => result.lines.findIndex(l => l.startsWith(`${id} `));
const rowText = (result, id) => result.lines.slice(rowOf(result, id), rowOf(result, id) + 3).join('\n');

/** The pilot's run over a fixture: `over` replaces what the options carry, `amend` the text of the amendments file. */
async function run(f, over = {}) {
  return pilotVerdicts({ series: f.series, amendments: f.amendments, ...f.options, ...over });
}

/** The records of the fixture with one session's record replaced. */
const recordsWith = (rid, record) => id => (id === rid ? record : goodRecord());
const costRecord = (usd, extra = {}) => goodRecord({ cost: { ...goodRecord().cost, brokerUsd: leaf(usd), cliTotalUsd: leaf(usd), stopRuleUsd: leaf(usd), ...extra } });
const registered = (file, change) => ({ [file]: `${JSON.stringify(change(JSON.parse(REGISTERED[file])), null, 2)}\n` });
const without = (map, ...keys) => Object.fromEntries(Object.entries(map).filter(([k]) => !keys.includes(k)));
const RULES = `${PREREG}/pilot-rules.json`;

test('GO_needs_every_row_to_hold_and_a_by_hand_row_without_its_dated_line_is_NO_GO', async () => {
  const f = await goFixture();
  const go = await run(f);
  assert.equal(go.exit, 0, text(go));
  assert.match(text(go), /VERDICT: GO/);
  const lacking = await goFixture();
  const noLine = amendmentsFile(goAmendments().split('\n').filter(l => !l.includes('| G-10 |') || !l.includes('wbn000')).join('\n'));
  const nogo = await run(lacking, { amendments: noLine });
  assert.equal(nogo.exit, 2, 'a by-hand row without its dated line is NO GO');
  assert.match(text(nogo), /VERDICT: NO GO/);
  assert.match(rowText(nogo, 'G-10'), /no dated G-10 line for wbn000/, 'the session without a line is named');
  const explained = amendmentsFile(`${goAmendments()}\n${handLine({ g: 'G-13', verdict: 'explained', rid: 'dmn000', date: '2026-12-09' })}`);
  const counted = await run(await goFixture(), { amendments: explained });
  assert.equal(counted.exit, 2, 'a line that says explained counts as no line');
  assert.match(rowText(counted, 'G-13'), /dmn000: the dated G-13 line for dmn000 says explained/);
});

test('A_refuted_T1_isolation_or_cap_row_and_alias_drift_are_a_STOP', async () => {
  const t1 = goodRecord({ cost: { ...goodRecord().cost, checks: leaf({ ...goodRecord().cost.checks.value, t1: { status: 'breach' } }) } });
  const isolation = goodRecord({ egress: leaf({ ...goodRecord().egress.value, allowed: { 'evil.example': 1 } }) });
  const drift = goodRecord({ cost: { ...goodRecord().cost, aliases: leaf({ aliases: { opus: 'another-model' }, check: { verdict: 'ok' } }) } });
  const overCap = costRecord(50);
  const cases = [['T1', recordsWith('dmn000', t1), /G-2 +refuted/], ['isolation', recordsWith('wbc000', isolation), /G-8 +refuted/], ['the cap', recordsWith('dmc000', overCap), /G-12 +refuted/], ['alias drift', recordsWith('aa000b', drift), /G-7 +refuted/]];
  for (const [name, records, row] of cases) {
    const stop = await run(await goFixture({ records }));
    assert.equal(stop.exit, 2, name);
    assert.match(text(stop), /VERDICT: STOP/, `${name} is a STOP: ${text(stop)}`);
    assert.match(text(stop), row);
  }
  const plain = goodRecord({ cost: { ...goodRecord().cost, checks: leaf({ ...goodRecord().cost.checks.value, t2: { status: 'breach' } }) } });
  const nogo = await run(await goFixture({ records: recordsWith('dmn000', plain) }));
  assert.match(text(nogo), /VERDICT: NO GO/, 'a refuted T2 is a NO GO and no stop');
  const both = await run(await goFixture({ records: id => (id === 'dmn000' ? plain : id === 'wbc000' ? t1 : goodRecord()) }));
  assert.match(text(both), /VERDICT: STOP/, 'a STOP outranks NO GO');
  const absent = goodRecord({ cost: { ...goodRecord().cost, aliases: { known: false, why: 'none' } } });
  const missing = await run(await goFixture({ records: recordsWith('aa000a', absent) }));
  assert.match(text(missing), /VERDICT: NO GO/, 'a twin without an alias record is refuted, and that is not a stop');
});

test('The_rows_asked_of_every_session_are_asked_of_all_six_pilot_sessions', async () => {
  const t2 = goodRecord({ cost: { ...goodRecord().cost, checks: leaf({ ...goodRecord().cost.checks.value, t2: { status: 'breach' } }) } });
  for (const rid of SESSIONS.map(s => s.rid)) {
    const result = await run(await goFixture({ records: recordsWith(rid, t2) }));
    assert.match(rowText(result, 'G-3'), new RegExp(`refuted[\\s\\S]*${rid}: T2 breach`), `${rid} is asked G-3`);
  }
  const lacking = SESSIONS.filter(s => s.rid !== 'wbn000');
  const missing = await run(await goFixture({ sessions: lacking }));
  assert.equal(missing.exit, 2);
  assert.match(rowText(missing, 'G-1'), /not exercised[\s\S]*the pilot session of task 04 in node has no session in the run-map/, 'a session the series lacks is named, never a hold');
  const rerun = [...SESSIONS, { rid: 'dmc001', kind: 'pilot', task: '10', stack: 'csharp', mask: '0-5', attempt: 2 }];
  const t1 = goodRecord({ cost: { ...goodRecord().cost, checks: leaf({ ...goodRecord().cost.checks.value, t1: { status: 'breach' }, t2: { status: 'breach' } }) } });
  const everyAttempt = await run(await goFixture({ sessions: rerun, records: recordsWith('dmc000', t1) }));
  assert.match(text(everyAttempt), /VERDICT: STOP/, 'G-2 is asked of every attempt: the first attempt that breached T1 is read although a re-run followed');
  assert.match(rowText(everyAttempt, 'G-3'), /G-3 +holds/, 'a row that is not asked of every attempt reads the last attempt: the re-run');
});

test('The_cap_row_reads_at_50_dollars_and_is_not_exercised_with_its_evidence_when_no_session_reached_it', async () => {
  const go = await run(await goFixture());
  assert.match(rowText(go, 'G-12'), /not exercised[\s\S]*no attempt reached the cap \$50[\s\S]*replacing evidence: dated G-12 line/);
  assert.equal(go.exit, 0, 'not exercised with its replacing evidence passes');
  const sevenDollars = await run(await goFixture({ records: recordsWith('dmn000', costRecord(7)) }));
  assert.equal(sevenDollars.exit, 0, 'a session at $7 is far below the registered cap of $50 (v1\'s $6 would have refuted it)');
  const noEvidence = await run(await goFixture(), { amendments: amendmentsFile(goAmendments().split('\n').filter(l => !l.includes('| G-12 |')).join('\n')) });
  assert.equal(noEvidence.exit, 2);
  assert.match(rowText(noEvidence, 'G-12'), /no dated G-12 holds line/);
  const wrongIdentity = amendmentsFile(`${goAmendments().split('\n').filter(l => !l.includes('| G-12 |')).join('\n')}\n2026-12-02 | G-12 | holds | aa000a | the broker proof P-6 and the budget tests green at the harness identity 000000000000 | the judge`);
  assert.match(rowText(await run(await goFixture(), { amendments: wrongIdentity }), 'G-12'), /does not name the series' harness identity/);
  const noProof = amendmentsFile(`${goAmendments().split('\n').filter(l => !l.includes('| G-12 |')).join('\n')}\n2026-12-02 | G-12 | holds | aa000a | the budget tests green at the harness identity ${'16843ca7b224'} | the judge`);
  const withoutProof = await run(await goFixture(), { amendments: noProof });
  assert.equal(withoutProof.exit, 2, 'a replacing line must name the broker proof P-6');
  assert.match(rowText(withoutProof, 'G-12'), /does not name P-6/);
  const killed = goodRecord({ class: 'killed: cap', cost: { ...costRecord(50.2).cost, censoredAtUsd: leaf(50.2) } });
  const atCap = await run(await goFixture({ records: recordsWith('wbc000', killed) }));
  assert.match(rowText(atCap, 'G-12'), /G-12 +holds[\s\S]*wbc000 \(attempt 1\) reached the cap \$50/);
  const notKilled = await run(await goFixture({ records: recordsWith('wbc000', costRecord(50)) }));
  assert.match(text(notKilled), /VERDICT: STOP/, 'a session at the cap that is not killed: cap is a STOP');
  const unread = goodRecord({ cost: { ...goodRecord().cost, stopRuleUsd: { known: false, why: 'gone' } } });
  const cannot = await run(await goFixture({ records: recordsWith('dmc000', unread) }));
  assert.equal(cannot.exit, 2, 'an attempt whose figure cannot be read is NO GO although a replacing line is there');
  assert.match(rowText(cannot, 'G-12'), /cannot tell whether dmc000 \(attempt 1\) reached the cap \$50/);
  assert.doesNotMatch(rowText(cannot, 'G-12'), /replacing evidence/, 'and no replacing evidence is allowed');
});

test('G_16_needs_one_dated_line_per_driver_and_names_the_missing_driver', async () => {
  const dropFor = (rid, g) => amendmentsFile(goAmendments().split('\n').filter(l => !(l.includes(`| ${g} |`) && l.includes(` | ${rid} | `))).join('\n'));
  const noDaemon = await run(await goFixture(), { amendments: dropFor('dmc000', 'G-16') });
  assert.equal(noDaemon.exit, 2);
  assert.match(rowText(noDaemon, 'G-16'), /the daemon checks \(task 10\): no dated G-16 line on a pilot session of task 10/);
  assert.doesNotMatch(rowText(noDaemon, 'G-16'), /the TCP driver \(task 05\): no dated/, 'only the missing driver is named');
  const wrongTask = amendmentsFile(`${goAmendments().split('\n').filter(l => !l.includes('| G-16 |')).join('\n')}\n${['aa000a', 'aa000b', 'aa000a'].map(rid => handLine({ g: 'G-16', rid })).join('\n')}`);
  const misplaced = await run(await goFixture(), { amendments: wrongTask });
  assert.match(rowText(misplaced, 'G-16'), /the daemon checks \(task 10\): no dated G-16 line[\s\S]*the HTTP driver \(task 04\): no dated G-16 line/, 'a line on a session of another task covers no driver');
  const refutedLine = amendmentsFile(`${goAmendments()}\n${handLine({ g: 'G-16', verdict: 'refuted', rid: 'wbn000', date: '2026-12-09' })}`);
  assert.match(rowText(await run(await goFixture(), { amendments: refutedLine }), 'G-16'), /G-16 +refuted/);
});

test('G_17_is_computed_from_the_registry_and_holds_only_with_twelve_registered_references_at_the_one_value', async () => {
  const MEMORY = 'spikes/lang-explore/inputs/memory-limit.json';
  const PACKAGES = 'spikes/lang-explore/inputs/packages.json';
  const STATES = 'spikes/lang-bench/inputs/specs.d/spec-states.json';
  const holds = await run(await goFixture());
  assert.match(rowText(holds, 'G-17'), /G-17 +holds/);
  const eleven = await run(await goFixture({ repoOver: registered(MEMORY, m => ({ ...m, registration: { ...m.registration, references: m.registration.references.slice(1) } })) }));
  assert.match(rowText(eleven, 'G-17'), /refuted[\s\S]*does not hold exactly 12 references/);
  const otherValue = await run(await goFixture({ repoOver: registered(MEMORY, m => ({ ...m, bytes: 1073741824, mib: 1024 })) }));
  assert.match(rowText(otherValue, 'G-17'), /memory-limit.json bytes is not 536870912/);
  const moved = await run(await goFixture({ repoOver: registered(PACKAGES, p => ({ ...p, 10: { ...p['10'], refsTreeSha256: { ...p['10'].refsTreeSha256, node: 'f'.repeat(64) } } })) }));
  assert.match(rowText(moved, 'G-17'), /the tree hash of task 10 in node is not packages.json 10.refsTreeSha256.node/);
  const verdict = await run(await goFixture({ repoOver: registered(PACKAGES, p => ({ ...p, '04': { ...p['04'], referenceVerdicts: { csharp: 'accepted', node: 'rejected' } } })) }));
  assert.match(rowText(verdict, 'G-17'), /04.referenceVerdicts.node is not accepted/);
  const notCaught = await run(await goFixture({ packagesOver: { '06': { caught: 35, notCaught: ['x'] } } }));
  assert.match(rowText(notCaught, 'G-17'), /task 06, items.witnesses: not every witness was caught[\s\S]*notCaught is not empty/);
  const state = await run(await goFixture({ repoOver: registered(STATES, s => ({ ...s, freeze: { ...s.freeze, state: 'provisional' } })) }));
  assert.match(rowText(state, 'G-17'), /spec-states.json freeze.state is not accepted/);
  const gated = await run(await goFixture(), { gated: () => ({ ...Object.fromEntries(['04', '05', '06', '07', '08', '10'].map(t => [t, []])), 10: ['task 10 spec before the freeze commit has another sha256'] }) });
  assert.match(rowText(gated, 'G-17'), /task 10 spec before the freeze commit has another sha256/);
  for (const result of [eleven, notCaught, gated]) assert.equal(result.exit, 2);
});

test('G_18_reports_the_cross_check_figure_beside_50_dollars_and_binds_nothing', async () => {
  const records = id => (id === 'wbn000' ? costRecord(40) : id === 'wbc000' ? costRecord(20) : goodRecord());
  const result = await run(await goFixture({ records }));
  assert.match(rowText(result, 'G-18'), /of the web tasks 80, beside the fixed cap \$50; it binds nothing/, 'twice the larger settled cost of the two web sessions');
  assert.match(rowText(result, 'G-18'), /the daemon tasks is 3 /);
  assert.equal(result.exit, 0, 'a cross-check figure above the cap changes no verdict');
  const unreadable = goodRecord({ cost: { ...goodRecord().cost, stopRuleUsd: { known: false, why: 'x' } } });
  const nogo = await run(await goFixture({ records: recordsWith('wbc000', unreadable) }));
  assert.match(rowText(nogo, 'G-18'), /not exercised[\s\S]*wbc000: its stamped stream, its start, its stop-rule figure or its class cannot be read/);
  assert.equal(nogo.exit, 2);
});

test('The_stall_must_exceed_the_longest_quiet_gap_of_any_pilot_session', async () => {
  const long = await run(await goFixture({ quietGapMs: 2_700_000 }));
  assert.equal(long.exit, 2, 'a gap equal to the registered stall of 45 minutes is not below it');
  assert.match(rowText(long, 'G-18'), /its longest quiet gap 2700000 ms is not below the stall 2700000 ms/);
  assert.match(text(long), /longest quiet gap of the pilot: 2700000 ms \(/, 'the print names the longest quiet gap');
  assert.match(text(long), /longest wall of the pilot: 12000 ms \(/, 'and the longest wall');
  const raised = amendmentsFile(`${goAmendments()}\n${capLine({ stallMs: 3_600_000 })}`);
  const fixed = await run(await goFixture({ quietGapMs: 2_700_000 }), { amendments: raised });
  assert.equal(fixed.exit, 0, 'the stall of the one dated caps line is the stall in force');
  assert.match(text(fixed), /the stall in force: 3600000 ms/);
  const twice = amendmentsFile(`${goAmendments()}\n${capLine({ stallMs: 3_600_000 })}\n${capLine({ date: '2026-12-04', stallMs: 5_400_000 })}`);
  const refused = await run(await goFixture(), { amendments: twice });
  assert.equal(refused.exit, 4, 'two caps lines leave open which is in force: a refusal');
  assert.match(text(refused), /2 caps lines/);
});

test('The_twin_spread_is_recorded_and_never_gates', async () => {
  const records = id => (id === 'aa000b' ? costRecord(40, { }) : goodRecord());
  const result = await run(await goFixture({ records }));
  assert.match(rowText(result, 'G-9'), /G-9 +recorded[\s\S]*"costRatio":26\.666/);
  assert.equal(result.exit, 0, 'a large spread does not gate');
  const bare = goodRecord({ quality: {}, time: { ...goodRecord().time, modelApiMs: { known: false, why: 'x' } } });
  const missing = await run(await goFixture({ records: recordsWith('aa000b', bare) }));
  assert.match(rowText(missing, 'G-9'), /G-9 +recorded/, 'a spread that cannot be taken is recorded as missing');
  assert.doesNotMatch(text(missing), /rows that do not pass: .*G-9/);
});

test('The_tool_prints_the_GO_line_with_the_hash_of_the_file_it_wrote_and_writes_no_line_itself', async () => {
  const f = await goFixture();
  const before = createHash('sha256').update(readFileSync(f.amendments)).digest('hex');
  const result = await run(f);
  const line = result.lines.at(-1);
  assert.match(line, GO_LINE, 'the last line is the dated line to write');
  const hex = /verdicts:([0-9a-f]{12})/.exec(line)[1];
  const copy = path.join(f.series, 'derived', `pilot-verdicts-${hex}.json`);
  assert.ok(existsSync(copy), 'the line names the immutable copy');
  assert.equal(createHash('sha256').update(readFileSync(copy)).digest('hex').slice(0, 12), hex, 'by the sha256 of its bytes');
  assert.equal(readFileSync(copy, 'utf8'), readFileSync(path.join(f.series, 'derived', 'pilot-verdicts.json'), 'utf8'), 'and it holds the bytes of the brief\'s path');
  assert.equal(createHash('sha256').update(readFileSync(f.amendments)).digest('hex'), before, 'the tool writes no line itself');
  const parsed = parseStageAmendments(`${line}\n`);
  assert.equal(parsed.malformed.length, 0, 'the printed line is a line the harness reads');
  assert.equal(parsed.pilotGo[0].verdicts12, hex);
  assert.equal(result.exit, 0);
});

test('A_NO_GO_a_STOP_and_a_refusal_never_print_the_GO_line', async () => {
  const nogo = await run(await goFixture(), { amendments: amendmentsFile(goAmendments().split('\n').filter(l => !l.includes('| G-13 |')).join('\n')) });
  const stop = await run(await goFixture({ records: recordsWith('dmn000', costRecord(50)) }));
  const refused = await run(await goFixture(), { tag: 'prereg/not-a-tag' });
  for (const [name, result, exit] of [['NO GO', nogo, 2], ['STOP', stop, 2], ['a refusal', refused, 4]]) {
    assert.equal(result.exit, exit, name);
    assert.equal(hasGoLine(result.lines), false, `${name} prints no GO line`);
    assert.doesNotMatch(text(result), /verdicts:[0-9a-f]{12}/, `${name} names no verdicts hash`);
  }
  const f = await goFixture();
  const linked = tmpDir('lv2-elsewhere');
  symlinkSync(linked, path.join(f.series, 'derived'));
  const unwritten = await run(f);
  assert.equal(unwritten.exit, 4, 'a GO whose artefact could not be written is no GO line');
  assert.equal(hasGoLine(unwritten.lines), false);
  assert.deepEqual(readdirSync(linked), [], 'nothing was written through the link');
});

test('A_later_run_keeps_the_earlier_immutable_copy_and_each_GO_line_names_its_own_copy', async () => {
  const f = await goFixture();
  const first = await run(f);
  const second = await run(f, { now: () => new Date('2026-12-04T09:00:00Z') });
  const [one, two] = [first, second].map(r => /verdicts:([0-9a-f]{12})/.exec(r.lines.at(-1))[1]);
  assert.notEqual(one, two, 'the artefact names its time, so a later run is another file');
  const copies = readdirSync(path.join(f.series, 'derived')).filter(n => /^pilot-verdicts-[0-9a-f]{12}\.json$/.test(n)).sort();
  assert.deepEqual(copies, [`pilot-verdicts-${one}.json`, `pilot-verdicts-${two}.json`].sort(), 'both copies are there');
  assert.equal(createHash('sha256').update(readFileSync(path.join(f.series, 'derived', `pilot-verdicts-${one}.json`))).digest('hex').slice(0, 12), one, 'the earlier copy is as it was written');
  assert.equal(JSON.parse(readFileSync(path.join(f.series, 'derived', 'pilot-verdicts.json'), 'utf8')).computedAt, '2026-12-04T09:00:00.000Z', 'the brief\'s path is rewritten at each run');
  const again = await run(f, { now: () => new Date('2026-12-04T09:00:00Z') });
  assert.equal(again.exit, 0, 'the same run again is the same copy and no error');
});

test('A_row_or_a_rule_the_registered_file_leaves_open_is_a_refusal_and_never_a_default', async () => {
  const rules = () => JSON.parse(REGISTERED[RULES]);
  const edit = change => ({ [RULES]: `${JSON.stringify(change(rules()), null, 2)}\n` });
  const row = (r, id, fn) => ({ ...r, rows: r.rows.map(x => (x.id === id ? fn(x) : x)) });
  const cases = [
    ['an unknown row id', edit(r => ({ ...r, rows: [...r.rows, { ...r.rows[0], id: 'G-99' }] })), /row G-99: the tool does not know this row/],
    ['a row the file does not hold', edit(r => ({ ...r, rows: r.rows.filter(x => x.id !== 'G-6') })), /row G-6: the file does not hold it/],
    ['a blank threshold', edit(r => row(r, 'G-3', x => ({ ...x, threshold: ' ' }))), /row G-3: threshold is missing or empty/],
    ['an open stop rule', edit(r => row(r, 'G-2', x => ({ ...x, stopsWhenRefuted: null }))), /row G-2: stopsWhenRefuted is open in the file, the tool implements true/],
    ['a changed mode', edit(r => row(r, 'G-10', x => ({ ...x, mode: 'computed' }))), /row G-10: mode is "computed" in the file, the tool implements by hand/],
    ['a not exercised rule that became open', edit(r => row(r, 'G-12', x => ({ ...x, notExercised: false }))), /row G-12: notExercised is false in the file, the tool implements text/],
    ['no go section', edit(r => without(r, 'go')), /go is missing/],
    ['no sampler rule', edit(r => ({ ...r, pilot: without(r.pilot, 'sampler') })), /pilot.sampler is missing or empty/],
  ];
  for (const [name, repoOver, why] of cases) {
    const edited = repoOver[RULES];
    const result = await run(await goFixture({ repoOver }), edited === undefined || edited === null ? {} : { rulesSha256: sha256Of(edited) });
    assert.equal(result.exit, 4, name);
    assert.match(text(result), why, name);
    assert.equal(hasGoLine(result.lines), false);
  }
  const noInterval = await run(await goFixture({ repoOver: registered('spikes/minigit-bench/inputs/quiet.json', q => without(q, 'intervalMs')) }));
  assert.match(text(noInterval), /quiet.json states no intervalMs/, 'the sampler\'s interval is not defaulted to a figure of v1\'s');
  const noCap = await run(await goFixture({ repoOver: registered('spikes/lang-explore/inputs/explore.json', e => ({ ...e, caps: without(e.caps, 'capUsd') })) }));
  assert.match(text(noCap), /explore.json states no caps.capUsd/);
  const noRules = await run(await goFixture({ repoOver: { [RULES]: null } }));
  assert.match(text(noRules), /pilot-rules.json is not at the tag's commit/);
});

test('A_series_with_no_pilot_session_is_NO_GO_with_every_row_asked_of_a_session_not_exercised_and_no_GO_line', async () => {
  const result = await run(await goFixture({ sessions: [] }));
  assert.equal(result.exit, 2);
  assert.equal(hasGoLine(result.lines), false);
  for (const id of ['G-1', 'G-2', 'G-3', 'G-5', 'G-6', 'G-8', 'G-11', 'G-13', 'G-18']) assert.match(rowText(result, id), new RegExp(`${id} +not exercised`), id);
  assert.match(rowText(result, 'G-7'), /G-7 +refuted[\s\S]*the A\/A needs two twins, found 0/, 'fewer than two twins is refuted, and no stop');
  assert.match(rowText(result, 'G-12'), /G-12 +not exercised/);
  assert.doesNotMatch(rowText(result, 'G-12'), /replacing evidence/, 'a series without sessions has no evidence of the cap');
  assert.doesNotMatch(text(result), /VERDICT: STOP/);
  assert.match(text(result), /longest quiet gap of the pilot: not known/);
});

test('G_14_reads_the_free_rehearsal_series_made_at_the_tags_harness_identity', async () => {
  const none = await run(await goFixture({ noRehearsal: true }));
  assert.match(rowText(none, 'G-14'), /not exercised[\s\S]*no Stage 1 rehearsal series made at the tag's harness identity was found/);
  assert.equal(none.exit, 2);
  const absent = await run(await goFixture({ rehearsalOver: { rh10c: { run: { harnessIdentity: leaf('0'.repeat(64)) } } } }));
  assert.match(rowText(absent, 'G-14'), /G-14 +refuted[\s\S]*run.harnessIdentity is not the manifest's/);
  const lacks = await run(await goFixture({ rehearsalOver: { rh04n: { cost: {} } } }));
  assert.match(rowText(lacks, 'G-14'), /G-14 +refuted[\s\S]*the record lacks/);
});

test('The_amendments_the_tool_read_are_named_by_their_sha256_in_the_artefact', async () => {
  const f = await goFixture();
  await run(f);
  const artefact = JSON.parse(readFileSync(path.join(f.series, 'derived', 'pilot-verdicts.json'), 'utf8'));
  assert.equal(artefact.amendments.sha256, createHash('sha256').update(readFileSync(f.amendments)).digest('hex'));
  assert.equal(artefact.verdict, 'GO');
  assert.deepEqual(artefact.sessions.pilot.toSorted(), ['dmc000', 'dmn000', 'wbc000', 'wbn000']);
});

/** The repository's own committed smoke fixture of the pinned CLI, the price file and the policy of the pre-registration, as files of a fixture repository. */
function smokeFiles() {
  const fixture = 'spikes/minigit-bench/test/fixtures/real/claude-2.1.329-bare-smoke';
  const names = readdirSync(path.join(REPO, fixture), { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(REPO, path.join(e.parentPath, e.name)));
  const prices = readdirSync(path.join(REPO, PREREG)).filter(n => /^prices-\d{4}-\d{2}-\d{2}\.json$/.test(n)).map(n => `${PREREG}/${n}`);
  return Object.fromEntries([...names, ...prices, `${PREREG}/crosscheck-policy.json`].map(rel => [rel, readFileSync(path.join(REPO, rel), 'utf8')]));
}

test('G_4_has_its_subagent_half_replaced_by_the_smoke_fixture_of_the_pinned_CLI_read_at_the_tag_and_only_by_it', async () => {
  const noChildren = goodRecord({ time: { ...goodRecord().time, children: leaf({ launched: 0 }) } });
  const records = () => noChildren;
  const none = await run(await goFixture({ records }));
  assert.match(rowText(none, 'G-4'), /G-4 +not exercised[\s\S]*no twin launched a subagent/, 'with no smoke evidence the subagent half is not exercised');
  assert.doesNotMatch(rowText(none, 'G-4'), /replacing evidence/);
  assert.equal(none.exit, 2);
  const f = await goFixture({ records, repoOver: smokeFiles() });
  const replaced = await run(f, { smoke: undefined });
  assert.match(rowText(replaced, 'G-4'), /replacing evidence: the subagent half: the E2.S2 smoke fixture's B-T1 on CLI 2.1.329 \(test\/fixtures\/real\/claude-2.1.329-bare-smoke\)/, text(replaced));
  assert.equal(replaced.exit, 0, 'a replacing evidence that is named passes G-4');
  const moved = await goFixture({ records, repoOver: smokeFiles() });
  writeFileSync(path.join(moved.repo, 'spikes/minigit-bench/test/fixtures/real/claude-2.1.329-bare-smoke/SMOKE.md'), 'edited after the tag\n');
  const refused = await run(moved, { smoke: undefined });
  assert.doesNotMatch(rowText(refused, 'G-4'), /replacing evidence/, 'a fixture that is not the tag\'s bytes replaces nothing');
  assert.equal(refused.exit, 2);
});

// ---- PR 7 review fixes ----------------------------------------------------------------------------------------------------

const SMOKE_DIR = 'test/fixtures/real/claude-2.1.329-bare-smoke';
const noChildrenRecord = () => goodRecord({ time: { ...goodRecord().time, children: leaf({ launched: 0 }) } });
const smokeSeam = over => () => ({ ok: true, cli: '2.1.329', fixture: SMOKE_DIR, observed: 'T3 pass, T4 pass', ...over });
const withChecks = (change, base = goodRecord()) => goodRecord({ cost: { ...base.cost, checks: leaf(change(base.cost.checks.value)) } });

test('G_4_shows_what_it_read_when_the_smoke_fixture_replaces_the_subagent_half_and_a_failing_B_T1_is_NO_GO_with_fallback_t2', async () => {
  const f = await goFixture({ records: noChildrenRecord, repoOver: smokeFiles() });
  writeFileSync(path.join(f.repo, 'spikes/lang-explore/inputs/prereg/crosscheck-policy.json'), readFileSync(path.join(f.repo, 'spikes/lang-explore/inputs/prereg/crosscheck-policy.json'), 'utf8').replace('"reason": "', '"reason": "amended in force: '));
  const used = await run(f, { smoke: undefined });
  const row = rowText(used, 'G-4');
  assert.equal(used.exit, 0, text(used));
  assert.match(row, /aa000a: T3 pass, T4 pass, 0 subagent\(s\) launched; aa000b: T3 pass, T4 pass, 0 subagent\(s\) launched/, 'the twins\' statuses and launch counts');
  assert.match(row, new RegExp(`tag ${f.commit.slice(0, 12)}`), 'the tag commit');
  assert.match(row, /fixture folder claude-2.1.329-bare-smoke/, 'the fixture folder');
  assert.match(row, /pinned CLI 2.1.329 and the fixture's cliVersion 2.1.329/, 'both CLI versions');
  assert.match(row, /B-T1 recomputed with the tagged prices and policy: 1 main and 1 subagent transcript/, 'and B-T1');
  assert.match(row, /the frozen sentence that the only fixture at the tag is 2.1.310 is contradicted by the tagged folder claude-2.1.329-bare-smoke; the row's general rule is applied/);
  assert.match(text(used), /T3 rule: stop/, 'the T3 rule follows from the evidence');
  assert.match(readFileSync(path.join(f.series, 'derived', 'pilot-verdicts.json'), 'utf8'), /contradicted by the tagged folder claude-2.1.329-bare-smoke/, 'the artefact carries the same sentence');
  const failing = await run(await goFixture({ records: noChildrenRecord }), { smoke: smokeSeam({ ok: false, observed: 'T3 breach' }) });
  assert.equal(failing.exit, 2, 'a recomputed B-T1 that fails is NO GO');
  assert.match(rowText(failing, 'G-4'), /G-4 +not exercised/);
  assert.doesNotMatch(rowText(failing, 'G-4'), /replacing evidence/);
  assert.match(text(failing), /T3 rule: fallback-t2/, 'and the T3 rule is the fallback');
});

test('A_twin_without_time_children_or_a_T3_or_T4_status_is_not_exercised_for_G_4_and_NO_GO', async () => {
  const noChildren = goodRecord({ time: without(goodRecord().time, 'children') });
  const cases = [['time.children', recordsWith('aa000a', noChildren), /aa000a: lacks time.children/], ['t4.status', recordsWith('aa000b', withChecks(c => without(c, 't4'))), /aa000b: lacks cost.checks t4.status/], ['t3.status', recordsWith('aa000b', withChecks(c => ({ ...c, t3: {} }))), /aa000b: lacks cost.checks t3.status/]];
  for (const [name, records, why] of cases) {
    const result = await run(await goFixture({ records }), { smoke: smokeSeam({}) });
    assert.equal(result.exit, 2, `${name}: a twin without it is NO GO although the smoke fixture is there`);
    assert.match(rowText(result, 'G-4'), /G-4 +not exercised/, name);
    assert.match(rowText(result, 'G-4'), why, name);
  }
});

test('A_dated_refuted_G_12_line_refutes_whatever_later_line_exists_and_is_a_STOP', async () => {
  const lines = [
    ['a later holds line for the same session', [handLine({ g: 'G-12', verdict: 'refuted', rid: 'dmn000', date: '2026-12-02' }), handLine({ g: 'G-12', rid: 'dmn000', date: '2026-12-09', evidence: `P-6 and the budget tests at ${HARNESS_12}` })]],
    ['the P-6 line of the same session dated later', [handLine({ g: 'G-12', verdict: 'refuted', rid: 'aa000a', date: '2026-12-01' })]],
    ['a refuted line dated after the holds line', [handLine({ g: 'G-12', verdict: 'refuted', rid: 'wbc000', date: '2026-12-20' })]],
  ];
  for (const [name, extra] of lines) {
    const result = await run(await goFixture({ extra }));
    assert.match(text(result), /VERDICT: STOP/, `${name}: ${text(result)}`);
    assert.match(rowText(result, 'G-12'), /G-12 +refuted/, name);
  }
});

const HARNESS_12 = '16843ca7b224';

test('A_missing_broker_or_envelope_total_makes_G_5_not_exercised_and_NO_GO_never_a_hold_from_the_T5_status', async () => {
  for (const key of ['brokerUsd', 'cliTotalUsd']) {
    const record = goodRecord({ cost: { ...goodRecord().cost, [key]: { known: false, why: 'gone' } } });
    const result = await run(await goFixture({ records: recordsWith('dmn000', record) }));
    assert.equal(result.exit, 2, key);
    assert.match(rowText(result, 'G-5'), /G-5 +not exercised/, key);
    assert.match(rowText(result, 'G-5'), new RegExp(`dmn000 lacks cost.${key}`), key);
  }
});

test('The_G_12_replacing_evidence_names_the_series_harness_identity_and_never_the_latest_instrument_lines', async () => {
  const base = goAmendments().split('\n').filter(l => !l.includes('| G-12 |')).join('\n');
  const fixture = await goFixture();
  // since epoch 11 a harness line begins its reason with the commit it accepted, and PR 7b checks that its 12 hex is that commit's harness identity:
  // here the fixture's own commit, so the tool's imports still pass, and its identity is not the series' own
  const other = (await harnessIdentity(fixture.repo, STAGE_HARNESS_LISTS, fixture.commit)).value.slice(0, 12);
  assert.notEqual(other, HARNESS_12);
  const instrument = `2026-12-04 | instrument | harness:${other} | commit:${fixture.commit} a later accepted instrument line (G-12)`;
  const onOther = amendmentsFile(`${base}\n${instrument}\n2026-12-05 | G-12 | holds | aa000a | the broker proof P-6 and the budget tests at ${other} | the judge`);
  const refused = await run(fixture, { amendments: onOther });
  assert.equal(refused.exit, 2, 'a line that names the latest instrument line\'s identity is no evidence');
  assert.match(rowText(refused, 'G-12'), /does not name the series' harness identity 16843ca7b224/);
  const onSeries = amendmentsFile(`${base}\n${instrument}\n2026-12-05 | G-12 | holds | aa000a | the broker proof P-6 and the budget tests at ${HARNESS_12} | the judge`);
  assert.equal((await run(await goFixture(), { amendments: onSeries })).exit, 0, 'and one that names the series\' own identity is');
});

test('Alias_drift_of_the_one_twin_there_is_is_a_STOP_and_fewer_than_two_twins_without_drift_is_a_NO_GO', async () => {
  const drift = goodRecord({ cost: { ...goodRecord().cost, aliases: leaf({ aliases: { opus: 'another-model' }, check: { verdict: 'ok' } }) } });
  const oneTwin = SESSIONS.filter(s => s.rid !== 'aa000b');
  const stop = await run(await goFixture({ sessions: oneTwin, records: recordsWith('aa000a', drift) }));
  assert.match(text(stop), /VERDICT: STOP/, 'the drift of the twin there is outranks the missing twin');
  assert.match(rowText(stop, 'G-7'), /alias drift: opus -> another-model/);
  const plain = await run(await goFixture({ sessions: oneTwin }));
  assert.match(text(plain), /VERDICT: NO GO/);
  assert.match(rowText(plain, 'G-7'), /G-7 +refuted[\s\S]*the A\/A needs two twins, found 1/);
});

test('A_rules_file_whose_bytes_are_not_the_registered_ones_is_a_refusal_naming_both_hashes', async () => {
  const edited = `${REGISTERED[RULES]} `;
  const result = await run(await goFixture({ repoOver: { [RULES]: edited } }));
  assert.equal(result.exit, 4);
  assert.match(text(result), new RegExp(`sha256 ${sha256Of(edited)}[\\s\\S]*${IMPLEMENTED_RULES_SHA256}`), 'the hash of the bytes at the tag and the hash the tool implements');
  assert.equal(hasGoLine(result.lines), false);
  assert.equal(IMPLEMENTED_RULES_SHA256, sha256Of(REGISTERED[RULES]), 'the registered file is the one the tool implements');
});

test('The_quiet_gap_includes_the_silent_tail_to_the_end_time_and_an_unreadable_end_time_is_unknown', async () => {
  const tail = await run(await goFixture({ tailMs: 2_800_000 }));
  assert.equal(tail.exit, 2, 'a silent tail longer than the stall of 45 minutes is a gap');
  assert.match(rowText(tail, 'G-18'), /its longest quiet gap 2800000 ms is not below the stall 2700000 ms/);
  const short = await run(await goFixture({ tailMs: 2_000_000 }));
  assert.equal(short.exit, 0, 'a tail below the stall is fine');
  const noEnd = await run(await goFixture({ withEnd: false }));
  assert.equal(noEnd.exit, 2, 'a session whose end time cannot be read has no quiet gap that is known');
  assert.match(rowText(noEnd, 'G-18'), /G-18 +not exercised[\s\S]*cannot be read/);
});

test('The_longest_quiet_gap_of_a_stream_of_two_hundred_thousand_lines_is_computed_without_spreading_it', () => {
  const start = Date.parse('2026-12-01T10:00:00Z');
  const stamped = Array.from({ length: 200_000 }, (_, i) => ({ t: start + 10 + i * 7, line: '{}' }));
  const session = { rid: 'long', entry: { task: '05' }, record: goodRecord(), loaded: { meta: { startedAt: new Date(start).toISOString(), endedAt: new Date(start + 10 + 199_999 * 7 + 90_000).toISOString() }, stamped } };
  const figures = pilotFigures({ ctx: { aa: [session], pilot: [], map: { caps: { capUsd: 50 } } }, state: { pilot: { daemon: '10', web: '04' } }, stallMs: 2_700_000 });
  assert.deepEqual(figures.longestGap, { rid: 'long', ms: 90_000 }, 'the tail after the last line is the longest gap');
});

test('A_package_record_is_the_run_the_registry_row_was_written_from_and_never_the_newest', async () => {
  const holds = await run(await goFixture());
  assert.match(rowText(holds, 'G-17'), /G-17 +holds/, 'a newer run that differs from the row is not read');
  const none = await run(await goFixture({ onlyDecoy: true }));
  assert.match(rowText(none, 'G-17'), /G-17 +refuted[\s\S]*no complete run of the package of task 04 holds what the registry row of task 04 copied from its record/);
  assert.equal(none.exit, 2);
  const two = await run(await goFixture({ extraMatching: true }));
  assert.match(rowText(two, 'G-17'), /the registry row of task 04 is matched by more than one run \(20261118T102209Z-78656cf2, 20261119T000000Z-aaaaaaaa\)/, 'two runs that match are a refusal to choose');
  const f = await goFixture();
  await run(f);
  const artefact = JSON.parse(readFileSync(path.join(f.series, 'derived', 'pilot-verdicts.json'), 'utf8'));
  assert.equal(artefact.reads.filter(r => /^home:rsd\/lang-v2\/explore\/package-\d\d\/20261118T102209Z-78656cf2\/record.json$/.test(r.path)).length, 6, 'exactly the six registered runs are fingerprinted');
});

test('A_malformed_line_of_the_samplers_file_is_a_refusal_naming_the_file_and_the_line', async () => {
  const f = await goFixture();
  const file = path.join(f.series, 'pairs', 'p0-cpu.ndjson');
  writeFileSync(file, `${readFileSync(file, 'utf8').split('\n').slice(0, 2).join('\n')}\n{"t": 12\n${readFileSync(file, 'utf8').split('\n').slice(2).join('\n')}`);
  const result = await run(f);
  assert.equal(result.exit, 4);
  assert.match(text(result), /pairs\/p0-cpu.ndjson line 3 is not JSON/);
});

test('A_linked_input_file_is_refused_before_it_is_read', async () => {
  const f = await goFixture();
  const elsewhere = tmpDir('lv2-link-target');
  writeFileSync(path.join(elsewhere, 'record.json'), readFileSync(path.join(f.series, 's', 'dmn000', 'record.json')));
  rmSync(path.join(f.series, 's', 'dmn000', 'record.json'));
  symlinkSync(path.join(elsewhere, 'record.json'), path.join(f.series, 's', 'dmn000', 'record.json'));
  const result = await run(f);
  assert.equal(result.exit, 4);
  assert.match(text(result), /s\/dmn000\/record.json is a link: a tool reads no file through a link/);
  assert.equal(hasGoLine(result.lines), false);
});

test('A_malformed_stored_file_is_a_refusal_with_a_sentence_and_never_a_stack_trace', async () => {
  const partition = goodRecord({ time: { ...goodRecord().time, partition: leaf({ unattributed: 0 }) } });
  const result = await run(await goFixture({ records: recordsWith('dmn000', partition) }));
  assert.equal(result.exit, 4);
  assert.match(text(result), /pilot-verdicts refuses: a stored file is malformed, so a row cannot be read: dmn000: record.json time.partition lacks categories/);
  assert.doesNotMatch(text(result), /\n\s+at /, 'no stack');
});

test('The_amendable_inputs_are_read_in_force_at_the_checkout_and_the_artefact_names_that_source', async () => {
  const f = await goFixture({ quietGapMs: 2_700_000 });
  const explore = path.join(f.repo, 'spikes/lang-explore/inputs/explore.json');
  const amended = JSON.parse(readFileSync(explore, 'utf8'));
  writeFileSync(explore, JSON.stringify({ ...amended, caps: { ...amended.caps, stallMs: 3_600_000 } }));
  const raised = await run(f);
  assert.equal(raised.exit, 0, 'the stall of the checkout\'s explore.json is in force, the tag\'s is not read');
  assert.match(text(raised), /the stall in force: 3600000 ms/);
  const reads = JSON.parse(readFileSync(path.join(f.series, 'derived', 'pilot-verdicts.json'), 'utf8')).reads.map(r => r.path);
  assert.ok(reads.includes('checkout:spikes/lang-explore/inputs/explore.json') && reads.includes('checkout:spikes/minigit-bench/inputs/quiet.json'), reads.join(', '));
  assert.ok(reads.includes('tag:spikes/lang-explore/inputs/explore.json'), 'explore.json is read at the tag as well: only its two caps come from the checkout');
  assert.ok(reads.includes('tag:spikes/lang-explore/inputs/prereg/manifest.json'), 'the other registered files still are');
  writeFileSync(path.join(f.repo, 'spikes/minigit-bench/inputs/quiet.json'), '{ "intervalMs": 1000 }\n');
  const quiet = await run(f);
  assert.match(rowText(quiet, 'G-11'), /G-11 +refuted/, 'the sampler interval of the checkout\'s quiet.json is in force');
  writeFileSync(path.join(f.repo, RULES), '{}');
  assert.equal((await run(f)).exit, 2, 'the rules are still read at the tag: an edited working copy changes nothing (the sampler interval above still refutes G-11)');
});

// ---- PR 7 review fixes, round 2 -------------------------------------------------------------------------------------------

test('A_smoke_fixture_or_policy_that_cannot_be_loaded_is_a_value_that_says_so_and_replaces_nothing', async () => {
  const f = await goFixture({ records: noChildrenRecord, repoOver: smokeFiles() });
  writeFileSync(path.join(f.repo, 'spikes/lang-explore/inputs/prereg/crosscheck-policy.json'), '{ not json');
  const result = await run(f, { smoke: undefined });
  assert.equal(result.exit, 2);
  assert.match(rowText(result, 'G-4'), /G-4 +not exercised/);
  assert.match(rowText(result, 'G-4'), /the smoke fixture or the policy cannot be loaded \(/, 'the reason is in the row, not lost as a null');
  assert.doesNotMatch(rowText(result, 'G-4'), /replacing evidence/);
  assert.match(text(result), /T3 rule: fallback-t2/);
});

test('Only_the_two_caps_of_explore_json_are_taken_from_the_checkout_and_the_rest_comes_from_the_tag', async () => {
  const f = await goFixture({ records: noChildrenRecord, repoOver: smokeFiles(), quietGapMs: 2_700_000 });
  const explore = path.join(f.repo, 'spikes/lang-explore/inputs/explore.json');
  const amended = JSON.parse(readFileSync(explore, 'utf8'));
  writeFileSync(explore, JSON.stringify({ ...amended, cli: { ...amended.cli, version: '9.9.9' }, locale: 'C', caps: { ...amended.caps, stallMs: 3_600_000 } }, null, 2));
  const result = await run(f, { smoke: undefined });
  assert.equal(result.exit, 0, text(result));
  assert.match(rowText(result, 'G-4'), /fixture folder claude-2.1.329-bare-smoke/, 'a changed cli.version in the checkout does not move the fixture');
  assert.match(text(result), /the stall in force: 3600000 ms/, 'a changed cap does');
  const reads = JSON.parse(readFileSync(path.join(f.series, 'derived', 'pilot-verdicts.json'), 'utf8')).reads;
  assert.ok(reads.some(r => r.path === 'tag:spikes/lang-explore/inputs/explore.json'), 'the tag is named as a source');
  assert.deepEqual(reads.find(r => r.path === 'checkout:spikes/lang-explore/inputs/explore.json')?.fields, ['caps.wallMs', 'caps.stallMs'], 'and the checkout, with the fields taken from it');
  writeFileSync(explore, JSON.stringify({ ...amended, caps: { ...amended.caps, stallMs: 'soon' } }));
  const refused = await run(f, { smoke: undefined });
  assert.equal(refused.exit, 4, 'a cap in the checkout that is no number is a refusal');
});

test('A_package_record_with_an_empty_or_incomplete_material_matches_no_registry_row', async () => {
  const cases = [['an empty material', {}], ['a material without a key', { specSha256: 'a'.repeat(64) }]];
  for (const [name, material] of cases) {
    const result = await run(await goFixture({ materialOver: { '04': material } }));
    assert.match(rowText(result, 'G-17'), /G-17 +refuted[\s\S]*no complete run of the package of task 04 holds what the registry row of task 04 copied from its record/, name);
    assert.equal(result.exit, 2, name);
  }
  const registeredMaterial = JSON.parse(REGISTERED['spikes/lang-explore/inputs/packages.json'])['04'];
  const { counts: _gone, ...partial } = Object.fromEntries(['specSha256', 'formatSha256', 'heldoutTreeSha256', 'manifestSha256', 'refsTreeSha256', 'witnessesTreeSha256', 'twinsTreeSha256', 'counts'].map(k => [k, registeredMaterial[k]]));
  const missing = await run(await goFixture({ materialOver: { '04': partial } }));
  assert.match(rowText(missing, 'G-17'), /no complete run of the package of task 04/, 'a record that lacks one field the row carries');
});

test('Each_pairs_sampler_file_is_read_and_validated_once_per_run_and_not_once_per_attempt', async () => {
  const f = await goFixture();
  const reads = [];
  const readSampler = (file, encoding) => { reads.push(path.basename(file)); return readFileSync(file, encoding); };
  const result = await run(f, { readSampler });
  assert.equal(result.exit, 0, text(result));
  assert.deepEqual(reads, ['p0-cpu.ndjson'], 'six sessions share the pair 0 file: one read');
});

// ---- PR 7 review fixes, round 3 -------------------------------------------------------------------------------------------

test('An_unexpected_error_is_logged_with_the_exception_first_and_rethrown_never_reported_as_a_malformed_file', async () => {
  const f = await goFixture();
  const logs = [];
  const readSampler = () => { throw Object.assign(new Error('EIO: i/o error, read'), { code: 'EIO' }); };
  await assert.rejects(run(f, { readSampler, log: line => logs.push(line) }), /EIO: i\/o error/, 'the error goes on, the command ends non-zero');
  assert.equal(logs.length, 1);
  assert.match(logs[0], /^pilot-verdicts failed unexpectedly: Error: EIO: i\/o error, read\n\s+at /, 'the exception is logged with its stack');
  assert.doesNotMatch(logs[0], /malformed/);
});

test('A_registry_row_that_carries_a_field_the_record_matcher_does_not_know_is_refused_naming_it', async () => {
  const PACKAGES = 'spikes/lang-explore/inputs/packages.json';
  const result = await run(await goFixture({ repoOver: registered(PACKAGES, p => ({ ...p, 10: { ...p['10'], brandNewField: 1 } })) }));
  assert.equal(result.exit, 2);
  assert.match(rowText(result, 'G-17'), /G-17 +refuted[\s\S]*the registry row of task 10 carries brandNewField, which the record matcher does not know/);
});

// Entry 12.1 (the owner, 2026-12-06): the pilot of 2026-12-05 (x-20261205-ff18) got G-7 refuted with "<twin> lacks score" because every Stage 1 record carries
// `latency` unknown by design and the registered evidence asks that every quality entry be known. The refuted approach, v1's check over the real record shape, is
// shown first; then what 12.1 still asks: the latency entry is there (D34), unknown only with its reason, and every other quality entry is known.
test('G_7_reads_the_Stage_1_latency_as_entry_12_1_says_and_still_refutes_a_missing_or_unexplained_latency_or_any_other_unknown_entry', async () => {
  const { g7 } = await import('../../../../spikes/minigit-bench/lib/aa-rules-twins.mjs');
  const twin = rid => ({ rid, record: goodRecord(), loaded: null, samples: [], hasScore: true });
  const v1 = g7({ aa: [twin('aa000a'), twin('aa000b')], ledger: [], baseline: null });
  assert.match(v1.observed, /aa000a lacks [^;]*score/, 'the refuted approach: v1 alone reads the real Stage 1 record as lacking a score');
  const quality = over => ({ ...goodRecord().quality, ...over });
  const { latency: _gone, ...noLatency } = goodRecord().quality;
  const holds = await run(await goFixture({ records: () => goodRecord() }));
  assert.match(rowText(holds, 'G-7'), /G-7 +holds/, 'the Stage 1 latency, unknown with its reason, lets G-7 hold');
  assert.match(rowText(holds, 'G-7'), /read under plan entry 12\.1[^\]]*the tag's text alone says: refuted \(aa000a lacks [^)]*score/, 'the row names its reading and keeps the verdict of the text at the tag (the coai plan round, 2026-12-06)');
  const cases = [
    ['no latency entry', noLatency, /aa000b lacks the latency entry \(D34/],
    ['latency unknown without its reason', quality({ latency: { known: false } }), /aa000b: latency is unknown without its reason/],
    ['latency unknown with an empty reason', quality({ latency: { known: false, why: ' ' } }), /aa000b: latency is unknown without its reason/],
    ['another entry unknown', quality({ buildOk: { known: false, why: 'the build did not run' } }), /aa000b lacks [^;]*score/],
  ];
  for (const [name, q, why] of cases) {
    const result = await run(await goFixture({ records: recordsWith('aa000b', goodRecord({ quality: q })) }));
    assert.match(rowText(result, 'G-7'), /G-7 +refuted/, name);
    assert.match(rowText(result, 'G-7'), why, name);
    assert.match(text(result), /VERDICT: NO GO/, `${name} is a NO GO, never a STOP`);
    assert.match(rowText(result, 'G-7'), /the tag's text alone says: refuted \(aa000a lacks [^)]*score/, `${name}: both readings refute, and the tag's own reason is still shown`);
  }
});

// Entry 12.2 (epoch 13; F3 PR 7c): the recorded A/A of the other stack. Its twins are run-map kind `pilot` on the A/A's task; G-19 records their spread beside the Node twins' and gates nothing, and no registered row reads them.
const RECORDED_TWINS = [{ rid: 'rcs00a', kind: 'pilot', twin: 'a', task: '05', stack: 'csharp', mask: '0-5' }, { rid: 'rcs00b', kind: 'pilot', twin: 'b', task: '05', stack: 'csharp', mask: '8-13' }];
const withRecorded = [...SESSIONS, ...RECORDED_TWINS];
const ownAmendments = () => amendmentsFile(goAmendments({ sessions: SESSIONS }));

test('G_19_records_the_recorded_twins_spread_beside_the_A_A_twins_and_no_registered_row_reads_them', async () => {
  const none = await run(await goFixture());
  assert.match(rowText(none, 'G-19'), /G-19 +recorded[\s\S]*recorded as missing: the recorded A\/A \(csharp\) has no session/, 'a series without the recorded A/A records it as missing');
  assert.match(text(none), /VERDICT: GO/, 'and G-19 never gates');
  const breach = goodRecord({ cost: { ...costRecord(3).cost, checks: leaf({ ...goodRecord().cost.checks.value, t1: { status: 'breach' } }) } });
  const both = await run(await goFixture({ sessions: withRecorded, records: id => (id === 'rcs00b' ? breach : goodRecord()) }), { amendments: ownAmendments() });
  assert.match(text(both), /VERDICT: GO/, 'a T1 breach, and no G-10, G-13 or G-16 line, on a recorded twin touch no registered row');
  assert.match(both.lines[0], /; recorded A\/A twins rcs00a, rcs00b$/);
  assert.doesNotMatch(both.lines[0].split('; recorded')[0], /rcs00/, 'the pilot sessions the registered rows are asked of hold no recorded twin');
  const row = rowText(both, 'G-19');
  assert.match(row, /node: a aa000a: wall 0\.2 min, \$1\.5000, output —, unattributed 0\.0 %; b aa000b: [^;]*; spread wall 1\.00x, cost 1\.00x, output —/, 'the A/A\'s twins; a figure the record lacks is —, never 0');
  assert.match(row, /csharp: a rcs00a: wall 0\.2 min, \$1\.5000[^;]*; b rcs00b: wall 0\.2 min, \$3\.0000[^;]*; spread wall 1\.00x, cost 2\.00x/, 'the recorded twins and their spread');
  const timed = (wallMs, gap, output, usd) => goodRecord({ time: { ...goodRecord().time, wallMs: leaf(wallMs), partition: leaf({ categories: { model_api: wallMs - gap }, unattributed: gap }) }, cost: { ...costRecord(usd).cost, tokens: leaf({ 'claude-opus-5-5': { input: 10, output: output - 1000, cacheRead: 5, cacheWrite: 5 }, 'claude-haiku-5-5': { input: 1, output: 1000, cacheRead: 0, cacheWrite: 0 } }) } });
  const figures = { aa000a: timed(420000, 21000, 30000, 1.25), aa000b: timed(480000, 0, 36000, 1.5), rcs00a: timed(600000, 60000, 40000, 2), rcs00b: timed(300000, 3000, 20000, 1) };
  const distinct = await run(await goFixture({ sessions: withRecorded, records: id => figures[id] ?? goodRecord() }), { amendments: ownAmendments() });
  const each = rowText(distinct, 'G-19');
  assert.match(each, /node: a aa000a: wall 7\.0 min, \$1\.2500, output 30000 tokens, unattributed 5\.0 %; b aa000b: wall 8\.0 min, \$1\.5000, output 36000 tokens, unattributed 0\.0 %; spread wall 1\.14x, cost 1\.20x, output 1\.20x, unattributed —/, 'each A/A twin by its own figures; a ratio over a zero share is —');
  assert.match(each, /csharp: a rcs00a: wall 10\.0 min, \$2\.0000, output 40000 tokens, unattributed 10\.0 %; b rcs00b: wall 5\.0 min, \$1\.0000, output 20000 tokens, unattributed 1\.0 %; spread wall 2\.00x, cost 2\.00x, output 2\.00x, unattributed 10\.00x/, 'each recorded twin by its own figures, never another\'s');
  const noOutput = goodRecord({ cost: { ...costRecord(1).cost, tokens: leaf({ 'claude-opus-5-5': { input: 1, cacheRead: 0, cacheWrite: 0 }, 'claude-haiku-5-5': { input: 1, output: 7, cacheRead: 0, cacheWrite: 0 } }) } });
  const partial = await run(await goFixture({ sessions: withRecorded, records: id => (id === 'rcs00a' ? noOutput : goodRecord()) }), { amendments: ownAmendments() });
  assert.match(rowText(partial, 'G-19'), /a rcs00a: [^;]*output —,/, 'a model without its output figure makes the sum unknown, never the other model\'s alone');
  const zeroWall = await run(await goFixture({ sessions: withRecorded, records: id => (id === 'rcs00a' ? timed(0, 0, 1, 1) : goodRecord()) }), { amendments: ownAmendments() });
  assert.match(rowText(zeroWall, 'G-19'), /a rcs00a: wall 0\.0 min, \$1\.0000, output 1 tokens, unattributed —;/, 'a share over a zero wall cannot be measured: —, never 0 %');
  const broken = goodRecord({ time: { ...goodRecord().time, partition: leaf({ unattributed: 0 }) } });
  const unreadable = await run(await goFixture({ sessions: withRecorded, records: id => (id === 'rcs00a' ? broken : goodRecord()) }), { amendments: ownAmendments() });
  assert.match(text(unreadable), /VERDICT: GO/, 'a malformed record of a recorded twin never refuses the registered table');
  assert.match(rowText(unreadable, 'G-19'), /csharp: a rcs00a: completed, record unreadable; [^|]*recorded as missing: twin a/);
  const voided = await run(await goFixture({ sessions: withRecorded, records: id => (id === 'rcs00b' ? goodRecord({ class: 'void: harness' }) : goodRecord()) }), { amendments: ownAmendments() });
  assert.match(rowText(voided, 'G-19'), /csharp: [^|]*recorded as missing: twin b/, 'a void twin is recorded as missing, not run again');
  assert.match(text(voided), /VERDICT: GO/);
});
