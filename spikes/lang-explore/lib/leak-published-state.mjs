// The published registry in ONE run of `leakcheck` (plan §6.1, §6.4): after the material is built and the registry verified against the private copies, which entries are in force for which part (P17), the view of the material each
// part scans (`materialFor`), the id list of the public notes, and the report line. Counts only, never a text, a hash of a line or an id.
import { ok } from '../../minigit-bench/lib/result.mjs';
import { generalForce, heldAt } from './leak-published-force.mjs';
import { readPublished, refOption, registryProgress } from './leak-published-read.mjs';
import { verifyPublished } from './leak-published-verify.mjs';
import { idsFor, materialFor } from './leak-published-view.mjs';

const pick = (files, numbers) => files.filter(f => numbers.has(f.entry.n));
const listOf = counts => (Object.keys(counts).length === 0 ? 'none' : Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)).map(([task, n]) => `task ${task}: ${n}`).join(', '));

/** Where the general question was asked, as the line says it. */
const whereOf = ({ setup, commit12 }) => (setup.task === null ? 'no task repository' : (commit12 ?? 'not resolved'));

/** The report line of the run (stdout, once): the registry, what is in force, what that made public. `candidateHeld` is null when the run has no candidate. */
function lineOf({ published, setup, general, candidateHeld, views, ids }) {
  const { sha12, count } = published.read;
  const dropped = (views.candidate ?? views.general).published?.dropped ?? {};
  const held = candidateHeld === null ? '' : `; the candidate holds ${candidateHeld.size} of ${count} registered file(s) byte for byte`;
  return `leakcheck [published registry ${sha12}] ${count} file(s) verified; in force: ${general.held.size} of ${count} at the task repository's origin/main ${whereOf({ setup, commit12: general.commit12 })}; code lines that are public and no needle: ${listOf(dropped)}; ids that are public: ${listOf(ids.counts)}${held}`;
}

/** The general question: the entries the task repository's `origin/main` holds, or nothing in force when the run has no task repository. */
const generalOf = ({ setup, files, io }) => (setup.task === null ? Promise.resolve(ok({ commit12: null, held: new Set() })) : generalForce({ repo: setup.task.root, files, limits: io.gitLimits }));

/** What the candidate itself holds (`null` for a run with no candidate). */
const candidateOf = ({ setup, files, io }) => (setup.candidate === null ? Promise.resolve(ok(null)) : heldAt({ repo: setup.candidate.root, commit: setup.candidate.sha, files, limits: io.gitLimits }));

/** `ok({ general, candidateHeld })`: what the task repository's `origin/main` holds and what the candidate holds (null without a candidate) | a refusal. */
async function forceOf({ setup, files, io }) {
  const general = await generalOf({ setup, files, io });
  if (!general.ok) return general;
  const candidateHeld = await candidateOf({ setup, files, io });
  return candidateHeld.ok ? ok({ general: general.value, candidateHeld: candidateHeld.value }) : candidateHeld;
}

/** The two views: the general one, and the candidate's (the general entries and those the candidate holds; null without a candidate). */
const viewsOf = (material, files, { general, candidateHeld }) => ({
  general: materialFor(material, pick(files, general.held)),
  candidate: candidateHeld === null ? null : materialFor(material, pick(files, new Set([...general.held, ...candidateHeld]))),
});

/**
 * The state of the registry for this run: `ok({ none: true })` when no registry was read, else `ok({ none: false, views: { general, candidate }, ids, line })` | a refusal (a git failure while the public blobs were read).
 * `value` is `openedMaterial`'s value (with `published: { read, verified }`), `setup` the repositories of the run (`leak-repos-setup.mjs`). `views.general` is the material of the bench half and of the task repository's half,
 * `views.candidate` the candidate's (the general entries and those the candidate holds); `ids` is `{ ids, counts }` of the public notes.
 */
export async function publishedState({ value, setup, io }) {
  const { published } = value;
  if (published.read.kind === 'none') return ok({ none: true });
  const { files } = published.verified;
  const force = await forceOf({ setup, files, io });
  if (!force.ok) return force;
  const { general, candidateHeld } = force.value;
  const inForce = pick(files, general.held);
  const views = viewsOf(value.material, files, force.value);
  const ids = idsFor(value.idsByTask, inForce);
  return ok({ none: false, views, ids, line: lineOf({ published, setup, general, candidateHeld, views, ids }) });
}

/** The value `openedMaterial` gave, as a part scans it: the material of the part's view (`'general'` or `'candidate'`); the bench half also gets the id list of the public notes, the full list staying as `gateIds`. */
export function valueFor(value, state, part) {
  if (state.none) return value;
  const material = state.views[part] ?? state.views.general;
  return part === 'general' ? { ...value, material, ids: state.ids.ids, gateIds: value.ids } : { ...value, material };
}

/**
 * The registry of this run, read at `origin/main` of the bench repository (`io.publicRef` is the test seam) and verified against the private copies: `ok({ read })` when there is none, `ok({ read, verified })` when there is one | a refusal.
 * The progress line says which, always. It runs before anything is built, so a registry that is wrong scans nothing.
 */
export async function openPublished({ repoRoot, io, explore, progress }) {
  const read = await readPublished({ repo: repoRoot, ...refOption(io) });
  if (!read.ok) return read;
  progress(registryProgress(read.value));
  if (read.value.kind === 'none') return ok({ read: read.value });
  const verified = verifyPublished({ registry: read.value.registry, home: io.home, explore, frozenFile: io.frozenFile });
  return verified.ok ? ok({ read: read.value, verified: verified.value }) : verified;
}
