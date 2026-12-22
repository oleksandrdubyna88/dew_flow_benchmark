#!/usr/bin/env node
// `node research/lang-v2/tools/extract.mjs --series <dir> [--out research/lang-v2/data/<series>.json]` (F3.S3, PR 13): the data file of the record, from a finished Stage 1 series. READ ONLY: it reads the run-map, the ledger, the pair records, every session's
// `record.json` and the files PR 3 stored (`stage-facts.json`, `score/build.json`, `score/passes/*`), the immutable verdict copy the GO line names, the registered amendments and the adjudication's two files (`adjudication/summary.json` and
// `adjudication/revised.json`, checked by the shared `adjudication-contract.mjs`); the registered files at the tag with git; the parent plan's quotes at the commit the pre-registration quoted; and the contamination scan replayed over the streams. It never opens a
// packet, a verdict file or a case. It writes ONE file, only when everything above holds; the date it carries is the date of the series' last ledger line, and `render.mjs` needs nothing else. Exit 0 written | 4 a refusal, naming what and which session.
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REPO } from '../../../spikes/lang-explore/lib/paths.mjs';
import { readStageAmendments } from '../../../spikes/lang-explore/lib/stage-amendments.mjs';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { TOOL_ROOT, artefactHead, importsProblem } from './boundary.mjs';
import { dataFile } from './extract-assemble.mjs';
import { outPlace } from './extract-out.mjs';
import { DERIVED_DIR, SERIES_INPUTS } from './extract-series.mjs';
import { linkProblem } from './reads.mjs';
import { AMENDMENTS_REL, PREREG_TAG, isMainModule, loggedRethrow, parseFlags, refusalOf } from './tool-common.mjs';
import { tagReader } from './tag-read.mjs';

export const TOOL = 'extract';
const TOP_FILES = Object.freeze([...SERIES_INPUTS, DERIVED_DIR]);
export const DATA_DIR = 'research/lang-v2/data';

/** The dated lines' text, once the tool's harness imports are the blobs of the base the text names. -> `ok(text)` | `fail`. */
async function checkedText({ repo, root, tag, amendments, harnessFiles }) {
  const text = readStageAmendments(amendments ?? path.join(repo, AMENDMENTS_REL));
  if (!text.ok) return text;
  const bad = await importsProblem({ tool: TOOL, root, repo, tag, text: text.value, ...(harnessFiles === undefined ? {} : { files: harnessFiles }) });
  return bad === null ? text : fail(bad);
}

/** What the tool needs before it reads the series: `ok({ reader, text })` | `fail`. */
async function prepare({ repo, root, tag, amendments, harnessFiles }) {
  const reader = await tagReader({ repo, tag });
  if (!reader.ok) return reader;
  const text = await checkedText({ repo, root, tag, amendments, harnessFiles });
  return text.ok ? ok({ reader: reader.value, text: text.value }) : text;
}

/** Write the data file whole, beside itself and moved over. */
function writeData({ out, data }) {
  mkdirSync(path.dirname(out), { recursive: true });
  const tmp = `${out}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 1)}\n`);
  renameSync(tmp, out);
}

const defaultOut = series => path.join(TOOL_ROOT, DATA_DIR, `${path.basename(series)}.json`);

/** What is checked before anything of the series is read: the output may not lie inside the series, and no input is a link. -> `ok(resolved out path)` | `fail`. */
function before({ series, out }) {
  const place = outPlace({ series, out: out ?? defaultOut(series) });
  if (!place.ok) return place;
  const linked = linkProblem({ root: series, rels: [...TOP_FILES] });
  return linked === null ? place : fail(linked);
}

async function run({ series, out, repo = REPO, tag = PREREG_TAG, home = os.homedir(), ...options }) {
  const place = before({ series, out });
  if (!place.ok) return place;
  const prepared = await prepare({ repo, root: options.root, tag, amendments: options.amendments, harnessFiles: options.harnessFiles });
  if (!prepared.ok) return prepared;
  const built = await dataFile({ series, repo, home, ...prepared.value, head: reads => artefactHead({ tool: TOOL, tag, tagCommit: prepared.value.reader.commit, rules: null, reads }) });
  if (!built.ok) return built;
  writeData({ out: place.value, data: built.value });
  return ok({ out: place.value, data: built.value });
}

/**
 * The tool. `options`: `series`, `out`, `repo` (the checkout holding the tag and the parent plan, default this one), `root` (where the harness files the tool imports are read), `tag`, `home`, `amendments` (a file) and the seam of a test (`harnessFiles`).
 * -> `{ exit, lines, data }`.
 */
export async function extract(options) {
  const done = await loggedRethrow(TOOL, () => run(options), options.log);
  if (done.ok === false) return { ...refusalOf(TOOL, done.reason), data: null };
  const d = done.value.data;
  return { exit: 0, lines: [`extract: ${d.sessions.length} sessions, ${d.pairs.length} pairs, date ${d.series.date} -> ${done.value.out}`], data: d };
}

// ---- the command ------------------------------------------------------------------------------------------------------------

const FLAGS = Object.freeze({ '--series': 'series', '--out': 'out' });

/** The flags: `ok({ series, out })` | `fail`. */
export const parseArgs = argv => parseFlags({ argv, flags: FLAGS, required: ['series'] });

async function main(argv) {
  const args = parseArgs(argv);
  const result = args.ok ? await extract(args.value) : refusalOf(TOOL, args.reason);
  process.stdout.write(`${result.lines.join('\n')}\n`);
  process.exitCode = result.exit;
}

if (isMainModule(import.meta.url)) await main(process.argv.slice(2));
