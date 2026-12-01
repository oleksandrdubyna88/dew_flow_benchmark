// The read-back of a pair (F3.S2, PR 7; scenarios 90 to 92b and 92c of the stories document): a series with the slot of a pair scored, every stored file laid out as the frozen harness stores it, compared with the registered inputs at the tag.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { amendmentsFile, handLine, PREREG, REGISTERED } from './fixture.mjs';
import { readbackFixture } from './fixture-readback.mjs';
import { FIELDS } from '../readback-fields.mjs';
import { readback } from '../readback.mjs';

const text = result => result.lines.join('\n');
const run = (f, over = {}) => readback({ series: f.series, pair: f.slot, amendments: amendmentsFile(''), ...f.options, ...over });
const derived = f => (existsSync(path.join(f.series, 'derived')) ? readdirSync(path.join(f.series, 'derived')) : []);
const fieldLines = (result, field) => result.lines.filter(l => l.startsWith(`  ${field}:`));
const wrongLines = result => result.lines.filter(l => l.startsWith('    ! '));

test('The_read_back_of_a_pair_shows_argv_binds_cache_hashes_packages_both_boxes_keys_the_affinity_and_the_spec_blob', async () => {
  const f = readbackFixture();
  const result = await run(f);
  assert.equal(result.exit, 0, text(result));
  for (const rid of Object.values(f.rids)) assert.match(text(result), new RegExp(`session ${rid} \\(`), 'both sessions are printed');
  for (const { field } of FIELDS) assert.equal(result.lines.filter(l => l.startsWith(`  ${field}:`)).length, 2, `${field} is printed for both sessions`);
  assert.deepEqual(wrongLines(result), [], 'nothing differs in a fixture laid out from the registered values');
  assert.match(text(result), /no field differs from the registered value/);
  assert.match(text(result), /= the value after --tools: "Agent,Bash,Read,Edit,Write,Glob,Grep,TodoWrite"/);
  assert.match(text(result), /= p02-8cpu-a1.json: observedCpus against the CPUs of its profile 8cpu/);
  const [name] = derived(f);
  assert.match(name, /^readback-3-20261203T090000Z\.json$/, 'the same as a file named by the slot and the time');
  const artefact = JSON.parse(readFileSync(path.join(f.series, 'derived', name), 'utf8'));
  assert.equal(artefact.sessions.length, 2);
  assert.equal(artefact.sessions[0].fields.length, FIELDS.length);
  assert.equal(artefact.tool.name, 'readback');
});

const DIFFERENCES = [
  ['the CLI argv\'s model', f => f.editJson(f.rids.node, 'argv.json', a => ({ ...a, claude: a.claude.map(x => (x === 'opus' ? 'sonnet' : x)) })), 'the agent box\'s argv', /the value after --model: stored "sonnet", registered "opus"/],
  ['the cap in the argv', f => f.editJson(f.rids.csharp, 'argv.json', a => ({ ...a, claude: a.claude.map(x => (x === '50' ? '40' : x)) })), 'the agent box\'s argv', /the value after --max-budget-usd: stored "40", registered "50"/],
  ['a cache hash', f => f.editJson(f.rids.node, 'stage-facts.json', s => ({ ...s, cache: { ...s.cache, node: { known: true, treeSha256: 'f'.repeat(64) } } })), 'the cache snapshots\' hashes', /cache.node treeSha256: stored "f{64}"/],
  ['a package entry', f => f.editJson(f.rids.csharp, 'stage-facts.json', s => ({ ...s, cache: { ...s.cache, packages: { known: true, value: [{ ecosystem: 'nuget', name: 'other', version: '1', integrity: 'x' }, s.cache.packages.value[1]] } } })), 'the package list', /stored \{"count":1,"listed":2\}, registered \{"count":0,"listed":2\}/],
  ['an environment key', f => f.editJson(f.rids.node, 'stage-facts.json', s => ({ ...s, agent: { ...s.agent, envKeys: { known: true, value: [...s.agent.envKeys.value, 'EXTRA_KEY'] } } })), 'the agent box\'s environment keys', /"extra":\["EXTRA_KEY"\]/],
  ['a heap key value', f => f.editJson(f.rids.csharp, 'score/passes/p02-8cpu-a1.json', p => ({ ...p, box: { ...p.box, heap: { DOTNET_GCHeapHardLimit: '0x1' } } })), 'the scoring box\'s keys, with the two heap keys and their values, of every completed pass', /p02-8cpu-a1.json: the heap keys with their values/],
  ['a pass\'s observed CPUs', f => f.editJson(f.rids.node, 'score/passes/p01-2cpu-a1.json', p => ({ ...p, observedCpus: '0-7' })), 'the effective CPU affinity', /p01-2cpu-a1.json: observedCpus against the CPUs of its profile 2cpu/],
  ['the launch\'s mask', f => f.editJson(f.rids.csharp, 'stage-facts.json', s => ({ ...s, launch: { affinity: { known: true, mask: '8-13', observed: true } } })), 'the effective CPU affinity', /launch.affinity mask against the cell's mask in schedule.json masks: stored "8-13", registered "0-5"/],
  ['the statement hash', f => f.editJson(f.rids.node, 'stage-facts.json', s => ({ ...s, workspace: { statementSha256: { known: true, sha256: 'e'.repeat(64) } } })), 'the spec blob', /workspace.statementSha256 against the hash list at W/],
];

test('A_read_back_value_that_differs_from_the_manifest_is_marked_and_named', async () => {
  for (const [name, change, field, why] of DIFFERENCES) {
    const f = readbackFixture();
    change(f);
    const result = await run(f);
    assert.equal(result.exit, 0, `${name}: a difference is printed, not refused`);
    assert.equal(fieldLines(result, field).filter(l => /DIFFERS \(refuted\)/.test(l)).length, 1, `${name}: the field is marked for the one session that differs`);
    assert.match(wrongLines(result).join('\n'), why, `${name}: the differing value is named beside the registered one`);
    assert.match(text(result), /fields that differ: .*/, name);
  }
  const f = readbackFixture();
  f.editJson(f.rids.node, 'stage-facts.json', s => ({ ...s, agent: { ...s.agent, binds: { known: true, value: [...s.agent.binds.value, { host: '/etc', box: '/etc' }] } } }));
  const binds = await run(f);
  const marked = binds.lines.filter(l => l.startsWith('  the agent box\'s binds:') && l.includes('DIFFERS'));
  assert.equal(marked.length, 2, 'a difference between the partners\' binds refutes both sessions');
  assert.match(wrongLines(binds).join('\n'), /binds outside the session's own folder[^\n]*stored \["\/etc -> \/etc"\]/);
});

test('A_session_with_no_completed_pass_shows_the_scoring_field_as_not_compared_and_is_not_refuted_by_it', async () => {
  const f = readbackFixture();
  for (const name of ['p01-2cpu-a1.json', 'p02-8cpu-a1.json']) f.edit(f.rids.csharp, path.join('score', 'passes', name), () => JSON.stringify({ kind: 'environment', reason: 'no pass completed', observedCpus: '0-0' }));
  const result = await run(f);
  assert.equal(result.exit, 0, text(result));
  const field = FIELDS.find(x => x.field.startsWith('the scoring box')).field;
  assert.match(result.lines.find(l => l.startsWith(`  ${field}:`)) ?? '', /not compared \(no completed pass, not compared\)/);
  assert.deepEqual(wrongLines(result), [], 'the other fields are still compared and none is refuted by the missing passes');
});

test('A_stored_field_the_read_back_needs_and_does_not_find_is_a_refusal_naming_it_and_never_a_blank', async () => {
  const cases = [
    ['a field the facts file lacks', f => f.editJson(f.rids.node, 'stage-facts.json', ({ cache, ...rest }) => ({ ...rest, cache: { csharp: cache.csharp, node: cache.node } })), /cache.packages \(stage-facts.json lacks cache.packages\)/],
    ['a field stored as unknown', f => f.editJson(f.rids.csharp, 'stage-facts.json', s => ({ ...s, launch: { affinity: { known: false, why: 'the affinity read-back never ran' } } })), /launch.affinity \(stored as unknown: the affinity read-back never ran\)/],
    ['a pass box stored as unknown', f => f.editJson(f.rids.csharp, 'score/passes/p01-2cpu-a1.json', p => ({ ...p, box: { known: false, why: 'the box cannot be built' } })), /pass.box \(stored as unknown: p01-2cpu-a1.json: the box cannot be built\)/],
    ['a file the session lacks', f => f.edit(f.rids.node, 'plan.json', () => 'not json'), /plan.json cannot be read/],
    ['a completed pass that lacks its affinity', f => f.editJson(f.rids.node, 'score/passes/p02-8cpu-a1.json', ({ observedCpus, ...p }) => p), /pass.affinity \(p02-8cpu-a1.json lacks observedCpus\)/],
  ];
  for (const [name, change, why] of cases) {
    const f = readbackFixture();
    change(f);
    const result = await run(f);
    assert.equal(result.exit, 4, name);
    assert.match(text(result), why, `${name}: the field is named`);
    assert.equal(wrongLines(result).length, 0, `${name}: no row is printed with a blank`);
    assert.deepEqual(derived(f), [], `${name}: nothing is written`);
  }
  const noLaunch = readbackFixture();
  noLaunch.editJson(noLaunch.rids.node, 'stage-facts.json', s => s);
  const fs = await import('node:fs');
  fs.rmSync(path.join(noLaunch.series, 'readback'), { recursive: true });
  assert.match(text(await run(noLaunch)), /the launch's read-back readback\/p3-<utc>.json \(no file of the slot names the mask 8-13\)/);
});

test('The_read_back_of_a_slot_that_is_not_scored_is_refused', async () => {
  const f = readbackFixture({ scored: false });
  const result = await run(f);
  assert.equal(result.exit, 4);
  assert.match(text(result), /slot 3 is not scored yet: rbc003 \(csharp\) is ran, rbn003 \(node\) is ran; the read-back is done on a scored slot/);
  assert.deepEqual(derived(f), []);
  assert.match(text(await run(readbackFixture(), { pair: 7 })), /slot 7 has no session in the run-map for csharp and node/);
  for (const pair of ['0', '31', 'x', '1.5']) assert.match(text(await run(readbackFixture(), { pair })), /--pair is a slot number from 1 to 30/, pair);
});

test('After_a_read_back_slot_the_print_names_the_lines_still_awaited_and_none_when_both_are_there', async () => {
  const f = readbackFixture();
  const none = await run(f);
  assert.match(text(none), /slot 3 is a read-back slot: the schedule's gate waits for one dated line for each of rbc003, rbn003, written as YYYY-MM-DD \| G-1 \| holds\|refuted \| <rid> \| <evidence path> \| <who>/);
  const one = await run(readbackFixture(), { amendments: amendmentsFile(handLine({ g: 'G-1', rid: 'rbc003' })) });
  assert.match(text(one), /waits for one dated line for each of rbn003, written as/);
  assert.doesNotMatch(text(one), /each of rbc003/);
  const both = await run(readbackFixture(), { amendments: amendmentsFile([handLine({ g: 'G-1', rid: 'rbc003' }), handLine({ g: 'G-1', rid: 'rbn003', verdict: 'refuted' })].join('\n')) });
  assert.match(text(both), /both sessions that count have their dated read-back line[^\n]*none is awaited/);
  const rehearsal = await run(readbackFixture({ rehearsal: true }));
  assert.match(text(rehearsal), /none is awaited/, 'a rehearsal has no judge');
  const other = await run(readbackFixture({ slot: 1, task: '04' }), { pair: 1 });
  assert.match(text(other), /slot 1 is not a read-back slot of this series' schedule: no dated line is awaited/);
  const unrevealed = readbackFixture();
  const fs = await import('node:fs');
  fs.rmSync(path.join(unrevealed.repo, PREREG, 'seed.txt'));
  assert.match(text(await run(unrevealed)), /the seed is not revealed/);
});

test('A_row_or_a_rule_the_registered_file_leaves_open_is_a_refusal_and_never_a_default_for_the_read_back', async () => {
  const RULES = `${PREREG}/pilot-rules.json`;
  const edit = change => ({ [RULES]: `${JSON.stringify(change(JSON.parse(REGISTERED[RULES])), null, 2)}\n` });
  const cases = [
    ['a field the file does not name', edit(r => ({ ...r, readback: { ...r.readback, fields: r.readback.fields.slice(1) } })), /readback.fields does not hold "the agent box's argv"/],
    ['a field the tool does not compare', edit(r => ({ ...r, readback: { ...r.readback, fields: [...r.readback.fields, { field: 'a ninth field', stored: 'x', comparedWith: 'y' }] } })), /readback.fields holds "a ninth field", which the tool does not compare/],
    ['a field without its words', edit(r => ({ ...r, readback: { ...r.readback, fields: r.readback.fields.map((x, i) => (i === 2 ? { ...x, comparedWith: '' } : x)) } })), /has no stored or comparedWith words/],
    ['a difference that is no longer refuted', edit(r => ({ ...r, readback: { ...r.readback, difference: 'noted' } })), /readback.difference is "noted", the tool implements refuted/],
    ['no readback section', edit(({ readback: _gone, ...r }) => r), /the readback section is missing/],
  ];
  for (const [name, repoOver, why] of cases) {
    const result = await run(readbackFixture({ repoOver }));
    assert.equal(result.exit, 4, name);
    assert.match(text(result), why, name);
  }
});

test('The_read_back_never_replaces_a_file_it_wrote_and_a_later_read_is_another_file', async () => {
  const f = readbackFixture();
  await run(f);
  const first = derived(f);
  const same = await run(f);
  assert.equal(same.exit, 0, 'the same read at the same time is the same file');
  const later = await run(f, { now: () => new Date('2026-12-03T09:00:05Z') });
  assert.equal(later.exit, 0);
  assert.deepEqual(derived(f).toSorted(), [...first, 'readback-3-20261203T090005Z.json'].toSorted());
});
