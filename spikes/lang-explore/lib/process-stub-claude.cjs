#!/usr/bin/env node
const { spawn } = require('node:child_process'); const fs = require('node:fs');
// The source of the base stub, put here by `processStubClaude` (this file is its template).
const BASE_SOURCE = __BASE_SOURCE__;
const argv = process.argv.slice(2);
const timeoutMs = Number(process.env.STUB_MCP_TIMEOUT_MS || 120000);
const say = o => process.stdout.write(JSON.stringify(o) + '\n');
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** A line JSON-RPC client on the stdio of one server: request(method, params) -> the reply or null on a time-out. */
function client(cfg) {
  const child = spawn(cfg.command, cfg.args, { stdio: ['pipe', 'pipe', 'inherit'] });
  child.on('error', () => {});
  const waiting = new Map(); let buffer = ''; let next = 0;
  child.stdout.on('data', d => {
    buffer += d; let at;
    while ((at = buffer.indexOf('\n')) >= 0) { const line = buffer.slice(0, at); buffer = buffer.slice(at + 1); let m = null; try { m = JSON.parse(line); } catch {} if (m && waiting.has(m.id)) waiting.get(m.id)(m); }
  });
  const request = (method, params) => new Promise(resolve => {
    next += 1; const id = next;
    const timer = setTimeout(() => { waiting.delete(id); resolve(null); }, timeoutMs);
    waiting.set(id, m => { clearTimeout(timer); waiting.delete(id); resolve(m); });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  const notify = (method, params) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  return { request, notify, end: () => { child.stdin.end(); } };
}

async function connect(name, cfg) {
  const c = client(cfg);
  const init = await c.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-stub', version: '1' } });
  if (init === null || init.error) return { name, c, status: 'failed', tools: [] };
  c.notify('notifications/initialized', {});
  const list = await c.request('tools/list', {});
  return { name, c, status: 'connected', tools: (list?.result?.tools ?? []).map(t => t.name) };
}

async function runCalls(server) {
  const calls = JSON.parse(process.env.STUB_MCP_CALLS || '[]');
  for (const call of calls) {
    const reply = await server.c.request('tools/call', { name: call.name, arguments: call.arguments });
    const text = String(reply?.result?.content?.[0]?.text ?? reply?.error?.message ?? 'no answer').replace(/\s+/g, ' ').slice(0, 300);
    process.stderr.write('STUB_MCP_CALL ' + call.name + ' error=' + String(reply === null || reply.error !== undefined || reply.result?.isError === true) + ' ' + text + '\n');
  }
}

function runBase() {
  return new Promise(resolve => {
    const child = spawn(process.execPath, ['-e', BASE_SOURCE, 'base-stub', ...argv], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.on('close', code => resolve({ code, lines: out.split('\n').filter(Boolean) }));
  });
}

(async () => {
  const config = JSON.parse(fs.readFileSync(argv[argv.indexOf('--mcp-config') + 1], 'utf8'));
  const entries = Object.entries(config.mcpServers || {});
  const servers = [];
  for (const [name, cfg] of entries) servers.push(await connect(name, cfg));
  const base = await runBase();
  for (const raw of base.lines) {
    const ev = JSON.parse(raw);
    if (ev.type === 'system' && ev.subtype === 'init') {
      ev.mcp_servers = servers.map(s => ({ name: s.name, status: s.status }));
      ev.tools = [...ev.tools, ...servers.flatMap(s => s.tools.map(t => 'mcp__' + s.name + '__' + t))];
      say(ev);
      for (const s of servers.filter(x => x.status === 'connected')) await runCalls(s);
      await sleep(Number(process.env.STUB_HOLD_MS || 0));
    } else say(ev);
  }
  servers.forEach(s => s.c.end());
  process.exit(base.code ?? 0);
})();
