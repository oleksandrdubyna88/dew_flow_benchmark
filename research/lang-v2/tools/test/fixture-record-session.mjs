// One session of a fixture series for the record tools' tests (F3.S3, PR 13): the run-map entry, the ledger line and the files of the session folder, laid out as the frozen harness lays them out (the record of v1 with its `explore` section, `meta.json`,
// `stage-facts.json`, `score/build.json`, `score/passes/*`, `argv.json`, `stream.ndjson`). Every byte is invented. The held-out case ids here are made-up marks (`hx...`) so a test can look for them in an output.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { layoutPaths } from '../../../../spikes/minigit-bench/lib/sandbox.mjs';

export const HARNESS = 'e'.repeat(64);
export const TAG = 'prereg/lang-v2-test';
export const RUN_SH = 'f'.repeat(64);
export const CULTURE = 'de_DE.UTF-8';
export const T0 = 1_800_000_000_000;
export const MODEL = 'claude-sonnet-5-5';
export const TASKS = Object.freeze(['05', '07', '10', '04', '06', '08']);
const KIND_OF = Object.freeze({ '05': 'daemon', '07': 'daemon', '10': 'daemon', '04': 'web', '06': 'web', '08': 'web' });
const leaf = value => ({ known: true, value });
const unknown = why => ({ known: false, why });

/** A session spec with its defaults: what a test overrides is what it is about. */
export function specOf(over) {
  const spec = { slot: 1, round: 1, task: '05', stack: 'csharp', attempt: 1, cls: 'completed', data: true, accepted: true, usd: 1, wall: 1000, api: 600, active: 400, tokens: 1000, flags: [], runFlags: [], model: MODEL, arm: 'bare', passes: 10, memory: [], deviations: [], defects: 0, ...over };
  const verdict = over.verdict ?? (spec.data === false ? null : (spec.accepted ? 'accepted' : 'rejected'));
  return { ...spec, verdict, rid: over.rid ?? `${spec.task}${spec.stack === 'csharp' ? 'c' : 'n'}${spec.attempt}`, label: over.label ?? (spec.attempt === 1 ? 'paired' : 'ran unpaired'), kind: KIND_OF[spec.task], culture: { agent: CULTURE, scoring: CULTURE, ...over.culture }, runSh: { sha256: RUN_SH, restored: false, ...over.runSh } };
}

/** The held-out and visible cases of a session: a rejected one fails its last held-out case; the memory cases are added with their verdict only (their causes and flags are in the pass files, as the harness stores them). */
export function casesOf(spec) {
  const held = Array.from({ length: 4 }, (_, i) => ({ set: 'heldout', id: `hx${spec.rid}${i}`, verdict: spec.accepted || i < 3 ? 'pass' : 'wrong answer', oomKills: 0 }));
  const visible = Array.from({ length: 3 }, (_, i) => ({ set: 'visible', id: `s0${i}`, verdict: 'pass', oomKills: 0 }));
  return [...visible, ...held, ...spec.memory.map((_, i) => ({ set: 'heldout', id: `hxm${spec.rid}${i}`, verdict: 'memory limit', oomKills: 0 }))];
}

const tokensOf = spec => ({ [spec.model]: { input: spec.tokens / 2, output: spec.tokens / 4, cacheRead: spec.tokens / 8, cacheWrite: spec.tokens / 8 } });
const checks = () => leaf(Object.fromEntries(['t1', 't2', 't3', 't4', 't5'].map(t => [t, { status: 'pass' }])));

/** The four cost views of a session: all the ledger's `usd`, unless the spec gives a `headline` recompute that differs (a void's charge and recompute can differ) or `costUnknown` (no view of the cost is known) or `headlineUnknown` (only the headline recompute is not known). */
function costViews(spec) {
  if (spec.costUnknown === true) return { cliTotalUsd: unknown('no cost'), brokerUsd: unknown('no cost'), headlineUsd: unknown('no cost'), stopRuleUsd: unknown('no cost') };
  const headline = spec.headline ?? spec.usd;
  const headlineUsd = spec.headlineUnknown === true ? unknown('no headline recompute') : leaf({ usd: headline, exact: true, basis: 'recompute' });
  return { cliTotalUsd: leaf(spec.usd), brokerUsd: leaf(spec.usd), headlineUsd, stopRuleUsd: leaf(spec.usd) };
}

function costPart(spec) {
  return {
    ...costViews(spec), censoredAtUsd: spec.cls.startsWith('killed') ? leaf(spec.usd) : unknown('not censored'),
    firstTurnCacheRead: leaf(0), checks: checks(), perModel: leaf({ [spec.model]: { usd: spec.usd, exact: true, share1h: leaf(0.5) } }), tokens: leaf(tokensOf(spec)), aliases: leaf({ aliases: { opus: spec.model }, check: { verdict: 'ok' } }),
  };
}

const timePart = spec => ({
  wallMs: spec.wallUnknown === true ? unknown('no wall time') : leaf(spec.wall), modelApiMs: leaf(spec.api), activeMs: leaf(spec.api + spec.active), activeMinusModelApiMs: leaf(spec.active),
  partition: leaf({ categories: { model_api: spec.api, build_test: 100, other_tool: 50, hooks: 10 }, unattributed: spec.active - 160 }), descriptive: leaf({ durationApiMs: spec.api }), turns: leaf({ envelope: 5, agree: true }), children: leaf({ launched: 0 }),
});

function qualityPart(spec) {
  const cases = casesOf(spec);
  return {
    buildOk: leaf(true), visible: leaf([{ script: 'samples', passed: 3, failed: 0, expectedTotal: 3, hundredPercent: true }]), upstreamOriginal: leaf([]), latency: unknown('Stage 1 runs no latency runs'),
    heldout: leaf({ percent: 75, defects: { count: spec.defects, cases: cases.filter(c => c.verdict !== 'pass').map(c => c.id) }, blocked: 0, failed: 1, total: 4, primary100: spec.accepted }),
  };
}

const runPart = spec => ({
  mask: leaf('0-5'), maskObserved: leaf(true), spawnStampMs: leaf(T0 + spec.slot * 1000), startSkewMs: leaf(12), quiet: leaf({ quiet: !spec.flags.includes('started not quiet'), flags: spec.flags.filter(f => f.startsWith('started')), numbers: { load: 0.1 } }), spin: leaf({ runs: 3 }),
  harnessIdentity: leaf(HARNESS), preregTag: leaf(TAG), cliVersion: leaf('2.1.329'), inputs: leaf({}),
});

function exploreOf(spec) {
  const cases = casesOf(spec);
  const passed = set => cases.filter(c => c.set === set && c.verdict === 'pass').length;
  const environmental = n => (spec.envPasses ?? []).includes(n);
  const done = Array.from({ length: 10 }, (_, i) => ({ n: i + 1, profile: i % 2 === 0 ? '2cpu' : '8cpu', cpus: '6-7', attempts: i < spec.passes && !environmental(i + 1) ? [{ attempt: 1, kind: 'completed', ms: 100 }] : [{ attempt: 1, kind: 'environment', ms: 10 }] }));
  const scored = spec.verdict === null ? { scored: unknown('the session was not scored') } : {
    scored: leaf(true), accepted: leaf(spec.verdict === 'accepted'), verdict: leaf(spec.verdict), scoringState: leaf('decided'), passes: leaf(done.filter(p => p.attempts.some(x => x.kind === 'completed')).length), scoringMs: leaf(5000), deviations: leaf({ count: spec.deviations.length, paths: spec.deviations }),
    passRate: leaf({ visible: passed('visible') / 3, heldout: passed('heldout') / 4, visibleCases: 3, heldoutCases: cases.filter(c => c.set === 'heldout').length }),
    cases: leaf(cases.map(c => ({ ...c, wallMs: 10, peakBytes: 100, exit: 0 }))),
  };
  return { ...scored, arm: leaf(spec.arm), model: spec.model === null ? unknown('no alias') : leaf(spec.model), task: leaf(spec.task), round: leaf(spec.round), kind: leaf('data') };
}

/** The record of a session. */
export const recordOf = spec => ({
  ids: { label: spec.label }, class: spec.cls, data: spec.recordData ?? spec.data, flags: spec.flags, detail: {}, discrepancies: [], reclassified: null, run: runPart(spec), cost: costPart(spec), time: timePart(spec), quality: qualityPart(spec),
  loc: leaf({ files: 3, lines: 120 }), workspace: leaf({ phase: 'v1', excludedDirs: [] }), egress: leaf({ allowed: { 'registry.npmjs.org': 2 }, refused: {}, nonConnect: 0, bytes: { 'registry.npmjs.org': 10 }, cacheGrowthBytes: 0 }),
  packages: leaf({ packages: ['a', 'b'], added: [], flagged: [] }), process: { compliance: 'n/a (bare)' }, explore: exploreOf(spec),
});

/** The run-map entry of a session. */
export const entryOf = spec => ({
  rid: spec.rid, pair: spec.slot, stack: spec.stack, phase: 'v1', attempt: spec.attempt, kind: 'data', label: spec.label, mask: '0-5', task: spec.task, round: spec.round, arm: spec.arm, status: 'scored', class: spec.cls, data: spec.data, usd: spec.usd,
  startedAt: new Date(T0 + spec.slot * 1000).toISOString(), run: { flags: spec.runFlags, spawnStampMs: T0 + spec.slot * 1000, startSkewMs: 12, mask: '0-5', maskObserved: true },
});

const put = (file, value) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`); };

/** The runner's record of one case, as a pass file holds it: `status`, `reason` and the memory record of its lifecycle. `over` sets `reason` and the memory fields (`oomKill`, `runtimeAbort`, `abortBelowEvidence`, `childAbortLine`). */
const runnerCase = ({ id, status, over = {} }) => {
  const { reason = status === 'PASS' ? '' : 'wrong answer', ...memory } = over;
  return { id, status, reason, lifecycle: { memory: { peakBytes: 100, maxBytes: 200, oomKill: 0, runtimeAbort: null, abortBelowEvidence: false, childAbortLine: false, ...memory } } };
};

/** The cases of a pass file: the visible and held-out ones as the runner judged them, and the memory cases of `memory` (a list of `{ reason?, oomKill?, runtimeAbort?, abortBelowEvidence?, childAbortLine? }`; `reason` defaults to `memory limit`). */
function passCases({ spec, memory }) {
  const plain = casesOf({ ...spec, memory: [] }).map(c => runnerCase({ id: c.id, status: c.verdict === 'pass' ? 'PASS' : 'FAIL' }));
  return [...plain, ...memory.map((m, i) => runnerCase({ id: `hxm${spec.rid}${i}`, status: 'FAIL', over: { reason: 'memory limit', ...m } }))];
}

const passName = ({ n, attempt }) => `p${String(n).padStart(2, '0')}-${n % 2 === 1 ? '2cpu' : '8cpu'}-a${attempt}.json`;
const completedPass = ({ spec, memory }) => ({ kind: 'completed', box: { known: true, LANG: spec.culture.scoring, LC_ALL: spec.culture.scoring, envKeys: [], heap: {} }, observedCpus: '6-7', record: { cases: passCases({ spec, memory }) } });

/**
 * The pass files of a session: one completed attempt per pass with the box's culture and the cases as the runner records them (a reader of the extraction must never take their ids). `spec.retry` (a list of memory cases) makes pass 1 the shape a halted pass leaves:
 * attempt 1 an environment one (a memory case no one may count), attempt 2 the completed one with those cases, and a later completed attempt 3 that is not the first completed one and is never counted. `spec.envPasses` (a list of pass numbers) makes each of those passes a single
 * environment attempt and no completed one.
 */
function writePasses({ dir, spec }) {
  const written = [];
  const at = (n, attempt, body) => { written.push({ n, attempt, kind: body.kind }); put(path.join(dir, 'score', 'passes', passName({ n, attempt })), body); };
  const retried = spec.retry !== undefined && spec.passes > 0;
  const environmental = n => (spec.envPasses ?? []).includes(n);
  for (let n = retried ? 2 : 1; n <= spec.passes; n += 1) at(n, 1, environmental(n) ? { kind: 'environment', reason: 'zqv-alpha', observedCpus: '6-7', record: { cases: [] } } : completedPass({ spec, memory: spec.memory }));
  if (retried) {
    at(1, 1, { kind: 'environment', reason: 'the box was not ready', observedCpus: '6-7', record: { cases: passCases({ spec, memory: [{ oomKill: 9 }] }) } });
    at(1, 2, completedPass({ spec, memory: spec.retry }));
    at(1, 3, completedPass({ spec, memory: [{ oomKill: 7 }, { runtimeAbort: 'v8' }] }));
  }
  // The harness's own snapshot of the attempts, as `score-files.mjs` writes `score/verdict.json` from the same files.
  const passes = Array.from({ length: 10 }, (_, i) => ({ n: i + 1, profile: i % 2 === 0 ? '2cpu' : '8cpu', attempts: written.filter(w => w.n === i + 1).toSorted((a, b) => a.attempt - b.attempt).map(w => ({ attempt: w.attempt, kind: w.kind })) }));
  put(path.join(dir, 'score', 'verdict.json'), { verdict: spec.verdict, passes });
}

/** The files of the session folder `s/<rid>/`. `stream` is the session's stream text (the replay reads it). */
export function writeSession({ series, spec, stream = '' }) {
  const dir = path.join(series, 's', spec.rid);
  const layout = layoutPaths(path.join(series, 's'), spec.rid);
  put(path.join(dir, 'record.json'), recordOf(spec));
  put(path.join(dir, 'meta.json'), { rid: spec.rid, startedAt: new Date(T0).toISOString(), exitedAt: new Date(T0 + spec.wall).toISOString(), endedAt: new Date(T0 + spec.wall + 50).toISOString(), wallMs: spec.wall, receiver: { usd: spec.usd, requests: 3 }, samplers: { realInCmdline: 0, realInEnviron: 0, samples: 3 } });
  put(path.join(dir, 'broker.json'), { forwarded: 3, refused: 0, spentUsd: spec.usd, settled: [] });
  put(path.join(dir, 'stage-facts.json'), { rid: spec.rid, stack: spec.stack, agent: { culture: spec.culture.agent === null ? unknown('no culture') : { known: true, LANG: spec.culture.agent, LC_ALL: spec.culture.agent } } });
  put(path.join(dir, 'score', 'score.json'), { rid: spec.rid, verdict: spec.verdict, accepted: spec.accepted, cases: casesOf(spec).map(c => c.id) });
  put(path.join(dir, 'score', 'build.json'), { treeSha256: 'a'.repeat(64), ok: true, runSh: spec.runSh.sha256 === null ? unknown('the committed tree has no run.sh') : { known: true, sha256: spec.runSh.sha256, restored: spec.runSh.restored } });
  writePasses({ dir, spec });
  put(layout.files.argv, { bwrap: ['--bind', layout.work, layout.work, '--bind', layout.home, layout.home], envKeys: ['LANG', 'LC_ALL'] });
  mkdirSync(layout.work, { recursive: true });
  mkdirSync(layout.home, { recursive: true });
  if (stream !== null) put(layout.files.stream, stream);
}

/** The ledger line of a session's charge, dated `date` (a UTC day). */
export const ledgerLineOf = ({ spec, date }) => ({ kind: spec.data ? 'data' : 'void', usd: spec.usd, what: spec.cls, rid: spec.rid, costCaptured: true, t: `${date}T10:00:00Z` });
