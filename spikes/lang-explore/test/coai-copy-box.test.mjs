// The copy box (E10 PR 2, spec 5.3): its argv and environment (pure), and what the REAL box sees and does (sandbox). No login, no network, no vendor; the programs are the host's own `sh` and the script.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { layoutPaths } from '../../minigit-bench/lib/sandbox.mjs';
import { runBounded } from '../../minigit-bench/lib/run.mjs';
import { sandboxGate } from '../../minigit-bench/test/helpers.mjs';
import { COAI_GIT_CONFIG } from '../lib/coai-box.mjs';
import { COPY_BOUNDS, COPY_ENV_KEYS, COPY_LIVE, COPY_SENTENCES, boundSentence, copyBoxArgv, copyEnv, copySpec } from '../lib/coai-copy-box.mjs';
import { refreshCopy } from '../lib/coai-copy.mjs';
import { OPERATOR_HOME, coaiRig, hostGit, nodeDir } from './coai-box-fixture.mjs';
import { addWorktree, listing } from './coai-copy-fixture.mjs';

const LAYOUT = layoutPaths('/h/rsd/s', 'abc123');
const argvOf = over => copyBoxArgv({ layout: LAYOUT, operatorHome: '/h', nodeDir: '/n/node', exists: () => true, ...over });
const triples = (argv, flag) => argv.flatMap((a, i) => (a === flag ? [[argv[i + 1], argv[i + 2]]] : []));

test('The_copy_box_argv_binds_only_the_script_the_spec_node_the_two_live_folders_read_only_and_the_staging_folder_at_the_final_parent', () => {
  const argv = argvOf({});
  const ro = triples(argv, '--ro-bind').map(([a, b]) => `${a} ${b}`);
  assert.deepEqual(ro.filter(x => !x.startsWith('/ /')), [
    '/n/node /n/node', `${LAYOUT.crepo}/bin ${LAYOUT.crepo}/bin`, `${LAYOUT.files.crepoSpec} ${LAYOUT.files.crepoSpec}`, `${LAYOUT.work} ${COPY_LIVE.work}`, `${LAYOUT.wt} ${COPY_LIVE.wt}`,
  ]);
  assert.deepEqual(triples(argv, '--bind'), [[`${LAYOUT.crepo}/next`, path.dirname(LAYOUT.work)]]);
  for (const flag of ['--unshare-net', '--unshare-pid', '--unshare-ipc', '--die-with-parent', '--new-session']) assert.ok(argv.includes(flag), flag);
  const all = argv.join(' ');
  for (const never of [LAYOUT.cbox, LAYOUT.coai, LAYOUT.sockets.coaiProxy, LAYOUT.net, '--file', 'proxy', 'oauth']) assert.equal(all.includes(never), false, never);
  assert.deepEqual(argv.slice(-4), ['/n/node/bin/node', '--max-old-space-size=256', `${LAYOUT.crepo}/bin/coai-copy.mjs`, LAYOUT.files.crepoSpec]);
});

test('The_copy_box_argv_hides_the_operators_home_and_the_extra_host_folders_and_replaces_the_command_when_one_is_given', () => {
  const argv = argvOf({ command: ['sh', '-c', 'true'] });
  const tmpfs = triples(argv, '--tmpfs').map(([a]) => a);
  for (const p of ['/h', '/mnt', '/run', '/tmp', '/var/tmp', '/home', '/root']) assert.ok(tmpfs.includes(p), p);
  assert.deepEqual(argv.slice(-3), ['sh', '-c', 'true']);
});

test('The_copy_box_argv_throws_when_the_work_and_wt_folders_have_different_parents', () => {
  const layout = { ...LAYOUT, wt: '/h/rsd/s/abc123/other/wt' };
  assert.throws(() => copyBoxArgv({ layout, operatorHome: '/h', nodeDir: '/n/node', exists: () => true }), /same parent/);
});

test('The_copy_environment_keys_are_the_literal_sorted_list_and_the_git_values_are_the_ones_of_coais_box', () => {
  const env = copyEnv({ cellId: 'cell-x-coai' });
  assert.deepEqual(Object.keys(env).sort(), [...COPY_ENV_KEYS]);
  assert.deepEqual([...COPY_ENV_KEYS], [...COPY_ENV_KEYS].sort());
  assert.deepEqual([env.BENCH_CELL, env.HOME, env.PATH, env.GIT_CONFIG_COUNT, env.GIT_CONFIG_KEY_0, env.GIT_CONFIG_VALUE_0, env.GIT_CONFIG_KEY_1, env.GIT_CONFIG_VALUE_1, env.GIT_CONFIG_KEY_2, env.GIT_CONFIG_VALUE_2], ['cell-x-coai', '/nonexistent', '/usr/bin:/bin', '3', 'core.hooksPath', '/dev/null', 'core.fsmonitor', 'false', 'safe.bareRepository', 'explicit']);
});

test('The_copy_spec_names_the_live_and_final_paths_the_bounds_and_the_two_programs_and_every_refusal_rule_has_a_sentence', () => {
  const spec = copySpec({ layout: LAYOUT });
  assert.deepEqual([spec.live, spec.final, spec.git, spec.prlimit], [COPY_LIVE, { work: LAYOUT.work, wt: LAYOUT.wt }, '/usr/bin/git', '/usr/bin/prlimit']);
  assert.deepEqual(spec.bounds, COPY_BOUNDS);
  assert.deepEqual(Object.keys(COPY_SENTENCES).sort(), ['copy-bound', 'copy-error', 'copy-recover', 'copy-shape', 'copy-torn', 'copy-verify']);
  assert.equal(COPY_BOUNDS.entries, 20_000);
  assert.equal(COPY_BOUNDS.copyBytes, 512 * 1024 * 1024);
});

/** A real session (the rig has made `crepo/` with the harness's own scripts) with a worktree. */
function realSession() {
  const rig = coaiRig();
  const { layout } = rig;
  hostGit(layout.work, 'worktree', 'add', '-q', '--detach', path.join(layout.wt, 'wt1'), 'HEAD~1');
  return { rig, layout, id: 'wt1' };
}

test('The_real_copy_box_makes_a_copy_that_git_reads_with_the_host_config_and_the_final_paths', async t => {
  if (!sandboxGate(t)) return;
  const { layout, id } = realSession();
  const r = await refreshCopy({ layout, operatorHome: OPERATOR_HOME, nodeDir, cellId: 'cell-copybox-coai', tool: 'open', id: 1 });
  assert.equal(r.ok, true, JSON.stringify(r));
  const live = path.join(layout.crepo, 'live');
  assert.equal(readFileSync(path.join(live, 'work', '.git', 'config'), 'utf8'), COAI_GIT_CONFIG);
  assert.equal(readFileSync(path.join(live, 'work', '.git', 'worktrees', id, 'gitdir'), 'utf8'), `${layout.wt}/wt1/.git\n`, 'the final path, not the staging path');
  assert.equal(readFileSync(path.join(live, 'wt', 'wt1', '.git'), 'utf8'), `gitdir: ${layout.work}/.git/worktrees/${id}\n`);
  const names = listing(path.join(live, 'work')).map(([p]) => p).filter(p => !p.startsWith('.git'));
  assert.deepEqual(names, ['f.txt']);
  assert.equal(readFileSync(path.join(layout.dir, 'coai-copy.ndjson'), 'utf8').trim().split('\n').length, 1);
});

test('The_real_copy_box_sees_no_login_no_home_no_network_and_a_read_only_live_folder_and_its_staging_folder_is_the_final_path', async t => {
  if (!sandboxGate(t)) return;
  const { layout } = realSession();
  const probe = [
    `echo "gemini:$(test -e ${OPERATOR_HOME}/.gemini && echo yes || echo no)"`, `echo "mnt:$(ls -A /mnt | wc -l)"`, `echo "net:$(tail -n +3 /proc/net/dev | wc -l)"`,
    'echo "ro:$(touch /tmp/live/work/x 2>/dev/null && echo writable || echo readonly)"', `echo "pwd:$(pwd)"`, `echo "final:$(ls -A ${layout.work} | tr '\\n' ' ')"`, 'echo "live:$(ls -A /tmp/live/work | tr \'\\n\' \' \')"',
    `echo "cbox:$(test -e ${layout.cbox} && echo yes || echo no)"`, `echo "env:$(env | cut -d= -f1 | grep -v -E '^(PWD|SHLVL|_|OLDPWD)$' | sort | tr '\\n' ' ')"`,
    'echo \'{"ok":false,"rule":"copy-shape","git":null,"counts":{}}\'',
  ].join('\n');
  let stdout = '';
  const run = async (exe, args, opts) => { const r = await runBounded(exe, args, opts); stdout = r.value.stdout; return r; };
  const r = await refreshCopy({ layout, operatorHome: OPERATOR_HOME, nodeDir, cellId: 'cell-copybox-coai', tool: 'open', id: 1, command: ['sh', '-c', probe], seams: { run } });
  assert.deepEqual([r.ok, r.reason], [false, 'copy-shape'], stdout);
  const facts = Object.fromEntries(stdout.split('\n').filter(l => /^\w+:/.test(l)).map(l => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1)]));
  assert.deepEqual([facts.gemini, facts.mnt, facts.net, facts.ro, facts.pwd, facts.cbox], ['no', '0', '1', 'readonly', layout.work, 'no']);
  assert.equal(facts.final.trim(), '.git', 'the final path holds the staging folder, not the agent\'s files');
  assert.equal(facts.live.trim().includes('f.txt'), true, 'the live folder is the agent\'s');
  assert.equal(facts.env.trim(), [...COPY_ENV_KEYS].join(' '));
  assert.equal(existsSync(path.join(layout.work, 'x')), false);
});

const WORKING_FILE_BOUNDS = ['entries', 'fileBytes', 'depth'];
const HISTORY_BOUNDS = ['objects', 'objectBytes', 'readBytes', 'treeEntries', 'treeBytes', 'treeDepth', 'git', 'stagedBytes', 'stagedEntries'];

test('the_refusal_for_a_bound_names_the_bound_and_a_remedy_that_fits_it', () => {
  for (const b of WORKING_FILE_BOUNDS) assert.match(boundSentence(b), /remove build output or large files from the work folders/, b);
  for (const b of HISTORY_BOUNDS) assert.match(boundSentence(b), /removing working files will not help/, b);
  assert.match(boundSentence('refs'), /delete branches or tags/);
  assert.match(boundSentence('refDepth'), /delete branches or tags/);
  assert.match(boundSentence('refEntries'), /delete branches or tags/);
  assert.match(boundSentence('worktrees'), /remove worktrees/);
  assert.match(boundSentence('packs'), /git repack/);
  assert.match(boundSentence('looseObjects'), /git gc/);
  for (const b of [...WORKING_FILE_BOUNDS, 'refs', 'worktrees', 'packs', 'looseObjects']) assert.doesNotMatch(boundSentence(b), /removing working files will not help/, b);
});

test('the_refusal_for_a_bound_states_the_limit_of_that_bound_and_none_of_the_others', () => {
  assert.match(boundSentence('refs'), new RegExp(`more than ${COPY_BOUNDS.refs} refs`));
  assert.match(boundSentence('entries'), new RegExp(`more than ${COPY_BOUNDS.entries} entries`));
  assert.match(boundSentence('packs'), new RegExp(`more than ${COPY_BOUNDS.packs} pack`));
  assert.doesNotMatch(boundSentence('refs'), new RegExp(String(COPY_BOUNDS.entries)));
});

test('the_copy_bytes_refusal_says_that_history_and_packs_count_too_and_what_to_do_when_working_files_are_not_enough', () => {
  const text = boundSentence('copyBytes');
  assert.match(text, /remove build output or large files from the work folders/);
  assert.match(text, /history and the packs of the repository count too/);
  assert.match(text, /if removing working files is not enough, reduce the history or the packs/);
});

test('an_unknown_or_missing_bound_gives_the_general_sentence_and_a_name_on_the_prototype_is_not_a_bound', () => {
  for (const b of [null, undefined, 'nonsense', '__proto__', 'constructor', 'toString']) assert.equal(boundSentence(b), COPY_SENTENCES['copy-bound'], String(b));
});
