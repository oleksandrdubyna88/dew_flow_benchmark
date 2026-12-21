// The registry of published material in `leakcheck`, second half (plan §10, T9, T12 to T16): a private file that changed is a refusal, the ids of a published trap table leave the public notes' list and not the gate records' one, the whole
// registry is verified with `--task`, the `file` tier, and nothing the run prints names a private text. INVENTED content, temp repositories, a temp private side.
import '../../minigit-bench/test/fake-home.mjs';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { commit, git } from './quick-leak-repos-fixture.mjs';
import { CASE_LINE, DEFECT, GEN, ORACLE, benchWith, frozenWith, head, publishedFiles, refLine, refsPath, registryText, run, taskRepo, withGitFailing, witnessPath, world } from './quick-leak-published-fixture.mjs';

const candidateOf = files => { const repo = taskRepo(files); return { repo, sha: head(repo) }; };
const fine = (r, what = '') => assert.equal(r.exit, 0, `${what} ${r.said}`);
const found = (r, pattern, what = '') => { assert.equal(r.exit, 5, `${what} ${r.said}`); assert.match(r.said, pattern, what); };
const PRIVATE_TOKENS = [/pub-ref-0\d-\d/, /only-the-witness/, /gen-line-0\d/, /oracle-line-0\d/, /invented-case-answer/, /plain-answer/, /publishedValue\d/];
const noText = (r, what) => { for (const token of PRIVATE_TOKENS) assert.doesNotMatch(`${r.said}\n${r.progress ?? ''}`, token, `${what}: the output names a private text`); };

test('A_private_file_that_changed_or_is_missing_is_a_refusal_that_names_the_registry_and_no_line_and_scans_nothing', async () => {
  const w = world();
  const bench = benchWith(registryText(w));
  const published = publishedFiles(w);
  writeFileSync(refsPath(w, '04', 'csharp/Rule.cs'), `${w.refs['04']['csharp/Rule.cs']}// one byte more\n`);
  const changed = await run(w, { bench, candidate: candidateOf(published) });
  assert.equal(changed.exit, 4, changed.said);
  assert.match(changed.said, /the published registry \(spikes\/lang-explore\/inputs\/published\.json\) is refused: entry \d+: the private file of task 04 does not have the registered sha256/);
  assert.doesNotMatch(changed.said, /clean|FAILED|held-out text found/, 'nothing was scanned');
  noText(changed, 'a changed private file');
  rmSync(refsPath(w, '04', 'node/rule.js'));
  writeFileSync(refsPath(w, '04', 'csharp/Rule.cs'), w.refs['04']['csharp/Rule.cs']);
  const missing = await run(w, { bench, candidate: candidateOf(published) });
  assert.equal(missing.exit, 4, missing.said);
  assert.match(missing.said, /entry \d+: the private file of task 04 is missing or is not a regular file/);
  noText(missing, 'a missing private file');
});

test('The_ids_of_a_published_trap_table_leave_the_public_notes_list_and_the_others_stay_flagged', async () => {
  const w = world({ ids: ['04', '05'], extraCase: true });
  const frozen = frozenWith(w, ['04']);
  const registry = registryText(w, { files: {}, table: ['04'] });
  const benchOf = words => { const repo = benchWith(registry); commit(repo, { 'research/lang-v2/note.md': `a public note that names ${words.join(' and ')}\n` }, 'a public note'); git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD'); return repo; };
  const inForce = taskRepo(publishedFiles(w, { '04': ['manifest.json'] }));
  const named = await run(w, { bench: benchOf(['W-04-01', 'trap-04-one']), task: inForce, io: { frozenFile: frozen } });
  fine(named, 'the witness id and the trap name of a published table');
  assert.match(named.said, /ids that are public: task 04: 3/);
  for (const [what, words] of [['an id of the other task', ['W-05-01']], ['an id of traps.txt that the manifest does not name', ['h002']]]) {
    found(await run(w, { bench: benchOf(words), task: inForce, io: { frozenFile: frozen } }), /a mutant or trap id of the held-out material is a word in note\.md/, what);
  }
  const absent = await run(w, { bench: benchOf(['W-04-01']), task: taskRepo({}), io: { frozenFile: frozen } });
  found(absent, /a mutant or trap id of the held-out material is a word in note\.md/, 'a table that the task repository does not hold');
  assert.match(absent.said, /ids that are public: none/);
});

test('A_gate_record_that_names_an_id_of_a_registered_task_is_still_a_finding', async () => {
  const w = world({ ids: ['04'] });
  const frozen = frozenWith(w, ['04']);
  const bench = benchWith(registryText(w, { files: {}, table: ['04'] }));
  commit(bench, { 'spikes/lang-bench/inputs/gates/spec-04.md': 'the gate record names W-04-01 by mistake\n' }, 'a gate record');
  git(bench, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  const r = await run(w, { bench, task: taskRepo(publishedFiles(w, { '04': ['manifest.json'] })), io: { frozenFile: frozen } });
  found(r, /1 line\(s\) of the gate records hold what a gate record must not: spec-04\.md:1 \(a witness or trap id\)/);
  assert.match(r.said, /ids that are public: task 04: 3/);
});

test('With_a_task_option_the_whole_registry_is_verified_and_a_needle_of_the_named_task_that_another_task_publishes_is_dropped', async () => {
  const w = world({ ids: ['04', '05'], refs: { '05': { 'node/rule.js': `${refLine('05', 4)}\n${GEN('04')}\n` } } });
  const bench = benchWith(registryText(w));
  const only05 = Object.fromEntries(Object.entries(publishedFiles(w)).filter(([p]) => p.includes('05-')));
  const same = await run(w, { bench, candidate: candidateOf(only05), values: { task: '04' } });
  fine(same, 'a generator line of task 04 that task 05 publishes');
  const control = await run(w, { bench: benchWith('', { none: true }), candidate: candidateOf(only05), values: { task: '04' } });
  found(control, /gen\.py/, 'the control: with no registry the generator line is a needle');
  writeFileSync(refsPath(w, '05', 'csharp/Rule.cs'), 'changed after the registry\n');
  const refused = await run(w, { bench, candidate: candidateOf(only05), values: { task: '04' } });
  assert.equal(refused.exit, 4, 'a registered file of ANOTHER task that changed refuses the run: the whole registry is verified');
  assert.match(refused.said, /task 05 does not have the registered sha256/);
});

test('The_file_tier_finds_a_byte_equal_copy_of_a_witness_file_and_not_a_registered_file_or_an_empty_one', async () => {
  const witnessLines = [refLine('04', 1), refLine('04', 2)];
  const w = world({ witnessLines });
  const bench = benchWith(registryText(w));
  const published = publishedFiles(w);
  const witnessCopy = `${witnessLines.join('\n')}\n`;
  const copy = await run(w, { bench, candidate: candidateOf({ ...published, 'notes/witness-copy.cs': witnessCopy }) });
  found(copy, /notes\/witness-copy\.cs \(file, task 04, mutants\/W-04-01\/csharp\/Rule\.cs\)/, 'a witness that only removes a line has no needle of its own: the whole-file hash finds its copy');
  fine(await run(w, { bench, candidate: candidateOf(published) }), 'the registered files are no file finding');
  fine(await run(w, { bench, candidate: candidateOf({ ...published, 'notes/empty.txt': '' }) }), 'an empty file is skipped');
  const generator = await run(w, { bench, candidate: candidateOf({ ...published, 'notes/gen-copy.py': `# invented generator\n${GEN('04')}\n` }) });
  found(generator, /notes\/gen-copy\.py:2 \(substring, task 04, gen\.py/, 'a whole generator file is found by its line');
  assert.doesNotMatch(generator.said, /notes\/gen-copy\.py \(file/, 'a copy that a line tier already found is one finding, not two');
  assert.equal(witnessCopy, readFileSync(witnessPath(w, '04'), 'latin1'), 'the copy is byte for byte the private witness');
});

test('Nothing_a_run_prints_names_a_private_text', async () => {
  const w = world({ caseLines: { '04': CASE_LINE('04') } });
  const bench = benchWith(registryText(w));
  const published = publishedFiles(w);
  const runs = [
    ['a clean candidate', await run(w, { bench, candidate: candidateOf(published) })],
    ['no registry', await run(w, { bench: benchWith('', { none: true }), candidate: candidateOf(published) })],
    ['a witness, generator, oracle and case line in the candidate', await run(w, { bench, candidate: candidateOf({ ...published, 'notes/all.md': [DEFECT('04'), GEN('04'), ORACLE('04'), CASE_LINE('04')].join('\n') }) })],
    ['a whole run over both repositories', await run(w, { bench, task: taskRepo(published) })],
  ];
  for (const [what, r] of runs) { noText(r, what); assert.notEqual(r.said.length + r.progress.length, 0, `${what}: the run printed something`); }
  assert.equal(runs[2][1].exit, 5);
});

test('A_witness_copy_that_one_commit_of_the_range_adds_and_a_later_one_removes_is_a_finding_in_both_repositories', async () => {
  const witnessLines = [refLine('04', 1), refLine('04', 2)];
  const w = world({ witnessLines });
  const bench = benchWith(registryText(w));
  const witnessCopy = `${witnessLines.join('\n')}\n`;
  const published = publishedFiles(w);
  const task = taskRepo(published);
  commit(task, { 'notes/witness-copy.cs': witnessCopy }, 'add a copy of a witness');
  commit(task, { 'notes/witness-copy.cs': null }, 'remove it again');
  const inTask = await run(w, { bench, task });
  found(inTask, /task repository[\s\S]*blob [0-9a-f]{12} of the history \(notes\/witness-copy\.cs\) \(file, task 04, mutants\/W-04-01\/csharp\/Rule\.cs\)/, 'a copy that is in no tree but is in the history a push publishes');
  assert.doesNotMatch(inTask.said, /pub-ref|only-the-witness/, 'no text');
  const clean = taskRepo(published);
  commit(clean, { 'notes/other.md': 'a note of no interest\n' }, 'add a note');
  commit(clean, { 'notes/other.md': null }, 'remove it');
  fine(await run(w, { bench, task: clean }), 'control: a history without the copy is clean');
  const base = head(bench);
  commit(bench, { 'notes/witness-copy.cs': witnessCopy }, 'add a copy of a witness');
  commit(bench, { 'notes/witness-copy.cs': null }, 'remove it again');
  found(await run(w, { bench, task: clean, values: { range: `${base}..HEAD` } }), /blob [0-9a-f]{12} of the history \(notes\/witness-copy\.cs\) \(file, task 04/, 'the bench half: the same copy in the range');
});

test('A_blob_of_the_history_that_cannot_be_hashed_makes_the_scan_a_refusal_and_not_a_clean_one', async () => {
  const w = world();
  const bench = benchWith(registryText(w));
  const task = taskRepo(publishedFiles(w));
  commit(task, { 'notes/big.bin': `\0${'x'.repeat(4096)}` }, 'add a binary file (its patch is a one-line notice)');
  const r = await run(w, { bench, task, io: { gitLimits: { blobs: 2000, blobBytes: 1024, commits: 200, readBytes: 1024 } } });
  assert.equal(r.exit, 4, r.said);
  assert.match(r.said, /over the read limit, so it cannot be hashed/);
  assert.doesNotMatch(r.said, /\[task repository [^\]]*\] clean/, 'the task repository half is not called clean');
});

test('A_git_that_fails_while_the_registrys_commit_is_asked_for_is_a_refusal_and_not_no_registry', async () => {
  const w = world();
  const bench = benchWith(registryText(w));
  const task = taskRepo(publishedFiles(w));
  const broken = await withGitFailing('origin/main', () => run(w, { bench, task }), 'rev-parse');
  assert.equal(broken.exit, 4, broken.said);
  assert.match(broken.said, /the published registry \(spikes\/lang-explore\/inputs\/published\.json\) could not be read: git rev-parse failed \(exit 128\)/);
  assert.doesNotMatch(broken.said, /clean/, 'nothing was scanned');
  const plain = await run(w, { bench: benchWith('', { none: true }), task });
  assert.match(plain.progress, /published registry: none at origin\/main/, 'a file that is absent at a resolved commit is "none" (plan P5)');
});

test('A_reference_samples_folder_is_a_copy_of_the_public_samples_so_it_has_no_file_hash_and_another_reference_file_still_has_one', async () => {
  const sample = 'sample-only\n';
  const extra = 'extra-only\n';
  const w = world({ refs: { '04': { 'samples/s01.in': sample, 'csharp/Extra.cs': extra } } });
  const registered = { '04': ['csharp/Rule.cs', 'node/rule.js'] };
  const bench = benchWith(registryText(w, { files: registered }));
  const published = publishedFiles(w, registered);
  fine(await run(w, { bench, candidate: candidateOf({ ...published, 'tasks/04-rule-api/samples/s01.in': sample, 'csharp/04-rule-api/samples/s01.in': sample }) }), 'a public sample byte-equal to refs/samples/<file> is no finding');
  const copy = await run(w, { bench, candidate: candidateOf({ ...published, 'notes/extra-copy.cs': extra }) });
  found(copy, /notes\/extra-copy\.cs \(file, task 04, refs\/csharp\/Extra\.cs\)/, 'a byte-equal copy of another reference file is still a file finding');
});
