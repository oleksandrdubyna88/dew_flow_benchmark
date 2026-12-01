// The pilot's GO table tool (F3.S2, PR 7; scenarios 80 to 89 and 92c of the stories document): the rows are read from the registered `pilot-rules.json` at the tag and computed over a fixture series built here; no private file is read.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { parseStageAmendments } from '../../../../spikes/lang-explore/lib/stage-amendments.mjs';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { REPO } from '../../../../spikes/lang-explore/lib/paths.mjs';
import { PREREG, REGISTERED, SESSIONS, amendmentsFile, capLine, goAmendments, goFixture, goodRecord, handLine } from './fixture.mjs';
import { pilotVerdicts } from '../pilot-verdicts.mjs';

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
  const f = goFixture();
  const go = await run(f);
  assert.equal(go.exit, 0, text(go));
  assert.match(text(go), /VERDICT: GO/);
  const lacking = goFixture();
  const noLine = amendmentsFile(goAmendments().split('\n').filter(l => !l.includes('| G-10 |') || !l.includes('wbn000')).join('\n'));
  const nogo = await run(lacking, { amendments: noLine });
  assert.equal(nogo.exit, 2, 'a by-hand row without its dated line is NO GO');
  assert.match(text(nogo), /VERDICT: NO GO/);
  assert.match(rowText(nogo, 'G-10'), /no dated G-10 line for wbn000/, 'the session without a line is named');
  const explained = amendmentsFile(`${goAmendments()}\n${handLine({ g: 'G-13', verdict: 'explained', rid: 'dmn000', date: '2026-12-09' })}`);
  const counted = await run(goFixture(), { amendments: explained });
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
    const stop = await run(goFixture({ records }));
    assert.equal(stop.exit, 2, name);
    assert.match(text(stop), /VERDICT: STOP/, `${name} is a STOP: ${text(stop)}`);
    assert.match(text(stop), row);
  }
  const plain = goodRecord({ cost: { ...goodRecord().cost, checks: leaf({ ...goodRecord().cost.checks.value, t2: { status: 'breach' } }) } });
  const nogo = await run(goFixture({ records: recordsWith('dmn000', plain) }));
  assert.match(text(nogo), /VERDICT: NO GO/, 'a refuted T2 is a NO GO and no stop');
  const both = await run(goFixture({ records: id => (id === 'dmn000' ? plain : id === 'wbc000' ? t1 : goodRecord()) }));
  assert.match(text(both), /VERDICT: STOP/, 'a STOP outranks NO GO');
  const absent = goodRecord({ cost: { ...goodRecord().cost, aliases: { known: false, why: 'none' } } });
  const missing = await run(goFixture({ records: recordsWith('aa000a', absent) }));
  assert.match(text(missing), /VERDICT: NO GO/, 'a twin without an alias record is refuted, and that is not a stop');
});

test('The_rows_asked_of_every_session_are_asked_of_all_six_pilot_sessions', async () => {
  const t2 = goodRecord({ cost: { ...goodRecord().cost, checks: leaf({ ...goodRecord().cost.checks.value, t2: { status: 'breach' } }) } });
  for (const rid of SESSIONS.map(s => s.rid)) {
    const result = await run(goFixture({ records: recordsWith(rid, t2) }));
    assert.match(rowText(result, 'G-3'), new RegExp(`refuted[\\s\\S]*${rid}: T2 breach`), `${rid} is asked G-3`);
  }
  const lacking = SESSIONS.filter(s => s.rid !== 'wbn000');
  const missing = await run(goFixture({ sessions: lacking }));
  assert.equal(missing.exit, 2);
  assert.match(rowText(missing, 'G-1'), /not exercised[\s\S]*the pilot session of task 04 in node has no session in the run-map/, 'a session the series lacks is named, never a hold');
  const rerun = [...SESSIONS, { rid: 'dmc001', kind: 'pilot', task: '10', stack: 'csharp', mask: '0-5', attempt: 2 }];
  const t1 = goodRecord({ cost: { ...goodRecord().cost, checks: leaf({ ...goodRecord().cost.checks.value, t1: { status: 'breach' }, t2: { status: 'breach' } }) } });
  const everyAttempt = await run(goFixture({ sessions: rerun, records: recordsWith('dmc000', t1) }));
  assert.match(text(everyAttempt), /VERDICT: STOP/, 'G-2 is asked of every attempt: the first attempt that breached T1 is read although a re-run followed');
  assert.match(rowText(everyAttempt, 'G-3'), /G-3 +holds/, 'a row that is not asked of every attempt reads the last attempt: the re-run');
});

test('The_cap_row_reads_at_50_dollars_and_is_not_exercised_with_its_evidence_when_no_session_reached_it', async () => {
  const go = await run(goFixture());
  assert.match(rowText(go, 'G-12'), /not exercised[\s\S]*no attempt reached the cap \$50[\s\S]*replacing evidence: dated G-12 line/);
  assert.equal(go.exit, 0, 'not exercised with its replacing evidence passes');
  const sevenDollars = await run(goFixture({ records: recordsWith('dmn000', costRecord(7)) }));
  assert.equal(sevenDollars.exit, 0, 'a session at $7 is far below the registered cap of $50 (v1\'s $6 would have refuted it)');
  const noEvidence = await run(goFixture(), { amendments: amendmentsFile(goAmendments().split('\n').filter(l => !l.includes('| G-12 |')).join('\n')) });
  assert.equal(noEvidence.exit, 2);
  assert.match(rowText(noEvidence, 'G-12'), /no dated G-12 holds line/);
  const wrongIdentity = amendmentsFile(`${goAmendments().split('\n').filter(l => !l.includes('| G-12 |')).join('\n')}\n2026-12-02 | G-12 | holds | aa000a | the broker proof P-6 and the budget tests green at the harness identity 000000000000 | the judge`);
  assert.match(rowText(await run(goFixture(), { amendments: wrongIdentity }), 'G-12'), /does not name the series' harness identity/);
  const noProof = amendmentsFile(`${goAmendments().split('\n').filter(l => !l.includes('| G-12 |')).join('\n')}\n2026-12-02 | G-12 | holds | aa000a | the budget tests green at the harness identity ${'16843ca7b224'} | the judge`);
  const withoutProof = await run(goFixture(), { amendments: noProof });
  assert.equal(withoutProof.exit, 2, 'a replacing line must name the broker proof P-6');
  assert.match(rowText(withoutProof, 'G-12'), /does not name P-6/);
  const killed = goodRecord({ class: 'killed: cap', cost: { ...costRecord(50.2).cost, censoredAtUsd: leaf(50.2) } });
  const atCap = await run(goFixture({ records: recordsWith('wbc000', killed) }));
  assert.match(rowText(atCap, 'G-12'), /G-12 +holds[\s\S]*wbc000 \(attempt 1\) reached the cap \$50/);
  const notKilled = await run(goFixture({ records: recordsWith('wbc000', costRecord(50)) }));
  assert.match(text(notKilled), /VERDICT: STOP/, 'a session at the cap that is not killed: cap is a STOP');
  const unread = goodRecord({ cost: { ...goodRecord().cost, stopRuleUsd: { known: false, why: 'gone' } } });
  const cannot = await run(goFixture({ records: recordsWith('dmc000', unread) }));
  assert.equal(cannot.exit, 2, 'an attempt whose figure cannot be read is NO GO although a replacing line is there');
  assert.match(rowText(cannot, 'G-12'), /cannot tell whether dmc000 \(attempt 1\) reached the cap \$50/);
  assert.doesNotMatch(rowText(cannot, 'G-12'), /replacing evidence/, 'and no replacing evidence is allowed');
});

test('G_16_needs_one_dated_line_per_driver_and_names_the_missing_driver', async () => {
  const dropFor = (rid, g) => amendmentsFile(goAmendments().split('\n').filter(l => !(l.includes(`| ${g} |`) && l.includes(` | ${rid} | `))).join('\n'));
  const noDaemon = await run(goFixture(), { amendments: dropFor('dmc000', 'G-16') });
  assert.equal(noDaemon.exit, 2);
  assert.match(rowText(noDaemon, 'G-16'), /the daemon checks \(task 10\): no dated G-16 line on a pilot session of task 10/);
  assert.doesNotMatch(rowText(noDaemon, 'G-16'), /the TCP driver \(task 05\): no dated/, 'only the missing driver is named');
  const wrongTask = amendmentsFile(`${goAmendments().split('\n').filter(l => !l.includes('| G-16 |')).join('\n')}\n${['aa000a', 'aa000b', 'aa000a'].map(rid => handLine({ g: 'G-16', rid })).join('\n')}`);
  const misplaced = await run(goFixture(), { amendments: wrongTask });
  assert.match(rowText(misplaced, 'G-16'), /the daemon checks \(task 10\): no dated G-16 line[\s\S]*the HTTP driver \(task 04\): no dated G-16 line/, 'a line on a session of another task covers no driver');
  const refutedLine = amendmentsFile(`${goAmendments()}\n${handLine({ g: 'G-16', verdict: 'refuted', rid: 'wbn000', date: '2026-12-09' })}`);
  assert.match(rowText(await run(goFixture(), { amendments: refutedLine }), 'G-16'), /G-16 +refuted/);
});

test('G_17_is_computed_from_the_registry_and_holds_only_with_twelve_registered_references_at_the_one_value', async () => {
  const MEMORY = 'spikes/lang-explore/inputs/memory-limit.json';
  const PACKAGES = 'spikes/lang-explore/inputs/packages.json';
  const STATES = 'spikes/lang-bench/inputs/specs.d/spec-states.json';
  const holds = await run(goFixture());
  assert.match(rowText(holds, 'G-17'), /G-17 +holds/);
  const eleven = await run(goFixture({ repoOver: registered(MEMORY, m => ({ ...m, registration: { ...m.registration, references: m.registration.references.slice(1) } })) }));
  assert.match(rowText(eleven, 'G-17'), /refuted[\s\S]*does not hold exactly 12 references/);
  const otherValue = await run(goFixture({ repoOver: registered(MEMORY, m => ({ ...m, bytes: 1073741824, mib: 1024 })) }));
  assert.match(rowText(otherValue, 'G-17'), /memory-limit.json bytes is not 536870912/);
  const moved = await run(goFixture({ repoOver: registered(PACKAGES, p => ({ ...p, 10: { ...p['10'], refsTreeSha256: { ...p['10'].refsTreeSha256, node: 'f'.repeat(64) } } })) }));
  assert.match(rowText(moved, 'G-17'), /the tree hash of task 10 in node is not packages.json 10.refsTreeSha256.node/);
  const verdict = await run(goFixture({ repoOver: registered(PACKAGES, p => ({ ...p, '04': { ...p['04'], referenceVerdicts: { csharp: 'accepted', node: 'rejected' } } })) }));
  assert.match(rowText(verdict, 'G-17'), /04.referenceVerdicts.node is not accepted/);
  const notCaught = await run(goFixture({ packagesOver: { '06': { caught: 35, notCaught: ['x'] } } }));
  assert.match(rowText(notCaught, 'G-17'), /task 06, items.witnesses: not every witness was caught[\s\S]*notCaught is not empty/);
  const state = await run(goFixture({ repoOver: registered(STATES, s => ({ ...s, freeze: { ...s.freeze, state: 'provisional' } })) }));
  assert.match(rowText(state, 'G-17'), /spec-states.json freeze.state is not accepted/);
  const gated = await run(goFixture(), { gated: () => ({ ...Object.fromEntries(['04', '05', '06', '07', '08', '10'].map(t => [t, []])), 10: ['task 10 spec before the freeze commit has another sha256'] }) });
  assert.match(rowText(gated, 'G-17'), /task 10 spec before the freeze commit has another sha256/);
  for (const result of [eleven, notCaught, gated]) assert.equal(result.exit, 2);
});

test('G_18_reports_the_cross_check_figure_beside_50_dollars_and_binds_nothing', async () => {
  const records = id => (id === 'wbn000' ? costRecord(40) : id === 'wbc000' ? costRecord(20) : goodRecord());
  const result = await run(goFixture({ records }));
  assert.match(rowText(result, 'G-18'), /of the web tasks 80, beside the fixed cap \$50; it binds nothing/, 'twice the larger settled cost of the two web sessions');
  assert.match(rowText(result, 'G-18'), /the daemon tasks is 3 /);
  assert.equal(result.exit, 0, 'a cross-check figure above the cap changes no verdict');
  const unreadable = goodRecord({ cost: { ...goodRecord().cost, stopRuleUsd: { known: false, why: 'x' } } });
  const nogo = await run(goFixture({ records: recordsWith('wbc000', unreadable) }));
  assert.match(rowText(nogo, 'G-18'), /not exercised[\s\S]*wbc000: its stamped stream, its start, its stop-rule figure or its class cannot be read/);
  assert.equal(nogo.exit, 2);
});

test('The_stall_must_exceed_the_longest_quiet_gap_of_any_pilot_session', async () => {
  const long = await run(goFixture({ quietGapMs: 2_700_000 }));
  assert.equal(long.exit, 2, 'a gap equal to the registered stall of 45 minutes is not below it');
  assert.match(rowText(long, 'G-18'), /its longest quiet gap 2700000 ms is not below the stall 2700000 ms/);
  assert.match(text(long), /longest quiet gap of the pilot: 2700000 ms \(/, 'the print names the longest quiet gap');
  assert.match(text(long), /longest wall of the pilot: 12000 ms \(/, 'and the longest wall');
  const raised = amendmentsFile(`${goAmendments()}\n${capLine({ stallMs: 3_600_000 })}`);
  const fixed = await run(goFixture({ quietGapMs: 2_700_000 }), { amendments: raised });
  assert.equal(fixed.exit, 0, 'the stall of the one dated caps line is the stall in force');
  assert.match(text(fixed), /the stall in force: 3600000 ms/);
  const twice = amendmentsFile(`${goAmendments()}\n${capLine({ stallMs: 3_600_000 })}\n${capLine({ date: '2026-12-04', stallMs: 5_400_000 })}`);
  const refused = await run(goFixture(), { amendments: twice });
  assert.equal(refused.exit, 4, 'two caps lines leave open which is in force: a refusal');
  assert.match(text(refused), /2 caps lines/);
});

test('The_twin_spread_is_recorded_and_never_gates', async () => {
  const records = id => (id === 'aa000b' ? costRecord(40, { }) : goodRecord());
  const result = await run(goFixture({ records }));
  assert.match(rowText(result, 'G-9'), /G-9 +recorded[\s\S]*"costRatio":26\.666/);
  assert.equal(result.exit, 0, 'a large spread does not gate');
  const bare = goodRecord({ quality: {}, time: { ...goodRecord().time, modelApiMs: { known: false, why: 'x' } } });
  const missing = await run(goFixture({ records: recordsWith('aa000b', bare) }));
  assert.match(rowText(missing, 'G-9'), /G-9 +recorded/, 'a spread that cannot be taken is recorded as missing');
  assert.doesNotMatch(text(missing), /rows that do not pass: .*G-9/);
});

test('The_tool_prints_the_GO_line_with_the_hash_of_the_file_it_wrote_and_writes_no_line_itself', async () => {
  const f = goFixture();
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
  const nogo = await run(goFixture(), { amendments: amendmentsFile(goAmendments().split('\n').filter(l => !l.includes('| G-13 |')).join('\n')) });
  const stop = await run(goFixture({ records: recordsWith('dmn000', costRecord(50)) }));
  const refused = await run(goFixture(), { tag: 'prereg/not-a-tag' });
  for (const [name, result, exit] of [['NO GO', nogo, 2], ['STOP', stop, 2], ['a refusal', refused, 4]]) {
    assert.equal(result.exit, exit, name);
    assert.equal(hasGoLine(result.lines), false, `${name} prints no GO line`);
    assert.doesNotMatch(text(result), /verdicts:[0-9a-f]{12}/, `${name} names no verdicts hash`);
  }
  const f = goFixture();
  const linked = tmpDir('lv2-elsewhere');
  symlinkSync(linked, path.join(f.series, 'derived'));
  const unwritten = await run(f);
  assert.equal(unwritten.exit, 4, 'a GO whose artefact could not be written is no GO line');
  assert.equal(hasGoLine(unwritten.lines), false);
  assert.deepEqual(readdirSync(linked), [], 'nothing was written through the link');
});

test('A_later_run_keeps_the_earlier_immutable_copy_and_each_GO_line_names_its_own_copy', async () => {
  const f = goFixture();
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
    const result = await run(goFixture({ repoOver }));
    assert.equal(result.exit, 4, name);
    assert.match(text(result), why, name);
    assert.equal(hasGoLine(result.lines), false);
  }
  const noInterval = await run(goFixture({ repoOver: registered('spikes/minigit-bench/inputs/quiet.json', q => without(q, 'intervalMs')) }));
  assert.match(text(noInterval), /quiet.json states no intervalMs/, 'the sampler\'s interval is not defaulted to a figure of v1\'s');
  const noCap = await run(goFixture({ repoOver: registered('spikes/lang-explore/inputs/explore.json', e => ({ ...e, caps: without(e.caps, 'capUsd') })) }));
  assert.match(text(noCap), /explore.json states no caps.capUsd/);
  const noRules = await run(goFixture({ repoOver: { [RULES]: null } }));
  assert.match(text(noRules), /pilot-rules.json is not at the tag's commit/);
});

test('A_series_with_no_pilot_session_is_NO_GO_with_every_row_asked_of_a_session_not_exercised_and_no_GO_line', async () => {
  const result = await run(goFixture({ sessions: [] }));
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
  const none = await run(goFixture({ noRehearsal: true }));
  assert.match(rowText(none, 'G-14'), /not exercised[\s\S]*no Stage 1 rehearsal series made at the tag's harness identity was found/);
  assert.equal(none.exit, 2);
  const absent = await run(goFixture({ rehearsalOver: { rh10c: { run: { harnessIdentity: leaf('0'.repeat(64)) } } } }));
  assert.match(rowText(absent, 'G-14'), /G-14 +refuted[\s\S]*run.harnessIdentity is not the manifest's/);
  const lacks = await run(goFixture({ rehearsalOver: { rh04n: { cost: {} } } }));
  assert.match(rowText(lacks, 'G-14'), /G-14 +refuted[\s\S]*the record lacks/);
});

test('The_amendments_the_tool_read_are_named_by_their_sha256_in_the_artefact', async () => {
  const f = goFixture();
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
  const none = await run(goFixture({ records }));
  assert.match(rowText(none, 'G-4'), /G-4 +not exercised[\s\S]*no twin launched a subagent/, 'with no smoke evidence the subagent half is not exercised');
  assert.doesNotMatch(rowText(none, 'G-4'), /replacing evidence/);
  assert.equal(none.exit, 2);
  const f = goFixture({ records, repoOver: smokeFiles() });
  const replaced = await run(f, { smoke: undefined });
  assert.match(rowText(replaced, 'G-4'), /replacing evidence: the subagent half: the E2.S2 smoke fixture's B-T1 on CLI 2.1.329 \(test\/fixtures\/real\/claude-2.1.329-bare-smoke\)/, text(replaced));
  assert.equal(replaced.exit, 0, 'a replacing evidence that is named passes G-4');
  const moved = goFixture({ records, repoOver: smokeFiles() });
  writeFileSync(path.join(moved.repo, 'spikes/minigit-bench/test/fixtures/real/claude-2.1.329-bare-smoke/SMOKE.md'), 'edited after the tag\n');
  const refused = await run(moved, { smoke: undefined });
  assert.doesNotMatch(rowText(refused, 'G-4'), /replacing evidence/, 'a fixture that is not the tag\'s bytes replaces nothing');
  assert.equal(refused.exit, 2);
});
