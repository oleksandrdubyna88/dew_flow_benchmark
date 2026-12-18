// T-EP5 fake (E10 PR 1, sandbox): the REAL pinned `coai-mcp` in its box behind the bridge, with the proxy allowing nothing and the agy row pointing at coai's own fake CLI (`COAI_FAKECLI`, built from coai's `tests_fakecli`). No login, no network, no vendor.
// It needs the pin in place and `COAI_FAKECLI`: without them it skips with the reason, and under BENCH_REQUIRE_SANDBOX=1 it fails naming what is missing.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { test } from 'node:test';
import { hostLacks, sandboxGate } from '../../minigit-bench/test/helpers.mjs';
import { spikeDir } from '../../minigit-bench/test/helpers.mjs';
import { startBridge } from '../lib/coai-bridge.mjs';
import { GATE_TOOLS } from '../lib/coai-bridge-policy.mjs';
import { startCoaiBox } from '../lib/coai-launch.mjs';
import { coaiPinPaths, coaiPinProblems, loadCoaiPin } from '../lib/coai-pin.mjs';
import { loadCoaiSettings, snapshotBytes } from '../lib/coai-settings.mjs';
import { OPERATOR_HOME, coaiRig, hostGit, nodeDir, rigProxy, sleep } from './coai-box-fixture.mjs';
import { call, lineClient } from './coai-bridge-fixture.mjs';

const LONG = 'The goal is a small function that adds two numbers and returns the sum. When it is done, the function exists, it has one test, and the test passes. The constraints are: no new dependency, no change to the public API, and the code must stay short and readable for the next person who reads it.';
const FAKE_ANSWER = `${JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: '{"findings":[]}', structured_output: { findings: [] }, usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 } } })}\n`;

const skip = (t, why) => { hostLacks(t, why); return null; };

/** What this test needs, or `null` when the host lacks it (the test was skipped, or threw under BENCH_REQUIRE_SANDBOX=1): bwrap, the pin in place, and the fake CLI. */
function gate(t) {
  if (!sandboxGate(t)) return null;
  const pin = loadCoaiPin();
  if (!pin.ok) return skip(t, pin.reason);
  const problems = coaiPinProblems({ pin: pin.value, home: OPERATOR_HOME });
  if (problems.length > 0) return skip(t, `the pinned coai-mcp and agy are not in place: ${problems[0]}`);
  const fake = process.env.COAI_FAKECLI;
  if (fake === undefined || !existsSync(fake)) return skip(t, 'COAI_FAKECLI is not set to the built fake CLI of coai (dew_flow_connect_other_ais src_mcp/tests_fakecli): the real coai-mcp has no reviewer to run');
  return { pin: pin.value, fake };
}

/** The settings view of this test: the committed snapshot with the agy row's `executablePath` = the fake, its sha256 computed over the new bytes (tests use their own settings through the same writer). */
function fakeView(fake) {
  const base = loadCoaiSettings().value;
  const snapshot = { ...base.snapshot, COAI_VENDORS: [{ ...base.snapshot.COAI_VENDORS[0], executablePath: fake }] };
  return { ...base, snapshot, sha256: createHash('sha256').update(snapshotBytes(snapshot)).digest('hex') };
}

/** A running real coai behind the bridge: a tap on coai's lines (to see the unfiltered `tools/list`), the client, the egress lines and a `stop()`. */
async function start({ pin, fake }) {
  const rig = coaiRig({ view: fakeView(fake) });
  const { layout } = rig;
  const proxy = await rigProxy(layout);
  const box = startCoaiBox({ layout, operatorHome: OPERATOR_HOME, nodeDir, pin, cellId: `cell-${layout.rid}`, extra: { FAKECLI_MODE: 'vendor', FAKECLI_STDOUT: FAKE_ANSWER }, extraRo: [path.dirname(fake)] });
  assert.equal(box.ok, true, box.reason);
  const seen = [];
  const upstream = { send: l => box.value.upstream.send(l), onLine: cb => box.value.upstream.onLine(line => { seen.push(line); cb(line); }), onClose: cb => box.value.upstream.onClose(cb) };
  const bridge = await startBridge({ socketPath: layout.sockets.coai, upstream, logPath: layout.files.coaiBridgeLog, work: layout.work, wt: layout.wt });
  const client = await lineClient(layout.sockets.coai, { timeoutMs: 120_000 });
  const stop = async () => { client.socket.destroy(); await bridge.close(); await box.value.stop(); await proxy.close(); };
  return { rig, layout, proxy, box: box.value, seen, client, stop, branch: hostGit(layout.work, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim() };
}

const textOf = reply => JSON.parse(reply.result?.content?.[0]?.text ?? 'null');
const initialize = async s => {
  s.client.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'bench', version: '1' } } });
  const reply = await s.client.next();
  s.client.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  return reply;
};

const fixturePath = pin => path.join(spikeDir, 'test', 'fixtures', 'real', `coai-mcp-${pin.coaiMcp.files[pin.coaiMcp.exe].slice(0, 12)}-tools-list.json`);

/** The argument names and the required ones of each tool of `GATE_TOOLS`, in the shape of a tools/list entry. */
const tableOf = name => ({ args: Object.keys(GATE_TOOLS[name]).sort(), required: Object.entries(GATE_TOOLS[name]).filter(([, spec]) => spec.required).map(([k]) => k).sort() });
const schemaOf = tool => ({ args: Object.keys(tool.inputSchema?.properties ?? {}).sort(), required: [...(tool.inputSchema?.required ?? [])].sort() });

test('T_EP5_a_the_unfiltered_tools_list_of_the_pinned_coai_mcp_is_the_saved_fixture_and_GATE_TOOLS_agrees_with_it_the_fixture_wins', async t => {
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

test('T_EP5_b_open_review_plan_resolve_a_commit_review_code_resolve_and_review_document_answer_through_the_bridge_with_one_round_each', async t => {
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
