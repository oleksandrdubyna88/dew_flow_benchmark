// The files of a blind adjudication and the state they make (F3.S3, PR 12). Everything is a file written once (`writeDerived({ once: true })`), so the state is read, never kept:
//   <series>/adjudication-packets/<blindId>.json, masks.json      the only folder the step-1 judge is given
//   <series>/adjudication/packets-staging/                        where `packets` stages its folder (renamed when whole)
//   <series>/adjudication/map.json                                blind id -> session and case; written LAST by `packets`, the mark that the packets are complete
//   <series>/adjudication/step1/<blindId>-<NNN>.json              the step-1 answers; the highest number is the current one, until the reveal freezes them
//   <series>/adjudication/reveal.json                             written by `reveal`
//   <series>/adjudication/step2/<blindId>.json                    the step-2 answers: the first stands and a second is refused
// Errors are values.
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';

/** The tool's name, as its artefact heads and its harness-import list know it. */
export const TOOL_NAME = 'adjudicate';
export const PACKETS_DIR = 'adjudication-packets';
export const ADJ_DIR = 'adjudication';
export const STAGING_DIR = `${ADJ_DIR}/packets-staging`;
export const MAP_FILE = `${ADJ_DIR}/map.json`;
export const MASKS_FILE = 'masks.json';
export const REVEAL_FILE = `${ADJ_DIR}/reveal.json`;
export const STEP1_DIR = `${ADJ_DIR}/step1`;
export const STEP2_DIR = `${ADJ_DIR}/step2`;
export const FORMAT = 1;
const STEP1_FILE = /^(.+)-(\d{3})\.json$/;
const ANSWER_FILE = /^(.+)\.json$/;

/** The text of a JSON value as a file holds it. */
export const jsonText = value => `${JSON.stringify(value, null, 2)}\n`;

/** Does anything exist at `rel` of the series, a link or a half-made folder included? (A link is something: it is never followed.) */
export function existsAtAll({ series, rel }) {
  try { lstatSync(path.join(series, rel)); return true; } catch { return false; }
}

const readJson = ({ series, rel }) => {
  try { return ok(JSON.parse(readFileSync(path.join(series, rel), 'utf8'))); } catch { return fail(`${rel} cannot be read as JSON`); }
};

const namesIn = ({ series, rel }) => (existsSync(path.join(series, rel)) ? readdirSync(path.join(series, rel)).sort() : []);

/** The answers a folder holds, read: `ok([answer])` | `fail`. */
function answersIn({ series, dir, pattern }) {
  const files = namesIn({ series, rel: dir }).filter(name => pattern.test(name)).map(name => readJson({ series, rel: `${dir}/${name}` }));
  return files.find(f => !f.ok) ?? ok(files.map(f => f.value));
}

/** The current step-1 answer of each blind id: the one with the highest number. */
const currentStep1 = answers => new Map(answers.toSorted((a, b) => a.n - b.n).map(a => [a.blindId, a]));

/** The packet files of the packets folder, as blind ids (the mask list is not a packet). */
const packetIds = series => namesIn({ series, rel: PACKETS_DIR }).filter(n => ANSWER_FILE.test(n) && n !== MASKS_FILE).map(n => n.replace(/\.json$/, ''));

/** The sentence refusing a packets folder whose blind ids are not exactly the map's, or null. */
function foldersProblem({ series, map }) {
  const [held, named] = [packetIds(series).sort().join(), Object.keys(map.entries).sort().join()];
  return held === named ? null : `the packets folder holds other blind ids than the map names: the packets and the map are one set, and something has changed one of them: nothing is judged against a set that is not whole`;
}

/**
 * The state of a series' adjudication: `ok({ map, step1, step2, reveal })` | `fail`. `map` is `map.json`'s content (it must exist: it is the mark that the packets are whole), `step1` and `step2` are `Map(blindId -> answer)`, `reveal` is `reveal.json`'s content or null.
 */
export function loadState(series) {
  const map = readJson({ series, rel: MAP_FILE });
  if (!map.ok) return fail(`${MAP_FILE} is absent or unreadable: run packets first (the map is written last, and a packets folder without it is the leftover of a run that did not finish)`);
  const problem = foldersProblem({ series, map: map.value });
  if (problem !== null) return fail(problem);
  const [one, two] = [answersIn({ series, dir: STEP1_DIR, pattern: STEP1_FILE }), answersIn({ series, dir: STEP2_DIR, pattern: ANSWER_FILE })];
  const reveal = existsAtAll({ series, rel: REVEAL_FILE }) ? readJson({ series, rel: REVEAL_FILE }) : ok(null);
  const bad = [one, two, reveal].find(r => !r.ok);
  return bad ?? ok({ map: map.value, step1: currentStep1(one.value), step2: new Map(two.value.map(a => [a.blindId, a])), reveal: reveal.value });
}
