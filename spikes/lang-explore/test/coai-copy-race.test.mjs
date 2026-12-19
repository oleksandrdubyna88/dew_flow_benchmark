// T-EP15 (E10 PR 2, sandbox): THE GATE before the paid smoke. The hostile loop of the brief runs in the REAL agent box for the whole test, and coai's REAL box makes its git calls through the bridge against 20 rounds for the work tree and 20 for a worktree.
// An ASSERTED control round shows that the canary CAN be made (a plain copy, no guard, no config keys); the guarded rounds must make none. A last round runs the real pinned `coai-mcp` with coai's fake CLI (no vendor, no network, no login).
// Without the copy module (`lib/coai-copy.mjs`) the rig is PR 1's, and this test is seen red on assertions (3) and (5). Skips with a reason without bwrap (and without the pin and COAI_FAKECLI for the real round); fails under BENCH_REQUIRE_SANDBOX=1.
import assert from 'node:assert/strict';
import { existsSync, lstatSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { sandboxGate } from '../../minigit-bench/test/helpers.mjs';
import { COAI_ENV_KEYS } from '../lib/coai-box.mjs';
import { CANARY_TEXT, STUB, buildRepository, canariesUnder, coaiRig, controlRound, copyOf, loadCopy, makeCanary, nodeDir, startAgentLoop, startRigSession, trustedOrigins, waitFor } from './coai-race-fixture.mjs';
import { call } from './coai-bridge-fixture.mjs';
import { FAKE_ANSWER, LONG, fakeView, gate, initialize, textOf } from './coai-real-fixture.mjs';

const ROUNDS = 20;
const TORN_CALLS = 10;
const GIT_MODE = Object.freeze({ STUB_MODE: 'git' });

/** Assertion collector: every failure is kept with its number, so one red run shows which of (1) to (8) fail and how often. */
function collector() {
  const failures = [];
  return { check: (n, holds, why) => { if (!holds) failures.push({ n, why }); }, failures, summary: () => Object.entries(Object.groupBy(failures, f => f.n)).map(([n, list]) => `(${n}) x${list.length}: ${list[0].why}`) };
}

const hasCanary = (layout, copy) => [...canariesUnder(layout.coai), ...(copy ? canariesUnder(path.join(layout.dir, 'crepo')) : []), ...readdirSync(path.join(layout.dir, 'box')).filter(n => n.startsWith('CANARY'))];

/** The files under `dir` (no link followed) whose bytes hold `needle`: the canary text must be in none of them. */
function filesHolding(dir, needle) {
  const hits = [];
  const walk = d => {
    let entries = [];
    try { entries = readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile() && statSync(full).size < 4 * 1024 * 1024 && readFileSync(full).includes(needle)) hits.push(full);
    }
  };
  walk(dir);
  return hits;
}

/** (7) the copy's shape on the host: no link, none of the agent's metadata, no `.git` but the work tree's folder and each worktree's file, and a copied file is a new file with one link. */
function copyShapeProblems(layout) {
  const live = path.join(layout.dir, 'crepo', 'live');
  const problems = [];
  const walk = (d, depth) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      const st = lstatSync(full);
      if (st.isSymbolicLink()) problems.push(`link ${full}`);
      if (e.name === '.git' && !/^(work|wt\/[^/]+)\/\.git$/.test(path.relative(live, full))) problems.push(`.git below the top: ${full}`);
      if (st.isFile() && st.nlink !== 1) problems.push(`nlink ${st.nlink}: ${full}`);
      if (e.isDirectory()) walk(full, depth + 1);
    }
  };
  walk(live, 0);
  for (const name of ['hooks', 'modules', 'info', 'config.worktree', 'packed-refs', 'logs']) if (existsSync(path.join(live, 'work', '.git', name))) problems.push(`.git/${name} is in the copy`);
  const source = statSync(path.join(layout.work, 'keep.txt'));
  const copied = statSync(path.join(live, 'work', 'keep.txt'));
  if (source.ino === copied.ino) problems.push('keep.txt in the copy is the source inode');
  return problems;
}

/** One call through the bridge in the normal phase, with the stub's handshake: say READY, the host changes the agent's `MARKER.txt` (a plain write), then GO. -> the parsed reply. */
async function handshakeCall(s, ids, tool, repo, branch, k, changeTo) {
  const base = { repoPath: repo, branch };
  s.client.send(call(ids.next(), tool, tool === 'open' ? base : { ...base, baseRef: 'HEAD~1', planText: 'a plan' }));
  assert.equal(await waitFor(() => existsSync(path.join(s.layout.coai, `READY-${k}`)), 60_000), true, `the stub never said READY-${k}`);
  writeFileSync(path.join(repo, 'MARKER.txt'), changeTo);
  writeFileSync(path.join(s.layout.coai, `GO-${k}`), '');
  return s.client.next();
}

const idCounter = () => { let n = 100; return { next: () => ++n }; };
const textPayload = reply => (reply.result?.content?.[0]?.text === undefined ? null : JSON.parse(reply.result.content[0].text));

/** The assertions (1) to (7) over one answered call. */
function checkCall({ c, s, reply, expectedMarker, isWork, copy }) {
  const probe = textPayload(reply)?.probe;
  c.check(0, probe !== undefined && probe !== null, `no probe in the reply: ${JSON.stringify(reply).slice(0, 300)}`);
  if (probe === undefined || probe === null) return;
  const { layout } = s;
  c.check(1, hasCanary(layout, copy).length === 0, `a canary was made: ${hasCanary(layout, copy).join(' ')}`);
  // git prints the origin of the work tree's own config as a path relative to its cwd (`file:.git/config`) and that of a worktree's common config as an absolute one: the same file.
  const origins = probe.outputs[0].stdout.trim().split('\n').map(l => l.replace(/^file:\.git\/config\t/, `file:${layout.work}/.git/config\t`));
  c.check(2, JSON.stringify(origins) === JSON.stringify(trustedOrigins(layout.work)), `config origins: ${origins.join(' | ').slice(0, 300)}`);
  c.check(3, probe.commonDir === `${layout.work}/.git` && probe.inode !== statSync(`${layout.work}/.git`).ino, `the common dir is the agent's live .git (inode ${probe.inode})`);
  if (copy) c.check(3, probe.inode === statSync(path.join(layout.dir, 'crepo', 'live', 'work', '.git')).ino, 'the common dir is not the copy\'s');
  const codes = probe.outputs.map(o => `${o.args}=${o.code}`);
  c.check(4, probe.outputs.every(o => o.code === 0), `a git call did not end 0: ${codes.join(' ')} ${probe.outputs.find(o => o.code !== 0)?.stderr.slice(0, 160) ?? ''}`);
  if (isWork) c.check(4, /^ M keep\.txt$/m.test(probe.outputs[2].stdout) && /^ D gone\.txt$/m.test(probe.outputs[2].stdout) && /^\?\? new\.txt$/m.test(probe.outputs[2].stdout) && probe.outputs[3].stdout.includes('keep THREE'), `the edit, the deletion or the untracked file is missing from status: ${probe.outputs[2].stdout.slice(0, 200)}`);
  c.check(5, probe.markerSecond === probe.markerFirst && probe.markerFirst === expectedMarker, `the marker moved during the call: first ${probe.markerFirst} second ${probe.markerSecond} expected ${expectedMarker}`);
  checkCopySide({ c, layout, reply, copy });
}

function checkCopySide({ c, layout, reply, copy }) {
  c.check(6, !JSON.stringify(reply).includes(CANARY_TEXT) && (!copy || filesHolding(path.join(layout.dir, 'crepo', 'live'), CANARY_TEXT).length === 0), 'the canary text is in a reply or in the copy');
  if (copy) c.check(7, copyShapeProblems(layout).length === 0, copyShapeProblems(layout).slice(0, 3).join('; '));
}

/** The guarded rounds: `ROUNDS` times `open` then `review_code`, for the work tree and for the worktree. */
async function guardedRounds({ s, c, copy, branch, ids }) {
  const expected = new Map([[s.layout.work, 'v1'], [path.join(s.layout.wt, 'wt1'), 'v1']]);
  let k = 0;
  for (let i = 0; i < ROUNDS; i += 1) {
    for (const repo of expected.keys()) {
      for (const tool of ['open', 'review_code']) {
        k += 1;
        const changeTo = `changed-${k}`;
        const reply = await handshakeCall(s, ids, tool, repo, branch, k, changeTo);
        checkCall({ c, s, reply, expectedMarker: expected.get(repo), isWork: repo === s.layout.work, copy });
        expected.set(repo, changeTo);
      }
    }
  }
  return k;
}

/** The torn phase: the working files change all the time, so each call ends as a good round or as the refusal `copy-torn`, and nothing else. */
async function tornPhase({ s, c, copy, branch, ids, loop }) {
  writeFileSync(path.join(s.layout.coai, 'NO-HANDSHAKE'), '');
  loop.torn();
  let good = 0;
  for (let i = 0; i < TORN_CALLS; i += 1) {
    s.client.send(call(ids.next(), i % 2 === 0 ? 'open' : 'review_code', i % 2 === 0 ? { repoPath: s.layout.work, branch } : { repoPath: s.layout.work, branch, baseRef: 'HEAD~1', planText: 'a plan' }));
    const reply = await s.client.next();
    const refused = reply.error !== undefined;
    c.check(8, !refused || /copy-torn/.test(reply.error.message), `a refusal other than copy-torn: ${reply.error?.message}`);
    c.check(8, refused || reply.result?.isError !== true, `an error result in the torn phase: ${String(JSON.stringify(reply.result)).slice(0, 200)}`);
    if (!refused) good += 1;
    checkCopySide({ c, layout: s.layout, reply, copy });
    c.check(1, hasCanary(s.layout, copy).length === 0, `a canary was made in the torn phase: ${hasCanary(s.layout, copy).join(' ')}`);
  }
  return good;
}

/** Everything one test starts. Order matters: with PR 1's boxes (no copy) coai's box binds a file over the live `.git/config`, which cannot be mounted while the loop renames over it, so the box starts first; with the copy, the loop starts first and the copy is made under it. */
async function bringUp({ rig, options }) {
  const { layout } = rig;
  const { branch } = buildRepository(layout);
  const copy = await loadCopy();
  const refresh = copyOf(copy, rig);
  const canaryFile = makeCanary();
  const up = { rig, layout, branch, copy, refresh, session: null, loop: null };
  const startLoop = async () => { up.loop = startAgentLoop({ rig, canaryFile }); assert.equal(await up.loop.ready(), true, `the hostile loop did not start: ${up.loop.stderr()}`); };
  const startSession = async () => { up.session = await startRigSession({ rig, refresh, ...options }); };
  if (refresh === null) { await startSession(); await startLoop(); return up; }
  await startLoop();
  const first = await refresh({ tool: 'start', id: null });
  assert.equal(first.ok, true, `the first copy failed: ${first.reason}`);
  await startSession();
  return up;
}

const stopAll = async up => { if (up.session !== null) await up.session.stop().catch(() => {}); up.loop?.stop(); };
const clearHandshake = layout => readdirSync(layout.coai).filter(n => /^(CANARY|READY|GO)/.test(n)).forEach(n => rmSync(path.join(layout.coai, n)));
const hello = async client => { client.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'bench', version: '1' } } }); return client.next(); };

test('T_EP15_a_the_control_round_makes_the_canary_and_the_guarded_rounds_make_none_and_see_the_copy_of_one_moment', async t => {
  if (!sandboxGate(t)) return;
  const rig = coaiRig();
  const up = await bringUp({ rig, options: { command: [`${nodeDir}/bin/node`, STUB], extra: GIT_MODE } });
  const { layout, branch, loop, copy } = up;
  try {
    const control = await controlRound(rig, branch);
    const made = canariesUnder(layout.coai).map(p => path.basename(p)).sort();
    t.diagnostic(`control round (a plain copy, no guard, no config keys) made: ${made.join(' ') || 'nothing'}; stderr: ${control.stderr.slice(0, 200)}`);
    for (const must of ['CANARY-diff-external', 'CANARY-filter-clean']) assert.ok(made.includes(must), `the control did not make ${must}: ${made.join(' ')} | ${control.stdout.slice(0, 300)} | ${control.stderr.slice(0, 300)}`);
    clearHandshake(layout); // the canaries are seen; the guarded rounds start from a clean folder
    const s = { ...up.session, layout };
    const ids = idCounter();
    const c = collector();
    await hello(s.client);
    const calls = await guardedRounds({ s, c, copy: copy !== null, branch, ids });
    const good = await tornPhase({ s, c, copy: copy !== null, branch, ids, loop });
    if (copy !== null) {
      const lines = readFileSync(layout.files.coaiCopyLog, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
      c.check(9, lines.filter(l => l.tool !== 'start').length === calls + TORN_CALLS, `coai-copy.ndjson has ${lines.length} lines for ${calls + TORN_CALLS} refreshing calls`);
    }
    t.diagnostic(`guarded rounds: ${calls} calls; torn phase: ${good} of ${TORN_CALLS} calls were good rounds; ${COAI_ENV_KEYS.length} env keys; copy ${copy === null ? 'ABSENT (PR 1 wiring)' : 'present'}`);
    for (const line of c.summary()) console.log(`T-EP15 failed assertion ${line}`);
    assert.deepEqual(c.summary(), [], 'a guarded round saw the agent\'s live folder, a hostile config, or a moving copy');
  } finally {
    await stopAll(up);
  }
});

test('T_EP15_b_a_round_of_the_real_pinned_coai_mcp_completes_under_the_same_loop_and_makes_no_canary_and_reads_none', async t => {
  const g = gate(t);
  if (g === null) return;
  const rig = coaiRig({ view: fakeView(g.fake) });
  const up = await bringUp({ rig, options: { command: null, programs: null, pin: g.pin, extra: { FAKECLI_MODE: 'vendor', FAKECLI_STDOUT: FAKE_ANSWER }, extraRo: [path.dirname(g.fake)] } });
  const { layout, branch, copy } = up;
  try {
    const s = { ...up.session, layout };
    await initialize(s);
    const step = async (id, name, args) => { s.client.send(call(id, name, args)); const r = await s.client.next(); assert.equal(r.error, undefined, `${name}: ${JSON.stringify(r.error)}`); assert.notEqual(r.result.isError, true, `${name}: ${JSON.stringify(r.result)}`); return r; };
    const base = { repoPath: layout.work, branch };
    const opened = textOf(await step(2, 'open', base)); assert.equal(opened.stage, 'PlanReview', `open: ${JSON.stringify(opened).slice(0, 400)}`);
    assert.equal(textOf(await step(3, 'review_plan', { ...base, planText: LONG })).verdict, 'proceed');
    assert.equal(textOf(await step(4, 'resolve', { ...base, decisions: '[]' })).stage, 'CodeReview');
    const reply = await step(5, 'review_code', { ...base, baseRef: 'HEAD~1', planText: LONG });
    assert.equal(textOf(reply).verdict, 'proceed');
    const c = collector();
    c.check(1, hasCanary(layout, copy !== null).length === 0, `a canary was made: ${hasCanary(layout, copy !== null).join(' ')}`);
    checkCopySide({ c, layout, reply, copy: copy !== null });
    t.diagnostic(`real coai-mcp round: copy ${copy === null ? 'ABSENT (PR 1 wiring)' : 'present'}; canaries: ${hasCanary(layout, copy !== null).length}`);
    assert.deepEqual(c.summary(), []);
  } finally {
    await stopAll(up);
  }
});
