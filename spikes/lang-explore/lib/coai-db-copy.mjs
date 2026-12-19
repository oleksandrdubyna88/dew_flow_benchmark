// The copy of coai's database after coai stopped (E10 PR 2, spec 7.4). I/O only. It can be cut at any point and run again: `coai-db/` exists only whole (a rename of `coai-db.tmp/` at the very end), and a leftover `coai-db.tmp/` is replaced.
// A killed coai leaves `coai.db`, a `-wal` file with the last rows and maybe a `-shm` file. The byte copies of these go to `raw/` FIRST (a reader may write the `-shm` file again); then SQLite works on a second copy in `stage/`, never on `coai/`:
// it recovers the `-wal` there (that needs write access) and `backup()` writes a clean database. The integrity text is recorded as it is; PR 4 judges it.
import { createHash } from 'node:crypto';
import nodeFs, { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';

const DB_FILES = Object.freeze(['coai.db', 'coai.db-wal', 'coai.db-shm']);
const CHUNK = 1024 * 1024;

/** The SHA-256 of a file, read in chunks of `CHUNK` bytes (a database file can be large; it is never held whole). `fs` is the tests' seam. */
export function sha256File(file, fs = nodeFs) {
  const hash = createHash('sha256');
  const chunk = Buffer.alloc(CHUNK);
  const fd = fs.openSync(file, 'r');
  try {
    for (let n = fs.readSync(fd, chunk, 0, CHUNK, null); n > 0; n = fs.readSync(fd, chunk, 0, CHUNK, null)) hash.update(chunk.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}
const factsOf = file => ({ bytes: statSync(file).size, sha256: sha256File(file) });

/** Remove one folder that is a direct child of `parent` (a fixed name of the layout, never anything else). */
function removeChild(parent, folder) {
  if (path.dirname(folder) !== parent) throw new Error(`refusing to remove ${folder}: it is not a child of ${parent}`);
  rmSync(folder, { recursive: true, force: true });
}

/** Byte copies of the database files that exist into `raw/` (mode 0600), each read back and compared. -> `{ name: { bytes, sha256 } }`. */
function copyRaw(layout, raw) {
  const facts = {};
  for (const name of DB_FILES.filter(n => existsSync(path.join(layout.coai, n)))) {
    const from = path.join(layout.coai, name);
    const to = path.join(raw, name);
    copyFileSync(from, to, 1); // COPYFILE_EXCL
    chmodSync(to, 0o600);
    const copied = factsOf(to);
    if (copied.sha256 !== sha256File(from)) throw new Error(`the raw copy of ${name} differs from its source`);
    facts[name] = copied;
  }
  return facts;
}

/** SQLite on a second copy of the raw files: open it read-write (a `-wal` with no `-shm` is recovered there), `backup()` to `target`, close in a `finally`. */
async function backupFromStage({ raw, stage, target, doBackup }) {
  mkdirSync(stage, { mode: 0o700 });
  for (const name of DB_FILES.filter(n => existsSync(path.join(raw, n)))) copyFileSync(path.join(raw, name), path.join(stage, name), 1);
  const db = new DatabaseSync(path.join(stage, 'coai.db'));
  try {
    await doBackup(db, target);
  } finally {
    db.close();
  }
}

/** `PRAGMA integrity_check` on the backup, opened read-only: its rows as text. */
function integrityOf(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return db.prepare('PRAGMA integrity_check').all().map(r => String(Object.values(r)[0])).join('\n');
  } finally {
    db.close();
  }
}

async function makeCopy(layout, doBackup) {
  const tmp = layout.coaiDbTmp;
  removeChild(layout.dir, tmp);
  const raw = path.join(tmp, 'raw');
  mkdirSync(raw, { recursive: true, mode: 0o700 });
  const rawFacts = copyRaw(layout, raw);
  const target = path.join(tmp, 'coai.db');
  await backupFromStage({ raw, stage: path.join(tmp, 'stage'), target, doBackup });
  removeChild(tmp, path.join(tmp, 'stage'));
  const record = { copied: true, raw: rawFacts, backup: { ...factsOf(target), integrity: integrityOf(target) } };
  writeFileSync(path.join(tmp, 'record.json'), `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
  renameSync(tmp, layout.coaiDb);
  return record;
}

function storedRecord(layout) {
  try {
    return ok({ ...JSON.parse(readFileSync(path.join(layout.coaiDb, 'record.json'), 'utf8')), already: true });
  } catch (e) {
    return fail(`coai-db exists but its record.json cannot be read: ${e.message}`);
  }
}

/**
 * Copy `coai/coai.db*` into `coai-db/` after coai stopped. `ok(record)` | `fail(sentence)`. `coai-db/` exists: its stored record with `already: true`, nothing written. No `coai/coai.db`: `ok({ copied: false, why })`. A throw in the work is a `fail`; the temp folder
 * stays until the next call replaces it. `seams.backup(db, targetPath)` is the test's way to cut the run.
 */
export async function copyCoaiDb({ layout, seams = {} }) {
  if (existsSync(layout.coaiDb)) return storedRecord(layout);
  if (!existsSync(path.join(layout.coai, 'coai.db'))) return ok({ copied: false, why: 'no coai.db' });
  try {
    return ok(await makeCopy(layout, seams.backup ?? backup));
  } catch (e) {
    return fail(`the copy of coai's database failed: ${e.message}`);
  }
}
