// W1 (E10 PR 1) and W3 (E10 PR 2): the session layout gains the paths coai's box, the bridge and the settings snapshot need, and every old key stays exactly as it was.
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { layoutPaths, sessionLayout } from '../lib/sandbox.mjs';
import { tmpDir } from './helpers.mjs';

const ROOT = '/h/rsd/s';
const RID = 'abc123';
const D = `${ROOT}/${RID}`;

/** A literal copy of the layout before W1: nothing in it may move. */
const OLD = {
  rid: RID, root: ROOT, dir: D, harness: `${D}/harness`, net: `${D}/net`, otel: `${D}/otel`, transcripts: `${D}/transcripts`,
  work: `${D}/box/work`, home: `${D}/box/home`, config: `${D}/box/config`, tmp: `${D}/box/tmp`, nuget: `${D}/box/nuget`, npm: `${D}/box/npm`, out: `${D}/box/out`,
  sockets: { proxy: `${D}/net/proxy.sock`, api: `${D}/net/api.sock`, otel: `${D}/net/otel.sock` },
  files: {
    settings: `${D}/harness/settings.json`, mcp: `${D}/harness/mcp.json`, audit: `${D}/harness/audit.mjs`, boxInit: `${D}/harness/box-init.mjs`, gitconfig: `${D}/harness/gitconfig`,
    auditLog: `${D}/box/out/audit.ndjson`, state: `${D}/state.json`, stream: `${D}/stream.ndjson`, streamStamped: `${D}/stream.stamped.ndjson`, stderr: `${D}/stderr.txt`,
    egressLog: `${D}/egress.ndjson`, egress: `${D}/egress.json`, brokerLog: `${D}/broker.ndjson`, broker: `${D}/broker.json`,
    argv: `${D}/argv.json`, meta: `${D}/meta.json`, readback: `${D}/readback.json`, watchdog: `${D}/watchdog.ndjson`,
  },
};

const NEW_FILES = {
  coaiPipe: `${D}/harness/coai-pipe.mjs`, cboxInit: `${D}/cbox/box-init.mjs`, coaiGitGuard: `${D}/cbox/coai-git.mjs`, coaiGitBin: `${D}/cbox/bin/git`, coaiGitConfig: `${D}/cbox/gitconfig`,
  coaiSettings: `${D}/coai/settings.json`, coaiBridgeLog: `${D}/coai-bridge.ndjson`, coaiEgressLog: `${D}/coai-egress.ndjson`, coaiArgv: `${D}/coai-argv.json`,
  coaiLogin: `${D}/coai-login.json`, coaiStderr: `${D}/coai-stderr.txt`, coaiProviders: `${D}/coai-providers.json`,
};

test('Every_key_of_the_layout_before_the_coai_widening_keeps_its_value', () => {
  const l = layoutPaths(ROOT, RID);
  const top = Object.fromEntries(Object.entries(OLD).filter(([k]) => k !== 'sockets' && k !== 'files'));
  for (const [k, v] of Object.entries(top)) assert.equal(l[k], v, k);
  for (const [k, v] of Object.entries(OLD.sockets)) assert.equal(l.sockets[k], v, `sockets.${k}`);
  for (const [k, v] of Object.entries(OLD.files)) assert.equal(l.files[k], v, `files.${k}`);
});

test('The_layout_names_the_folders_files_and_sockets_of_coais_box', () => {
  const l = layoutPaths(ROOT, RID);
  assert.equal(l.wt, `${D}/box/wt`);
  assert.equal(l.coai, `${D}/coai`);
  assert.equal(l.cbox, `${D}/cbox`);
  assert.equal(l.sockets.coai, `${D}/net/coai.sock`);
  assert.equal(l.sockets.coaiProxy, `${D}/cbox/px.sock`);
  for (const [k, v] of Object.entries(NEW_FILES)) assert.equal(l.files[k], v, `files.${k}`);
});

test('The_two_new_socket_paths_are_no_longer_than_the_proxy_socket_so_the_one_length_check_covers_them', () => {
  const l = layoutPaths(ROOT, RID);
  const bytes = p => Buffer.byteLength(p, 'utf8');
  assert.ok(bytes(l.sockets.coai) <= bytes(l.sockets.proxy), `${l.sockets.coai}`);
  assert.ok(bytes(l.sockets.coaiProxy) <= bytes(l.sockets.proxy), `${l.sockets.coaiProxy}`);
});

test('The_coai_socket_is_inside_net_and_coais_proxy_socket_is_not_so_the_agent_box_never_binds_the_vendor_hosts', () => {
  const l = layoutPaths(ROOT, RID);
  assert.equal(path.dirname(l.sockets.coai), l.net);
  assert.equal(path.dirname(l.sockets.coaiProxy), l.cbox);
  assert.notEqual(path.dirname(l.sockets.coaiProxy), l.net);
});

test('sessionLayout_makes_the_same_folders_as_before_and_none_of_the_coai_ones', () => {
  const root = tmpDir('layout-coai');
  const made = sessionLayout(root, RID);
  assert.equal(made.ok, true, made.reason);
  const walk = (dir, rel = '') => readdirSync(dir).flatMap(n => (statSync(path.join(dir, n)).isDirectory() ? [path.join(rel, n), ...walk(path.join(dir, n), path.join(rel, n))] : []));
  assert.deepEqual(walk(made.value.dir).sort(), ['box', 'box/config', 'box/home', 'box/npm', 'box/nuget', 'box/out', 'box/tmp', 'box/work', 'harness', 'net', 'otel'].sort());
});

/** W3 (E10 PR 2): the private copy's folder and files, and the folders and files of the copied coai database. */
test('W3_the_layout_names_the_private_copy_the_copy_log_and_the_coai_database_copy_and_every_older_key_stays', () => {
  const l = layoutPaths(ROOT, RID);
  assert.equal(l.crepo, `${D}/crepo`);
  assert.equal(l.coaiDb, `${D}/coai-db`);
  assert.equal(l.coaiDbTmp, `${D}/coai-db.tmp`);
  assert.deepEqual({ spec: l.files.crepoSpec, swap: l.files.crepoSwap, log: l.files.coaiCopyLog, db: l.files.coaiDbCopy }, { spec: `${D}/crepo/spec.json`, swap: `${D}/crepo/swapping`, log: `${D}/coai-copy.ndjson`, db: `${D}/coai-db/coai.db` });
  for (const [k, v] of Object.entries(NEW_FILES)) assert.equal(l.files[k], v, `files.${k}`);
  assert.notEqual(path.dirname(l.crepo), l.net, 'the copy folder is not in the folder the agent box binds');
});

test('W3_sessionLayout_still_makes_none_of_the_copy_or_database_folders', () => {
  const made = sessionLayout(tmpDir('layout-w3'), RID);
  assert.equal(made.ok, true, made.reason);
  const names = readdirSync(made.value.dir);
  for (const n of ['crepo', 'coai-db', 'coai-db.tmp']) assert.equal(names.includes(n), false, n);
});
