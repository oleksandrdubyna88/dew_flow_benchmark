// The agent-box half of the coai bridge (E10 PR 1, spec 1): `node coai-pipe.mjs <socket>`. Claude Code starts it as the stdio MCP server `coai`; it joins stdin to the bridge's unix socket and the socket to stdout, byte for byte,
// and parses nothing. ALL the checks are in the host half (`lib/coai-bridge.mjs`): the agent has Bash and could reach the socket without this pipe, so a rule here would protect nothing. Node builtins only (it runs inside the agent box).
//
// stdin ends -> exit 0. The bridge ends the connection (`end` or `close` of the socket) -> stdout is drained, one stderr line (`bench bridge closed`), exit 1. A socket error -> one stderr line, exit 1.
import net from 'node:net';

const socketPath = process.argv[2];
let finished = false;

function leave(code, line) {
  if (finished) return;
  finished = true;
  if (line !== undefined) process.stderr.write(`${line}\n`);
  process.exit(code);
}

if (socketPath === undefined) leave(2, 'coai-pipe: usage: node coai-pipe.mjs <socket>');

const socket = net.connect(socketPath);
socket.pipe(process.stdout, { end: false });
process.stdin.pipe(socket, { end: false });
process.stdin.on('end', () => socket.end(() => leave(0)));
process.stdin.on('error', () => leave(0));
socket.on('error', e => leave(1, `bench bridge: ${e.code ?? 'error'}`));
socket.on('close', () => process.stdout.write('', () => leave(1, 'bench bridge closed')));
