// The series-level reads of the extraction (F3.S3, PR 13): the run-map, the ledger, the pair records and the five spend lines, and the date the report carries. Read only; a file that cannot be read or lacks what a reader needs is a refusal naming it. The date
// is the UTC date of the series' last dated ledger line, never the clock (a later render or extraction gives the same date). The spend lines are the harness's own `spendLines`, so the five lines add up to what the ledger holds.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { readLedger } from '../../../spikes/minigit-bench/lib/ledger.mjs';
import { spendLines } from '../../../spikes/lang-explore/lib/stage-status.mjs';
import { loadStageSeries } from '../../../spikes/lang-explore/lib/stage-series.mjs';

export const DATA_KIND = 'data';
/** The series' own inputs, from the series folder: the ONE list the symlink guard and the fingerprints of the reads both use (and `derived`, whose one named file is fingerprinted with the verdict copy the GO line names). */
export const SERIES_INPUTS = Object.freeze(['explore-series.json', 'inputs.json', 'run-map.json', 'ledger.ndjson', 'aliases.json', 'pairs', 'adjudication/summary.json', 'adjudication/revised.json']);
export const DERIVED_DIR = 'derived';
/** The files of a session folder the extraction reads, from `s/<rid>/` (`score/passes` is a folder). */
export const SESSION_FILES = Object.freeze(['record.json', 'meta.json', 'broker.json', 'stage-facts.json', 'argv.json', 'stream.ndjson', 'score/build.json', 'score/score.json', 'score/passes']);
const FOREIGN_LOAD = 'foreign load';

/** The series' state and run-map and its ledger: `ok({ state, map, ledger })` | `fail`. */
export function loadSeriesOf(series) {
  const loaded = loadStageSeries(series);
  if (!loaded.ok) return loaded;
  try { return ok({ state: loaded.value.state, map: loaded.value.map, ledger: readLedger(path.join(series, 'ledger.ndjson')) }); } catch (e) { return fail(`${series}/ledger.ndjson is unreadable: ${e.message}`); }
}

/** The UTC date (`yyyy-mm-dd`) of the last dated ledger line: `ok(date)` | `fail` when no line is dated. */
export function ledgerDate(ledger) {
  const times = ledger.map(l => l.t).filter(t => typeof t === 'string' && !Number.isNaN(Date.parse(t))).map(t => new Date(t).toISOString());
  return times.length === 0 ? fail('the ledger holds no dated line: the report has no date to carry (it never takes the clock)') : ok(times.toSorted().at(-1).slice(0, 10));
}

/** The paths of one entry's session the extraction reads, from the series folder. */
export const sessionPaths = entry => SESSION_FILES.map(f => `s/${entry.rid}/${f}`);

/** The data-kind entries of the run-map, in the order of their slot, round, stack and attempt: every attempt, voids and re-runs included. */
export const dataEntries = map => Object.values(map.sessions).filter(e => e.kind === DATA_KIND).toSorted((a, b) => a.pair - b.pair || a.stack.localeCompare(b.stack) || a.attempt - b.attempt);


/** The five spend lines and what the ledger holds. */
export function spendOf({ map, ledger }) {
  const { lines, other, total } = spendLines({ map, ledger });
  return { lines, other, ledgerTotal: total };
}

const readJson = file => { try { return ok(JSON.parse(readFileSync(file, 'utf8'))); } catch (e) { return fail(`${file} cannot be read as JSON: ${e.code ?? e.message}`); } };

/** The record of one slot's pair, with the slot's masks, stamps and flags, and whether the slot is unpaired (a session of it ran unpaired). */
function pairOf({ series, slot, entries }) {
  const record = readJson(path.join(series, 'pairs', `p${slot}.json`));
  if (!record.ok) return fail(`slot ${slot} has data sessions but no readable pair record: ${record.reason}`);
  const { masks, spawnStamps, skewsMs, barrierAtMs, labels, flags, task, round } = record.value;
  return ok({ slot, task, round, masks, spawnStamps, skewsMs, barrierAtMs, labels, flags: flags ?? [], unpaired: entries.some(e => e.label === 'ran unpaired') });
}

/** The pair records of the slots the data entries hold: `ok([pair])` | the first `fail`. */
export function pairsOf({ series, entries }) {
  const slots = [...new Set(entries.map(e => e.pair))].sort((a, b) => a - b);
  const pairs = slots.map(slot => pairOf({ series, slot, entries: entries.filter(e => e.pair === slot) }));
  return pairs.find(p => !p.ok) ?? ok(pairs.map(p => p.value));
}

/** The slots a "without flagged pairs" line leaves out: a slot with a session that ran unpaired or a flag of foreign load (in the pair record, or on a session's own flags). */
export function flaggedSlots({ pairs, sessions }) {
  const loaded = text => String(text).startsWith(FOREIGN_LOAD);
  const byFlags = pairs.filter(p => p.unpaired || p.flags.some(loaded)).map(p => p.slot);
  const bySession = sessions.filter(s => [...s.flags, ...s.runFlags].some(loaded)).map(s => s.slot);
  return [...new Set([...byFlags, ...bySession])].sort((a, b) => a - b);
}
