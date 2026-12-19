// The worker of `coai-copy-harden.test.mjs`: it runs `treeEntries` of the copy script over the bytes it is given and posts what happened (`returned`, or `<rule>|<git>` of the stop it threw). An endless loop is ended by the test with `worker.terminate()`.
import { parentPort, workerData } from 'node:worker_threads';
import { treeEntries } from '../harness/coai-copy-git.mjs';

try {
  treeEntries(Buffer.from(workerData.bytes));
  parentPort.postMessage('returned');
} catch (e) {
  parentPort.postMessage(`${e.rule}|${e.git}`);
}
