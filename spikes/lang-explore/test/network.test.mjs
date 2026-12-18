// "Network was used only by `prepare`" (plan DoD): no module of the pilot but `lib/prepare.mjs` runs npm, names a registry, imports a networking module or runs a git verb that talks to a remote. A scan,
// with its companion: the scan still finds all of that in `prepare.mjs`, so a pass is not an empty scan.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { SPIKE } from '../lib/paths.mjs';
import { stripComments } from '../../minigit-bench/test/scan.mjs';

const NETWORK = [
  [/registry\.npmjs|registry\.yarnpkg|api\.nuget\.org|api\.anthropic\.com/, 'a registry or API host'],
  [/\brunBounded\(\s*'npm'|spawn\w*\(\s*'npm'|'npm',\s*\[/, 'npm run as a process'],
  [/from\s+'node:(?:http|https|http2|net|dns|tls|dgram)'/, 'a networking module'],
  [/\bfetch\(|\bXMLHttpRequest\b|\bcurl\b|\bwget\b/, 'an HTTP client'],
  [/'(?:clone|fetch|pull|push|ls-remote)'/, 'a git verb that talks to a remote'],
];
const modules = () => [path.join(SPIKE, 'explore.mjs'), ...readdirSync(path.join(SPIKE, 'lib')).filter(f => f.endsWith('.mjs')).map(f => path.join(SPIKE, 'lib', f))];
const hits = file => NETWORK.filter(([re]) => re.test(stripComments(readFileSync(file, 'utf8')))).map(([, what]) => what);

// The closed allowance of Stage 1 (F3 PR 5): the pre-registration guard asks the remote for the tag (`ls-remote`) and the series' branch check
// fetches `origin/main` before it compares the registered blobs. They READ the remote with git and nothing else: no npm, no HTTP client, no
// networking module, and no git verb that writes or clones.
const REMOTE_READERS = ['stage-branch.mjs', 'stage-prereg-guard.mjs'];
const GIT_REMOTE = 'a git verb that talks to a remote';
const writesOrClones = file => /'(?:clone|pull|push)'/.test(stripComments(readFileSync(file, 'utf8')));
// The closed allowance of E10 PR 1: the bridge listens on a unix socket in the session folder and the measuring pass connects to it. They import `node:net` for that and for nothing else: a companion test below holds
// that every address they use is a path (never a port or a host), and no other module may import a networking module.
const UNIX_SOCKET_MODULES = ['coai-bridge.mjs', 'coai-measure-pass.mjs'];
const NETWORKING_MODULE = 'a networking module';
const allowedHits = file => {
  if (REMOTE_READERS.includes(path.basename(file))) return hits(file).filter(h => h !== GIT_REMOTE);
  return UNIX_SOCKET_MODULES.includes(path.basename(file)) ? hits(file).filter(h => h !== NETWORKING_MODULE) : hits(file);
};
const TCP_ADDRESS = /\bconnect\(\s*(?:\d|\{)|\.listen\(\s*(?:\d|\{)|\bport\s*:|\bhost\s*:/;

test('No_module_of_the_pilot_but_prepare_reaches_the_network', () => {
  const offenders = modules().filter(f => path.basename(f) !== 'prepare.mjs').map(f => [path.relative(SPIKE, f), allowedHits(f)]).filter(([, h]) => h.length > 0);
  assert.deepEqual(offenders, []);
});

test('The_two_Stage_1_guard_modules_only_read_the_remote_with_fetch_and_ls_remote_and_nothing_else', () => {
  const readers = REMOTE_READERS.map(name => path.join(SPIKE, 'lib', name));
  assert.deepEqual(readers.map(f => [path.basename(f), hits(f)]), REMOTE_READERS.map(name => [name, [GIT_REMOTE]]), 'each reads the remote with git, and that is all the scan finds');
  assert.deepEqual(readers.filter(writesOrClones).map(f => path.basename(f)), [], 'neither clones, pulls nor pushes');
});

test('The_two_unix_socket_modules_of_the_coai_bridge_import_net_for_a_path_address_only_and_use_no_other_network_means', () => {
  const files = UNIX_SOCKET_MODULES.map(name => path.join(SPIKE, 'lib', name));
  assert.deepEqual(files.map(f => [path.basename(f), hits(f)]), UNIX_SOCKET_MODULES.map(name => [name, [NETWORKING_MODULE]]), 'each imports net and nothing else the scan looks for');
  assert.deepEqual(files.filter(f => TCP_ADDRESS.test(stripComments(readFileSync(f, 'utf8')))).map(f => path.basename(f)), [], 'a port or a host address is used');
});

test('The_scan_still_finds_what_it_looks_for_in_prepare_so_the_pass_above_is_not_an_empty_scan', () => {
  const found = hits(path.join(SPIKE, 'lib', 'prepare.mjs'));
  assert.ok(found.includes('npm run as a process'), found.join(', '));
  assert.ok(modules().length >= 15);
});
