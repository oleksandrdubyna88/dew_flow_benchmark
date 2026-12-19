// A stub `claude` for the process arm (E10 PR 2, spec 4 table; PR 3's rehearsal uses the same stub). It does what the real CLI does at the edges the process arm adds: it starts the one server of its `--mcp-config`, speaks the MCP handshake to it
// (`initialize`, `notifications/initialized`, `tools/list`), reports the server in `mcp_servers` of the init event with its tools as `mcp__<name>__<tool>`, and makes the calls of `STUB_MCP_CALLS` (a JSON list of `{ name, arguments }`). It adds nothing else: the
// base stub of `minigit-bench/lib/stub-cli.mjs` runs as a child and does the rest (the one request to the broker, the OTel record, the transcript, the result envelope), so the stream is the bare stub's with the init event changed.
//
// Environment (the box's, from `plan.envExtra`): `STUB_MCP_CALLS` the calls, `STUB_HOLD_MS` a wait after the calls and before the result (a session that runs long enough to be cut), `STUB_MCP_TIMEOUT_MS` the bound of each MCP answer (default 120 s), `STUB_MCP_LIFETIME_MS` and `STUB_BASE_TIMEOUT_MS` the bounds of the life of the server and of the base stub (default 10 minutes each; the tree of a child that passes its bound is killed).
// Each call's outcome is ONE line on stderr: `STUB_MCP_CALL <name> error=<bool> <first 300 chars of the text>`; the stream is not touched.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stubClaude } from '../../minigit-bench/lib/stub-cli.mjs';

const BASE_NAME = 'claude-base-stub';
/** The stub's script, a template: the one identifier `__BASE_SOURCE__` becomes the base stub's source. */
const TEMPLATE = fileURLToPath(new URL('./process-stub-claude.cjs', import.meta.url));
/** The shared process launcher (node built-ins only); a byte copy of it travels inside the stub's one file. */
const PROC_SOURCE = fileURLToPath(new URL('../../policy-ab-quick/lib/proc.mjs', import.meta.url));

/** Write the process-arm stub into `dir` and return its path (executable, one file: the base stub's source travels inside it, so only this file has to be bound in the agent box). `version` is the CLI version its init event reports (the base stub validates it). */
export function processStubClaude(dir, { version = '2.1.310' } = {}) {
  const base = stubClaude(dir, BASE_NAME, { version });
  const baseSource = readFileSync(base, 'utf8').replace(/^#!.*\n/, '');
  rmSync(base);
  const file = path.join(dir, 'claude-process-stub');
  const text = readFileSync(TEMPLATE, 'utf8').replace('__BASE_SOURCE__', () => JSON.stringify(baseSource)).replace('__PROC_SOURCE__', () => JSON.stringify(readFileSync(PROC_SOURCE, 'utf8')));
  writeFileSync(file, text, { mode: 0o755 });
  return file;
}
