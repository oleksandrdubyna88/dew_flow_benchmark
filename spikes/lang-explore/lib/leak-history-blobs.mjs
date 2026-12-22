// The `file` tier over history (plan §6.2, P13): a private code file that one commit of the scanned range adds and a later commit removes is in the history a push publishes, and it is in no tree. Its lines may all be exempt (a
// witness that only removes a line of a published reference), so only its hash can find it. This module lists every blob of the range (`git rev-list --objects <walk>`: what the walk holds that its base does not), reads each in
// bounded batches and keeps its sha256, never its text. A blob that cannot be read (missing, or over the read limit) is a refusal: the history is then not checked, and a scan is never clean over it.
import { createHash } from 'node:crypto';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { failed, finished, git, gitText } from './leak-git.mjs';
import { DEFAULT_LIMITS, HEADER_COST, planBatches, readBlobBatch } from './leak-git-read.mjs';

const short = oid => oid.slice(0, 12);

/** `[{ oid, path }]`: the objects with a path that the walk lists (a commit has none; the root tree has an empty one), the first path of each object. */
function namedObjects(listing) {
  const seen = new Map();
  for (const line of listing.split('\n')) {
    const space = line.indexOf(' ');
    if (space > 0 && !seen.has(line.slice(0, space))) seen.set(line.slice(0, space), line.slice(space + 1));
  }
  return [...seen].map(([oid, path]) => ({ oid, path }));
}

/** `ok([{ oid, path, type, size }])` of the blobs among `objects`, from the text of `cat-file --batch-check`; an answer missing or an object git does not have is a refusal. */
function blobsOf(objects, text) {
  const answers = text.split('\n').filter(Boolean);
  if (answers.length !== objects.length) return fail('the objects of the history: git did not answer for every object');
  const missing = answers.findIndex(a => a.endsWith('missing'));
  if (missing !== -1) return fail(`the objects of the history: object ${short(objects[missing].oid)} is missing from the repository`);
  return ok(objects.map((o, i) => ({ ...o, type: answers[i].split(' ')[0], size: Number(answers[i].split(' ')[1]) })).filter(o => o.type === 'blob'));
}

/** `ok([{ oid, path, size }])` of the blobs among `objects`, asked of git in one batch. */
async function blobsAmong(repo, objects) {
  if (objects.length === 0) return ok([]);
  const r = await git(repo, ['cat-file', '--batch-check=%(objecttype) %(objectsize)'], { input: `${objects.map(o => o.oid).join('\n')}\n` });
  return finished(r) ? blobsOf(objects, r.value.stdout) : failed('the objects of the history', r);
}

/** `ok([{ oid, path, size }])` of the blobs that the walk lists. */
async function blobsOfWalk(repo, walk) {
  const listed = await gitText(repo, ['rev-list', '--objects', ...walk, '--'], 'the objects of the history');
  return listed.ok ? blobsAmong(repo, namedObjects(listed.value)) : listed;
}

const sha256Of = bytes => createHash('sha256').update(bytes).digest('hex');

/** `ok(Map(oid -> sha256))` of the batches' blobs, each batch read and hashed before the next (the bodies are not kept). */
async function hashedBatches({ repo, batches, limits, progress }) {
  const hashes = new Map();
  for (const [i, batch] of batches.entries()) {
    progress(`history blobs: batch ${i + 1} of ${batches.length} (${batch.length} blobs)`);
    const got = await readBlobBatch({ repo, ids: batch.map(b => b.id), limits });
    if (!got.ok) return fail(`the blobs of the history: ${got.reason}`);
    for (const [oid, body] of got.value) hashes.set(oid, sha256Of(body));
  }
  return ok(hashes);
}

/** The sentence refusing a blob too large to read, or null. */
const oversize = (blobs, limits) => {
  const big = blobs.find(b => b.size + HEADER_COST > limits.readBytes);
  return big === undefined ? null : `the blobs of the history: blob ${short(big.oid)} (${big.path}) is over the read limit, so it cannot be hashed and the history is not clean`;
};

/**
 * The hashes of every blob that the commits of `walk` add or change (and that the walk's base does not hold): `ok([{ name, fileHash }])` | a refusal. `name` is `blob <oid12> of the history (<path>)`, the place a finding names.
 * A history with no blob gives an empty list.
 */
export async function historyBlobHashes({ repo, walk, limits = DEFAULT_LIMITS, progress = () => {} }) {
  const blobs = await blobsOfWalk(repo, walk);
  if (!blobs.ok) return blobs;
  const refused = oversize(blobs.value, limits);
  if (refused !== null) return fail(refused);
  const batches = planBatches(blobs.value.map(b => ({ id: b.oid, cost: b.size + HEADER_COST })), { count: limits.blobs, bytes: Math.min(limits.blobBytes, limits.readBytes) });
  const hashes = await hashedBatches({ repo, batches, limits, progress });
  return hashes.ok ? ok(blobs.value.map(b => ({ name: `blob ${short(b.oid)} of the history (${b.path})`, fileHash: hashes.value.get(b.oid) }))) : hashes;
}
