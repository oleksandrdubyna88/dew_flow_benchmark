// What the read-back's comparison reads and a stored file or a registered input does not hold (F3.S2, PR 7 review): every sub-field a comparison reads (an argv flag and its value, `effortLevel`, `settingsSha256`, a pass box's keys, heap and culture,
// the series' `taskPins`, the plan, each stored fact's value, and on the registered side each figure it is compared with) that is absent is a REFUSAL naming the file and the field, never a row that "differs" with a blank. A malformed file is the
// same refusal, not a stack trace. Over the session and the inputs (the binds' hosts are resolved with `realpath`); the sentences read `<file> lacks <field>`.

import { realpathSync } from 'node:fs';

const at = (object, dotted) => dotted.split('.').reduce((x, k) => (x === undefined || x === null ? undefined : x[k]), object);
const missing = value => value === undefined || value === null;

/** `[file lacks path]` for each dotted path of `object` that is absent (a non-object holds none of them). */
const lacksIn = (file, object, paths) => paths.filter(p => missing(at(object, p))).map(p => `${file} lacks ${p}`);

/** The argv's flags: each must be there and be followed by a value. */
function flagProblems(claude) {
  if (!Array.isArray(claude) || claude.length === 0) return ['argv.json lacks claude'];
  return ['--model', '--max-budget-usd', '--tools'].filter(flag => claude.indexOf(flag) < 0 || claude.indexOf(flag) + 1 >= claude.length).map(flag => `argv.json lacks ${flag}`);
}

const passProblems = pass => [...lacksIn(pass.name, pass.json, ['observedCpus', 'box.envKeys', 'box.heap', 'box.LANG', 'box.LC_ALL']), ...notListed(pass.name, pass.json, ['box.envKeys'])];

/** `[file lists path as a list]` for each dotted path that is there and is not a list (the comparison maps over it). */
const notListed = (file, object, paths) => paths.filter(p => !missing(at(object, p)) && !Array.isArray(at(object, p))).map(p => `${file} holds ${p} as something that is no list`);

/** The binds' hosts that cannot be resolved to a real path: a bind the comparison cannot place is a refusal naming it, never a pass. */
const unresolvable = hosts => hosts.filter(host => realOrNull(host) === null).map(host => `stage-facts.json agent.binds host ${host} cannot be resolved to a real path`);

const realOrNull = file => { try { return realpathSync(file); } catch { return null; } };

/** What the session's own stored files lack. */
function sessionProblems({ session, inputs }) {
  const { explore } = inputs;
  const task = session.entry.task;
  return [
    ...flagProblems(session.argv.claude), ...lacksIn('argv.json', session.argv, ['settingsSha256']),
    ...lacksIn('harness/settings.json', session.settings.json, ['effortLevel', `modelSettings.${explore.cli.model}.effortLevel`]),
    ...lacksIn('plan.json', session.plan, ['nodeDir', 'tsDir', 'envExtra', 'locale']),
    ...lacksIn('stage-facts.json', session.facts, ['agent.argv.sha256', 'agent.binds.value', 'agent.envKeys.value', 'agent.culture.LANG', 'agent.culture.LC_ALL', 'cache.csharp.treeSha256', 'cache.node.treeSha256', 'cache.packages.value', 'workspace.statementSha256.sha256', 'launch.affinity.mask', 'launch.affinity.observed']),
    ...notListed('stage-facts.json', session.facts, ['agent.binds.value', 'agent.envKeys.value', 'cache.packages.value']),
    ...(Array.isArray(session.facts?.agent?.binds?.value) ? unresolvable(session.facts.agent.binds.value.map(b => b.host)) : []),
    ...lacksIn('inputs.json', session.inputs, [`tasks.${task}.taskPins.spec.sha256`]), ...session.passes.flatMap(passProblems),
  ];
}

/** The manifest's identities by their names (a name holds a dot, `snapshot.csharp`, so it is not a path). */
const identityProblems = (manifest, names) => names.filter(n => missing(manifest?.identities?.[n])).map(n => `manifest.json lacks identities.${n}`);

/** What the registered inputs lack for this session's cell. */
function registeredProblems({ session, inputs }) {
  const { entry, stack } = session;
  const cell = inputs.schedule?.masks?.cells?.find(c => c.round === entry.round && c.task === entry.task);
  return [
    ...lacksIn('explore.json', inputs.explore, ['cli.sha256', 'cli.pathParts', 'cli.model', 'cli.effort', 'caps.capUsd', 'locale']),
    ...identityProblems(inputs.manifest, ['cliSha256', 'snapshot.csharp', 'snapshot.node', `spec.${entry.task}`]),
    ...(missing(cell?.[stack]) ? [`schedule.json lacks masks.cells for round ${entry.round} task ${entry.task} (${stack})`] : []), ...lacksIn('schedule.json', inputs.schedule, ['scoring.profiles']),
    ...lacksIn('prompts-lang.json', inputs.prompts, [`tasks.${entry.task}.${stack}.statementSha256`]), ...lacksIn('spec-states.json', inputs.specStates, [`specs.${entry.task}.sha256`]),
    ...lacksIn('stacks-lang.json', inputs.stacks, ['storeRoot', 'directories']), ...lacksIn('cache-snapshots-lang.json', inputs.snapshots, ['csharp.treeSha256', 'csharp.packages', 'node.treeSha256', 'node.packages']),
    ...lacksIn('memory-limit.json', inputs.memoryLimit, ['bytes']),
  ];
}

/** Every sentence for what the comparison would read and cannot find; empty when the session and the inputs hold everything. Run only on a session whose files were all read. */
export const absentSubfields = ({ session, inputs }) => [...sessionProblems({ session, inputs }), ...registeredProblems({ session, inputs })];
