// The shared contract of the adjudication's two files (F3.S3, PR 13; the plan round's finding 1): ONE module validates `adjudication/summary.json` and `adjudication/revised.json` as PR 12's section defines them and computes the fingerprint of the
// sessions' `score.json` files. `extract.mjs` imports it and PR 12 will import the same module, so the writer and the reader cannot drift. Tested directly here, on plain values and on a temp folder; no series is needed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { REVISED_ROW_KEYS, completeProblem, dataRowsProblem, fingerprintText, revisedProblems, scoreFingerprint, staleProblem, summaryProblems } from '../adjudication-contract.mjs';
import { importsOf } from './import-walk.mjs';
import { REPO } from '../../../../spikes/lang-explore/lib/paths.mjs';

const sha = text => createHash('sha256').update(text).digest('hex');
const HEAD = { tool: { name: 'adjudicate', files: { 'research/lang-v2/tools/adjudicate.mjs': 'a'.repeat(40) } }, tag: { name: 'prereg/x', commit: 'b'.repeat(40) }, rules: { file: 'adjudication-rules.json', sha256: 'c'.repeat(64) }, reads: [] };
const row = (over = {}) => ({ rid: 'r1', task: '04', stack: 'csharp', round: 1, attempt: 1, primaryVerdict: 'rejected', revisedVerdict: 'accepted', primaryAccepted: false, revisedAccepted: true, packets: 2, droppedCases: 2, buildFailed: false, harnessCases: 0, harnessPivotal: false, ...over });
const revised = (over = {}) => ({ head: HEAD, rows: [row()], droppedCasesPerTask: { '04': 2 }, complete: true, fingerprint: 'd'.repeat(64), ...over });
const summaryRow = (over = {}) => ({ task: '04', stack: 'csharp', packets: 2, buildFailed: 0, step1: { 'spec-ambiguity': 1, 'not-ambiguous': 1 }, step2: { product: 1, harness: 0 }, mixed: 1, alwaysFailing: 1, ...over });
const summary = (over = {}) => ({ head: HEAD, rows: [summaryRow()], complete: true, ...over });

test('The_revised_file_of_the_registered_shape_is_valid_and_each_departure_from_the_allowed_keys_is_named', () => {
  assert.deepEqual(revisedProblems(revised()), [], 'the registered shape has no problem');
  assert.deepEqual([...REVISED_ROW_KEYS].sort(), Object.keys(row()).sort(), 'the allowed keys of a row are the 14 of the plan');
  const named = (value, word) => assert.ok(revisedProblems(value).some(p => p.includes(word)), `${word}: ${JSON.stringify(revisedProblems(value))}`);
  named(revised({ reason: 'a case reads x' }), 'reason');
  named(revised({ rows: [row({ caseId: 'h01' })] }), 'caseId');
  named(revised({ rows: [{ ...row(), packets: undefined }] }), 'packets');
  named(revised({ rows: [row({ revisedVerdict: 'maybe' })] }), 'revisedVerdict');
  named(revised({ rows: [row({ revisedAccepted: false })] }), 'revisedAccepted');
  named(revised({ rows: [row({ harnessPivotal: true, harnessCases: 0 })] }), 'harnessPivotal');
  named(revised({ rows: [row({ packets: -1 })] }), 'packets');
  named(revised({ fingerprint: 'xyz' }), 'fingerprint');
  named(revised({ head: { ...HEAD, rules: undefined } }), 'head.rules');
  named(revised({ droppedCasesPerTask: { '04': 'two' } }), 'droppedCasesPerTask');
  named(revised({ rows: 'none' }), 'rows');
});

test('Complete_means_complete_true_and_a_file_that_is_not_complete_is_named_with_its_row_count', () => {
  assert.equal(completeProblem(revised()), null);
  assert.match(completeProblem(revised({ complete: false })), /1 row\(s\).*not complete/);
  assert.match(completeProblem(revised({ complete: undefined })), /not complete/);
});

test('The_summary_holds_counts_only_and_a_reason_a_string_or_a_stray_key_is_named', () => {
  assert.deepEqual(summaryProblems(summary()), []);
  const named = (value, word) => assert.ok(summaryProblems(value).some(p => p.includes(word)), `${word}: ${JSON.stringify(summaryProblems(value))}`);
  named(summary({ rows: [summaryRow({ reason: 'x quotes a case' })] }), 'reason');
  named(summary({ rows: [summaryRow({ packets: 'two' })] }), 'packets');
  named(summary({ rows: [summaryRow({ step1: { 'spec-ambiguity': 1, 'not-ambiguous': 1, why: 'x' } })] }), 'step1');
  named(summary({ rows: [summaryRow({ mixed: 1.5 })] }), 'mixed');
  named(summary({ note: 'a case' }), 'note');
});

test('The_fingerprint_is_the_sha256_over_the_sorted_lines_rid_space_sha256_of_each_score_json', () => {
  const dir = tmpDir('lv2-contract');
  for (const [rid, text] of [['b2', '{"b":2}\n'], ['a1', '{"a":1}\n']]) { mkdirSync(path.join(dir, 's', rid, 'score'), { recursive: true }); writeFileSync(path.join(dir, 's', rid, 'score', 'score.json'), text); }
  const expected = `a1 ${sha('{"a":1}\n')}\nb2 ${sha('{"b":2}\n')}\n`;
  assert.equal(fingerprintText(new Map([['b2', sha('{"b":2}\n')], ['a1', sha('{"a":1}\n')]])), expected, 'sorted by rid, one line each, a newline after each');
  const first = scoreFingerprint({ series: dir, rids: ['b2', 'a1'] });
  assert.equal(first.ok, true, first.reason);
  assert.equal(first.value, sha(expected), 'the sha256 over that text');
  assert.equal(scoreFingerprint({ series: dir, rids: ['a1', 'b2'] }).value, first.value, 'the order of the argument changes nothing');
  writeFileSync(path.join(dir, 's', 'a1', 'score', 'score.json'), '{"a":2}\n');
  assert.notEqual(scoreFingerprint({ series: dir, rids: ['a1', 'b2'] }).value, first.value, 'one changed byte changes it');
  const absent = scoreFingerprint({ series: dir, rids: ['a1', 'zz'] });
  assert.equal(absent.ok, false);
  assert.match(absent.reason, /zz.*score\.json/, 'a session without its score file is named');
  symlinkSync(path.join(dir, 's', 'a1', 'score', 'score.json'), path.join(dir, 's', 'b2', 'score', 'link.json'));
  mkdirSync(path.join(dir, 's', 'c3', 'score'), { recursive: true });
  symlinkSync(path.join(dir, 's', 'a1', 'score', 'score.json'), path.join(dir, 's', 'c3', 'score', 'score.json'));
  assert.match(scoreFingerprint({ series: dir, rids: ['c3'] }).reason, /c3.*link/, 'a link is never followed');
});

test('A_revised_file_whose_fingerprint_is_not_the_one_of_the_score_files_now_is_stale_and_the_counts_are_named', () => {
  assert.equal(staleProblem({ file: revised({ fingerprint: 'e'.repeat(64) }), fingerprint: 'e'.repeat(64) }), null);
  assert.match(staleProblem({ file: revised({ fingerprint: 'e'.repeat(64) }), fingerprint: 'f'.repeat(64) }), /stale.*1 row\(s\).*re-scor/s);
});

test('The_rows_of_the_revised_file_are_exactly_the_data_sessions_and_the_differences_are_counted_and_named', () => {
  const rows = [row({ rid: 'r1' }), row({ rid: 'r2' })];
  assert.equal(dataRowsProblem({ rows, rids: ['r2', 'r1'] }), null, 'the order is no matter');
  assert.match(dataRowsProblem({ rows, rids: ['r1', 'r2', 'r3'] }), /1 data session\(s\) have no row: r3/);
  assert.match(dataRowsProblem({ rows, rids: ['r1'] }), /1 row\(s\) name no data session: r2/);
  assert.match(dataRowsProblem({ rows: [...rows, row({ rid: 'r1' })], rids: ['r1', 'r2'] }), /twice: r1/);
});

test('extract_and_PR_12_import_the_one_module_so_the_validator_and_the_fingerprint_have_one_source', () => {
  const importers = ['extract-adjudication.mjs'].map(f => importsOf({ root: REPO, file: `research/lang-v2/tools/${f}` }));
  assert.ok(importers.every(list => list.includes('research/lang-v2/tools/adjudication-contract.mjs')), 'the extract imports the shared module');
  assert.equal(sha('x').length, 64);
});

test('The_contract_takes_the_stack_list_and_the_sha256_from_the_modules_that_own_them_and_defines_neither', () => {
  const source = readFileSync(path.resolve(import.meta.dirname, '..', 'adjudication-contract.mjs'), 'utf8');
  assert.match(source, /import \{ STACK_IDS \} from '\.\/record-constants\.mjs'/, 'the stacks are the shared list');
  assert.match(source, /import \{ sha256Of \} from '\.\/boundary\.mjs'/, 'the hash is the shared helper');
  assert.doesNotMatch(source, /const STACKS|createHash|const sha256Of/, 'no second copy of either');
  assert.match(completeProblem({ rows: [], complete: false }, 'adjudication/summary.json'), /^adjudication\/summary\.json holds 0 row\(s\) and is not complete/, 'the file is named');
});
