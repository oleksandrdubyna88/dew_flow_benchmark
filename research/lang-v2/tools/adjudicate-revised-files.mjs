// The three files `revised` publishes and how they reach the disk (F3.S3, PR 12; plan gate rounds 1 and 2, findings 3 and r2-1). The files, in the order of publication: `harness-cases.json` (private: the record tools never read it), `summary.json`, and `revised.json` LAST, so that
// `revised.json` is the mark that the set is whole. Their content is a function of the series and the answers and holds no wall-clock time, so a retry of a run that was killed computes the same bytes, and a file already there with other bytes is a refusal naming it.
// When `revised.json` exists already this is a LATER run: it writes the same three files with a UTC time in their names (`<name>-<YYYYMMDDTHHMMSSZ>.json`), refuses a name that is taken, and changes no earlier file. Every file goes through the writer the caller gives, once.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { dataRowsProblem, revisedProblems, summaryProblems } from './adjudication-contract.mjs';
import { ADJ_DIR, existsAtAll, jsonText } from './adjudicate-state.mjs';

/** The three files, in the order of publication. */
export const FILE_NAMES = Object.freeze(['harness-cases', 'summary', 'revised']);
const MARK = 'revised';

/** The sentences saying where the three files depart from the registered shapes, or the rows from the data sessions; `[]` when they hold. */
export function contractProblems({ files, rids }) {
  const rows = dataRowsProblem({ rows: files.revised.rows, rids });
  return [...revisedProblems(files.revised), ...summaryProblems(files.summary), ...(rows === null ? [] : [rows])];
}

/** `YYYYMMDDTHHMMSSZ` of a date, in UTC. */
export const stampOf = date => date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

const relOf = ({ name, stamp }) => `${ADJ_DIR}/${name}${stamp === null ? '' : `-${stamp}`}.json`;

/** The destination of each file: the canonical names, or the dated ones when `revised.json` exists already: `{ later, rels: [rel] }`. */
export function destinationsOf({ series, now }) {
  const later = existsAtAll({ series, rel: relOf({ name: MARK, stamp: null }) });
  const stamp = later ? stampOf(now()) : null;
  return { later, rels: FILE_NAMES.map(name => relOf({ name, stamp })) };
}

/** The sentence refusing a later run whose dated names are taken, or null. */
const takenProblem = ({ series, destination }) => {
  const taken = destination.later ? destination.rels.filter(rel => existsAtAll({ series, rel })) : [];
  return taken.length === 0 ? null : `${taken.join(', ')} exists already: a later run is named by its second, so wait for the next second and run again (the tool never replaces a file)`;
};

/** Write each file once, in order: `ok([rel])` | the first `fail`, which names the file when its bytes differ from what is there. */
function writeAll({ series, writes, write }) {
  for (const [rel, text] of writes) {
    const written = write({ series, rel, text, once: true });
    if (!written.ok) return written;
  }
  return ok(writes.map(([rel]) => rel));
}

/** Publish the three files `{ harness, summary, revised }` (values): `ok({ later, rels })` | `fail`. */
export function publishFiles({ series, files, now, write }) {
  const destination = destinationsOf({ series, now });
  const taken = takenProblem({ series, destination });
  if (taken !== null) return fail(taken);
  const texts = [files.harness, files.summary, files.revised].map(jsonText);
  const written = writeAll({ series, writes: destination.rels.map((rel, i) => [rel, texts[i]]), write });
  return written.ok ? ok(destination) : written;
}
