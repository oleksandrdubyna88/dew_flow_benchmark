// A worker that never ends: the test of `treeEntriesInWorker` shows that it is cut by `worker.terminate()` and reported, not waited for.
for (;;) { /* endless */ }
