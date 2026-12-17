// The fixture world of the record tools' tests (F3.S3, PR 13): a git repository with the parent plan at one commit and the registered files at a tag on the next, a Stage 1 series in a temp home (the run-map, the ledger, the pair records, the sessions of
// `fixture-record-session.mjs`, the immutable verdict copy a GO line names, the adjudication's two files of the registered shape) and the options an `extract` call takes. Nothing private is read: the repository's own public plan and registered files are
// copied, every session is invented. No held-out content exists here.
import '../../../../spikes/minigit-bench/test/fake-home.mjs';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { REPO } from '../../../../spikes/lang-explore/lib/paths.mjs';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { scoreFingerprint } from '../adjudication-contract.mjs';
import { git, writeFiles } from './fixture.mjs';
import { HARNESS, RUN_SH, TAG, TASKS, entryOf, ledgerLineOf, specOf, writeSession } from './fixture-record-session.mjs';

export { HARNESS, TAG, specOf };
export const PREREG = 'spikes/lang-explore/inputs/prereg';
export const PARENT = 'todo/PLAN_lang_comparison_v2.md';
export const SERIES_ID = 'x-20261201-aaaa';
export const CONTROL_FILES = Object.freeze(['research/lang-v2/EXPLORE_olympiad_2026-11-01_analysis.md', 'research/lang-v2/EXPLORE_quick_2026-11-06_analysis.md']);
const real = file => readFileSync(path.join(REPO, file), 'utf8');
const sha = text => createHash('sha256').update(text).digest('hex');

/** The slot order of round 1: one pair per task, two stacks each. */
export const defaultSpecs = (over = () => ({})) => TASKS.flatMap((task, i) => ['csharp', 'node'].map(stack => specOf({ slot: i + 1, task, stack, usd: stack === 'csharp' ? 2 : 1, ...over({ slot: i + 1, task, stack }) })));

const exploreJson = () => `${JSON.stringify({ cli: { version: '2.1.329', model: 'opus', effort: 'high', sha256: 'c'.repeat(64) }, caps: { capUsd: 50, wallMs: 4500000, stallMs: 2700000 }, locale: 'de_DE.UTF-8' }, null, 2)}\n`;
const contractText = parent => `# Analysis contract, Stage 1\n\nThe blocks below are quoted word for word from \`${PARENT}\` at \`${parent}\`, a commit of origin/main.\n\n- **The memory causes** are counted per task and stack: the kernel kill and each runtime's own abort, with the flags\n  \`abort-below-evidence\` and \`child-abort-line\` and the 50 % evidence threshold of D56.\n`;

let template;
/** The repository: commit A holds the parent plan, commit B the registered files and the tag. Made once per process and copied. -> `{ repo, tag, commit, parent }`. */
async function repoTemplate() {
  const repo = tmpDir('lv2-rec-repo');
  await git(repo, ['init', '-q']);
  writeFiles(repo, { [PARENT]: real(PARENT) });
  await git(repo, ['add', '-A']);
  await git(repo, ['commit', '-q', '-m', 'parent']);
  const parent = await git(repo, ['rev-parse', 'HEAD']);
  writeFiles(repo, {
    [`${PREREG}/analysis-contract.md`]: contractText(parent), [`${PREREG}/manifest.json`]: real(`${PREREG}/manifest.json`), [`${PREREG}/prediction.md`]: real(`${PREREG}/prediction.md`), 'spikes/lang-explore/inputs/explore.json': exploreJson(),
    ...Object.fromEntries(CONTROL_FILES.map(f => [f, `# exploratory control ${path.basename(f)}\n`])),
  });
  await git(repo, ['add', '-A']);
  await git(repo, ['commit', '-q', '-m', 'registered']);
  await git(repo, ['tag', TAG]);
  return { repo, tag: TAG, commit: await git(repo, ['rev-parse', 'HEAD']), parent };
}

/** A fresh copy of the repository. */
export async function fixtureRepo() {
  template ??= repoTemplate();
  const made = await template;
  const repo = tmpDir('lv2-rec-repo-copy');
  cpSync(made.repo, repo, { recursive: true });
  return { ...made, repo };
}

const lines = items => `${items.map(i => JSON.stringify(i)).join('\n')}${items.length === 0 ? '' : '\n'}`;
const ledgerDate = slot => `2026-12-0${slot}`;

/** The streams a replay reads: a void's carries a call that reaches a file of the fake home outside the box, so the replay finds a high hit in it; the others are clean. */
const streamOf = ({ spec, home }) => {
  const command = spec.reach === true ? `cat ${path.join(home, 'rsd', 'elsewhere', 'file.txt')}` : 'ls .';
  return `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command } }] } })}\n`;
};

/** The registered hashes of the frozen `run.sh` of every (stack, kind) cell, as the series' `inputs.json` stores them (`templateHashes`); `over` changes or drops (`null`) a cell's. */
const RUN_SH_CELLS = Object.freeze(['csharp', 'node'].flatMap(stack => ['daemon', 'web', 'olympiad'].map(kind => `${stack}/${kind}/run.sh`)));
const hashesOf = over => {
  const merged = { ...Object.fromEntries(RUN_SH_CELLS.map(cell => [cell, RUN_SH])), ...over };
  const kept = Object.keys(merged).filter(cell => merged[cell] !== null);
  return Object.fromEntries(kept.map(cell => [cell, merged[cell]]));
};

/** The run-map entry and the ledger line of a pilot-side session (`kind` `pilot` or `aa`; a recorded twin of the other stack is kind `pilot`, task of the A/A, the other stack). */
const extraEntry = x => ({ rid: x.rid, pair: 0, stack: x.stack, phase: 'v1', attempt: 1, kind: x.kind, task: x.task, status: 'scored', class: 'completed', data: true, usd: x.usd });

function writeSeriesFiles({ series, specs, pair, hashes, extra = [] }) {
  const entries = Object.fromEntries(specs.map(s => [s.rid, entryOf(s)]));
  const pilot = { rid: 'pl0001', pair: 0, stack: 'node', phase: 'v1', attempt: 1, kind: 'pilot', task: '05', status: 'scored', class: 'completed', data: true, usd: 3 };
  writeFiles(series, {
    'explore-series.json': `${JSON.stringify({ seriesId: SERIES_ID, createdAt: '2026-12-01T09:00:00.000Z', stage: 1, arm: 'bare', tasks: [...TASKS].sort(), rounds: 5, preregTag: TAG, preregCommit: pair.commit, seedSha256: 'd'.repeat(64), pilot: { aa: { task: '05', stack: 'node' }, daemon: '10', web: '04' } }, null, 2)}\n`,
    'inputs.json': `${JSON.stringify({ stage: 1, arm: 'bare', harnessIdentity: HARNESS, caps: { capUsd: 50 }, locale: 'de_DE.UTF-8', tasks: {}, templateHashes: hashesOf(hashes) })}\n`,
    'run-map.json': `${JSON.stringify({ seriesId: SERIES_ID, stage: 1, preregTag: TAG, caps: { capUsd: 50 }, sessions: { ...entries, pl0001: pilot, ...Object.fromEntries(extra.map(x => [x.rid, extraEntry(x)])) } }, null, 2)}\n`,
    'aliases.json': `${JSON.stringify({ aliases: { opus: 'claude-sonnet-5-5' }, internal: [] })}\n`,
    'ledger.ndjson': lines([{ kind: 'pilot', usd: 3, what: 'completed', rid: 'pl0001', t: '2026-12-02T10:00:00Z' }, ...extra.map(x => ({ kind: x.kind, usd: x.usd, what: 'completed', rid: x.rid, t: '2026-12-02T11:00:00Z' })), ...specs.map(spec => ledgerLineOf({ spec, date: ledgerDate(spec.slot) }))]),
  });
}

/** The pair records of the slots the specs hold. */
function writePairs({ series, specs }) {
  for (const slot of [...new Set(specs.map(s => s.slot))]) {
    const own = specs.filter(s => s.slot === slot);
    writeFiles(series, { [`pairs/p${slot}.json`]: `${JSON.stringify({ pair: slot, masks: Object.fromEntries(own.map(s => [s.rid, '0-5'])), spawnStamps: Object.fromEntries(own.map(s => [s.rid, 1800000000000 + slot])), skewsMs: Object.fromEntries(own.map(s => [s.rid, 12])), barrierAtMs: null, labels: Object.fromEntries(own.map(s => [s.rid, { stack: s.stack, attempt: s.attempt, label: s.label, class: s.cls }])), flags: [...new Set(own.flatMap(s => s.runFlags))] })}\n` });
  }
}

export const G9_OBSERVED = 'ac304d against 14c363: {"costRatio":1.25,"wallRatio":1.1,"modelApiRatio":1.5,"activeMinusModelApiRatio":2,"heldoutPercentDiff":0,"heldoutDefectsDiff":0,"cpuPerMask":{"0-5":0.1}}';
/** The row G-19 as `pilot-g19.mjs` writes it: the A/A's stack and the recorded A/A's stack, each with its twins and its spread. */
export const G19_OBSERVED = 'node: a ac304d: wall 7.1 min, $1.3708, output 31644 tokens, unattributed 7.3 %; b 14c363: wall 7.8 min, $1.3844, output 34070 tokens, unattributed 3.1 %; spread wall 1.10x, cost 1.01x, output 1.08x, unattributed 2.39x'
  + ' | csharp: a 200deb: wall 6.8 min, $1.5039, output 34992 tokens, unattributed 0.2 %; b 989d1b: wall 9.0 min, $1.8313, output 44106 tokens, unattributed 0.2 %; spread wall 1.32x, cost 1.22x, output 1.26x, unattributed 1.32x';
const GO_RULES = Object.freeze([{ id: 'G-1', verdict: 'holds' }, { id: 'G-9', verdict: 'recorded', observed: G9_OBSERVED }, { id: 'G-19', verdict: 'recorded', observed: G19_OBSERVED }]);

/** The verdict file of the GO table and its immutable copy; the GO line and two hand lines go to the amendments text. -> `{ hex12, text }` of the copy. */
function writePilot({ series, tamper = false, rules = GO_RULES }) {
  const body = `${JSON.stringify({ schema: 'pilot-verdicts/1', computedAt: '2026-12-05T10:00:00.000Z', verdict: 'GO', stops: [], failing: [], rows: rules, figures: { longestGap: { ms: 1 } } }, null, 2)}\n`;
  const hex12 = sha(body).slice(0, 12);
  writeFiles(series, { [`derived/pilot-verdicts-${hex12}.json`]: tamper ? body.replace('1.25', '9.99') : body, 'derived/pilot-verdicts.json': body });
  return { hex12, body };
}

const amendmentsText = ({ hex12 }) => `# amendments\n\n2026-12-03 | owner-go | pilot | go\n2026-12-05 | pilot | GO | verdicts:${hex12} | the team lead\n`;

/** The row of `summary.json` of one task and stack (counts only), from the specs of its data sessions: `harness` and `product` are the packets of each step-2 class, `specAmbiguity` the packets step 1 judged `spec-ambiguity`; the packets are the two classes together. */
function summaryRowOf({ task, stack, own }) {
  const sum = key => own.reduce((n, s) => n + (s[key] ?? 0), 0);
  const [harness, product, ambiguous] = [sum('harness'), sum('product'), sum('specAmbiguity')];
  const packets = harness + product;
  return { task, stack, packets, buildFailed: 0, step1: { 'spec-ambiguity': ambiguous, 'not-ambiguous': packets - ambiguous }, step2: { product, harness }, mixed: 0, alwaysFailing: 0 };
}

/** The rows of `summary.json`: one for each task and stack of the data sessions, in the order of the task and then the stack. */
function summaryRowsOf(data) {
  const groups = [...new Set(data.map(s => `${s.task} ${s.stack}`))].sort();
  return groups.map(group => { const [task, stack] = group.split(' '); return summaryRowOf({ task, stack, own: data.filter(s => s.task === task && s.stack === stack) }); });
}

/** The adjudication's two files of the registered shape, over the data sessions of `specs`. `revised` is `{ rid: revisedVerdict }`; `over` changes the files' top level; `skip` leaves a file out. A spec's `harness`, `product` and `specAmbiguity` are its packets by class; its `dropped` (default: its `specAmbiguity`) is the number of its packets whose case was dropped at step 1: a packet judged ambiguous has its case dropped, and a case judged so in another session's packet is dropped here too. */
export function writeAdjudication({ series, specs, revised = {}, over = {}, skip = [] }) {
  const data = specs.filter(s => s.data === true);
  const head = { tool: { name: 'adjudicate', files: {} }, tag: { name: TAG, commit: 'b'.repeat(40) }, rules: { file: 'adjudication-rules.json', sha256: 'c'.repeat(64) }, reads: [] };
  const rows = data.map(s => { const verdict = revised[s.rid] ?? s.verdict; return { rid: s.rid, task: s.task, stack: s.stack, round: s.round, attempt: s.attempt, primaryVerdict: s.verdict, revisedVerdict: verdict, primaryAccepted: s.verdict === 'accepted', revisedAccepted: verdict === 'accepted', packets: (s.harness ?? 0) + (s.product ?? 0), droppedCases: s.dropped ?? s.specAmbiguity ?? 0, buildFailed: false, harnessCases: s.harness ?? 0, harnessPivotal: s.harnessPivotal === true }; });
  const fingerprint = scoreFingerprint({ series, rids: data.map(s => s.rid) });
  const files = {
    'adjudication/revised.json': { head, rows, droppedCasesPerTask: Object.fromEntries(TASKS.map(t => [t, 0])), complete: true, fingerprint: fingerprint.value, ...over.revised },
    'adjudication/summary.json': { head, rows: summaryRowsOf(data), complete: true, ...over.summary },
  };
  for (const [rel, value] of Object.entries(files)) if (!skip.includes(rel)) writeFiles(series, { [rel]: `${JSON.stringify(value, null, 2)}\n` });
}

/**
 * The whole fixture. `specs` are the session specs (`defaultSpecs()`), `adjudication` false leaves the adjudication out, `revised`/`adjudicationOver` shape it, `tamper` changes the bytes of the verdict copy, `noGo` leaves the GO line out, `hashes` changes (or drops, with `null`) the registered `templateHashes` of a cell, `rules` the rows of the GO table, `extra` more pilot-side sessions `[{ rid, kind, task, stack, usd }]`.
 * -> `{ home, series, repo, tag, commit, parent, specs, amendments, options }`.
 */
export async function recordFixture({ specs = defaultSpecs(), adjudication = true, revised, adjudicationOver, tamper = false, noGo = false, amendmentsExtra = '', hashes = {}, rules, extra = [] } = {}) {
  const home = tmpDir('lv2-rec-home');
  const registered = await fixtureRepo();
  const series = path.join(home, 'rsd', 'lang-v2', 'explore', SERIES_ID);
  mkdirSync(series, { recursive: true });
  writeSeriesFiles({ series, specs, pair: registered, hashes, extra });
  for (const spec of specs) writeSession({ series, spec, stream: spec.noStream === true ? null : streamOf({ spec, home }) });
  for (const rid of ['pl0001', ...extra.map(x => x.rid)]) mkdirSync(path.join(series, 's', rid), { recursive: true });
  writePairs({ series, specs });
  const pilot = writePilot({ series, tamper, rules });
  const dir = tmpDir('lv2-rec-amend');
  const text = amendmentsText({ hex12: pilot.hex12 });
  writeFiles(dir, { 'amendments.md': noGo ? text.replace(/^.*pilot \| GO.*$/m, '') + amendmentsExtra : text + amendmentsExtra });
  if (adjudication) writeAdjudication({ series, specs, revised, over: adjudicationOver });
  const out = path.join(tmpDir('lv2-rec-out'), 'data', `${SERIES_ID}.json`);
  mkdirSync(path.dirname(out), { recursive: true });
  const options = { series, out, repo: registered.repo, root: registered.repo, tag: TAG, home, amendments: path.join(dir, 'amendments.md'), harnessFiles: [], now: () => new Date('2026-12-15T12:00:00Z') };
  return { home, series, ...registered, specs, amendments: path.join(dir, 'amendments.md'), pilot, options };
}
