// T-EP3b and T-EP3c (E10 PR 1, changed by E10 PR 2, sandbox): a hostile `.git/config`, hooks, attributes and links, in coai's REAL box, which reads a PRIVATE COPY of the agent's repository (the rig makes it with `refreshCopy` before each case). Every command that could run an agent-written program touches `MARK-<name>` in coai's data folder; a marker is the failure.
// Each case has its control (the same thing with the protection taken away makes a marker, or the probe sees what is bound), so a pass is not an empty pass. Skips with a reason without bwrap; fails under BENCH_REQUIRE_SANDBOX=1.
import assert from 'node:assert/strict';
import { chmodSync, cpSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ownedFor } from '../../../.agents/conventions/tools/lib/owned.mjs';
import { homeDir, sandboxGate } from '../../minigit-bench/test/helpers.mjs';
import { coaiRig, hostGit, markers, waitFor } from './coai-box-fixture.mjs';
import { controlArgv } from './coai-race-fixture.mjs';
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

/** The rig with the hostile repository written and its private copy made (`refreshCopy` in the real copy box). */
async function copiedRig(prepare = writeHostileRepository) {
  const rig = coaiRig();
  prepare(rig.layout);
  const made = await rig.refresh();
  assert.equal(made.ok, true, `the copy failed: ${made.reason}`);
  return rig;
}

test('Case_1_a_hostile_git_config_hooks_include_worktree_config_and_attributes_make_no_marker_in_coais_box_and_case_2_without_the_protection_a_plain_copy_makes_them_run', async t => {
  if (!sandboxGate(t)) return;
  const protectedRig = await copiedRig();
  const guarded = await protectedRig.run(script(COMMANDS(protectedRig.layout)));
  assert.deepEqual(markers(protectedRig.layout), [], `a hostile config ran a program in coai's box: ${guarded.stdout} ${guarded.stderr}`);
  assert.match(guarded.stdout, /c0=0\nc1=0\nc2=0\nc3=0\n/, `the four commands must work on the copy: ${guarded.stdout} | ${guarded.stderr} | exit ${guarded.code}`);

  // Case 2, the control: the SAME box over a plain recursive copy (the hostile config and hooks as they are), with no guard on the PATH and no GIT_CONFIG keys.
  const open = coaiRig();
  writeHostileRepository(open.layout);
  const naive = path.join(open.layout.dir, 'naive');
  for (const name of ['work', 'wt']) cpSync(path.join(open.layout.dir, 'box', name), path.join(naive, name), { recursive: true, verbatimSymlinks: true });
  const { PATH, GIT_CONFIG_COUNT, GIT_CONFIG_KEY_0, GIT_CONFIG_KEY_1, GIT_CONFIG_KEY_2, GIT_CONFIG_VALUE_0, GIT_CONFIG_VALUE_1, GIT_CONFIG_VALUE_2, ...rest } = open.env();
  const env = { ...rest, PATH: '/usr/bin:/bin' };
  const args = controlArgv(open, naive, ['sh', '-c', script(COMMANDS(open.layout))]);
  const control = await open.run(script(COMMANDS(open.layout)), { env, args });
  const made = markers(open.layout);
  t.diagnostic(`control (a plain copy, no guard, no GIT_CONFIG keys) made: ${made.join(' ') || 'nothing'}`);
  for (const must of ['MARK-hook', 'MARK-smudge', 'MARK-include']) assert.ok(made.includes(must), `the control did not make ${must}: ${made.join(' ')} ${control.stderr}`);
});

/** A box that says READY and waits for the host to create `coai/GO`, then runs `after`; `{ run, release(), ready() }`. */
function waiting(rig, after) {
  const go = path.join(rig.layout.coai, 'GO');
  const run = rig.spawnBox(['sh', '-c', `echo READY\ni=0; while [ ! -e ${go} ] && [ $i -lt 1200 ]; do sleep 0.05; i=$((i+1)); done\n${after}`]);
  return { run, ready: () => waitFor(() => run.out.stdout.includes('READY')), release: () => writeFileSync(go, '') };
}

test('Case_3_a_host_git_config_write_in_the_agents_work_folder_while_coais_box_waits_changes_no_byte_in_the_box', async t => {
  if (!sandboxGate(t)) return;
  const rig = await copiedRig();
  const box = waiting(rig, `cmp -s ${rig.layout.work}/.git/config ${rig.layout.cbox}/gitconfig; echo "config=$?"\ngit -C ${rig.layout.work} diff HEAD~1 >/dev/null 2>&1; echo "diff=$?"`);
  assert.equal(await box.ready(), true, box.run.out.stderr);
  assert.equal(hostGit(rig.layout.work, 'config', 'a.b', 'c').status, 0, 'the host rewrote the agent\'s .git/config (a lock file renamed over it)');
  box.release();
  const done = await box.run.exited;
  assert.deepEqual(markers(rig.layout), [], `a marker was made after the rewrite: ${done.stdout}`);
  assert.match(done.stdout, /config=0\n/, `the config in coai's box is not the host text: ${done.stdout} ${done.stderr}`);
  assert.match(done.stdout, /diff=0\n/, `git diff did not work on the copy: ${done.stdout} ${done.stderr}`);
});

test('Case_4_a_process_in_coais_box_that_rewrites_the_copys_config_makes_the_next_git_end_with_128_and_no_marker', async t => {
  if (!sandboxGate(t)) return;
  const rig = await copiedRig();
  const mark = `${rig.layout.coai}/MARK-rewritten`;
  const config = `${rig.layout.work}/.git/config`;
  const done = await rig.run(`rm -f ${config}\nprintf '[core]\\n\\tfsmonitor = touch ${mark}\\n' > ${config}\ngit -C ${rig.layout.work} status >/dev/null 2>${rig.layout.coai}/err.txt; echo "status=$?"\ncat ${rig.layout.coai}/err.txt`);
  assert.deepEqual(markers(rig.layout), [], done.stdout);
  assert.match(done.stdout, /status=128/, `the guard did not refuse: ${done.stdout} ${done.stderr}`);
  assert.match(done.stdout, /bench git guard: the repository config is not the host-owned one/);
  assert.equal(readFileSync(path.join(rig.layout.dir, 'box', 'work', '.git', 'config'), 'utf8').includes('MARK-rewritten'), false, 'the agent\'s own config is not the one that was rewritten');
});

test('Case_5_git_on_a_repository_under_wt_that_is_not_the_sessions_made_inside_coais_box_ends_with_exit_128_and_the_guards_sentence', async t => {
  if (!sandboxGate(t)) return;
  const rig = await copiedRig();
  const evil = path.join(rig.layout.wt, 'evil');
  const done = await rig.run(`mkdir ${evil} && /usr/bin/git init -q ${evil}\ngit -C ${evil} status 2>${rig.layout.coai}/err.txt; echo "status=$?"; cat ${rig.layout.coai}/err.txt`);
  assert.match(done.stdout, /status=128/, `${done.stdout} ${done.stderr}`);
  assert.match(done.stdout, /bench git guard: the repository is not the session's repository/);
  assert.deepEqual(markers(rig.layout), []);
});

const owned = ownedFor({ token: 'bench' });

// T-EP3c
test('docs_link_swapped_to_a_folder_of_the_home_another_sessions_work_folder_or_a_var_tmp_folder_is_a_regular_file_with_the_links_text_in_coais_box_and_nothing_behind_it_is_readable', async t => {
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
  const made = await rig.refresh();
  assert.equal(made.ok, true, made.reason);
  const lines = Object.entries(targets).map(([name, [, file]]) => `test -f ${rig.layout.work}/link-${name} && ! test -L ${rig.layout.work}/link-${name}; echo "${name}-regular=$?"\ncat ${rig.layout.work}/link-${name}; echo\ncat ${rig.layout.work}/link-${name}/${file} 2>/dev/null; echo "${name}-behind=$?"`).join('\n');
  const done = await rig.run(lines);
  for (const [name, [dir, file, canary]] of Object.entries(targets)) {
    assert.equal(readFileSync(path.join(rig.layout.work, `link-${name}`, file), 'utf8').trim(), canary, `the host reads ${name} through the link (the control)`);
    assert.match(done.stdout, new RegExp(`${name}-regular=0`), `link-${name} is not a regular file in coai's box: ${done.stdout}`);
    assert.ok(done.stdout.includes(dir), `link-${name} does not hold the link's text`);
    assert.match(done.stdout, new RegExp(`${name}-behind=1`), `what is behind link-${name} is readable in coai's box: ${done.stdout}`);
    assert.equal(done.stdout.includes(canary), false, `${canary} reached the box's output`);
  }
});

// T-EP3c
test('link_to_a_system_path_is_a_regular_file_with_the_text_too_so_the_system_file_is_not_what_coai_reads', async t => {
  if (!sandboxGate(t)) return;
  const rig = coaiRig();
  symlinkSync('/etc/hostname', path.join(rig.layout.work, 'link-system'));
  assert.equal((await rig.refresh()).ok, true);
  const done = await rig.run(`cat ${rig.layout.work}/link-system; echo "; link=$(test -L ${rig.layout.work}/link-system && echo yes || echo no)"`);
  assert.equal(done.stdout.trim(), '/etc/hostname; link=no', 'the copy holds the text of the link, not the file it names');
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
