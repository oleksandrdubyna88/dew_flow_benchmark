// The registry of published material against the PRIVATE copies (plan §5, "Verifying"; P3, P4, P11, P12). The public lines never come from the task repository: they come from the private file, read once as bytes, hashed, and
// accepted only when the hash is the registered one. A registry that is there and wrong is a refusal, never "no exemption": a private file that is missing, is a link or has another sha256, a task that is not a quick task of the
// pins, a public place that is not the task's folder, a trap table whose sha256 is not the frozen record's `manifestSha256`. The whole registry is verified in every run, also with `--task NN`: a needle of one task can equal a
// published line of another (shared scaffolding). A refusal names the registry's path and the entry's number, never a line or an id.
import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { FROZEN_FILE, entryInRecord, readRecord, refsDirOf } from './heldout-quick.mjs';
import { privateLinks } from './leak-material.mjs';
import { entryRefusal, folderOf, sha256Of } from './leak-published.mjs';
import { normLine } from './leak-text.mjs';
import { isQuick } from './quick.mjs';
import { resolveTask, taskPaths } from './tasks.mjs';
import { slugOf } from './workspaces-sources.mjs';

const FILE_MAX_BYTES = 16 * 1024 * 1024;

/** The task of an entry with its private places: `ok({ task, dir, refsDir })` | a refusal (not a quick task of the pins, or its folder name is not the one the public path names). */
function contextOf(entry, { explore, home }) {
  const task = resolveTask(explore, entry.task);
  if (!task.ok || !isQuick(task.value)) return entryRefusal(entry.n, `task ${entry.task} is not a quick task of the pins`);
  if (slugOf(task.value) !== folderOf(entry)) return entryRefusal(entry.n, `the public path is not in the folder of task ${entry.task}`);
  const dir = taskPaths(task.value, home).heldoutDir;
  return ok({ task: task.value, dir, refsDir: refsDirOf(dir) });
}

/** The private file of an entry: a reference under `refs-NN/`, a trap table exactly `heldout-NN/manifest.json`. */
const privateFileOf = (entry, ctx) => (entry.kind === 'reference' ? path.join(ctx.refsDir, ...entry.source.split('/')) : path.join(ctx.dir, entry.source));

/** `ok(Buffer)` of a private file that is a regular file (never a link, never read through one), else a refusal. */
function privateBytes(entry, file) {
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (stat === undefined || !stat.isFile()) return entryRefusal(entry.n, `the private file of task ${entry.task} is missing or is not a regular file`);
  if (stat.size > FILE_MAX_BYTES) return entryRefusal(entry.n, `the private file of task ${entry.task} is over ${FILE_MAX_BYTES} bytes`);
  return ok(readFileSync(file));
}

/** The normalised lines of a reference file (read as latin1 and split at `\n`, exactly as the needles are built): a set; blank lines left out. */
const linesOf = bytes => new Set(bytes.toString('latin1').split('\n').map(normLine).filter(l => l !== ''));

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The manifest object of the bytes, or null when they are not a JSON object. */
function manifestOf(bytes) {
  try {
    const value = JSON.parse(bytes.toString('utf8'));
    return isRecord(value) ? value : null;
  } catch { return null; }
}

/** The ids a trap table names: its witness ids, trap names and case ids; null when the bytes are not a JSON object. */
export function namedIds(bytes) {
  const manifest = manifestOf(bytes);
  return manifest === null ? null : [...new Set(['witnesses', 'traps', 'cases'].flatMap(key => Object.keys(manifest[key] ?? {})))];
}

/** The sentence refusing a trap table whose sha256 is not the frozen record's `manifestSha256` of its task (no record entry: no registered trap table), or null. */
function frozenProblem(entry, record) {
  if (!record.ok) return entryRefusal(entry.n, 'the held-out record cannot be read, so the trap table cannot be compared with the frozen manifest');
  const frozen = entryInRecord(record, entry.task)?.manifestSha256;
  if (frozen === undefined) return entryRefusal(entry.n, `task ${entry.task} has no frozen manifest in the held-out record, so it cannot have a registered trap table`);
  return frozen === entry.sha256 ? null : entryRefusal(entry.n, `the trap table's sha256 is not the frozen manifest's (task ${entry.task})`);
}

/** The verified form of a registered trap table: `ok({ entry, task, registeredLines: null, ids })` | a refusal. */
function verifiedTrapTable(entry, ctx, { record, bytes }) {
  const frozen = frozenProblem(entry, record);
  if (frozen !== null) return frozen;
  const ids = namedIds(bytes);
  return ids === null ? entryRefusal(entry.n, `the trap table of task ${entry.task} is not a JSON object`) : ok({ entry, task: ctx.task.id, registeredLines: null, ids });
}

/** The verified form of one entry: `ok({ entry, task, registeredLines, ids })` (`registeredLines` for a reference, `ids` for a trap table, the other null) | a refusal. */
function verifiedEntry(entry, ctx, { record, bytes }) {
  if (sha256Of(bytes) !== entry.sha256) return entryRefusal(entry.n, `the private file of task ${entry.task} does not have the registered sha256`);
  return entry.kind === 'reference' ? ok({ entry, task: ctx.task.id, registeredLines: linesOf(bytes), ids: null }) : verifiedTrapTable(entry, ctx, { record, bytes });
}

/** The sentence refusing a private folder that holds a link (named as `task NN: path`, as the material's own check does), or null. */
function linkProblem(contexts) {
  const found = [...contexts].flatMap(([id, ctx]) => privateLinks({ root: ctx.dir, refsDir: ctx.refsDir }).map(rel => `task ${id}: ${rel}`));
  return found.length === 0 ? null : `the private side holds a link, which the check does not read through and will not skip: ${found.join(', ')}`;
}

/** `ok(Map(task id -> ctx))` for every task the registry names, or the first refusal. */
function contextsOf(registry, options) {
  const contexts = new Map();
  for (const entry of registry.files) {
    const ctx = contextOf(entry, options);
    if (!ctx.ok) return ctx;
    contexts.set(entry.task, ctx.value);
  }
  return ok(contexts);
}

/** `ok(Buffer)` of the private file of `entry` and then its verified form. */
function verifiedOne(entry, ctx, record) {
  const bytes = privateBytes(entry, privateFileOf(entry, ctx));
  return bytes.ok ? verifiedEntry(entry, ctx, { record, bytes: bytes.value }) : bytes;
}

/** `ok([verified entry])` for every entry of the registry in order, or the first refusal. */
function verifiedFiles(registry, contexts, record) {
  const files = [];
  for (const entry of registry.files) {
    const verified = verifiedOne(entry, contexts.get(entry.task), record);
    if (!verified.ok) return verified;
    files.push(verified.value);
  }
  return ok(files);
}

const countOf = (files, kind) => files.filter(f => f.entry.kind === kind).length;

/**
 * The whole registry against the private copies: `ok({ files: [{ entry, task, registeredLines, ids }], counts: { reference, 'trap-table' } })` | a refusal. `explore` is the pins, `home` the private home, `frozenFile` the held-out record the run was
 * given (default: the committed one).
 */
export function verifyPublished({ registry, home, explore, frozenFile = FROZEN_FILE }) {
  const contexts = contextsOf(registry, { explore, home });
  if (!contexts.ok) return contexts;
  const links = linkProblem(contexts.value);
  if (links !== null) return fail(links);
  const files = verifiedFiles(registry, contexts.value, readRecord(frozenFile));
  return files.ok ? ok({ files: files.value, counts: { reference: countOf(files.value, 'reference'), 'trap-table': countOf(files.value, 'trap-table') } }) : files;
}
