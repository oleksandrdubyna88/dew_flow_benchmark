// The agy login copy (E10 PR 1, spec 2.4) and the fingerprints that show an operator login was not touched. THE ONLY CODE THAT OPENS AN AGY LOGIN FILE.
//
// `stageAgyLogin` checks the file (a regular file, owner-only, 16 KiB or less), opens it with O_NOFOLLOW, reads it ONCE at offset 0 with a positional read (so the descriptor stays at its start and bwrap's `--file <fd>` copies the whole file to a
// tmpfs), takes the key NAMES and the checked sign-in method out of it, and zeroes the buffer. No function here returns, logs or throws a string made from a value of the file, except the sign-in method after it matched a fixed shape;
// the parser's own message is never used (it quotes the text). The parsed text is a JavaScript string that cannot be wiped: "never on disk" means no file in any retained folder (spec risk 7).
import { constants, closeSync, fstatSync, lstatSync, openSync, readSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';

export const AGY_LOGIN_PARTS = Object.freeze(['.gemini', 'antigravity-cli', 'antigravity-oauth-token']);
/** The largest login file taken (the real one is about 0.6 KiB). */
export const MAX_LOGIN_BYTES = 16 * 1024;
const METHOD_SHAPE = /^[a-z_]{1,32}$/;
const KEY_SHAPE = /^[A-Za-z0-9_.-]{1,40}$/;

export const agyLoginFile = operatorHome => path.join(operatorHome, ...AGY_LOGIN_PARTS);

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
/** Key NAMES only, sorted; a name that is not a plain identifier shows as `<odd name>`. */
const namesOf = obj => (isObject(obj) ? Object.keys(obj).map(k => (KEY_SHAPE.test(k) ? k : '<odd name>')).sort() : []);

function lstatOf(file) {
  try {
    return ok(lstatSync(file));
  } catch (e) {
    return fail(e.code === 'ENOENT' ? `no agy login at ${file}` : `the agy login at ${file} cannot be examined (${e.code ?? 'error'})`);
  }
}

/** The checks of step 1 as `[the check passes, the sentence that names the failed check]`, in order (the sentence is built from the path only). */
const statChecks = (st, file) => [
  [st.isFile(), `the agy login at ${file} is not a regular file (a link or something else): agy is left out`],
  [(st.mode & 0o077) === 0, `the agy login at ${file} has permissions that let a group or others read it (owner-only is required)`],
  [st.size <= MAX_LOGIN_BYTES, `the agy login at ${file} is over 16 KiB`],
];

/** The file checks of step 1: a regular file (not a link), owner-only permissions, at most 16 KiB. `ok(lstat)` or the sentence that names the failed check. */
function checkedStat(file) {
  const st = lstatOf(file);
  if (!st.ok) return st;
  const failed = statChecks(st.value, file).find(([holds]) => !holds);
  return failed ? fail(failed[1]) : st;
}

/** The facts of a parsed login, names and sizes only: `authMethod` is the value of `auth_method` (or `authMethod`) when it has the fixed shape, else null. */
function factsOf(parsed, st) {
  const method = parsed.auth_method ?? parsed.authMethod;
  return Object.freeze({
    keys: namesOf(parsed), tokenKeys: namesOf(parsed.token), authMethod: typeof method === 'string' && METHOD_SHAPE.test(method) ? method : null, bytes: st.size, mtimeMs: st.mtimeMs,
  });
}

/** The parsed JSON object of the text, or a sentence that holds nothing of the text (the parser's own message quotes it, so it is never used). */
function parseObject(text) {
  try {
    const parsed = JSON.parse(text);
    return isObject(parsed) ? ok(parsed) : fail('the agy login is not a JSON object');
  } catch (e) {
    return fail('the agy login is not JSON');
  }
}

/** Read the open file once from offset 0 and give its facts, or a sentence that holds nothing of the text. The buffer is zeroed before this returns. */
function readFacts(fd, st) {
  const buf = Buffer.alloc(st.size + 1);
  try {
    const n = readSync(fd, buf, 0, buf.length, 0);
    if (n !== st.size) return fail('the agy login changed size while it was read');
    const parsed = parseObject(buf.subarray(0, n).toString('utf8'));
    return parsed.ok ? ok(factsOf(parsed.value, st)) : parsed;
  } catch (e) {
    return fail(`the agy login cannot be read (${e.code ?? 'error'})`);
  } finally {
    buf.fill(0);
  }
}

const sameFile = (a, b) => a.dev === b.dev && a.ino === b.ino;

/** Open without following a link and prove the descriptor is the file the checks saw. `ok(fd)` or `fail`. */
function openChecked(file, st) {
  let fd;
  try {
    fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch (e) {
    return fail(`the agy login at ${file} cannot be opened (${e.code ?? 'error'})`);
  }
  if (sameFile(fstatSync(fd), st)) return ok(fd);
  closeSync(fd);
  return fail(`the agy login at ${file} was replaced while it was opened`);
}

/** The refusal for a login that read fine but is not the standard sign-in: the method is named only when it had the fixed shape. */
function notConsumer(facts) {
  const named = facts.authMethod === null ? 'an unknown method' : `method '${facts.authMethod}'`;
  return fail(`the agy login is not the standard Google sign-in (it says ${named}, 'consumer' is required); agy is left out`);
}

/** Steps 3 and 4 over an open descriptor: `ok({ fd, facts })` for the standard sign-in, else the descriptor is closed and the refusal returned. */
function stageFrom(fd, st) {
  const read = readFacts(fd, st);
  if (read.ok && read.value.authMethod === 'consumer') return ok({ fd, facts: read.value });
  closeSync(fd);
  return read.ok ? notConsumer(read.value) : read;
}

/**
 * Step 1 to 4 of the spec: `ok({ fd, facts })` (the caller closes the descriptor once the box has been spawned) or `fail(sentence)` with the descriptor already closed. The login must be the standard Google sign-in (`consumer`).
 */
export function stageAgyLogin({ operatorHome }) {
  const file = agyLoginFile(operatorHome);
  const st = checkedStat(file);
  if (!st.ok) return st;
  const opened = openChecked(file, st.value);
  return opened.ok ? stageFrom(opened.value, st.value) : opened;
}

/** `ok(sha256 hex)` of a file's bytes, held in memory only (never written anywhere), or `ok(null)` when the file is not there. */
export function loginFingerprint(file) {
  try {
    return ok(createHash('sha256').update(readFileSync(file)).digest('hex'));
  } catch (e) {
    return e.code === 'ENOENT' ? ok(null) : fail(`${file} cannot be read (${e.code ?? 'error'})`);
  }
}

/** `ok(true)` when the file's fingerprint now equals `before` (a hex string, or null for "was absent"), else `fail(sentence)`. The operator's store must be the same after a box has run. */
export function storeUnchanged(before, file) {
  const now = loginFingerprint(file);
  if (!now.ok) return now;
  return now.value === before ? ok(true) : fail(`${file} changed (or appeared, or vanished) while a box ran`);
}
