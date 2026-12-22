// `published-check [--candidate-repo <path> --candidate <commit>]` (plan §6.5): the registry at the bench's `origin/main` against the private copies; with a candidate also against that commit's own blobs: each registered public path holds the
// registered sha256, and the commit holds no other file under `tasks/*/reference/` or `tasks/*/trap-table.json`. Neither writes a file, scans a repository or prints a line of a file; lines name paths and counts only.
// Exit 0 equal | 4 a refusal (no registry, a registry that is wrong, a private copy that differs, a half pair of options) | 5 a difference.
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { FROZEN_FILE } from './heldout-quick.mjs';
import { loadExplore } from './inputs.mjs';
import { finished, git, repoRootOf, resolveCommit } from './leak-git.mjs';
import { pathBlobs } from './leak-git-read.mjs';
import { EXIT, refused } from './leak-published-io.mjs';
import { readPublished, refOption } from './leak-published-read.mjs';
import { verifyPublished } from './leak-published-verify.mjs';
import { REPO } from './paths.mjs';

const PUBLISHED_PLACE = /^tasks\/[^/]+\/(?:reference\/.+|trap-table\.json)$/;

/** The public paths of the candidate commit that are not registered (a file under `tasks/*\/reference/` or `tasks/*\/trap-table.json` the registry does not name): `ok([path])` | a refusal. */
async function extraPaths({ repo, sha, files }) {
  const r = await git(repo, ['ls-tree', '-r', '-z', '--full-tree', sha, '--', 'tasks']);
  if (!finished(r)) return fail(`the candidate's files could not be listed (git ${r.ok ? `exit ${r.value.code}` : r.reason})`);
  const registered = new Set(files.map(f => f.entry.public));
  const named = r.value.stdout.split('\0').filter(Boolean).map(entry => entry.slice(entry.indexOf('\t') + 1));
  return ok(named.filter(p => PUBLISHED_PLACE.test(p) && !registered.has(p)).sort());
}

/** The line about one registered file that the commit does not hold as registered, or null. */
function mismatch(entry, blob) {
  if (blob === undefined) return `${entry.public} is missing`;
  if (!blob.regular) return `${entry.public} is not a regular file`;
  return blob.sha256 === entry.sha256 ? null : `${entry.public} differs from the registered bytes`;
}

/** The lines of the differences between the registry and one commit: `ok([line])` (empty when they are equal) | a refusal. */
async function differences({ repo, sha, files }) {
  const blobs = await pathBlobs({ repo, commit: sha, paths: files.map(f => f.entry.public) });
  if (!blobs.ok) return blobs;
  const wrong = files.map(({ entry }) => mismatch(entry, blobs.value.get(entry.public))).filter(line => line !== null);
  const extra = await extraPaths({ repo, sha, files });
  return extra.ok ? ok([...wrong, ...extra.value.map(p => `${p} is not registered`)]) : extra;
}

/** `ok({ repo, sha })` of the candidate, or a refusal. */
async function candidateOf(values) {
  const root = await repoRootOf(values['candidate-repo']);
  if (!root.ok) return fail(`the candidate repository ${root.reason}`);
  const sha = await resolveCommit(root.value, values.candidate);
  return sha.ok ? ok({ repo: root.value, sha: sha.value }) : fail(`the candidate ${values.candidate} is not a commit of ${values['candidate-repo']}`);
}

/** `ok(read)` of the registry at `origin/main` of the bench; no registry is a refusal here (there is nothing to check). */
async function registryRead(io) {
  const read = await readPublished({ repo: io.repoRoot ?? REPO, ...refOption(io) });
  if (!read.ok) return read;
  return read.value.kind === 'none' ? fail('there is no registry at origin/main of the bench repository: there is nothing to check') : read;
}

/** The registry of the bench at `origin/main`, verified against the private copies: `ok({ read, verified })` | a refusal. */
async function verifiedRegistry(io) {
  const explore = (io.exploreFn ?? loadExplore)();
  if (!explore.ok) return explore;
  const read = await registryRead(io);
  if (!read.ok) return read;
  const verified = verifyPublished({ registry: read.value.registry, home: io.home, explore: explore.value, frozenFile: io.frozenFile ?? FROZEN_FILE });
  return verified.ok ? ok({ read: read.value, verified: verified.value }) : verified;
}

const halfPair = values => (values.candidate === undefined) !== (values['candidate-repo'] === undefined);

/** `ok([line])`: the differences between the registered files and the candidate named by the options, or a refusal. */
async function candidateDifferences(values, files) {
  const candidate = await candidateOf(values);
  return candidate.ok ? differences({ ...candidate.value, files }) : candidate;
}

const summaryOf = (lines, count) => (lines.length === 0 ? `the candidate holds exactly the ${count} registered file(s), byte for byte` : `${lines.length} difference(s) between the registry and the candidate`);

/** The candidate half of the check: the lines of the differences, then one summary line; exit 0 when there are none, else 5. */
async function checkCandidate(values, io, { read, verified }) {
  const found = await candidateDifferences(values, verified.files);
  if (!found.ok) return refused(io, found.reason);
  for (const line of [...found.value, summaryOf(found.value, read.count)]) io.say(`published-check: ${line}`);
  return found.value.length === 0 ? EXIT.done : EXIT.failed;
}

/** `published-check [--candidate-repo <path> --candidate <commit>]`: see the header. */
export async function cmdPublishedCheck(values, io) {
  if (halfPair(values)) return refused(io, 'give --candidate-repo <path> and --candidate <commit> together');
  const registry = await verifiedRegistry(io);
  if (!registry.ok) return refused(io, registry.reason);
  const { read } = registry.value;
  io.say(`published-check: registry ${read.sha12} at origin/main ${read.commit12}: ${read.count} file(s) equal their private copies`);
  return values.candidate === undefined ? EXIT.done : checkCandidate(values, io, registry.value);
}
