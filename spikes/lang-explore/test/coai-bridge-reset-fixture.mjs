// A child process of `coai-bridge.test.mjs` (never run by itself by the suite): the bridge in front of the stub, a first client connected, then many second clients that close the connection at once, before the answer is read. It runs in its own process because a socket
// error nobody handles is an uncaught exception, which ends a process: the child ends with 1 then, and prints `served` (exit 0) when the first client was still served and every second client was refused and logged.
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { startBridge } from '../lib/coai-bridge.mjs';
import { call, lineClient, sessionFolder, stubUpstream } from './coai-bridge-fixture.mjs';

const TRIES = 30;
const f = sessionFolder();
const bridge = await startBridge({ socketPath: f.socket, upstream: stubUpstream(), logPath: f.log, work: f.layout.work, wt: f.layout.wt });
const first = await lineClient(f.socket);
for (let i = 0; i < TRIES; i += 1) {
  await new Promise(resolve => {
    const second = net.connect(f.socket);
    second.on('error', () => {});
    second.on('connect', () => { second.destroy(); resolve(); });
  });
}
await new Promise(resolve => setTimeout(resolve, 300));
first.send(call(500, 'status', { repoPath: f.layout.work, branch: 'run/r1/main' }));
const reply = await first.next();
const refused = readFileSync(f.log, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(l => l.kind === 'client' && l.rule === 'second-client').length;
first.socket.destroy();
await bridge.close();
process.stdout.write(reply.id === 500 && reply.error === undefined && refused === TRIES ? 'served\n' : `wrong: reply ${JSON.stringify(reply)} refused ${refused}\n`);
