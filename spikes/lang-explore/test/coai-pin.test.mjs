// E10 PR 1 (spec 2.3): the pin of the coai-mcp folder and the agy binary. Fake programs in a temp home; the committed pin file is read for its shape only (the real files are checked by `coai-real.test.mjs`).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';
import { sha256OfFile } from '../lib/file-sha.mjs';
import { COAI_PIN_FILE, coaiPinPaths, coaiPinProblems, loadCoaiPin } from '../lib/coai-pin.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');

/** A home that holds fake pinned programs and the pin that names them: `{ home, pin, at }`. */
function fakeInstall() {
  const home = tmpDir('coai-pin');
  const exeBytes = 'fake coai-mcp executable';
  const files = { 'coai-mcp': exeBytes, 'libfake.so': 'fake shared object', 'libother.so': 'another one' };
  const dirName = `coai-mcp-${sha(exeBytes).slice(0, 12)}`;
  const pin = {
    decidedOn: '2026-12-18',
    coaiMcp: { dirParts: ['rsd', 'lang-v2', 'toolchains', dirName], exe: 'coai-mcp', files: Object.fromEntries(Object.entries(files).map(([n, b]) => [n, sha(b)])), versionText: 'coai-mcp 0.0.0-fake' },
    agy: { pathParts: ['rsd', 'lang-v2', 'toolchains', 'agy-9.9.9', 'agy'], sha256: sha('fake agy'), version: '9.9.9' },
  };
  const at = coaiPinPaths(pin, home);
  mkdirSync(at.coaiMcpDir, { recursive: true });
  for (const [n, b] of Object.entries(files)) writeFileSync(path.join(at.coaiMcpDir, n), b);
  mkdirSync(path.dirname(at.agyBinary), { recursive: true });
  writeFileSync(at.agyBinary, 'fake agy');
  return { home, pin, at };
}

test('The_committed_pin_file_is_well_formed_and_names_every_file_of_the_coai_mcp_folder_by_its_sha256', () => {
  const loaded = loadCoaiPin(COAI_PIN_FILE);
  assert.equal(loaded.ok, true, loaded.reason);
  assert.equal(Object.keys(loaded.value.coaiMcp.files).length, 10, 'the executable and the nine shared objects');
  assert.equal(loaded.value.coaiMcp.dirParts.at(-1), `coai-mcp-${loaded.value.coaiMcp.files['coai-mcp'].slice(0, 12)}`);
});

test('A_pin_whose_folder_name_hash_prefix_is_not_the_executables_is_refused_naming_the_rule', () => {
  const { home, pin } = fakeInstall();
  const bad = { ...pin, coaiMcp: { ...pin.coaiMcp, dirParts: ['rsd', 'lang-v2', 'toolchains', 'coai-mcp-000000000000'] } };
  const file = path.join(home, 'pin.json');
  writeFileSync(file, JSON.stringify(bad));
  const r = loadCoaiPin(file);
  assert.equal(r.ok, false);
  assert.match(r.reason, /first 12 hex/);
  assert.equal(loadCoaiPin(path.join(home, 'absent.json')).ok, false, 'an unreadable pin is a refusal, not a throw');
});

test('A_pin_with_a_path_part_that_climbs_out_of_the_home_or_a_hash_that_is_not_64_hex_is_refused', () => {
  const { home, pin } = fakeInstall();
  const climb = { ...pin, agy: { ...pin.agy, pathParts: ['..', 'agy'] } };
  const short = { ...pin, agy: { ...pin.agy, sha256: 'abc' } };
  for (const [name, bad] of [['climb', climb], ['short', short]]) {
    const file = path.join(home, `${name}.json`);
    writeFileSync(file, JSON.stringify(bad));
    assert.equal(loadCoaiPin(file).ok, false, name);
  }
});

test('The_pinned_programs_are_found_where_the_pin_says_and_a_matching_install_has_no_problem', () => {
  const { home, pin, at } = fakeInstall();
  assert.equal(at.coaiMcpExe, path.join(at.coaiMcpDir, 'coai-mcp'));
  assert.ok(at.agyBinary.startsWith(path.join(home, 'rsd', 'lang-v2', 'toolchains', 'agy-9.9.9')));
  assert.deepEqual(coaiPinProblems({ pin, home }), []);
});

test('A_missing_file_a_changed_file_an_unnamed_file_and_a_changed_agy_each_give_one_sentence', () => {
  const missing = fakeInstall();
  rmSync(path.join(missing.at.coaiMcpDir, 'libother.so'));
  assert.deepEqual(coaiPinProblems(missing).map(s => s.replace(/\/\S+/g, '<path>')), ['coai-mcp file libother.so is missing or unreadable: <path>']);
  const changed = fakeInstall();
  writeFileSync(path.join(changed.at.coaiMcpDir, 'libfake.so'), 'changed');
  assert.match(coaiPinProblems(changed).join('|'), /coai-mcp file libfake\.so differs from the pin/);
  const extra = fakeInstall();
  writeFileSync(path.join(extra.at.coaiMcpDir, 'libnew.so'), 'new');
  assert.match(coaiPinProblems(extra).join('|'), /holds a file the pin does not name: libnew\.so/);
  const agy = fakeInstall();
  writeFileSync(agy.at.agyBinary, 'updated in place');
  assert.match(coaiPinProblems(agy).join('|'), /the agy binary differs from the pin/);
  assert.equal(coaiPinProblems(agy).length, 1);
});

test('A_missing_coai_mcp_folder_is_one_sentence_and_not_a_throw', () => {
  const { home, pin, at } = fakeInstall();
  rmSync(at.coaiMcpDir, { recursive: true });
  const problems = coaiPinProblems({ pin, home });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /coai-mcp folder is missing/);
});

test('The_sha256_of_a_file_larger_than_one_read_chunk_equals_the_hash_of_its_whole_bytes_and_a_missing_file_is_a_fail', () => {
  const dir = tmpDir('coai-sha');
  const file = path.join(dir, 'big.bin');
  const bytes = Buffer.alloc(3 * 1024 * 1024 + 17, 7);
  writeFileSync(file, bytes);
  assert.deepEqual(sha256OfFile(file), { ok: true, value: sha(bytes) });
  assert.equal(sha256OfFile(path.join(dir, 'none')).ok, false);
});
