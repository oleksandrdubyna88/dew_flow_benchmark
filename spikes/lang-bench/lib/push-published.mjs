// The registry of published material, as the push check uses it (plan todo/PLAN_lang_comparison_v2_publication.md §7.2, P16). The registry file is the one `spikes/lang-explore/inputs/published.json`; the ONE parser is
// `leak-published.mjs` of the explore spike (the same one `leakcheck` calls). Here: read the text at the published ref of the bench repository, one batch read like the public plans (`push-public.mjs`), a file absent at the ref means
// "no registry", anything else fails closed; and apply what the parsed registry says to the findings of one blob. An exemption acts only on the registered bytes at the registered path, and `secrets` is never dropped.
import { createHash } from 'node:crypto';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { PUBLISHED_PATH } from './published-registry.mjs';
import { runBatchCatFile } from './push-git.mjs';
import { PUBLIC_REF } from './push-public.mjs';

/** The one check a registry can never exempt, whatever the file says. */
export const NEVER_EXEMPT = 'secrets';

const closed = (ref, repo, reason) => fail(`the published registry ${PUBLISHED_PATH} cannot be read at ${ref} of ${repo}: ${reason}; the check does not run without it`, { kind: 'env' });

/** ok(text) of the registry at `ref`, ok(null) when the file is absent at a ref that resolves; a ref that does not resolve, or a read that fails, is an `env` fail. */
export async function readRegistryText({ repo, ref = PUBLIC_REF }) {
  const [head, file] = [`${ref}^{commit}`, `${ref}:${PUBLISHED_PATH}`];
  const read = await runBatchCatFile(repo, [head, file]);
  if (!read.ok) return closed(ref, repo, read.reason);
  if (read.missing.includes(head)) return closed(ref, repo, 'the ref does not resolve to a commit');
  return ok(read.missing.includes(file) ? null : read.value.get(file).toString('utf8'));
}

/** Map(public path -> { sha256, pushExempt }) of a parsed registry's entries (the entries that list no word are kept: they are still registered). */
export const exemptionsOf = files => new Map(files.map(f => [f.public, Object.freeze({ sha256: f.sha256, pushExempt: f.pushExempt })]));

const sha256Of = bytes => createHash('sha256').update(bytes).digest('hex');

const matches = (entry, bytes) => entry !== undefined && bytes !== undefined && sha256Of(bytes) === entry.sha256;

/** The checks that are exempt for this blob at this path: those the entry of the exact path lists, only when the blob's sha256 is the registered one. */
export function exemptChecks(published, path, bytes) {
  const entry = published?.get(path);
  return matches(entry, bytes) ? new Set(entry.pushExempt.filter(check => check !== NEVER_EXEMPT)) : new Set();
}

/** Findings of one blob marked `byDecision: true` where its check is exempt (they stay in the list so that they can be counted, and are removed before the report). */
export const markExempt = (findings, exempt) => (exempt.size === 0 ? findings : findings.map(f => (exempt.has(f.check) ? { ...f, byDecision: true } : f)));

/** `{ findings, files }`: how many findings and how many distinct files a list of marked findings holds. */
export const countExempt = marked => ({ findings: marked.length, files: new Set(marked.map(f => f.path)).size });
