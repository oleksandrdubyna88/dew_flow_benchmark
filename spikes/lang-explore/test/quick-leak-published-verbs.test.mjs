// The two verbs of the published registry (plan §6.5; T17, T18): `published-print` writes the registry from the private side (paths and hashes, never a file's content), `published-check` compares the registry at `origin/main` with the
// private copies and, with a candidate, with the candidate's own blobs in both directions. INVENTED content, temp repositories, a temp private side.
import '../../minigit-bench/test/fake-home.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ok } from '../../minigit-bench/lib/result.mjs';
import { main } from '../explore.mjs';
import { pathBlobs } from '../lib/leak-git-read.mjs';
import { cmdPublishedCheck } from '../lib/leak-published-commands.mjs';
import { cmdPublishedPrint, toPosix } from '../lib/leak-published-print.mjs';
import { BUILD_OUTPUT } from '../lib/leak-material.mjs';
import { parsePublished, sha256Of } from '../lib/leak-published.mjs';
import { commit, git } from './quick-leak-repos-fixture.mjs';
import { noRecord } from './quick-leak-fixture.mjs';
import { SLUGS, benchWith, entryFor, frozenWith, head, publicOf, publishedFiles, refLine, refsPath, registryText, taskRepo, world } from './quick-leak-published-fixture.mjs';

const ioOf = (w, extra = {}) => { const said = []; return { said, io: { home: w.home, say: l => said.push(l), exploreFn: () => ok(w.explore), frozenFile: noRecord(), ...extra } }; };
const EXTRAS = { 'ws/build.sh': '#!/bin/sh\nexit 0\n', 'samples/s01.in': 'scenario 2\n', 'bin/Debug/out.dll': 'binary', '__pycache__/a.pyc': 'cache', 'node_modules/pkg/index.js': 'module', 'obj/a.cs': 'object' };
const printed = (w, values = {}, extra = {}) => { const o = ioOf(w, extra); return { exit: cmdPublishedPrint(values, o.io), said: o.said.join('\n') }; };
const allFiles = w => Object.fromEntries(w.ids.map(id => [id, [...Object.keys(w.refs[id]).filter(r => !/^(?:bin|obj|node_modules|__pycache__)\//.test(r) && !r.includes('/bin/') && !r.includes('__pycache__')), 'manifest.json']]));

test('Published_print_lists_every_regular_file_outside_the_build_output_folders_and_the_manifest_with_hashes_and_no_content', () => {
  const w = world({ refs: { '04': EXTRAS } });
  const r = printed(w, { task: '04' }, { frozenFile: frozenWith(w, ['04']) });
  assert.equal(r.exit, 0, r.said);
  const parsed = parsePublished(r.said);
  assert.equal(parsed.ok, true, parsed.reason);
  const entries = parsed.value.files;
  const expected = ['csharp/Rule.cs', 'node/rule.js', 'samples/s01.in', 'ws/build.sh'].map(rel => entryFor(w, '04', rel));
  assert.deepEqual(entries.filter(f => f.kind === 'reference').map(({ n, pushExempt, ...f }) => f), expected, 'the references, sorted, with the public place and the hash of each');
  assert.deepEqual(entries.filter(f => f.kind === 'trap-table').map(f => f.public), [`tasks/${SLUGS['04']}/trap-table.json`]);
  assert.equal(entries.some(f => /bin|obj|node_modules|__pycache__/.test(f.source)), false);
  assert.doesNotMatch(r.said, /pub-ref|invent\(|scenario 2|exit 0/, 'no file content');
});

test('Published_print_refuses_a_link_a_name_outside_the_character_set_and_a_manifest_that_is_not_the_frozen_one_and_prints_no_registry', () => {
  const frozenOf = w => frozenWith(w, ['04']);
  const link = world();
  symlinkSync('/etc/hostname', refsPath(link, '04', 'csharp/link.cs'));
  const a = printed(link, { task: '04' }, { frozenFile: frozenOf(link) });
  assert.equal(a.exit, 4);
  assert.match(a.said, /holds a link/);
  const named = world({ refs: { '04': { 'csharp/a b.cs': 'x\n' } } });
  const b = printed(named, { task: '04' }, { frozenFile: frozenOf(named) });
  assert.equal(b.exit, 4);
  assert.match(b.said, /a file name outside the character set/);
  const moved = world();
  const c = printed(moved, { task: '04' }, { frozenFile: frozenWith(moved, ['04'], { '04': { manifestSha256: 'f'.repeat(64) } }) });
  assert.equal(c.exit, 4);
  assert.match(c.said, /manifest\.json is not the frozen manifest/);
  for (const r of [a, b, c]) assert.doesNotMatch(r.said, /"schema"/, 'a refused run prints no registry');
});

test('Published_print_refuses_a_references_folder_that_is_missing_or_is_not_a_folder_and_prints_no_registry', () => {
  const frozenOf = w => frozenWith(w, ['04']);
  const missing = world();
  rmSync(path.dirname(path.dirname(refsPath(missing, '04', 'csharp/Rule.cs'))), { recursive: true });
  const a = printed(missing, { task: '04' }, { frozenFile: frozenOf(missing) });
  assert.equal(a.exit, 4);
  assert.match(a.said, /task 04: the references folder refs-04 is missing or is not a folder, so the registry would be incomplete/);
  const notFolder = world();
  const folder = path.dirname(path.dirname(refsPath(notFolder, '04', 'csharp/Rule.cs')));
  rmSync(folder, { recursive: true });
  writeFileSync(folder, 'a file where the folder should be\n');
  const b = printed(notFolder, { task: '04' }, { frozenFile: frozenOf(notFolder) });
  assert.equal(b.exit, 4);
  assert.match(b.said, /the references folder refs-04 is missing or is not a folder/);
  for (const r of [a, b]) assert.doesNotMatch(r.said, /"schema"/, 'a refused run prints no registry');
});

test('A_path_is_written_with_slashes_before_the_build_folders_the_safe_path_rule_and_the_sort_read_it', () => {
  assert.equal(toPosix('csharp\\bin\\Debug\\out.dll', '\\'), 'csharp/bin/Debug/out.dll', 'the separator of another platform');
  assert.equal(BUILD_OUTPUT.test(toPosix('csharp\\bin\\Debug\\out.dll', '\\')), true, 'and the build-folder rule then sees it');
  assert.equal(BUILD_OUTPUT.test('csharp\\bin\\Debug\\out.dll'), false, 'the control: unconverted, it does not');
  assert.equal(toPosix(['a', 'b', 'c.cs'].join(path.sep)), 'a/b/c.cs', 'a path joined with this platform\'s separator');
});

test('Published_print_refuses_a_public_path_that_is_longer_than_the_registry_allows_and_says_which_file', () => {
  const long = `csharp/${'n'.repeat(215)}.cs`;
  const w = world({ refs: { '04': { [long]: 'x\n' } } });
  const r = printed(w, { task: '04' }, { frozenFile: frozenWith(w, ['04']) });
  assert.equal(r.exit, 4, r.said);
  assert.match(r.said, /task 04: the public path of csharp\/n{215}\.cs is longer than the registry allows \(240 characters\)/);
  assert.doesNotMatch(r.said, /"schema"/);
});

test('Published_print_without_a_task_prints_the_six_tasks_of_the_freeze', () => {
  const ids = ['04', '05', '06', '07', '08', '10'];
  const w = world({ ids });
  const r = printed(w, {}, { frozenFile: frozenWith(w, ids) });
  assert.equal(r.exit, 0, r.said);
  const files = parsePublished(r.said).value.files;
  assert.deepEqual([...new Set(files.map(f => f.task))], ids);
  assert.equal(files.length, ids.length * 3, 'two references and one trap table of each task');
});

test('Published_print_with_a_task_prints_that_task_only', () => {
  const w = world({ ids: ['04', '05'] });
  const r = printed(w, { task: '05' }, { frozenFile: frozenWith(w, ['04', '05']) });
  assert.equal(r.exit, 0, r.said);
  assert.deepEqual([...new Set(parsePublished(r.said).value.files.map(f => f.task))], ['05']);
});

/** The bench repository holding the registry of `w` (references and the trap table of task 04), the candidate holding what it should, and the io of a check. */
function checkWorld({ held = {} } = {}) {
  const w = world();
  const files = allFiles(w);
  const registry = registryText(w, { files: { '04': files['04'].filter(r => r !== 'manifest.json') }, table: ['04'] });
  const published = { ...publishedFiles(w, files), ...held };
  return { w, files, registry, published, frozen: frozenWith(w, ['04']) };
}

const check = async ({ w, registry, frozen }, { candidate = null, none = false, io = {} } = {}) => {
  const bench = none ? benchWith('', { none: true }) : benchWith(registry);
  const o = ioOf(w, { repoRoot: bench, frozenFile: frozen, ...io });
  const values = candidate === null ? {} : { 'candidate-repo': candidate, candidate: head(candidate) };
  return { exit: await cmdPublishedCheck(values, o.io), said: o.said.join('\n') };
};

test('Published_check_is_zero_when_the_candidate_holds_exactly_the_registered_files_byte_for_byte', async () => {
  const c = checkWorld();
  const alone = await check(c);
  assert.equal(alone.exit, 0, alone.said);
  assert.match(alone.said, /3 file\(s\) equal their private copies/);
  const r = await check(c, { candidate: taskRepo(c.published) });
  assert.equal(r.exit, 0, r.said);
  assert.match(r.said, /the candidate holds exactly the 3 registered file\(s\), byte for byte/);
});

test('Published_check_names_the_path_of_a_changed_a_missing_an_extra_and_a_linked_file_and_exits_five', async () => {
  const c = checkWorld();
  const changed = await check(c, { candidate: taskRepo({ ...c.published, [publicOf('04', 'node/rule.js')]: `${c.published[publicOf('04', 'node/rule.js')]}// one more\n` }) });
  assert.equal(changed.exit, 5, changed.said);
  assert.match(changed.said, /tasks\/04-rule-api\/reference\/node\/rule\.js differs from the registered bytes/);
  const { [publicOf('04', 'csharp/Rule.cs')]: dropped, ...rest } = c.published;
  const missing = await check(c, { candidate: taskRepo(rest) });
  assert.equal(missing.exit, 5, missing.said);
  assert.match(missing.said, /tasks\/04-rule-api\/reference\/csharp\/Rule\.cs is missing/);
  const extra = await check(c, { candidate: taskRepo({ ...c.published, 'tasks/04-rule-api/reference/extra.cs': 'an extra file\n', 'tasks/05-key-value-server/trap-table.json': '{}\n' }) });
  assert.equal(extra.exit, 5, extra.said);
  assert.match(extra.said, /tasks\/04-rule-api\/reference\/extra\.cs is not registered/);
  assert.match(extra.said, /tasks\/05-key-value-server\/trap-table\.json is not registered/);
  const linked = taskRepo(rest);
  mkdirSync(path.dirname(`${linked}/${publicOf('04', 'csharp/Rule.cs')}`), { recursive: true });
  symlinkSync('/etc/hostname', `${linked}/${publicOf('04', 'csharp/Rule.cs')}`);
  git(linked, 'add', '-A');
  git(linked, 'commit', '-q', '-m', 'a link at a registered path');
  const link = await check(c, { candidate: linked });
  assert.equal(link.exit, 5, link.said);
  assert.match(link.said, /Rule\.cs is not a regular file/);
  for (const r of [changed, missing, extra, link]) assert.doesNotMatch(r.said, /pub-ref|invent\(/, 'paths and counts only');
});

test('Published_check_without_a_registry_a_wrong_one_or_a_half_pair_is_a_refusal', async () => {
  const c = checkWorld();
  const none = await check(c, { none: true });
  assert.equal(none.exit, 4, none.said);
  assert.match(none.said, /there is no registry at origin\/main/);
  const o = ioOf(c.w, { repoRoot: benchWith(c.registry), frozenFile: c.frozen });
  assert.equal(await cmdPublishedCheck({ candidate: 'HEAD' }, o.io), 4, 'a candidate without its repository');
  writeFileSync(refsPath(c.w, '04', 'csharp/Rule.cs'), `${refLine('04', 1)}\nchanged\n`);
  const changed = await check(c, { candidate: taskRepo(c.published) });
  assert.equal(changed.exit, 4, changed.said);
  assert.match(changed.said, /does not have the registered sha256/);
});

test('Published_check_reads_a_commit_not_the_working_tree_of_the_candidate', async () => {
  const c = checkWorld();
  const repo = taskRepo(c.published);
  writeFileSync(`${repo}/${publicOf('04', 'node/rule.js')}`, 'edited in the working tree, not committed\n');
  const r = await check(c, { candidate: repo });
  assert.equal(r.exit, 0, 'the committed blob is what counts');
  commit(repo, { [publicOf('04', 'node/rule.js')]: 'committed now\n' }, 'the change');
  assert.equal((await check(c, { candidate: repo })).exit, 5);
});

test('Both_verbs_are_commands_of_the_command_line', async () => {
  const w = world();
  const said = [];
  const seams = { home: w.home, say: l => said.push(l), exploreFn: () => ok(w.explore), frozenFile: frozenWith(w, ['04']) };
  assert.equal(await main(['published-print', '--task', '04'], seams), 0);
  assert.equal(parsePublished(said.join('\n')).ok, true);
  const bench = benchWith('', { none: true });
  assert.equal(await main(['published-check'], { ...seams, repoRoot: bench }), 4, 'no registry is a refusal for the check');
});

test('Path_blobs_lists_the_tree_once_so_a_registry_of_tens_of_thousands_of_paths_is_not_one_argv', async () => {
  const repo = taskRepo({ 'tasks/04-rule-api/reference/a.cs': 'one\n', 'tasks/04-rule-api/reference/b.cs': 'two\n' });
  const many = Array.from({ length: 40_000 }, (_, i) => `tasks/04-rule-api/reference/generated/${'n'.repeat(40)}-${i}.cs`);
  const paths = ['tasks/04-rule-api/reference/a.cs', ...many, 'tasks/04-rule-api/reference/b.cs'];
  const got = await pathBlobs({ repo, commit: head(repo), paths });
  assert.equal(got.ok, true, got.reason);
  assert.deepEqual([...got.value.keys()].sort(), ['tasks/04-rule-api/reference/a.cs', 'tasks/04-rule-api/reference/b.cs']);
  assert.equal(got.value.get('tasks/04-rule-api/reference/a.cs').sha256, sha256Of(Buffer.from('one\n')));
  assert.equal(got.value.get('tasks/04-rule-api/reference/b.cs').regular, true);
});
