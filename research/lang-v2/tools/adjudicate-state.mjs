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
import { sha256Of } from './boundary.mjs';
import { evidenceProblem } from './adjudicate-evidence.mjs';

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

const pad = n => String(n).padStart(3, '0');
/** The file of a step-1 answer, from the series. */
export const step1Rel = ({ blindId, n }) => `${STEP1_DIR}/${blindId}-${pad(n)}.json`;

/** Every step-1 file with its sha256, in the order of the names: `[{ file, sha256 }]`. */
function step1Listing(series) {
  return namesIn({ series, rel: STEP1_DIR }).filter(name => STEP1_FILE.test(name)).map(name => ({ file: `${STEP1_DIR}/${name}`, sha256: sha256Of(readFileSync(path.join(series, STEP1_DIR, name))) }));
}

const lineOf = f => `${f.file} ${f.sha256}`;

/** The sentence refusing step-1 files that are not the files the reveal froze (added, changed or removed since), naming them, or null. */
function frozenProblem({ reveal, listing }) {
  if (!Array.isArray(reveal.step1Files)) return `${REVEAL_FILE} holds no record of the step-1 files it froze: it is not a reveal of this tool`;
  const [frozen, now] = [reveal.step1Files.map(lineOf), listing.map(lineOf)];
  const differ = [...frozen.filter(l => !now.includes(l)), ...now.filter(l => !frozen.includes(l))].map(l => l.split(' ')[0]);
  return differ.length === 0 ? null : `a step-1 answer file was added or changed after the reveal froze them (${[...new Set(differ)].join(', ')}): the revised reading counts only the answers the reveal froze, and a classify that came after it counts for nothing, so nothing is judged until the files are the frozen ones`;
}

/** The step-1 answers the reveal froze, by blind id: what the steps after the reveal use, never the files. */
const frozenAnswers = reveal => new Map(reveal.entries.map(e => [e.blindId, { blindId: e.blindId, n: e.step1.n, verdict: e.step1.verdict }]));

/** The answers a state holds: before the reveal the current step-1 answer of each blind id, after it the answers the reveal froze. */
const step1Of = ({ one, reveal }) => (reveal === null ? currentStep1(one) : frozenAnswers(reveal));

/** The files of the state, read: `ok({ one, two, reveal })` | `fail`. */
function filesOfState(series) {
  const [one, two] = [answersIn({ series, dir: STEP1_DIR, pattern: STEP1_FILE }), answersIn({ series, dir: STEP2_DIR, pattern: ANSWER_FILE })];
  const reveal = existsAtAll({ series, rel: REVEAL_FILE }) ? readJson({ series, rel: REVEAL_FILE }) : ok(null);
  const bad = [one, two, reveal].find(r => !r.ok);
  return bad ?? ok({ one: one.value, two: two.value, reveal: reveal.value });
}

/** The first sentence refusing the files against the map and the reveal, or null: the packets folder is the map's set, the evidence is the one the packets were made from, and the step-1 files are the ones the reveal froze. */
function stateProblem({ series, map, reveal }) {
  return foldersProblem({ series, map }) ?? evidenceProblem({ series, map }) ?? (reveal === null ? null : frozenProblem({ reveal, listing: step1Listing(series) }));
}

/**
 * The state of a series' adjudication: `ok({ map, step1, step2, reveal, step1Files })` | `fail`. `map` is `map.json`'s content (it must exist: it is the mark that the packets are whole), `step1` and `step2` are `Map(blindId -> answer)`, `reveal` is `reveal.json`'s content or null, and `step1Files` the step-1 files with their hashes now.
 * Refused when the packets folder is not the map's set, when the evidence of the data sessions is not the one the packets were made from, or when the step-1 files are not the ones the reveal froze.
 */
export function loadState(series) {
  const map = readJson({ series, rel: MAP_FILE });
  if (!map.ok) return fail(`${MAP_FILE} is absent or unreadable: run packets first (the map is written last, and a packets folder without it is the leftover of a run that did not finish)`);
  const files = filesOfState(series);
  if (!files.ok) return files;
  const problem = stateProblem({ series, map: map.value, reveal: files.value.reveal });
  if (problem !== null) return fail(problem);
  const { one, two, reveal } = files.value;
  return ok({ map: map.value, step1: step1Of({ one, reveal }), step2: new Map(two.map(a => [a.blindId, a])), reveal, step1Files: step1Listing(series) });
}
