// The fixture of the read-back's tests (F3.S2, PR 7): a Stage 1 series with the slot of a pair scored in both stacks, every stored file laid out as PR 3's item 11 stores it and every value the registered inputs ask for. Every figure the code COMPUTES
// is read back from the function that computes it (`agentEnv`, `allowFor`, `heapKeys`): a guessed key would match nothing and the test would prove the empty path. The registered inputs are small synthetic files; the memory limit and the spec
// states are the repository's own public registry.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { allowFor, heapKeys } from '../../../../spikes/lang-bench/lib/exec-layer/env.mjs';
import { BARE_TOOLS } from '../../../../spikes/minigit-bench/lib/launch.mjs';
import { agentEnv } from '../../../../spikes/minigit-bench/lib/sandbox.mjs';
import { PREREG, REGISTERED, fixtureRepo, writeFiles } from './fixture.mjs';

export const sha256 = text => createHash('sha256').update(text).digest('hex');
export const SEED = 'lv2-rehearsal-13629d2b';
export const LOCALE = 'de_DE.UTF-8';
const CLI_BYTES = 'a pinned CLI copy';
const SPEC_STATES = JSON.parse(REGISTERED['spikes/lang-bench/inputs/specs.d/spec-states.json']);
const MEMORY = JSON.parse(REGISTERED['spikes/lang-explore/inputs/memory-limit.json']);
const STATEMENT = { csharp: sha256('statement csharp'), node: sha256('statement node') };
const PACKAGES = { csharp: [{ ecosystem: 'nuget', name: 'xunit', version: '2.0.0', integrity: 'sha512-a' }], node: [{ ecosystem: 'npm', name: 'left-pad', version: '1.0.0', integrity: 'sha512-b' }] };
const TREES = { csharp: sha256('tree csharp'), node: sha256('tree node') };
const TOOLCHAINS = { dotnetSdk: 'dotnet-sdk-10.0.403', node: 'node-v26.13.0-linux-x64', typescript: 'typescript-6.0.3' };

/** The registered inputs the read-back reads, with the figures the sessions are laid out from. */
function registeredFor({ task }) {
  const identities = { harness: 'h'.repeat(64), cliSha256: sha256(CLI_BYTES), 'snapshot.csharp': TREES.csharp, 'snapshot.node': TREES.node, [`spec.${task}`]: SPEC_STATES.specs[task].sha256 };
  return {
    'spikes/lang-explore/inputs/explore.json': `${JSON.stringify({ cli: { version: '2.1.329', model: 'opus', effort: 'high', sha256: sha256(CLI_BYTES), pathParts: ['rsd', 'lang-v2', 'toolchains', 'claude-2.1.329'] }, caps: { capUsd: 50, wallMs: 4500000, stallMs: 2700000 }, locale: LOCALE, tasks: {} })}\n`,
    [`${PREREG}/manifest.json`]: `${JSON.stringify({ identities })}\n`,
    [`${PREREG}/schedule.json`]: `${JSON.stringify({ masks: { cells: [{ round: 1, task, csharp: '0-5', node: '8-13' }] }, scoring: { profiles: [{ name: '2cpu', cpus: '6-7' }, { name: '8cpu', cpus: '0-7' }] } })}\n`,
    [`${PREREG}/prompts-lang.json`]: `${JSON.stringify({ tasks: { [task]: { csharp: { statementSha256: STATEMENT.csharp }, node: { statementSha256: STATEMENT.node } } } })}\n`,
    'spikes/lang-bench/inputs/stacks-lang.json': `${JSON.stringify({ storeRoot: ['rsd', 'lang-v2', 'toolchains'], directories: TOOLCHAINS })}\n`,
    'spikes/lang-bench/inputs/cache-snapshots-lang.json': `${JSON.stringify({ csharp: { treeSha256: TREES.csharp, packages: PACKAGES.csharp }, node: { treeSha256: TREES.node, packages: PACKAGES.node } })}\n`,
  };
}

const pinnedHosts = home => [path.join(home, 'rsd', 'lang-v2', 'toolchains', 'claude-2.1.329'), ...Object.values(TOOLCHAINS).map(d => path.join(home, 'rsd', 'lang-v2', 'toolchains', d))];

/** One session's stored files, as PR 3 stores them. `rid`, `stack`, `mask` and `own` (the session's own folder) say which. */
function sessionFiles({ home, series, rid, stack, mask, task }) {
  const own = path.join(series, 's', rid);
  const settings = `${JSON.stringify({ effortLevel: 'high', modelSettings: { opus: { effortLevel: 'high' } } })}\n`;
  const plan = { nodeDir: '/n', tsDir: '/t', dotnetDir: stack === 'csharp' ? '/d' : null, envExtra: { DOTNET_gcServer: '0' }, locale: LOCALE };
  const envKeys = Object.keys(agentEnv({ layout: { home: '-', config: '-', nuget: '-', npm: '-', files: { gitconfig: '-' } }, dummyToken: '-', cellId: '-', nodeDir: plan.nodeDir, tsDir: plan.tsDir, dotnetDir: plan.dotnetDir, extra: plan.envExtra, locale: plan.locale }));
  const [cli] = pinnedHosts(home);
  const argv = `${JSON.stringify({ bwrap: [], claude: [cli, '-p', '--model', 'opus', '--max-budget-usd', '50', '--tools', BARE_TOOLS.join(','), '--settings', path.join(own, 'harness', 'settings.json')], envKeys, settingsSha256: sha256(settings) })}\n`;
  const binds = [{ host: path.join(own, 'box', 'tmp'), box: '/tmp' }, { host: path.join(own, 'box', 'work'), box: path.join(own, 'box', 'work') }, ...pinnedHosts(home).map(h => ({ host: h, box: h }))];
  const facts = {
    rid, stack, agent: { argv: { known: true, file: 'argv.json', sha256: sha256(argv) }, binds: { known: true, value: binds }, envKeys: { known: true, value: envKeys }, culture: { known: true, LANG: LOCALE, LC_ALL: LOCALE } },
    cache: { csharp: { known: true, treeSha256: TREES.csharp }, node: { known: true, treeSha256: TREES.node }, packages: { known: true, value: [...PACKAGES.csharp, ...PACKAGES.node] } },
    workspace: { statementSha256: { known: true, sha256: STATEMENT[stack] } }, launch: { affinity: { known: true, mask, observed: true } },
  };
  const box = { known: true, envKeys: allowFor(stack), heap: heapKeys(stack, MEMORY.bytes), LANG: LOCALE, LC_ALL: LOCALE };
  return {
    'argv.json': argv, 'harness/settings.json': settings, 'plan.json': `${JSON.stringify(plan)}\n`, 'stage-facts.json': `${JSON.stringify(facts, null, 2)}\n`,
    'score/passes/p01-2cpu-a1.json': `${JSON.stringify({ kind: 'completed', observedCpus: '6-7', box })}\n`, 'score/passes/p02-8cpu-a1.json': `${JSON.stringify({ kind: 'completed', observedCpus: '0-7', box })}\n`,
    'score/passes/p03-2cpu-a1.json': `${JSON.stringify({ kind: 'environment', reason: 'a retry that did not complete', observedCpus: '0-0' })}\n`, 'record.json': `${JSON.stringify({ task })}\n`,
  };
}

/**
 * A series whose slot `slot` (task `task`, round 1) is scored in both stacks. `rehearsal` makes it a rehearsal (its seed in its state), else a paid series whose revealed seed is a file of the repository. `slotOf` is the slot's number (3 is the
 * read-back slot of `SEED`'s schedule for task 05; 1 is task 04, which is none). -> `{ home, series, repo, tag, rids, files(rid), edit(rid, rel, fn) }`.
 */
export async function readbackFixture({ slot = 3, task = '05', rehearsal = false, repoOver = {}, scored = true } = {}) {
  const home = tmpDir('lv2-rb-home');
  const series = path.join(home, 'rsd', 'lang-v2', 'explore', 'x-20261201-cccc');
  const registered = await fixtureRepo({ over: { ...registeredFor({ task }), ...repoOver } });
  writeFiles(registered.repo, { [`${PREREG}/seed.txt`]: `${SEED}\n` });
  const cli = pinnedHosts(home)[0];
  writeFiles(path.dirname(cli), { [path.basename(cli)]: CLI_BYTES });
  const cells = [['csharp', '0-5', 'rbc'], ['node', '8-13', 'rbn']].map(([stack, mask, prefix]) => ({ stack, mask, rid: `${prefix}${String(slot).padStart(3, '0')}` }));
  const map = Object.fromEntries(cells.map(c => [c.rid, { rid: c.rid, pair: slot, stack: c.stack, phase: 'v1', attempt: 1, kind: 'data', label: 'paired', mask: c.mask, task, round: 1, arm: 'bare', status: scored ? 'scored' : 'ran', class: 'completed', data: true }]));
  writeFiles(series, {
    'explore-series.json': `${JSON.stringify({ seriesId: 'x-20261201-cccc', stage: 1, arm: 'bare', preregTag: registered.tag, seedSha256: sha256(SEED), ...(rehearsal ? { rehearsalSeed: SEED } : {}), pilot: { aa: { task: '05', stack: 'node' }, daemon: '10', web: '04' } })}\n`,
    'inputs.json': `${JSON.stringify({ stage: 1, ...(rehearsal ? { rehearsal: true } : {}), tasks: { [task]: { taskPins: { spec: { sha256: SPEC_STATES.specs[task].sha256 } } } } })}\n`,
    'run-map.json': `${JSON.stringify({ seriesId: 'x-20261201-cccc', stage: 1, sessions: map })}\n`,
    [`readback/p${slot}-20261201T100000000Z.json`]: `${JSON.stringify({ pair: slot, at: '2026-12-01T10:00:00.000Z', masks: { '0-5': '0-5', '8-13': '8-13' } })}\n`,
  });
  cells.forEach(c => writeFiles(path.join(series, 's', c.rid), sessionFiles({ home, series, rid: c.rid, stack: c.stack, mask: c.mask, task })));
  // every bind host is a real folder or file: the read-back resolves each to its real path
  [...pinnedHosts(home).slice(1), ...cells.flatMap(c => ['tmp', 'work'].map(d => path.join(series, 's', c.rid, 'box', d)))].forEach(dir => mkdirSync(dir, { recursive: true }));
  const rids = Object.fromEntries(cells.map(c => [c.stack, c.rid]));
  const edit = (rid, rel, fn) => { const file = path.join(series, 's', rid, rel); writeFiles(series, { [path.join('s', rid, rel)]: fn(readFileSync(file, 'utf8')) }); };
  const editJson = (rid, rel, fn) => edit(rid, rel, text => `${JSON.stringify(fn(JSON.parse(text)), null, 2)}\n`);
  return { home, series, ...registered, rids, edit, editJson, slot, options: { home, repo: registered.repo, tag: registered.tag, harnessFiles: [], now: () => new Date('2026-12-03T09:00:00Z') } };
}

