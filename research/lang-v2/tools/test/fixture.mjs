// The fixtures of the tools' tests (F3.S2, PR 7): a git repository with the registered files at a tag, and a Stage 1 series in a temp home with the six sessions of the pilot, each laid out as the frozen harness lays it out. Nothing private is
// read: the registered rules and registry are the repository's own public files (the tag's blobs equal them), every session is synthetic. Every dated line of the amendments is built here, one function per kind.
import '../../../../spikes/minigit-bench/test/fake-home.mjs';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { git as runGit } from '../../../../spikes/lang-explore/lib/leak-git.mjs';
import { REPO } from '../../../../spikes/lang-explore/lib/paths.mjs';
import { REQUIRED_PATHS, SCORED_PATHS, STAGE_PATHS } from '../../../../spikes/lang-explore/lib/records.mjs';

export const TAG = 'prereg/lang-v2-test';
export const HARNESS = '16843ca7b2244b80ab15f4780c2a4aa3ad5c9bb354b33fafede7a1b952c50ef8';
export const T0 = 1_800_000_000_000;
export const PREREG = 'spikes/lang-explore/inputs/prereg';
const real = file => readFileSync(path.join(REPO, file), 'utf8');

/** The registered files the fixture repository holds at its tag: the repository's own public rules and registry, and small synthetic figures. */
export const REGISTERED = Object.freeze({
  [`${PREREG}/pilot-rules.json`]: real(`${PREREG}/pilot-rules.json`),
  'spikes/lang-explore/inputs/memory-limit.json': real('spikes/lang-explore/inputs/memory-limit.json'),
  'spikes/lang-explore/inputs/packages.json': real('spikes/lang-explore/inputs/packages.json'),
  'spikes/lang-explore/inputs/heldout-frozen.json': real('spikes/lang-explore/inputs/heldout-frozen.json'),
  'spikes/lang-bench/inputs/specs.d/spec-states.json': real('spikes/lang-bench/inputs/specs.d/spec-states.json'),
  'spikes/lang-explore/inputs/explore.json': `${JSON.stringify({ cli: { version: '2.1.329', model: 'opus', effort: 'high', sha256: 'c'.repeat(64), pathParts: ['rsd', 'lang-v2', 'toolchains', 'claude-2.1.329'] }, caps: { capUsd: 50, wallMs: 4500000, stallMs: 2700000 }, locale: 'de_DE.UTF-8', tasks: {} }, null, 2)}\n`,
  [`${PREREG}/manifest.json`]: `${JSON.stringify({ identities: { harness: HARNESS, cliSha256: 'c'.repeat(64), spec: {} } }, null, 2)}\n`,
  'spikes/minigit-bench/inputs/quiet.json': `${JSON.stringify({ intervalMs: 5000 })}\n`,
});

const GIT = ['-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false'];
/** One git command with the repository's bounded launcher (a timeout and a kill of the process group): the trimmed output, or a throw naming the command. */
export async function git(cwd, args) {
  const r = await runGit(cwd, [...GIT, ...args]);
  if (!r.ok || r.value.code !== 0) throw new Error(`git ${args.join(' ')}: ${r.ok ? r.value.stderr : r.reason}`);
  return r.value.stdout.trim();
}

/** Write `files` (`{ path: text }`) under `root`. */
export function writeFiles(root, files) {
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), text);
  }
}

const templates = new Map();

/** Make a repository whose one commit holds `all` and is tagged `tag`, in a folder of its own. */
async function buildRepo({ all, tag }) {
  const repo = tmpDir('lv2-repo-template');
  await git(repo, ['init', '-q']);
  writeFiles(repo, all);
  await git(repo, ['add', '-A']);
  await git(repo, ['commit', '-q', '-m', 'registered']);
  await git(repo, ['tag', tag]);
  return { repo, commit: await git(repo, ['rev-parse', 'HEAD']) };
}

/**
 * A repository whose one commit holds `files` and is tagged `TAG`. `over` replaces or adds files (a value `null` leaves the file out). The repository for one set of files is made once per process and copied for each caller, so a test
 * may change its working tree freely. -> `{ repo, tag, commit }`.
 */
export async function fixtureRepo({ files = REGISTERED, over = {}, tag = TAG } = {}) {
  const all = Object.fromEntries(Object.entries({ ...files, ...over }).filter(([, text]) => text !== null));
  const key = createHash('sha256').update(JSON.stringify([all, tag])).digest('hex');
  if (!templates.has(key)) templates.set(key, buildRepo({ all, tag }));
  const template = await templates.get(key);
  const repo = tmpDir('lv2-repo');
  cpSync(template.repo, repo, { recursive: true });
  return { repo, tag, commit: template.commit };
}

// ---- the dated lines --------------------------------------------------------------------------------------------------------

export const handLine = ({ g, verdict = 'holds', rid, date = '2026-12-02', evidence = `~/rsd/lang-v2/explore/x-20261201-aaaa/private/${g}`, who = 'the judge' }) => `${date} | ${g} | ${verdict} | ${rid} | ${evidence} | ${who}`;
export const capLine = ({ date = '2026-12-02', wallMs = 4500000, stallMs = 2700000, reason = 'G-18 measured' } = {}) => `${date} | caps | wallMs:${wallMs} | stallMs:${stallMs} | ${reason}`;
export const p6Line = ({ rid, date = '2026-12-02' }) => `${date} | G-12 | holds | ${rid} | the broker proof P-6 and the budget tests green at the harness identity ${HARNESS.slice(0, 12)} | the judge`;

// ---- the series -------------------------------------------------------------------------------------------------------------

const leaf = value => ({ known: true, value });
const STACKS = ['csharp', 'node'];

/** The six sessions of the pilot: the A/A twins (task 05 on Node) and the two pilot pairs (task 10 daemon, task 04 web), with their rids. */
export const SESSIONS = Object.freeze([
  { rid: 'aa000a', kind: 'aa', twin: 'a', task: '05', stack: 'node', mask: '0-5' }, { rid: 'aa000b', kind: 'aa', twin: 'b', task: '05', stack: 'node', mask: '8-13' },
  ...['10', '04'].flatMap(task => STACKS.map(stack => ({ rid: `${task === '10' ? 'dm' : 'wb'}${stack === 'node' ? 'n' : 'c'}000`, kind: 'pilot', task, stack, mask: stack === 'node' ? '8-13' : '0-5' }))),
]);

/** The reason the Stage 1 harness writes for its unknown latency (`spikes/lang-explore`), copied from a real record of the pilot of 2026-12-05. */
export const STAGE1_LATENCY_WHY = 'the pilot records the wall of every case in the explore section; v1 has no latency runs here';

/** A record every row of the table holds on, with `over` merged over its top-level keys. */
export function goodRecord(over = {}) {
  return {
    class: 'completed', detail: { high: 0, canary: 0, tokenHits: 0 },
    run: { mask: leaf('0-5'), maskObserved: leaf(true), quiet: leaf({ quiet: true }), spin: leaf({ runs: 3 }), harnessIdentity: leaf(HARNESS) },
    cost: {
      brokerUsd: leaf(1.5), cliTotalUsd: leaf(1.5), stopRuleUsd: leaf(1.5), censoredAtUsd: { known: false, why: 'not censored' },
      checks: leaf(Object.fromEntries(['t1', 't2', 't3', 't4', 't5'].map(t => [t, { status: 'pass' }]))), aliases: leaf({ aliases: { opus: 'claude-sonnet-5-5' }, check: { verdict: 'ok' } }),
    },
    time: { wallMs: leaf(12000), partition: leaf({ categories: { model_api: 12000 }, unattributed: 0 }), modelApiMs: leaf(12000), activeMinusModelApiMs: leaf(0), children: leaf({ launched: 1 }) },
    // `latency` as every real Stage 1 record carries it (D34 keeps the v1 metric, explicitly unknown: Stage 1 runs no latency runs), so G-7 is tested on the real shape (entry 12.1)
    quality: { heldout: leaf({ percent: 100, defects: { count: 0 } }), buildOk: leaf(true), latency: { known: false, why: STAGE1_LATENCY_WHY } },
    egress: leaf({ allowed: { 'registry.npmjs.org': 1 }, refused: {}, tlsRefused: {}, nonConnect: 0, bytesCaptured: true }), packages: leaf({ packages: [] }),
    ...over,
  };
}

const lines = items => `${items.map(i => JSON.stringify(i)).join('\n')}\n`;

/** One session's folder, as the frozen harness lays it out (only what the tools read). `at` is the session's start in ms; `quietGapMs` the longest gap of its stamped stream. */
function writeSession({ series, session, at, record, quietGapMs, tailMs, withEnd }) {
  const dir = path.join(series, 's', session.rid);
  const [start, end] = [at, at + 12000];
  const lastLine = start + quietGapMs + 500;
  writeFiles(dir, {
    'record.json': `${JSON.stringify(record, null, 2)}\n`,
    'meta.json': `${JSON.stringify({ rid: session.rid, startedAt: new Date(start).toISOString(), exitedAt: new Date(end).toISOString(), ...(withEnd ? { endedAt: new Date(lastLine + tailMs).toISOString() } : {}), samplers: { realInCmdline: 0, realInEnviron: 0 } })}\n`,
    'readback.json': '{ "ok": true }\n', 'stream.ndjson': lines([{ type: 'system' }, { type: 'result' }]), 'otel/otel-raw.ndjson': lines([{ n: 1 }]), 'broker.ndjson': lines([{ n: 1 }]), 'box/out/audit.ndjson': lines([{ n: 1 }]),
    'transcripts/t.jsonl': lines([{ type: 'user' }]), 'score/score.json': '{}\n',
    'stream.stamped.ndjson': lines([{ t: start + quietGapMs, line: '{}' }, { t: start + quietGapMs + 500, line: '{}' }]),
  });
  return [1000, 6000, 11000].map(ms => ({ t: start + ms, spinMs: 20, perCpu: { 0: 0.1, 8: 0.1 } }));
}

/**
 * The series of the pilot in `home` (`~/rsd/lang-v2/explore/x-20261201-aaaa`) with its six sessions. `records` replaces a session's record by rid (`(rid) => record`), `quietGapMs` is the longest gap of each stamped stream. -> `{ series, explore, sessions }`.
 */
export function fixtureSeries({ home, records = () => goodRecord(), quietGapMs = 3000, tailMs = 500, withEnd = true, harness = HARNESS, state = {}, sessions = SESSIONS } = {}) {
  const explore = path.join(home, 'rsd', 'lang-v2', 'explore');
  const series = path.join(explore, 'x-20261201-aaaa');
  const map = Object.fromEntries(sessions.map(s => [s.rid, { rid: s.rid, pair: 0, stack: s.stack, phase: 'v1', attempt: s.attempt ?? 1, kind: s.kind, label: 'paired', mask: s.mask, task: s.task, round: null, arm: 'bare', status: 'scored', class: 'completed', data: false, ...(s.twin ? { twin: s.twin } : {}) }]));
  const samples = sessions.flatMap((s, i) => writeSession({ series, session: s, at: T0 + i * 100000, record: records(s.rid), quietGapMs, tailMs, withEnd }));
  writeFiles(series, {
    'explore-series.json': `${JSON.stringify({ seriesId: 'x-20261201-aaaa', stage: 1, arm: 'bare', tasks: ['04', '05', '06', '07', '08', '10'], rounds: 5, preregTag: TAG, preregCommit: 'c', seedSha256: 'd'.repeat(64), pilot: { aa: { task: '05', stack: 'node' }, daemon: '10', web: '04' }, ...state })}\n`,
    'inputs.json': `${JSON.stringify({ stage: 1, arm: 'bare', harnessIdentity: harness, tasks: {} })}\n`,
    'run-map.json': `${JSON.stringify({ seriesId: 'x-20261201-aaaa', stage: 1, caps: { capUsd: 50, wallMs: 4500000, stallMs: 2700000 }, sessions: map })}\n`,
    'ledger.ndjson': lines(sessions.map(s => ({ kind: s.kind, usd: 1.5, what: 'completed', rid: s.rid, costCaptured: true, t: '2026-12-01T10:00:00Z' }))),
    'aliases.json': `${JSON.stringify({ aliases: { opus: 'claude-sonnet-5-5' }, internal: [] })}\n`,
    'pairs/p0-cpu.ndjson': lines(samples),
  });
  return { series, explore, sessions };
}

/** The Stage 1 rehearsal series beside the pilot's (`r-20261201-bbbb`): round 1 of tasks 10 and 04 scored in both stacks, each record complete at `harness`. `over` replaces a record's top-level keys by rid. */
export function fixtureRehearsal({ explore, harness = HARNESS, over = {} }) {
  const series = path.join(explore, 'r-20261201-bbbb');
  const cells = ['10', '04'].flatMap(task => STACKS.map(stack => ({ rid: `rh${task}${stack[0]}`, task, stack })));
  const full = Object.fromEntries([...REQUIRED_PATHS, ...STAGE_PATHS, ...SCORED_PATHS].map(p => [p, leaf(1)]));
  const recordOf = rid => ({ ...nest(full), run: { ...nest(full).run, harnessIdentity: leaf(harness) }, ...(over[rid] ?? {}) });
  writeFiles(series, {
    'explore-series.json': `${JSON.stringify({ seriesId: 'r-20261201-bbbb', stage: 1, preregTag: null })}\n`, 'inputs.json': `${JSON.stringify({ rehearsal: true, harnessIdentity: harness })}\n`,
    'run-map.json': `${JSON.stringify({ sessions: Object.fromEntries(cells.map(c => [c.rid, { rid: c.rid, kind: 'data', round: 1, task: c.task, stack: c.stack, attempt: 1, status: 'scored' }])) })}\n`,
    ...Object.fromEntries(cells.map(c => [`s/${c.rid}/record.json`, `${JSON.stringify(recordOf(c.rid))}\n`])),
  });
  return { series, cells };
}

/** The nested object of dotted paths: `{ 'a.b': 1 }` is `{ a: { b: 1 } }`. */
export function nest(flat) {
  const put = (node, keys, value) => (keys.length === 0 ? value : { ...node, [keys[0]]: put(node?.[keys[0]] ?? {}, keys.slice(1), value) });
  return Object.entries(flat).reduce((tree, [dotted, value]) => put(tree, dotted.split('.'), value), {});
}

/** The registry's fields a package record was written from (`package-registry.mjs`): the material's hashes and counts, the memory value, the verdicts, the load, the pins and the gate. */
const recordOf = (entry, witnesses) => ({
  run: '20261118T102209Z-78656cf2', material: Object.fromEntries(['specSha256', 'formatSha256', 'heldoutTreeSha256', 'manifestSha256', 'refsTreeSha256', 'witnessesTreeSha256', 'twinsTreeSha256', 'counts'].map(k => [k, entry[k]])),
  memoryBytes: entry.memoryBytes, referenceVerdicts: entry.referenceVerdicts, load: entry.load, pins: entry.pins, gate: entry.gate, items: { witnesses },
});

/**
 * The private package records G-17 reads: for each task the run the registry row was written from (every field the row copies equals the record's) and a NEWER complete run that differs, which a reader taking "the newest" would read.
 * `over` replaces the witnesses of the registered run by task; `decoy` is what the newer run says.
 */
export function writePackageRecords({ home, packages = JSON.parse(REGISTERED['spikes/lang-explore/inputs/packages.json']), over = {}, onlyDecoy = false, extraMatching = false, materialOver = {} }) {
  for (const [task, entry] of Object.entries(packages)) {
    const n = entry.counts.witnesses;
    const root = path.join(home, 'rsd', 'lang-v2', 'explore', `package-${task}`);
    const base = recordOf(entry, { ok: true, witnesses: n, caught: n, notCaught: [], ...(over[task] ?? {}) });
    const registered = materialOver[task] === undefined ? base : { ...base, material: materialOver[task] };
    if (!onlyDecoy) writeFiles(path.join(root, registered.run), { 'record.json': `${JSON.stringify(registered)}\n` });
    if (extraMatching) writeFiles(path.join(root, '20261119T000000Z-aaaaaaaa'), { 'record.json': `${JSON.stringify({ ...registered, run: '20261119T000000Z-aaaaaaaa' })}\n` });
    writeFiles(path.join(root, '20261201T000000Z-ffffffff'), { 'record.json': `${JSON.stringify({ ...recordOf({ ...entry, memoryBytes: 1 }, { ok: true, witnesses: n, caught: n - 1, notCaught: ['x'] }), run: '20261201T000000Z-ffffffff' })}\n` });
  }
}

/** The amendments text a GO needs: G-10 on twin `a` and the four pilot sessions, G-13 on all six, G-16 on a session of each driver, the G-12 replacing line. */
export function goAmendments({ sessions = SESSIONS, extra = [] } = {}) {
  const pilot = sessions.filter(s => s.kind === 'pilot');
  const drivers = ['05', '10', '04'].map(task => sessions.find(s => s.task === task)).filter(Boolean);
  return [
    ...[sessions[0], ...pilot].filter(Boolean).map(s => handLine({ g: 'G-10', rid: s.rid })), ...sessions.map(s => handLine({ g: 'G-13', rid: s.rid })), ...drivers.map(s => handLine({ g: 'G-16', rid: s.rid })), p6Line({ rid: sessions[0]?.rid ?? 'aa000a' }), ...extra,
  ].join('\n');
}

/** Write an amendments file in a temp folder: `ok` path. */
export function amendmentsFile(text) {
  const dir = tmpDir('lv2-amend');
  writeFiles(dir, { 'amendments.md': `# amendments\n\n${text}\n` });
  return path.join(dir, 'amendments.md');
}

/** The whole GO fixture: home, repository at the tag, the pilot's series, the rehearsal beside it, the package records and the amendments file. `tweak` hooks change the parts before they are written. */
export async function goFixture({ records, quietGapMs, tailMs, withEnd, repoOver, rehearsalOver, extra, packagesOver, noRehearsal = false, sessions, onlyDecoy, extraMatching, materialOver } = {}) {
  const home = tmpDir('lv2-home');
  const registered = await fixtureRepo({ over: repoOver });
  const built = fixtureSeries({ home, records, quietGapMs, tailMs, withEnd, sessions });
  if (!noRehearsal) fixtureRehearsal({ explore: built.explore, over: rehearsalOver });
  writePackageRecords({ home, over: packagesOver, onlyDecoy, extraMatching, materialOver });
  return { home, ...registered, ...built, amendments: amendmentsFile(goAmendments({ extra, sessions: built.sessions })), options: { home, repo: registered.repo, tag: registered.tag, harnessFiles: [], smoke: () => null, gated: () => Object.fromEntries(['04', '05', '06', '07', '08', '10'].map(t => [t, []])), now: () => new Date('2026-12-03T09:00:00Z'), who: 'the team lead' } };
}
