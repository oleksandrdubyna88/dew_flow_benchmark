// T-EP6 (E10 PR 2): the bare arm's launch products are byte-equal to what origin/main 598fae26 built. EP-D9: every bare default stays as it was, and a widening of PR 2 is seen here first.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { bareLaunchProducts } from './bare-baseline-fixture.mjs';

const FIXTURE = new URL('./fixtures/bare-launch-baseline.json', import.meta.url);

// `BENCH_WRITE_BASELINE=1` rewrites the fixture: only ever run on origin/main 598fae26, never on a PR 2 commit.
if (process.env.BENCH_WRITE_BASELINE === '1') writeFileSync(FIXTURE, `${JSON.stringify(await bareLaunchProducts(), null, 2)}\n`);

test('The_bare_mcp_json_settings_argv_environment_and_harness_files_equal_the_baseline_of_main', async () => {
  const baseline = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  const now = JSON.parse(JSON.stringify(await bareLaunchProducts()));
  for (const key of Object.keys(baseline)) assert.deepEqual(now[key], baseline[key], `${key} differs from the baseline`);
  assert.deepEqual(Object.keys(now).sort(), Object.keys(baseline).sort(), 'the same set of products');
});

test('The_baseline_holds_the_bare_features_it_guards_so_an_empty_fixture_is_not_a_pass', async () => {
  const baseline = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  assert.equal(baseline.mcpJson, '{\n  "mcpServers": {}\n}\n');
  assert.ok(baseline.agentBoxArgv.some((a, i) => a === '--ro-bind' && baseline.agentBoxArgv[i + 1] === '/dev/null' && baseline.agentBoxArgv[i + 2] === '/usr/bin/gh'), 'the bare box hides gh');
  assert.ok(baseline.harnessFiles.length >= 4, baseline.harnessFiles.join(','));
  assert.ok(baseline.claudeArgv.includes('--strict-mcp-config'));
  assert.equal(baseline.agentEnv.BENCH_CELL, 'cell-a');
});
