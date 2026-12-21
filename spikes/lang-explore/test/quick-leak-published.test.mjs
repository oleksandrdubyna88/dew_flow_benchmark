// The registry of published material in `leakcheck` (plan todo/PLAN_lang_comparison_v2_publication.md §10, T1 to T8, T11 and T24 to T27): the lines of a published reference file are no needles where its bytes are public, and every other
// private line still is. INVENTED content, temp repositories, a temp private side. Each behaviour has its control: the same run with no registry fails for the real reason.
import '../../minigit-bench/test/fake-home.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PUBLISHED_PATH } from '../lib/leak-published.mjs';
import { commit, git } from './quick-leak-repos-fixture.mjs';
import { CASE_LINE, DEFECT, GEN, ORACLE, SLUGS, benchWith, head, publicOf, publishedFiles, refLine, registryText, run, taskRepo, taskRepoLocal, withGitFailing, world } from './quick-leak-published-fixture.mjs';

const candidateOf = files => { const repo = taskRepo(files); return { repo, sha: head(repo) }; };
const fine = (r, what = '') => assert.equal(r.exit, 0, `${what} ${r.said}`);
const found = (r, pattern, what = '') => { assert.equal(r.exit, 5, `${what} ${r.said}`); assert.match(r.said, pattern, what); };

test('The_lines_of_a_reference_file_in_force_are_no_needles_and_the_count_is_the_number_of_distinct_lines', async () => {
  const w = world({ witness: false });
  const published = publishedFiles(w);
  const r = await run(w, { bench: benchWith(registryText(w)), candidate: candidateOf(published) });
  fine(r);
  assert.match(r.said, /code lines that are public and no needle: task 04: 5;/);
  assert.match(r.progress, /published registry: [0-9a-f]{12} at origin\/main [0-9a-f]{12}, 2 files of tasks 04: verified against the private copies/);
  const control = await run(w, { bench: benchWith('', { none: true }), candidate: candidateOf(published) });
  found(control, /refs\/csharp\/Rule\.cs/, 'the control, with no registry');
});

test('A_witness_line_that_equals_a_registered_reference_line_is_no_needle', async () => {
  const w = world();
  const published = publishedFiles(w);
  fine(await run(w, { bench: benchWith(registryText(w)), candidate: candidateOf(published) }));
  found(await run(w, { bench: benchWith('', { none: true }), candidate: candidateOf(published) }), /mutants\/W-04-01\/csharp\/Rule\.cs/, 'the control: the 8858 case, a witness that copies the reference');
});

test('A_witness_defect_line_in_the_candidate_is_still_a_finding_naming_the_witness', async () => {
  const w = world();
  const r = await run(w, { bench: benchWith(registryText(w)), candidate: candidateOf({ ...publishedFiles(w), 'notes/defect.md': `${DEFECT('04')}\n` }) });
  found(r, /notes\/defect\.md:1 \(substring, task 04, mutants\/W-04-01\/csharp\/Rule\.cs lines 2\)/);
});

test('A_generator_line_and_an_oracle_line_in_the_candidate_stay_findings', async () => {
  const w = world();
  const bench = benchWith(registryText(w));
  found(await run(w, { bench, candidate: candidateOf({ ...publishedFiles(w), 'notes/gen.md': `${GEN('04')}\n` }) }), /notes\/gen\.md:1 \(substring, task 04, gen\.py lines 2\)/);
  found(await run(w, { bench, candidate: candidateOf({ ...publishedFiles(w), 'notes/oracle.md': `${ORACLE('04')}\n` }) }), /notes\/oracle\.md:1 \(substring, task 04, brute\.py lines 2\)/);
});

test('A_case_line_is_still_found_when_a_registered_reference_holds_the_same_line', async () => {
  const w = world({ caseLines: { '04': CASE_LINE('04') }, refs: { '04': { 'csharp/Rule.cs': `${refLine('04', 1)}\nlog(${CASE_LINE('04')}); // the case line inside a longer line\n${CASE_LINE('04')}\n` } } });
  const r = await run(w, { bench: benchWith(registryText(w)), candidate: candidateOf(publishedFiles(w)) });
  found(r, /csharp\/Rule\.cs:3 \((?:substring|line), task 04, cases\/h001\.out/, 'the whole line: the exact-line tier');
  assert.match(r.said, /csharp\/Rule\.cs:2 \(substring, task 04, cases\/h001\.out/, 'inside a longer line only the substring tier sees it: the case line that a code needle hid at the build is kept');
});

test('Three_case_lines_and_a_chunk_of_a_long_case_line_inside_a_registered_file_are_still_found', async () => {
  const long = Array.from({ length: 40 }, (_, i) => `seg${i}-${(i * 7919 + 13).toString(36)}`).join(' ');
  const out = `transcript 04\nfirst invented window line 0001\nsecond invented window line 0002\nthird invented window line 0003\n${long}\nexit 0\n`;
  const window = world({ caseOutput: { '04': out }, refs: { '04': { 'csharp/Rule.cs': `${refLine('04', 1)}\nfirst invented window line 0001\nsecond invented window line 0002\nthird invented window line 0003\n` } } });
  found(await run(window, { bench: benchWith(registryText(window)), candidate: candidateOf(publishedFiles(window)) }), /cases\/h001\.out/, 'three consecutive case lines');
  const chunk = world({ caseOutput: { '04': out }, refs: { '04': { 'csharp/Rule.cs': `${refLine('04', 1)}\n${long.slice(0, 200)}\n` } } });
  found(await run(chunk, { bench: benchWith(registryText(chunk)), candidate: candidateOf(publishedFiles(chunk)) }), /\(chunk, task 04, cases\/h001\.out/, 'a chunk of a long case line');
});

test('A_six_word_note_phrase_inside_a_registered_file_is_still_a_shingle_finding', async () => {
  const w = world({ refs: { '04': { 'csharp/Rule.cs': `${refLine('04', 1)}\n// invented notes about the order of invented events\n` } } });
  const r = await run(w, { bench: benchWith(registryText(w)), candidate: candidateOf(publishedFiles(w)) });
  found(r, /\(shingle, task 04, private notes\)/);
});

test('A_registry_on_the_branch_only_and_an_edited_working_tree_file_exempt_nothing', async () => {
  const w = world();
  const published = publishedFiles(w);
  const branchOnly = await run(w, { bench: benchWith(registryText(w), { onMain: false }), candidate: candidateOf(published) });
  found(branchOnly, /refs\//, 'the registry is on the branch only');
  assert.match(branchOnly.progress, /published registry: none at origin\/main/);
  const edited = benchWith('', { none: true });
  mkdirSync(path.dirname(path.join(edited, PUBLISHED_PATH)), { recursive: true });
  writeFileSync(path.join(edited, PUBLISHED_PATH), registryText(w));
  const r = await run(w, { bench: edited, candidate: candidateOf(published) });
  found(r, /refs\//, 'the registry is an edited working-tree file');
  assert.match(r.progress, /published registry: none at origin\/main/);
});

test('A_reference_file_that_is_not_registered_keeps_its_needles', async () => {
  const w = world();
  const r = await run(w, { bench: benchWith(registryText(w, { files: { '04': ['csharp/Rule.cs'] } })), candidate: candidateOf(publishedFiles(w)) });
  found(r, /node\/rule\.js:\d+ \((?:substring|line), task 04, refs\/node\/rule\.js/);
  assert.match(r.said, /tasks\/04-rule-api\/reference\/node\/rule\.js/);
});

test('A_registry_whose_bytes_are_not_public_yet_exempts_nothing_and_the_line_says_zero_in_force', async () => {
  const w = world();
  const bench = benchWith(registryText(w));
  const onBranch = await run(w, { bench, task: taskRepoLocal(publishedFiles(w)) });
  found(onBranch, /task repository/, 'the files are on the local branch of the task repository only');
  assert.match(onBranch.said, /in force: 0 of 2 at the task repository's origin\/main [0-9a-f]{12}/);
  const inBench = benchWith(registryText(w));
  commit(inBench, { 'notes/copy.md': `${refLine('04', 2)}\n` }, 'a reference line in a bench file');
  git(inBench, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  const bench2 = await run(w, { bench: inBench, task: taskRepo({}) });
  found(bench2, /bench repository.*notes\/copy\.md/s, 'a reference line in a bench file');
  assert.match(bench2.said, /in force: 0 of 2/);
});

test('The_files_at_the_task_repositorys_origin_main_put_the_entries_in_force_and_one_byte_or_another_path_does_not', async () => {
  const w = world();
  const bench = benchWith(registryText(w));
  const published = publishedFiles(w);
  const clean = await run(w, { bench, task: taskRepo(published) });
  fine(clean);
  assert.match(clean.said, /in force: 2 of 2 at the task repository's origin\/main [0-9a-f]{12}/);
  const changed = { ...published, [publicOf('04', 'node/rule.js')]: `${published[publicOf('04', 'node/rule.js')]}// one byte more\n` };
  const oneByte = await run(w, { bench, task: taskRepo(changed) });
  found(oneByte, /refs\/node\/rule\.js/, 'one byte changed at the registered path');
  assert.match(oneByte.said, /in force: 1 of 2/);
  const moved = Object.fromEntries(Object.entries(published).map(([p, text]) => [p.replace('/reference/', '/elsewhere/'), text]));
  const other = await run(w, { bench, task: taskRepo(moved) });
  found(other, /refs\//, 'the files at another path');
  assert.match(other.said, /in force: 0 of 2/);
});

test('A_candidate_alone_is_clean_where_it_holds_the_registered_bytes_and_fails_at_another_path_or_with_one_byte_changed', async () => {
  const w = world();
  const bench = benchWith(registryText(w));
  const published = publishedFiles(w);
  const same = await run(w, { bench, candidate: candidateOf(published) });
  fine(same);
  assert.match(same.said, /the candidate holds 2 of 2 registered file\(s\) byte for byte/);
  assert.match(same.said, /in force: 0 of 2 at the task repository's origin\/main no task repository/);
  const moved = Object.fromEntries(Object.entries(published).map(([p, text]) => [p.replace('/reference/', '/elsewhere/'), text]));
  found(await run(w, { bench, candidate: candidateOf(moved) }), /refs\//, 'the same lines at another path');
  const changed = { ...published, [publicOf('04', 'csharp/Rule.cs')]: `${published[publicOf('04', 'csharp/Rule.cs')]}// one byte more\n` };
  found(await run(w, { bench, candidate: candidateOf(changed) }), /refs\//, 'one byte changed at the registered path');
});

test('The_ref_is_a_constant_a_task_base_branch_puts_nothing_in_force_an_unresolved_ref_is_said_and_a_git_failure_is_a_refusal', async () => {
  const w = world();
  const bench = benchWith(registryText(w));
  const local = taskRepoLocal(publishedFiles(w));
  git(local, 'branch', 'topic');
  const base = await run(w, { bench, task: local, values: { 'task-base': 'topic' } });
  assert.equal(base.exit, 5, base.said);
  assert.match(base.said, /in force: 0 of 2/);
  const unborn = await run(w, { bench, task: taskRepo(publishedFiles(w), { onMain: false }) });
  assert.equal(unborn.exit, 5, 'findings, not a refusal');
  assert.match(unborn.said, /in force: 0 of 2 at the task repository's origin\/main not resolved/);
  const broken = await withGitFailing(`tasks/${SLUGS['04']}`, () => run(w, { bench, task: taskRepo(publishedFiles(w)) }));
  assert.equal(broken.exit, 4, broken.said);
  assert.match(broken.said, /could not be read/);
});
