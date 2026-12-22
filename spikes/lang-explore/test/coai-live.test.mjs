// T-EP4 and T-EP5 live (E10 PR 1): the real pinned coai-mcp with the REAL agy in coai's box, a copy of the operator's login on a tmpfs, the proxy allowing only the measured hosts. THESE TESTS CALL THE VENDOR: they run only with ENGAGE_LIVE=1, after
// the operator ran agy on the host (so its login is fresh) and after `explore.mjs coai-measure --live --quiet-confirmed` wrote `inputs/coai-hosts.json`. Without ENGAGE_LIVE=1 they skip: they are the live step's tests, not a host capability the suite requires.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { test } from 'node:test';
import { egressProxy } from '../../minigit-bench/lib/egress.mjs';
import { tokenHits } from '../../minigit-bench/lib/token-scan.mjs';
import { spikeDir } from '../../minigit-bench/test/helpers.mjs';
import { startBridge } from '../lib/coai-bridge.mjs';
import { COAI_ENV_KEYS, coaiEnv } from '../lib/coai-box.mjs';
import { loadCoaiHosts } from '../lib/coai-hosts.mjs';
import { hostAgyCheck, startCoaiBox } from '../lib/coai-launch.mjs';
import { agyLoginFile, loginFingerprint, stageAgyLogin, storeUnchanged } from '../lib/coai-login.mjs';
import { coaiPinProblems, loadCoaiPin } from '../lib/coai-pin.mjs';
import { OPERATOR_HOME, coaiRig, hostGit, nodeDir } from './coai-box-fixture.mjs';
import { LONG, call, initialize, textOf } from './coai-real-fixture.mjs';
import { lineClient } from './coai-bridge-fixture.mjs';

const LIVE = process.env.ENGAGE_LIVE === '1';
const SKIP = LIVE ? false : 'ENGAGE_LIVE is not 1: these tests call the vendor';
const CODEX_LOGIN = path.join(OPERATOR_HOME, '.codex', 'auth.json');

/** What the live tests need, or throws a sentence: the hosts file, the pin, a staged login (its descriptor is the caller's). */
function prerequisites() {
  const hosts = loadCoaiHosts();
  assert.equal(hosts.ok, true, hosts.reason);
  const pin = loadCoaiPin();
  assert.equal(pin.ok, true, pin.reason);
  assert.deepEqual(coaiPinProblems({ pin: pin.value, home: OPERATOR_HOME }), []);
  return { hosts: hosts.value, pin: pin.value };
}

const stage = () => { const login = stageAgyLogin({ operatorHome: OPERATOR_HOME }); assert.equal(login.ok, true, login.reason); return login.value; };

/** A live session: the proxy with the measured hosts, the real coai in its box with a login copy, the bridge and a client. */
async function liveSession({ hosts, pin }) {
  const rig = coaiRig();
  const { layout } = rig;
  const lines = [];
  const proxy = await egressProxy({ socketPath: layout.sockets.coaiProxy, allow: hosts.hosts, log: l => lines.push(l) });
  const box = startCoaiBox({ layout, operatorHome: OPERATOR_HOME, nodeDir, pin, login: stage(), cellId: `cell-${layout.rid}` });
  assert.equal(box.ok, true, box.reason);
  const bridge = await startBridge({ socketPath: layout.sockets.coai, upstream: box.value.upstream, logPath: layout.files.coaiBridgeLog, work: layout.work, wt: layout.wt });
  const client = await lineClient(layout.sockets.coai, { timeoutMs: 15 * 60 * 1000 });
  const stop = async () => { client.socket.destroy(); await bridge.close(); await box.value.stop(); await proxy.close(); };
  return { rig, layout, lines, box: box.value, client, stop, branch: hostGit(layout.work, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim() };
}

/** A verdict a reviewer gave: a text that is not `not_reviewed` (coai's refusal of a call carries no verdict at all). */
const answeredVerdict = body => typeof body?.verdict === 'string' && body.verdict !== 'not_reviewed';

/**
 * The `resolve` decisions for the round just run: every open finding of coai's `status` (`pending`, measured 2026-12-18) rejected with a reason, because the
 * test's plan is a fixed stub that is never changed. An empty list would leave the round awaiting its decisions, and coai then refuses the next review.
 */
async function rejectAll(step, id, base) {
  const pending = (await step(id, 'status', base)).body?.pending;
  assert.ok(Array.isArray(pending), 'status answers with its open findings');
  return JSON.stringify(pending.map((_, finding) => ({ finding, action: 'reject', reason: 'The live test sends a fixed stub plan and never changes it.' })));
}

const stepOf = s => async (id, name, args) => { s.client.send(call(id, name, args)); const r = await s.client.next(); assert.equal(r.error, undefined, JSON.stringify(r.error)); return { reply: r, body: textOf(r) }; };

/** Every small text file of coai's data folder and of the work repository's `.git` (what a login could leak into). */
function textFiles(layout) {
  const out = [];
  const walk = (dir, accept) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, accept); else if (e.isFile() && accept(p) && statSync(p).size < 1024 * 1024) out.push(p); } };
  walk(layout.coai, p => !/\.db(-wal|-shm)?$/.test(p));
  walk(path.join(layout.work, '.git'), p => statSync(p).size < 64 * 1024);
  return [...out, layout.files.coaiBridgeLog, layout.files.coaiEgressLog, layout.files.coaiStderr].filter(existsSync);
}

const hitsIn = files => tokenHits(files.map(f => ({ source: f, text: readFileSync(f, 'utf8') })));

// T-EP4
test('live_agy_in_coais_box_answers_a_plan_round_and_the_operators_login_files_are_unchanged_and_nothing_leaks', { skip: SKIP }, async () => {
  const need = prerequisites();
  const before = { agy: loginFingerprint(agyLoginFile(OPERATOR_HOME)), codex: loginFingerprint(CODEX_LOGIN) };
  assert.ok(before.agy.ok && before.codex.ok);
  const s = await liveSession(need);
  let files;
  try {
    await initialize(s);
    const step = stepOf(s);
    const providers = (await step(2, 'providers', {})).body.providers.find(p => p.provider === 'antigravity');
    assert.equal(providers.enabled, true);
    assert.equal(providers.cliFound, true, 'providers shows the agy CLI');
    assert.ok(providers.auth, 'providers shows a sign-in');
    await step(3, 'open', { repoPath: s.layout.work, branch: s.branch });
    const plan = (await step(4, 'review_plan', { repoPath: s.layout.work, branch: s.branch, planText: LONG })).body;
    assert.notEqual(plan.verdict, 'not_reviewed', `no reviewer answered: ${JSON.stringify(plan).slice(0, 300)}`);
    assert.equal(s.lines.some(l => l.verdict === 'allowed'), true, 'agy reached its hosts through the proxy');
  } finally {
    await s.stop();
  }
  const probe = startCoaiBox({ layout: s.layout, operatorHome: OPERATOR_HOME, nodeDir, pin: need.pin, login: stage(), cellId: 'cell-probe', command: ['sh', '-c', 'ls ~/.codex >/dev/null 2>&1; echo "codex=$?"; echo x > ~/.gemini/antigravity-cli/PROBE-FILE; echo "wrote=$?"'] });
  assert.equal(probe.ok, true, probe.reason);
  let out = '';
  probe.value.child.stdout.on('data', d => { out += d; });
  await probe.value.exited;
  assert.match(out, /codex=[12]/, 'there is no ~/.codex in coai\'s box');
  assert.match(out, /wrote=0/);
  assert.equal(existsSync(path.join(OPERATOR_HOME, '.gemini', 'antigravity-cli', 'PROBE-FILE')), false, 'a file written beside the login copy is not on the host');
  assert.equal(storeUnchanged(before.agy.value, agyLoginFile(OPERATOR_HOME)).ok, true, 'the operator\'s agy login is unchanged');
  assert.equal(storeUnchanged(before.codex.value, CODEX_LOGIN).ok, true, 'the operator\'s Codex login is unchanged');
  const host = await hostAgyCheck({ operatorHome: OPERATOR_HOME });
  assert.equal(host.ok && host.value.passed, true, 'the host\'s own agy still works');
  assert.deepEqual(Object.keys(coaiEnv({ layout: s.layout, operatorHome: OPERATOR_HOME, cellId: 'c' })).sort(), [...COAI_ENV_KEYS]);
  files = textFiles(s.layout);
  assert.deepEqual(hitsIn(files), [], 'a token shape stands in a log, a coai file or a .git file');
});

/** A row with its free text replaced by its length and its paths by `<session>`: the shape of a real round, no content. */
const scrub = (row, layout) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v !== 'string' ? v : v.includes(layout.dir) ? '<session>' : ['stage', 'status', 'verdict', 'provider', 'kind', 'role'].includes(k) ? v : `<${v.length} chars>`]));

// T-EP5
test('live_the_flow_with_real_agy_writes_the_first_real_fixtures_of_coai_usage_and_the_round_strings', { skip: SKIP }, async () => {
  const need = prerequisites();
  const s = await liveSession(need);
  try {
    await initialize(s);
    const step = stepOf(s);
    const base = { repoPath: s.layout.work, branch: s.branch };
    await step(2, 'open', base);
    assert.ok(answeredVerdict((await step(3, 'review_plan', { ...base, planText: LONG })).body), 'the plan round has a reviewer verdict');
    await step(4, 'resolve', { ...base, decisions: await rejectAll(step, 40, base) });
    assert.ok(answeredVerdict((await step(5, 'review_code', { ...base, baseRef: 'HEAD~1', planText: LONG })).body), 'the code round has a reviewer verdict (a refusal has none)');
    await step(6, 'resolve', { ...base, decisions: await rejectAll(step, 60, base) });
    const reviews = readFileSync(s.layout.files.coaiBridgeLog, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(l => l.kind === 'reply' && l.tool?.startsWith('review_'));
    assert.ok(reviews.every(l => l.round !== null), 'each review call is tied to one round');
    const dir = path.join(spikeDir, 'test', 'fixtures', 'real', `coai-${need.pin.coaiMcp.files[need.pin.coaiMcp.exe].slice(0, 12)}`);
    mkdirSync(dir, { recursive: true });
    const db = new DatabaseSync(path.join(s.layout.coai, 'coai.db'), { readOnly: true });
    const tables = {};
    for (const { name } of db.prepare("select name from sqlite_master where type='table' and name in ('sessions','rounds','reviewers','findings')").all()) tables[name] = db.prepare(`select * from "${name}"`).all().map(r => scrub({ ...r }, s.layout));
    db.close();
    writeFileSync(path.join(dir, 'db.json'), `${JSON.stringify(tables, null, 2)}\n`);
    const usage = path.join(s.layout.coai, 'usage.jsonl');
    if (existsSync(usage)) {
      assert.deepEqual(hitsIn([usage]), [], 'the usage ledger holds no token shape');
      writeFileSync(path.join(dir, 'usage.jsonl'), readFileSync(usage, 'utf8'));
    }
    console.log(`real round strings: ${JSON.stringify(reviews.map(l => l.round))}`);
  } finally {
    await s.stop();
  }
});
