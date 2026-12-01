// The amendable inputs, read IN FORCE (F3.S2, PR 7 review): `quiet.json`, `package-flags.json` and `crosscheck-policy.json` (and the two cap fields of `explore.json`, which `explore-caps.mjs` takes from here and nothing else of that file) may change after the tag by one dated line each, and `stage-sync` carries that to the
// series' branch; the tool reads them in the checkout it runs in (the series' branch head, whose blob equals origin/main's under the guard), never at the tag, and the artefact names that source (`checkout:<path>`). The rules and every other
// registered file are read at the tag. A link is refused before it is read.
import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { sha256Of } from './boundary.mjs';

/** One file of the checkout: `ok({ file, bytes, json })` | `fail` naming it (absent, a link, or not JSON). */
export function readInForce({ root, file }) {
  const full = path.join(root, file);
  try {
    if (lstatSync(full).isSymbolicLink()) return fail(`${file} is a link in the checkout: a tool reads no file through a link`);
    const bytes = readFileSync(full);
    return ok({ file, bytes, json: JSON.parse(bytes.toString('utf8')) });
  } catch (e) {
    return fail(`${file} cannot be read in the checkout ${root} (${e.message}): an amendable input is read in force there`);
  }
}

/** The fingerprint of a file read in force. */
export const fingerprintInForce = ({ file, bytes }) => ({ path: `checkout:${file}`, sha256: sha256Of(bytes) });
