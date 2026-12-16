// `--step revised` (F3.S3, PR 12; rules `exclusion`, `revised-verdict` and `harness-class`): the files the record tools read. Refused until the map, the reveal and every packet's step-2 class exist. The sessions are read again from the series, the stored verdict of each
// is held against the verdict rule over its stored passes, the cases judged `spec-ambiguity` are dropped from every session of their task (`adjudicate-readings.mjs`), and three files are written (`adjudicate-revised-files.mjs`): `harness-cases.json` (private), `summary.json`
// (counts only) and `revised.json` (a row for every data session; the fingerprint of the sessions' score files). The artefact head names the tool's files, the tag, the rule file and what the tool read; the answers are named by one hash, never file by file (a blind id is not in a record file).
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { loadStageSeries } from '../../../spikes/lang-explore/lib/stage-series.mjs';
import { artefactHead, sha256Of } from './boundary.mjs';
import { scoreFingerprint } from './adjudication-contract.mjs';
import { dataSessionEntries, readSessions } from './adjudicate-reader.mjs';
import { droppedBy, droppedPerTask, consistencyProblem, emptyTaskProblem, harnessRows, packetsOf, rowsOf, summaryRows, unclassed } from './adjudicate-readings.mjs';
import { contractProblems, publishFiles } from './adjudicate-revised-files.mjs';
import { TOOL_NAME, loadState } from './adjudicate-state.mjs';
import { fingerprintsOf } from './reads.mjs';
import { SERIES_INPUTS, sessionPaths } from './extract-series.mjs';
import { andThen } from './tool-common.mjs';

const OWN_OUTPUTS = /^adjudication\//;
const ANSWER_RELS = Object.freeze(['adjudication/map.json', 'adjudication/reveal.json', 'adjudication/step1', 'adjudication/step2']);

/** One entry for all the answers: the hash of their files' names and hashes (a blind id is in those names and in no record file). */
const answersFingerprint = series => ({ path: 'adjudication:answers', sha256: sha256Of(fingerprintsOf({ root: series, rels: ANSWER_RELS }).map(f => `${f.path} ${f.sha256}\n`).join('')) });

/** The artefact head: the tool's files, the tag, the rule file, and the fingerprints of what was read (the series' inputs and the data sessions' files, and the answers). */
function headOf({ ctx, entries }) {
  const rels = [...SERIES_INPUTS.filter(rel => !OWN_OUTPUTS.test(rel)), ...entries.flatMap(sessionPaths)];
  const reads = [...fingerprintsOf({ root: ctx.series, rels }), answersFingerprint(ctx.series)];
  return artefactHead({ tool: TOOL_NAME, tag: ctx.tag, tagCommit: ctx.reader.commit, rules: { file: ctx.rules.file, sha256: ctx.rules.sha256 }, reads });
}

/** The sentence refusing a state that is not ready for `revised`, or null. */
function readyProblem(state) {
  if (state.reveal === null) return 'revised needs the reveal first: the answers of step 1 are frozen by it, and the classes of step 2 come after it';
  const missing = unclassed(state);
  return missing.length === 0 ? null : `revised refused: ${missing.length} packet(s) have no step-2 class: ${missing.join(', ')}`;
}

/** The three files' values of the sessions: `ok({ files, rids })` | `fail`. */
function filesOf({ ctx, sessions, entries, state }) {
  const packets = packetsOf(state);
  const dropped = droppedBy(packets);
  const problem = consistencyProblem({ sessions, packets }) ?? emptyTaskProblem({ sessions, dropped });
  if (problem !== null) return fail(problem);
  const rows = rowsOf({ sessions, packets, dropped });
  const [rids, fingerprint, head] = [sessions.map(s => s.rid), scoreFingerprint({ series: ctx.series, rids: sessions.map(s => s.rid) }), headOf({ ctx, entries })];
  if (!rows.ok) return rows;
  if (!fingerprint.ok) return fingerprint;
  const revised = { head, rows: rows.value, droppedCasesPerTask: droppedPerTask({ sessions, dropped }), complete: true, fingerprint: fingerprint.value };
  const summary = { head, rows: summaryRows({ sessions, packets }), complete: true };
  return ok({ files: { harness: { head, rows: harnessRows({ packets, rows: rows.value }) }, summary, revised }, rids });
}

/** The lines `revised` prints. */
const linesOf = ({ done, files }) => [
  `revised: ${files.revised.rows.length} data session(s), written in this order: ${done.rels.map(rel => `<series>/${rel}`).join(', ')}`,
  done.later ? 'this is a later run: the earlier files are as they were' : 'revised.json is written last: it is the mark that the set is whole',
  `${files.revised.rows.filter(r => r.primaryVerdict !== r.revisedVerdict).length} session(s) have a revised verdict other than their primary one`,
];

/** `revised` once it has its clock: -> `ok({ lines })` | `fail`. */
async function revisedFrom(ctx) {
  const state = loadState(ctx.series);
  if (!state.ok) return state;
  const problem = readyProblem(state.value);
  if (problem !== null) return fail(problem);
  const entries = await andThen(loadStageSeries(ctx.series), loaded => ok(dataSessionEntries(loaded.map)));
  const sessions = await andThen(entries, found => readSessions({ series: ctx.series, entries: found }));
  const made = await andThen(sessions, found => filesOf({ ctx, sessions: found, entries: entries.value, state: state.value }));
  const bad = await andThen(made, built => { const p = contractProblems({ files: built.files, rids: built.rids }); return p.length === 0 ? ok(built) : fail(`the files do not hold the registered shape: ${p.join('; ')}`); });
  const done = await andThen(bad, built => publishFiles({ series: ctx.series, files: built.files, now: ctx.now, write: ctx.write }));
  return andThen(done, published => ok({ lines: linesOf({ done: published, files: made.value.files }) }));
}

/** `revised`: the clock comes from the caller (the command passes it, a test passes its own): -> `ok({ lines })` | `fail`. */
export const revisedStep = ctx => (typeof ctx.now === 'function' ? revisedFrom(ctx) : Promise.resolve(fail('revised needs a clock from its caller (now): the tool reads none of its own')));
