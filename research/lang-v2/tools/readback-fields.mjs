// The eight fields of the read-back (F3.S2, PR 7; `pilot-rules.json`, `readback.fields`): what a session stored, beside what the registered inputs say, row by row. A row is `{ what, stored, expected, same }`; a field is refuted when one of its rows
// differs (the rule's `difference`), and a field a session has no completed pass for says so and is not refuted alone. Each field function reads only what `readback-session.mjs` stored in the session object and the registered inputs at the tag.
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { affinityProblem } from '../../../spikes/lang-explore/lib/affinity.mjs';
import { allowFor, heapKeys } from '../../../spikes/lang-bench/lib/exec-layer/env.mjs';
import { BARE_TOOLS } from '../../../spikes/minigit-bench/lib/launch.mjs';
import { agentEnv } from '../../../spikes/minigit-bench/lib/sandbox.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const row = (what, stored, expected) => ({ what, stored, expected, same: sameValue(stored, expected) });
const rowsOf = list => list.map(([what, stored, expected]) => row(what, stored, expected));
const fileHash = file => { try { return sha256(readFileSync(file)); } catch { return `unreadable (${file})`; } };
const after = (argv, flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);

/** The extra and the absent entries of two lists, as sorted lists. */
const setDifference = (stored, expected) => ({ extra: stored.filter(k => !expected.includes(k)).sort(), absent: expected.filter(k => !stored.includes(k)).sort() });
const differenceRow = (what, stored, expected) => row(what, setDifference(stored, expected), { extra: [], absent: [] });

// ---- the agent box's argv ---------------------------------------------------------------------------------------------------

export function argvField({ session, inputs, home }) {
  const { argv, settings, facts } = session;
  const { explore, manifest } = inputs;
  const model = explore.cli.model;
  return rowsOf([
    ['stage-facts agent.argv sha256 equals the sha256 of argv.json', facts.agent.argv.sha256, sha256(session.argvBytes)],
    ['the CLI file at claude[0] hashes to explore.json cli.sha256', fileHash(argv.claude[0]), explore.cli.sha256],
    ['explore.json cli.sha256 is the manifest\'s cliSha256', explore.cli.sha256, manifest.identities.cliSha256],
    ['the CLI path is the home joined with explore.json cli.pathParts', argv.claude[0], path.join(home, ...explore.cli.pathParts)],
    ['the value after --model', after(argv.claude, '--model'), model],
    ['the value after --max-budget-usd', after(argv.claude, '--max-budget-usd'), String(explore.caps.capUsd)],
    ['the value after --tools', after(argv.claude, '--tools'), BARE_TOOLS.join(',')],
    ['harness/settings.json effortLevel', settings.json.effortLevel, explore.cli.effort],
    [`harness/settings.json modelSettings.${model}.effortLevel`, settings.json.modelSettings?.[model]?.effortLevel, explore.cli.effort],
    ['the sha256 of harness/settings.json equals argv.json settingsSha256', sha256(settings.bytes), argv.settingsSha256],
  ]);
}

// ---- the agent box's binds --------------------------------------------------------------------------------------------------

/** Is `target` the folder `own` or below it, by path segments (`own/../other` and `ownx` are outside)? Both are resolved first; `own` is the real session folder. */
function insideOwn(target, own) {
  const rel = path.relative(own, path.resolve(target));
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

/** The path with the session's own folder written as one placeholder; a path outside it is as it was written. */
const placeholder = (text, own) => (insideOwn(text, own) ? path.posix.join('<session folder>', path.relative(own, path.resolve(text))) : text);
const pairKey = (p, own) => `${placeholder(p.host, own)} -> ${placeholder(p.box, own)}`;

/** The folders a bind outside the session's own folder may be: the pinned CLI copy and the pinned toolchain folders. */
const pinnedHosts = ({ inputs, home }) => [path.join(home, ...inputs.explore.cli.pathParts), ...Object.values(inputs.stacks.directories).map(dir => path.join(home, ...inputs.stacks.storeRoot, dir))];

/** The real path of a folder or file, or the path as it is when it cannot be resolved (a bind host that cannot be resolved was refused before the comparison, `readback-absent.mjs`). */
const realOrSame = folder => { try { return realpathSync(folder); } catch { return folder; } };

export function bindsField({ session, partner, inputs, home, series }) {
  const own = realOrSame(path.join(series, 's', session.rid));
  const pairs = session.facts.agent.binds.value;
  const pinned = pinnedHosts({ inputs, home });
  const stray = pairs.filter(p => !insideOwn(realOrSame(p.host), own)).filter(p => p.host !== p.box || !pinned.includes(p.host)).map(p => pairKey(p, own));
  const theirs = partner.facts.agent.binds.value.map(p => pairKey(p, realOrSame(path.join(series, 's', partner.rid))));
  return [
    row('binds outside the session\'s own folder that are not the same path inside and the pinned CLI copy or a pinned toolchain folder', stray, []),
    differenceRow('the session\'s binds against its pair partner\'s, the session\'s own folder written as one placeholder', pairs.map(p => pairKey(p, own)), theirs),
  ];
}

// ---- the cache snapshots' hashes and the package list -----------------------------------------------------------------------

export function cacheField({ session, inputs }) {
  const { cache } = session.facts;
  return rowsOf([
    ['cache.csharp treeSha256', cache.csharp.treeSha256, inputs.snapshots.csharp.treeSha256], ['cache.node treeSha256', cache.node.treeSha256, inputs.snapshots.node.treeSha256],
    ['cache-snapshots-lang.json csharp.treeSha256 is the manifest\'s snapshot.csharp', inputs.snapshots.csharp.treeSha256, inputs.manifest.identities['snapshot.csharp']],
    ['cache-snapshots-lang.json node.treeSha256 is the manifest\'s snapshot.node', inputs.snapshots.node.treeSha256, inputs.manifest.identities['snapshot.node']],
  ]);
}

const entryKey = e => JSON.stringify(e);

const LISTED_DIFFERENCES = 5;

export function packagesField({ session, inputs }) {
  const stored = session.facts.cache.packages.value;
  const expected = [...inputs.snapshots.csharp.packages, ...inputs.snapshots.node.packages];
  const positions = Array.from({ length: Math.max(stored.length, expected.length) }, (_, i) => i).filter(i => entryKey(stored[i]) !== entryKey(expected[i]));
  const named = positions.slice(0, LISTED_DIFFERENCES).map(at => ({ at, stored: stored[at] ?? null, registered: expected[at] ?? null }));
  return [row('entries of the stored package list that are extra, absent or different from csharp.packages followed by node.packages (the first five, by position)', { count: positions.length, listed: stored.length, differing: named }, { count: 0, listed: expected.length, differing: [] })];
}

// ---- the agent box's environment keys ---------------------------------------------------------------------------------------

const layoutStub = Object.freeze({ home: '-', config: '-', nuget: '-', npm: '-', files: { gitconfig: '-' } });

/** The keys `agentEnv` builds for the session's own plan (the keys only: every value here is a placeholder). */
const planKeys = plan => Object.keys(agentEnv({ layout: layoutStub, dummyToken: '-', cellId: '-', nodeDir: plan.nodeDir, tsDir: plan.tsDir, dotnetDir: plan.dotnetDir ?? null, extra: plan.envExtra, locale: plan.locale }));

export function envKeysField({ session, inputs }) {
  const { agent } = session.facts;
  return [
    differenceRow('the agent box\'s environment keys against agentEnv for the session\'s plan.json', agent.envKeys.value, planKeys(session.plan)),
    ...rowsOf([['agent.culture LANG', agent.culture.LANG, inputs.explore.locale], ['agent.culture LC_ALL', agent.culture.LC_ALL, inputs.explore.locale]]),
  ];
}

// ---- the scoring box's keys -------------------------------------------------------------------------------------------------

function passRows({ pass, stack, inputs }) {
  const { box } = pass.json;
  const heap = heapKeys(stack, inputs.memoryLimit.bytes);
  return [
    differenceRow(`${pass.name}: the scoring box's environment keys against allowFor(${stack})`, box.envKeys, allowFor(stack)),
    row(`${pass.name}: the heap keys with their values against heapKeys(${stack}, the registered memory value)`, box.heap, heap),
    ...rowsOf([[`${pass.name}: LANG`, box.LANG, inputs.explore.locale], [`${pass.name}: LC_ALL`, box.LC_ALL, inputs.explore.locale]]),
  ];
}

/** Every completed pass of the session; a session with none says so and is not refuted by this field alone. */
export function scoringBoxField({ session, inputs }) {
  if (session.passes.length === 0) return { notCompared: 'no completed pass, not compared' };
  return session.passes.flatMap(pass => passRows({ pass, stack: session.stack, inputs }));
}

// ---- the effective CPU affinity ---------------------------------------------------------------------------------------------

const cellMask = ({ session, inputs }) => inputs.schedule.masks.cells.find(c => c.round === session.entry.round && c.task === session.entry.task)?.[session.stack];
const problemRow = (what, problem) => row(what, problem ?? 'the mask is as wanted', 'the mask is as wanted');

function passAffinityRows({ session, inputs }) {
  return session.passes.map(pass => {
    const profile = /^p\d+-(\w+)-a\d+\.json$/.exec(pass.name)?.[1];
    const cpus = inputs.schedule.scoring.profiles.find(p => p.name === profile)?.cpus;
    return problemRow(`${pass.name}: observedCpus against the CPUs of its profile ${profile}`, cpus === undefined ? `the profile ${profile} is not in schedule.json scoring.profiles` : affinityProblem({ wanted: cpus, observed: pass.json.observedCpus }));
  });
}

export function affinityField({ session, inputs }) {
  const { affinity } = session.facts.launch;
  const wanted = cellMask({ session, inputs });
  return [
    row('launch.affinity mask against the cell\'s mask in schedule.json masks', affinity.mask, wanted),
    problemRow('the launch\'s read-back: the observed value of the mask', wanted === undefined || session.launchReadback === null ? 'the launch\'s read-back or the cell\'s mask is not there' : affinityProblem({ wanted, observed: session.launchReadback.masks[wanted] })),
    row('launch.affinity observed', affinity.observed, true),
    ...passAffinityRows({ session, inputs }),
  ];
}

// ---- the spec blob ----------------------------------------------------------------------------------------------------------

export function specField({ session, inputs }) {
  const task = session.entry.task;
  return rowsOf([
    ['workspace.statementSha256 against the hash list at W (prompts-lang.json)', session.facts.workspace.statementSha256.sha256, inputs.prompts.tasks?.[task]?.[session.stack]?.statementSha256],
    ['the series\' frozen spec sha256 (inputs.json taskPins.spec.sha256) against spec-states.json', session.inputs?.tasks?.[task]?.taskPins?.spec?.sha256, inputs.specStates.specs?.[task]?.sha256],
    ['spec-states.json spec sha256 against the manifest\'s spec identity', inputs.specStates.specs?.[task]?.sha256, inputs.manifest.identities[`spec.${task}`]],
  ]);
}

/** The fields by the exact name the rules file gives them, in the file's order. */
export const FIELDS = Object.freeze([
  { field: 'the agent box\'s argv', run: argvField }, { field: 'the agent box\'s binds', run: bindsField }, { field: 'the cache snapshots\' hashes', run: cacheField }, { field: 'the package list', run: packagesField },
  { field: 'the agent box\'s environment keys', run: envKeysField }, { field: 'the scoring box\'s keys, with the two heap keys and their values, of every completed pass', run: scoringBoxField },
  { field: 'the effective CPU affinity', run: affinityField }, { field: 'the spec blob', run: specField },
]);

/** `{ field, status: 'same' | 'refuted' | 'not compared', rows, note? }` of one field for one session. */
export function compareField({ spec, context }) {
  const result = spec.run(context);
  if (!Array.isArray(result)) return { field: spec.field, status: 'not compared', rows: [], note: result.notCompared };
  return { field: spec.field, status: result.every(r => r.same) ? 'same' : 'refuted', rows: result };
}
