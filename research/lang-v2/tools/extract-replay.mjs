// The voids replayed with the current scan (F3.S3, PR 13, item 6): v1's `replay.mjs` over the series (its series pattern is an argument, so it names exactly this series), and what the data keeps of it: the scan's identity (the short hash of each lib file
// its answer depends on), the sessions the run-map recorded as `void: contaminated` with the high and low hits the scan finds now, the sessions with a high hit that were not recorded as voids (the scan's own finds), and the counts. No excerpt of
// a call leaves this module (the hits' text is not kept). Read only: it opens `run-map.json`, `argv.json` and `stream.ndjson` of each session.
import path from 'node:path';
import { build, libIdentity } from '../../minigit/tools/replay.mjs';

const RECORDED_VOID = 'void: contaminated';
const escaped = name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The replay of the series `series` under the home `home`, as the data keeps it. */
export function replayOf({ series, home }) {
  const name = path.basename(series);
  const data = build(path.dirname(series), home, new RegExp(`^${escaped(name)}$`));
  const rows = data.sessions;
  const real = rows.filter(r => r.kind !== 'rehearsal');
  return {
    scan: libIdentity(), sessionsReplayed: rows.length, sessionsWithoutStream: data.skipped.length, realWithHigh: real.filter(r => r.high > 0).length,
    voids: rows.filter(r => r.recordedClass === RECORDED_VOID).map(r => ({ rid: r.rid, stack: r.stack, recordedClass: r.recordedClass, high: r.high, low: r.low })),
    foundByTheScan: real.filter(r => r.high > 0 && r.recordedClass !== RECORDED_VOID).map(r => ({ rid: r.rid, stack: r.stack, recordedClass: r.recordedClass, high: r.high })),
  };
}
