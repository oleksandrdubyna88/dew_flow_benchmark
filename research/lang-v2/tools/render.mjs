#!/usr/bin/env node
// `node research/lang-v2/tools/render.mjs --data <file> [--out <dir>] [--check]` (F3.S3, PR 13, item 4): the whole report is generated. It reads ONE data file (`extract.mjs`'s) and `report-template.md`, and nothing else: no series folder, no git, no clock, no parent
// plan (the quotes and the date are in the data file). The output is `RESULTS_lang_v2_stage1_<yyyy-mm-dd>.md` in `--out` (default `research/lang-v2/`), the date being the data file's. With `--check` it writes nothing and exits 1 when the committed report is not what
// it would write. Exit 0 written (or equal) | 1 the committed report differs | 4 a refusal, naming what.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { resolverOf } from './render-blocks.mjs';
import { fillTemplate } from './render-template.mjs';
import { SCHEMA } from './extract-schema.mjs';
import { schemaProblem } from './render-schema.mjs';
import { isMainModule, parseFlags, refusalOf } from './tool-common.mjs';

export const TOOL = 'render';
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATE = path.join(HERE, 'report-template.md');
const DEFAULT_OUT = path.resolve(HERE, '..');
export const reportName = date => `RESULTS_lang_v2_stage1_${date}.md`;

/** The data file: `ok(data)` | `fail`. */
function readData(file) {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    if (data.schema !== SCHEMA) return fail(`${file} is not a record data file (its schema is ${JSON.stringify(data.schema)}, not ${SCHEMA})`);
    const bad = schemaProblem(data);
    return bad === null ? ok(data) : fail(`${file}: ${bad}`);
  } catch (e) { return fail(`${file} cannot be read as the data file: ${e.code ?? e.message}`); }
}

/** The report's text: `ok(text)` | `fail`. */
export function reportOf({ data, template = TEMPLATE }) {
  const text = fillTemplate({ template: readFileSync(template, 'utf8'), resolve: resolverOf(data) });
  return text.ok ? ok(`${text.value.trimEnd()}\n`) : text;
}

/** What `--check` says of the committed report: `null` when it equals `text`. */
function checkProblem({ file, text }) {
  if (!existsSync(file)) return `${file} does not exist: the report is not committed`;
  return readFileSync(file, 'utf8') === text ? null : `${file} is not what the render writes from the data file: run render.mjs and commit the result`;
}

function writeReport({ file, text }) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}

/** With `--check` the problem of the committed report (nothing is written); else the report is written, and there is none. */
function settle({ check, file, text }) {
  if (check) return checkProblem({ file, text });
  writeReport({ file, text });
  return null;
}

/** The refusal or the line of a finished render. */
const finish = ({ check, file, problem }) => (problem === null ? { exit: 0, lines: [`render: ${check ? 'the committed report is what the render writes' : 'wrote'} ${file}`] } : { exit: 1, lines: [`render --check: ${problem}`] });

/** The tool. `options`: `data` (the data file), `out` (a folder), `check`, `template` (a seam of a test). -> `{ exit, lines, text }`. */
export function render({ data: dataFile, out = DEFAULT_OUT, check = false, template = TEMPLATE }) {
  const data = readData(dataFile);
  const text = data.ok ? reportOf({ data: data.value, template }) : data;
  if (!text.ok) return { ...refusalOf(TOOL, text.reason), text: null };
  const file = path.join(out, reportName(data.value.series.date));
  return { ...finish({ check, file, problem: settle({ check, file, text: text.value }) }), text: text.value };
}

const FLAGS = Object.freeze({ '--data': 'data', '--out': 'out' });

/** The flags: `ok({ data, out, check })` | `fail`. `--check` stands alone. */
export function parseArgs(argv) {
  const check = argv.includes('--check');
  const found = parseFlags({ argv: argv.filter(a => a !== '--check'), flags: FLAGS, required: ['data'] });
  return found.ok ? ok({ ...found.value, check }) : found;
}

function main(argv) {
  const args = parseArgs(argv);
  const result = args.ok ? render(args.value) : refusalOf(TOOL, args.reason);
  process.stdout.write(`${result.lines.join('\n')}\n`);
  process.exitCode = result.exit;
}

if (isMainModule(import.meta.url)) main(process.argv.slice(2));
