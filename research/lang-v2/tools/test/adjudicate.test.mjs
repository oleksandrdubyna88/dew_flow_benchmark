// `adjudicate.mjs`, the packets (F3.S3, PR 12; scenarios 93 to 96, 99, 100, 101d, 101g and 101h): the packets of a synthetic ten-pass series, against the registered rules. Fixture series in a temp home (`adjudicate-fixture.mjs`); no private file, no real case id.
// The steps, the revised file and the whole run are in `adjudicate-steps.test.mjs`, `adjudicate-revised.test.mjs` and `adjudicate-run.test.mjs`.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { maskRules } from '../../../../spikes/minigit-bench/lib/adjudicate.mjs';
import { REPO } from '../../../../spikes/lang-explore/lib/paths.mjs';
import { adjFixture, failing, filesUnder, mapOf, must, packetsOf, refused, rulesRepo, run, sentenceOf, specOf, defaultSpecs, RULES_REL } from './adjudicate-fixture.mjs';
import { git } from './fixture.mjs';

const rulesOnDisk = () => JSON.parse(readFileSync(path.join(REPO, RULES_REL), 'utf8'));
const only = (task, stack) => ({ spec }) => spec.task === task && spec.stack === stack;

test('Every_case_that_failed_in_a_completed_pass_gets_one_packet_and_a_case_clean_in_all_ten_gets_none', async () => {
  const plan = ({ spec, n }) => {
    if (only('05', 'csharp')({ spec })) return [...(n === 3 || n === 4 ? [failing('hq05x1')] : []), failing('s01'), ...(n === 10 ? [failing('hq05x2')] : [])];
    return only('05', 'node')({ spec }) && n === 1 ? [failing('hq05x1')] : [];
  };
  const f = await adjFixture({ plan });
  await must(f, 'packets');
  const entries = Object.values(mapOf(f.series).entries);
  const key = e => `${e.rid}/${e.caseId}`;
  assert.deepEqual(entries.map(key).toSorted(), ['05c1/hq05x1', '05c1/hq05x2', '05c1/s01', '05n1/hq05x1'], 'one packet for each case of each session that failed in at least one completed pass: failing in two passes of ten, in one of ten, or in all ten alike');
  const packets = packetsOf(f.series);
  assert.equal(Object.keys(packets).length, 4, 'one file for each');
  assert.deepEqual(Object.keys(packets).toSorted(), Object.keys(mapOf(f.series).entries).toSorted(), 'and the map names exactly those blind ids');
  assert.equal(entries.some(e => ['hq05x3', 's02'].includes(e.caseId)), false, 'a case clean in all ten passes gives none');
  assert.equal(entries.filter(e => e.rid === '07c1').length, 0, 'a session that failed no case gives none');
});

/** A series whose first session fails one case, with different evidence in pass 2 (the first failing pass), pass 4 and pass 5, and cites R2 and R3. */
const evidencePlan = ({ spec, n }) => {
  if (!only('05', 'csharp')({ spec }) || ![2, 4, 5].includes(n)) return [];
  const text = n === 2 ? 'FIRST-EVIDENCE seen on 05c1 under csharp (bare)' : 'LATER-EVIDENCE';
  return [failing('hq05x1', { rIds: ['R2', 'R3'], comparison: text, reason: `wrong answer ${text}` })];
};

test('A_packet_shows_the_case_the_cited_sentences_the_evidence_and_the_pass_pattern_and_nothing_of_the_stack_or_the_arm', async () => {
  const f = await adjFixture({ plan: evidencePlan });
  await must(f, 'packets');
  const [blindId, packet] = Object.entries(packetsOf(f.series))[0];
  assert.deepEqual(Object.keys(packet).toSorted(), ['blindId', 'case', 'evidence', 'pattern', 'requirements'], 'the five parts, and no memory part for a case that is not a memory limit');
  assert.equal(packet.blindId, blindId);
  assert.deepEqual(packet.case, { id: 'hq05x1', set: 'heldout' }, 'the case');
  assert.deepEqual(packet.requirements, [{ id: 'R2', text: sentenceOf('05', 'R2') }, { id: 'R3', text: sentenceOf('05', 'R3') }], 'the sentences of the ids the case cites, from the frozen spec of its task');
  assert.equal(packet.evidence.pass, 2, 'the evidence is the first failing completed pass, by its number');
  assert.match(packet.evidence.comparison, /FIRST-EVIDENCE/);
  assert.equal(JSON.stringify(packet).includes('LATER-EVIDENCE'), false, 'and no later pass\'s');
  assert.deepEqual(packet.pattern, { '2cpu': { failed: 1, completed: 5 }, '8cpu': { failed: 2, completed: 5 } }, 'in how many completed passes of each profile it failed: pass 5 is on the 2-CPU profile, passes 2 and 4 on the 8-CPU one');
  const text = JSON.stringify(packet);
  for (const word of ['05c1', 'csharp', 'node', 'bare']) assert.equal(text.includes(word), false, `the packet names no ${word}: the stack, the arm and the session are masked or absent`);
});

/** One sample for each registered rule, by the rule's name: a text the rule is meant to mask, and what must be gone from it. */
const SAMPLES = Object.freeze({
  'stack-frames': { text: '    at Object.run (somewhere:1:2)', gone: ['Object.run'] },
  paths: { text: 'read /home/dev/work/app/data.txt', gone: ['/home/dev'] },
  'runtime-names': { text: 'started by dotnet and nodejs', gone: ['dotnet', 'nodejs'] },
  'exception-names': { text: 'an ArgumentException happened', gone: ['ArgumentException'] },
  'arm-names': { text: 'the bare arm', gone: ['bare'] },
  'log-shapes': { text: '{"level":30,"time":1700000000000,"pid":1}', gone: ['"level"'] },
  'runtime-messages': { text: 'Object reference not set to an instance of an object.', gone: ['Object reference'] },
  'stack-names': { text: 'served by Fastify and Kestrel', gone: ['Fastify', 'Kestrel'] },
  'heap-keys': { text: 'DOTNET_gcServer=1 and --max-old-space-size=4096', gone: ['DOTNET_gcServer', 'max-old-space-size'] },
  'abort-shapes': { text: 'JavaScript heap out of memory', gone: ['heap out of memory'] },
  'compiler-codes': { text: 'error TS2304 and CS0103', gone: ['TS2304', 'CS0103'] },
  'file-suffixes': { text: 'see Program.cs and package.json', gone: ['Program.cs', 'package.json'] },
});

test('Every_registered_runtime_word_is_masked_in_a_packet_and_the_tool_has_no_mask_of_its_own', async () => {
  const registered = rulesOnDisk().masks.added;
  const names = [...maskRules.map(r => r.name), ...registered.map(r => r.name)];
  assert.deepEqual(names.filter(n => SAMPLES[n] === undefined), [], 'every rule v1 or the file holds has a sample here: a rule added later is noticed');
  const observed = names.map(name => ({ kind: 'reply', text: SAMPLES[name].text }));
  const sample = failing('hq05x1', { entries: { expected: 'x', observed }, comparison: SAMPLES['stack-names'].text, reason: SAMPLES.paths.text });
  const traced = failing('hq05x2', { stderr: 'Unhandled exception. a failure\n   at Frame.one()' });
  const plain = failing('s01', { stderr: 'bad input: 7' });
  const plan = ({ spec, n }) => (only('05', 'csharp')({ spec }) && n === 1 ? [sample, traced, plain] : []);
  const f = await adjFixture({ plan });
  await must(f, 'packets');
  const byCase = Object.fromEntries(Object.values(packetsOf(f.series)).map(p => [p.case.id, p]));
  const packet = byCase.hq05x1;
  assert.equal(byCase.hq05x2.evidence.stderr, '<runtime output>', 'v1\'s stderr mask: a trace is replaced whole');
  assert.equal(byCase.s01.evidence.stderr, 'bad input: 7', 'and a plain one-line message survives');
  names.forEach((name, i) => {
    const masked = packet.evidence.entries.observed[i].text;
    for (const word of SAMPLES[name].gone) assert.equal(masked.includes(word), false, `${name}: ${JSON.stringify(masked)} still holds ${word}`);
    assert.notEqual(masked, SAMPLES[name].text, `${name}: the sample was changed`);
  });
  for (const rule of registered) assert.ok(new RegExp(rule.pattern, rule.flags).test(SAMPLES[rule.name].text), `${rule.name}: the sample is an instance of the registered pattern`);
  assert.doesNotMatch(packet.evidence.comparison, /Fastify|Kestrel/, 'the comparison text is masked too');
  assert.doesNotMatch(packet.evidence.reason, /\/home\/dev/, 'and the reason');
  const list = JSON.parse(readFileSync(path.join(f.series, 'adjudication-packets', 'masks.json'), 'utf8'));
  assert.deepEqual(list.masks.map(m => m.name), names, 'the mask list: v1\'s rules in v1\'s order, then the file\'s added rules in the file\'s order, and no other');
  assert.equal(JSON.stringify(list).includes('kestrel'), false, 'the list names the rules and their replacements, never a pattern (a pattern is a list of the runtimes\' own words)');
  const none = await rulesRepo({ rules: r => ({ ...r, masks: { ...r.masks, added: [] } }) });
  const bare = await adjFixture({ plan });
  await must(bare, 'packets', { repo: none.repo, root: none.repo });
  const unmasked = Object.values(packetsOf(bare.series)).find(p => p.case.id === 'hq05x1');
  assert.match(unmasked.evidence.entries.observed[names.indexOf('stack-names')].text, /Fastify and Kestrel/, 'with no added rule in the file, nothing but v1\'s masks runs: the tool has none of its own');
  const extra = await rulesRepo({ rules: r => ({ ...r, masks: { ...r.masks, added: [...r.masks.added, { name: 'extra-word', replacement: '<extra>', pattern: 'quarry', flags: 'g' }] } }) });
  const added = await adjFixture({ plan: ({ spec, n }) => (only('05', 'csharp')({ spec }) && n === 1 ? [failing('hq05x1', { comparison: 'the quarry gate' })] : []) });
  await must(added, 'packets', { repo: extra.repo, root: extra.repo });
  assert.equal(Object.values(packetsOf(added.series))[0].evidence.comparison, 'the <extra> gate', 'a rule the file adds is applied, after v1\'s');
});

test('A_memory_limit_packet_shows_kernel_kill_or_runtime_abort_with_its_two_flags_and_never_the_runtimes_name', async () => {
  const memory = {
    hq05x1: { memory: { oomKill: 2 } },
    hq05x2: { memory: { runtimeAbort: 'dotnet', abortBelowEvidence: true } },
    hq05x3: { memory: { runtimeAbort: 'v8', childAbortLine: true } },
    s01: { memory: { oomKill: 1, abortBelowEvidence: true, childAbortLine: true } },
  };
  const plan = ({ spec, n }) => (only('05', 'csharp')({ spec }) && n === 1 ? Object.entries(memory).map(([id, over]) => failing(id, { reason: 'memory limit', ...over })) : []);
  const f = await adjFixture({ plan });
  await must(f, 'packets');
  const byCase = Object.fromEntries(Object.values(packetsOf(f.series)).map(p => [p.case.id, p]));
  assert.deepEqual(byCase.hq05x1.memory, { cause: 'kernel kill', flags: [] });
  assert.deepEqual(byCase.hq05x2.memory, { cause: 'runtime abort', flags: ['abort-below-evidence'] });
  assert.deepEqual(byCase.hq05x3.memory, { cause: 'runtime abort', flags: ['child-abort-line'] });
  assert.deepEqual(byCase.s01.memory, { cause: 'kernel kill', flags: ['abort-below-evidence', 'child-abort-line'] }, 'both flags, in the order of the registered words');
  assert.equal(JSON.stringify(Object.values(byCase)).match(/\.NET|dotnet|V8|v8/i), null, 'the runtime\'s own name is shown only after the reveal');
  const plain = await adjFixture({ plan: ({ spec, n }) => (only('05', 'csharp')({ spec }) && n === 1 ? [failing('hq05x1', { memory: { runtimeAbort: 'dotnet', abortBelowEvidence: true } })] : []) });
  await must(plain, 'packets');
  assert.equal(Object.values(packetsOf(plain.series))[0].memory, undefined, 'a case that is not a memory limit by its reason shows no memory part, whatever its flags');
  const lost = await adjFixture({ plan: ({ spec, n }) => (only('05', 'csharp')({ spec }) && n === 1 ? [failing('hq05x1', { reason: 'memory limit' })] : []) });
  assert.match(await refused(lost, 'packets'), /memory limit.*neither a kernel kill nor a runtime abort/s, 'a memory limit with no cause is a refusal: the registered words are the two');
  assert.deepEqual(filesUnder(path.join(lost.series, 'adjudication')), {}, 'and nothing is written');
});

test('A_failed_build_gets_no_packet_and_is_counted_apart', async () => {
  const specs = defaultSpecs(({ task, stack }) => (task === '05' && stack === 'csharp' ? { buildFailed: true } : {}));
  const plan = ({ spec, n }) => (only('05', 'node')({ spec }) && n === 1 ? [failing('hq05x1')] : []);
  const f = await adjFixture({ specs, plan });
  const stale = path.join(f.series, 's', '05c1', 'score', 'passes');
  mkdirSync(stale, { recursive: true });
  writeFileSync(path.join(stale, 'p01-2cpu-a1.json'), JSON.stringify({ kind: 'completed', record: { cases: [{ id: 'hq05x2', status: 'FAIL', reason: 'wrong answer', rIds: ['R1'] }] } }));
  const done = await must(f, 'packets');
  const entries = Object.values(mapOf(f.series).entries);
  assert.deepEqual(entries.map(e => `${e.rid}/${e.caseId}`), ['05n1/hq05x1'], 'the failed build gives no packet, even when a stale pass file of it holds a failing case; the other stack gives its own');
  assert.match(done.lines.join('\n'), /1 build-failed session\(s\) counted apart/, 'the packets step says it');
});

test('The_packets_and_the_verdicts_are_refused_inside_any_git_worktree', async () => {
  const f = await adjFixture({ plan: ({ spec, n }) => (only('05', 'csharp')({ spec }) && n === 1 ? [failing('hq05x1')] : []) });
  await git(f.home, ['init', '-q']);
  for (const step of ['packets', 'classify', 'reveal', 'class', 'revised']) {
    assert.match(await refused(f, step, { blindId: 'b0000001', verdict: 'not-ambiguous', reason: 'x' }), /inside the git worktree/, `${step} is refused where a stray git add reaches the case text`);
  }
  assert.deepEqual(filesUnder(path.join(f.series, 'adjudication-packets')), {}, 'nothing is written there');
  rmSync(path.join(f.home, '.git'), { recursive: true });
  await must(f, 'packets');
  assert.equal(Object.keys(packetsOf(f.series)).length, 1, 'outside a worktree the same call works');
});

test('The_packets_folder_holds_packets_and_the_mask_list_and_nothing_that_names_a_stack_a_verdict_or_a_session', async () => {
  const plan = ({ spec, n }) => (['05', '07'].includes(spec.task) && n === 1 ? [failing('hq05x1', { comparison: `output of ${spec.rid} on ${spec.stack}` })] : []);
  const f = await adjFixture({ plan });
  await must(f, 'packets');
  const folder = path.join(f.series, 'adjudication-packets');
  const names = Object.keys(filesUnder(folder)).toSorted();
  const blinds = Object.keys(mapOf(f.series).entries);
  assert.deepEqual(names, [...blinds.map(id => `${id}.json`), 'masks.json'].toSorted(), 'the packets and the mask list, and nothing else');
  const text = Object.values(filesUnder(folder)).join('\n');
  for (const word of [...f.specs.map(s => s.rid), 'csharp', 'node', 'bare', 'accepted', 'rejected', 'intermittent', 'spec-ambiguity', 'not-ambiguous', 'step1', 'primary', 'revised', 'verdict']) assert.equal(text.includes(word), false, `the packets folder names no ${word}`);
  assert.deepEqual(Object.keys(filesUnder(path.join(f.series, 'adjudication'))), ['map.json'], 'the map, which ties a blind id to a session, is in the verdicts folder');
  assert.ok(Object.keys(mapOf(f.series).entries[blinds[0]]).includes('rid'));
});

test('A_rule_the_registered_file_does_not_hold_is_a_refusal_and_the_packet_rule_the_mask_list_and_the_harness_class_come_from_it', async () => {
  const f = await adjFixture({ plan: ({ spec, n }) => (only('05', 'csharp')({ spec }) && n === 1 ? [failing('hq05x1')] : []) });
  const ids = rulesOnDisk().rules.map(r => r.id);
  assert.ok(ids.length >= 11 && ids.includes('harness-class'), 'the registered file holds the rules of the brief');
  for (const id of ids) {
    const without = await rulesRepo({ rules: r => ({ ...r, rules: r.rules.filter(x => x.id !== id) }) });
    assert.match(await refused(f, 'packets', { repo: without.repo, root: without.repo }), new RegExp(`rule ${id}`), `without the rule ${id} the tool refuses and names it`);
  }
  assert.deepEqual(filesUnder(path.join(f.series, 'adjudication')), {}, 'a refusal writes nothing');
  const moved = await rulesRepo({ rules: r => ({ ...r, masks: { ...r.masks, v1: { ...r.masks.v1, blob: 'f'.repeat(40) } } }) });
  assert.match(await refused(f, 'packets', { repo: moved.repo, root: moved.repo }), /masks\.v1\.blob.*not that id/s, 'v1\'s mask file that is not the blob the rules name is a refusal');
  const broken = await rulesRepo({ rules: r => ({ ...r, masks: { ...r.masks, added: [{ name: 'bad-pattern', replacement: '<x>', pattern: '(', flags: 'g' }] } }) });
  assert.match(await refused(f, 'packets', { repo: broken.repo, root: broken.repo }), /bad-pattern/, 'an added rule that is no pattern is a refusal naming it');
  const noAdded = await rulesRepo({ rules: r => ({ ...r, masks: { ...r.masks, added: undefined } }) });
  assert.match(await refused(f, 'packets', { repo: noAdded.repo, root: noAdded.repo }), /masks\.added/, 'and so is a file with no added list');
  await must(f, 'packets');
  assert.equal(Object.keys(packetsOf(f.series)).length, 1, 'the registered file itself is accepted');
});

test('A_pilot_session_and_an_environment_attempt_give_no_packet', async () => {
  const void1 = ({ slot, task, stack, attempt }) => specOf({ slot, task, stack, attempt, data: false, cls: 'void: host stop' });
  const specs = [...defaultSpecs().filter(s => !['10c1', '06n1'].includes(s.rid)), void1({ slot: 3, task: '10', stack: 'csharp', attempt: 1 }), specOf({ slot: 3, task: '10', stack: 'csharp', attempt: 2 }), void1({ slot: 5, task: '06', stack: 'node', attempt: 1 }), void1({ slot: 5, task: '06', stack: 'node', attempt: 2 })];
  const attempts = ({ spec, n }) => (spec.rid === '05c1' && n === 1 ? ['environment', 'completed'] : spec.rid === '07n1' && n === 10 ? ['environment', 'environment', 'environment'] : ['completed']);
  const strays = ({ spec }) => (['05c1', '07n1'].includes(spec.rid) ? [failing('hq05x2'), failing('hq07x2')] : []);
  const plan = Object.assign(({ spec, n }) => (['10c1', '10c2', '06n1', '06n2'].includes(spec.rid) && n <= 2 ? [failing(`hq${spec.task}x1`)] : []), { strays });
  const f = await adjFixture({ specs, plan, attempts });
  const pilot = path.join(f.series, 's', 'pl0001', 'score', 'passes');
  mkdirSync(pilot, { recursive: true });
  writeFileSync(path.join(pilot, 'p01-2cpu-a1.json'), JSON.stringify({ kind: 'completed', record: { cases: [{ id: 'hqpilotx1', status: 'FAIL', reason: 'wrong answer', rIds: ['R1'] }] } }));
  await must(f, 'packets');
  const keys = Object.values(mapOf(f.series).entries).map(e => `${e.rid}/${e.caseId}`).toSorted();
  assert.deepEqual(keys, ['10c2/hq10x1'], 'only the data attempt of the cell that had a void before it: not the void (10c1), not a cell with no data attempt, not a pilot session, and not a case that only an environment attempt failed');
  assert.equal(specs.find(s => s.rid === '10c1').data, false);
});
