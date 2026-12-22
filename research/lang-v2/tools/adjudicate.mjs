#!/usr/bin/env node
// `node research/lang-v2/tools/adjudicate.mjs --series <dir> --step packets|classify|reveal|class|revised [--blind-id <id> --verdict <word> --reason <text>] [--task-repo <dir>] [--repo <dir> --tag <name> --root <dir> --amendments <file>]` (F3.S3, PR 12): the blind adjudication of a finished Stage 1 series, in five
// steps. `packets` makes one packet for each case of each data session that failed in a completed pass, masked, in <series>/adjudication-packets/ (the only folder the step-1 judge is given) and the map in <series>/adjudication/; `classify` records a step-1 answer
// (spec-ambiguity | not-ambiguous); `reveal` freezes step 1 and shows the sessions; `class` records a step-2 answer (product | harness); `revised` writes the revised verdicts (summary.json, revised.json) the record tools read. Both folders are refused inside any git
// worktree (the packets hold case text), and every file is written once. Exit 0 done | 4 a refusal, naming what.
//
// SAID PLAINLY (stories document section 3, condition 5): The adjudication's code is written after the data collection ends; its complete rules were registered before the first paid session, and they are the rules of this file.
// The tool has nothing to decide: the rules are `spikes/lang-explore/inputs/prereg/adjudication-rules.json` at the pre-registration tag, and a rule that file does not hold is a refusal.
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { refuseInsideWorktree } from '../../../spikes/minigit-bench/lib/git-guard.mjs';
import { REPO } from '../../../spikes/lang-explore/lib/paths.mjs';
import { readStageAmendments } from '../../../spikes/lang-explore/lib/stage-amendments.mjs';
import { loadStageSeries } from '../../../spikes/lang-explore/lib/stage-series.mjs';
import { writeDerived, importsProblem } from './boundary.mjs';
import { loadRules } from './adjudicate-rules.mjs';
import { dataSessionEntries, failingCases, readSessions } from './adjudicate-reader.mjs';
import { loadSpecs } from './adjudicate-specs.mjs';
import { buildPackets } from './adjudicate-packets.mjs';
import { evidenceOf } from './adjudicate-evidence.mjs';
import { leftoverProblem, packetsLines, publishPackets } from './adjudicate-publish.mjs';
import { TOOL_NAME, loadState } from './adjudicate-state.mjs';
import { classStep, classifyStep, revealStep } from './adjudicate-steps.mjs';
import { revisedStep } from './adjudicate-revised.mjs';
import { tagReader } from './tag-read.mjs';
import { AMENDMENTS_REL, PREREG_TAG, andThen, isMainModule, loggedRethrow, parseFlags, refusalOf } from './tool-common.mjs';

export const TOOL = TOOL_NAME;
/** Condition 5, as the rule file's `conditionFive` words it (a test holds the two equal). */
export const CONDITION_FIVE = 'The adjudication\'s code is written after the data collection ends; its complete rules were registered before the first paid session, and they are the rules of this file.';
export const STEPS = Object.freeze(['packets', 'classify', 'reveal', 'class', 'revised']);

const newBlindIdDefault = () => randomBytes(4).toString('hex');

/** The dated lines' text, once the tool's harness imports are the blobs of the base the text names. -> `ok(text)` | `fail`. */
async function checkedText({ repo, root, tag, amendments, harnessFiles }) {
  const text = readStageAmendments(amendments ?? path.join(repo, AMENDMENTS_REL));
  if (!text.ok) return text;
  const bad = await importsProblem({ tool: TOOL, root, repo, tag, text: text.value, ...(harnessFiles === undefined ? {} : { files: harnessFiles }) });
  return bad === null ? text : fail(bad);
}

const withRules = async reader => {
  const rules = await loadRules(reader);
  return rules.ok ? ok({ reader, rules: rules.value }) : rules;
};

/** What every step needs first: the series outside any worktree, the tag's reader, the dated lines with the import check, and the registered rules. -> `ok({ reader, rules })` | `fail`. */
async function prepare({ series, repo, root, tag, amendments, harnessFiles }) {
  const outside = refuseInsideWorktree(series, 'series directory');
  if (!outside.ok) return outside;
  const reader = await tagReader({ repo, tag });
  const text = await andThen(reader, () => checkedText({ repo, root, tag, amendments, harnessFiles }));
  return andThen(text, () => withRules(reader.value));
}

/** The task repository: the one given, else the one the series recorded at `init` (`inputs.json`, `taskRepo.root`), else null. */
function taskRepoOf({ series, given }) {
  if (given !== undefined) return given;
  try { return JSON.parse(readFileSync(path.join(series, 'inputs.json'), 'utf8')).taskRepo?.root ?? null; } catch { return null; }
}

/** The tasks that have a failing case among the sessions. */
const tasksWithPackets = sessions => [...new Set(sessions.filter(s => failingCases(s).length > 0).map(s => s.task))].sort();

/** The packets of the sessions, written: `ok({ lines })` | `fail`. */
async function packetsFrom({ ctx, sessions, evidence }) {
  const { series, rules, write } = ctx;
  const specs = await loadSpecs({ reader: ctx.reader, taskRepo: taskRepoOf({ series, given: ctx.taskRepo }), tasks: tasksWithPackets(sessions) });
  const built = await andThen(specs, found => buildPackets({ sessions, specs: found, added: rules.added, newBlindId: ctx.newBlindId }));
  const done = await andThen(built, value => publishPackets({ series, built: value, evidence, maskList: rules.maskList, write }));
  return andThen(done, () => ok({ lines: packetsLines({ built: built.value, maskList: rules.maskList, sessions: sessions.length, series }) }));
}

/** `packets`: -> `ok({ lines })` | `fail`. */
async function packetsStep(ctx) {
  const clash = leftoverProblem(ctx.series);
  if (clash !== null) return fail(clash);
  const entries = await andThen(loadStageSeries(ctx.series), loaded => ok(dataSessionEntries(loaded.map)));
  const read = await andThen(entries, found => readSessions({ series: ctx.series, entries: found }));
  return andThen(read, sessions => packetsFrom({ ctx, sessions, evidence: evidenceOf({ series: ctx.series, entries: entries.value }) }));
}

const STATE_STEPS = Object.freeze({ classify: classifyStep, reveal: revealStep, class: classStep });

/** The step with the state of the series' adjudication. -> `ok({ lines })` | `fail`. */
async function runStep(ctx) {
  if (ctx.step === 'packets') return packetsStep(ctx);
  if (ctx.step === 'revised') return revisedStep(ctx);
  const state = loadState(ctx.series);
  return state.ok ? STATE_STEPS[ctx.step]({ ...ctx, state: state.value }) : state;
}

const stepProblem = step => (STEPS.includes(step) ? null : `--step is one of ${STEPS.join(', ')} (got ${JSON.stringify(step)})`);

async function run({ series: given, step, repo = REPO, tag = PREREG_TAG, write = writeDerived, newBlindId = newBlindIdDefault, ...options }) {
  const problem = stepProblem(step);
  if (problem !== null) return fail(problem);
  const series = path.resolve(given);
  const prepared = await prepare({ series, repo, root: options.root, tag, amendments: options.amendments, harnessFiles: options.harnessFiles });
  return andThen(prepared, base => runStep({ ...base, ...options, series, step, repo, tag, write, newBlindId }));
}

/**
 * The tool. `options`: `series`, `step`, `blindId`, `verdict`, `reason` (the answers), `taskRepo`, `repo` (the checkout holding the tag, default this one), `root` (where the harness files the tool imports are read), `tag`, `amendments` (a file) and the seams of a test
 * (`harnessFiles`, `write`, `newBlindId`, `now`, `log`). -> `{ exit, lines }`.
 */
export async function adjudicate(options) {
  const done = await loggedRethrow(TOOL, () => run(options), options.log);
  return done.ok === false ? refusalOf(TOOL, done.reason) : { exit: 0, lines: done.value.lines };
}

// ---- the command ------------------------------------------------------------------------------------------------------------

const FLAGS = Object.freeze({ '--series': 'series', '--step': 'step', '--blind-id': 'blindId', '--verdict': 'verdict', '--reason': 'reason', '--task-repo': 'taskRepo', '--repo': 'repo', '--tag': 'tag', '--root': 'root', '--amendments': 'amendments' });

/** The flags: `ok({ series, step, ... })` | `fail`. */
export const parseArgs = argv => parseFlags({ argv, flags: FLAGS, required: ['series', 'step'] });

/** The text `--help` prints: what the tool is, its flags, and condition 5 in the words of the rule file. */
export const helpLines = () => [
  `adjudicate --series <dir> --step ${STEPS.join('|')} [--blind-id <id> --verdict <word> --reason <text>] [--task-repo <dir>] [--repo <dir> --tag <name> --root <dir> --amendments <file>]`,
  '--blind-id, --verdict and --reason are required by classify and class; --task-repo (else the series\' recorded one) holds the frozen specs the packets quote',
  '--repo (the checkout that holds the tag), --tag, --root (the checkout whose harness files the tool imports) and --amendments (the dated lines) default to this checkout, the pre-registration tag and its amendments file',
  'the blind adjudication of a finished Stage 1 series: packets, step 1, the reveal, step 2 and the revised verdicts',
  `step 1 words: spec-ambiguity | not-ambiguous; step 2 words: product | harness`,
  CONDITION_FIVE,
];

async function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) return { exit: 0, lines: helpLines() };
  const args = parseArgs(argv);
  return args.ok ? adjudicate({ ...args.value, now: () => new Date() }) : refusalOf(TOOL, args.reason);
}

if (isMainModule(import.meta.url)) {
  const result = await main(process.argv.slice(2));
  process.stdout.write(`${result.lines.join('\n')}\n`);
  process.exitCode = result.exit;
}
