// How the packets reach the disk (F3.S3, PR 12; plan gate rounds 1 and 2, findings 1 and r2-0). `packets` refuses when anything of an earlier run is there, in any form (the folder, the one fixed staging folder, the map): a run that was killed leaves a part of
// them and the sentence tells the operator to move it aside (the tool deletes nothing). The packets and the mask list are written into the staging folder `adjudication/packets-staging/`, the folder is renamed to `adjudication-packets/` when whole, and
// `adjudication/map.json` is written LAST: it is the mark that the packets are complete. Every file goes through the writer the caller gives (`writeDerived`, `once: true`). Errors are values.
import { renameSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { FORMAT, MAP_FILE, MASKS_FILE, PACKETS_DIR, STAGING_DIR, existsAtAll, jsonText } from './adjudicate-state.mjs';

const LEFTOVERS = Object.freeze([PACKETS_DIR, STAGING_DIR, MAP_FILE]);

/** The sentence refusing `packets` because something of an earlier run is there, or null. */
export function leftoverProblem(series) {
  const present = LEFTOVERS.filter(rel => existsAtAll({ series, rel }));
  return present.length === 0 ? null : `${present.map(rel => `<series>/${rel}`).join(', ')} exists already: packets are made once, because a second set would have other blind ids; a partial folder is what a killed run leaves, so move it aside (the tool deletes nothing) and run packets again`;
}

/** Write each `[rel, text]` once, in order: `ok(true)` | the first `fail`. */
function writeAll({ series, files, write }) {
  for (const [rel, text] of files) {
    const written = write({ series, rel, text, once: true });
    if (!written.ok) return written;
  }
  return ok(true);
}

/** The files of the staging folder: each packet, and the mask list (names and replacements, never the patterns). */
const stagedFiles = ({ built, maskList }) => [...built.packets.map(p => [`${STAGING_DIR}/${p.blindId}.json`, jsonText(p)]), [`${STAGING_DIR}/${MASKS_FILE}`, jsonText({ format: FORMAT, masks: maskList })]];

/** Stage the packets, rename the folder, write the map last: `ok(true)` | `fail`. */
export function publishPackets({ series, built, maskList, write }) {
  const staged = writeAll({ series, files: stagedFiles({ built, maskList }), write });
  if (!staged.ok) return staged;
  renameSync(path.join(series, STAGING_DIR), path.join(series, PACKETS_DIR));
  return writeAll({ series, files: [[MAP_FILE, jsonText({ format: FORMAT, entries: built.entries })]], write });
}

/** The lines `packets` prints. */
export const packetsLines = ({ built, maskList, sessions, series }) => [
  `packets: ${built.packets.length} packet(s) from ${sessions} data session(s), written to ${path.join(series, PACKETS_DIR)}`,
  `${built.buildFailed} build-failed session(s) counted apart: a session whose build failed gives no packet`,
  'masking rules applied to every packet, in this order (v1\'s, then the registered file\'s):',
  ...maskList.map(rule => `  ${rule.name} -> ${rule.replacement}`),
  `the step-1 judge is given <series>/${PACKETS_DIR}/ and nothing else; the map and the answers are in <series>/adjudication/`,
];
