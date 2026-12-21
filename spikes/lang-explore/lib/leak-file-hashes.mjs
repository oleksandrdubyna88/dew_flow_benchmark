// The `file` tier's material (plan §6.2, P13): the sha256 of the bytes of every private code file the code needles come from (the references, the mutants, the oracle files, the generator), so that a haystack file whose bytes ARE one
// of them is a finding even when every line of it was dropped from the needles because a published file holds it (a witness whose defect is a removed line has no needle of its own then). Counts and names only: a hash and the
// (task, source) it came from; never a line. An empty file is skipped. Pure but for the reads.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/** The sha256 of a text read as latin1: the bytes of the file it came from. */
export const hashOfLatin1 = text => createHash('sha256').update(text, 'latin1').digest('hex');

/** `[[sha256, { task, source }]]` of the files of one task (its non-empty files). */
const entriesOfTask = ({ id, heldout }, codeFileList) => codeFileList({ root: heldout.dir, refsDir: heldout.refsDir })
  .map(({ base, rel, source }) => ({ text: readFileSync(path.join(base, rel), 'latin1'), source }))
  .filter(({ text }) => text.length > 0)
  .map(({ text, source }) => [hashOfLatin1(text), { task: id, source }]);

/** `Map(sha256 -> [{ task, source }])` of every private code file of the tasks (`[{ id, heldout: { dir, refsDir } }]`), the files being `codeFileList`'s (`leak-material.mjs`, passed in: the one list the needles come from); a file with no bytes has no entry. Built whole, nothing changed in place. */
export function fileHashesOf(tasks, codeFileList) {
  const grouped = Map.groupBy(tasks.flatMap(task => entriesOfTask(task, codeFileList)), ([hash]) => hash);
  return new Map([...grouped].map(([hash, entries]) => [hash, entries.map(([, where]) => where)]));
}
