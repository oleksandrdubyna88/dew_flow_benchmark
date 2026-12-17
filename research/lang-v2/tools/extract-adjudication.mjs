// The adjudication's two files as the extraction reads them (F3.S3, PR 13, item 1; the shape and the checks are the ones of the shared module `adjudication-contract.mjs`, which PR 12's writer uses too): `adjudication/summary.json` (counts) and
// `adjudication/revised.json` (a row per data session). Both must be `complete`. It takes each data session's revised verdict and `revisedAccepted`, by rid, with `harnessCases` and `harnessPivotal`; the counts; and the two files' sha256, which the report names (D41: the evidence
// stays in the private folder). It refuses an absent file, a file that is not `complete`, rows that are not exactly the data sessions, a row whose task, stack, round, attempt or primary verdict is not the run-map's and the record's, and a fingerprint that is not the one of the sessions' `score.json` files now. It never opens a packet or a verdict file.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { REVISED_FILE, SUMMARY_FILE, completeProblem, dataRowsProblem, revisedProblems, scoreFingerprint, staleProblem, summaryProblems } from './adjudication-contract.mjs';
import { sha256Of } from './boundary.mjs';
import { droppedPacketsOf } from './extract-adjudication-sets.mjs';
import { harnessByTaskStack, harnessProblem } from './extract-harness.mjs';

/** One file: `ok({ file, bytes })` | `fail` naming the file when it cannot be read or is not JSON. */
function readFileOf({ series, rel, need }) {
  let bytes;
  try { bytes = readFileSync(path.join(series, rel)); } catch { return fail(`${rel} is absent or cannot be read: the adjudication has to be complete before the report (${need})`); }
  try { return ok({ file: JSON.parse(bytes.toString('utf8')), bytes }); } catch (e) { return fail(`${rel} is not JSON: ${e.message}`); }
}

const shapeProblem = ({ rel, problems }) => (problems.length === 0 ? null : `${rel} departs from the registered shape: ${problems.join('; ')}`);

/** The sentence refusing a revised file that is stale: the fingerprint of the score files now is not the file's (or cannot be taken). */
function freshnessProblem({ file, series, rids }) {
  const fingerprint = scoreFingerprint({ series, rids });
  return fingerprint.ok ? staleProblem({ file, fingerprint: fingerprint.value }) : fingerprint.reason;
}

/** The fields of a revised row that the run-map and the record also say, and where each is in the data session's row. */
const AGREEING = Object.freeze([['task', 'task'], ['stack', 'stack'], ['round', 'round'], ['attempt', 'attempt'], ['primaryVerdict', 'verdict']]);

/** The first sentence refusing a revised row that names another identity or primary verdict than the run-map and the record of its session (the rows are the data sessions already), or null. */
function agreementProblem({ rows, sessions }) {
  const byRid = new Map(sessions.map(s => [s.rid, s]));
  const wrong = rows.flatMap(row => AGREEING.filter(([field, own]) => row[field] !== byRid.get(row.rid)?.[own]).map(([field, own]) => `${row.rid}: revised.json says ${field} ${JSON.stringify(row[field])}, the run-map and the record say ${JSON.stringify(byRid.get(row.rid)?.[own])}`));
  return wrong[0] ?? null;
}

/** The first sentence refusing the revised file for these data sessions (their rows of the extraction), or null. */
function revisedRefusal({ file, series, sessions }) {
  const rids = sessions.map(s => s.rid);
  const checks = [() => shapeProblem({ rel: REVISED_FILE, problems: revisedProblems(file) }), () => completeProblem(file), () => dataRowsProblem({ rows: file.rows, rids }), () => agreementProblem({ rows: file.rows, sessions }), () => freshnessProblem({ file, series, rids })];
  return checks.reduce((found, check) => found ?? check(), null);
}

const flipOf = row => {
  if (row.primaryAccepted === row.revisedAccepted) return 'same';
  return row.revisedAccepted ? 'rejectedToAccepted' : 'acceptedToRejected';
};

/** The counts of the revised file: how many rows turned either way, the dropped cases per task and the sessions with a harness case, those where it was pivotal listed apart; and the harness and pivotal cases per task and stack (`extract-harness.mjs`). Counts and rids only. */
export function countsOf({ revised, summary }) {
  const flips = Object.groupBy(revised.rows, flipOf);
  const harness = revised.rows.filter(r => r.harnessCases > 0);
  return {
    revised: {
      rows: revised.rows.length, rejectedToAccepted: (flips.rejectedToAccepted ?? []).length, acceptedToRejected: (flips.acceptedToRejected ?? []).length, packets: revised.rows.reduce((n, r) => n + r.packets, 0), buildFailed: revised.rows.filter(r => r.buildFailed).length,
      droppedCasesPerTask: revised.droppedCasesPerTask, droppedPacketsPerTask: droppedPacketsOf({ rows: revised.rows, tasks: Object.keys(revised.droppedCasesPerTask) }), harnessSessions: harness.map(r => r.rid).sort(), harnessPivotalSessions: harness.filter(r => r.harnessPivotal).map(r => r.rid).sort(),
    },
    summary: { rows: summary.rows }, harnessByTaskStack: harnessByTaskStack({ revised, summary }),
  };
}

/** The revised reading of a session: what the report keeps of its row (the verdict, the counts of its packets and the flags). */
const revisedOf = row => ({ verdict: row.revisedVerdict, accepted: row.revisedAccepted, packets: row.packets, droppedCases: row.droppedCases, buildFailed: row.buildFailed, harnessCases: row.harnessCases, harnessPivotal: row.harnessPivotal });

/**
 * The adjudication for the data sessions `sessions` (their rows of the extraction) of a series: `ok({ byRid: { <rid>: { verdict, accepted, packets, droppedCases, buildFailed, harnessCases, harnessPivotal } }, counts, revisedSha256, summarySha256 })` | `fail(sentence)`.
 */
export function adjudicationOf({ series, sessions }) {
  const rids = sessions.map(s => s.rid);
  const [revised, summary] = [readFileOf({ series, rel: REVISED_FILE, need: `${rids.length} data session(s) need a row` }), readFileOf({ series, rel: SUMMARY_FILE, need: 'its counts are in the report' })];
  const missing = [revised, summary].find(r => !r.ok);
  if (missing) return missing;
  const bad = shapeProblem({ rel: SUMMARY_FILE, problems: summaryProblems(summary.value.file) }) ?? completeProblem(summary.value.file, SUMMARY_FILE) ?? revisedRefusal({ file: revised.value.file, series, sessions }) ?? harnessProblem({ revised: revised.value.file, summary: summary.value.file });
  if (bad !== null) return fail(bad);
  const byRid = Object.fromEntries(revised.value.file.rows.map(r => [r.rid, revisedOf(r)]));
  return ok({ byRid, counts: countsOf({ revised: revised.value.file, summary: summary.value.file }), revisedSha256: sha256Of(revised.value.bytes), summarySha256: sha256Of(summary.value.bytes) });
}
