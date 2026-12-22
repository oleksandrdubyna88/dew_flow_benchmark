// The fixture world of the blind adjudication tool's tests (F3.S3, PR 12): a Stage 1 series of invented sessions in a temp home (PR 13's `fixture-record.mjs` lays the run-map, the records and the ledger; this module writes the pass files the tool reads, case
// by case, as the runner records them), a repository whose tag holds the registered rules and the spec states (the repository's own public rule file, a synthetic spec-states file), and a small task repository whose freeze tag holds an invented spec for each task.
// Nothing private is read: every case id, requirement sentence, evidence text and runtime word here is invented. No held-out content exists.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { REPO } from '../../../../spikes/lang-explore/lib/paths.mjs';
import { profileOfPass, verdictOf } from '../../../../spikes/lang-explore/lib/verdict.mjs';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { adjudicate } from '../adjudicate.mjs';
import { HARNESS_IMPORTS } from '../boundary.mjs';
import { evidenceNow } from '../adjudicate-evidence.mjs';
import { defaultSpecs, recordFixture, specOf } from './fixture-record.mjs';
import { PREREG, REGISTERED, TAG, fixtureRepo, git, writeFiles } from './fixture.mjs';
import { TASKS } from './fixture-record-session.mjs';

export { TAG, defaultSpecs, specOf };
export const RULES_REL = 'spikes/lang-explore/inputs/prereg/adjudication-rules.json';
export const SPEC_STATES_REL = 'spikes/lang-bench/inputs/specs.d/spec-states.json';
export const FREEZE_TAG = 'freeze-test';
export const REQUIREMENTS = Object.freeze(['R1', 'R2', 'R3', 'R4']);
export const REASON_ONE = 'REASON-ONE the first judge\'s words';
export const REASON_TWO = 'REASON-TWO the second judge\'s words';
const sha = text => createHash('sha256').update(text).digest('hex');
const slugOf = task => `${task}-invented-task`;
const specPathOf = task => `todo/tasks/${slugOf(task)}.md`;

/** The invented spec of a task: four requirement paragraphs, each with a sentence that names its task and its id, so a test can tell which sentence a packet carries. */
export const specTextOf = task => `# Task ${task}\n\n## 1. The gate\n\n${REQUIREMENTS.map(r => `**${r}.** Sentence ${r} of task ${task} says the gate opens at dawn.\n`).join('\n')}`;

/** The sentence a packet must carry for a requirement of a task, as `parseSpec` reads the paragraph. */
export const sentenceOf = (task, r) => `**${r}.** Sentence ${r} of task ${task} says the gate opens at dawn.`;

const statesOf = () => ({
  freeze: { tag: FREEZE_TAG },
  specs: Object.fromEntries(TASKS.map(task => [task, { path: specPathOf(task), sha256: sha(specTextOf(task)), state: 'frozen', rIds: [...REQUIREMENTS] }])),
});

/** The task repository: one commit holding every invented spec, tagged with the freeze tag. -> its folder. */
async function taskRepo() {
  const repo = tmpDir('lv2-adj-task-repo');
  await git(repo, ['init', '-q']);
  writeFiles(repo, Object.fromEntries(TASKS.map(task => [specPathOf(task), specTextOf(task)])));
  await git(repo, ['add', '-A']);
  await git(repo, ['commit', '-q', '-m', 'the invented specs']);
  await git(repo, ['tag', FREEZE_TAG]);
  return repo;
}

const MANIFEST_REL = `${PREREG}/manifest.json`;
/** The harness files the tool imports, copied from the repository, so that a repository holding them at its tag is also a `--root` whose files are the tag's blobs (the real command, run on a fixture). */
const harnessCopies = () => Object.fromEntries(HARNESS_IMPORTS.adjudicate.map(file => [file, readFileSync(path.join(REPO, file), 'utf8')]));

/**
 * The repository the tool reads its registered files from: the real rule file of the repository, and the spec states of the invented specs, both at the tag, and the manifest naming the rule file's sha256 (`registeredSha` says another one).
 * `rules` changes the rule file's parsed content before it is committed. `harness` adds the harness files the tool imports.
 */
export async function rulesRepo({ rules = r => r, states = s => s, registeredSha, harness = false } = {}) {
  const real = JSON.parse(readFileSync(path.join(REPO, RULES_REL), 'utf8'));
  const text = `${JSON.stringify(rules(real), null, 2)}\n`;
  const manifest = JSON.parse(REGISTERED[MANIFEST_REL]);
  manifest.identities.adjudicationRules = registeredSha ?? sha(text);
  const over = { [RULES_REL]: text, [SPEC_STATES_REL]: `${JSON.stringify(states(statesOf()), null, 2)}\n`, [MANIFEST_REL]: `${JSON.stringify(manifest, null, 2)}\n`, ...(harness ? harnessCopies() : {}) };
  return fixtureRepo({ over });
}

// ---- the cases ---------------------------------------------------------------------------------------------------------------------

const VISIBLE = Object.freeze(['s01', 's02']);
export const heldIds = task => [1, 2, 3].map(i => `hq${task}x${i}`);
export const suiteOf = task => [...VISIBLE, ...heldIds(task)];

const STDERR_NONE = { known: false, why: 'not captured' };
const MEMORY_QUIET = { peakBytes: 100, maxBytes: 200, oomKill: 0, runtimeAbort: null, abortBelowEvidence: false, childAbortLine: false };

/** One case as the runner records it: `status`, `reason`, the requirement ids, the evidence, and the lifecycle with the memory record and the stderr tail. `over` changes any of them (`memory` merges into the memory record). */
export function runnerCase(id, over = {}) {
  const { memory = {}, stderr = null, ...rest } = over;
  const pass = (over.status ?? 'PASS') === 'PASS';
  const tail = stderr === null ? STDERR_NONE : { known: true, bytes: stderr.length, truncated: false, tail: stderr };
  return {
    id, status: 'PASS', reason: pass ? '' : 'wrong answer', rIds: ['R1'], comparison: pass ? null : 'expected one line, got two', entries: pass ? null : { expected: 'one line', observed: [{ kind: 'reply', text: 'two lines' }] }, firstMismatch: pass ? null : { step: 3 },
    lifecycle: { memory: { ...MEMORY_QUIET, ...memory }, stderr: tail }, wallMs: 10, ...rest,
  };
}

/** A failing case of the plan. */
export const failing = (id, over = {}) => ({ id, ...over, status: 'FAIL' });

const passCases = ({ task, failures }) => {
  const byId = new Map(suiteOf(task).map(id => [id, runnerCase(id)]));
  for (const f of failures) byId.set(f.id, runnerCase(f.id, f));
  return [...byId.values()];
};

const boxOf = spec => ({ known: true, LANG: spec.culture.scoring, LC_ALL: spec.culture.scoring, envKeys: [], heap: {} });
const passName = ({ n, attempt }) => `p${String(n).padStart(2, '0')}-${profileOfPass(n).name}-a${attempt}.json`;

/** The attempts of one pass of a session as `{ attempt, kind, failures }`: by default one completed attempt that holds the failures `plan` names. `attempts` says another list of kinds (`environment` ones hold the plan's `strays`, which no one may read as a failure). */
function attemptsOf({ spec, n, plan, attempts }) {
  const kinds = attempts({ spec, n });
  return kinds.map((kind, i) => ({ attempt: i + 1, kind, failures: kind === 'completed' ? plan({ spec, n }) : (plan.strays?.({ spec, n }) ?? []) }));
}

const attemptBody = ({ spec, n, attempt }) => (attempt.kind === 'completed'
  ? { kind: 'completed', box: boxOf(spec), observedCpus: '6-7', record: { cases: passCases({ task: spec.task, failures: attempt.failures }) } }
  : { kind: 'environment', reason: 'the box was not ready', observedCpus: '6-7', record: { cases: passCases({ task: spec.task, failures: attempt.failures }) } });

/** The ten passes of a session in the shape the harness's verdict rule reads: completed attempts with a case verdict per case, environment ones with nothing. */
const verdictPassesOf = ({ spec, plan, attempts }) => Array.from({ length: 10 }, (_, i) => ({
  n: i + 1,
  attempts: attemptsOf({ spec, n: i + 1, plan, attempts }).map(a => (a.kind === 'completed' ? { attempt: a.attempt, kind: a.kind, cases: passCases({ task: spec.task, failures: a.failures }).map(c => ({ verdict: c.status === 'PASS' ? 'pass' : 'fail' })) } : { attempt: a.attempt, kind: a.kind })),
}));

/** The spec of a data session, its verdict and flag as the harness's verdict rule gives them over the planned passes (the record the fixture writes then agrees with the pass files). */
function judged({ spec, plan, attempts }) {
  if (spec.data !== true) return spec;
  const verdict = spec.buildFailed === true ? 'rejected' : verdictOf({ build: { ok: true }, passes: verdictPassesOf({ spec, plan, attempts }) }).verdict;
  return { ...spec, verdict, accepted: verdict === 'accepted', passes: spec.buildFailed === true ? 0 : 10 };
}

// ---- the series ---------------------------------------------------------------------------------------------------------------------

const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const writeJson = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

/** Replace the pass files of a session with the planned ones, and tell the record the attempts there are. */
function writeSessionPasses({ series, spec, plan, attempts }) {
  const dir = path.join(series, 's', spec.rid);
  const folder = path.join(dir, 'score', 'passes');
  rmSync(folder, { recursive: true, force: true });
  if (spec.buildFailed === true) return writeJson(path.join(dir, 'score', 'build.json'), { treeSha256: 'a'.repeat(64), ok: false, exit: 1, runSh: { known: false, why: 'the build failed' } });
  mkdirSync(folder, { recursive: true });
  const shown = [];
  for (let n = 1; n <= 10; n += 1) {
    const list = attemptsOf({ spec, n, plan, attempts });
    for (const attempt of list) writeJson(path.join(folder, passName({ n, attempt: attempt.attempt })), attemptBody({ spec, n, attempt }));
    shown.push({ n, profile: profileOfPass(n).name, cpus: profileOfPass(n).cpus, attempts: list.map(a => ({ attempt: a.attempt, kind: a.kind, ms: 100 })) });
  }
  const recordFile = path.join(dir, 'record.json');
  const record = readJson(recordFile);
  if (record.explore.passes !== undefined) record.explore.passes = { known: true, value: shown.filter(p => p.attempts.some(x => x.kind === 'completed')).length };
  writeJson(path.join(dir, 'score', 'verdict.json'), { passes: shown });
  writeJson(recordFile, record);
}

const onePass = () => ['completed'];

/**
 * The whole fixture. `specs` are the session specs (`defaultSpecs()`; `buildFailed: true` on a spec makes its build fail), `plan({ spec, n })` the failing cases of pass `n` of a session (a function with an optional `strays` member for the cases an environment attempt holds),
 * `attempts({ spec, n })` the kinds of the attempts of a pass, `rules` and `states` change the registered files. -> `{ ...recordFixture, tool, taskRepo, options, extractOptions, specs }`: `options` is what `adjudicate` takes and `extractOptions` what PR 13's `extract` takes.
 */
export async function adjFixture({ specs = defaultSpecs(), plan = () => [], attempts = onePass, rules, states, registeredSha, harness } = {}) {
  const planned = specs.map(spec => judged({ spec, plan, attempts }));
  const record = await recordFixture({ specs: planned, adjudication: false });
  for (const spec of planned.filter(s => s.data === true || s.passes > 0)) writeSessionPasses({ series: record.series, spec, plan, attempts });
  const [tool, task] = [await rulesRepo({ rules, states, registeredSha, harness }), await taskRepo()];
  const options = { series: record.series, repo: tool.repo, root: tool.repo, tag: TAG, taskRepo: task, amendments: record.amendments, harnessFiles: [], now: () => new Date('2026-12-17T08:30:00Z'), newBlindId: blindIds() };
  return { ...record, specs: planned, tool, taskRepo: task, options, extractOptions: record.options };
}

/** A sequence of blind ids that cannot repeat (the tool's own are random). */
function blindIds() {
  let counter = 0;
  return () => { counter += 1; return `b${counter.toString(16).padStart(7, '0')}`; };
}

export const run = (f, step, over = {}) => adjudicate({ ...f.options, step, ...over });
export const must = async (f, step, over) => { const r = await run(f, step, over); if (r.exit !== 0) throw new Error(`${step} refused: ${r.lines.join(' | ')}`); return r; };
export const refused = async (f, step, over) => { const r = await run(f, step, over); if (r.exit !== 4) throw new Error(`${step}: exit ${r.exit} (a refusal is exit 4): ${r.lines.join(' | ')}`); return r.lines.join('\n'); };

/** Every file under `root` with its text, keyed by the path from `root`. */
export const filesUnder = root => Object.fromEntries((existsSync(root) ? readdirSync(root, { recursive: true, withFileTypes: true }) : []).filter(e => e.isFile()).map(e => [path.relative(root, path.join(e.parentPath, e.name)), readFileSync(path.join(e.parentPath, e.name), 'utf8')]));

/** The packets in the packets folder, by blind id (the mask list is not one), and the map. */
export function packetsOf(series) {
  const dir = path.join(series, 'adjudication-packets');
  const names = readdirSync(dir).filter(n => n !== 'masks.json');
  return Object.fromEntries(names.map(n => [n.replace(/\.json$/, ''), readJson(path.join(dir, n))]));
}
export const mapOf = series => readJson(path.join(series, 'adjudication', 'map.json'));
export const adjudicationFile = (series, name) => readJson(path.join(series, 'adjudication', name));

/** The blind id of the packet of a case in a session, by the map. */
export const blindOf = ({ series, rid, caseId }) => Object.entries(mapOf(series).entries).find(([, e]) => e.rid === rid && e.caseId === caseId)?.[0];

/** Answer every packet of step 1 (`verdicts` by `[rid, caseId]` key `rid/caseId`; the rest get `not-ambiguous`). */
export async function answerStep1(f, verdicts = {}) {
  for (const [blindId, e] of Object.entries(mapOf(f.series).entries)) await must(f, 'classify', { blindId, verdict: verdicts[`${e.rid}/${e.caseId}`] ?? 'not-ambiguous', reason: REASON_ONE });
}

/** Answer every packet of step 2 (`classes` by `rid/caseId`; the rest get `product`). */
export async function answerStep2(f, classes = {}) {
  for (const [blindId, e] of Object.entries(mapOf(f.series).entries)) await must(f, 'class', { blindId, verdict: classes[`${e.rid}/${e.caseId}`] ?? 'product', reason: REASON_TWO });
}

/** Packets, step 1, the reveal, step 2: the state `revised` needs. */
export async function toRevised(f, { step1 = {}, step2 = {} } = {}) {
  await must(f, 'packets');
  await answerStep1(f, step1);
  await must(f, 'reveal');
  await answerStep2(f, step2);
}

/** Make `map.json` hold the evidence of the series as it is now (a test of the checks that stand behind the evidence check: a map that was sealed over changed files). */
export function reseal(f) {
  const file = path.join(f.series, 'adjudication', 'map.json');
  writeFileSync(file, `${JSON.stringify({ ...readJson(file), evidence: evidenceNow(f.series).value }, null, 2)}\n`);
}
