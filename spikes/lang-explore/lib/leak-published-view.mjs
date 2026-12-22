// What a scanned part of the run sees of the private material once a published file is in force for it (plan §6.1 to §6.3). The material is built ONCE with every needle; each part (the bench half, the task repository's half, a
// candidate) gets its own view, made here from the entries in force FOR THAT PART. `materialFor` is the ONE place that asks the registry's line sets (a test keeps it so), and it filters code needles only: a code needle is dropped
// when its text is a line of a reference file in force (P6, whatever file the needle came from); every case tier, every case needle and every note shingle stays exactly as built (P7, P8). A case line that a code needle hid at
// the build (same text, the code needle came first) comes back as the code needle's `twin`. The `file` tier's hashes of the files in force are left out. `idsFor` is the id list of the public notes: the ids a trap table in force names
// leave it (P9); the gate records keep the full list (P10). Counts only, never a text.
import { codeByKey } from './leak-lines.mjs';
import { buildSubstringIndex } from './leak-substring.mjs';

const isReference = f => f.entry.kind === 'reference';

/** The needles that stay and the count of the code needles dropped, per task: `{ needles, dropped }`. A dropped code needle with a case twin leaves that twin behind. */
function narrowed(substrings, lines) {
  const dropped = {};
  const needles = substrings.flatMap(n => {
    if (n.kind !== 'code' || !lines.has(n.text)) return [n];
    dropped[n.task] = (dropped[n.task] ?? 0) + 1;
    return n.twin === undefined ? [] : [n.twin];
  });
  return { needles, dropped };
}

/** The file hashes without those of the files in force (a published file is no `file` finding). */
function withoutHashes(fileHashes, hashes) {
  const left = new Map(fileHashes);
  for (const h of hashes) left.delete(h);
  return left;
}

/**
 * The material as a part with `forced` (the verified entries in force for it) sees it. With no reference in force it is the material itself. Else a new material: the substring needles, their index and the code keys are built again from
 * the needles that stay (the case tiers' indexes are shared and never rebuilt), the hashes of the files in force are gone, and `published: { dropped }` counts, per task, the code needles that a published file holds.
 */
export function materialFor(material, forced) {
  const refs = forced.filter(isReference);
  if (refs.length === 0) return material;
  const { needles, dropped } = narrowed(material.substrings, new Set(refs.flatMap(f => [...f.registeredLines])));
  return {
    ...material,
    substrings: needles,
    substringIndex: buildSubstringIndex(needles),
    codeByKey: codeByKey(needles.filter(n => n.kind === 'code'), material.hash),
    fileHashes: withoutHashes(material.fileHashes, refs.map(f => f.entry.sha256)),
    published: { dropped },
  };
}

/** The ids of the public notes: `{ ids, counts }`. `idsByTask` is `{ task: [ids] }` (every id of the task); a task whose trap table is in `forced` loses the ids the table names (`counts`: how many per task); the others keep all. */
export function idsFor(idsByTask, forced) {
  const named = new Map(forced.filter(f => f.entry.kind === 'trap-table').map(f => [f.task, new Set(f.ids)]));
  const counts = {};
  const kept = Object.entries(idsByTask).flatMap(([task, ids]) => {
    const hidden = named.get(task);
    const stays = hidden === undefined ? ids : ids.filter(id => !hidden.has(id));
    if (hidden !== undefined) counts[task] = ids.length - stays.length;
    return stays;
  });
  return { ids: [...new Set(kept)], counts };
}
