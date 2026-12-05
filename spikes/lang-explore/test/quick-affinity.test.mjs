// The affinity read-back (section 2.3). A mask that was asked for is not a mask that was applied: the pass child's own `Cpus_allowed_list` is read back and compared in any spelling.
import '../../minigit-bench/test/fake-home.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findOnPath } from '../../minigit-bench/lib/find-on-path.mjs';
import { hostLacks, tmpDir } from '../../minigit-bench/test/helpers.mjs';
import { EXIT } from '../../minigit-bench/lib/bare-exit.mjs';
import { gates } from '../../minigit-bench/lib/bare-gates.mjs';
import { affinityProblem, normalizeCpuList, probeMask } from '../lib/affinity.mjs';
import { maskReadBack } from '../lib/mask-preflight.mjs';
import { MASKS, maskOf } from '../lib/series.mjs';
import { preflightDep } from '../lib/run-ctx.mjs';
import { EXPLORE } from './quick-series-fixture.mjs';

test('The_read_back_accepts_a_Cpus_allowed_list_that_is_exactly_the_profile_in_any_spelling_and_refuses_any_other', () => {
  for (const [wanted, observed] of [['0-7', '0,1,2,3,4,5,6,7'], ['0-7', '0-3,4-7'], ['6-7', '6,7'], ['0-7', '0-7'], ['6-7', '7,6']]) assert.equal(affinityProblem({ wanted, observed }), null, `${wanted} against ${observed}`);
  for (const [wanted, observed] of [['0-7', '0-6'], ['0-7', '0-8'], ['6-7', '6'], ['6-7', ''], ['6-7', null], ['0-7', 'x-y']]) {
    const problem = affinityProblem({ wanted, observed });
    assert.match(problem, /^affinity-not-applied: wanted /, `${wanted} against ${observed}`);
    assert.ok(problem.includes(wanted) && problem.includes(String(observed ?? '')), 'both masks are named');
  }
  assert.equal(normalizeCpuList('0,1,2-7'), '0-7');
  assert.equal(normalizeCpuList('3'), '3');
  assert.equal(normalizeCpuList('1,3,4'), '1,3-4');
  for (const bad of ['', null, undefined, 'a', '3-1', '1,,2']) assert.equal(normalizeCpuList(bad), null, String(bad));
});

test('The_mask_probe_runs_the_status_read_under_taskset_and_answers_the_list_the_kernel_applied', async () => {
  const seen = [];
  const spawn = async (exe, args) => { seen.push([exe, ...args]); return ok({ code: 0, stdout: 'Name:\tcat\nCpus_allowed_list:\t6-7\nMems_allowed:\t1\n', stderr: '', timedOut: false }); };
  const r = await probeMask({ cpus: '6-7', spawn });
  assert.deepEqual(r, ok('6-7'));
  assert.deepEqual(seen, [['taskset', '-c', '6-7', 'cat', '/proc/self/status']]);
  assert.equal((await probeMask({ cpus: '6-7', spawn: async () => fail('no taskset') })).ok, false);
  assert.equal((await probeMask({ cpus: '6-7', spawn: async () => ok({ code: 1, stdout: '', stderr: 'bad cpu list', timedOut: false }) })).ok, false);
  assert.equal((await probeMask({ cpus: '6-7', spawn: async () => ok({ code: 1, stdout: 'Cpus_allowed_list:\t6-7\n', stderr: '', timedOut: false }) })).ok, false, 'a failed probe is no read-back even with a list in its output');
  assert.equal((await probeMask({ cpus: '6-7', spawn: async () => ok({ code: 0, stdout: 'Name: cat\n', stderr: '', timedOut: false }) })).ok, false, 'a status with no list is no read-back');
});

test('Before_a_paid_launch_the_preflight_probes_each_mask_of_the_pair_and_refuses_the_launch_resumably_when_a_probe_reads_back_another_mask', async () => {
  const seriesDir = tmpDir('quick-mask-preflight');
  const ctx = { kind: 'pilot', pair: 1, seriesDir, series: { draw: { csharpHigh: true } } };
  const probed = [];
  const wrong = async cpus => { probed.push(cpus); return ok(cpus === MASKS.low ? '0-4' : cpus); };
  const refused = await maskReadBack({ ctx, probe: wrong });
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /^affinity-not-applied: wanted 0-5, observed 0-4/);
  assert.deepEqual([...probed].sort(), [MASKS.high, MASKS.low].sort(), 'both masks of the pair are probed');
  assert.equal(existsSync(path.join(seriesDir, 'readback')), false, 'nothing is written for a refusal');
  // the loop's gates turn it into a resumable halt before anything is launched
  let launched = 0;
  const deps = { guard: async () => ({ ok: true }), retireStale: async () => {}, preflight: async () => maskReadBack({ ctx, probe: wrong }), launch: () => { launched += 1; } };
  const halt = await gates({ ctx, deps, step: { phase: 'v1', sessions: [] }, state: {}, h: { get: () => ({ sessions: {} }) }, say: () => {} });
  assert.equal(halt.exit, EXIT.halt);
  assert.match(halt.message, /the preflight refuses: affinity-not-applied/);
  assert.equal(launched, 0);
  // a good read-back goes, and is kept as a file of its own: one new file per preflight, none ever rewritten
  const when = () => new Date('2026-11-07T10:00:00.000Z');
  const good = await maskReadBack({ ctx, probe: async cpus => ok(cpus.replace('0-5', '0,1,2,3,4,5')), now: when });
  assert.equal(good.ok, true, good.reason);
  const folder = path.join(seriesDir, 'readback');
  const first = readdirSync(folder);
  assert.equal(first.length, 1);
  assert.match(first[0], /^p1-\d{8}T\d{9}Z\.json$/);
  const firstText = readFileSync(path.join(folder, first[0]), 'utf8');
  assert.deepEqual(JSON.parse(firstText), { pair: 1, at: '2026-11-07T10:00:00.000Z', masks: { '0-5': '0,1,2,3,4,5', '8-13': '8-13' } });
  assert.equal((await maskReadBack({ ctx, probe: async cpus => ok(cpus), now: when })).ok, true);
  const second = readdirSync(folder).sort();
  assert.equal(second.length, 2, 'a second preflight in the same instant adds a file and replaces none');
  assert.equal(readFileSync(path.join(folder, first[0]), 'utf8'), firstText);
});

test('The_runs_preflight_edge_calls_the_mask_read_back_after_the_base_preflight_and_a_rehearsal_asks_for_none', async () => {
  const seriesDir = tmpDir('quick-preflight-edge');
  const ctx = { kind: 'pilot', pair: 2, seriesDir, series: { draw: { csharpHigh: false } }, nodeDir: '/n', tsDir: '/t' };
  const world = { explore: EXPLORE, paths: { claudeBinary: '/x/claude' } };
  const order = [];
  const baseFn = async () => { order.push('base'); return { ok: true }; };
  const refused = await preflightDep({ ctx, world, preflightHome: '/h', baseFn, maskProbe: async cpus => { order.push(`probe ${cpus}`); return ok('0-4'); } })();
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /^affinity-not-applied: /);
  assert.equal(order[0], 'base', 'the base preflight comes first');
  assert.ok(order.length >= 2 && order.slice(1).every(x => x.startsWith('probe ')));
  const stub = await preflightDep({ ctx, world, preflightHome: '/h', baseFn, maskProbe: null })();
  assert.equal(stub.ok, true, 'a rehearsal asks for no read-back');
  const baseRefuses = await preflightDep({ ctx, world, preflightHome: '/h', baseFn: async () => ({ ok: false, reason: 'no token file', problems: [] }), maskProbe: async () => ok('x') })();
  assert.match(baseRefuses.reason, /no token file/);
});

// ---- on this host ---------------------------------------------------------------------------------------------------------------------------------------

const NESTED = 'const { spawnSync } = require("node:child_process"); const out = {}; for (const mask of ["0-7", "6-7"]) { const r = spawnSync("taskset", ["-c", mask, "cat", "/proc/self/status"], { encoding: "utf8" }); out[mask] = /^Cpus_allowed_list:\\s*(\\S+)/m.exec(r.stdout)?.[1] ?? null; } process.stdout.write(JSON.stringify(out));';

test('On_this_host_a_pass_child_started_under_each_profile_reads_back_exactly_that_profile_even_from_a_parent_pinned_to_CPUs_6_and_7', t => {
  const cpus = os.cpus().length;
  if (process.platform !== 'linux' || findOnPath('taskset') === null) return hostLacks(t, 'taskset on Linux is needed to read a mask back');
  if (cpus < 8) return hostLacks(t, `the profiles name CPUs 0 to 7 and this host has ${cpus}`);
  const r = spawnSync('taskset', ['-c', '6,7', process.execPath, '-e', NESTED], { encoding: 'utf8', timeout: 30_000 });
  assert.equal(r.status, 0, r.stderr);
  const seen = JSON.parse(r.stdout);
  assert.equal(normalizeCpuList(seen['0-7']), '0-7', 'a child may widen past its parent\'s mask');
  assert.equal(normalizeCpuList(seen['6-7']), '6-7');
  assert.equal(affinityProblem({ wanted: '0-7', observed: seen['0-7'] }), null);
});

// 2026-12-05, the first paid unit of Stage 1 (series x-20261205-ff18, the A/A): a Stage 1 series has no `draw`, and the read-back threw
// `Cannot read properties of undefined (reading 'csharpHigh')` after the pair was planned and before anything was launched. A Stage 1 unit's
// masks are the ones its schedule gave the planned sessions, kept in the run-map.
test('A_Stage_1_unit_reads_back_the_masks_its_planned_sessions_carry_in_the_run_map_and_refuses_when_none_is_planned', async () => {
  const seriesDir = tmpDir('stage-mask-preflight');
  const runMapFile = path.join(seriesDir, 'run-map.json');
  const session = (pair, kind, mask, twin) => ({ pair, kind, stack: 'node', mask, twin, status: 'planned', attempt: 1, task: '05' });
  writeFileSync(runMapFile, `${JSON.stringify({ sessions: { aaa001: session(0, 'aa', '0-5', 'a'), aaa002: session(0, 'aa', '8-13', 'b'), kind01: session(0, 'pilot', '2-3', 'a'), pair01: session(1, 'aa', '4-5', 'a') } })}\n`);
  const ctx = { kind: 'aa', pair: 0, seriesDir, runMapFile, series: { stage: 1 } };
  // the refuted approach: the quick run's draw, which a Stage 1 series does not have, is the exact error of the first paid A/A
  assert.throws(() => maskOf({ draw: ctx.series.draw, pair: ctx.pair, stack: 'node' }), /Cannot read properties of undefined \(reading 'csharpHigh'\)/);
  const probed = [];
  const good = await maskReadBack({ ctx, probe: async cpus => { probed.push(cpus); return ok(cpus); }, now: () => new Date('2026-12-05T12:00:00.000Z') });
  assert.equal(good.ok, true, good.reason);
  assert.deepEqual(probed.toSorted(), ['0-5', '8-13'], 'exactly the masks of the unit\'s planned sessions: not another pair\'s, not another kind\'s');
  assert.deepEqual(JSON.parse(readFileSync(path.join(seriesDir, 'readback', readdirSync(path.join(seriesDir, 'readback'))[0]), 'utf8')).masks, { '0-5': '0-5', '8-13': '8-13' });
  const wrong = await maskReadBack({ ctx, probe: async cpus => ok(cpus === '8-13' ? '8-12' : cpus) });
  assert.match(wrong.reason ?? '', /^affinity-not-applied: wanted 8-13, observed 8-12/, 'a mask the kernel did not apply refuses, as in the quick run');
  const none = await maskReadBack({ ctx: { ...ctx, pair: 7 }, probe: async cpus => ok(cpus) });
  assert.match(none.reason ?? '', /pair 7 \(aa\) has no planned session with a mask/, 'no planned mask is a refusal, never a launch with nothing probed');
  const unreadable = await maskReadBack({ ctx: { ...ctx, runMapFile: path.join(seriesDir, 'absent.json') }, probe: async cpus => ok(cpus) });
  assert.match(unreadable.reason ?? '', /cannot be read for the masks of pair 0/);
  for (const mask of [undefined, null, '', 'eight']) {
    writeFileSync(path.join(seriesDir, 'bad-map.json'), `${JSON.stringify({ sessions: { aaa001: session(0, 'aa', '0-5', 'a'), aaa002: { ...session(0, 'aa', mask, 'b') } } })}\n`);
    const probedBad = [];
    const missing = await maskReadBack({ ctx: { ...ctx, runMapFile: path.join(seriesDir, 'bad-map.json') }, probe: async cpus => { probedBad.push(cpus); return ok(cpus); } });
    assert.match(missing.reason ?? '', /a session of pair 0 \(aa\) carries no CPU mask/, `a twin whose mask is ${JSON.stringify(mask)} refuses: the other mask alone is never enough`);
    assert.deepEqual(probedBad, [], 'and nothing is probed');
  }
  // the loop's gates (the ones a Stage 1 unit runs through, v1's) turn each refusal into a resumable halt, and nothing is launched
  for (const [name, preflight] of [['a mask not applied', () => maskReadBack({ ctx, probe: async cpus => ok(cpus === '0-5' ? '0-4' : cpus) })], ['an unreadable run-map', () => maskReadBack({ ctx: { ...ctx, runMapFile: path.join(seriesDir, 'absent.json') }, probe: async cpus => ok(cpus) })], ['no planned mask', () => maskReadBack({ ctx: { ...ctx, pair: 7 }, probe: async cpus => ok(cpus) })]]) {
    let launched = 0;
    const deps = { guard: async () => ({ ok: true }), retireStale: async () => {}, preflight, launch: () => { launched += 1; } };
    const halt = await gates({ ctx, deps, step: { phase: 'v1', sessions: [] }, state: {}, h: { get: () => ({ sessions: {} }) }, say: () => {} });
    assert.equal(halt.exit, EXIT.halt, name);
    assert.match(halt.message, /the preflight refuses: /, name);
    assert.equal(launched, 0, `${name}: nothing is launched`);
  }
});
