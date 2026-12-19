// The wire helpers of the coai bridge (E10 PR 1, spec 4.1 and 4.4), pure: one JSON object per line in UTF-8, the error answers, the line reader with its 8 MiB bound, the canonical hash of a call's arguments, and the reading of the session and
// round ids out of coai's `status` answer. No argument value is ever put into a log line or an error message here.
import { createHash } from 'node:crypto';

export const MAX_LINE_BYTES = 8 * 1024 * 1024;
const NEWLINE = 0x0a;
const TOOL_USE_ID = /^toolu_[A-Za-z0-9_]+$/;

/** `bench bridge: <rule>`, then `: '<argument name>'`, then ` (<fixed sentence>)` when there are any; a value is never in it. */
export const refusalMessage = (rule, arg = null, sentence = null) => `bench bridge: ${rule}${arg === null ? '' : `: '${arg}'`}${sentence === null ? '' : ` (${sentence})`}`;

/** One JSON-RPC error answer, as a line (no newline). */
export const rpcError = (id, code, message) => JSON.stringify({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/**
 * Splits a byte stream into lines. A line over `maxBytes` is never held: `onOversize` is called once when the bound is passed, and the bytes up to the next newline are dropped. An empty line is ignored. At most `maxBytes` plus one chunk is
 * held at a time.
 */
export class LineReader {
  #parts = [];
  #size = 0;
  #skipping = false;

  constructor({ maxBytes = MAX_LINE_BYTES, onLine, onOversize }) {
    this.maxBytes = maxBytes;
    this.onLine = onLine;
    this.onOversize = onOversize;
  }

  push(chunk) {
    let rest = chunk;
    for (let at = rest.indexOf(NEWLINE); at >= 0; at = rest.indexOf(NEWLINE)) {
      this.#end(rest.subarray(0, at));
      rest = rest.subarray(at + 1);
    }
    this.#carry(rest);
  }

  /** The bytes of a line that ended: deliver it, unless it was being dropped or is over the bound. */
  #end(tail) {
    const wasSkipping = this.#skipping;
    this.#skipping = false;
    if (wasSkipping) return this.#reset();
    this.#add(tail);
    if (this.#size > this.maxBytes) this.onOversize();
    else if (this.#size > 0) this.onLine(Buffer.concat(this.#parts).toString('utf8'));
    return this.#reset();
  }

  /** The bytes of a line that has not ended yet. */
  #carry(rest) {
    if (this.#skipping || rest.length === 0) return;
    this.#add(rest);
    if (this.#size <= this.maxBytes) return;
    this.onOversize();
    this.#reset();
    this.#skipping = true;
  }

  #add(buf) {
    this.#parts.push(buf);
    this.#size += buf.length;
  }

  #reset() {
    this.#parts = [];
    this.#size = 0;
  }
}

/** JSON with the keys of every object in sorted order. */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}

/** The hash a call's `arguments` are known by in the log (PR 4 matches the stream's `tool_use.input` by it): sha256 of the canonical JSON. */
export const argsSha256 = args => createHash('sha256').update(canonicalJson(args ?? {})).digest('hex');

/** The Claude Code tool-use id of a call (`params._meta['claudecode/toolUseId']`) when it has the fixed shape, else null. */
export function toolUseIdOf(params) {
  const id = params?._meta?.['claudecode/toolUseId'];
  return typeof id === 'string' && TOOL_USE_ID.test(id) ? id : null;
}

const field = (obj, name) => (obj !== null && typeof obj === 'object' ? obj[Object.keys(obj).find(k => k.toLowerCase() === name.toLowerCase())] : undefined);

const isJsonObject = v => v !== null && typeof v === 'object';
function parseObject(text) {
  try {
    const parsed = typeof text === 'string' ? JSON.parse(text) : null;
    return isJsonObject(parsed) ? parsed : null;
  } catch (e) {
    return null;
  }
}

/** The JSON object a coai tool answer carries (its `structuredContent`, else the JSON text of its first content item), or null. */
export const payloadOf = result => (isJsonObject(result?.structuredContent) ? result.structuredContent : parseObject(result?.content?.find(c => c?.type === 'text')?.text));

const roundOf = r => ({ stage: field(r, 'stage') ?? null, number: field(r, 'number') ?? null, verdict: field(r, 'verdict') ?? null, status: field(r, 'status') ?? null });

/** `{ sessionId, rounds: [{ stage, number, verdict, status }] }` from a `status` or `open` answer, or null when the answer is not a session (an error, or no session yet). */
export function sessionOf(result) {
  const payload = result?.isError === true ? null : payloadOf(result);
  const sessionId = field(payload, 'sessionId');
  if (typeof sessionId !== 'string') return null;
  const rounds = field(payload, 'rounds');
  return { sessionId, rounds: Array.isArray(rounds) ? rounds.map(roundOf) : [] };
}

/** Whether a reply is a JSON-RPC error or a tool result that says it is one. */
export const isErrorAnswer = msg => msg.error !== undefined || msg.result?.isError === true;

/**
 * What a `status` answer is worth as a snapshot to compare with a later one: `'session'` (a valid one), `'none'` (a clean answer that says there is no session yet: no error, a JSON object, no session id) or `'untrusted'` (an error, or text that is no JSON object).
 * Only a snapshot that is one of the first two says which rounds were there before a review.
 */
export function statusKind(msg) {
  if (sessionOf(msg.result) !== null) return 'session';
  return !isErrorAnswer(msg) && payloadOf(msg.result) !== null ? 'none' : 'untrusted';
}

const keyOf = r => `${r.stage}\u0000${r.number}`;

/** The rounds of `after` that `before` (a `sessionOf` value or null) did not have. */
export function newRounds(before, after) {
  const seen = new Set((before?.rounds ?? []).map(keyOf));
  return (after?.rounds ?? []).filter(r => !seen.has(keyOf(r)));
}
