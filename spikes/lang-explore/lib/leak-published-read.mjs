// The registry of published material as the BENCH repository's `origin/main` holds it (plan §5, "Reading"): by git, never from the working tree or the branch under scan (a registry on that branch could exempt itself). Three results:
// no registry (`ok({ kind: 'none' })`: the ref does not resolve, or the file is not at the ref; a legal state, said in a progress line), a registry (`ok({ kind: 'registry', ... })` with its identity), or a refusal (git fails after
// the ref resolved, the blob cannot be read, or the shape rules fail). The ref is a constant; `io.publicRef` is a seam for tests, and no command-line option names it.
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { finished, git } from './leak-git.mjs';
import { PUBLISHED_PATH, parsePublished, sha256Of } from './leak-published.mjs';

export const REGISTRY_REF = 'origin/main';
/** The `ref` option of `readPublished` from the io of a run: the test seam `io.publicRef`, else the default. */
export const refOption = io => (io.publicRef === undefined ? {} : { ref: io.publicRef });
const BLOB_MAX_BYTES = 8 * 1024 * 1024;
const REGULAR = new Set(['100644', '100755']);

const short = sha => sha.slice(0, 12);
const readFailure = what => fail(`the published registry (${PUBLISHED_PATH}) could not be read: ${what}`);

const askedAndAnswered = run => !run.timedOut && !run.truncated && [0, 1].includes(run.code);
const failureOf = run => (run.timedOut ? 'timed out' : run.truncated ? 'output cut' : `exit ${run.code}`);
const why = r => (r.ok ? `exit ${r.value.code}` : r.reason);
const isRegularBlob = (mode, type) => type === 'blob' && REGULAR.has(mode);
const blobOf = ([mode, type, oid]) => (isRegularBlob(mode, type) ? ok({ oid }) : readFailure('the entry is not a regular file'));
const fieldsOf = entry => entry.slice(0, entry.indexOf('\t')).split(' ');

/**
 * `ok(sha)` of the commit `ref` names, `ok(null)` when git says plainly that it does not resolve (`rev-parse --verify --quiet` exits 1: the state of a fixture and of a checkout with no `origin/main`, plan P5), a refusal for anything else: git
 * that did not run, a run that timed out or was cut, an exit that is neither 0 nor 1. Only a ref git answered for is "no registry"; a failure to ask is never read as one.
 */
async function commitOf(repo, ref) {
  const r = await git(repo, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`]);
  if (!r.ok) return readFailure(`git did not run (${r.reason})`);
  if (!askedAndAnswered(r.value)) return readFailure(`git rev-parse failed (${failureOf(r.value)})`);
  return r.value.code === 0 ? ok(r.value.stdout.trim()) : ok(null);
}

/** `ok({ oid })` of the registry's blob at `commit`, `ok(null)` when the file is not there, a refusal when git fails or the entry is not a regular file. */
async function blobIdOf(repo, commit) {
  const r = await git(repo, ['ls-tree', '-z', '--full-tree', commit, '--', PUBLISHED_PATH]);
  if (!finished(r)) return readFailure(`git ls-tree failed (${why(r)})`);
  const entry = r.value.stdout.split('\0').filter(Boolean)[0];
  return entry === undefined ? ok(null) : blobOf(fieldsOf(entry));
}

/** `ok(Buffer)` of a blob, bounded. */
async function blobBytes(repo, oid) {
  const r = await git(repo, ['cat-file', 'blob', oid], { bytes: true, maxBytes: BLOB_MAX_BYTES });
  return finished(r) ? ok(r.value.stdoutBytes) : readFailure(`git cat-file failed (${r.ok ? `exit ${r.value.code}${r.value.truncated ? ', output too large' : ''}` : r.reason})`);
}

/** The registry of `bytes` with its identity: `ok({ kind: 'registry', registry, sha12, commit12, count, tasks })` | a refusal. */
function registryOf(bytes, commit) {
  const parsed = parsePublished(bytes.toString('utf8'));
  if (!parsed.ok) return parsed;
  const tasks = [...new Set(parsed.value.files.map(f => f.task))].sort();
  return ok({ kind: 'registry', registry: parsed.value, sha12: short(sha256Of(bytes)), commit12: short(commit), count: parsed.value.files.length, tasks });
}

/** The registry of the commit `commit` (a sha that resolves): `ok({ kind: 'none', commit12 })` when the file is not there, else the registry or a refusal. */
async function registryAt(repo, commit) {
  const blob = await blobIdOf(repo, commit);
  if (!blob.ok) return blob;
  if (blob.value === null) return ok({ kind: 'none', commit12: short(commit) });
  const bytes = await blobBytes(repo, blob.value.oid);
  return bytes.ok ? registryOf(bytes.value, commit) : bytes;
}

/**
 * The registry at `ref` of the bench repository `repo` (default `origin/main`): `ok({ kind: 'none', commit12 })` (`commit12` is null when the ref does not resolve) | `ok({ kind: 'registry', registry, sha12, commit12, count, tasks })`
 * | a refusal (a sentence that names the registry's path and never a line).
 */
export async function readPublished({ repo, ref = REGISTRY_REF }) {
  const commit = await commitOf(repo, ref);
  if (!commit.ok) return commit;
  return commit.value === null ? ok({ kind: 'none', commit12: null }) : registryAt(repo, commit.value);
}

/** The progress line of a run (stderr): what the registry is, in counts and names only. */
export const registryProgress = read => (read.kind === 'none'
  ? `published registry: none at ${REGISTRY_REF} (${read.commit12 ?? 'not resolved'}): nothing is exempt as published`
  : `published registry: ${read.sha12} at ${REGISTRY_REF} ${read.commit12}, ${read.count} files of tasks ${read.tasks.join(', ') || 'none'}: verified against the private copies`);
