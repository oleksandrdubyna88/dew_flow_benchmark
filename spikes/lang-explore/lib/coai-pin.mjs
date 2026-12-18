// The pin of the two programs coai's box runs (E10 PR 1, spec 2.3): the installed `coai-mcp` folder (a native binary and its `.so` files) and the `agy` binary, each copied once to `~/rsd/lang-v2/toolchains/`
// and named by its hash, because the vendor's updater replaces both in place. `inputs/coai-pin.json` holds the sha256 of every file; `coaiPinProblems` says in one sentence each what differs, and
// `startCoaiBox` refuses while the list is not empty. Neither program holds a login: copying them is safe, and the pin reads only their bytes.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { sha256OfFile } from './file-sha.mjs';
import { INPUTS, underHome } from './paths.mjs';

export const COAI_PIN_FILE = path.join(INPUTS, 'coai-pin.json');
const SHA256 = /^[0-9a-f]{64}$/;
const FILE_NAME = /^[A-Za-z0-9._-]{1,80}$/;
const DATE = /^\d{4}-\d\d-\d\d$/;
const partOk = x => typeof x === 'string' && /^[A-Za-z0-9._-]+$/.test(x) && !['.', '..'].includes(x);
const partsOk = a => Array.isArray(a) && a.length > 0 && a.every(partOk);

const isMap = v => v !== null && typeof v === 'object';
const filesMapOk = (files, exe) => isMap(files) && SHA256.test(files[exe] ?? '') && Object.entries(files).every(([n, h]) => FILE_NAME.test(n) && SHA256.test(h));
const versionsOk = pin => typeof pin?.coaiMcp?.versionText === 'string' && typeof pin?.agy?.version === 'string' && SHA256.test(pin?.agy?.sha256 ?? '');
const folderNameOk = (files, exe, parts) => SHA256.test(files?.[exe] ?? '') && parts?.at(-1) === `coai-mcp-${files[exe].slice(0, 12)}`;

/** What is wrong with the shape of a pin, as sentences (empty = well formed). */
function shapeProblems(pin) {
  const { files, exe, dirParts } = { ...pin?.coaiMcp };
  return [
    [DATE.test(pin?.decidedOn ?? ''), 'decidedOn is not a date (yyyy-mm-dd)'],
    [partsOk(dirParts) && partsOk(pin?.agy?.pathParts), 'dirParts and pathParts are not path parts under the home'],
    [filesMapOk(files, exe), 'coaiMcp.files is not a name-to-sha256 map that holds the executable'],
    [versionsOk(pin), 'versionText, agy.version or agy.sha256 is missing'],
    [folderNameOk(files, exe, dirParts), 'the folder name is not coai-mcp-<first 12 hex of the executable\'s sha256>'],
  ].filter(([holds]) => !holds).map(([, why]) => why);
}

/** `ok(pin)` for a well-formed pin file, else `fail(sentence)`; the file is read as it stands. */
export function loadCoaiPin(file = COAI_PIN_FILE) {
  let pin;
  try {
    pin = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    return fail(`the coai pin ${file} cannot be read (${e.message})`);
  }
  const problems = shapeProblems(pin);
  return problems.length === 0 ? ok(Object.freeze(pin)) : fail(`the coai pin ${file}: ${problems.join('; ')}`);
}

/** Where the two pinned programs are, under `home`: `{ coaiMcpDir, coaiMcpExe, agyBinary }`. */
export function coaiPinPaths(pin, home) {
  const coaiMcpDir = underHome(pin.coaiMcp.dirParts, home);
  return Object.freeze({ coaiMcpDir, coaiMcpExe: path.join(coaiMcpDir, pin.coaiMcp.exe), agyBinary: underHome(pin.agy.pathParts, home) });
}

const listOf = dir => {
  try {
    return readdirSync(dir).sort();
  } catch (e) {
    return null;
  }
};

/** A sentence for a file that is missing or whose hash differs, or nothing when it is the pinned one. */
function fileProblem(file, want, label) {
  const got = sha256OfFile(file);
  if (!got.ok) return `${label} is missing or unreadable: ${file}`;
  return got.value === want ? null : `${label} differs from the pin (${file}): its sha256 is not the pinned one`;
}

/** One sentence for each missing file, each differing hash and each file in the folder that the pin does not name; empty = the pinned programs are there, byte for byte. */
export function coaiPinProblems({ pin, home }) {
  const at = coaiPinPaths(pin, home);
  const listed = listOf(at.coaiMcpDir);
  if (listed === null) return [`the pinned coai-mcp folder is missing: ${at.coaiMcpDir}`];
  const named = Object.entries(pin.coaiMcp.files).map(([n, h]) => fileProblem(path.join(at.coaiMcpDir, n), h, `coai-mcp file ${n}`));
  const extra = listed.filter(n => pin.coaiMcp.files[n] === undefined).map(n => `the pinned coai-mcp folder holds a file the pin does not name: ${n}`);
  return [...named.filter(Boolean), ...extra, ...[fileProblem(at.agyBinary, pin.agy.sha256, 'the agy binary')].filter(Boolean)];
}
