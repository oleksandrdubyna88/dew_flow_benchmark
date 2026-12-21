// The registry file itself (plan §10, T10, T19, T23): a registry that is there and wrong is a refusal, one row each, never "no exemption"; `pushExempt` lists only the three legal words; the committed registry (once the team lead's
// fill is in) parses and is consistent with the held-out record, with no private file read. INVENTED content, temp repositories, a temp private side.
import '../../minigit-bench/test/fake-home.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { INPUTS } from '../lib/paths.mjs';
import { fileHashesOf, hashOfLatin1 } from '../lib/leak-file-hashes.mjs';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';
import { PUBLISHED_PATH, PUSH_EXEMPT_WORDS, parsePublished } from '../lib/leak-published.mjs';
import { noRecord } from './quick-leak-fixture.mjs';
import { benchWith, frozenWith, head, publishedFiles, registryText, run, taskRepo, world } from './quick-leak-published-fixture.mjs';

const candidateOf = files => { const repo = taskRepo(files); return { repo, sha: head(repo) }; };
const base = w => JSON.parse(registryText(w, { table: ['04'] }));
const withEntry = (registry, n, over) => ({ ...registry, files: registry.files.map((f, i) => (i === n ? { ...f, ...over } : f)) });
const refused = async (w, registryJson, { frozen = frozenWith(w, ['04']) } = {}, what) => {
  const r = await run(w, { bench: benchWith(typeof registryJson === 'string' ? registryJson : JSON.stringify(registryJson)), candidate: candidateOf(publishedFiles(w)), io: { frozenFile: frozen } });
  assert.equal(r.exit, 4, `${what}: ${r.said}`);
  assert.match(r.said, /the published registry \(spikes\/lang-explore\/inputs\/published\.json\) is refused|the private/, what);
  assert.doesNotMatch(r.said, /clean|FAILED/, `${what}: nothing was scanned`);
  return r;
};

test('A_registry_that_is_there_and_wrong_is_refused_one_row_each_and_the_sentence_names_the_entry_and_never_a_value', async () => {
  const w = world();
  const good = base(w);
  const rows = [
    ['not JSON', 'this is { not json'],
    ['an unknown top-level key', { ...good, extra: 1 }],
    ['an unknown key of an entry', withEntry(good, 0, { note: 'x' })],
    ['a .. segment', withEntry(good, 0, { source: '../escape/Rule.cs', public: 'tasks/04-rule-api/reference/../escape/Rule.cs' })],
    ['an absolute path', withEntry(good, 0, { source: '/etc/hostname', public: 'tasks/04-rule-api/reference//etc/hostname' })],
    ['a public path twice', { ...good, files: [good.files[0], good.files[0], ...good.files.slice(1)] }],
    ['an unknown kind', withEntry(good, 0, { kind: 'case' })],
    ['a trap-table source that is not manifest.json', withEntry(good, 2, { source: 'gen.py' })],
    ['a task that is not a quick task of the pins', withEntry(good, 0, { task: '01', public: 'tasks/01-descent-to-one/reference/csharp/Rule.cs' })],
    ['a sha256 that is not 64 hex digits', withEntry(good, 0, { sha256: 'abc' })],
    ['a public path outside the task folder', withEntry(good, 0, { public: 'tasks/05-key-value-server/reference/csharp/Rule.cs' })],
  ];
  for (const [what, registry] of rows) {
    const r = await refused(w, registry, {}, what);
    assert.doesNotMatch(r.said, /escape|hostname|etc\/|this is/, `${what}: the sentence holds no value of the registry`);
  }
  const wrongHash = await refused(w, good, { frozen: frozenWith(w, ['04'], { '04': { manifestSha256: 'f'.repeat(64) } }) }, 'a trap table that is not the frozen manifest');
  assert.match(wrongHash.said, /entry 3: the trap table's sha256 is not the frozen manifest's/);
  const noEntry = await refused(w, good, { frozen: noRecord() }, 'a task with no frozen entry');
  assert.match(noEntry.said, /entry 3: .*no frozen manifest|held-out record cannot be read/);
});

test('The_push_exempt_key_lists_only_the_three_legal_words_without_repeats', () => {
  const entry = pushExempt => ({ task: '04', kind: 'reference', source: 'a.cs', public: 'tasks/04-rule-api/reference/a.cs', sha256: 'a'.repeat(64), ...(pushExempt === undefined ? {} : { pushExempt }) });
  const registry = files => JSON.stringify({ schema: 1, decision: { by: 'owner', on: '2026-12-21' }, files });
  assert.deepEqual(PUSH_EXEMPT_WORDS, ['run-base-text', 'family-names', 'leakcheck']);
  const legal = parsePublished(registry([entry(['run-base-text', 'family-names', 'leakcheck'])]));
  assert.equal(legal.ok, true, legal.reason);
  assert.deepEqual(legal.value.files[0].pushExempt, ['run-base-text', 'family-names', 'leakcheck']);
  assert.deepEqual(parsePublished(registry([entry()])).value.files[0].pushExempt, [], 'no key is an empty list');
  for (const [what, value] of [['secrets', ['secrets']], ['an unknown word', ['tree-shape']], ['a repeat', ['leakcheck', 'leakcheck']], ['a string', 'leakcheck'], ['an object', { 'run-base-text': true }]]) {
    const r = parsePublished(registry([entry(value)]));
    assert.equal(r.ok, false, what);
    assert.match(r.reason, /entry 1: pushExempt/, what);
  }
});

test('The_committed_registry_when_it_is_there_parses_is_unique_and_holds_the_frozen_manifest_hashes', () => {
  const file = path.join(INPUTS, 'published.json');
  if (!existsSync(file)) return; // the registry is filled by the team lead (step a2); until then there is nothing to check
  const parsed = parsePublished(readFileSync(file, 'utf8'));
  assert.equal(parsed.ok, true, parsed.reason);
  const frozen = JSON.parse(readFileSync(path.join(INPUTS, 'heldout-frozen.json'), 'utf8')).tasks;
  for (const entry of parsed.value.files.filter(f => f.kind === 'trap-table')) assert.equal(entry.sha256, frozen[entry.task]?.manifestSha256, `entry ${entry.n}: a trap table is the frozen manifest`);
  assert.equal(new Set(parsed.value.files.map(f => f.public)).size, parsed.value.files.length, 'the public paths are unique');
  assert.equal(PUBLISHED_PATH, 'spikes/lang-explore/inputs/published.json');
});

test('The_whole_file_hashes_group_equal_files_by_hash_skip_an_empty_file_and_leave_the_given_lists_alone', () => {
  const dir = tmpDir('p-hashes');
  writeFileSync(path.join(dir, 'a.cs'), 'same bytes\n');
  writeFileSync(path.join(dir, 'b.cs'), 'same bytes\n');
  writeFileSync(path.join(dir, 'c.cs'), 'other bytes\n');
  writeFileSync(path.join(dir, 'empty.cs'), '');
  const tasks = [{ id: '04', heldout: { dir, refsDir: dir } }, { id: '05', heldout: { dir, refsDir: dir } }];
  const files = Object.freeze(['a.cs', 'b.cs', 'c.cs', 'empty.cs'].map(rel => Object.freeze({ base: dir, rel, source: `refs/${rel}` })));
  const map = fileHashesOf(tasks, () => files);
  assert.deepEqual(map.get(hashOfLatin1('same bytes\n')), [{ task: '04', source: 'refs/a.cs' }, { task: '04', source: 'refs/b.cs' }, { task: '05', source: 'refs/a.cs' }, { task: '05', source: 'refs/b.cs' }]);
  assert.deepEqual(map.get(hashOfLatin1('other bytes\n')), [{ task: '04', source: 'refs/c.cs' }, { task: '05', source: 'refs/c.cs' }]);
  assert.equal(map.size, 2, 'the empty file has no entry');
});
