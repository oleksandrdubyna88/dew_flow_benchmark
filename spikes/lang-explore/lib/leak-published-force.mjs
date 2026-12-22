// "In force" (plan P17, the second lock): a verified entry exempts something only where its bytes are PUBLIC. GENERAL: the task repository's own `origin/main` holds the entry's `public` path, as a regular file, with the registered
// sha256; asked in every run that has a task repository. A CANDIDATE: also the entries whose `public` path the candidate commit itself holds so; a candidate scanned alone has only these. An entry that is not in force exempts nothing
// and is counted, which is not a refusal. The ref of the general question is a constant: no option names it (`--task-base` does not), so a local branch cannot switch an entry on. A ref that does not resolve puts nothing in force
// and the line says so; a git failure while the public blobs are read is a refusal. Counts and numbers only.
import { ok } from '../../minigit-bench/lib/result.mjs';
import { resolveCommit } from './leak-git.mjs';
import { DEFAULT_LIMITS, pathBlobs } from './leak-git-read.mjs';

export const TASK_PUBLIC_REF = 'origin/main';

/** `ok(Set(entry number))` of the verified `files` whose public path `commit` of `repo` holds as a regular file with the registered sha256; a git failure is a refusal. */
export async function heldAt({ repo, commit, files, limits = DEFAULT_LIMITS }) {
  const blobs = await pathBlobs({ repo, commit, paths: files.map(f => f.entry.public), limits });
  if (!blobs.ok) return blobs;
  const same = f => { const blob = blobs.value.get(f.entry.public); return blob !== undefined && blob.regular && blob.sha256 === f.entry.sha256; };
  return ok(new Set(files.filter(same).map(f => f.entry.n)));
}

/** The entries in force GENERALLY: `ok({ commit12, held })` (`commit12` is null when the task repository's `origin/main` does not resolve: nothing in force) | a refusal. */
export async function generalForce({ repo, files, limits }) {
  const base = await resolveCommit(repo, TASK_PUBLIC_REF);
  if (!base.ok) return ok({ commit12: null, held: new Set() });
  const held = await heldAt({ repo, commit: base.value, files, limits });
  return held.ok ? ok({ commit12: base.value.slice(0, 12), held: held.value }) : held;
}
