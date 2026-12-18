// The settings snapshot of coai (E10 PR 1, spec 6, EP-D11): a committed view `inputs/coai-settings.json` (non-secret fields and the sha256 of the snapshot's bytes), written by the harness to `<session>/coai/settings.json`. coai reads
// that file as the base of its settings, so the one reviewer is the vendor that passed the refresh check (agy), and every question row that reads the disk or the internet is off. `settingsProblems` is the POLICY of the committed view;
// the writer takes any view (the tests write their own settings, with an `executablePath` that points at a fake CLI).
import { createHash } from 'node:crypto';
import { closeSync, openSync, readFileSync, writeSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { tokenHits } from '../../minigit-bench/lib/token-scan.mjs';
import { INPUTS } from './paths.mjs';

export const COAI_SETTINGS_FILE = path.join(INPUTS, 'coai-settings.json');
const ALLOWED_KEYS = Object.freeze(['COAI_VENDORS', 'COAI_CONS_ENABLED', 'COAI_CONSASK_ENABLED']);
/** The question rows that read the disk or the internet: each must be set to `'0'` in the committed view. */
const QUESTION_SWITCHES = Object.freeze(['COAI_CONS_ENABLED', 'COAI_CONSASK_ENABLED']);
const FORBIDDEN_ROW_KEYS = Object.freeze(['key', 'baseUrl', 'executablePath', 'remoteVendor']);
const SECRET_NAME = /key|token|secret|password|cred/i;
const SHA256 = /^[0-9a-f]{64}$/;

const sha256Of = text => createHash('sha256').update(text).digest('hex');
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The bytes of the file coai reads: two-space indented JSON and one final newline. */
export const snapshotBytes = snapshot => `${JSON.stringify(snapshot, null, 2)}\n`;

/** The view in `file` as JSON, or `fail(sentence)` when it cannot be read or has no snapshot object and sha256. */
function readView(file) {
  try {
    const view = JSON.parse(readFileSync(file, 'utf8'));
    return isObject(view?.snapshot) && SHA256.test(view?.sha256 ?? '') ? ok(view) : fail(`the coai settings view ${file} has no snapshot object and sha256`);
  } catch (e) {
    return fail(`the coai settings view ${file} cannot be read (${e.code ?? 'not JSON'})`);
  }
}

/**
 * `ok(view)` for a readable view that passes the policy (`settingsProblems`), else `fail(sentence)` that names every problem. The policy is applied HERE, to the file that is read: the committed view is what the pilot runs with, so a hand edit that widens it
 * (consultations on, a second vendor, a key, a wrong hash) is a refusal at load. The tests' own views never come through here: they go straight to `writeCoaiSettings` / `coaiRig({ view })`.
 */
export function loadCoaiSettings(file = COAI_SETTINGS_FILE) {
  const read = readView(file);
  if (!read.ok) return read;
  const problems = settingsProblems(read.value);
  return problems.length === 0 ? ok(Object.freeze(read.value)) : fail(`the coai settings view ${file} breaks the policy: ${problems.join('; ')}`);
}

/** Every key name at any depth of a JSON value, in order. */
const namesDeep = v => (isObject(v) ? Object.entries(v).flatMap(([k, x]) => [k, ...namesDeep(x)]) : Array.isArray(v) ? v.flatMap(namesDeep) : []);

/** The problems with the one vendor row, as sentences: exactly one row, runtime `antigravity`, none of the keys that would redirect or authenticate it. */
function rowProblems(vendors) {
  if (!Array.isArray(vendors) || vendors.length !== 1) return ['COAI_VENDORS must hold exactly one vendor row'];
  const row = vendors[0];
  return [
    ...(row?.runtime === 'antigravity' ? [] : [`the vendor row's runtime must be 'antigravity'`]),
    ...FORBIDDEN_ROW_KEYS.filter(k => row?.[k] !== undefined).map(k => `the vendor row must not have '${k}'`),
  ];
}

/** The policy of the committed view, as sentences (empty = it passes). A credential-shaped value is reported without being echoed. */
export function settingsProblems(view) {
  const snapshot = view.snapshot ?? {};
  const names = namesDeep(snapshot);
  return [
    ...Object.keys(snapshot).filter(k => !ALLOWED_KEYS.includes(k)).map(k => `the key '${k}' is not one of ${ALLOWED_KEYS.join(', ')} (COAI_DATA_SIDE must stay unset)`),
    ...QUESTION_SWITCHES.filter(k => snapshot[k] !== '0').map(k => `${k} must be '0': a question row reads the disk or the internet`),
    ...rowProblems(snapshot.COAI_VENDORS),
    ...names.filter(n => SECRET_NAME.test(n)).map(n => `the name '${n}' looks like a credential field`),
    ...(tokenHits([{ source: 'snapshot', text: JSON.stringify(snapshot) }]).length > 0 ? ['the snapshot holds a credential-shaped value'] : []),
    ...(view.sha256 === sha256Of(snapshotBytes(snapshot)) ? [] : ['the sha256 is not the hash of the snapshot bytes']),
  ];
}

/** Create the file with mode 0600 and write the bytes: `wx`, so a second write is a refusal. `ok(file)` or `fail(sentence)`. */
function createOnce(file, bytes) {
  let fd;
  try {
    fd = openSync(file, 'wx', 0o600);
    writeSync(fd, bytes);
    return ok(file);
  } catch (e) {
    return fail(e.code === 'EEXIST' ? `${file} already exists: a session's coai settings are written once` : `${file} cannot be written (${e.code ?? 'error'})`);
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Write once, then check the hash of what was read back. */
function writeExclusive(file, bytes, want) {
  const made = createOnce(file, bytes);
  if (!made.ok) return made;
  return sha256Of(readFileSync(file)) === want ? made : fail(`${file} does not read back with the sha256 it was written with`);
}

/** `ok(file)` after writing `<session>/coai/settings.json` from the view's snapshot; a view whose sha256 is not the hash of its snapshot is refused before anything is written. */
export function writeCoaiSettings({ layout, view }) {
  const bytes = snapshotBytes(view.snapshot);
  const want = sha256Of(bytes);
  if (view.sha256 !== want) return fail('the settings view has a sha256 that is not the hash of its snapshot: nothing was written');
  return writeExclusive(layout.files.coaiSettings, bytes, want);
}
