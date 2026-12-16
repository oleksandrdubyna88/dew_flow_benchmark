// The completed passes of a session, read ONCE (F3.S3, PR 13, the coai code gate; findings 2 and 10): the one place that lists `score/passes/pNN-<profile>-aK.json`, parses each file and chooses the first completed attempt of each pass number, as the
// harness's verdict does (`verdict.mjs` `completedOf`). The culture of the scoring box (`extract-facts.mjs`) and the memory counts (`extract-memory.mjs`) take this parsed list and open no file. A file whose name is a pass name and that is not JSON is a
// refusal naming it; a file whose name is no pass name is not a pass and is ignored. An environment attempt holds no record and is never chosen.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';

const PASS_FILE = /^p(\d\d)-\w+-a(\d+)\.json$/;
const COMPLETED = 'completed';

/** One pass file: `ok({ n, attempt, file, body })` | `fail` naming the file. */
function readPass({ folder, file, rid }) {
  const [, n, attempt] = PASS_FILE.exec(file);
  try { return ok({ n: Number(n), attempt: Number(attempt), file, body: JSON.parse(readFileSync(path.join(folder, file), 'utf8')) }); } catch { return fail(`${rid}: the pass file ${file} is not JSON`); }
}

/** The first completed attempt of each pass number, in the order of the pass number. */
function firstCompleted(passes) {
  const done = passes.filter(p => p.body?.kind === COMPLETED);
  return [...Map.groupBy(done, p => p.n).values()].map(group => group.toSorted((a, b) => a.attempt - b.attempt)[0]).toSorted((a, b) => a.n - b.n);
}

/**
 * The completed passes of the session folder `dir`: `ok([{ n, attempt, file, body }])` (the first completed attempt of each pass number) | `fail` naming the pass file that is not JSON. A session with no `score/passes` folder has none.
 */
export function completedPassesOf({ dir, rid }) {
  const folder = path.join(dir, 'score', 'passes');
  if (!existsSync(folder)) return ok([]);
  const read = readdirSync(folder).filter(file => PASS_FILE.test(file)).sort().map(file => readPass({ folder, file, rid }));
  return read.find(r => !r.ok) ?? ok(firstCompleted(read.map(r => r.value)));
}
