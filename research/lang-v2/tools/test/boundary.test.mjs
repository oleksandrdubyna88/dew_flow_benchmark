// The boundary of the tools outside the harness identity (F3.S2, PR 7; stories document section 3, conditions 2 and 3; scenarios 92d to 92h and the plan round's findings 2 and 3): no spike imports a tool, a tool writes only where it may and never
// through a link, every artefact names what it read, and a tool's declared harness imports are its real imports and the tag's blobs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../../../../spikes/lang-explore/lib/paths.mjs';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { harnessIdentity } from '../../../../spikes/minigit-bench/lib/prereg-guard.mjs';
import { STAGE_HARNESS_LISTS } from '../../../../spikes/lang-explore/lib/stage-lists.mjs';
import { HARNESS_IMPORTS, TOOL_FILES, artefactHead, blobIdOf, importsBase, importsProblem, sha256Of, writeDerived } from '../boundary.mjs';
import { pilotVerdicts } from '../pilot-verdicts.mjs';
import { readback } from '../readback.mjs';
import { amendmentsFile, fixtureRepo, git, goFixture, writeFiles } from './fixture.mjs';
import { readbackFixture } from './fixture-readback.mjs';
import { closureOf, importsOf, isHarnessFile, specifiersOf } from './import-walk.mjs';

const TOOLS = Object.keys(HARNESS_IMPORTS);
const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');

/** Every file under `root` (regular files, links not followed) as `{ relative path: sha256 }`. */
function fingerprint(root) {
  const entries = readdirSync(root, { recursive: true, withFileTypes: true }).filter(e => e.isFile());
  return Object.fromEntries(entries.map(e => [path.relative(root, path.join(e.parentPath, e.name)), sha(path.join(e.parentPath, e.name))]));
}

test('No_file_under_spikes_imports_a_tool', () => {
  const spikes = readdirSync(path.join(REPO, 'spikes'), { recursive: true, withFileTypes: true })
    .filter(e => e.isFile() && e.name.endsWith('.mjs') && !e.parentPath.split(path.sep).includes('node_modules'))
    .map(e => path.relative(REPO, path.join(e.parentPath, e.name)).split(path.sep).join('/'));
  const importing = spikes.filter(file => importsOf({ root: REPO, file }).some(target => target.startsWith('research/')));
  assert.deepEqual(importing, [], 'the harness never imports a tool (a gate of the schedule reads a dated line, never a tool\'s file)');
  assert.ok(spikes.length > 100 && spikes.some(f => importsOf({ root: REPO, file: f }).length > 0), 'the scan still sees the spikes and their imports');
  assert.deepEqual(specifiersOf('import x from \'../../../research/lang-v2/tools/boundary.mjs\';\nexport { y } from "./z.mjs";\nconst w = await import(\'../a.mjs\');'), ['../../../research/lang-v2/tools/boundary.mjs', './z.mjs', '../a.mjs'], 'and it still recognises the three forms of an import');
});

test('A_tool_writes_only_under_derived_and_the_adjudication_folders_and_changes_no_record_run_map_or_ledger_byte', async () => {
  const pilot = await goFixture();
  const [seriesBefore, repoBefore, amendmentsBefore] = [fingerprint(pilot.series), fingerprint(pilot.repo), sha(pilot.amendments)];
  await pilotVerdicts({ series: pilot.series, amendments: pilot.amendments, ...pilot.options });
  const rb = await readbackFixture();
  const [rbBefore] = [fingerprint(rb.series)];
  await readback({ series: rb.series, pair: rb.slot, amendments: amendmentsFile(''), ...rb.options });
  const added = (before, root) => Object.keys(fingerprint(root)).filter(f => before[f] === undefined);
  const changed = (before, root) => Object.entries(fingerprint(root)).filter(([f, h]) => before[f] !== undefined && before[f] !== h).map(([f]) => f);
  assert.ok(added(seriesBefore, pilot.series).length >= 2, 'the pilot tool wrote its artefact and its copy');
  for (const [name, before, root] of [['pilot-verdicts', seriesBefore, pilot.series], ['readback', rbBefore, rb.series]]) {
    assert.deepEqual(added(before, root).filter(f => !f.startsWith(`derived${path.sep}`)), [], `${name} wrote only under derived/`);
    assert.deepEqual(changed(before, root), [], `${name} changed no record, run-map, ledger or other file of the series, byte for byte`);
  }
  assert.deepEqual(fingerprint(pilot.repo), repoBefore, 'the repository the rules were read from is untouched');
  assert.equal(sha(pilot.amendments), amendmentsBefore, 'and so are the dated lines');
});

test('Every_artefact_names_the_tools_version_the_tag_the_rule_file_and_the_fingerprints_of_what_it_read', async () => {
  const pilot = await goFixture();
  await pilotVerdicts({ series: pilot.series, amendments: pilot.amendments, ...pilot.options });
  const rb = await readbackFixture();
  await readback({ series: rb.series, pair: rb.slot, amendments: amendmentsFile(''), ...rb.options });
  const artefacts = [['pilot-verdicts', pilot, JSON.parse(readFileSync(path.join(pilot.series, 'derived', 'pilot-verdicts.json'), 'utf8'))], ['readback', rb, JSON.parse(readFileSync(path.join(rb.series, 'derived', readdirSync(path.join(rb.series, 'derived'))[0]), 'utf8'))]];
  for (const [tool, f, artefact] of artefacts) {
    assert.equal(artefact.tool.name, tool);
    assert.deepEqual(Object.keys(artefact.tool.files).toSorted(), [...TOOL_FILES[tool]].toSorted(), `${tool}: the blob ids of every file of the tool`);
    for (const [file, id] of Object.entries(artefact.tool.files)) assert.equal(id, blobIdOf(readFileSync(path.join(REPO, file))), `${tool}: ${file} is named by its blob id`);
    assert.deepEqual(artefact.tag, { name: f.tag, commit: f.commit }, `${tool}: the tag and its commit`);
    assert.equal(artefact.rules.sha256, sha256Of(readFileSync(path.join(f.repo, 'spikes/lang-explore/inputs/prereg/pilot-rules.json'))), `${tool}: the sha256 of the rule file`);
    const reads = Object.fromEntries(artefact.reads.map(r => [r.path, r.sha256]));
    assert.equal(artefact.rules.file, 'spikes/lang-explore/inputs/prereg/pilot-rules.json');
    assert.equal(reads['tag:spikes/lang-explore/inputs/prereg/manifest.json'], sha256Of(readFileSync(path.join(f.repo, 'spikes/lang-explore/inputs/prereg/manifest.json'))), `${tool}: every registered file it read, by the bytes at the tag`);
    assert.equal(reads['checkout:spikes/lang-explore/inputs/explore.json'], sha256Of(readFileSync(path.join(f.repo, 'spikes/lang-explore/inputs/explore.json'))), `${tool}: an amendable input, by the bytes in force in the checkout`);
    assert.equal(reads['series:run-map.json'], sha(path.join(f.series, 'run-map.json')), `${tool}: the series' files it read`);
    assert.ok(reads['amendments'], `${tool}: the dated lines it read`);
  }
  const record = artefacts[0][2].reads.filter(r => /^series:s\/[^/]+\/record.json$/.test(r.path));
  assert.equal(record.length, 6, 'a session\'s record, for each of the six sessions');
  assert.ok(artefacts[0][2].reads.some(r => r.path === 'rehearsal:run-map.json'), 'the rehearsal series G-14 read');
  assert.equal(artefacts[0][2].reads.filter(r => /^rehearsal:s\/[^/]+\/record.json$/.test(r.path)).length, 4, 'and its four records');
  assert.equal(artefacts[0][2].reads.filter(r => /^home:rsd\/lang-v2\/explore\/package-\d\d\/[^/]+\/record.json$/.test(r.path)).length, 6, 'the six private package records G-17 read, by their path from the home');
  assert.equal(artefacts[1][2].reads.filter(r => /^series:s\/[^/]+\/argv.json$/.test(r.path)).length, 2, 'the stored files of both sessions of the pair');
});

/** A tool's own file: this folder's, or one of v1's tools that it imports (never copied). */
const isToolFile = f => f.startsWith('research/lang-v2/tools/') || f.startsWith('research/minigit/tools/');

test('A_tools_declared_harness_imports_are_its_real_transitive_imports', () => {
  assert.deepEqual(TOOLS.toSorted(), ['adjudicate', 'extract', 'pilot-verdicts', 'readback', 'record-manifest', 'render']);
  for (const tool of TOOLS) {
    const reached = closureOf({ root: REPO, entries: [`research/lang-v2/tools/${tool}.mjs`] });
    const harness = reached.filter(isHarnessFile);
    const own = reached.filter(isToolFile);
    assert.deepEqual([...HARNESS_IMPORTS[tool]], harness, `${tool}: the declared list is the harness files it really reaches (a new import needs this list regenerated: node research/lang-v2/tools/test/make-imports.mjs)`);
    assert.deepEqual([...TOOL_FILES[tool]], own, `${tool}: and its own files are the ones an artefact names`);
    assert.deepEqual(reached.filter(f => !isHarnessFile(f) && !isToolFile(f)), [], `${tool}: it reaches nothing else of the repository`);
  }
  assert.ok(HARNESS_IMPORTS['pilot-verdicts'].length > 50, 'the scan sees the real harness imports');
});

test('A_tool_refuses_when_a_harness_file_it_imports_is_not_the_tags_blob', async () => {
  const file = 'spikes/lang-explore/lib/dummy.mjs';
  const { repo, tag } = await fixtureRepo({ over: { [file]: 'export const dummy = 1;\n' } });
  assert.equal(await importsProblem({ tool: 'x', root: repo, tag, files: [file] }), null, 'the tag\'s own blob passes');
  writeFiles(repo, { [file]: 'export const dummy = 2;\n' });
  const moved = await importsProblem({ tool: 'x', root: repo, tag, files: [file] });
  assert.notEqual(moved, null, 'a harness file that is not the tag\'s blob is refused');
  assert.match(moved, new RegExp(`1 harness file\\(s\\) the tool imports are not the blob of the tag ${tag}: ${file}`));
  const absent = await importsProblem({ tool: 'x', root: repo, tag, files: ['spikes/lang-explore/lib/not-at-the-tag.mjs'] });
  assert.notEqual(absent, null, 'and so is a file the tag does not hold');
  assert.match(absent, /not-at-the-tag.mjs/, 'a file the tag does not hold is not the tag\'s blob');
  assert.match(await importsProblem({ tool: 'unknown', root: repo, tag }), /declares no harness imports/);
  assert.equal(await importsProblem({ tool: 'x', root: repo, repo, tag, files: [] }), null);
  const pilot = await goFixture({ repoOver: { [file]: 'export const dummy = 1;\n' } });
  writeFiles(pilot.repo, { [file]: 'export const dummy = 3;\n' });
  const refusedPilot = await pilotVerdicts({ series: pilot.series, amendments: pilot.amendments, ...pilot.options, root: pilot.repo, harnessFiles: [file] });
  assert.equal(refusedPilot.exit, 4);
  assert.match(refusedPilot.lines.join('\n'), new RegExp(`not the blob of the tag ${pilot.tag}: ${file}`));
  const rb = await readbackFixture({ repoOver: { [file]: 'export const dummy = 1;\n' } });
  writeFiles(rb.repo, { [file]: 'export const dummy = 3;\n' });
  const refusedReadback = await readback({ series: rb.series, pair: rb.slot, amendments: amendmentsFile(''), ...rb.options, root: rb.repo, harnessFiles: [file] });
  assert.equal(refusedReadback.exit, 4);
  assert.deepEqual(readdirSync(rb.series).filter(n => n === 'derived'), [], 'nothing is written when the boundary is not kept');
});

/** A harness fix committed in the fixture repository after the tag, as `main` holds it: `{ commit }`. */
async function committedFix(repo, files, message = 'fix') {
  writeFiles(repo, files);
  await git(repo, ['add', '-A']);
  await git(repo, ['commit', '-q', '-m', message]);
  return git(repo, ['rev-parse', 'HEAD']);
}
const harnessLine = ({ date = '2026-12-05', hex, commit, reason = 'the fix' }) => `${date} | instrument | harness:${hex} | commit:${commit} ${reason}`;
/** The 12 hex of the harness identity of `commit` in `repo`, as stage-sync computes it. */
const identityOf = async (repo, commit) => (await harnessIdentity(repo, STAGE_HARNESS_LISTS, commit)).value.slice(0, 12);

// PR 7b (F3 §6 step P item 6; PR 7's note (17)): once a harness fix is accepted onto the series' branch, the tools compare their imports with the commit the newest dated `instrument | harness:` line names, not the tag.
test('A_tool_checks_its_imports_against_the_commit_the_newest_dated_harness_line_accepted_and_still_refuses_an_unaccepted_change', async () => {
  const file = 'spikes/lang-explore/lib/dummy.mjs';
  const { repo, tag } = await fixtureRepo({ over: { [file]: 'export const dummy = 1;\n' } });
  const fixed = await committedFix(repo, { [file]: 'export const dummy = 2;\n' });
  assert.match(await importsProblem({ tool: 'x', root: repo, tag, files: [file] }), /not the blob of the tag/, 'with no dated line the fixed file is not the tag\'s blob: refused, as before');
  assert.match(await importsProblem({ tool: 'x', root: repo, tag, text: 'no dated line here\n', files: [file] }), /not the blob of the tag/, 'and amendments with no harness line keep the tag');
  const hex = await identityOf(repo, fixed);
  const text = `${harnessLine({ hex, commit: fixed })}\n`;
  assert.deepEqual((await importsBase({ text, tag, repo })).value?.ref, fixed, 'the base is the commit the line names');
  assert.equal(await importsProblem({ tool: 'x', root: repo, tag, text, files: [file] }), null, 'the accepted commit\'s blob passes');
  writeFiles(repo, { [file]: 'export const dummy = 3;\n' });
  const unaccepted = await importsProblem({ tool: 'x', root: repo, tag, text, files: [file] });
  assert.match(unaccepted ?? '', new RegExp(`not the blob of commit ${fixed.slice(0, 12)}, the harness the dated line of 2026-12-05 accepted \\(harness:${hex}\\): ${file}`), 'a change that no line accepted is refused, naming the commit');
  const later = await committedFix(repo, { [file]: 'export const dummy = 3;\n' }, 'a second fix');
  const two = `${harnessLine({ date: '2026-12-06', hex: await identityOf(repo, later), commit: later })}\n${harnessLine({ hex, commit: fixed })}\n`;
  assert.equal((await importsBase({ text: two, tag, repo })).value?.ref, later, 'the newest line by date wins, wherever it stands');
  assert.equal(await importsProblem({ tool: 'x', root: repo, tag, text: two, files: [file] }), null);
  const noToken = await importsProblem({ tool: 'x', root: repo, tag, text: `2026-12-05 | instrument | harness:${hex} | the fix, with no commit\n`, files: [file] });
  assert.match(noToken ?? '', /cannot be checked: .*does not begin its reason with `commit:<40 hex>`/, 'a line without its commit token is refused, never guessed');
  assert.match(await importsProblem({ tool: 'x', root: repo, tag, text: `${harnessLine({ hex, commit: 'f'.repeat(40) })}\n`, files: [file] }) ?? '', /cannot be checked: the harness of commit f{12}.*cannot be read/, 'a commit the checkout does not hold is refused');
  const bound = await importsProblem({ tool: 'x', root: repo, tag, text: `${harnessLine({ hex: '0'.repeat(12), commit: fixed })}\n`, files: [file] });
  assert.match(bound ?? '', new RegExp(`names harness:0{12}, but commit ${fixed.slice(0, 12)} holds the harness ${hex}`), 'a line whose 12 hex is not the named commit\'s harness is refused: the line, the commit and the bytes agree');
});

test('Both_tools_pass_their_import_check_with_an_accepted_fix_and_refuse_without_its_line', async () => {
  const file = 'spikes/lang-explore/lib/dummy.mjs';
  const pilot = await goFixture({ repoOver: { [file]: 'export const dummy = 1;\n' } });
  const fixed = await committedFix(pilot.repo, { [file]: 'export const dummy = 2;\n' });
  const run = amendments => pilotVerdicts({ series: pilot.series, amendments, ...pilot.options, root: pilot.repo, harnessFiles: [file] });
  const before = readFileSync(pilot.amendments, 'utf8');
  const refused = await run(pilot.amendments);
  assert.equal(refused.exit, 4, 'without the line the fixed file is refused');
  assert.match(refused.lines.join('\n'), /not the blob of the tag/);
  writeFileSync(pilot.amendments, `${before.trimEnd()}\n${harnessLine({ hex: await identityOf(pilot.repo, fixed), commit: fixed })}\n`);
  const accepted = await run(pilot.amendments);
  assert.doesNotMatch(accepted.lines.join('\n'), /not the blob of|cannot be checked/, `with it the import check passes: ${accepted.lines.join(' / ')}`);
  const rb = await readbackFixture({ repoOver: { [file]: 'export const dummy = 1;\n' } });
  const rbFixed = await committedFix(rb.repo, { [file]: 'export const dummy = 2;\n' });
  const read = text => readback({ series: rb.series, pair: rb.slot, amendments: amendmentsFile(text), ...rb.options, root: rb.repo, harnessFiles: [file] });
  assert.match((await read('')).lines.join('\n'), /not the blob of the tag/, 'the read-back refuses without the line');
  assert.doesNotMatch((await read(harnessLine({ hex: await identityOf(rb.repo, rbFixed), commit: rbFixed }))).lines.join('\n'), /not the blob of|cannot be checked/, 'and passes its import check with it');
});

test('A_tool_writes_through_the_one_writer_that_refuses_a_link_anywhere_on_the_way_and_any_path_outside_its_folders', () => {
  const series = tmpDir('lv2-writer');
  const elsewhere = tmpDir('lv2-elsewhere');
  const ok = writeDerived({ series, rel: 'derived/a.json', text: 'one\n' });
  assert.equal(ok.ok, true);
  assert.equal(readFileSync(path.join(series, 'derived', 'a.json'), 'utf8'), 'one\n');
  for (const folder of ['adjudication', 'adjudication-packets']) assert.equal(writeDerived({ series, rel: `${folder}/x/y.json`, text: 'z\n' }).ok, true, `${folder} is a folder a tool may write under`);
  for (const rel of ['run-map.json', 'ledger.ndjson', 's/abc/record.json', 'derived', 'derived/', 'derived/../run-map.json', 'derived/./a.json', 'derivedx/a.json', '/etc/passwd', '', 'private/a.json', 'aliases.json']) {
    const refused = writeDerived({ series, rel, text: 'x\n' });
    assert.equal(refused.ok, false, `${rel} is refused`);
    assert.match(refused.reason, /is outside <series>\/derived\/ and <series>\/adjudication-packets\/ and <series>\/adjudication\/: a tool writes nowhere else/);
  }
  assert.equal(readdirSync(series).includes('run-map.json'), false, 'nothing was written outside');
  const linked = tmpDir('lv2-linked-series');
  symlinkSync(elsewhere, path.join(linked, 'derived'));
  const viaLinkedFolder = writeDerived({ series: linked, rel: 'derived/pilot-verdicts.json', text: 'x\n' });
  assert.match(viaLinkedFolder.reason, /is a link on the way to derived\/pilot-verdicts.json: nothing is written through a link/);
  assert.deepEqual(readdirSync(elsewhere), [], 'a linked derived/ receives nothing');
  mkdirSync(path.join(series, 'adjudication', 'real'), { recursive: true });
  symlinkSync(elsewhere, path.join(series, 'adjudication', 'sub'));
  assert.equal(writeDerived({ series, rel: 'adjudication/sub/a.json', text: 'x\n' }).ok, false, 'a link deeper on the way is refused too');
  writeFileSync(path.join(elsewhere, 'target.txt'), 'keep\n');
  symlinkSync(path.join(elsewhere, 'target.txt'), path.join(series, 'derived', 'linked.json'));
  const atTarget = writeDerived({ series, rel: 'derived/linked.json', text: 'overwritten\n' });
  assert.match(atTarget.reason, /is a link: nothing is written through a link/);
  assert.equal(readFileSync(path.join(elsewhere, 'target.txt'), 'utf8'), 'keep\n', 'a link at the target is never followed');
  assert.equal(writeDerived({ series, rel: 'derived/a.json', text: 'two\n' }).ok, true, 'the brief\'s path is rewritten');
  assert.equal(readFileSync(path.join(series, 'derived', 'a.json'), 'utf8'), 'two\n');
});

test('An_immutable_copy_is_published_once_and_never_replaced', () => {
  const series = tmpDir('lv2-once');
  assert.equal(writeDerived({ series, rel: 'derived/c-111111111111.json', text: 'one\n', once: true }).ok, true);
  assert.equal(writeDerived({ series, rel: 'derived/c-111111111111.json', text: 'one\n', once: true }).ok, true, 'the same bytes are the same file');
  const other = writeDerived({ series, rel: 'derived/c-111111111111.json', text: 'two\n', once: true });
  assert.equal(other.ok, false, 'other bytes at the name of an immutable copy are refused');
  assert.match(other.reason, /exists with other bytes: an immutable copy is never overwritten/);
  assert.equal(readFileSync(path.join(series, 'derived', 'c-111111111111.json'), 'utf8'), 'one\n');
});

test('The_head_of_an_artefact_names_the_tool_the_tag_the_rules_and_every_read', async () => {
  const head = artefactHead({ tool: 'readback', root: REPO, tag: 'prereg/x', tagCommit: 'abc', rules: { file: 'r.json', sha256: 'f'.repeat(64) }, reads: [{ path: 'a', sha256: 'e'.repeat(64) }] });
  assert.deepEqual(Object.keys(head), ['tool', 'tag', 'rules', 'reads']);
  assert.deepEqual(Object.keys(head.tool.files).toSorted(), [...TOOL_FILES.readback].toSorted());
  assert.equal(await git(REPO, ['hash-object', 'research/lang-v2/tools/boundary.mjs']), blobIdOf(readFileSync(path.join(REPO, 'research/lang-v2/tools/boundary.mjs'))), 'the blob id is git\'s own');
});
