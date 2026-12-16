// `adjudicate.mjs`, the steps between the packets and the revised file (F3.S3, PR 12; scenario 97 and the plan gate's finding 1, scenario 101k): the first answers and the reveal, the second answers, and what a repeated or killed `packets` run leaves. A synthetic series
// (`adjudicate-fixture.mjs`); no private file.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { writeDerived } from '../boundary.mjs';
import { adjFixture, adjudicationFile, answerStep1, failing, filesUnder, mapOf, must, packetsOf, refused, run } from './adjudicate-fixture.mjs';

const sha = text => createHash('sha256').update(text).digest('hex');
const treeHash = root => sha(JSON.stringify(filesUnder(root)));
const planOf = ({ spec, n }) => (spec.task === '05' && n === 1 ? [failing('hq05x1'), failing('s01')] : spec.rid === '07c1' && n === 1 ? [failing('hq07x2')] : []);
const answer = (f, step, blindId, verdict, reason = 'because the sentences say so') => run(f, step, { blindId, verdict, reason });

test('The_reveal_is_refused_until_every_packet_has_its_first_verdict_and_the_first_verdicts_are_frozen_after_it', async () => {
  const f = await adjFixture({ plan: planOf });
  await must(f, 'packets');
  const ids = Object.keys(mapOf(f.series).entries);
  assert.equal(ids.length, 5, 'two cases in each stack of task 05, and one in task 07');
  assert.match(await refused(f, 'reveal'), /5 packet\(s\) have no step-1 answer/, 'no answer yet: the reveal is refused and counts them');
  for (const id of ids.slice(0, 4)) assert.equal((await answer(f, 'classify', id, 'not-ambiguous')).exit, 0);
  assert.match(await refused(f, 'reveal'), new RegExp(`1 packet\\(s\\) have no step-1 answer: ${ids[4]}`), 'one is missing: the reveal is refused and names it');
  assert.equal(filesUnder(path.join(f.series, 'adjudication')).hasOwnProperty('reveal.json'), false, 'and writes nothing');
  assert.equal((await answer(f, 'classify', ids[0], 'spec-ambiguity', 'changed my mind')).exit, 0, 'before the reveal an answer may be given again');
  const first = JSON.parse(readFileSync(path.join(f.series, 'adjudication', 'step1', `${ids[0]}-001.json`), 'utf8'));
  assert.equal(first.verdict, 'not-ambiguous', 'the first answer is still there as written: the highest number is the current one');
  assert.equal((await answer(f, 'classify', ids[4], 'spec-ambiguity')).exit, 0);
  const shown = await must(f, 'reveal');
  assert.equal(shown.lines.filter(l => l.startsWith('b0')).length, 5, 'the reveal shows each packet\'s session, stack and case to the step-2 judge');
  assert.match(shown.lines.join('\n'), /task 05\s+stack csharp/);
  const reveal = adjudicationFile(f.series, 'reveal.json');
  assert.deepEqual(reveal.entries.map(e => e.blindId), [...ids].sort(), 'the reveal file maps every blind id');
  const frozen = treeHash(path.join(f.series, 'adjudication', 'step1'));
  assert.match(await refused(f, 'classify', { blindId: ids[1], verdict: 'spec-ambiguity', reason: 'too late' }), /frozen/, 'after the reveal a step-1 answer is refused');
  assert.equal(treeHash(path.join(f.series, 'adjudication', 'step1')), frozen, 'and the answers are as they were');
  assert.equal((await run(f, 'reveal')).exit, 0, 'the reveal asked again gives the same file');
});

test('A_step_answer_names_a_known_blind_id_one_of_the_registered_words_and_a_reason', async () => {
  const f = await adjFixture({ plan: planOf });
  await must(f, 'packets');
  const [id] = Object.keys(mapOf(f.series).entries);
  assert.match(await refused(f, 'classify', { blindId: 'b9999999', verdict: 'not-ambiguous', reason: 'x' }), /unknown blind id/);
  assert.match(await refused(f, 'classify', { blindId: id, verdict: 'product', reason: 'x' }), /spec-ambiguity \| not-ambiguous/, 'a step-2 word is no step-1 word');
  assert.match(await refused(f, 'classify', { blindId: id, verdict: 'not-ambiguous', reason: '  ' }), /reason is required/);
  assert.match(await refused(f, 'class', { blindId: id, verdict: 'product', reason: 'x' }), /needs the reveal first/, 'step 2 waits for the reveal');
  assert.deepEqual(Object.keys(filesUnder(path.join(f.series, 'adjudication'))), ['map.json'], 'no refusal wrote a file');
  await answerStep1(f);
  await must(f, 'reveal');
  assert.match(await refused(f, 'class', { blindId: id, verdict: 'not-ambiguous', reason: 'x' }), /product \| harness/, 'a step-1 word is no step-2 word');
});

test('A_second_answer_of_step_two_for_the_same_blind_id_is_refused_and_the_first_stands', async () => {
  const f = await adjFixture({ plan: planOf });
  await must(f, 'packets');
  await answerStep1(f);
  await must(f, 'reveal');
  const [id] = Object.keys(mapOf(f.series).entries);
  assert.equal((await answer(f, 'class', id, 'harness', 'the runner timed it')).exit, 0);
  const file = path.join(f.series, 'adjudication', 'step2', `${id}.json`);
  const written = readFileSync(file, 'utf8');
  assert.match(await refused(f, 'class', { blindId: id, verdict: 'product', reason: 'a second thought' }), /first answer stands/, 'a different answer is refused');
  assert.match(await refused(f, 'class', { blindId: id, verdict: 'harness', reason: 'the runner timed it' }), /first answer stands/, 'and so is the same answer: every answer written stays as written, once');
  assert.equal(readFileSync(file, 'utf8'), written, 'the file is byte for byte as it was written');
  assert.deepEqual(JSON.parse(written), { format: 1, blindId: id, verdict: 'harness', reason: 'the runner timed it' });
});

test('A_packets_run_that_is_repeated_or_was_killed_is_refused_and_the_other_steps_refuse_without_the_map', async () => {
  const f = await adjFixture({ plan: planOf });
  await must(f, 'packets');
  const before = treeHash(f.series);
  const packets = Object.keys(packetsOf(f.series)).length;
  assert.match(await refused(f, 'packets'), /adjudication-packets, <series>\/adjudication\/map\.json exists already.*move it aside/s, 'a second run is refused: the blind ids would change');
  assert.equal(treeHash(f.series), before, 'and changes nothing');
  assert.equal(Object.keys(packetsOf(f.series)).length, packets);

  const killed = await adjFixture({ plan: planOf });
  let writes = 0;
  const dying = args => { writes += 1; if (writes === 3) throw new Error('the process was killed'); return killedWrite(args); };
  const killedWrite = (await import('../boundary.mjs')).writeDerived;
  await assert.rejects(run(killed, 'packets', { write: dying, log: () => {} }), /was killed/, 'a write that is killed in the middle of the packets');
  const left = Object.keys(filesUnder(path.join(killed.series, 'adjudication', 'packets-staging')));
  assert.equal(left.length, 2, 'leaves the staging folder with the packets written so far, and no canonical packets folder and no map');
  assert.equal(Object.keys(filesUnder(path.join(killed.series, 'adjudication-packets'))).length, 0);
  assert.match(await refused(killed, 'packets'), /packets-staging exists already.*move it aside \(the tool deletes nothing\)/s, 'a retry is refused and says what to do');
  assert.deepEqual(Object.keys(filesUnder(path.join(killed.series, 'adjudication', 'packets-staging'))), left, 'it deleted nothing');
  for (const step of ['classify', 'reveal', 'class']) assert.match(await refused(killed, step, { blindId: 'b0000001', verdict: 'not-ambiguous', reason: 'x' }), /map\.json is absent.*run packets first/s, `${step} refuses without the map`);

  const renamed = await adjFixture({ plan: planOf });
  mkdirSync(path.join(renamed.series, 'adjudication-packets'));
  writeFileSync(path.join(renamed.series, 'adjudication-packets', 'b0000001.json'), '{}');
  assert.match(await refused(renamed, 'packets'), /adjudication-packets exists already/, 'a packets folder with no map is the leftover of a kill after the rename');
  assert.match(await refused(renamed, 'reveal'), /map\.json is absent/, 'and the steps still refuse');

  const stray = await adjFixture({ plan: planOf });
  await must(stray, 'packets');
  writeFileSync(path.join(stray.series, 'adjudication-packets', 'bfffffff.json'), '{}');
  assert.match(await refused(stray, 'reveal'), /other blind ids than the map names/, 'a packets folder whose blind ids are not exactly the map\'s is refused by the steps');
  assert.match(await refused(stray, 'classify', { blindId: Object.keys(mapOf(stray.series).entries)[0], verdict: 'not-ambiguous', reason: 'x' }), /other blind ids than the map names/);
});

test('A_rename_that_the_system_refuses_is_a_refusal_that_names_what_is_left_and_not_a_throw', async () => {
  const f = await adjFixture({ plan: planOf });
  const blocking = args => {
    const written = writeDerived(args);
    if (args.rel.endsWith('masks.json')) { mkdirSync(path.join(f.series, 'adjudication-packets', 'other'), { recursive: true }); writeFileSync(path.join(f.series, 'adjudication-packets', 'other', 'x'), 'x'); }
    return written;
  };
  const sentence = await refused(f, 'packets', { write: blocking });
  assert.match(sentence, /cannot be renamed to <series>\/adjudication-packets \(ENOTEMPTY\).*packets-staging is left as it is and no map is written.*move both aside/s, 'a failed rename is a sentence with the system\'s code');
  assert.equal(Object.hasOwn(filesUnder(path.join(f.series, 'adjudication')), 'map.json'), false, 'and the map, the mark that the packets are whole, is not written');
  assert.ok(Object.keys(filesUnder(path.join(f.series, 'adjudication', 'packets-staging'))).length > 0, 'the staged packets are still there');
});

test('A_blind_id_the_map_does_not_own_is_refused_even_when_the_object_inherits_the_word', async () => {
  const f = await adjFixture({ plan: planOf });
  await must(f, 'packets');
  await answerStep1(f);
  for (const blindId of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) assert.match(await refused(f, 'classify', { blindId, verdict: 'not-ambiguous', reason: 'x' }), /unknown blind id/, `${blindId} is no packet`);
  await must(f, 'reveal');
  for (const blindId of ['constructor', '__proto__']) assert.match(await refused(f, 'class', { blindId, verdict: 'product', reason: 'x' }), /unknown blind id/, `${blindId} is no packet in step 2 either`);
  assert.deepEqual(Object.keys(filesUnder(path.join(f.series, 'adjudication', 'step2'))), [], 'nothing was written');
});

test('An_answer_with_no_blind_id_no_verdict_or_no_reason_names_the_missing_flag', async () => {
  const f = await adjFixture({ plan: planOf });
  await must(f, 'packets');
  const [id] = Object.keys(mapOf(f.series).entries);
  const missing = { blindId: id, verdict: 'not-ambiguous', reason: 'x' };
  for (const [key, flag] of [['blindId', '--blind-id'], ['verdict', '--verdict'], ['reason', '--reason']]) {
    const sentence = await refused(f, 'classify', { ...missing, [key]: undefined });
    assert.match(sentence, new RegExp(`${flag} is required`), `without ${flag}`);
    assert.equal(/undefined/.test(sentence), false, `${flag}: the sentence does not say undefined`);
  }
  await answerStep1(f);
  await must(f, 'reveal');
  for (const [key, flag] of [['blindId', '--blind-id'], ['verdict', '--verdict'], ['reason', '--reason']]) assert.match(await refused(f, 'class', { blindId: id, verdict: 'product', reason: 'x', [key]: undefined }), new RegExp(`${flag} is required`), `class without ${flag}`);
});

test('A_source_of_blind_ids_that_repeats_gives_unique_ids_and_one_that_cannot_is_a_refusal', async () => {
  const twice = () => { let n = 0; return () => { n += 1; return `b${Math.ceil(n / 2).toString(16).padStart(7, '0')}`; }; };
  const f = await adjFixture({ plan: planOf });
  await must(f, 'packets', { newBlindId: twice() });
  assert.deepEqual(Object.keys(mapOf(f.series).entries), ['b0000001', 'b0000002', 'b0000003', 'b0000004', 'b0000005'], 'each id the source repeats is taken once, and the map holds five different ids');
  const stuck = await adjFixture({ plan: planOf });
  assert.match(await refused(stuck, 'packets', { newBlindId: () => 'b0000001' }), /the blind ids cannot be made: 1 of 5 after \d+ tries/);
});
