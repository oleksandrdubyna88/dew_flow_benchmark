// The real pinned coai-mcp in its box behind the bridge, with coai's fake CLI as the reviewer (E10 PR 1): shared by the T-EP5 fake test and T-EP3b case 6. No login, no network, no vendor.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { hostLacks, sandboxGate } from '../../minigit-bench/test/helpers.mjs';
import { startBridge } from '../lib/coai-bridge.mjs';
import { startCoaiBox } from '../lib/coai-launch.mjs';
import { coaiPinProblems, loadCoaiPin } from '../lib/coai-pin.mjs';
import { loadCoaiSettings, snapshotBytes } from '../lib/coai-settings.mjs';
import { OPERATOR_HOME, coaiRig, hostGit, nodeDir, rigProxy } from './coai-box-fixture.mjs';
import { call, lineClient } from './coai-bridge-fixture.mjs';

export { call };
export const LONG = 'The goal is a small function that adds two numbers and returns the sum. When it is done, the function exists, it has one test, and the test passes. The constraints are: no new dependency, no change to the public API, and the code must stay short and readable for the next person who reads it.';
export const FAKE_ANSWER = `${JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: '{"findings":[]}', structured_output: { findings: [] }, usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 } } })}\n`;

const skip = (t, why) => { hostLacks(t, why); return null; };

/** What this test needs, or `null` when the host lacks it (the test was skipped, or threw under BENCH_REQUIRE_SANDBOX=1): bwrap, the pin in place, and the fake CLI. */
export function gate(t) {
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
export function fakeView(fake) {
  const base = loadCoaiSettings().value;
  const snapshot = { ...base.snapshot, COAI_VENDORS: [{ ...base.snapshot.COAI_VENDORS[0], executablePath: fake }] };
  return { ...base, snapshot, sha256: createHash('sha256').update(snapshotBytes(snapshot)).digest('hex') };
}

/** A running real coai behind the bridge: a tap on coai's lines (to see the unfiltered `tools/list`), the client, the egress lines and a `stop()`. */
export async function start({ pin, fake, prepare = () => {} }) {
  const rig = coaiRig({ view: fakeView(fake) });
  const { layout } = rig;
  prepare(layout);
  const first = await rig.refresh({ tool: 'start' });
  assert.equal(first.ok, true, `the first copy failed: ${first.reason}`);
  const proxy = await rigProxy(layout);
  const box = startCoaiBox({ layout, operatorHome: OPERATOR_HOME, nodeDir, pin, cellId: `cell-${layout.rid}`, extra: { FAKECLI_MODE: 'vendor', FAKECLI_STDOUT: FAKE_ANSWER }, extraRo: [path.dirname(fake)] });
  assert.equal(box.ok, true, box.reason);
  const seen = [];
  const upstream = { send: l => box.value.upstream.send(l), onLine: cb => box.value.upstream.onLine(line => { seen.push(line); cb(line); }), onClose: cb => box.value.upstream.onClose(cb) };
  const bridge = await startBridge({ socketPath: layout.sockets.coai, upstream, logPath: layout.files.coaiBridgeLog, work: layout.work, wt: layout.wt, refresh: ({ tool, id, signal }) => rig.refresh({ tool, id, signal }) });
  const client = await lineClient(layout.sockets.coai, { timeoutMs: 120_000 });
  const stop = async () => { client.socket.destroy(); await bridge.close(); await box.value.stop(); await proxy.close(); };
  return { rig, layout, proxy, box: box.value, seen, client, stop, branch: hostGit(layout.work, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim() };
}

export const textOf = reply => JSON.parse(reply.result?.content?.[0]?.text ?? 'null');
export const initialize = async s => {
  s.client.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'bench', version: '1' } } });
  const reply = await s.client.next();
  s.client.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  return reply;
};

