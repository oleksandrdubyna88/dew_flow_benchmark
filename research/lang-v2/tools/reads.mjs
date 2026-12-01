// The fingerprints an artefact names (F3.S2, PR 7; stories document section 3, condition 2): `{ path, sha256 }` of every file a tool read. A folder stands for the regular files under it; a link is never followed and never named
// as a file (a link a tool did not read is no read). The tag's files are fingerprinted from the bytes git gave.
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { sha256Of } from './boundary.mjs';

const lstatOf = file => { try { return lstatSync(file); } catch { return undefined; } };

/** The regular files under `rel` (a file itself or a folder), as paths from `root`. */
function filesUnder({ root, rel }) {
  const stat = lstatOf(path.join(root, rel));
  if (stat?.isFile()) return [rel];
  if (!stat?.isDirectory()) return [];
  return readdirSync(path.join(root, rel)).sort().flatMap(name => filesUnder({ root, rel: path.join(rel, name) }));
}

/** `[{ path, sha256 }]` of the files `rels` name under `root` (`path` is from `root`, with `/`), in a stable order. */
export const fingerprintsOf = ({ root, rels }) => [...new Set(rels.flatMap(rel => filesUnder({ root, rel })))].sort().map(rel => ({ path: rel.split(path.sep).join('/'), sha256: sha256Of(readFileSync(path.join(root, rel))) }));

/** `{ path, sha256 }` of a text read from the tag (`tag:<path>`). */
export const fingerprintOfTagText = ({ file, bytes }) => ({ path: `tag:${file}`, sha256: sha256Of(bytes) });
