// `published-print [--task NN]` (plan §6.5): the registry JSON from the private side, the team lead's fill (step a2). Every regular file under `refs-NN/` outside the build-output folders becomes a `reference` entry, and `heldout-NN/manifest.json`
// (which must be the frozen manifest byte for byte) the `trap-table` entry, each with its public place and the sha256 of its bytes. It reads the private side, writes nothing and prints paths and hashes, never a line of a file. Exit 0 done | 4 a refusal
// (a link, a name outside the character set, a manifest that is not the frozen one, a task that is not a quick task): no registry is printed then.
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { FROZEN_FILE, entryInRecord, readRecord, refsDirOf } from './heldout-quick.mjs';
import { loadExplore } from './inputs.mjs';
import { BUILD_OUTPUT, privateLinks } from './leak-material.mjs';
import { EXIT, refused } from './leak-published-io.mjs';
import { isSafePath, sha256Of } from './leak-published.mjs';
import { resolveTask, taskPaths } from './tasks.mjs';
import { freezeTasks, slugOf } from './workspaces-sources.mjs';

const DECISION = Object.freeze({ by: 'owner', on: '2026-12-21' });

/** `ok([task])`: the task named, or the six tasks of the freeze; a task that is not a quick task of the pins is a refusal. */
function tasksOf(values, explore) {
  if (values.task === undefined) return freezeTasks(explore);
  const task = resolveTask(explore, values.task);
  if (!task.ok) return task;
  return task.value.quick === true ? ok([task.value]) : fail(`task ${values.task} is not a quick task`);
}

/** A relative path with the separators of the platform written as `/`, the form the registry holds (and `BUILD_OUTPUT` and `isSafePath` read). `sep` is a seam for a test. */
export const toPosix = (rel, sep = path.sep) => rel.split(sep).join('/');

const isFolder = dir => lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() === true;

/** The regular files under a folder, as `/` paths relative to it, outside the build-output folders, sorted (after the paths are written the registry's way). */
const filesUnder = dir => readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => toPosix(path.relative(dir, path.join(e.parentPath, e.name)))).filter(rel => !BUILD_OUTPUT.test(rel)).sort();

/** The sentence refusing a private folder that holds a link (never read through, never skipped), or null. */
const linkProblem = (task, ctx) => { const found = privateLinks({ root: ctx.dir, refsDir: ctx.refsDir }); return found.length === 0 ? null : `task ${task.id}: the private side holds a link (${found.join(', ')}), which is not read through and not skipped`; };

/** The entry of one file, in the registry's order of keys. */
const entryOf = ({ task, kind, source, place, bytes }) => ({ task: task.id, kind, source, public: place, sha256: sha256Of(bytes) });

const placeOf = (task, rel) => `tasks/${slugOf(task)}/reference/${rel}`;

/** The sentence refusing a file name outside the character set or a public path that is too long, or null. */
function referencesProblem(task, ctx, names) {
  const bad = names.find(rel => !isSafePath(rel));
  if (bad !== undefined) return `task ${task.id}: a file name outside the character set A-Z a-z 0-9 . _ @ + -: ${bad}`;
  const long = names.find(rel => !isSafePath(placeOf(task, rel)));
  return long === undefined ? null : `task ${task.id}: the public path of ${long} is longer than the registry allows (240 characters) or has an unsafe segment: shorten the name or leave the file out`;
}

/** `ok([entry])` of a task's reference files, or a refusal. */
function referencesOf(task, ctx) {
  const names = filesUnder(ctx.refsDir);
  const problem = referencesProblem(task, ctx, names);
  if (problem !== null) return fail(problem);
  return ok(names.map(rel => entryOf({ task, kind: 'reference', source: rel, place: placeOf(task, rel), bytes: readFileSync(path.join(ctx.refsDir, rel)) })));
}

/** `ok(entry)` of a task's trap table, which must be the frozen manifest byte for byte. */
function trapTableOf(task, ctx, record) {
  const file = path.join(ctx.dir, 'manifest.json');
  if (lstatSync(file, { throwIfNoEntry: false })?.isFile() !== true) return fail(`task ${task.id}: manifest.json is missing or is not a regular file`);
  const bytes = readFileSync(file);
  const frozen = record.ok ? entryInRecord(record, task.id)?.manifestSha256 : undefined;
  if (frozen !== sha256Of(bytes)) return fail(`task ${task.id}: manifest.json is not the frozen manifest (its sha256 is not the held-out record's)`);
  return ok(entryOf({ task, kind: 'trap-table', source: 'manifest.json', place: `tasks/${slugOf(task)}/trap-table.json`, bytes }));
}

/** The sentence refusing a task's private folders: the references folder is not there (or is not a folder), or a folder holds a link; or null. */
function folderProblem(task, ctx) {
  if (!isFolder(ctx.refsDir)) return `task ${task.id}: the references folder ${path.basename(ctx.refsDir)} is missing or is not a folder, so the registry would be incomplete`;
  return linkProblem(task, ctx);
}

/** `ok([entry])` of one task: its references, then its trap table. */
function entriesOf(task, { home, record }) {
  const dir = taskPaths(task, home).heldoutDir;
  const ctx = { dir, refsDir: refsDirOf(dir) };
  const folders = folderProblem(task, ctx);
  if (folders !== null) return fail(folders);
  const refs = referencesOf(task, ctx);
  const table = refs.ok ? trapTableOf(task, ctx, record) : refs;
  return table.ok ? ok([...refs.value, table.value]) : table;
}

/** The registry as text: one entry per line, so that a person reads a path list. */
const registryText = entries => `{\n  "schema": 1,\n  "decision": ${JSON.stringify(DECISION)},\n  "files": [\n${entries.map(e => `    ${JSON.stringify(e)}`).join(',\n')}\n  ]\n}`;

/** `ok([entry])` of every task in order, or the first refusal. */
function entriesOfAll(tasks, context) {
  const entries = [];
  for (const task of tasks) {
    const one = entriesOf(task, context);
    if (!one.ok) return one;
    entries.push(...one.value);
  }
  return ok(entries);
}

/** `published-print [--task NN]`: the registry JSON on stdout (nothing is written), then exit 0; a refusal exits 4 and prints no JSON. */
export function cmdPublishedPrint(values, io) {
  const explore = (io.exploreFn ?? loadExplore)();
  const tasks = explore.ok ? tasksOf(values, explore.value) : explore;
  const entries = tasks.ok ? entriesOfAll(tasks.value, { home: io.home, record: readRecord(io.frozenFile ?? FROZEN_FILE) }) : tasks;
  if (!entries.ok) return refused(io, entries.reason);
  io.say(registryText(entries.value));
  return EXIT.done;
}
