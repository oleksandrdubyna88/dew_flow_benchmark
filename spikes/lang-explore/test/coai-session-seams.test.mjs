// The test seams of `startCoaiSession` (E10 PR 2 fix round): `plan.coai` may carry `programs`, `command`, `extraRo`, `copyCommand` and `extra` for the tests only. A session with the agy login (a real measuring pass) refuses every one of them, and `extra` takes only listed keys.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { test } from 'node:test';
import { layoutPaths } from '../../minigit-bench/lib/sandbox.mjs';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';
import { SEAM_EXTRA_KEYS, seamsRefusal, startCoaiSession } from '../lib/coai-session.mjs';

const SEAMS = Object.freeze({ programs: {}, command: ['/bin/true'], extraRo: ['/x'], copyCommand: ['/bin/true'], extra: { STUB_MODE: 'db' } });

test('a_session_with_the_agy_login_refuses_each_test_seam_and_a_session_without_one_does_not', () => {
  for (const [name, value] of Object.entries(SEAMS)) {
    assert.match(seamsRefusal({ login: 'agy', [name]: value }), new RegExp(`test seam.*${name}`), name);
    assert.equal(seamsRefusal({ login: null, [name]: value }), null, `${name} without a login`);
  }
  assert.equal(seamsRefusal({ login: 'agy' }), null, 'a real pass has none');
  assert.equal(seamsRefusal({ login: 'agy', programs: null, command: null, extraRo: undefined }), null, 'null and undefined are no seam');
});

test('the_extra_environment_takes_only_listed_keys_and_never_a_key_of_a_real_secret_or_a_proxy', () => {
  assert.equal(seamsRefusal({ login: null, extra: Object.fromEntries(SEAM_EXTRA_KEYS.map(k => [k, '1'])) }), null);
  for (const key of ['HTTPS_PROXY', 'ANTHROPIC_API_KEY', 'LD_PRELOAD', 'PATH', 'stub_mode']) assert.match(seamsRefusal({ login: null, extra: { STUB_MODE: 'db', [key]: 'x' } }), /extra.*not a listed key/, key);
});

test('startCoaiSession_with_the_agy_login_and_a_seam_throws_before_anything_is_made', async () => {
  const dir = tmpDir('session-seams');
  const layout = layoutPaths(dir, 'r1');
  mkdirSync(layout.dir, { recursive: true });
  const stack = { push() { throw new Error('nothing may be pushed'); } };
  const plan = { layout, cellId: 'c', nodeDir: '/n', operatorHome: '/h', coai: { view: {}, hosts: [], pin: null, login: 'agy', command: ['/bin/true'] } };
  await assert.rejects(startCoaiSession({ plan, stack, d: {} }), /test seam/);
  assert.equal(existsSync(layout.crepo), false);
  assert.equal(existsSync(layout.cbox), false);
});
