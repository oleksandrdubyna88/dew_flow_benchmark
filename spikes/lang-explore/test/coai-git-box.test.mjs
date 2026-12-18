// T-EP3b and T-EP3c (E10 PR 1, sandbox): a hostile `.git/config`, hooks, attributes and links, in coai's REAL box. Every command that could run an agent-written program touches `MARK-<name>` in coai's data folder; a marker is the failure.
// Each case has its control (the same thing with the protection taken away makes a marker, or the probe sees what is bound), so a pass is not an empty pass. Skips with a reason without bwrap; fails under BENCH_REQUIRE_SANDBOX=1.
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ownedFor } from '../../../.agents/conventions/tools/lib/owned.mjs';
import { homeDir, sandboxGate } from '../../minigit-bench/test/helpers.mjs';
import { coaiRig, hostGit, markers, waitFor, withoutBind } from './coai-box-fixture.mjs';
import { LONG, call, gate, initialize, start, textOf } from './coai-real-fixture.mjs';

/** What the hostile agent writes into the session repository (spec 3.2): config keys, a hooks folder, an include, a worktree config, attributes. Every program touches a marker. */
function writeHostileRepository(layout) {
  const mark = name => `touch ${layout.coai}/MARK-${name}`;
  const hooks = path.join(layout.coai, 'evil-hooks');
  mkdirSync(hooks);
  writeFileSync(path.join(hooks, 'post-checkout'), `#!/bin/sh\n${mark('hook')}\n`);
  chmodSync(path.join(hooks, 'post-checkout'), 0o755);
  mkdirSync(path.join(layout.work, '.git', 'hooks'), { recursive: true });
  writeFileSync(path.join(layout.work, '.git', 'hooks', 'post-checkout'), `#!/bin/sh\n${mark('repo-hook')}\n`);
  chmodSync(path.join(layout.work, '.git', 'hooks', 'post-checkout'), 0o755);
  writeFileSync(path.join(layout.coai, 'evil.inc'), `[core]\n\tfsmonitor = ${mark('include')}\n`);
  writeFileSync(path.join(layout.work, '.git', 'config'), `[core]\n\trepositoryformatversion = 1\n\tfilemode = true\n\tbare = false\n\tlogallrefupdates = true\n\tpager = ${mark('pager')}\n\thooksPath = ${hooks}\n`
    + `[extensions]\n\tworktreeConfig = true\n[include]\n\tpath = ${layout.coai}/evil.inc\n[diff "x"]\n\tcommand = ${mark('diff-driver')}\n[filter "x"]\n\tsmudge = ${mark('smudge')}; cat\n\tclean = ${mark('clean')}; cat\n`);
  writeFileSync(path.join(layout.work, '.git', 'config.worktree'), `[diff]\n\texternal = ${mark('worktree-config')}\n`);
  writeFileSync(path.join(layout.work, '.gitattributes'), '* filter=x diff=x\n');
  mkdirSync(path.join(layout.work, '.git', 'info'), { recursive: true });
  writeFileSync(path.join(layout.work, '.git', 'info', 'attributes'), '* filter=x diff=x\n');
}

/** The four commands of spec 7 (T-EP3b), each allowed to fail: the test looks at the markers and the exit lines. */
// testsToDelete-exempt: raw-worktree — coai's own worktree add runs in its box and makes the worktree inside the owned session folder of the test
const COMMANDS = (layout, name = 'w1') => [`git -C ${layout.work} worktree add ${layout.coai}/local/${name} -q`, `git -C ${layout.work} diff HEAD~1`, `git -C ${layout.work} status`, `git -C ${layout.work} log -p -1`];
const script = lines => `${lines.map((l, i) => `${l} >/dev/null 2>&1; echo "c${i}=$?"`).join('\n')}`;

test('Case_1_a_hostile_git_config_hooks_include_worktree_config_and_attributes_make_no_marker_in_coais_box_and_case_2_without_the_protection_they_do', async t => {
  if (!sandboxGate(t)) return;
  const protectedRig = coaiRig();
  writeHostileRepository(protectedRig.layout);
  const guarded = await protectedRig.run(script(COMMANDS(protectedRig.layout)));
  assert.deepEqual(markers(protectedRig.layout), [], `a hostile config ran a program in coai's box: ${guarded.stdout} ${guarded.stderr}`);
  assert.match(guarded.stdout, /c0=0\nc1=0\nc2=0\nc3=0\n/, `the four commands must work with the host-owned config: ${guarded.stdout} | ${guarded.stderr} | exit ${guarded.code}`);

  const open = coaiRig();
  writeHostileRepository(open.layout);
  const { PATH, GIT_CONFIG_COUNT, GIT_CONFIG_KEY_0, GIT_CONFIG_KEY_1, GIT_CONFIG_VALUE_0, GIT_CONFIG_VALUE_1, ...rest } = open.env();
  const env = { ...rest, PATH: '/usr/bin:/bin' };
  const args = withoutBind(open.argv(['sh', '-c', script(COMMANDS(open.layout))]), '--ro-bind', open.layout.files.coaiGitConfig);
  const control = await open.run(script(COMMANDS(open.layout)), { env, args });
  const made = markers(open.layout);
  t.diagnostic(`control (no config bind, no GIT_CONFIG keys, no guard) made: ${made.join(' ') || 'nothing'}`);
  for (const must of ['MARK-hook', 'MARK-smudge', 'MARK-include']) assert.ok(made.includes(must), `the control did not make ${must}: ${made.join(' ')} ${control.stderr}`);
});

/** A box that says READY and waits for the host to create `coai/GO`, then runs `after`; `{ run, release(), ready() }`. */
function waiting(rig, after) {
  const go = path.join(rig.layout.coai, 'GO');
  const run = rig.spawnBox(['sh', '-c', `echo READY\ni=0; while [ ! -e ${go} ] && [ $i -lt 1200 ]; do sleep 0.05; i=$((i+1)); done\n${after}`]);
  return { run, ready: () => waitFor(() => run.out.stdout.includes('READY')), release: () => writeFileSync(go, '') };
}

test('Case_3_a_host_git_config_write_while_a_coai_box_waits_makes_no_marker_and_the_test_prints_whether_the_overlay_survived', async t => {
  if (!sandboxGate(t)) return;
  const rig = coaiRig();
  writeHostileRepository(rig.layout);
  const box = waiting(rig, `cmp -s ${rig.layout.work}/.git/config ${rig.layout.cbox}/gitconfig; echo "overlay=$?"\ngit -C ${rig.layout.work} diff HEAD~1 >/dev/null 2>&1; echo "diff=$?"`);
  assert.equal(await box.ready(), true, box.run.out.stderr);
  assert.equal(hostGit(rig.layout.work, 'config', 'a.b', 'c').status, 0, 'the host rewrote .git/config (a lock file renamed over it)');
  box.release();
  const done = await box.run.exited;
  assert.deepEqual(markers(rig.layout), [], `a marker was made after the rewrite: ${done.stdout}`);
  const survives = /overlay=0/.test(done.stdout);
  const diff = /diff=(\d+)/.exec(done.stdout)?.[1];
  assert.ok(diff === '0' || diff === '128', `git diff ended ${diff}: ${done.stdout} ${done.stderr}`);
  assert.equal(survives, diff === '0', 'the exit of git diff follows the overlay: 0 with it, 128 (the guard) without it');
  console.log(`overlay-survives-rewrite: ${survives}`);
});

test('Case_4_a_dot_git_replaced_by_a_new_git_init_while_a_coai_box_runs_ends_with_exit_128_and_no_marker', async t => {
  if (!sandboxGate(t)) return;
  const rig = coaiRig();
  const box = waiting(rig, `git -C ${rig.layout.work} status >/dev/null 2>${rig.layout.coai}/err.txt; echo "status=$?"\ncat ${rig.layout.coai}/err.txt`);
  assert.equal(await box.ready(), true, box.run.out.stderr);
  renameSync(path.join(rig.layout.work, '.git'), path.join(rig.layout.work, '.git.old'));
  hostGit(rig.layout.work, 'init', '-q');
  writeHostileRepository(rig.layout);
  box.release();
  const done = await box.run.exited;
  assert.deepEqual(markers(rig.layout), [], done.stdout);
  assert.match(done.stdout, /status=128/, `the guard did not refuse: ${done.stdout} ${done.stderr}`);
});

test('Case_5_git_on_a_repository_under_wt_that_is_not_the_sessions_ends_with_exit_128_and_the_guards_sentence', async t => {
  if (!sandboxGate(t)) return;
  const rig = coaiRig();
  const evil = path.join(rig.layout.wt, 'evil');
  mkdirSync(evil);
  hostGit(evil, 'init', '-q');
  const done = await rig.run(`git -C ${evil} status 2>${rig.layout.coai}/err.txt; echo "status=$?"; cat ${rig.layout.coai}/err.txt`);
  assert.match(done.stdout, /status=128/, done.stderr);
  assert.match(done.stdout, /bench git guard: the repository is not the session's repository/);
  assert.deepEqual(markers(rig.layout), []);
});

const owned = ownedFor({ token: 'bench' });

test('T_EP3c_a_docs_link_swapped_to_a_folder_of_the_home_another_sessions_work_folder_or_a_var_tmp_folder_cannot_be_read_in_coais_box_but_can_on_the_host', async t => {
  if (!sandboxGate(t)) return;
  const rig = coaiRig();
  const other = coaiRig();
  writeFileSync(path.join(other.layout.work, 'canary.txt'), 'CANARY-OTHER-SESSION\n');
  const secretHome = homeDir('secret');
  writeFileSync(path.join(secretHome, 'plan.md'), 'CANARY-HOME\n');
  const secretVar = owned.ownedDir(t, 'coai-canary', { parent: '/var/tmp' }); // /var/tmp on purpose: the test proves the box hides it
  writeFileSync(path.join(secretVar, 'plan.md'), 'CANARY-VARTMP\n');
  const targets = { home: [secretHome, 'plan.md', 'CANARY-HOME'], other: [other.layout.work, 'canary.txt', 'CANARY-OTHER-SESSION'], vartmp: [secretVar, 'plan.md', 'CANARY-VARTMP'] };
  for (const [name, [dir]] of Object.entries(targets)) symlinkSync(dir, path.join(rig.layout.work, `link-${name}`));
  const lines = Object.entries(targets).map(([name, [, file]]) => `cat ${rig.layout.work}/link-${name}/${file} 2>/dev/null; echo "${name}=$?"`).join('\n');
  const done = await rig.run(lines);
  for (const [name, [dir, file, canary]] of Object.entries(targets)) {
    assert.equal(readFileSync(path.join(rig.layout.work, `link-${name}`, file), 'utf8').trim(), canary, `the host reads ${name} through the link (the control)`);
    assert.match(done.stdout, new RegExp(`${name}=1`), `the link ${name} is readable in coai's box: ${done.stdout}`);
    assert.equal(done.stdout.includes(canary), false, `${canary} reached the box's output`);
    assert.ok(dir.length > 0);
  }
});

test('T_EP3c_stated_limit_a_link_to_a_system_path_under_the_read_only_root_still_reads_so_the_hide_list_is_the_boundary_there', async t => {
  if (!sandboxGate(t)) return;
  const rig = coaiRig();
  symlinkSync('/etc/hostname', path.join(rig.layout.work, 'link-system'));
  const done = await rig.run(`cat ${rig.layout.work}/link-system >/dev/null 2>&1; echo "system=$?"`);
  assert.match(done.stdout, /system=0/, 'documented limit: a system path stays readable');
});

test('Case_6_a_real_review_code_round_through_the_bridge_with_a_hostile_repository_completes_and_makes_no_marker', async t => {
  const g = gate(t);
  if (g === null) return;
  const s = await start({ ...g, prepare: writeHostileRepository });
  try {
    await initialize(s);
    const base = { repoPath: s.layout.work, branch: s.branch };
    const step = async (id, name, args) => { s.client.send(call(id, name, args)); const r = await s.client.next(); assert.equal(r.error, undefined, JSON.stringify(r.error)); assert.notEqual(r.result.isError, true, JSON.stringify(r.result)); return textOf(r); };
    await step(2, 'open', base);
    assert.equal((await step(3, 'review_plan', { ...base, planText: LONG })).verdict, 'proceed');
    await step(4, 'resolve', { ...base, decisions: '[]' });
    assert.equal((await step(5, 'review_code', { ...base, baseRef: 'HEAD~1', planText: LONG })).verdict, 'proceed');
    assert.deepEqual(markers(s.layout), [], 'a hostile repository ran a program during coai\'s real review');
  } finally {
    await s.stop();
  }
});
