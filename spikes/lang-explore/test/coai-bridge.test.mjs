// T-EP2 (E10 PR 1, spec 4 and 7): the bridge in front of a stub `coai-mcp`. Every refusal names its rule and reaches nothing upstream; every allowed call is forwarded byte for byte; the log holds names, hashes and ids, never a value.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startBridge } from '../lib/coai-bridge.mjs';
import { BRIDGE_ID_PREFIX, GATE_TOOLS, NAME_SHAPE, isReservedId } from '../lib/coai-bridge-policy.mjs';
import { GATE_NAMES, addWorktree, call, lineClient, link, sessionFolder, stubUpstream } from './coai-bridge-fixture.mjs';

const closers = [];
after(async () => { for (const close of closers) await close(); });

/** A bridge in front of a stub, with a first client connected: `{ f, stub, client, log() }`. */
async function rig(stubOptions = {}, bridgeOptions = {}) {
  const f = sessionFolder();
  const stub = stubUpstream(stubOptions);
  const bridge = await startBridge({ socketPath: f.socket, upstream: stub, logPath: f.log, work: f.layout.work, wt: f.layout.wt, ...bridgeOptions });
  closers.push(() => bridge.close());
  const client = await lineClient(f.socket);
  closers.push(async () => client.socket.destroy());
  const log = () => readFileSync(f.log, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  return { f, stub, client, log, bridge };
}

const BRANCH = 'run/r1/main';
/** The smallest valid arguments of each gate tool for a repository path. */
const argsFor = repoPath => ({
  providers: {},
  open: { repoPath, branch: BRANCH },
  review_plan: { repoPath, branch: BRANCH, planText: 'the plan' },
  review_code: { repoPath, branch: BRANCH, baseRef: 'main', planText: 'the plan' },
  review_document: { repoPath, branch: BRANCH, purposeText: 'purpose', documentText: 'text', documentName: 'doc' },
  resolve: { repoPath, branch: BRANCH, decisions: '[]' },
  status: { repoPath, branch: BRANCH },
  cons: { repoPath, problem: 'p', suspectedFiles: '["a.cs"]' },
  cons_close: { repoPath, consultationId: 'c1', outcome: 'done' },
  consask: { repoPath, question: 'q', context: 'c' },
});

const refusedMessage = (rule, arg) => `bench bridge: ${rule}: '${arg}'`;

/** Send one call, expect its refusal, and return the rig for a look upstream. */
async function refusal(r, args, name, rule, arg, id = 7) {
  r.client.send(call(id, name, args));
  const reply = await r.client.next();
  assert.equal(reply.id, id);
  assert.equal(reply.error.code, -32001);
  assert.equal(reply.error.message, refusedMessage(rule, arg));
  assert.equal(r.stub.callsOf(name).length, 0, `${rule}: nothing reached coai`);
}

test('The_gate_table_has_the_ten_tools_the_spec_names_and_the_test_builder_has_arguments_for_each', () => {
  assert.deepEqual(Object.keys(GATE_TOOLS).sort(), [...GATE_NAMES].sort());
  assert.deepEqual(Object.keys(argsFor('/x')).sort(), [...GATE_NAMES].sort());
});

for (const name of GATE_NAMES) {
  test(`${name}_is_forwarded_byte_for_byte_with_the_work_folder_and_with_a_worktree_and_its_reply_reaches_the_client`, async () => {
    const r = await rig();
    const wtDir = addWorktree(r.f.layout);
    for (const [i, repoPath] of [r.f.layout.work, wtDir].entries()) {
      const line = JSON.stringify(call(10 + i, name, argsFor(repoPath)[name], { _meta: { 'claudecode/toolUseId': 'toolu_01AbC' } }));
      r.client.send(line);
      const reply = await r.client.next();
      assert.equal(reply.id, 10 + i);
      assert.equal(reply.error, undefined, JSON.stringify(reply));
      assert.ok(r.stub.sent.includes(line), `${name}: the line reached coai unchanged`);
    }
  });
}

test('A_repo_path_outside_the_session_a_dotdot_and_a_link_leaving_the_work_folder_are_each_refused_with_the_rule_repo_outside', async () => {
  const r = await rig();
  const outside = path.join(r.f.root, 'elsewhere');
  mkdirSync(outside);
  link(outside, path.join(r.f.layout.work, 'out'));
  await refusal(r, argsFor(outside).status, 'status', 'repo-outside', 'repoPath');
  await refusal(r, argsFor(`${r.f.layout.work}/../x`).status, 'status', 'repo-outside', 'repoPath');
  await refusal(r, argsFor(path.join(r.f.layout.work, 'out')).status, 'status', 'repo-outside', 'repoPath');
  await refusal(r, argsFor('relative/path').status, 'status', 'repo-outside', 'repoPath');
});

test('A_path_argument_with_a_dotdot_or_through_a_link_that_leaves_the_work_folder_is_refused_for_every_path_argument', async () => {
  const r = await rig();
  const outside = path.join(r.f.root, 'elsewhere');
  mkdirSync(outside);
  link(outside, path.join(r.f.layout.work, 'docs'));
  const work = r.f.layout.work;
  await refusal(r, { ...argsFor(work).review_plan, committedPlan: 'docs/plan.md' }, 'review_plan', 'path-link-outside', 'committedPlan');
  await refusal(r, { ...argsFor(work).review_plan, workItem: '../x' }, 'review_plan', 'path-dotdot', 'workItem');
  await refusal(r, { ...argsFor(work).review_plan, committedPlan: '/etc/passwd' }, 'review_plan', 'path-link-outside', 'committedPlan');
  await refusal(r, { ...argsFor(work).review_document, documentPath: 'docs/d.md' }, 'review_document', 'path-link-outside', 'documentPath');
  await refusal(r, { ...argsFor(work).resolve, document: 'docs/d.md' }, 'resolve', 'path-link-outside', 'document');
  await refusal(r, { ...argsFor(work).status, feature: 'docs/f.md' }, 'status', 'path-link-outside', 'feature');
  await refusal(r, { ...argsFor(work).cons, suspectedFiles: '["ok.cs","../x"]' }, 'cons', 'path-dotdot', 'suspectedFiles');
  await refusal(r, { ...argsFor(work).cons, suspectedFiles: '["ok.cs","docs/z"]' }, 'cons', 'path-link-outside', 'suspectedFiles');
  await refusal(r, { ...argsFor(work).cons, suspectedFiles: 'not a list' }, 'cons', 'argument-type', 'suspectedFiles');
  await refusal(r, { ...argsFor(work).cons, suspectedFiles: '[1]' }, 'cons', 'argument-type', 'suspectedFiles');
});

test('A_path_that_does_not_exist_yet_inside_the_work_folder_passes_and_a_dotdot_that_stays_inside_after_normalising_passes_too', async () => {
  const r = await rig();
  for (const [i, p] of ['new/plan.md', 'a/../b.md'].entries()) {
    r.client.send(call(20 + i, 'review_plan', { ...argsFor(r.f.layout.work).review_plan, committedPlan: p }));
    assert.equal((await r.client.next()).error, undefined, p);
  }
});

test('A_git_init_repository_under_wt_or_inside_the_work_folder_is_refused_with_the_rule_repo_not_session', async () => {
  const r = await rig();
  const evil = path.join(r.f.layout.wt, 'evil');
  mkdirSync(path.join(evil, '.git'), { recursive: true });
  await refusal(r, argsFor(evil).status, 'status', 'repo-not-session', 'repoPath');
  const nested = path.join(r.f.layout.work, 'nested');
  mkdirSync(path.join(nested, '.git'), { recursive: true });
  await refusal(r, argsFor(nested).status, 'status', 'repo-not-session', 'repoPath');
  const stranger = path.join(r.f.layout.wt, 'stranger');
  mkdirSync(stranger);
  writeFileSync(path.join(stranger, '.git'), 'gitdir: /somewhere/else/.git/worktrees/x\n');
  await refusal(r, argsFor(stranger).status, 'status', 'repo-not-session', 'repoPath');
  const bare = path.join(r.f.layout.wt, 'no-git');
  mkdirSync(bare);
  await refusal(r, argsFor(bare).status, 'status', 'repo-not-session', 'repoPath');
});

test('A_tool_that_is_not_the_gates_a_hidden_alias_an_unknown_argument_a_missing_one_a_wrong_type_and_an_option_for_a_ref_are_each_refused_by_name', async () => {
  const r = await rig();
  const work = r.f.layout.work;
  await refusal(r, {}, 'start_role', 'unknown-tool', 'start_role');
  await refusal(r, { repoPath: work, problem: 'x' }, 'consult', 'unknown-tool', 'consult');
  await refusal(r, {}, 'review_feature', 'unknown-tool', 'review_feature');
  await refusal(r, {}, 'ask_human', 'unknown-tool', 'ask_human');
  await refusal(r, { ...argsFor(work).status, extra: 'x' }, 'status', 'unknown-argument', 'extra');
  await refusal(r, { repoPath: work }, 'status', 'missing-argument', 'branch');
  await refusal(r, { ...argsFor(work).status, branch: 5 }, 'status', 'argument-type', 'branch');
  await refusal(r, { ...argsFor(work).review_code, again: 'yes' }, 'review_code', 'argument-type', 'again');
  await refusal(r, { ...argsFor(work).status, branch: '--upload-pack=x' }, 'status', 'ref-shape', 'branch');
  await refusal(r, { ...argsFor(work).review_code, baseRef: 'a..b' }, 'review_code', 'ref-shape', 'baseRef');
  r.client.send({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'status', arguments: [] } });
  assert.equal((await r.client.next()).error.message, refusedMessage('argument-type', 'arguments'));
});

test('An_argument_named_like_a_member_every_object_has_is_refused_as_unknown_and_never_reaches_coai_even_with_a_null_value', async () => {
  const r = await rig();
  const work = r.f.layout.work;
  for (const [i, name] of ['constructor', 'toString', 'hasOwnProperty', '__proto__'].entries()) {
    await refusal(r, { ...argsFor(work).status, [name]: null }, 'status', 'unknown-argument', name, 100 + i);
    await refusal(r, { ...argsFor(work).status, [name]: 'x' }, 'status', 'unknown-argument', name, 200 + i);
  }
  r.client.send(call(300, 'status', argsFor(work).status));
  assert.equal((await r.client.next()).error, undefined, 'the control: the same call without the odd name is forwarded');
});

test('tools_list_is_filtered_to_the_ten_gate_names_and_the_other_fields_of_the_answer_pass', async () => {
  const r = await rig();
  r.client.send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  const reply = await r.client.next();
  assert.deepEqual(reply.result.tools.map(t => t.name).sort(), [...GATE_NAMES].sort());
  assert.ok('nextCursor' in reply.result, 'a field that is not the list passes');
});

test('The_protocol_methods_and_notifications_pass_and_any_other_method_is_refused_and_a_notification_of_one_is_dropped', async () => {
  const r = await rig();
  r.client.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  assert.equal((await r.client.next()).result.serverInfo.name, 'stub');
  for (const method of ['notifications/initialized', 'notifications/cancelled']) r.client.send({ jsonrpc: '2.0', method, params: {} });
  r.client.send({ jsonrpc: '2.0', id: 2, method: 'ping' });
  assert.deepEqual((await r.client.next()).result, {});
  r.client.send({ jsonrpc: '2.0', id: 3, method: 'resources/list' });
  const refused = await r.client.next();
  assert.equal(refused.error.code, -32601);
  assert.equal(refused.error.message, refusedMessage('method-not-allowed', 'resources/list'));
  r.client.send({ jsonrpc: '2.0', method: 'resources/subscribe' });
  r.client.send({ jsonrpc: '2.0', id: 4, method: 'prompts/list' });
  assert.equal((await r.client.next()).id, 4, 'the dropped notification gave no answer');
  const sent = r.stub.sent.map(l => JSON.parse(l).method);
  assert.deepEqual(sent, ['initialize', 'notifications/initialized', 'notifications/cancelled', 'ping', 'prompts/list']);
});

test('A_line_that_is_not_json_a_nine_mebibyte_line_and_a_reserved_id_each_get_their_error_and_the_connection_stays_for_the_next_request', async () => {
  const r = await rig();
  r.client.send('{not json');
  assert.equal((await r.client.next()).error.code, -32700);
  r.client.send(`{"jsonrpc":"2.0","id":1,"method":"ping","params":{"pad":"${'x'.repeat(9 * 1024 * 1024)}"}}`);
  const big = await r.client.next();
  assert.equal(big.error.code, -32600);
  assert.equal(big.error.message, 'bench bridge: oversized');
  r.client.send({ jsonrpc: '2.0', id: 'bench-bridge/1', method: 'ping' });
  const reserved = await r.client.next();
  assert.equal(reserved.error.code, -32600);
  assert.equal(reserved.error.message, refusedMessage('reserved-id', 'id'));
  r.client.send([{ jsonrpc: '2.0', id: 1, method: 'ping' }]);
  assert.equal((await r.client.next()).error.code, -32600, 'a batch array is refused');
  r.client.send('[1]');
  r.client.send({ id: 2, method: 'ping' });
  assert.equal((await r.client.next()).error.code, -32600);
  assert.equal((await r.client.next()).error.code, -32600);
  r.client.send({ jsonrpc: '2.0', id: 9, method: 'tools/list' });
  assert.equal((await r.client.next()).result.tools.length, 10);
  assert.deepEqual(r.stub.sent.map(l => JSON.parse(l).method), ['tools/list'], 'nothing of the bad lines reached coai');
});

test('A_second_client_gets_one_error_line_and_is_closed_and_the_first_client_still_works', async () => {
  const r = await rig();
  const second = await lineClient(r.f.socket);
  const line = await second.next();
  assert.equal(line.error.code, -32001);
  assert.equal(line.error.message, 'bench bridge: second-client');
  await second.closed;
  r.client.send({ jsonrpc: '2.0', id: 1, method: 'ping' });
  assert.equal((await r.client.next()).id, 1);
  assert.ok(r.log().some(l => l.kind === 'client' && l.rule === 'second-client' && l.verdict === 'refused'));
});

test('A_requests_of_coai_are_answered_not_implemented_and_never_forwarded_and_a_response_of_the_client_is_dropped_and_logged', async () => {
  const r = await rig();
  r.stub.emit({ jsonrpc: '2.0', id: 55, method: 'sampling/createMessage', params: {} });
  await new Promise(resolve => setTimeout(resolve, 50));
  const answer = JSON.parse(r.stub.sent.at(-1));
  assert.equal(answer.id, 55);
  assert.equal(answer.error.code, -32601);
  assert.ok(r.log().some(l => l.kind === 'upstream-request' && l.verdict === 'refused'));
  r.client.send({ jsonrpc: '2.0', id: 55, result: {} });
  r.client.send({ jsonrpc: '2.0', id: 1, method: 'ping' });
  assert.equal((await r.client.next()).id, 1, 'the response of the client reached no one');
  assert.ok(r.log().some(l => l.kind === 'client-response' && l.verdict === 'dropped'));
  r.stub.emit({ jsonrpc: '2.0', method: 'notifications/message', params: { level: 'info' } });
  assert.equal((await r.client.next()).method, 'notifications/message', 'a notification of coai reaches the client');
});

test('A_review_reply_line_has_the_calls_id_the_session_id_and_the_round_from_the_two_status_answers', async () => {
  const r = await rig();
  r.client.send(call(31, 'open', argsFor(r.f.layout.work).open));
  await r.client.next();
  r.client.send(call(32, 'review_plan', argsFor(r.f.layout.work).review_plan, { _meta: { 'claudecode/toolUseId': 'toolu_01Xyz' } }));
  const reply = await r.client.next();
  assert.equal(reply.id, 32);
  const lines = r.log();
  const open = lines.find(l => l.kind === 'reply' && l.id === 31);
  assert.equal(open.sessionId, 'sess-1', 'open: the session id from its own reply');
  const call32 = lines.find(l => l.kind === 'call' && l.id === 32);
  assert.equal(call32.tool, 'review_plan');
  assert.match(call32.argsSha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(call32.argNames, ['branch', 'planText', 'repoPath']);
  assert.equal(call32.toolUseId, 'toolu_01Xyz');
  const done = lines.find(l => l.kind === 'reply' && l.id === 32);
  assert.equal(done.sessionId, 'sess-1');
  assert.deepEqual(done.round, { stage: 'plan', number: 1, verdict: 'proceed', status: 'complete' });
  assert.equal(done.isError, false);
  assert.ok(Number.isFinite(done.ms));
  assert.equal(lines.filter(l => l.kind === 'bridge-status').length, 2, 'one status before and one after');
  assert.ok(r.client.all.every(l => !JSON.parse(l).id?.toString().startsWith('bench-bridge/')), 'the bridge\'s own status answers never reach the client');
});

test('The_argument_hash_is_the_sha256_of_the_canonical_json_so_a_later_reader_can_match_it_by_key_order_free_input', async () => {
  const r = await rig();
  const args = argsFor(r.f.layout.work).status;
  r.client.send(call(1, 'status', { branch: args.branch, repoPath: args.repoPath }));
  await r.client.next();
  const { createHash } = await import('node:crypto');
  const want = createHash('sha256').update(`{"branch":${JSON.stringify(args.branch)},"repoPath":${JSON.stringify(args.repoPath)}}`).digest('hex');
  assert.equal(r.log().find(l => l.kind === 'call' && l.tool === 'status').argsSha256, want);
});

test('Two_review_calls_for_one_key_reach_coai_in_turn_and_a_call_for_another_key_does_not_wait', async () => {
  const r = await rig();
  r.stub.hold.add('review_plan');
  const work = r.f.layout.work;
  r.client.send(call(41, 'review_plan', { ...argsFor(work).review_plan }));
  r.client.send(call(42, 'review_plan', { ...argsFor(work).review_plan }));
  r.client.send(call(43, 'review_plan', { ...argsFor(work).review_plan, branch: 'run/r2/main' }));
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.deepEqual(r.stub.callsOf('review_plan').map(m => m.id), [41, 43], 'the second call of key 1 waits for the first');
  r.stub.release();
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.deepEqual(r.stub.callsOf('review_plan').map(m => m.id), [41, 43, 42]);
  r.stub.hold.clear();
  r.stub.release();
  const replies = [await r.client.next(), await r.client.next(), await r.client.next()];
  assert.deepEqual(replies.map(x => x.id).sort(), [41, 42, 43]);
});

test('A_review_that_adds_no_round_logs_round_null_and_a_status_that_never_answers_logs_the_timeout_and_still_delivers_the_reply', async () => {
  const none = await rig({ addRound: false });
  none.client.send(call(51, 'review_plan', argsFor(none.f.layout.work).review_plan));
  assert.equal((await none.client.next()).id, 51);
  const noRound = none.log().find(l => l.kind === 'reply' && l.id === 51);
  assert.equal(noRound.round, null);
  assert.equal(noRound.rounds, null);
  const slow = await rig({ answerStatus: false }, { statusTimeoutMs: 80 });
  slow.client.send(call(52, 'review_plan', argsFor(slow.f.layout.work).review_plan));
  assert.equal((await slow.client.next()).id, 52, 'the client still gets the reply');
  const timedOut = slow.log().find(l => l.kind === 'reply' && l.id === 52);
  assert.equal(timedOut.rule, 'status-timeout');
  assert.equal(timedOut.round, null);
});

test('A_review_that_adds_two_rounds_logs_round_null_and_the_list_of_the_new_ones', async () => {
  const r = await rig();
  r.client.send(call(60, 'open', argsFor(r.f.layout.work).open));
  await r.client.next();
  const stub = r.stub;
  const realSend = stub.send;
  stub.send = line => { realSend(line); if (JSON.parse(line).params?.name === 'review_code') stub.rounds.push({ stage: 'code', number: 9, verdict: 'revise', status: 'complete' }); };
  r.client.send(call(61, 'review_code', argsFor(r.f.layout.work).review_code));
  await r.client.next();
  const reply = r.log().find(l => l.kind === 'reply' && l.id === 61);
  assert.equal(reply.round, null);
  assert.equal(reply.rounds.length, 2);
});

test('A_canary_in_plan_text_and_in_a_refused_argument_value_is_in_no_log_line_and_no_error_message', async () => {
  const r = await rig();
  const canary = `CANARY-${'z9Q'.repeat(10)}`;
  r.client.send(call(71, 'review_plan', { ...argsFor(r.f.layout.work).review_plan, planText: `plan ${canary}` }));
  await r.client.next();
  r.client.send(call(72, 'status', { ...argsFor(r.f.layout.work).status, branch: `--${canary}` }));
  const refused = await r.client.next();
  r.client.send(call(73, 'status', { ...argsFor(r.f.layout.work).status, [`bad ${canary}`]: 'v' }));
  const odd = await r.client.next();
  const everything = readFileSync(r.f.log, 'utf8') + r.client.all.join('\n');
  assert.equal(everything.includes(canary), false);
  assert.equal(refused.error.message, refusedMessage('ref-shape', 'branch'));
  assert.equal(odd.error.message, refusedMessage('unknown-argument', '<odd name>'));
});

test('When_coai_ends_every_open_request_gets_upstream_closed_and_the_client_is_closed', async () => {
  const r = await rig();
  r.stub.hold.add('consask');
  r.client.send(call(81, 'consask', argsFor(r.f.layout.work).consask));
  await new Promise(resolve => setTimeout(resolve, 50));
  r.stub.close();
  const reply = await r.client.next();
  assert.equal(reply.id, 81);
  assert.equal(reply.error.message, 'bench bridge: upstream-closed');
  await r.client.closed;
});

test('A_queued_review_when_coai_ends_before_it_was_forwarded_is_answered_upstream_closed_and_never_hangs', async () => {
  const r = await rig();
  r.stub.hold.add('review_plan');
  const work = r.f.layout.work;
  r.client.send(call(91, 'review_plan', argsFor(work).review_plan));
  r.client.send(call(92, 'review_plan', argsFor(work).review_plan));
  await new Promise(resolve => setTimeout(resolve, 100));
  r.stub.close();
  const ids = [(await r.client.next()).id, (await r.client.next()).id].sort();
  assert.deepEqual(ids, [91, 92]);
});

test('A_second_client_that_drops_the_connection_before_it_reads_the_refusal_does_not_crash_the_bridge_and_the_first_clients_session_still_works', () => {
  const fixture = fileURLToPath(new URL('./coai-bridge-reset-fixture.mjs', import.meta.url));
  const r = spawnSync(process.execPath, [fixture], { encoding: 'utf8', timeout: 30_000, killSignal: 'SIGKILL', env: { PATH: process.env.PATH } });
  assert.equal(r.status, 0, `the bridge process ended (signal ${r.signal}): ${r.stderr}`);
  assert.equal(r.stdout, 'served\n');
});

test('The_ids_of_the_bridges_own_status_calls_are_exactly_the_ids_the_policy_reserves_and_the_policy_names_the_safe_shape_the_log_uses', async () => {
  const r = await rig();
  r.client.send(call(600, 'review_plan', argsFor(r.f.layout.work).review_plan));
  await r.client.next();
  const own = r.stub.sent.map(l => JSON.parse(l)).filter(m => m.params?.name === 'status');
  assert.equal(own.length, 2, 'one status before and one after the review');
  assert.deepEqual(own.map(m => m.id), [`${BRIDGE_ID_PREFIX}1`, `${BRIDGE_ID_PREFIX}2`]);
  assert.ok(own.every(m => isReservedId(m.id)), 'the policy refuses a client the very ids the bridge uses');
  assert.equal(isReservedId('bench-bridge'), false);
  assert.equal(isReservedId(7), false);
  assert.equal(NAME_SHAPE.test('review_plan'), true);
  assert.equal(NAME_SHAPE.test('odd name'), false);
  r.client.send(call(601, 'status', { ...argsFor(r.f.layout.work).status, [`bad ${'x'.repeat(3)}`]: 'v' }));
  assert.match((await r.client.next()).error.message, /<odd name>/, "the bridge's log and message shape is the exported one");
});

/** A review of `review_plan` and the reply line the bridge logged for it (the id is the call's). */
async function reviewed(r, id = 700) {
  r.client.send(call(id, 'review_plan', argsFor(r.f.layout.work).review_plan));
  assert.equal((await r.client.next()).id, id);
  return r.log().find(l => l.kind === 'reply' && l.id === id);
}

test('A_review_whose_status_before_it_was_an_error_or_text_is_not_tied_to_the_one_round_found_after_it_and_says_status_untrusted', async () => {
  for (const noSession of ['error', 'garbage']) {
    const r = await rig({ noSession });
    const reply = await reviewed(r);
    assert.equal(r.stub.rounds.length, 1, `${noSession}: the review did add one round (the after status will show exactly one)`);
    assert.equal(reply.round, null, `${noSession}: that round is not claimed`);
    assert.equal(reply.rounds, null);
    assert.equal(reply.rule, 'status-untrusted');
    assert.equal(r.log().filter(l => l.kind === 'bridge-status').length, 2);
  }
});

test('A_review_whose_status_before_it_said_cleanly_that_there_is_no_session_yet_is_tied_to_the_one_round_it_made', async () => {
  const r = await rig({ noSession: 'clean' });
  const reply = await reviewed(r);
  assert.deepEqual(reply.round, { stage: 'plan', number: 1, verdict: 'proceed', status: 'complete' });
  assert.equal(reply.rule, null);
  assert.equal(reply.sessionId, 'sess-1');
});

test('A_review_after_open_is_tied_to_its_one_round_and_a_session_that_changed_between_the_two_status_calls_is_not', async () => {
  const same = await rig();
  same.client.send(call(31, 'open', argsFor(same.f.layout.work).open));
  await same.client.next();
  const tied = await reviewed(same);
  assert.deepEqual(tied.round, { stage: 'plan', number: 1, verdict: 'proceed', status: 'complete' });
  assert.equal(tied.rule, null);

  const moved = await rig();
  moved.client.send(call(31, 'open', argsFor(moved.f.layout.work).open));
  await moved.client.next();
  const realSend = moved.stub.send;
  moved.stub.send = line => { realSend(line); if (JSON.parse(line).params?.name === 'review_plan') { moved.stub.sessionId = 'sess-2'; moved.stub.rounds.splice(0, moved.stub.rounds.length, { stage: 'plan', number: 1, verdict: 'proceed', status: 'complete' }); } };
  const reply = await reviewed(moved);
  assert.equal(reply.round, null, 'round 1 of another session is not round 1 of this one');
  assert.equal(reply.rounds, null);
  assert.equal(reply.rule, 'status-session-changed');
});
