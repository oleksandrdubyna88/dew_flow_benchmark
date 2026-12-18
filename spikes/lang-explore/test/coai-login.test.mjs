// E10 PR 1 (spec 2.4): the agy login copy. Every test uses a FAKE login in a temp folder with canary values; nothing here reads the operator's real login.
import assert from 'node:assert/strict';
import { chmodSync, closeSync, mkdirSync, readFileSync, readSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';
import { loginFingerprint, stageAgyLogin, storeUnchanged } from '../lib/coai-login.mjs';

const rep = (c, n) => c.repeat(n);
// Canaries built from pieces: this file holds no string a secret scanner would take for a credential.
const ACCESS = `${'ya'}29.${rep('Ca7_-', 9)}`;
const REFRESH = `${'1'}//0${rep('Rf5_-', 9)}`;
const CANARY_AUTH = `${'consumer'}-CANARY-${rep('q', 12)}`;
const CANARIES = [ACCESS, REFRESH, CANARY_AUTH];

const fakeLogin = ({ authMethod = 'consumer', mode = 0o600, body } = {}) => {
  const home = tmpDir('coai-login');
  const dir = path.join(home, '.gemini', 'antigravity-cli');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'antigravity-oauth-token');
  const text = body ?? JSON.stringify({ token: { access_token: ACCESS, token_type: 'Bearer', refresh_token: REFRESH, expiry: '2026-12-18T10:00:00Z' }, auth_method: authMethod });
  writeFileSync(file, text);
  chmodSync(file, mode);
  return { home, dir, file, text };
};
const openFds = () => readdirSync('/proc/self/fd').length;

test('A_login_of_the_standard_sign_in_gives_an_open_descriptor_at_offset_zero_and_key_names_only', () => {
  const { home, file, text } = fakeLogin();
  const r = stageAgyLogin({ operatorHome: home });
  assert.equal(r.ok, true, r.reason);
  const buf = Buffer.alloc(4096);
  const n = readSync(r.value.fd, buf, 0, 4096, null);
  assert.equal(buf.subarray(0, n).toString('utf8'), text, 'the descriptor reads the file from its start, the way bwrap copies it');
  closeSync(r.value.fd);
  assert.deepEqual(Object.keys(r.value.facts).sort(), ['authMethod', 'bytes', 'keys', 'mtimeMs', 'tokenKeys']);
  assert.deepEqual(r.value.facts.keys, ['auth_method', 'token']);
  assert.deepEqual(r.value.facts.tokenKeys, ['access_token', 'expiry', 'refresh_token', 'token_type']);
  assert.equal(r.value.facts.authMethod, 'consumer');
  assert.equal(r.value.facts.bytes, Buffer.byteLength(text));
  assert.ok(Number.isFinite(r.value.facts.mtimeMs));
  for (const c of CANARIES) assert.equal(JSON.stringify(r.value.facts).includes(c), false, 'no value of the file in the facts');
  assert.equal(readFileSync(file, 'utf8'), text, 'the operator file is not changed');
});

test('A_login_that_is_not_the_standard_sign_in_is_refused_naming_the_checked_method_and_leaves_no_descriptor_open', () => {
  const { home } = fakeLogin({ authMethod: 'unified' });
  const before = openFds();
  const r = stageAgyLogin({ operatorHome: home });
  assert.equal(r.ok, false);
  assert.match(r.reason, /not the standard Google sign-in/);
  assert.match(r.reason, /'unified'/);
  assert.match(r.reason, /agy is left out/);
  assert.equal(openFds(), before, 'the descriptor was closed');
});

test('An_auth_method_that_does_not_have_the_checked_shape_is_never_echoed', () => {
  const { home } = fakeLogin({ authMethod: CANARY_AUTH });
  const r = stageAgyLogin({ operatorHome: home });
  assert.equal(r.ok, false);
  for (const c of CANARIES) assert.equal(r.reason.includes(c), false);
});

test('A_file_that_is_group_readable_a_link_or_too_large_is_refused_before_any_read', () => {
  const open = fakeLogin({ mode: 0o640 });
  assert.match(stageAgyLogin({ operatorHome: open.home }).reason, /permissions/);
  const big = fakeLogin({ body: `{"token":{},"auth_method":"consumer","pad":"${rep('x', 17 * 1024)}"}` });
  assert.match(stageAgyLogin({ operatorHome: big.home }).reason, /16 KiB/);
  const linked = fakeLogin();
  const real = path.join(linked.dir, 'real');
  writeFileSync(real, linked.text, { mode: 0o600 });
  rmSync(linked.file);
  symlinkSync(real, linked.file);
  assert.match(stageAgyLogin({ operatorHome: linked.home }).reason, /regular file/);
  const none = tmpDir('coai-login-none');
  assert.match(stageAgyLogin({ operatorHome: none }).reason, /no agy login/);
});

test('A_file_that_is_not_json_is_refused_without_the_parser_message_which_quotes_the_text', () => {
  const { home } = fakeLogin({ body: `{"token": ${ACCESS} ${REFRESH}` });
  const before = openFds();
  const r = stageAgyLogin({ operatorHome: home });
  assert.equal(r.ok, false);
  for (const c of CANARIES) assert.equal(r.reason.includes(c), false);
  assert.match(r.reason, /not JSON/);
  assert.equal(openFds(), before);
});

test('The_fingerprint_is_a_hash_held_in_memory_and_the_store_check_sees_a_change_an_absence_and_no_change', () => {
  const { file } = fakeLogin();
  const a = loginFingerprint(file);
  assert.equal(a.ok, true);
  assert.match(a.value, /^[0-9a-f]{64}$/);
  assert.equal(storeUnchanged(a.value, file).ok, true);
  writeFileSync(file, `${readFileSync(file, 'utf8')} `);
  const changed = storeUnchanged(a.value, file);
  assert.equal(changed.ok, false);
  assert.match(changed.reason, /changed/);
  const gone = path.join(path.dirname(file), 'absent');
  const absent = loginFingerprint(gone);
  assert.deepEqual(absent, { ok: true, value: null }, 'a file that is not there is a known state, not an error');
  assert.equal(storeUnchanged(null, gone).ok, true);
  assert.equal(storeUnchanged(a.value, gone).ok, false);
});

test('Nothing_the_login_code_returns_or_throws_holds_a_value_of_the_file', () => {
  const { home, file } = fakeLogin();
  const all = [stageAgyLogin({ operatorHome: home }), loginFingerprint(file), storeUnchanged('0'.repeat(64), file)];
  for (const r of all) if (r.ok && r.value?.fd !== undefined) closeSync(r.value.fd);
  const dump = JSON.stringify(all.map(r => (r.ok ? { ...r, value: r.value?.facts ?? r.value } : r)));
  for (const c of CANARIES) assert.equal(dump.includes(c), false);
});
