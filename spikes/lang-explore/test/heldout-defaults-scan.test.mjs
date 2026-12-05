// The scan left behind by the 2026-12-05 fix (research/MEASURED_LESSONS.md 7b): a held-out context field read straight off a context
// object (`heldout.frozenFile`, `heldout.backupFile`, ...) skips `ctxOf`'s defaults (`lib/heldout-context.mjs`), and the command line
// gives none of them but `backupFile` and `shareMount` (from the private config). `backupRefusal` read `heldout.frozenFile` that way and
// threw before the first paid launch. Every such read in the harness and the tools is listed here with the reason it is safe; a new one
// fails until it goes through `ctxOf` or is listed with its reason. The companion test proves the scan finds the known case.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SCANNED = ['spikes/lang-explore/lib', 'spikes/lang-explore', 'research/lang-v2/tools'];
const FIELDS = ['frozenFile', 'keyFile', 'backupFile', 'shareMount', 'mountOf', 'fs', 'packagesFile'];
const READ = new RegExp(String.raw`\b(?:heldout|heldoutArgs)\.(${FIELDS.join('|')})\b`, 'g');

/** Each direct read of a held-out context field in `text`: `{ line, field }`. */
function directReads(text) {
  return text.split('\n').flatMap((line, i) => [...line.matchAll(READ)].map(m => ({ line: i + 1, field: m[1] })));
}

/** The reads that are safe, by file and field, each with its reason. */
const SAFE = new Map([
  ['spikes/lang-explore/lib/heldout-reader.mjs:frozenFile', 'passed to `loadHeldout` and `openedFolderProblem`, whose `frozenFile` parameters default to the registered record when undefined'],
]);

const scannedFiles = () => SCANNED.flatMap(dir => readdirSync(path.join(REPO, dir), { withFileTypes: true })
  .filter(e => e.isFile() && e.name.endsWith('.mjs')).map(e => path.posix.join(dir, e.name)));

test('Every_held_out_context_field_read_without_ctxOf_is_listed_with_the_reason_it_is_safe', () => {
  const found = scannedFiles().flatMap(file => directReads(readFileSync(path.join(REPO, file), 'utf8')).map(r => ({ file, ...r })));
  const unlisted = found.filter(r => !SAFE.has(`${r.file}:${r.field}`)).map(r => `${r.file}:${r.line} ${r.field}`);
  assert.deepEqual(unlisted, [], 'take the field from ctxOf({ ...heldout, task }), or list the read with its reason');
  const stale = [...SAFE.keys()].filter(key => !found.some(r => `${r.file}:${r.field}` === key));
  assert.deepEqual(stale, [], 'a listed read that is gone is removed from the list');
});

test('The_scan_finds_the_read_that_broke_the_first_paid_launch', () => {
  const known = "  const entry = registeredEntry({ frozenFile: heldout.frozenFile, task });\n  return backupProblem({ backupFile: heldout.backupFile, mountOf: heldout.mountOf });";
  assert.deepEqual(directReads(known), [{ line: 1, field: 'frozenFile' }, { line: 2, field: 'backupFile' }, { line: 2, field: 'mountOf' }]);
  assert.deepEqual(directReads('const ctx = ctxOf({ ...heldout, task }); registeredEntry({ frozenFile: ctx.frozenFile });'), [], 'a read through ctxOf is not one');
});
