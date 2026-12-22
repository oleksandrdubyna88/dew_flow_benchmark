// The push check and the registry of published material (plan §7.2, T22, T23): a blob at a registered path with the registered hash and `pushExempt: [check]` drops that check's findings and counts them; one byte changed, another path, or
// a check not listed keeps the finding; `secrets` is never dropped; a registry that is only on the branch changes nothing; a registry that is wrong, or a ref that does not resolve, fails closed. INVENTED content, fixture repositories.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkBranch as checkBranchAgainst, EXIT, formatReport } from '../lib/push-check.mjs';
import { loadInputs } from '../lib/push-inputs.mjs';
import { exemptChecks, exemptionsOf, NEVER_EXEMPT } from '../lib/push-published.mjs';
import { TASK_REPO_URL } from '../lib/push-remote.mjs';
import { commit, git, makeOrigin, makeTaskRepo, ownedFolder } from './support/push-fixtures.mjs';
import { loadInputsForTest } from './support/push-inputs.mjs';

const REGISTRY_PATH = 'spikes/lang-explore/inputs/published.json';
const MONEY = 'tasks/08-ledger-api/reference/csharp/Money.cs';
const MONEY_TEXT = 'class Money { string Fmt(decimal d) => d.ToString("D2"); } // a .NET number format\n';
const SECRET = `${'github_pat'}_${'aB3dE5gH7jK9mN1pQ3sT5vW7yZ'}_${'aB3dE5gH7jK9mN1pQ3sT5v'}`;
const sha = text => createHash('sha256').update(text).digest('hex');
const inputs = loadInputsForTest({ aidText: 'Header.\nA widget that frobnicates every sprocket twice before lunch will stall.\nFooter.\n' });
const originOf = repo => { try { return git(repo, 'remote', 'get-url', 'origin'); } catch { return TASK_REPO_URL; } };
const checkBranch = args => checkBranchAgainst({ expectedOrigin: originOf(args.repo), ...args });
const checkOf = (result, name) => result.checks.find(c => c.name === name);
const entry = (file, text, pushExempt) => ({ task: '08', kind: 'reference', source: file.split('/reference/')[1], public: file, sha256: sha(text), ...(pushExempt === undefined ? {} : { pushExempt }) });
const published = (...entries) => exemptionsOf(entries.map(e => ({ ...e, pushExempt: e.pushExempt ?? [] })));
const ROW = /^published by decision {3}(\d+) finding\(s\) in (\d+) file\(s\) not reported$/m;

function branchWith(t, files) {
  const repo = makeTaskRepo(t, { origin: makeOrigin(t) });
  git(repo, 'checkout', '-q', '-b', 'topic', 'origin/main');
  commit(repo, 'feat: add files', files);
  return repo;
}
const run = (repo, registry) => checkBranch({ repo, branch: 'topic', inputs: { ...inputs, published: registry } });

test('A_blob_at_the_registered_path_with_the_registered_hash_drops_the_listed_check_and_counts_it', async t => {
  const repo = branchWith(t, { [MONEY]: MONEY_TEXT });
  const control = await run(repo, undefined);
  assert.equal(control.exit, EXIT.REFUSED, 'the control: the finding is there without the registry');
  assert.equal(checkOf(control, 'run-base-text').findings.some(f => f.path === MONEY), true);
  assert.doesNotMatch(formatReport(control), /published by decision/);
  const result = await run(repo, published(entry(MONEY, MONEY_TEXT, ['run-base-text'])));
  assert.equal(result.exit, EXIT.PASS, formatReport(result));
  assert.equal(result.published.entries, 1);
  const row = formatReport(result).match(ROW);
  assert.ok(row !== null, formatReport(result));
  assert.equal(Number(row[1]), checkOf(control, 'run-base-text').findings.filter(f => f.path === MONEY).length);
  assert.equal(row[2], '1');
});

test('One_byte_changed_another_path_or_a_check_that_is_not_listed_keeps_the_finding', async t => {
  const repo = branchWith(t, { [MONEY]: MONEY_TEXT });
  const kept = async (registry, what) => {
    const result = await run(repo, registry);
    assert.equal(result.exit, EXIT.REFUSED, `${what}: ${formatReport(result)}`);
    assert.equal(checkOf(result, 'run-base-text').findings.some(f => f.path === MONEY), true, what);
    assert.match(formatReport(result), /published by decision {3}0 finding\(s\) in 0 file\(s\) not reported/, `${what}: a registry with entries says so, with zero`);
  };
  await kept(published(entry(MONEY, `${MONEY_TEXT}// one byte more\n`, ['run-base-text'])), 'a hash that is not the blob\'s');
  await kept(published(entry('tasks/08-ledger-api/reference/csharp/Other.cs', MONEY_TEXT, ['run-base-text'])), 'another path');
  await kept(published(entry(MONEY, MONEY_TEXT, ['family-names', 'leakcheck'])), 'a check that is not listed');
  await kept(published(entry(MONEY, MONEY_TEXT)), 'an entry with no pushExempt key');
});

test('A_secrets_finding_in_the_registered_blob_is_never_dropped_while_the_listed_check_is_', async t => {
  const text = `${MONEY_TEXT}// key = ${SECRET}\n`;
  const repo = branchWith(t, { [MONEY]: text });
  const result = await run(repo, published(entry(MONEY, text, ['run-base-text', 'secrets'])));
  assert.equal(result.exit, EXIT.REFUSED, formatReport(result));
  assert.equal(checkOf(result, 'secrets').findings.length, 1, 'the secret is reported, whatever the registry says');
  assert.equal(checkOf(result, 'run-base-text').findings.some(f => f.path === MONEY), false, 'the other listed check is still dropped');
  assert.equal(NEVER_EXEMPT, 'secrets');
  assert.deepEqual([...exemptChecks(published(entry(MONEY, text, ['secrets'])), MONEY, Buffer.from(text))], [], 'the helper never returns secrets');
});

/** A bench-like repository whose origin/main holds `files` and whose branch `topic` holds `branchFiles` on top. */
function benchRepo(t, { onMain = {}, onBranch = {} } = {}) {
  const origin = makeOrigin(t);
  const repo = makeTaskRepo(t, { origin, files: { 'plans/one.md': 'published one\n', ...onMain } });
  git(repo, 'push', '-q', 'origin', 'main:main', '--force');
  git(repo, 'fetch', '-q', 'origin');
  git(repo, 'checkout', '-q', '-b', 'topic');
  commit(repo, 'feat: the branch', onBranch);
  return repo;
}
const loaded = (t, repo, extra = {}) => {
  const publicText = `${ownedFolder(t, 'pub')}/public.md`;
  writeFileSync(publicText, 'a public text\n');
  const aid = `${ownedFolder(t, 'aid')}/aid.md`;
  writeFileSync(aid, 'Header.\nA widget that frobnicates every sprocket twice before lunch will stall.\nFooter.\n');
  const secret = `${ownedFolder(t, 'sec')}/key`;
  writeFileSync(secret, 'an invented secret value of the fixture\n');
  return loadInputs({ aid: [aid], publicTexts: [publicText], secretFiles: [secret], benchRepo: repo, ...extra });
};
const REGISTRY = entries => `${JSON.stringify({ schema: 1, decision: { by: 'owner', on: '2026-12-21' }, files: entries }, null, 2)}\n`;

test('The_registry_is_read_at_origin_main_through_the_one_parser_and_a_registry_on_the_branch_only_changes_nothing', async t => {
  const good = REGISTRY([entry(MONEY, MONEY_TEXT, ['run-base-text'])]);
  const onMain = await loaded(t, benchRepo(t, { onMain: { [REGISTRY_PATH]: good } }));
  assert.equal(onMain.ok, true, onMain.reason);
  assert.deepEqual([...onMain.value.published], [[MONEY, { sha256: sha(MONEY_TEXT), pushExempt: ['run-base-text'] }]]);
  const branchOnly = await loaded(t, benchRepo(t, { onBranch: { [REGISTRY_PATH]: good } }));
  assert.equal(branchOnly.ok, true, branchOnly.reason);
  assert.equal(branchOnly.value.published, null, 'a registry that is on the branch only is no registry');
  const edited = benchRepo(t, { onMain: { [REGISTRY_PATH]: REGISTRY([]) } });
  commit(edited, 'feat: the branch widens its own exemption', { [REGISTRY_PATH]: good });
  assert.equal((await loaded(t, edited)).value.published.size, 0, 'the committed branch edit does not count: origin/main decides');
});

test('A_wrong_registry_or_one_with_a_pushExempt_word_that_is_not_legal_fails_closed_as_an_environment_failure', async t => {
  for (const [what, text] of [['not JSON', 'not json'], ['secrets listed', REGISTRY([entry(MONEY, MONEY_TEXT, ['secrets'])])], ['an unknown word', REGISTRY([entry(MONEY, MONEY_TEXT, ['tree-shape'])])], ['a repeat', REGISTRY([entry(MONEY, MONEY_TEXT, ['leakcheck', 'leakcheck'])])], ['not a list', REGISTRY([entry(MONEY, MONEY_TEXT, 'leakcheck')])]]) {
    const result = await loaded(t, benchRepo(t, { onMain: { [REGISTRY_PATH]: text } }));
    assert.equal(result.ok, false, what);
    assert.equal(result.kind, 'env', what);
    assert.match(result.reason, /the check does not run without it/, what);
  }
});

test('A_ref_that_does_not_resolve_fails_closed_and_the_named_public_texts_without_a_bench_repository_read_no_registry', async t => {
  const repo = benchRepo(t);
  git(repo, 'update-ref', '-d', 'refs/remotes/origin/main');
  const missing = await loaded(t, repo);
  assert.equal(missing.ok, false);
  assert.equal(missing.kind, 'env');
  assert.match(missing.reason, /does not resolve to a commit/);
  const seam = await loaded(t, undefined);
  assert.equal(seam.ok, true, seam.reason);
  assert.equal(seam.value.published, null);
});
