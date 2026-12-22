// T-EP5 fake (E10 PR 1, sandbox): the REAL pinned `coai-mcp` in its box behind the bridge, with the proxy allowing nothing and the agy row pointing at coai's own fake CLI (`COAI_FAKECLI`, built from coai's `tests_fakecli`). No login, no network, no vendor.
// It needs the pin in place and `COAI_FAKECLI`: without them it skips with the reason, and under BENCH_REQUIRE_SANDBOX=1 it fails naming what is missing.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { test } from 'node:test';
import { spikeDir } from '../../minigit-bench/test/helpers.mjs';
import { GATE_TOOLS } from '../lib/coai-bridge-policy.mjs';
import { coaiPinPaths } from '../lib/coai-pin.mjs';
import { OPERATOR_HOME, hostGit, nodeDir, sleep } from './coai-box-fixture.mjs';
import { LONG, call, gate, initialize, start, textOf } from './coai-real-fixture.mjs';

const fixturePath = pin => path.join(spikeDir, 'test', 'fixtures', 'real', `coai-mcp-${pin.coaiMcp.files[pin.coaiMcp.exe].slice(0, 12)}-tools-list.json`);

/** The argument names and the required ones of each tool of `GATE_TOOLS`, in the shape of a tools/list entry. */
const tableOf = name => ({ args: Object.keys(GATE_TOOLS[name]).sort(), required: Object.entries(GATE_TOOLS[name]).filter(([, spec]) => spec.required).map(([k]) => k).sort() });
const schemaOf = tool => ({ args: Object.keys(tool.inputSchema?.properties ?? {}).sort(), required: [...(tool.inputSchema?.required ?? [])].sort() });

// T-EP5 (a)
test('the_unfiltered_tools_list_of_the_pinned_coai_mcp_is_the_saved_fixture_and_GATE_TOOLS_agrees_with_it_the_fixture_wins', async t => {
  const g = gate(t);
  if (g === null) return;
  const s = await start(g);
  try {
    assert.equal((await initialize(s)).result.serverInfo.name, 'connect-other-ais');
    s.client.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const filtered = await s.client.next();
    const raw = JSON.parse(s.seen.find(l => JSON.parse(l).id === 2));
    const file = fixturePath(g.pin);
    mkdirSync(path.dirname(file), { recursive: true });
    if (!existsSync(file)) writeFileSync(file, `${JSON.stringify({ coaiMcp: g.pin.coaiMcp.versionText, tools: raw.result.tools }, null, 2)}\n`);
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(raw.result.tools, saved.tools, 'the pinned coai-mcp answers the saved tools/list');
    const byName = Object.fromEntries(saved.tools.map(x => [x.name, x]));
    for (const name of Object.keys(GATE_TOOLS)) {
      assert.ok(byName[name], `GATE_TOOLS names ${name}, which the pinned coai-mcp does not list`);
      assert.deepEqual(tableOf(name), schemaOf(byName[name]), `GATE_TOOLS.${name} differs from the pinned tool's arguments`);
    }
    assert.deepEqual(filtered.result.tools.map(x => x.name).sort(), Object.keys(GATE_TOOLS).sort(), 'the filtered list is exactly the ten');
    assert.ok(saved.tools.length > Object.keys(GATE_TOOLS).length, 'coai lists more tools than the gate lets through');
  } finally {
    await s.stop();
  }
});

/** The bridge log's lines, parsed. */
const logOf = layout => readFileSync(layout.files.coaiBridgeLog, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));

// T-EP5 (b)
test('open_review_plan_resolve_a_commit_review_code_resolve_and_review_document_answer_through_the_bridge_with_one_round_each', async t => {
  const g = gate(t);
  if (g === null) return;
  const s = await start(g);
  try {
    await initialize(s);
    const { layout, branch, client } = s;
    const step = async (id, name, args) => { client.send(call(id, name, args)); const r = await client.next(); assert.equal(r.error, undefined, `${name}: ${JSON.stringify(r.error)}`); assert.notEqual(r.result.isError, true, `${name}: ${JSON.stringify(r.result)}`); return textOf(r); };
    const base = { repoPath: layout.work, branch };
    assert.equal((await step(2, 'providers', {})).providers[0].provider, 'antigravity');
    assert.equal((await step(3, 'open', base)).stage, 'PlanReview');
    assert.equal((await step(4, 'review_plan', { ...base, planText: LONG })).verdict, 'proceed');
    assert.equal((await step(5, 'resolve', { ...base, decisions: '[]' })).stage, 'CodeReview');
    writeFileSync(path.join(layout.work, 'g.txt'), 'x\n');
    hostGit(layout.work, 'add', 'g.txt');
    hostGit(layout.work, 'commit', '-q', '-m', 'three');
    assert.equal((await step(6, 'review_code', { ...base, baseRef: 'HEAD~1', planText: LONG })).verdict, 'proceed');
    assert.equal((await step(7, 'resolve', { ...base, decisions: '[]' })).stage, 'Done');
    assert.equal((await step(8, 'review_document', { ...base, purposeText: LONG, documentText: 'A short document about adding two numbers.', documentName: 'doc' })).verdict, 'proceed');
    await sleep(100);
    const reviews = logOf(layout).filter(l => l.kind === 'reply' && ['review_plan', 'review_code', 'review_document'].includes(l.tool));
    assert.deepEqual(reviews.map(l => l.round?.stage), ['PlanReview', 'CodeReview', 'DocumentReview'], 'the bridge log ties each review call to one round');
    assert.ok(reviews.every(l => l.round.number === 1 && l.round.verdict === 'proceed' && typeof l.sessionId === 'string' && l.sessionId.length > 0), JSON.stringify(reviews));
    const db = new DatabaseSync(path.join(layout.coai, 'coai.db'), { readOnly: true });
    try {
      const rounds = db.prepare('select stage, number, verdict from rounds order by rowid').all().map(r => ({ ...r }));
      assert.deepEqual(rounds, [{ stage: 'PlanReview', number: 1, verdict: 'proceed' }, { stage: 'CodeReview', number: 1, verdict: 'proceed' }, { stage: 'DocumentReview', number: 1, verdict: 'proceed' }]);
    } finally {
      db.close();
    }
    assert.equal(s.proxy.lines.some(l => l.verdict === 'allowed'), false, 'the egress log has no allowed line');
    assertBoxHome(s, g);
  } finally {
    await s.stop();
  }
});

/** The names in the box's home, seen from the host through `/proc/<pid of the box's first process>/root`: only `.gemini`, `.local` and the first parts of the bound paths (their skeleton). */
function assertBoxHome(s, g) {
  const pid = readFileSync(`/proc/${s.box.child.pid}/task/${s.box.child.pid}/children`, 'utf8').trim().split(/\s+/)[0];
  const root = `/proc/${pid}/root${OPERATOR_HOME}`;
  const names = readdirSync(root).sort();
  const first = p => path.relative(OPERATOR_HOME, p).split(path.sep)[0];
  const skeleton = [nodeDir, s.layout.dir, ...Object.values(coaiPinPaths(g.pin, OPERATOR_HOME)), path.dirname(g.fake)].filter(p => p.startsWith(`${OPERATOR_HOME}/`)).map(first);
  const allowed = new Set(['.gemini', '.local', ...skeleton]);
  assert.deepEqual(names.filter(n => !allowed.has(n)), [], `the box's home holds more than the login folders, .local and the skeleton: ${names.join(' ')}`);
  assert.deepEqual(readdirSync(path.join(root, '.gemini')), ['antigravity-cli']);
  assert.deepEqual(readdirSync(path.join(root, '.gemini', 'antigravity-cli')), [], 'no login copy in this test');
}
