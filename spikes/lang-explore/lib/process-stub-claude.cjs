#!/usr/bin/env node
const fs = require('node:fs');
// The sources of the base stub and of the shared process launcher (`policy-ab-quick/lib/proc.mjs`, a byte copy), put here by `processStubClaude` (this file is its template). Only this one file is bound in the agent box, so the launcher travels inside it and is
// loaded as a module from a data URL. Both children (the MCP server of `--mcp-config` and the base stub) start through its `spawnTracked` (a process group of their own, killed with the whole tree by `killTree` on a timeout, on a signal and at the exit of the stub).
const BASE_SOURCE = __BASE_SOURCE__;
const PROC_SOURCE = __PROC_SOURCE__;
const argv = process.argv.slice(2);
const timeoutMs = Number(process.env.STUB_MCP_TIMEOUT_MS || 120000);
const serverLifeMs = Number(process.env.STUB_MCP_LIFETIME_MS || 600000);
const baseLimitMs = Number(process.env.STUB_BASE_TIMEOUT_MS || 600000);
let proc = null; // the shared launcher, loaded first thing by the main function
const say = o => process.stdout.write(JSON.stringify(o) + '\n');
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** A line JSON-RPC client on the stdio of one server: request(method, params) -> the reply or null on a time-out. */
function client(cfg) {
  const child = proc.spawnTracked(cfg.command, cfg.args, {});
  child.on('error', () => {});
  child.stderr.on('data', d => process.stderr.write(d));
  const life = setTimeout(() => proc.killTree(child.pid), serverLifeMs); life.unref(); child.once('close', () => clearTimeout(life));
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
    const child = proc.spawnTracked(process.execPath, ['-e', BASE_SOURCE, 'base-stub', ...argv], {});
    child.stdin.end();
    child.stderr.on('data', d => process.stderr.write(d));
    let out = ''; let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; process.stderr.write('STUB base stub timed out after ' + baseLimitMs + ' ms\n'); proc.killTree(child.pid); }, baseLimitMs);
    child.stdout.on('data', d => { out += d; });
    child.on('error', () => {});
    child.on('close', code => { clearTimeout(timer); resolve({ code: timedOut ? 124 : code, lines: out.split('\n').filter(Boolean) }); });
  });
}

(async () => {
  proc = await import('data:text/javascript;base64,' + Buffer.from(PROC_SOURCE).toString('base64'));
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
  process.exit(base.code ?? 1);
})();
