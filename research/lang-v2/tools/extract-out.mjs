// Where the data file may be written (F3.S3, PR 13, the coai code gate, finding 13): the extraction reads the series and never writes into it. The destination is resolved BEFORE anything is read: the real path of its nearest existing folder (a link on
// the way is followed here, so a link into the series is seen), then the rest of the name; a destination that is the series folder or lies inside it, by its real path, is a refusal. The file is then written at the resolved path.
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';

/** The real path of `target` when it exists, else the real path of its nearest existing ancestor with the missing names put back. */
function realOf(target) {
  const absolute = path.resolve(target);
  try { return realpathSync(absolute); } catch {
    const parent = path.dirname(absolute);
    return parent === absolute ? absolute : path.join(realOf(parent), path.basename(absolute));
  }
}

const inside = ({ folder, file }) => file === folder || file.startsWith(`${folder}${path.sep}`);

/** `ok(resolved out path)` | `fail`: the destination may not be the series folder or lie inside it, by real path (links followed). */
export function outPlace({ series, out }) {
  const [folder, file] = [realOf(series), realOf(out)];
  return inside({ folder, file }) ? fail(`the output ${out} is inside the series folder ${series}${file === path.resolve(out) ? '' : ' (by its real path)'}: the extraction writes nothing into a series`) : ok(file);
}
