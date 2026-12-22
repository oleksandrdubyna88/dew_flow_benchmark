// The evidence the packets were made from, as one fingerprint (F3.S3, PR 12; the coai code gate, finding on binding the judgements to what they judged). At `packets` the tool records in `map.json` the sha256 of the sorted lines `<path> <sha256>` over the files of the data sessions it reads:
// `record.json`, `score/build.json`, `score/score.json` and every file of `score/passes`. Every later step (`classify`, `reveal`, `class`, `revised`) takes it again and refuses when it differs: a judgement is of the evidence the judge was shown. Read only; errors are values.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { loadStageSeries } from '../../../spikes/lang-explore/lib/stage-series.mjs';
import { sha256Of } from './boundary.mjs';
import { dataSessionEntries } from './adjudicate-reader.mjs';
import { fingerprintsOf } from './reads.mjs';

const SESSION_EVIDENCE = Object.freeze(['record.json', 'score/build.json', 'score/score.json', 'score/passes']);

/** The sha256 of the evidence of the data `entries` of the series. */
export const evidenceOf = ({ series, entries }) => sha256Of(fingerprintsOf({ root: series, rels: entries.flatMap(e => SESSION_EVIDENCE.map(f => `s/${e.rid}/${f}`)) }).map(f => `${f.path} ${f.sha256}\n`).join(''));

/** The fingerprint of the series now: `ok(sha256)` | `fail`. */
export function evidenceNow(series) {
  const loaded = loadStageSeries(series);
  return loaded.ok ? ok(evidenceOf({ series, entries: dataSessionEntries(loaded.value.map) })) : fail(loaded.reason);
}

/** The sentence refusing a map whose evidence is not the evidence now, or null. */
export function evidenceProblem({ series, map }) {
  const now = evidenceNow(series);
  if (!now.ok) return now.reason;
  return now.value === map.evidence ? null : 'the evidence changed after the packets were made: a file of a data session (its record, its build, its score or a pass) is not the one the packets were made from, so the judgements are not of what is there now; nothing is judged against it, and the adjudication runs again from the packets';
}
