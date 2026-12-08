#!/usr/bin/env node
// `node research/lang-v2/tools/pilot-verdicts.mjs --series <dir> [--amendments <file>] [--rehearsal <dir>] [--who <name>]` (F3.S2, PR 7): the pilot's GO table, G-1 to G-18 of `pilot-rules.json`, COMPUTED from the series' stored files and the dated
// lines of the registered amendments. The rules are read at the pre-registration tag's commit and applied as written: a row or a rule the file leaves open is a refusal, never a default. Read only but for its artefact:
//   <series>/derived/pilot-verdicts.json                  rewritten at each run
//   <series>/derived/pilot-verdicts-<12 hex>.json         the same bytes, immutable; `<12 hex>` is the first 12 of their sha256 and is what the GO line names
// Exit 0 GO, 2 NO GO or STOP, 4 a refusal. The GO line is printed only on GO, after the artefact was written, and the tool writes no line itself. It prints the longest quiet gap and the longest wall of the pilot, for the one `caps` line.
// The tool stands outside the harness identity (`boundary.mjs`): it imports harness files and never changes one, and it refuses when one of them is not the tag's blob.
import os from 'node:os';
import path from 'node:path';
import { EXIT } from '../../../spikes/minigit-bench/lib/bare-exit.mjs';
import { REPO } from '../../../spikes/lang-explore/lib/paths.mjs';
import { parseStageAmendments, readStageAmendments } from '../../../spikes/lang-explore/lib/stage-amendments.mjs';
import { loadStageSeries } from '../../../spikes/lang-explore/lib/stage-series.mjs';
import { artefactHead, importsProblem, sha256Of, writeDerived } from './boundary.mjs';
import { decide, endingLines, exitOf, renderTable, wallAndStallLines } from './pilot-go.mjs';
import { pilotTable } from './pilot-table.mjs';
import { fingerprintsOf, linkProblem } from './reads.mjs';
import { sessionReadPaths } from './session-facts.mjs';
import { loadPilotRules, RULES_FILE } from './pilot-rules.mjs';
import { AMENDMENTS_REL, PREREG_TAG, andThen, isMainModule, loggedRethrow, parseFlags, refusalOf } from './tool-common.mjs';
import { tagReader } from './tag-read.mjs';
import { tagInputs } from './tag-inputs.mjs';

export const TOOL = 'pilot-verdicts';

const refusal = sentence => refusalOf(TOOL, sentence);

/** The dated lines' text: the file named by `--amendments`, else the registered amendments of the checkout. -> `ok(text)` | `fail`. */
const amendmentsText = ({ amendments, repo }) => readStageAmendments(amendments ?? path.join(repo, AMENDMENTS_REL));

/** The fingerprints of everything the run read: the registered files at the tag, the dated lines, the series' files and each session's files. */
function readsOf({ series, contexts, tagReads, text, more }) {
  const rels = ['explore-series.json', 'inputs.json', 'run-map.json', 'ledger.ndjson', 'aliases.json'];
  const sessions = [...contexts.entries.twinAttempts, ...contexts.entries.pilotAttempts].map(entry => sessionReadPaths({ series, entry }));
  const own = fingerprintsOf({ root: series, rels: [...rels, ...sessions.flatMap(s => [...s.files, ...s.folders])] }).map(f => ({ ...f, path: `series:${f.path}` }));
  return [...tagReads, { path: 'amendments', sha256: sha256Of(text) }, ...own, ...more];
}

/** The artefact: the boundary's head, then what the run decided. */
function reportOf({ head, loaded, contexts, rows, decision, figures, date, text, malformed }) {
  return {
    ...head, schema: 'pilot-verdicts/1', computedAt: date, series: loaded.map.seriesId, amendments: { sha256: sha256Of(text) }, verdict: decision.verdict, stops: decision.stops, failing: decision.failing, rows, t3Rule: rows.find(r => r.id === 'G-4')?.t3Rule, figures,
    sessions: { twins: contexts.last.aa.map(f => f.rid), pilot: contexts.last.pilot.map(f => f.rid), recorded: contexts.recorded.map(f => f.rid) }, malformed,
  };
}

/** Write the artefact and its immutable copy: `ok({ hex12 })` | `fail`. */
function writeReport({ series, report }) {
  const text = `${JSON.stringify(report, null, 2)}\n`;
  const hex12 = sha256Of(text).slice(0, 12);
  const copy = writeDerived({ series, rel: `derived/pilot-verdicts-${hex12}.json`, text, once: true });
  const main = copy.ok ? writeDerived({ series, rel: 'derived/pilot-verdicts.json', text }) : copy;
  return main.ok ? { ok: true, hex12 } : main;
}

/** The dated lines' text, once the tool's harness imports are the blobs of the base the text names (the tag, or the commit the newest dated harness line accepted: `importsProblem`). -> `ok(text)` | a refusal. */
async function checkedText({ repo, root, tag, amendments, harnessFiles }) {
  const text = amendmentsText({ amendments, repo });
  if (!text.ok) return text;
  const bad = await importsProblem({ tool: TOOL, root, repo, tag, text: text.value, ...(harnessFiles === undefined ? {} : { files: harnessFiles }) });
  return bad === null ? text : { ok: false, reason: bad };
}

/** What the tool needs from the tag and the checkout before it reads the series: `ok({ reader, rules, data, text, lines })` | a refusal. */
async function prepare({ repo, root, tag, amendments, harnessFiles, rulesSha256 }) {
  const reader = await tagReader({ repo, tag });
  if (!reader.ok) return reader;
  const text = await checkedText({ repo, root, tag, amendments, harnessFiles });
  if (!text.ok) return text;
  const [rules, data] = [await loadPilotRules(reader.value, rulesSha256), await tagInputs(reader.value, repo)];
  const first = [rules, data].find(r => !r.ok);
  return first ?? { ok: true, value: { reader: reader.value, rules: rules.value, data: data.value, text: text.value, lines: parseStageAmendments(text.value) } };
}

/**
 * The tool. `options`: `repo` (the checkout, default this one), `tag`, `home`, `amendments` (a file), `rehearsal` (a series folder), `who`, `now`, and the seams of a test (`harnessFiles`, `smoke`, `gated`, `rulesSha256`). -> `{ exit, lines }`.
 */
export const pilotVerdicts = args => loggedRethrow(TOOL, () => runTool(args), args.log);

/** The series' own top files, which a tool reads before anything else. */
const TOP_FILES = Object.freeze(['explore-series.json', 'inputs.json', 'run-map.json', 'ledger.ndjson', 'aliases.json']);

/** The series' own files first (a link is refused before anything is read), then the series itself: `ok(loaded)` | `fail`. */
function loadChecked(series) {
  const linked = linkProblem({ root: series, rels: TOP_FILES });
  return linked === null ? loadStageSeries(series) : { ok: false, reason: linked };
}

async function runTool({ series, ...options }) {
  const { repo = REPO, tag = PREREG_TAG } = options;
  const run = prepared => andThen(loadChecked(series), loaded => andThen(pilotTable({ series, loaded, prepared, options: { home: os.homedir(), ...options, repo } }), table => finish({ series, loaded, prepared, table: { ...table, tagReads: prepared.data.tagReads }, options: { ...options, repo } })));
  const out = await andThen(prepare({ repo, root: options.root, tag, amendments: options.amendments, harnessFiles: options.harnessFiles, rulesSha256: options.rulesSha256 }), run);
  return out.ok === false ? refusal(out.reason) : out;
}

/** The decision, the artefact and the print. */
function finish({ series, loaded, prepared, table, options }) {
  const { reader, rules, data, text, lines } = prepared;
  const decision = decide({ rows: table.rows, rules });
  const reads = readsOf({ series, contexts: table.contexts, tagReads: table.tagReads, text, more: table.reads });
  const head = artefactHead({ tool: TOOL, tag: reader.tag, tagCommit: reader.commit, rules: { file: RULES_FILE, sha256: sha256Of(rules.bytes) }, reads });
  const date = (options.now?.() ?? new Date()).toISOString();
  const report = reportOf({ head, loaded, contexts: table.contexts, rows: table.rows, decision, figures: table.figures, date, text, malformed: [...lines.malformed, ...lines.v1.malformed] });
  const written = writeReport({ series, report });
  const out = renderTable({ report, wallLines: wallAndStallLines({ figures: table.figures, wallMs: table.caps.wallMs }) });
  if (!written.ok) return { exit: EXIT.config, lines: [...out, `pilot-verdicts refuses: ${written.reason}`] };
  return { exit: exitOf(decision.verdict), lines: [...out, ...endingLines({ verdict: decision.verdict, written: true, date: date.slice(0, 10), hex12: written.hex12, who: options.who ?? '<who>' })] };
}

// ---- the command ------------------------------------------------------------------------------------------------------------

const FLAGS = Object.freeze({ '--series': 'series', '--amendments': 'amendments', '--rehearsal': 'rehearsal', '--who': 'who' });

/** The flags: `ok({ series, amendments, rehearsal, who })` | `fail`. */
export const parseArgs = argv => parseFlags({ argv, flags: FLAGS, required: ['series'] });

async function main(argv) {
  const args = parseArgs(argv);
  const result = args.ok ? await pilotVerdicts(args.value) : refusal(args.reason);
  process.stdout.write(`${result.lines.join('\n')}\n`);
  process.exitCode = result.exit;
}

if (isMainModule(import.meta.url)) await main(process.argv.slice(2));
