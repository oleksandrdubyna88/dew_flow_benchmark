// The voids replayed with the current scan (F3.S3, PR 13, item 6): v1's `replay.mjs` over the series (its series pattern is an argument, so it names exactly this series), and what the data keeps of it: the scan's identity (the short hash of each lib file
// its answer depends on), EVERY session the run-map recorded as a void (`void: ...`), those with no stream too (they are `replayed: false`, with no hits, never zero hits), with the high and low hits the scan finds now and whether it was recorded `void: contaminated` (the parent plan: every void is replayed and the record says which were the scan's), the sessions with a high hit that were not recorded as voids (the scan's own finds), and the counts. No excerpt of
// a call leaves this module (the hits' text is not kept). Read only: it opens `run-map.json`, `argv.json` and `stream.ndjson` of each session.
import path from 'node:path';
import { build, libIdentity, seriesMatcher } from '../../minigit/tools/replay.mjs';

const RECORDED_VOID = 'void: contaminated';
const VOID_PREFIX = 'void';

const isVoidClass = r => String(r.recordedClass).startsWith(VOID_PREFIX);
/** One void of the run-map: `replayed` is false for a void with no stream, which the scan cannot read (its hits are then not known, not zero). */
const voidOf = replayed => r => ({ rid: r.rid, stack: r.stack, recordedClass: r.recordedClass, contaminated: r.recordedClass === RECORDED_VOID, replayed, high: replayed ? r.high : null, low: replayed ? r.low : null });

/** Every void the run-map holds, replayed or not, in the order of the rids. The run-map is the inventory: the replay's rows and its skipped sessions are both its sessions. */
const voidsOf = ({ rows, skipped }) => [...rows.filter(isVoidClass).map(voidOf(true)), ...skipped.filter(isVoidClass).map(voidOf(false))].toSorted((a, b) => a.rid.localeCompare(b.rid));

/** The replay of the series `series` under the home `home`, as the data keeps it. */
export function replayOf({ series, home }) {
  const name = path.basename(series);
  const data = build(path.dirname(series), home, seriesMatcher(name));
  const rows = data.sessions;
  const real = rows.filter(r => r.kind !== 'rehearsal');
  return {
    scan: libIdentity(), sessionsReplayed: rows.length, sessionsWithoutStream: data.skipped.length, realWithHigh: real.filter(r => r.high > 0).length,
    voids: voidsOf({ rows, skipped: data.skipped }),
    foundByTheScan: real.filter(r => r.high > 0 && r.recordedClass !== RECORDED_VOID).map(r => ({ rid: r.rid, stack: r.stack, recordedClass: r.recordedClass, high: r.high })),
  };
}
