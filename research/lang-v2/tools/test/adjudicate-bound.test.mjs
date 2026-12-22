// `adjudicate.mjs`, what binds the adjudication to its inputs (F3.S3, PR 12; the coai code gate, findings 2, 6, 8, 9 and 10): the rule file to the sha256 the registered manifest names, the judgements to the evidence they judged, step 1 to the reveal that froze it, a map to the data sessions
// of now, and the clock to the command. A synthetic series (`adjudicate-fixture.mjs`); no private file.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../../../../spikes/lang-explore/lib/paths.mjs';
import { RULES_REL, adjFixture, answerStep1, answerStep2, failing, filesUnder, mapOf, must, refused, toRevised } from './adjudicate-fixture.mjs';

const sha = text => createHash('sha256').update(text).digest('hex');
const planOf = ({ spec, n }) => (spec.task === '05' && n === 1 ? [failing('hq05x1'), failing('s01')] : spec.rid === '07c1' && n === 1 ? [failing('hq07x2')] : []);
const read = rel => JSON.parse(readFileSync(rel, 'utf8'));
const stepDir = (f, step) => path.join(f.series, 'adjudication', step);
const registeredText = `${JSON.stringify(read(path.join(REPO, RULES_REL)), null, 2)}\n`;
const editedRule = r => ({ ...r, rules: r.rules.map(x => (x.id === 'step-one' ? { ...x, text: `${x.text} (edited)` } : x)) });

test('A_rule_file_with_the_same_ids_and_other_text_is_refused_unless_it_has_the_registered_sha256', async () => {
  const registered = sha(registeredText);
  const edited = await adjFixture({ plan: planOf, rules: editedRule, registeredSha: registered });
  assert.match(await refused(edited, 'packets'), new RegExp(`adjudication-rules\\.json at the tag has sha256 ${sha(`${JSON.stringify(editedRule(read(path.join(REPO, RULES_REL))), null, 2)}\n`)}, not the ${registered} that .*manifest\\.json registers`), 'the same rule ids with another text: the file is not the registered one');
  assert.deepEqual(Object.keys(filesUnder(path.join(edited.series, 'adjudication'))), [], 'nothing is written');
  const unnamed = await adjFixture({ plan: planOf, registeredSha: 'not a hash' });
  assert.match(await refused(unnamed, 'packets'), /manifest\.json at the tag names no sha256 for the rule file \(identities\.adjudicationRules\)/, 'a manifest that names no hash binds nothing, so it is a refusal');
  const bound = await adjFixture({ plan: planOf, rules: editedRule });
  await must(bound, 'packets');
});

test('The_judgements_are_refused_when_a_pass_file_or_a_score_file_is_not_the_one_the_packets_were_made_from', async () => {
  const f = await adjFixture({ plan: planOf });
  await toRevised(f);
  const [id] = Object.keys(mapOf(f.series).entries);
  const pass = path.join(f.series, 's', '05c1', 'score', 'passes', 'p03-2cpu-a1.json');
  const original = readFileSync(pass, 'utf8');
  writeFileSync(pass, JSON.stringify({ ...JSON.parse(original), observedCpus: '0-7' }));
  const evidence = /the evidence changed after the packets were made/;
  assert.match(await refused(f, 'revised'), evidence, 'the same failing case ids and the same verdict, one byte of a pass file different: refused');
  assert.match(await refused(f, 'class', { blindId: id, verdict: 'product', reason: 'x' }), evidence, 'and class');
  assert.match(await refused(f, 'reveal'), evidence, 'and reveal');
  assert.match(await refused(f, 'classify', { blindId: id, verdict: 'not-ambiguous', reason: 'x' }), evidence, 'and classify');
  writeFileSync(pass, original);
  await must(f, 'revised');
  const score = path.join(f.series, 's', '07n1', 'score', 'score.json');
  writeFileSync(score, `${readFileSync(score, 'utf8')} `);
  assert.match(await refused(f, 'revised', { now: () => new Date('2026-12-19T10:00:00Z') }), evidence, 'a score file changed: the same');
});

test('The_reveal_freezes_the_step_one_answers_and_a_file_added_or_changed_after_it_refuses_every_later_step', async () => {
  const f = await adjFixture({ plan: planOf });
  await must(f, 'packets');
  const [first, ...others] = Object.keys(mapOf(f.series).entries);
  await must(f, 'classify', { blindId: first, verdict: 'not-ambiguous', reason: 'one' });
  await must(f, 'classify', { blindId: first, verdict: 'spec-ambiguity', reason: 'two' });
  for (const blindId of others) await must(f, 'classify', { blindId, verdict: 'not-ambiguous', reason: 'x' });
  await must(f, 'reveal');
  const reveal = read(path.join(adjDir(f), 'reveal.json'));
  const frozen = reveal.entries.find(e => e.blindId === first).step1;
  assert.deepEqual([frozen.n, frozen.verdict, frozen.file], [2, 'spec-ambiguity', `adjudication/step1/${first}-002.json`], 'the reveal records the answer each packet has: the current one, by file');
  assert.equal(frozen.sha256, sha(readFileSync(path.join(f.series, frozen.file))), 'with the sha256 of its bytes');
  assert.equal(reveal.step1Files.length, 2 + others.length, 'and every step-1 file there is, with its hash');
  await answerStep2(f);
  const racing = path.join(stepDir(f, 'step1'), `${others[0]}-002.json`);
  writeFileSync(racing, JSON.stringify({ format: 1, blindId: others[0], n: 2, verdict: 'spec-ambiguity', reason: 'came after the reveal' }));
  const sentence = await refused(f, 'revised');
  assert.match(sentence, new RegExp(`a step-1 answer file was added or changed after the reveal froze them \\(adjudication/step1/${others[0]}-002\\.json\\)`), 'a classify that came after the reveal: refused, naming the file');
  assert.match(await refused(f, 'class', { blindId: others[1], verdict: 'harness', reason: 'x' }), /added or changed after the reveal/, 'and every other step');
  writeFileSync(racing, '{}');
  assert.match(await refused(f, 'revised'), /added or changed after the reveal/, 'a file that holds other bytes: the same');
  const firstFile = path.join(f.series, frozen.file);
  writeFileSync(racing, readFileSync(firstFile));
  writeFileSync(firstFile, `${readFileSync(firstFile, 'utf8')} `);
  const named = await refused(f, 'revised');
  assert.ok(named.includes(frozen.file), `an answer the reveal froze, changed: refused, naming it (${named})`);
});

test('A_map_that_names_a_packet_of_a_session_that_is_not_a_data_session_now_is_refused_naming_the_rid', async () => {
  const f = await adjFixture({ plan: planOf });
  await must(f, 'packets');
  const file = path.join(f.series, 'adjudication', 'map.json');
  const map = read(file);
  writeFileSync(file, `${JSON.stringify({ ...map, entries: { ...map.entries, bfffffff: { rid: 'zz9999', task: '05', stack: 'node', round: 1, attempt: 1, caseId: 'hq05x1' } } }, null, 2)}\n`);
  writeFileSync(path.join(f.series, 'adjudication-packets', 'bfffffff.json'), '{}');
  await answerStep1(f);
  await must(f, 'reveal');
  await answerStep2(f);
  assert.match(await refused(f, 'revised'), /the map names packets of 1 session\(s\) that are not data sessions now \(zz9999\)/, 'a session made void after the packets: the stray rid is named');
});

test('The_command_passes_the_clock_and_a_library_call_without_one_is_refused_and_no_module_reads_the_ambient_clock', async () => {
  const f = await adjFixture({ plan: planOf });
  await toRevised(f);
  assert.match(await refused(f, 'revised', { now: undefined }), /revised needs a clock from its caller \(now\)/);
  assert.equal(Object.hasOwn(Object.fromEntries(readdirSync(path.join(f.series, 'adjudication')).map(n => [n, 1])), 'revised.json'), false, 'and writes nothing');
  const tools = path.join(REPO, 'research', 'lang-v2', 'tools');
  const holders = readdirSync(tools).filter(n => /^adjudicate.*\.mjs$/.test(n)).filter(n => /new Date\(|Date\.now\(/.test(readFileSync(path.join(tools, n), 'utf8')));
  assert.deepEqual(holders, ['adjudicate.mjs'], 'the clock is read in one module only, the command\'s');
  const lines = readFileSync(path.join(tools, 'adjudicate.mjs'), 'utf8').split('\n').filter(l => /new Date\(/.test(l) && !l.trim().startsWith('//') && !l.trim().startsWith('*'));
  assert.equal(lines.length, 1, 'the scan finds the one known instance');
  assert.match(lines[0], /adjudicate\(\{ \.\.\.args\.value, now: \(\) => new Date\(\) \}\)/, 'and it is in the command\'s main, where the application boundary is');
});

const adjDir = f => path.join(f.series, 'adjudication');
