// The steps of an extraction and the data file they make (F3.S3, PR 13). Each step takes what the steps before it found and gives `ok(value)` | `fail(sentence)`; the first `fail` ends the extraction and nothing is written. The data file holds everything the render
// needs (the date, the quotes, the replay, the figures of both readings), so a render reads this file and the template only.
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { adjudicationOf } from './extract-adjudication.mjs';
import { caseIdsOf, leakProblem, tidy } from './extract-clean.mjs';
import { withoutFlaggedCounts } from './extract-adjudication-sets.mjs';
import { cultureBlocks, withoutFlaggedBlocks } from './extract-culture.mjs';
import { templateHashesOf } from './extract-facts.mjs';
import { figuresOfReadings } from './extract-figures.mjs';
import { amendmentsOf, otherEntryOf, pilotOf } from './extract-pilot.mjs';
import { quotesOf } from './extract-quotes.mjs';
import { registeredOf } from './extract-registered.mjs';
import { replayOf } from './extract-replay.mjs';
import { DERIVED_DIR, SERIES_INPUTS, dataEntries, flaggedSlots, ledgerDate, loadSeriesOf, pairsOf, sessionPaths } from './extract-series.mjs';
import { cpcAllCostByRid } from './extract-cost.mjs';
import { spendOf } from './extract-spend.mjs';
import { tokenModelsOf } from './cell-figures.mjs';
import { linkProblem } from './reads.mjs';
import { sessionsOf } from './extract-sessions.mjs';
import { memoryByTask } from './extract-memory.mjs';
import { passRunsOf } from './extract-pass-runs.mjs';
import { V1_PATHS } from './extract-metrics.mjs';
import { fingerprintsOf } from './reads.mjs';

import { SCHEMA } from './extract-schema.mjs';

/** Run the steps in order; each is `[name, (found) => ok | fail]`. -> `ok(found)` | the first `fail`. */
async function pipeline(steps, start) {
  let found = start;
  for (const [name, step] of steps) {
    const done = await step(found);
    if (!done.ok) return done;
    found = { ...found, [name]: done.value };
  }
  return ok(found);
}

/** The fingerprints of what the extraction read in the series. */
const readsOf = ({ series, entries, pilot }) => fingerprintsOf({
  root: series, rels: [...SERIES_INPUTS, `${DERIVED_DIR}/pilot-verdicts-${pilot.verdictsSha12}.json`, ...entries.flatMap(sessionPaths)],
});

/** `ok(true)` when no session path is, or lies behind, a link: `s`, `s/<rid>`, `s/<rid>/score` and `s/<rid>/score/passes` are `lstat`ed with each file read; `fail` names the first link. */
function sessionLinks({ series, entries }) {
  const linked = linkProblem({ root: series, rels: entries.flatMap(sessionPaths) });
  return linked === null ? ok(true) : fail(linked);
}

const STEPS = Object.freeze([
  ['loaded', ({ series }) => loadSeriesOf(series)],
  ['date', ({ loaded }) => ledgerDate(loaded.ledger)],
  ['entries', ({ loaded }) => ok(dataEntries(loaded.map))],
  ['linked', ({ series, entries }) => sessionLinks({ series, entries })],
  ['pairs', ({ series, entries }) => pairsOf({ series, entries })],
  ['sessions', ({ series, entries, home }) => sessionsOf({ series, entries, home })],
  ['adjudication', ({ series, sessions }) => adjudicationOf({ series, sessions: sessions.filter(s => s.row.data).map(s => s.row) })],
  ['pilot', ({ series, text }) => pilotOf({ series, text })],
  ['registered', ({ reader }) => registeredOf(reader)],
  ['quotes', ({ repo, reader }) => quotesOf({ repo, reader, ref: reader.tag })],
  ['hashes', ({ series }) => templateHashesOf(series)],
  ['blocks', ({ sessions, registered, hashes }) => blocksOf({ sessions, registered, hashes })],
]);

/** The data sessions' rows with the culture and `run.sh` facts, and their blocks: `ok(blocks)` | `fail`. */
function blocksOf({ sessions, registered, hashes }) {
  const rows = sessions.filter(s => s.row.data).map(s => s.row);
  return cultureBlocks({ rows, locale: registered.locale, hashes });
}

function seriesOf({ loaded, date, sessions, entries }) {
  const { state, map } = loaded;
  const raw = sessions.map(s => s.record.run ?? {});
  const distinct = pick => [...new Set(raw.map(pick).filter(v => v?.known === true).map(v => v.value))].sort();
  return {
    id: map.seriesId, date, state: { stage: state.stage, arm: state.arm, tasks: state.tasks, rounds: state.rounds, preregTag: state.preregTag, preregCommit: state.preregCommit ?? null, seedSha256: state.seedSha256 ?? null, pilot: state.pilot ?? null },
    harnessIdentities: distinct(r => r.harnessIdentity), cliVersions: distinct(r => r.cliVersion), runMapSessions: Object.keys(map.sessions).length, dataKindSessions: entries.length,
  };
}

/** The session rows of the data file: a data session carries its revised reading. */
const withRevised = ({ blocks, adjudication, sessions }) => {
  const byRid = new Map(blocks.rows.map(r => [r.rid, r]));
  return sessions.map(s => ({ ...(byRid.get(s.row.rid) ?? s.row), ...(s.row.data ? { revised: adjudication.byRid[s.row.rid] } : {}) }));
};

/** The memory causes over all the data pairs and over those a "without the flagged pairs" line keeps, and the evidence threshold they are counted under (D56). */
const memoryOf = ({ rows, flagged, registered }) => ({
  memory: memoryByTask(rows.filter(r => r.data)), memoryWithoutFlagged: memoryByTask(rows.filter(r => r.data && !flagged.includes(r.slot))), memoryEvidence: registered.memoryEvidence,
});

/** The adjudication's counts over all the pairs and over those a "without the flagged pairs" line keeps, and the files' hashes. */
const adjudicationBlock = ({ adjudication, rows, flagged }) => ({
  counts: { ...adjudication.counts, withoutFlagged: withoutFlaggedCounts({ rows, summaryRows: adjudication.counts.summary.rows, flagged }) }, revisedSha256: adjudication.revisedSha256, summarySha256: adjudication.summarySha256,
});

/** The culture and `run.sh` counts over all the pairs (`blocks`) and over those a "without the flagged pairs" line keeps (under `withoutFlagged`). */
function cultureSets({ blocks, registered, flagged }) {
  const without = withoutFlaggedBlocks({ rows: blocks.rows, locale: registered.locale, flagged });
  return { culture: { ...blocks.culture, withoutFlagged: without.culture }, runSh: { ...blocks.runSh, withoutFlagged: without.runSh } };
}

/** The data file from what the steps found. */
function assemble({ found, head, series }) {
  const { loaded, sessions, adjudication, pilot, registered, quotes, pairs, entries, date, text, blocks } = found;
  const rows = withRevised({ blocks, adjudication, sessions });
  const flagged = flaggedSlots({ pairs, sessions: rows });
  const models = tokenModelsOf(sessions);
  return {
    schema: SCHEMA, v1Paths: V1_PATHS, head: head(readsOf({ series, entries, pilot })),
    series: seriesOf({ loaded, date, sessions, entries }), sessions: rows, pairs, flaggedSlots: flagged, spend: { ...spendOf({ ...loaded, flagged }), otherEntry: otherEntryOf(pilot.rows), cpcAllCostByRid: cpcAllCostByRid(sessions) }, pilot, amendments: amendmentsOf(text), tokenModels: models,
    ...cultureSets({ blocks, registered, flagged }), passRuns: passRunsOf({ rows, flagged }), ...memoryOf({ rows, flagged, registered }), adjudication: adjudicationBlock({ adjudication, rows, flagged }),
    figures: figuresOfReadings({ sessions: sessions.map(s => ({ ...s, row: rows.find(r => r.rid === s.row.rid) })), adjudication, flagged, models }), identities: registered.identities, prediction: registered.prediction, controls: registered.controls, quotes,
  };
}

/** The leak check of the whole file, and the home written as `~`. */
function finished({ data, home, ids }) {
  const clean = tidy(data, home);
  const leak = leakProblem({ value: clean, ids, who: 'the data file' });
  return leak === null ? ok(clean) : { ok: false, reason: leak };
}

/**
 * The data file of a series: `ok(data)` | `fail(sentence)`. `reader` is the tag's reader, `text` the amendments' text, `head(reads)` makes the artefact's head.
 */
export async function dataFile({ series, repo, home, reader, text, head }) {
  const found = await pipeline([...STEPS, ['replay', ({ series: s }) => ok(replayOf({ series: s, home }))]], { series, repo, home, reader, text });
  if (!found.ok) return found;
  const data = assemble({ found: found.value, head, series: path.resolve(series) });
  const ids = new Set(found.value.sessions.flatMap(s => caseIdsOf(s.record)));
  return finished({ data: { ...data, replay: found.value.replay }, home, ids });
}
