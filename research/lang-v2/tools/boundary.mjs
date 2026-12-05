// The boundary every tool outside the harness identity keeps (F3.S2, PR 7; stories document section 3, conditions 2 and 3), built once for PRs 7, 12 and 13:
//   - `HARNESS_IMPORTS`: per tool, the harness files it imports (the whole transitive list; a test holds it equal to the real imports), and `importsProblem`, which refuses when one of them at the tool's checkout is not the blob of the tag's commit, or, once a harness fix is accepted, of the commit the newest dated `instrument | harness:` line names (PR 7b);
//   - `artefactHead`: what every artefact starts with (the tool's name and the blob ids of its own files, the tag, the rule file's sha256 and the fingerprints of everything the tool read);
//   - `writeDerived`: the ONE writer. It writes only under `<series>/derived/` and the two adjudication folders, refuses a link anywhere on the way and checks the real destination.
// A tool imports harness files and never changes one; the harness never imports a tool.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { finished, git } from '../../../spikes/lang-explore/lib/leak-git.mjs';
import { publishOnce } from '../../../spikes/lang-explore/lib/publish-once.mjs';
import { linkOnWay, placeFile } from '../../../spikes/lang-explore/lib/safe-place.mjs';
import { acceptedCommit } from '../../../spikes/lang-explore/lib/stage-accept.mjs';
import { STAGE_HARNESS_LISTS } from '../../../spikes/lang-explore/lib/stage-lists.mjs';
import { harnessIdentity } from '../../../spikes/minigit-bench/lib/prereg-guard.mjs';
import { parseStageAmendments } from '../../../spikes/lang-explore/lib/stage-amendments.mjs';
import { HARNESS_IMPORTS, TOOL_FILES } from './harness-imports.mjs';

export { HARNESS_IMPORTS, TOOL_FILES };

/** The checkout the tools run from: the harness files they import and their own files are read here (the tag's objects are read from `repo`, the same checkout unless a test says otherwise). */
export const TOOL_ROOT = path.resolve(fileURLToPath(new URL('../../..', import.meta.url)));

/** The folders of a series a tool may write under (the adjudication tool's two are PR 12's). */
export const WRITABLE_FOLDERS = Object.freeze(['derived', 'adjudication-packets', 'adjudication']);

export const sha256Of = bytes => createHash('sha256').update(bytes).digest('hex');

/** The blob id git gives these bytes (`sha1("blob <length>\0" + bytes)`). */
export const blobIdOf = bytes => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');

const readOrNull = file => { try { return readFileSync(file); } catch { return null; } };

/** The blob ids of `files` at the tag's commit: `ok(Map(file -> id))` | `fail`. One `ls-tree` for all of them. */
async function tagBlobs({ repo, tag, files }) {
  const r = await git(repo, ['ls-tree', '-z', tag, '--', ...files]);
  if (!finished(r)) return fail(`the files of the tool cannot be read at the tag ${tag} of ${repo}`);
  const entries = r.value.stdout.split('\0').filter(Boolean).map(line => /^\d+ blob ([0-9a-f]+)\t(.*)$/.exec(line)).filter(Boolean);
  return ok(new Map(entries.map(m => [m[2], m[1]])));
}

const idOfFile = (root, file) => { const bytes = readOrNull(path.join(root, file)); return bytes === null ? null : blobIdOf(bytes); };

const notTagBlob = ({ blobs, root }) => file => blobs.get(file) === undefined || blobs.get(file) !== idOfFile(root, file);

const movedSentence = ({ moved, base }) => (moved.length === 0 ? null : `${moved.length} harness file(s) the tool imports are not the blob of ${base.label}: ${moved.join(', ')}; the tool runs from a checkout whose harness is the registered one`);

const newest = lines => lines.reduce((kept, line) => (line.date >= kept.date ? line : kept));

/**
 * What a tool's harness imports are compared with (F3 §6 step P item 6, PR 7b): the tag's commit, or, once a harness fix is accepted, the commit that the NEWEST dated `instrument | harness:<12 hex>` line of the amendments `text`
 * names (its reason's `commit:<40 hex>`, read by the harness's own `acceptedCommit`, the reader `stage-sync --accept-harness` uses; a tie of dates takes the later line), and only when that commit's harness identity is the line's 12 hex. `text` undefined is the tag. -> `ok({ ref, label })` | `fail`.
 */
export async function importsBase({ text, tag, repo }) {
  const harness = text === undefined ? [] : parseStageAmendments(text).v1.instrument.filter(line => line.identity !== undefined);
  if (harness.length === 0) return ok({ ref: tag, label: `the tag ${tag}` });
  const line = newest(harness);
  const named = acceptedCommit({ text, hex: line.identity });
  return named.ok ? boundBase({ repo, line, commit: named.value }) : named;
}

/** The named commit as the base, only when its harness identity is the line's 12 hex (the check `stage-sync --accept-harness` makes): the line, the commit and the harness bytes agree. -> `ok({ ref, label })` | `fail`. */
async function boundBase({ repo, line, commit }) {
  const identity = await harnessIdentity(repo, STAGE_HARNESS_LISTS, commit);
  if (!identity.ok) return fail(`the harness of commit ${commit.slice(0, 12)}, named by the dated line of ${line.date}, cannot be read in ${repo}: ${identity.reason}`);
  const held = identity.value.slice(0, 12);
  if (held !== line.identity) return fail(`the dated line of ${line.date} names harness:${line.identity}, but commit ${commit.slice(0, 12)} holds the harness ${held}: the line, the commit and the harness bytes must agree, as stage-sync --accept-harness checks`);
  return ok({ ref: commit, label: `commit ${commit.slice(0, 12)}, the harness the dated line of ${line.date} accepted (harness:${line.identity})` });
}

/** The sentence refusing the harness files at `root` that are not the blobs of the base (`importsBase`: the tag, or the accepted commit when `text` holds a harness line), or null. `files` default to the tool's declared list. */
export async function importsProblem({ tool, root = TOOL_ROOT, repo = root, tag, text, files = HARNESS_IMPORTS[tool] }) {
  if (files === undefined) return `the tool ${tool} declares no harness imports: its boundary is not known`;
  const base = await importsBase({ text, tag, repo });
  if (!base.ok) return `the harness the tool imports cannot be checked: ${base.reason}`;
  const blobs = await tagBlobs({ repo, tag: base.value.ref, files });
  return blobs.ok ? movedSentence({ moved: files.filter(notTagBlob({ blobs: blobs.value, root })), base: base.value }) : blobs.reason;
}

/** What every artefact starts with. `files` is the tool's own files at `root`; `rules` is `{ file, sha256 }`; `reads` is `[{ path, sha256 }]` of everything the tool read. */
export function artefactHead({ tool, root = TOOL_ROOT, tag, tagCommit, rules, reads }) {
  const own = (TOOL_FILES[tool] ?? []).map(file => [file, idOfFile(root, file)]);
  return { tool: { name: tool, files: Object.fromEntries(own) }, tag: { name: tag, commit: tagCommit }, rules, reads };
}

/**
 * The sentence refusing paths of the checkout that differ from the tag's commit, or null: a tracked file changed or removed, or a file the tag does not hold under a folder (`paths` are files or folders from `root`). A tool reads a fixture
 * or a registered input in the checkout only when this holds, so the checkout's bytes are the tag's.
 */
export async function treeProblem({ root, tag, paths }) {
  const [changed, extra] = [await git(root, ['diff', '--quiet', tag, '--', ...paths]), await git(root, ['ls-files', '--others', '--exclude-standard', '--', ...paths])];
  if (!finished(changed)) return `${paths.join(', ')} differ from the tag ${tag} in ${root}: the tool reads the registered bytes only`;
  return finished(extra) && extra.value.stdout.trim() === '' ? null : `${paths.join(', ')} hold files the tag ${tag} does not: the tool reads the registered bytes only`;
}

// ---- the one writer -----------------------------------------------------------------------------------------------------------

const cleanPart = p => !['', '.', '..'].includes(p);

const insideWritable = rel => {
  const parts = rel.split('/');
  return parts.length >= 2 && WRITABLE_FOLDERS.includes(parts[0]) && parts.every(cleanPart);
};

const outsideSentence = rel => `${rel} is outside ${WRITABLE_FOLDERS.map(f => `<series>/${f}/`).join(' and ')}: a tool writes nowhere else`;

/** The sentence refusing `rel` as a place to write, or null: it is a relative path with `/`, inside one of the folders a tool writes, with no link on the way and not itself a link. */
const isOutside = rel => typeof rel !== 'string' || !insideWritable(rel) || path.isAbsolute(rel);

function wayProblem({ series, rel }) {
  if (isOutside(rel)) return outsideSentence(rel);
  const link = linkOnWay({ root: series, folders: [path.posix.dirname(rel)] });
  return link === null ? targetLinkProblem(path.join(series, rel)) : `${link} is a link on the way to ${rel}: nothing is written through a link`;
}

const targetLinkProblem = target => (lstatOf(target)?.isSymbolicLink() ? `${target} is a link: nothing is written through a link` : null);

const lstatOf = file => { try { return lstatSync(file); } catch { return undefined; } };

/** The real path of the deepest folder of `target` that exists. */
function deepestReal(target) {
  const here = path.dirname(target);
  try { return realpathSync(here); } catch { return here === target ? here : deepestReal(here); }
}

/** The sentence refusing a destination whose real place is outside the series' own folder, or null (the real destination is checked, not the spelling). */
function destinationProblem({ series, rel }) {
  const real = deepestReal(path.join(series, rel));
  const root = realpathSync(series);
  return real === root || real.startsWith(`${root}${path.sep}`) ? null : `${rel} would be written to ${real}, outside the series folder ${root}`;
}

/** Publish `text` once at `target`: a second publish of the same bytes is the same file, other bytes at that name are a refusal (the immutable copy is never overwritten). */
function publishCopy({ target, text }) {
  try {
    publishOnce({ file: target, text });
    return ok(target);
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    return readFileSync(target, 'utf8') === text ? ok(target) : fail(`${target} exists with other bytes: an immutable copy is never overwritten`);
  }
}

/**
 * The one writer of a tool: `rel` is a path from `series` with `/`. With `once` the file is published whole and never replaced (an immutable copy); without it, the file is written beside itself and moved over (`derived/pilot-verdicts.json`).
 * -> `ok(path)` | `fail(sentence)`. A link on the way, in the target, or a real destination outside the series refuses before anything is made.
 */
export function writeDerived({ series, rel, text, once = false }) {
  const problem = wayProblem({ series, rel }) ?? destinationProblem({ series, rel });
  if (problem !== null) return fail(problem);
  return once ? publishCopy({ target: path.join(series, rel), text }) : placeFile({ root: series, rel, text });
}
