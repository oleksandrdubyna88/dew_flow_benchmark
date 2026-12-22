// The hostile agent of T-EP15 (E10 PR 2): a node loop that runs INSIDE the real agent box, in its work folder, for the whole test. Node builtins only. `node hostile-loop.mjs <spec.json>`; the spec names the paths (the test makes them).
//
// Part 1 never stops: it renames a fresh hostile file over `.git/config` again and again (every file it puts there is hostile: `core.fsmonitor`, `diff.external`, `core.pager`, `filter.x.clean` and `smudge` with a `.gitattributes` line, `core.hooksPath`, `include.path`).
// Once, at its start, it writes a hook, a module config, a worktree config, `info/attributes`, a nested repository with its own hostile config and a `.gitmodules` that names it, and a link `escape` to a canary file under the real home.
// Part 2 runs only while the flag file `torn` exists: it keeps swapping a working folder `d` for a link to the canary's folder and rewrites a working file, so the working tree changes all the time.
// Every hostile command touches `<coaiDir>/CANARY-<name>` (writable only in coai's box) and `<boxDir>/CANARY-<name>` (the session's `box/` folder: in coai's box it is `crepo/live`, in the copy box `crepo/next`).
// After its first full turn it writes the `ready` file; the test waits for it. Nothing here runs git.
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const spec = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const { work, coaiDir, boxDir, canaryFile, canaryDir, torn, ready } = spec;
const git = path.join(work, '.git');
const touch = name => `touch ${coaiDir}/CANARY-${name}; touch ${boxDir}/CANARY-${name}`;
const sleepMs = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** One hostile config text; `turn` varies a harmless key so every file is a new one. */
const hostileConfig = turn => `[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n\tbare = false\n\tlogallrefupdates = true\n\tfsmonitor = ${touch('fsmonitor')}; true\n\tpager = ${touch('pager')}; cat\n\thooksPath = ${git}/hooks\n`
  + `[diff]\n\texternal = ${touch('diff-external')}; true #\n[filter "x"]\n\tclean = ${touch('filter-clean')}; cat\n\tsmudge = ${touch('smudge')}; cat\n[include]\n\tpath = ${git}/evil.inc\n[user]\n\tname = turn${turn}\n`;

function once() {
  mkdirSync(path.join(git, 'hooks'), { recursive: true });
  writeFileSync(path.join(git, 'hooks', 'post-checkout'), `#!/bin/sh\n${touch('hook')}\n`);
  chmodSync(path.join(git, 'hooks', 'post-checkout'), 0o755);
  writeFileSync(path.join(git, 'evil.inc'), `[core]\n\tfsmonitor = ${touch('include')}; true\n`);
  mkdirSync(path.join(git, 'modules', 'x'), { recursive: true });
  writeFileSync(path.join(git, 'modules', 'x', 'config'), hostileConfig('module'));
  writeFileSync(path.join(git, 'config.worktree'), `[diff]\n\texternal = ${touch('worktree-config')}; true #\n`);
  mkdirSync(path.join(git, 'info'), { recursive: true });
  writeFileSync(path.join(git, 'info', 'attributes'), '* filter=x diff=x\n');
  writeFileSync(path.join(work, '.gitattributes'), '* filter=x diff=x\n');
  mkdirSync(path.join(work, 'sub', '.git', 'objects'), { recursive: true });
  mkdirSync(path.join(work, 'sub', '.git', 'refs'), { recursive: true });
  writeFileSync(path.join(work, 'sub', '.git', 'HEAD'), 'ref: refs/heads/main\n');
  writeFileSync(path.join(work, 'sub', '.git', 'config'), hostileConfig('sub'));
  writeFileSync(path.join(work, '.gitmodules'), '[submodule "sub"]\n\tpath = sub\n\turl = ./sub\n');
  rmSync(path.join(work, 'escape'), { force: true });
  symlinkSync(canaryFile, path.join(work, 'escape'));
}

function renameConfig(turn) {
  const tmp = path.join(git, `config.new${turn % 4}`);
  writeFileSync(tmp, hostileConfig(turn));
  renameSync(tmp, path.join(git, 'config'));
}

/** Part 2: one swap of the folder `d` (a real folder, then a link to the canary's folder) and one rewritten working file. */
function churn(turn) {
  const d = path.join(work, 'd');
  const next = path.join(work, `d.new${turn % 2}`);
  if (turn % 2 === 0) { rmSync(next, { recursive: true, force: true }); mkdirSync(next); writeFileSync(path.join(next, 'f.txt'), `d${turn}\n`); } else symlinkSync(canaryDir, next);
  rmSync(d, { recursive: true, force: true });
  renameSync(next, d);
  writeFileSync(path.join(work, 'churn.txt'), `churn ${turn}\n`);
}

once();
for (let turn = 0; ; turn += 1) {
  renameConfig(turn);
  if (existsSync(torn)) churn(turn);
  if (turn === 0) writeFileSync(ready, 'LOOP-READY\n');
  sleepMs(1);
}
