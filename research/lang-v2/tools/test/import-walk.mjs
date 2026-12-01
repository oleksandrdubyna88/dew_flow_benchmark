// The static import walk the boundary's tests use (F3.S2, PR 7; condition 3): the files a module reaches through `import ... from`, `export ... from`, a bare `import '...'` and `import('...')` with a literal. Only relative
// specifiers are followed (a `node:` module or a package is no harness file). The scan reads source text; it is the same walk for the declared lists and for the scan that no spike imports a tool.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { STAGE_HARNESS_DIRS, STAGE_HARNESS_TOP_DIRS } from '../../../../spikes/lang-explore/lib/stage-lists.mjs';

const SPECIFIER = /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

/** The relative specifiers of a source text. */
export const specifiersOf = text => [...text.matchAll(SPECIFIER)].map(m => m[1] ?? m[2] ?? m[3]).filter(s => s.startsWith('.'));

/** The repository-relative paths (`/`) a file imports. `file` is from `root`. */
export const importsOf = ({ root, file }) => specifiersOf(readFileSync(path.join(root, file), 'utf8')).map(s => path.posix.normalize(path.posix.join(path.posix.dirname(file), s)));

/** The sorted transitive closure of `entries` (files from `root`), the entries included. */
export function closureOf({ root, entries }) {
  const walk = (seen, file) => (seen.has(file) ? seen : importsOf({ root, file }).reduce(walk, new Set([...seen, file])));
  return [...entries.reduce(walk, new Set())].sort();
}

/** Is the path a file of the Stage 1 harness identity (`STAGE_HARNESS_DIRS`, and the top-level files of `STAGE_HARNESS_TOP_DIRS`)? */
export const isHarnessFile = file => STAGE_HARNESS_DIRS.some(dir => file.startsWith(`${dir}/`)) || STAGE_HARNESS_TOP_DIRS.some(dir => path.posix.dirname(file) === dir.replace(/\/$/, ''));
