// The fingerprints an artefact names (F3.S2, PR 7; stories document section 3, condition 2): `{ path, sha256 }` of every file a tool read. A folder stands for the regular files under it; a link is never followed and never named
// as a file (a link a tool did not read is no read). The tag's files are fingerprinted from the bytes git gave.
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { linkOnWay } from '../../../spikes/lang-explore/lib/safe-place.mjs';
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

/** Every link at or under `rel` (a file or a folder, from `root`; nothing is followed): the first one's path from `root`, or null. */
function linkUnder({ root, rel }) {
  const stat = lstatOf(path.join(root, rel));
  if (stat?.isSymbolicLink()) return rel;
  if (!stat?.isDirectory()) return null;
  return readdirSync(path.join(root, rel)).sort().map(name => linkUnder({ root, rel: path.join(rel, name) })).find(found => found !== null) ?? null;
}

/**
 * The sentence refusing the inputs of a tool that are, or lie behind, a link, or null (a tool reads no file through a link, so the fingerprints of an artefact always cover what was read). `rels` are files or folders from `root`; the folders
 * on the way below `root` are looked at too, `root` itself is not (it is where the operator put the series).
 */
export function linkProblem({ root, rels }) {
  const way = linkOnWay({ root, folders: rels.map(rel => path.posix.dirname(rel.split(path.sep).join('/'))) });
  const found = way === null ? rels.map(rel => linkUnder({ root, rel })).find(link => link !== null) : path.relative(root, way);
  return found === undefined || found === null ? null : `${found.split(path.sep).join('/')} is a link: a tool reads no file through a link`;
}
