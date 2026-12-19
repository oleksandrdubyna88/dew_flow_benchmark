// T-EP16 (E10 PR 2, spec 7.4): the copy of coai's database after coai stopped can be cut at any point and run again. Unit, on temp folders with a real SQLite (no bwrap, no coai).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { layoutPaths } from '../../minigit-bench/lib/sandbox.mjs';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';
import nodeFs from 'node:fs';
import { copyCoaiDb, sha256File } from '../lib/coai-db-copy.mjs';

const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');

/** A session folder whose `coai/` holds what a killed coai leaves: `coai.db`, a `-wal` with the last rows, a `-shm`. The files are copied while the writer is still open, so no checkpoint has run. */
function killedCoaiSession(prefix, { shm = true, rows = 3 } = {}) {
  const root = tmpDir(prefix);
  const layout = layoutPaths(root, 'r1');
  mkdirSync(layout.coai, { recursive: true });
  const live = path.join(root, 'writer');
  mkdirSync(live);
  const db = new DatabaseSync(path.join(live, 'coai.db'));
  db.exec('pragma journal_mode=wal; pragma wal_autocheckpoint=0; create table rounds(id integer primary key, note text)');
  for (let i = 1; i <= rows; i += 1) db.prepare('insert into rounds(note) values (?)').run(`round-${i}`);
  for (const name of ['coai.db', 'coai.db-wal', ...(shm ? ['coai.db-shm'] : [])]) copyFileSync(path.join(live, name), path.join(layout.coai, name));
  db.close();
  return { root, layout };
}

const lastNote = file => {
  const db = new DatabaseSync(file, { readOnly: true });
  try { return db.prepare('select note from rounds order by id desc limit 1').get().note; } finally { db.close(); }
};

test('T_EP16_a_good_database_with_a_wal_file_gives_the_raw_files_a_backup_with_the_last_row_and_the_record', async () => {
  const { layout } = killedCoaiSession('ep16-good');
  const walBefore = sha(path.join(layout.coai, 'coai.db-wal'));
  const r = await copyCoaiDb({ layout });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.value.copied, true);
  assert.deepEqual(readdirSync(path.join(layout.coaiDb, 'raw')).sort(), ['coai.db', 'coai.db-shm', 'coai.db-wal']);
  for (const name of ['coai.db', 'coai.db-wal', 'coai.db-shm']) assert.equal(sha(path.join(layout.coaiDb, 'raw', name)), sha(path.join(layout.coai, name)), `${name}: the raw copy is byte for byte`);
  assert.equal(sha(path.join(layout.coai, 'coai.db-wal')), walBefore, 'the source -wal was not written');
  assert.equal(lastNote(layout.files.coaiDbCopy), 'round-3', 'the backup holds the last row of the wal');
  assert.equal(r.value.backup.integrity, 'ok');
  assert.equal(r.value.backup.sha256, sha(layout.files.coaiDbCopy));
  assert.deepEqual(JSON.parse(readFileSync(path.join(layout.coaiDb, 'record.json'), 'utf8')), r.value);
  assert.equal(existsSync(layout.coaiDbTmp), false, 'no temp folder is left');
  assert.equal(existsSync(path.join(layout.coaiDb, 'stage')), false);
});

test('T_EP16_a_wal_file_with_no_shm_file_is_recovered_in_the_copy_and_the_source_is_never_opened', async () => {
  const { layout } = killedCoaiSession('ep16-noshm', { shm: false });
  const before = readdirSync(layout.coai).sort();
  const r = await copyCoaiDb({ layout });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(readdirSync(path.join(layout.coaiDb, 'raw')).sort(), ['coai.db', 'coai.db-wal']);
  assert.equal(lastNote(layout.files.coaiDbCopy), 'round-3');
  assert.deepEqual(readdirSync(layout.coai).sort(), before, 'no -shm and nothing else appeared beside the source');
});

test('T_EP16_a_retry_after_an_interrupted_run_replaces_the_half_copy_and_every_sha256_matches_its_source', async () => {
  const { layout } = killedCoaiSession('ep16-retry');
  mkdirSync(path.join(layout.coaiDbTmp, 'raw'), { recursive: true });
  writeFileSync(path.join(layout.coaiDbTmp, 'raw', 'coai.db'), 'half a file');
  writeFileSync(path.join(layout.coaiDbTmp, 'raw', 'coai.db-wal'), 'x');
  const r = await copyCoaiDb({ layout });
  assert.equal(r.ok, true, JSON.stringify(r));
  for (const name of ['coai.db', 'coai.db-wal', 'coai.db-shm']) assert.equal(sha(path.join(layout.coaiDb, 'raw', name)), sha(path.join(layout.coai, name)), name);
  assert.equal(lastNote(layout.files.coaiDbCopy), 'round-3');
  assert.equal(existsSync(layout.coaiDbTmp), false, 'no coai-db.tmp is left');
});

test('T_EP16_a_throw_in_the_backup_leaves_no_coai_db_folder_and_the_next_call_passes', async () => {
  const { layout } = killedCoaiSession('ep16-throw');
  const bad = await copyCoaiDb({ layout, seams: { backup: async () => { throw new Error('disk full'); } } });
  assert.equal(bad.ok, false);
  assert.match(bad.reason, /disk full/);
  assert.equal(existsSync(layout.coaiDb), false, 'coai-db exists only whole');
  const good = await copyCoaiDb({ layout });
  assert.equal(good.ok, true, JSON.stringify(good));
  assert.equal(lastNote(layout.files.coaiDbCopy), 'round-3');
  assert.equal(existsSync(layout.coaiDbTmp), false);
});

test('T_EP16_a_call_when_coai_db_exists_returns_the_stored_record_with_already_true_and_writes_nothing', async () => {
  const { layout } = killedCoaiSession('ep16-again');
  const first = await copyCoaiDb({ layout });
  assert.equal(first.ok, true);
  const walk = dir => readdirSync(dir, { recursive: true }).sort().map(rel => [rel, statSync(path.join(dir, rel)).isFile() ? sha(path.join(dir, rel)) : 'dir']);
  const before = walk(layout.coaiDb);
  const second = await copyCoaiDb({ layout, seams: { backup: async () => { throw new Error('must not run'); } } });
  assert.deepEqual(second, { ok: true, value: { ...first.value, already: true } });
  assert.deepEqual(walk(layout.coaiDb), before, 'nothing was written');
});

test('T_EP16_no_coai_db_gives_copied_false_and_writes_nothing', async () => {
  const root = tmpDir('ep16-none');
  const layout = layoutPaths(root, 'r1');
  mkdirSync(layout.coai, { recursive: true });
  const r = await copyCoaiDb({ layout });
  assert.deepEqual(r, { ok: true, value: { copied: false, why: 'no coai.db' } });
  assert.equal(existsSync(layout.coaiDb), false);
  assert.equal(existsSync(layout.coaiDbTmp), false);
});

test('the_sha256_of_a_file_is_read_in_chunks_of_one_MiB_at_most_and_never_with_readFileSync', () => {
  const dir = tmpDir('ep16-sha');
  const file = path.join(dir, 'big.bin');
  const bytes = Buffer.alloc(3 * 1024 * 1024 + 17, 7);
  writeFileSync(file, bytes);
  const reads = [];
  let whole = 0;
  const fs = { ...nodeFs, readFileSync: (...a) => { whole += 1; return nodeFs.readFileSync(...a); }, readSync: (fd, buf, ...rest) => { reads.push(buf.length); return nodeFs.readSync(fd, buf, ...rest); } };
  assert.equal(sha256File(file, fs), createHash('sha256').update(bytes).digest('hex'));
  assert.equal(whole, 0, 'readFileSync was used');
  assert.ok(reads.length >= 3 && Math.max(...reads) <= 1024 * 1024, `chunk sizes: ${JSON.stringify(reads)}`);
});
