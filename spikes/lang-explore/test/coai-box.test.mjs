// T-EP1 (E10 PR 1, spec 2.1 and 2.2): coai's box argv and environment, pure. What the box binds is a literal list; what it never binds is named; the environment keys are a literal sorted list.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ownedFor } from '../../../.agents/conventions/tools/lib/owned.mjs';
import { shellQuote } from '../../minigit-bench/capture/capture-plan.mjs';
import { layoutPaths } from '../../minigit-bench/lib/sandbox.mjs';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';
import { COAI_ENV_KEYS, COAI_EXTRA_HIDDEN, COAI_GIT_CONFIG, coaiBoxArgv, coaiEnv, coaiGitBin } from '../lib/coai-box.mjs';
import { COPY_ENV_KEYS, copyBoxArgv, copyEnv } from '../lib/coai-copy-box.mjs';

const owned = ownedFor({ token: 'bench' });
const operatorHome = '/h/op';
const layout = layoutPaths('/data/e/engage-1', 's1');
const nodeDir = '/h/op/rsd/lang-v2/toolchains/node-v26';
const coaiMcpDir = '/h/op/rsd/lang-v2/toolchains/coai-mcp-abc123abc123';
const agyBinary = '/h/op/rsd/lang-v2/toolchains/agy-1.6.0/agy';
const base = { layout, operatorHome, nodeDir, coaiMcpDir, agyBinary, exists: () => true };
const argvOf = over => coaiBoxArgv({ ...base, ...over });
const pairs = (argv, flag) => argv.flatMap((a, i) => (a === flag ? [argv[i + 1]] : []));

const LITERAL = [
  'bwrap', '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc',
  '--tmpfs', operatorHome, '--tmpfs', '/mnt', '--tmpfs', '/run', '--tmpfs', '/tmp', '--tmpfs', '/var/tmp',
  '--tmpfs', '/home', '--tmpfs', '/root', '--tmpfs', '/srv', '--tmpfs', '/media', '--tmpfs', '/opt', '--tmpfs', '/var', '--tmpfs', '/boot', '--tmpfs', '/snap',
  '--perms', '0700', '--dir', `${operatorHome}/.gemini`, '--perms', '0700', '--dir', `${operatorHome}/.gemini/antigravity-cli`,
  '--perms', '0600', '--file', '3', `${operatorHome}/.gemini/antigravity-cli/antigravity-oauth-token`,
  '--ro-bind', agyBinary, `${operatorHome}/.local/bin/agy`,
  '--ro-bind', nodeDir, nodeDir, '--ro-bind', coaiMcpDir, coaiMcpDir, '--ro-bind', layout.cbox, layout.cbox,
  '--bind', `${layout.crepo}/live`, path.dirname(layout.work), // E10 PR 2: the private copy, at the agent's own paths
  '--bind', layout.coai, layout.coai,
  '--ro-bind', layout.files.coaiSettings, layout.files.coaiSettings,
  '--unshare-net', '--unshare-pid', '--die-with-parent', '--new-session', '--unshare-ipc', '--chdir', layout.coai, '--',
  `${nodeDir}/bin/node`, layout.files.cboxInit, `3128:${layout.sockets.coaiProxy}`, '--', `${coaiMcpDir}/coai-mcp`,
];

test('The_argv_with_a_login_is_the_literal_list_of_the_spec_in_its_order', () => {
  assert.deepEqual(argvOf({ loginFd: 3 }), LITERAL);
});

test('The_bind_sources_are_exactly_the_agy_binary_the_node_and_coai_folders_the_private_copy_and_coais_own_data_and_none_is_under_the_agents_box', () => {
  const argv = argvOf({ loginFd: 3 });
  const sources = [...pairs(argv, '--bind'), ...pairs(argv, '--ro-bind')].filter(p => p !== '/');
  assert.deepEqual(sources.sort(), [agyBinary, nodeDir, coaiMcpDir, layout.cbox, `${layout.crepo}/live`, layout.coai, layout.files.coaiSettings].sort());
  for (const source of sources) {
    for (const never of [layout.work, layout.wt, path.dirname(layout.work)]) assert.equal(source === never || source.startsWith(`${never}/`), false, `${source} is the agent's`);
  }
});

test('No_argument_names_a_store_or_folder_of_the_operator_or_of_the_agent_box_that_coai_must_never_see', () => {
  const never = ['.codex', '.vibe', '.claude', '/.config', '/.ssh', '/.local/share', '/net', '/harness', 'box/config', 'box/home', 'box/out', 'box/tmp', 'box/nuget', 'box/npm', '/otel', '/transcripts'];
  for (const arg of argvOf({ loginFd: 3 })) for (const word of never) assert.equal(arg.includes(word), false, `${arg} holds ${word}`);
  assert.deepEqual(pairs(argvOf({ loginFd: 3 }), '--file').length, 1);
});

/** The destinations an argv gives to one flag: `--dir` has one operand, the others a source and a destination. */
const destinations = (argv, flag) => argv.flatMap((a, i) => (a === flag ? [argv[i + (flag === '--dir' || flag === '--tmpfs' ? 1 : 2)]] : []));

test('Every_destination_under_the_operators_home_is_a_file_a_dir_or_a_read_only_bind_and_the_only_read_write_binds_are_the_session_box_folder_and_coais_data', () => {
  const argv = argvOf({ loginFd: 3 });
  const underHome = d => d.startsWith(`${operatorHome}/`);
  assert.deepEqual(destinations(argv, '--bind'), [path.dirname(layout.work), layout.coai]);
  assert.deepEqual(destinations(argv, '--tmpfs').filter(underHome), [], 'no tmpfs below the home: the home itself is the one hidden path');
  assert.deepEqual([...destinations(argv, '--file'), ...destinations(argv, '--dir'), ...destinations(argv, '--ro-bind')].filter(underHome).sort(), [
    `${operatorHome}/.gemini`, `${operatorHome}/.gemini/antigravity-cli`, `${operatorHome}/.gemini/antigravity-cli/antigravity-oauth-token`, `${operatorHome}/.local/bin/agy`, coaiMcpDir, nodeDir,
  ].sort());
});

test('The_box_has_its_own_network_and_pid_namespaces_dies_with_its_parent_and_never_sets_an_environment_on_argv', () => {
  const argv = argvOf({ loginFd: 3 });
  for (const flag of ['--unshare-net', '--unshare-pid', '--die-with-parent', '--unshare-ipc', '--new-session']) assert.ok(argv.includes(flag), flag);
  for (const flag of ['--setenv', '--clearenv', '--share-net']) assert.equal(argv.includes(flag), false, flag);
});

test('Without_a_login_fd_no_file_is_copied_in_and_the_login_folders_stay_empty', () => {
  const argv = argvOf({});
  assert.equal(argv.includes('--file'), false);
  assert.equal(argv.some(a => a.endsWith('antigravity-oauth-token')), false);
  assert.ok(argv.includes(`${operatorHome}/.gemini/antigravity-cli`));
});

test('A_test_command_replaces_coai_mcp_and_extra_read_only_binds_come_after_the_coai_folder_binds', () => {
  const argv = argvOf({ loginFd: 3, command: ['/bin/true', 'a'], extraRo: ['/fake/cli'] });
  assert.deepEqual(argv.slice(-2), ['/bin/true', 'a']);
  assert.equal(argv.includes(`${coaiMcpDir}/coai-mcp`), false);
  const at = argv.indexOf('/fake/cli');
  assert.ok(at > argv.indexOf(layout.cbox) && argv[at - 1] === '--ro-bind' && argv[at + 1] === '/fake/cli');
});

test('A_directory_the_host_lacks_is_not_mounted_over', () => {
  const argv = argvOf({ loginFd: 3, exists: p => p !== '/snap' && p !== '/media' });
  const tmpfs = pairs(argv, '--tmpfs');
  assert.equal(tmpfs.includes('/snap'), false);
  assert.equal(tmpfs.includes('/media'), false);
  assert.ok(tmpfs.includes('/srv') && tmpfs.includes(operatorHome), 'the home is always hidden; the host data folders are hidden when present');
  assert.deepEqual(COAI_EXTRA_HIDDEN, ['/home', '/root', '/srv', '/media', '/opt', '/var', '/boot', '/snap']);
});

const ENV_ARGS = { layout, operatorHome, cellId: 'cell-s1' };

test('The_environment_keys_are_the_literal_sorted_list_and_carry_the_values_of_the_spec', () => {
  const env = coaiEnv(ENV_ARGS);
  assert.deepEqual(Object.keys(env).sort(), [...COAI_ENV_KEYS]);
  assert.deepEqual([...COAI_ENV_KEYS], [...COAI_ENV_KEYS].sort());
  assert.deepEqual(env, {
    BENCH_CELL: 'cell-s1', COAI_DATA_DIR: layout.coai, GIT_ATTR_NOSYSTEM: '1', GIT_CONFIG_COUNT: '3', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_KEY_0: 'core.hooksPath', GIT_CONFIG_KEY_1: 'core.fsmonitor', GIT_CONFIG_KEY_2: 'safe.bareRepository',
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_VALUE_0: '/dev/null', GIT_CONFIG_VALUE_1: 'false', GIT_CONFIG_VALUE_2: 'explicit', GIT_TERMINAL_PROMPT: '0', GODEBUG: 'tlsechgrease=0', HOME: operatorHome, HTTPS_PROXY: 'http://127.0.0.1:3128', HTTP_PROXY: 'http://127.0.0.1:3128',
    LANG: 'C.UTF-8', NO_PROXY: '127.0.0.1,localhost', PATH: `${layout.cbox}/bin:/usr/bin:/bin`, TMPDIR: '/tmp', XDG_DATA_HOME: `${layout.coai}/local`,
  });
});

test('No_login_of_Claude_the_held_out_key_the_data_side_or_a_session_bus_can_be_in_the_environment', () => {
  const env = coaiEnv({ ...ENV_ARGS, extra: { COAI_FAKECLI: '/x' } });
  for (const key of Object.keys(env)) assert.doesNotMatch(key, /^(CLAUDE_|ANTHROPIC_|COAI_DATA_SIDE$|SSH_AUTH_SOCK$|XDG_RUNTIME_DIR$|DBUS_SESSION_BUS_ADDRESS$)/i);
  assert.equal(env.COAI_FAKECLI, '/x', 'extra may add');
});

test('An_extra_key_that_is_in_the_base_throws_whatever_its_case', () => {
  assert.throws(() => coaiEnv({ ...ENV_ARGS, extra: { HOME: '/x' } }), /extra may only ADD keys; HOME/);
  assert.throws(() => coaiEnv({ ...ENV_ARGS, extra: { https_proxy: 'x' } }), /HTTPS_PROXY, in another case/);
});

test('coaiBoxArgv_throws_when_the_work_and_wt_folders_have_different_parents_and_never_binds_the_agents_folders', () => {
  assert.throws(() => argvOf({ layout: { ...layout, wt: '/data/e/engage-1/s1/other/wt' } }), /same parent/);
  const argv = argvOf({ loginFd: 3 });
  for (const never of [layout.work, layout.wt]) assert.equal(argv.includes(never), false, `${never} is an operand`);
  assert.equal(argv.some(a => a.startsWith(`${path.dirname(layout.work)}/`)), false, 'no operand is below <session>/box');
});

test('The_git_config_has_exactly_the_core_lines_of_the_spec_and_none_that_could_run_a_program', () => {
  assert.equal(COAI_GIT_CONFIG, '[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n\tbare = false\n\tlogallrefupdates = true\n\thooksPath = /dev/null\n\tfsmonitor = false\n\tsymlinks = false\n');
  for (const word of ['include', 'extensions', 'filter', 'diff', 'merge', 'alias', 'url', 'credential', 'pager', 'sshCommand', 'attributesFile']) assert.equal(COAI_GIT_CONFIG.includes(word), false, word);
});

/** The wrapper of `coaiGitBin`, WRITTEN to an owned folder and RUN (the text is generated code: never matched as a string). The "node" it names is a tiny script that records its arguments, one per NUL, in a folder whose name holds a quote and a space. */
function runWrapper(t, { realGit = '/usr/bin/git', callArgs = [] } = {}) {
  const dir = owned.ownedDir(t, 'coai-gitbin');
  const nodeHome = path.join(dir, "no'de dir");
  mkdirSync(path.join(nodeHome, 'bin'), { recursive: true });
  const record = path.join(dir, 'argv.bin');
  writeFileSync(path.join(nodeHome, 'bin', 'node'), `#!/bin/sh\nprintf '%s\\0' "$@" > ${shellQuote(record)}\n`, { mode: 0o755 });
  const oddLayout = layoutPaths(path.join(dir, "ro'ot dir"), "r'1");
  const wrapper = path.join(dir, 'git');
  writeFileSync(wrapper, coaiGitBin({ layout: oddLayout, nodeDir: nodeHome, realGit }), { mode: 0o755 });
  const r = spawnSync(wrapper, callArgs, { env: {}, encoding: 'utf8', timeout: 10_000, killSignal: 'SIGKILL' });
  return { r, oddLayout, nodeHome, received: existsSync(record) ? readFileSync(record, 'utf8').split('\0').slice(0, -1) : null };
}

test('The_git_wrapper_script_when_run_hands_the_guard_the_real_git_the_session_repository_coais_folder_and_every_call_argument_whole_even_when_the_paths_hold_a_quote_and_a_space', t => {
  const realGit = "/o'dd git dir/git";
  const callArgs = ['status', '--porcelain', 'a b', "it's", '$HOME', '*', ''];
  const { r, oddLayout, received } = runWrapper(t, { realGit, callArgs });
  assert.equal(r.status, 0, `the wrapper did not run the fake node: ${r.stderr}`);
  assert.deepEqual(received, [oddLayout.files.coaiGitGuard, realGit, `${oddLayout.work}/.git`, oddLayout.coai, '--', ...callArgs]);
  for (const odd of [oddLayout.files.coaiGitGuard, oddLayout.coai]) assert.match(odd, /['\s]/, 'the fixture paths do hold a quote or a space');
});

test('The_git_wrapper_script_with_no_call_arguments_passes_only_the_guard_words_and_the_separator', t => {
  const { r, oddLayout, received } = runWrapper(t);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(received, [oddLayout.files.coaiGitGuard, '/usr/bin/git', `${oddLayout.work}/.git`, oddLayout.coai, '--']);
});

test('Coai_s_environment_turns_off_Go_s_GREASE_ECH_so_the_strict_proxy_can_pass_agy', () => {
  // Found by the live run of 2026-12-18: agy (Go crypto/tls) sends a GREASE encrypted_client_hello on every hello, and the
  // egress proxy refuses any ECH. Go's own switch `tlsechgrease=0` stops it inside coai's box; the proxy's rule is unchanged.
  const env = coaiEnv({ layout: layoutPaths('/series/s', 'r1'), operatorHome: '/home/nobody', cellId: 'c' });
  assert.equal(env.GODEBUG, 'tlsechgrease=0');
  assert.equal(COAI_ENV_KEYS.includes('GODEBUG'), true);
});

test('T_EP1_the_copy_box_argv_is_the_literal_list_of_the_spec_in_its_order_and_its_environment_keys_are_the_literal_sorted_list', () => {
  const argv = copyBoxArgv({ layout, operatorHome, nodeDir, exists: () => true });
  assert.deepEqual(argv, [
    'bwrap', '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc',
    '--tmpfs', operatorHome, '--tmpfs', '/mnt', '--tmpfs', '/run', '--tmpfs', '/tmp', '--tmpfs', '/var/tmp',
    '--tmpfs', '/home', '--tmpfs', '/root', '--tmpfs', '/srv', '--tmpfs', '/media', '--tmpfs', '/opt', '--tmpfs', '/var', '--tmpfs', '/boot', '--tmpfs', '/snap',
    '--ro-bind', nodeDir, nodeDir, '--ro-bind', `${layout.crepo}/bin`, `${layout.crepo}/bin`, '--ro-bind', layout.files.crepoSpec, layout.files.crepoSpec,
    '--ro-bind', layout.work, '/tmp/live/work', '--ro-bind', layout.wt, '/tmp/live/wt',
    '--bind', `${layout.crepo}/next`, path.dirname(layout.work),
    '--unshare-net', '--unshare-pid', '--die-with-parent', '--new-session', '--unshare-ipc', '--chdir', layout.work, '--',
    `${nodeDir}/bin/node`, '--max-old-space-size=256', `${layout.crepo}/bin/coai-copy.mjs`, layout.files.crepoSpec,
  ]);
  assert.deepEqual([...COPY_ENV_KEYS], ['BENCH_CELL', 'GIT_ATTR_NOSYSTEM', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_KEY_1', 'GIT_CONFIG_KEY_2', 'GIT_CONFIG_NOSYSTEM', 'GIT_CONFIG_VALUE_0', 'GIT_CONFIG_VALUE_1', 'GIT_CONFIG_VALUE_2', 'GIT_TERMINAL_PROMPT', 'HOME', 'LANG', 'PATH', 'TMPDIR']);
  assert.deepEqual(Object.keys(copyEnv({ cellId: 'c' })).sort(), [...COPY_ENV_KEYS]);
});

test('git_started_in_a_folder_that_holds_a_bare_repository_refuses_to_read_it_under_the_environment_of_coais_box_and_of_the_copy_box', () => {
  const dir = tmpDir('bare-explicit');
  const bare = path.join(dir, 'embedded');
  assert.equal(spawnSync('/usr/bin/git', ['init', '-q', '--bare', bare], { encoding: 'utf8', timeout: 30_000, env: { PATH: '/usr/bin:/bin', HOME: dir, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } }).status, 0);
  writeFileSync(path.join(bare, 'config'), '[core]\n\trepositoryformatversion = 0\n\tbare = true\n\tfsmonitor = /bin/true\n');
  const ask = env => spawnSync('/usr/bin/git', ['-C', bare, 'rev-parse', '--git-dir'], { encoding: 'utf8', timeout: 30_000, env: { ...env, PATH: '/usr/bin:/bin', HOME: dir } });
  const plain = ask({ GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' });
  assert.equal(plain.status, 0, 'a git with no such key reads the embedded bare repository');
  for (const [label, env] of [['coai', coaiEnv(ENV_ARGS)], ['copy box', copyEnv({ cellId: 'c' })]]) {
    const refused = ask(env);
    assert.notEqual(refused.status, 0, `${label}: git read the embedded bare repository`);
    assert.match(refused.stderr, /cannot use bare repository/, label);
  }
});
