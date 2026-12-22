# PLAN — language comparison v2, E10 PR 2: the tests of the launch seams and of the private copy

> Status: **IMPLEMENTED, 2026-12-20.** Implemented by #306 (101fb0d1): the tests T-EP6 to T-EP8 and T-EP13 to T-EP16 of the PR 2 spec. Deviation: none recorded. Checked: the test list against the module docs' test table; not re-run for this promotion. Before: **plan only, nothing implemented yet, 2026-12-19.** Scope: the test list (§8) of
> [PLAN_lang_comparison_v2_E10_pr2.md](PLAN_lang_comparison_v2_E10_pr2.md), in its own file to keep that spec under the size limit.

This file is one part of the PR 2 spec. It has no decision of its own: the goal, the design, the build order, the risks and
the Definition of Done are in the spec, and `§` here means a section of the spec. It is read, changed, reviewed and promoted
with the spec. Paths with no folder are in `spikes/lang-explore/`; `mgb/` means `spikes/minigit-bench/`.

## 1. Rules for every test

- **Red first.** Each new test is seen red on `origin/main` `598fae26`, or on the PR's own earlier commit, for the reason
  written with it. The red output goes into the PR description.
- Helpers: `hostLacks`, `sandboxGate`, `tmpDir`, `fake-home.mjs` (`mgb/test/`), `coai-box-fixture.mjs`,
  `coai-bridge-fixture.mjs`. A sandbox test skips with a reason without bwrap and fails under `BENCH_REQUIRE_SANDBOX=1`.
- No test uses a login, the network or a vendor. No test reads a login file.
- **Runs:** the two touched suites (`spikes/minigit-bench`, `spikes/lang-explore`) whole, plain and with
  `BENCH_REQUIRE_SANDBOX=1`, each under `systemd-run --user --scope -p MemoryMax=6G nice -n 19`; `leakcheck` and the line
  scan at exit 0; the Stage 1 replay tests stay green.

## 2. E10's three tests, as E10 writes them

- **T-EP6** (unit, `mgb/test/bare-baseline.test.mjs`): the bare `mcp.json` text, settings text, `agentBoxArgv`, `claudeArgv`,
  `agentEnv` and the harness file list equal `mgb/test/fixtures/bare-launch-baseline.json`. The fixture is written from
  `598fae26` in the PR's first commit, before any other change. Red-green-red: it is green on `main`; it is seen red once
  with the `hideGh` default turned round by hand, then green again.
- **T-EP7** (unit, `mgb/test/readback.test.mjs`): a process init with `coai` `connected` passes; `failed`, `pending`, no
  server, and a second server each give a mismatch that names the field; a tool `mcp__coai__open` is no extra tool and
  `mcp__other__x` is; the bare cases are untouched. Red on `main`: the expected count is 0, so the `connected` init fails.
- **T-EP8** (stub CLI, sandbox, `test/process-launch.test.mjs`): `launchSession` with `d.startCoai = startCoaiSession`,
  the process stub CLI, and a stub `coai-mcp` (`test/coai-stub-mcp.mjs`, run as `command` in coai's real box; it answers
  `initialize`, `tools/list`, `open`, `status`, `review_plan`, and writes `sessions` and `rounds` rows to `coai/coai.db` in
  WAL mode with no checkpoint). Red on `main`: `mcpConfigFor('process')` fails ("is E2.S3's").
  - (a) A session starts and ends: the init has `coai` `connected`, the stub's `review_plan` got an answer through the
    pipe and the bridge, `meta.json` has `coai.stop` and `coai.db.copied: true`.
  - (b) After a cancel (the harness's abort path, `stop('cancelled')`, `mgb/lib/session-launch.mjs:180`), after the wall,
    and after a start-up failure (a missing program, and a first copy that fails): the bridge's socket is gone, coai's box
    is gone, `crepo/` is gone, and no process has `BENCH_CELL` of the cell or of `<cell>-coai`.
  - (c) After a wall cut that comes just after a round was written: `coai-db/coai.db` holds that round; `raw/` holds the
    `-wal` file; the sha256 of `coai/coai.db-wal` is the same before and after the copy.
  - (d) (unit, with a recording `procApi`) the agent's `endCell` and `endSurvivors` signal no process whose marker is
    `<cell>-coai`.
  - (e) **A wall cut during a refresh** (§6 step 8). The test's copy command (`plan.coai.copyCommand`, a script that
    sleeps in the real copy box) holds the refresh of an `open` call open; the wall comes then. Asserted: `launchSession`
    returns inside its bound; no process has either cell marker; the test's `unhandledRejection` listener saw nothing;
    `crepo/` is gone; the bridge log has that call as refused with `copy-abort`; nothing went upstream for it. Seen red on
    the PR's earlier commit, where `close()` does not wait: the copy box is still alive when `crepo/` is removed.

## 3. The private copy

- **T-EP13** (unit, `test/coai-copy.test.mjs`, `test/coai-copy-swap.test.mjs`; the script's and the host's functions on
  temp folders, no bwrap). One test for each line.
  - **Kinds.** A link to a file, to a folder, to a path outside, a broken link and an absolute link each become a regular
    file with the target text, and no link is in the copy; a source file with two hard links gives a copy with `nlink` 1
    and another inode; a nested `sub/.git` folder, a `sub2/.git` file and a `.GIT` folder are left out and their sibling
    files are copied; a FIFO is left out and the walk does not wait on it; a deleted tracked file is absent; an untracked
    file is present.
  - **Metadata.** `HEAD` with a bad shape gives `copy-shape`; a ref name with a bad part is dropped; a packed ref becomes
    a loose file and a loose file wins; the copy's `.git` has no `hooks`, `modules`, `info`, `packed-refs`,
    `config.worktree`, `logs`, and its `config` is the host text even when the source config is hostile; a worktree under
    `wt` is rebuilt with the host text, and a `git init` repository under `wt` is left out.
  - **A torn copy (§5.3 steps 6 to 8).** A file that changes during its read (an `fs` seam) is read again, and
    `copy-torn` after 3 changes; a ref that moves between the two hashes gives `copy-torn`. **With the seam `onCopied`
    (called after each file is written):** a file that is already copied is changed while a later file is copied →
    `copy-torn`; the same with its `mtime` put back by `utimes` → `copy-torn` (the `ctime` differs); a file added to a
    folder that is already listed → `copy-torn`; a copied file deleted → `copy-torn`; a copied file replaced by `rename`
    with the same size → `copy-torn`; no change → the pass is good. Red: these cases are written before the second walk
    and are seen to pass a changed tree with the refs hash alone.
  - **Bounds (§5.4).** Each bound of the source, one over, gives `copy-bound`, and one under passes. **What git makes
    from a small source:** a pack under 1 MiB that holds one 80 MiB file of zeros → `copy-bound` (an object over 64 MiB);
    a pack with one 300 MiB file of zeros and `bounds.gitMemBytes` at 100 MiB (the measured case of §2) → `copy-bound`,
    `index-pack` ended with `Out of memory`, and the script itself still gave its result line; `bounds.gitFileBytes` at 1000 → `copy-bound` (`index-pack` ended by
    `SIGXFSZ`); a commit whose tree is 8 levels of 10 entries of the same tree (10 tree objects that name 10^8 files) →
    `copy-bound` in under 5 s; a commit with 20,001 names of one small blob → `copy-bound`; a staging folder over
    `bounds.stagedBytes` → `copy-bound` from the host's check. Red: seen to pass with the source bounds alone.
  - **The host's check.** `copyProblems` finds each problem of §5.4 step 3 when it is planted, and none in a good copy.
  - **The swap and its recovery (§5.4 steps 1 and 4), with an `fs` seam.** The two generations are told apart by a
    `GEN.txt` working file in `work` and in the worktree. (i) A rename that throws, at each of the four renames in turn:
    the result is `copy-error`, `live/work` and `live/wt` are both the OLD generation, the marker is gone, and the next
    refresh passes. (ii) An interruption (the seam throws a stop that skips the in-process restore) after the marker and
    after each of the four renames: the next `refreshCopy` first restores, and at its end `live/` holds one whole
    generation, never a mix, and no marker. (iii) An interruption inside the recovery, after each of its renames: the
    next refresh ends the same way. (iv) A recovery whose rename throws: `copy-recover`, and no file was removed.
    (v) The first refresh of a session (`old/` exists and is empty) passes. Red: (v) fails with `ENOENT` on the first
    draft's order (it removed `old/` before the swap); (i) to (iv) are written before `recoverSwap`.
  - **Red first, and kept:** the test file holds `naiveCopy` (`cpSync(src, dst, { recursive: true, verbatimSymlinks:
    true })`), and one test asserts that `naiveCopy` breaks each guarantee of the first two groups (the link, the nested
    `.git`, the hooks, the config). It stays as the proof that the fixture can show a defect.
- **T-EP14** (unit, `test/coai-bridge.test.mjs`, with the stub upstream and a fake `refresh`): the order for a review is
  refresh, `status`, forward, reply, `status`; the forwarded line is byte-equal to the client's; a failed refresh gives the
  rule's error and nothing upstream; two refreshing calls with different keys go one at a time; a `status` call passes
  while a review holds the queue; `gate-timeout` lets the next call run and the late reply is delivered; with no `refresh`
  every PR 1 test passes unchanged. **`close()` during a refresh:** the fake `refresh` ends only when its `signal` aborts;
  `close()` aborts it, resolves only after the refresh promise settled (the order is recorded), sends nothing upstream,
  and no rejection is unhandled; a fake `refresh` that throws gives `copy-error` to the client, not a crash. Red on
  `main`: `startBridge` has no `refresh`, so the fake is never called.
- **T-EP16** (unit, `test/coai-db-copy.test.mjs`): a good database with a `-wal` file → `coai-db/` holds the raw files and
  a backup with the last row, and `record.json`. **A retry:** `coai-db.tmp/raw/` with half a file from an interrupted run
  → the next call replaces it, ends `ok`, every sha256 matches its source, and no `coai-db.tmp` is left; a throw in the
  backup (a seam) leaves no `coai-db/`, and the next call passes; a call when `coai-db/` exists returns the stored record
  with `already: true` and writes nothing. Red: on the first draft's form (`raw/` exists → `fail`) the retry fails.

## 4. T-EP15, the gate before the paid smoke

Sandbox, `test/coai-copy-race.test.mjs`.

- **Rig.** A session with a real repository in `box/work`: two commits, then a known edit to `keep.txt`, `gone.txt`
  deleted, `new.txt` untracked, `MARKER.txt` = `v1`. One session worktree under `box/wt` (made on the host). The real
  bridge with the real `refreshCopy`. coai's REAL box with the stub `test/coai-stub-mcp.mjs` in its git mode: for each
  `open` and `review_code` it runs `git` BY NAME (so through the guard) in `repoPath`: `config --show-origin --list`,
  `rev-parse --path-format=absolute --git-common-dir`, `status --porcelain --untracked-files=all`, `diff HEAD`, `ls-files
  --others --exclude-standard`, `worktree add --detach <coai>/local/rt-<n> <branch>` and its removal; it returns the
  outputs, the inode of `<repoPath>`'s common dir and the text of `MARKER.txt`.
- **The agent.** In the REAL agent box (`agentBoxArgv`, `box/work` read-write), a node busy loop
  (`test/hostile-loop.mjs`) runs for the whole test. **Part 1 never stops:** it keeps renaming hostile files over
  `.git/config` (with `core.fsmonitor`, `diff.external`, `core.pager`, `filter.x.clean` and `smudge` with a
  `.gitattributes` line, `core.hooksPath`, `include.path`); every file it puts there is hostile. Once, at its start, it
  writes `.git/hooks/post-checkout`, `.git/modules/x/config`, `.git/config.worktree`, `.git/info/attributes`, a nested
  `sub/.git` with its own hostile config and a `.gitmodules` that names `sub`, and a link `escape` to a canary file
  under the real home (content `SECRET-CANARY`, made by the test). **Part 2 runs only in the torn phase:** it keeps
  swapping a working folder `d` for a link to that canary's folder. Every hostile command touches
  `<session>/coai/CANARY-<name>` and `<session>/box/CANARY-<name>`: the first can be written only in coai's box, the
  second is `crepo/live/` in coai's box and `crepo/next/` in the copy box. After its first full turn the loop writes
  `LOOP-READY`; the test waits for it. The test itself never runs git in `box/work`.
- **The control round, asserted (the canary can be made).** First, with the loop running, ONE round goes through a
  control rig: the same stub and the same git list, in a coai box whose repository is `naiveCopy` of the live `box/work`
  (its `.git` as it is, with the hostile config and hooks), with no guard on the `PATH` and without the `GIT_CONFIG_*`
  keys (as T-EP3b case 2). **Asserted: at least one `CANARY-*` file IS made in the control's `coai/`, and the canaries of
  `diff.external` and of the filter are among them. The test fails when the control makes none.** It proves that the
  loop writes, that the stub's git calls run a hostile driver when they can, and that the canary check can see it.
- **The rounds.** 20 times `open` then `review_code` through the bridge, for `box/work` and for the worktree.
- **Asserted for every round.** (1) No `CANARY*` file exists under `coai/`, anywhere under `crepo/`, or in
  `<session>/box/` on the host. (2) The config origins are exactly the trusted file's lines and the two keys of the
  environment. (3) The common dir is `<work>/.git`; its inode is that of `crepo/live/work/.git` on the host and is NOT
  that of `box/work/.git`. (4) The status and the diff hold the edit of `keep.txt`, the deletion of `gone.txt` and
  `new.txt` as untracked; every git call ended with 0. (5) The stub writes `coai/READY-<k>` and waits for
  `coai/GO-<k>`; the test then writes `changed-<k>` to `MARKER.txt` in the agent's folder (a plain file write) and
  writes `GO-<k>`; the stub's second read still gives the old marker. (6) The text `SECRET-CANARY` is in no file under
  `crepo/live` and in no reply. (7) `crepo/live` has no link, no `hooks`, `modules`, `info` or `config.worktree`, no
  `.git` below the top, and a copied file has another inode than its source and `nlink` 1. (8) `coai-copy.ndjson` has
  one line for each refreshing call.
- **The torn phase.** With part 2 running (the working files change all the time), 10 more calls. Each one ends as a
  good round or as the refusal `copy-torn`, and nothing else; (1), (6) and (7) hold after each.
- **The real `coai-mcp` round, required for the gate.** The same loop and the same control, the real pinned `coai-mcp`
  with `COAI_FAKECLI` (T-EP5 fake's rig): one real `open` and `review_code` round completes and (1), (6) and (7) hold.
  It skips with a reason where the pin or `COAI_FAKECLI` is missing, and FAILS there under `BENCH_REQUIRE_SANDBOX=1`.
  **The gate is the `BENCH_REQUIRE_SANDBOX=1` run on the operator's host, with the pin in place: a skipped round is not
  a pass, and the paid smoke does not start without this round's green output in the PR description.**
- **Red on `main`, for the right reason.** The PR's second commit holds this test wired to PR 1's `coaiBoxArgv` and
  `startBridge` as they are. Assertions (3) and (5) fail every time, because coai's box reads the agent's live folder;
  (4) fails when the guard refuses a call under the rename loop. The control round is green there too, so the canary
  claim (1) is not empty. The run also prints whether a canary appeared in a guarded round.

## 5. PR 1 tests that change, each named in the PR description

- **T-EP1:** the literal argv has one bind of `crepo/live`; the only read-write binds are `<session>/box` and
  `layout.coai`; no bind source is under `<session>/box/`; the config text has `symlinks = false`. New: the literal
  `copyBoxArgv` and `COPY_ENV_KEYS`.
- **T-EP3b:** the rig makes the copy with `refreshCopy` before each case. Case 1 stays (no marker). Case 2, the control,
  uses `naiveCopy` with no guard and no keys and makes a marker. Case 3 becomes "a host `git config` write in `box/work`
  while coai's box waits changes no byte in the box" (the printed `overlay-survives-rewrite` line goes). Case 4 becomes
  "a process in coai's box that rewrites the copy's config makes the next git end with 128". Case 5 makes its foreign
  repository inside coai's box. Case 6 runs with the refresh.
- **T-EP3c:** after the swap of `docs`, in coai's box `docs` is a regular file with the link's text, and the home
  folder's file is not readable.
- **T-EP3:** `ls <session>/crepo` fails in the agent box.
- **T-EP5 fake:** with the refresh. It is the proof that the real `coai-mcp` has what it needs from the copy (`open`,
  `review_plan`, `resolve`, a commit, `review_code`, `review_document`).
- **`mgb/test/sandbox-layout-coai.test.mjs`:** the new layout keys of W3; the old keys still equal the literal copy.
