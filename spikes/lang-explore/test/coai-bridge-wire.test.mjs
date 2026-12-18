// The wire helpers of the coai bridge (E10 PR 1): the line reader and its bound, the canonical hash, the reading of coai's session answers.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LineReader, argsSha256, canonicalJson, newRounds, payloadOf, refusalMessage, rpcError, sessionOf, statusKind, toolUseIdOf } from '../lib/coai-bridge-wire.mjs';

function reader(maxBytes = 16) {
  const out = { lines: [], oversize: 0 };
  return { out, r: new LineReader({ maxBytes, onLine: l => out.lines.push(l), onOversize: () => { out.oversize += 1; } }) };
}

test('A_line_split_across_chunks_and_a_multibyte_character_split_across_chunks_come_out_whole', () => {
  const { out, r } = reader(64);
  const bytes = Buffer.from('{"a":"é€"}\n{"b":2}\n', 'utf8');
  for (let i = 0; i < bytes.length; i += 3) r.push(bytes.subarray(i, i + 3));
  assert.deepEqual(out.lines, ['{"a":"é€"}', '{"b":2}']);
});

test('An_empty_line_is_ignored_and_a_line_with_no_final_newline_is_not_delivered_yet', () => {
  const { out, r } = reader(64);
  r.push(Buffer.from('\n\n{"a":1}\n{"b"'));
  assert.deepEqual(out.lines, ['{"a":1}']);
});

test('A_line_over_the_bound_is_dropped_once_up_to_its_newline_and_the_next_line_is_read', () => {
  const { out, r } = reader(8);
  r.push(Buffer.from('123456789'));
  assert.equal(out.oversize, 1, 'reported as soon as the bound is passed');
  r.push(Buffer.from('more bytes of the same line'));
  assert.equal(out.oversize, 1, 'once');
  r.push(Buffer.from('tail\nok\n'));
  assert.deepEqual(out.lines, ['ok']);
});

test('A_line_of_exactly_the_bound_passes_and_one_byte_more_is_oversize_even_when_it_arrives_with_its_newline', () => {
  const { out, r } = reader(8);
  r.push(Buffer.from('12345678\n123456789\nx\n'));
  assert.deepEqual(out.lines, ['12345678', 'x']);
  assert.equal(out.oversize, 1);
});

test('The_canonical_json_sorts_keys_at_every_depth_and_the_hash_does_not_depend_on_key_order', () => {
  assert.equal(canonicalJson({ b: [{ z: 1, a: 2 }], a: null }), '{"a":null,"b":[{"a":2,"z":1}]}');
  assert.equal(argsSha256({ a: 1, b: { c: 2, d: 3 } }), argsSha256({ b: { d: 3, c: 2 }, a: 1 }));
  assert.notEqual(argsSha256({ a: 1 }), argsSha256({ a: 2 }));
});

test('A_tool_use_id_is_taken_only_in_its_fixed_shape', () => {
  assert.equal(toolUseIdOf({ _meta: { 'claudecode/toolUseId': 'toolu_01AbC' } }), 'toolu_01AbC');
  assert.equal(toolUseIdOf({ _meta: { 'claudecode/toolUseId': 'toolu_01 AbC; rm' } }), null);
  assert.equal(toolUseIdOf({}), null);
});

test('The_messages_of_a_refusal_name_the_rule_and_the_argument_name_only', () => {
  assert.equal(refusalMessage('ref-shape', 'branch'), "bench bridge: ref-shape: 'branch'");
  assert.equal(refusalMessage('oversized'), 'bench bridge: oversized');
  assert.deepEqual(JSON.parse(rpcError(undefined, -32700, 'm')), { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'm' } });
});

const ANSWER = { sessionId: 's9', rounds: [{ stage: 'plan', number: 1, verdict: 'proceed', status: 'complete' }, { Stage: 'code', Number: 2, Verdict: 'revise', Status: 'complete' }] };

test('A_session_answer_is_read_from_its_structured_content_or_its_json_text_with_either_key_case', () => {
  const fromText = sessionOf({ content: [{ type: 'text', text: JSON.stringify(ANSWER) }] });
  const fromStructured = sessionOf({ structuredContent: ANSWER, content: [{ type: 'text', text: 'ignored' }] });
  assert.deepEqual(fromText, fromStructured);
  assert.equal(fromText.sessionId, 's9');
  assert.deepEqual(fromText.rounds[1], { stage: 'code', number: 2, verdict: 'revise', status: 'complete' });
});

test('An_error_answer_text_that_is_not_json_and_an_answer_without_a_session_id_are_no_session', () => {
  assert.equal(sessionOf({ isError: true, content: [{ type: 'text', text: JSON.stringify(ANSWER) }] }), null);
  assert.equal(sessionOf({ content: [{ type: 'text', text: 'no session yet' }] }), null);
  assert.equal(sessionOf({ content: [{ type: 'text', text: '{"stage":"plan"}' }] }), null);
  assert.equal(payloadOf(undefined), null);
});

test('The_new_rounds_are_those_of_after_that_before_did_not_have_and_no_session_before_means_all_of_them', () => {
  const before = { rounds: [{ stage: 'plan', number: 1 }] };
  const after = { rounds: [{ stage: 'plan', number: 1 }, { stage: 'code', number: 1 }, { stage: 'plan', number: 2 }] };
  assert.deepEqual(newRounds(before, after).map(r => `${r.stage}${r.number}`), ['code1', 'plan2']);
  assert.equal(newRounds(null, after).length, 3);
  assert.equal(newRounds(before, null).length, 0);
});

test('A_status_answer_is_a_session_a_clean_no_session_yet_or_untrusted_and_only_the_first_two_can_be_a_before_snapshot', () => {
  const text = obj => ({ content: [{ type: 'text', text: JSON.stringify(obj) }] });
  assert.equal(statusKind({ result: text(ANSWER) }), 'session');
  assert.equal(statusKind({ result: text({ sessionId: null, rounds: [] }) }), 'none', 'a clean answer that says there is no session');
  assert.equal(statusKind({ result: { isError: true, content: [{ type: 'text', text: 'no session' }] } }), 'untrusted', 'an error answer');
  assert.equal(statusKind({ result: { isError: true, ...text({ sessionId: 's1', rounds: [] }) } }), 'untrusted', 'an error answer is no snapshot even when it holds an id');
  assert.equal(statusKind({ error: { code: -32000, message: 'x' } }), 'untrusted', 'a JSON-RPC error');
  assert.equal(statusKind({ result: { content: [{ type: 'text', text: 'no session yet' }] } }), 'untrusted', 'text that is no object');
  assert.equal(statusKind({ result: { content: [] } }), 'untrusted');
});
