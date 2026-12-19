# PLAN — language comparison v2, E10 PR 2: the launch seams for the process arm, and a private copy of the repository for coai

> Status: **plan only, nothing implemented yet, 2026-12-19.** Scope: the implementation spec of PR 2 of
> [PLAN_lang_comparison_v2_E10_engage.md](PLAN_lang_comparison_v2_E10_engage.md) (written by Fable; security judgement).

Parent stories document: E10 (§4 EP-D6, EP-D9, EP-D12; §5 PR 2). Base: [PLAN_lang_comparison_v2_E10_pr1.md](PLAN_lang_comparison_v2_E10_pr1.md)
(merged, #305), its §3, §4 and §9 risk 1. All `file:line` references are at `origin/main` `598fae26`. Paths with no folder
are in `spikes/lang-explore/`; `mgb/` means `spikes/minigit-bench/`.

## 1. The goal, before any solution

**The symptom.** In PR 1, coai's box binds the agent's live work folder and its live `.git` (`lib/coai-box.mjs:54-60`). The
agent has Bash. It can replace `.git/config` between the byte check of the git guard and git's own read
(`harness/coai-git.mjs:4`, `:97-105`). A hostile config (a diff driver, a filter, a pager, `core.fsmonitor`) then runs a
program in coai's box. The copy of the agy login is in that box. PR 1 started no agent session, so it could not happen there.
PR 1 §9 risk 1 is a STOP before any agent session.

**The owner's decision (2026-12-19): option B, a private copy.** Before each coai call that reads the repository, the host
side makes a private repository that the agent cannot reach. coai works only on that copy. coai's box does not bind the
agent's live folders. Two consultants were asked first; both chose B.

**PR 2 does two things.** (1) It closes the race with the private copy, and a test shows it closed. (2) It builds E10's
original PR 2: the launch seams of the process arm. Nothing live and nothing paid runs in PR 2.

## 2. Facts the design rests on

| # | Fact | Where | Effect here |
|---|---|---|---|
| F1 | A gate round reviews a COMMIT: coai resolves the `branch` argument to a commit and makes its round tree with `git worktree add --detach <path> <sha>` in the caller's repository | coai · `src_mcp/runners/Worktrees/WorktreeManager.cs:92-98`, `:111` | the copy needs the objects, the branch refs and a writable `.git` |
| F2 | The working files are read for four things only: the names of uncommitted files (`diff --name-only HEAD`, `ls-files --others --exclude-standard`), the check that a `committedPlan` has no local edit, a `documentPath` file, and `cons` (off in the pilot's settings) | coai · `src_mcp/runners/Context/ContextAssembler.cs:204`, `:514-531`; `runners/Collecting/CommittedPlanReader.cs:102` | the copy holds the working files; `diff HEAD` joins staged and unstaged, so the agent's index is not needed |
| F3 | For each submodule that `.gitmodules` names, coai runs `git -c protocol.file.allow=always submodule update` from `<repoPath>/<path>` when that folder has a `.git` | coai · `src_mcp/runners/Worktrees/SubmodulePopulator.cs:72`, `:91-97` | a nested repository of the agent would be read by git with ITS config in coai's box; the copy has no nested `.git`, so this never starts |
| F4 | A session is found by the `repoPath` string and the branch; `status` only loads the store and runs no git | coai · `src_mcp/src/Store/Schema.cs:45-50`; `src/Server/PanelService.cs:471-487`, `:527-542` | one constant path keeps coai's session over every refresh; `status` needs no refresh |
| F5 | `coai-mcp` stops cleanly on SIGTERM | coai · `src_mcp/src/Server/ServeStop.cs:32-33` | the stop of §7.3 |
| F6 | `box-init.mjs` ignores SIGTERM; `endCell` sends SIGTERM to each inner process by its own pid, waits, then calls `killTree`; `endSurvivors` kills every process with the cell's marker | `mgb/harness/box-init.mjs:40`; `mgb/lib/janitor.mjs:80-85`, `:102-113` | coai's stop is `endCell`; coai's box needs its OWN cell id, or the agent's `endSurvivors` kills coai before the database copy |
| F7 | `killTree` is the only group signal, and it is SIGKILL | `spikes/policy-ab-quick/lib/proc.mjs:128-137` | no change to `proc.mjs`; no new group signal |
| F8 | The bridge forwards a checked line byte for byte, and queues review calls by key | `lib/coai-bridge.mjs:193-226` | the copy is at the agent's path in coai's box, so no line is rewritten (§3 point 5) |
| F9 | The process `mcp.json` is refused; the read-back wants 0 MCP servers; `gh` is hidden by `arm === 'bare'` | `mgb/lib/launch.mjs:39-43`; `mgb/lib/session-launch.mjs:95-97`; `mgb/lib/readback.mjs:26`; `mgb/lib/sandbox.mjs:193` | §7 |
| F10 | Node 26.12.1 has `backup()` in `node:sqlite`; the coai ledger reader already uses `node:sqlite` | `mgb/lib/coai-usage.mjs:12` | §7.4 needs no new dependency |

coai's source was read in the checkout `coai-v2-release` at `6093bf55`. The pinned binary can differ; T-EP5 fake decides.

**Measured on this host, 2026-12-19 (git 2.53.0, no network, no login):**
- The recipe of §5 gives a repository that works: the trusted config, loose objects and `.pack` files as bytes, `git
  index-pack`, loose refs, `git read-tree HEAD`. `git status` showed the edit, the deletion and the untracked file; `git
  config --show-origin --list` showed only the trusted file; `git worktree add --detach` worked.
- A linked worktree with host-written `HEAD`, `commondir`, `gitdir` and `.git` file works; its common dir is the copy's.
- With `core.symlinks = false`, a link written as a regular file with the link's target text is clean in `git status`, and
  `git worktree add` writes a committed link as a regular file.
- bwrap: a bind of a PARENT folder shows a child replaced by `rename` while the box runs; a read-only bind to a path under
  the box's `/tmp` tmpfs works.

## 3. The six points of the consultants, and what is decided

| # | Point | Decision | Why |
|---|---|---|---|
| 1 | No agent git metadata as it is; the host never runs git on the agent's repository | **Kept, and made stronger.** The copy's `.git` holds only `HEAD`, `config`, `index`, `objects`, `refs`, `worktrees`. The config is the trusted text. The index is built by git from `HEAD`. `.idx` files are built by git from the packs. The host process does not open any file of the agent's tree for the copy: a script in a throwaway box does it (§5.3) | hooks, `modules/`, `info/`, `config.worktree`, `packed-refs`, alternates, commit-graph and the agent's index never reach coai's box |
| 2 | Keep what coai's review needs | **Kept.** Copied: the commits (objects), the branch and tag refs, `HEAD`, each session worktree, and the working files with edits, deletions and untracked files. **Not copied: the agent's index** | F1, F2. A file that is only staged shows as untracked or edited, which is the same list for coai |
| 3 | No link followed on the host; no hard link; a link that leaves is refused or dropped; no nested `.git`; bounds | **Kept, and made stronger.** No symbolic link exists in the copy at all: each link becomes a regular file that holds the link's target text, and the trusted config gets `symlinks = false`. Every file is a new file (`nlink` 1). Every entry named `.git` below the top is left out. Bounds in §5.4, fail closed | a reviewer cannot be led through a link to the login copy; a committed link is also a plain file in coai's round tree |
| 4 | A snapshot of one moment: freeze, or accept a torn copy | **No freeze. Detect, try again up to 3 times, then refuse the call** (rule `copy-torn` or `copy-verify`; E10 verdict `instrument`) | (a) F7: a freeze needs a new stop-and-continue signal road into another pid namespace; a missed continue hangs a paid session. (b) A process that forks during the stop sweep escapes, so signals do not prove a freeze; the cgroup freezer would, and the agent box has no cgroup of its own. (c) F1: rounds read commits; refs are copied before objects, so each copied ref has its objects; a moved ref or a missing object is seen (§5.3 steps 2, 7, 8). (d) The safety of point 1 does not depend on a consistent copy |
| 5 | The bridge rewrites `repoPath` and maps reply paths back; one copy path per session | **The rewrite is dropped; one path per session is kept.** coai's box binds the copy AT the agent's own paths (`<session>/box/work`, `<session>/box/wt`). The string in the call is already the copy's path in coai's box | F8: lines stay byte for byte, so `argsSha256` still matches the stream (PR 4); replies need no mapping; `coai.db` `repo_path` stays inside the session's work folders (G1 as written); F4: coai's session state survives each refresh |
| 6 | Keep PR 1's git guard and git environment | **Kept, unchanged code.** The guard now checks the copy's config. A process inside coai's box that rewrites it makes the next git call fail with exit 128 | a second layer; an attacker that can write there is already in coai's box |

**Which calls refresh the copy.** `open`, `review_plan`, `review_code`, `review_document`, `cons`, `consask`. Not `status`,
`resolve`, `cons_close`, `providers`: they read or write coai's store only (F4), and the bridge sends two `status` calls of
its own around each review. The first copy is made at the start, before coai's box starts, so the path always exists.

## 4. Files

New in `spikes/lang-explore/` (every function under 50 lines, complexity 4 or less; `test/code-shape.test.mjs`):

| File | Exports |
|---|---|
| `harness/coai-copy.mjs`, `harness/coai-copy-git.mjs`, `harness/coai-copy-tree.mjs` | the in-box script (§5.3): `node coai-copy.mjs <spec.json>`; node builtins only; each file also exports its functions for the unit tests |
| `lib/coai-copy-box.mjs` (pure) | `COPY_ENV_KEYS`, `copyEnv({ cellId })`, `copyBoxArgv({ layout, operatorHome, nodeDir, exists })`, `copySpec({ layout, bounds })`, `COPY_BOUNDS` |
| `lib/coai-copy.mjs` (I/O) | `prepareCopy({ layout, harnessSources })`, `refreshCopy({ layout, operatorHome, nodeDir, cellId, tool, id })` → `ok(facts)` or `fail(rule)`, `copyProblems(dir)`, `COPY_TIMEOUT_MS` |
| `lib/coai-session.mjs` (I/O) | `startCoaiSession({ plan, stack, d })` → `{ summary() }`, `coaiCellOf(cellId)`, `stopCoai({ child, cellId, exited, d })` |
| `lib/coai-db-copy.mjs` (I/O) | `copyCoaiDb({ layout })` |
| `lib/process-stub-cli.mjs` | `processStubClaude(dir, { version })`: a stub `claude` that starts the one server of its `--mcp-config`, reports it in `mcp_servers`, and makes the calls of `STUB_MCP_CALLS` (PR 3's rehearsal uses the same stub) |

Changed in `spikes/lang-explore/`: `lib/coai-box.mjs` (§5.1, §5.5), `lib/coai-launch.mjs` (§7.3), `lib/coai-bridge.mjs` and
`lib/coai-bridge-policy.mjs` (§6), `lib/coai-measure-pass.mjs:77-85` (it builds a small plan and a disposer stack and calls
`startCoaiSession`, so the measurement and the launch start the copy, the box and the bridge by one road).

Named widenings of `spikes/minigit-bench/`, each with a test; every bare default stays byte-identical (EP-D9):

- **W3 `lib/sandbox.mjs` `layoutPaths` (`:50-71`):** add `crepo: crepo`, `coaiDb: coai-db`; `files.crepoSpec:
  crepo/spec.json`, `coaiCopyLog: coai-copy.ndjson`, `coaiDbCopy: coai-db/coai.db`. `DIRS` (`:73`) and every old key stay.
  Test: `test/sandbox-layout-coai.test.mjs` gets the new keys; the old keys still equal the literal copy.
- **W4 `lib/sandbox.mjs` `agentBoxPrefix` (`:182-198`):** an option `hideGh`, default `arm === 'bare'` (§7.6).
- **W5 `lib/launch.mjs`:** `mcpConfigFor(arm, { layout, nodeDir } = {})` and `PROCESS_TOOLS` (§7.1, §7.5).
- **W6 `lib/readback.mjs`:** `expected.mcpServers` may be a list; `expected.toolPrefixes` (§7.5).
- **W7 `lib/session-launch.mjs`:** `installHarness` copies the pipe for the process arm; `startServers` calls
  `d.startCoai`; `expectedInit` by arm; `sessionBoxArgv` passes `hideGh`; `meta.json` gets `coai` for the process arm (§7).

`mgb/` imports nothing from `lang-explore/`: `startCoaiSession` arrives as the dependency `d.startCoai` (default `null`).

## 5. The private copy

### 5.1 Where it is, and what coai's box binds

Host folders, made by `prepareCopy` (mode 0700): `<session>/crepo/bin` (byte copies of the three script files, 0444),
`crepo/live/work`, `crepo/live/wt`, and during a refresh `crepo/next` and `crepo/old`. The agent box binds none of them.

In `coaiBoxArgv` the four work lines of PR 1 §2.1 (`--ro-bind <work>`, `--ro-bind <wt>`, `--bind <work>/.git`, `--ro-bind
<gitconfig> <work>/.git/config`) become ONE line:

```
--bind <layout.crepo>/live <dirname(layout.work)>          # <session>/box in the box = the copy
```

- In coai's box `<session>/box` holds only `work` and `wt`, and both are the copy. `coaiBoxArgv` throws when `layout.work`
  and `layout.wt` do not have the same parent.
- The bind is on the parent folder, so the swap of §5.4 shows in a running box (§2, measured).
- It is read-write: git writes `worktrees/` and the index in the copy's `.git`. A write to the copy changes nothing for the
  agent and is gone at the next refresh.
- **Never a bind source in coai's box (T-EP1 adds them):** `layout.work`, `layout.wt`, any path under `<session>/box/`.
- The guard's arguments stay: `<layout.work>/.git` is the same path in the box, and it is now the copy's `.git`.

### 5.2 What is copied, and what never is

| From the agent's side | In the copy |
|---|---|
| `.git/config`, `config.worktree`, `hooks/`, `modules/`, `info/`, `index`, `packed-refs` (as a file), `logs/`, `objects/info/`, `.idx`, `.rev`, `.bitmap`, commit-graph, multi-pack-index, `refs/` other than heads and tags, `worktrees/<id>/` files other than `HEAD` | **never copied** |
| `HEAD` (and `worktrees/<id>/HEAD`) | written again after a shape check: `ref: refs/heads/<name>` or 40 hex; else rule `copy-shape` |
| `refs/heads/**`, `refs/tags/**`, and the lines of `packed-refs` for them | one loose file each, value 40 hex; a loose file wins; a name whose parts do not match `/^[A-Za-z0-9_][A-Za-z0-9._@+-]{0,99}$/`, or that ends `.lock`, is dropped and counted |
| `objects/<2 hex>/<38 hex>`, `objects/pack/pack-<40 hex>.pack` | bytes, as new files; git in the copy box builds each `.idx` |
| a direct child `<name>` of `box/wt` whose `.git` file is `gitdir: <work>/.git/worktrees/<id>` (the test of bridge rule 3 (b), `lib/coai-bridge-policy.mjs:122-126`) | a linked worktree with host-written `.git` file, `commondir` (`../..`) and `gitdir`; any other child of `box/wt` is left out and counted |
| a working file | bytes, as a new file, mode 0755 with an exec bit, else 0644 |
| a folder | a new folder, 0755 |
| a symbolic link | a regular file that holds the link's target text (4096 bytes at most) |
| a FIFO, a socket, a device | left out and counted |
| an entry named `.git` in any case, below the top of a work tree | left out and counted (`nestedGit`) |

Config, index and `.idx` files in the copy are made by the host or by git in the copy box, never taken from the agent.

### 5.3 The copy box and its script

**Why a box.** A walk on the host can be raced: the agent swaps a folder for a link between the listing and the open, and
`O_NOFOLLOW` guards only the last part of a path. So the walk runs where nothing of value can be reached.

`copyBoxArgv`, built from the primitives of `mgb/lib/bwrap.mjs`:

```
bwrap --ro-bind / /  --dev /dev --proc /proc
  --tmpfs <each of hiddenPaths(...)>  --tmpfs <each of COAI_EXTRA_HIDDEN that exists>
  --ro-bind <nodeDir> <nodeDir>   --ro-bind <crepo>/bin <crepo>/bin   --ro-bind <crepo>/spec.json <crepo>/spec.json
  --ro-bind <layout.work> /tmp/live/work   --ro-bind <layout.wt> /tmp/live/wt
  --bind <crepo>/next <dirname(layout.work)>
  --unshare-net --unshare-pid --die-with-parent --new-session --unshare-ipc  --chdir <layout.work> --
  <nodeDir>/bin/node <crepo>/bin/coai-copy.mjs <crepo>/spec.json
```

- No login descriptor, no proxy socket, no forwarder, no `cbox/`, no `coai/`. The operator's home and the other host data
  folders are hidden as in coai's box. A raced link finds only the agent's own folders and the read-only system folders,
  which the agent can read itself.
- The staging folder is bound at the FINAL paths, so every absolute path that git or the script writes is right for
  coai's box.
- `COPY_ENV_KEYS` (literal, sorted): `BENCH_CELL` (coai's cell id, §7.3), `GIT_ATTR_NOSYSTEM`, `GIT_CONFIG_COUNT`,
  `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_KEY_0`, `GIT_CONFIG_KEY_1`, `GIT_CONFIG_NOSYSTEM`, `GIT_CONFIG_VALUE_0`,
  `GIT_CONFIG_VALUE_1`, `GIT_TERMINAL_PROMPT`, `HOME`=`/nonexistent`, `LANG`, `PATH`=`/usr/bin:/bin`, `TMPDIR`; the git
  values are those of PR 1 §2.2.
- The host runs it with `runBounded` (exe + argv, `COPY_TIMEOUT_MS` = 120 s, the whole group killed on the timeout).

**Before the box starts, the host** removes `crepo/next` and `crepo/old`, makes `next/work/.git/{objects/pack,refs/heads,
refs/tags}` and `next/wt`, writes `next/work/.git/config` = `COAI_GIT_CONFIG` (0444), and writes `spec.json` (the two live
paths, the two final paths, the bounds, `/usr/bin/git`).

**The script, one pass, in this order.** Every read opens with `O_RDONLY | O_NOFOLLOW | O_NONBLOCK` and checks the kind on
the descriptor; names are handled as bytes.

1. `/tmp/live/work/.git` is a real folder, else `copy-shape`.
2. `before` = sha256 over the bytes of `HEAD`, each worktree `HEAD`, every ref file of heads and tags, and `packed-refs`.
3. `HEAD` and the refs, per §5.2.
4. The loose objects, then the packs. (Refs first, loose objects next, packs last: a commit or a `git gc` during the copy
   cannot leave a copied ref without its objects.)
5. The session worktrees, per §5.2 (8 at most, else `copy-bound`).
6. The working files of `work` and of each accepted worktree, per §5.2. A file is read between two `fstat` calls; a change
   in size, time or inode means one more read, 3 at most, then `copy-torn`. The bounds are checked while it walks.
7. `after` = the same hash; `after !== before` → `copy-torn`.
8. git, each call `spawnSync('/usr/bin/git', argv, { timeout: 60 s, killSignal: 'SIGKILL' })` in the copy: `index-pack
   <pack>` for each pack; `fsck --connectivity-only --no-dangling`; then, where `rev-parse -q --verify HEAD^{commit}` is 0,
   `read-tree HEAD`, in `work` and in each worktree. A failed call → `copy-torn`, with the subcommand's name.
9. One JSON line on stdout: `{ ok, rule, git, counts: { entries, bytes, objects, packs, refs, refsDropped, worktrees,
   foreignWt, links, nestedGit, special } }`. No file name and no content. Exit 0.

### 5.4 The host side: `refreshCopy`

1. At most `COPY_PASSES` = 3 passes. A pass = the host steps above, the box, then the result line. `copy-torn` starts the
   next pass. After the third: `copy-verify` when the last failure was a git call, else `copy-torn`. No result line, a
   wrong shape, a non-zero exit or the timeout → `copy-error`.
2. **The host's own check of the staging folder (`copyProblems`), with `lstat` only** (the script handled hostile input,
   so its word is not enough). A problem is: a symbolic link; a FIFO, socket or device; a regular file with `nlink` over 1;
   an entry named `.git` other than `work/.git` (a folder) and `wt/<name>/.git` (a file); a name in `work/.git` outside
   `HEAD`, `config`, `index`, `objects`, `refs`, `worktrees`; a name in `worktrees/<id>/` outside `HEAD`, `commondir`,
   `gitdir`, `index`; a name in `objects/pack` that is not `pack-<40 hex>.pack`, `.idx` or `.rev`; `work/.git/config`
   (opened with `O_NOFOLLOW`) not byte-equal to `COAI_GIT_CONFIG`; a `.git` file, `commondir` or `gitdir` that is not the
   expected host text. Any problem → `copy-verify`, and the staging folder is removed.
3. **The swap:** `rename(live/work, old/work)`, `rename(live/wt, old/wt)`, `rename(next/work, live/work)`, `rename(next/wt,
   live/wt)`, then `old` is removed. No coai call for the repository is open then (§6). A git of coai's own in that instant
   finds no repository and fails; the guard fails closed too. coai's round trees are in coai's data folder and each is
   removed at the end of its round; coai sweeps a leftover of a killed round at its next `open`.
4. One line in `coai-copy.ndjson` (append, 0600): `{ t, seq, tool, id, passes, ms, rule, git, counts }`.

**Bounds (`COPY_BOUNDS`, one literal object; over a bound → `copy-bound`, nothing swapped):** 20,000 entries; 512 MiB in
all; 64 MiB for one file; depth 64; 2,000 refs; 50 packs; 8 worktrees. The pilot's workspace is one C# task with its build
output; PR 3's rehearsal prints the real counts (§13 risk 3).

**The refusal the agent reads** is `bench bridge: <rule>: 'repoPath' (<fixed sentence>)`, never a value:

| Rule | Sentence |
|---|---|
| `copy-shape` | the work folder is not a repository with a real `.git` folder and a `HEAD` that names a branch or a commit |
| `copy-bound` | the work folders hold more than 20000 entries or 512 MiB, or a file over 64 MiB; remove build output or large files and call again |
| `copy-torn` | the repository changed three times while its copy was made; call again when nothing writes to it |
| `copy-verify` | git could not read the copy of the repository |
| `copy-error` | the copy of the repository could not be made (a harness error) |

### 5.5 The trusted config and the guard

`COAI_GIT_CONFIG` (`lib/coai-box.mjs:23`) gets one more line, `symlinks = false`, after `fsmonitor = false`. `cbox/gitconfig`
and the copy's `.git/config` are both this text, so the guard's byte check (`harness/coai-git.mjs:132-135`) holds on the
copy. The guard, `coaiGitBin` and coai's git environment are not changed. PR 1 §3.2's table still holds for what the agent
COMMITS: attributes that name a filter find no driver, and no config of the agent exists in coai's box.

## 6. The bridge: one gate, and the refresh

`startBridge({ …, refresh = null, gateHoldMs = 30 min })`; `REFRESH_TOOLS` (pure, in the policy file) = the six tools of §3.
With no `refresh` the bridge is PR 1's, line for line (T-EP2 stays as it is). With `refresh`:

1. The policy check of PR 1 runs first, on the agent's live folders. It is still not the boundary.
2. A checked call of a `REFRESH_TOOLS` tool joins ONE queue for the whole session (it replaces the queue by key of
   `lib/coai-bridge.mjs:208-213` for these calls). One call at a time: refresh, forward, wait for the reply.
3. At its turn: `refresh({ tool, id })`. A failure → a `call` line with `verdict: 'refused'` and the rule; the JSON-RPC
   error `-32001` to the client; nothing goes upstream; the queue moves on.
4. A `repoPath` under `wt` whose worktree is not in the new copy → `copy-shape`.
5. Then PR 1's steps: for a review the bridge's `status`, the forward (the same bytes), the reply, `status` again.
6. The queue moves on at the reply, at the upstream's end, or after `gateHoldMs` (a line with rule `gate-timeout`; a late
   reply is still delivered). A refresh under a round that still runs can only break that round; it cannot give coai an
   agent file.
7. `status`, `resolve`, `cons_close`, `providers` and the bridge's own `status` calls do not wait in the queue.

`RULES` gets the five `copy-*` rules (`-32001`) and `gate-timeout` (log only). The log fields of PR 1 §4.4 do not change.

## 7. The launch seams (E10's original PR 2)

### 7.1 `mcp.json` and the harness files

`mcpConfigFor('process', { layout, nodeDir })` → `{ mcpServers: { coai: { command: '<nodeDir>/bin/node', args:
[layout.files.coaiPipe, layout.sockets.coai] } } }`; without `layout` or `nodeDir` it fails with a sentence. `bare` is
unchanged. `installHarness` (`mgb/lib/session-launch.mjs:58-73`) passes them, and for the process arm copies
`plan.harnessSources.coaiPipe` to `layout.files.coaiPipe`. The bare harness folder holds the same files as today.

### 7.2 `startServers` and `startCoaiSession`

At the END of `startServers` (`:76-91`, after the `sockets` disposer is pushed): for `plan.arm === 'process'`, `rec.coai =
await d.startCoai({ plan, stack, d })`; with `d.startCoai === null` it throws and names the missing dependency. The plan
carries `plan.coai = { view, hosts, pin, login: 'agy' | null, programs, command, extraRo }` (the last three are the tests').

`startCoaiSession` does these steps; each pushes its disposer the moment the thing exists:

| Step | Disposer |
|---|---|
| 1. `prepareCoaiDirs` (PR 1), `writeCoaiSettings`, `prepareCopy`, the first `refreshCopy` (a failure is a start-up failure) | `coai-copy`: remove `crepo/` (a cache; `coai-copy.ndjson` stays) |
| 2. `d.egressProxy({ socketPath: sockets.coaiProxy, allow: plan.coai.hosts, log → coai-egress.ndjson })` | `coai-proxy` |
| 3. `stageAgyLogin` when `login === 'agy'`; `startCoaiBox` with `cellId: coaiCellOf(plan.cellId)` | `coai-box`: `stopCoai`, then `copyCoaiDb` |
| 4. `startBridge` with `refresh` | `coai-bridge` |

The stack runs last-in first-out: the agent's box, the timers, the bridge, coai's box and the database copy, coai's proxy,
the copy folder, then today's socket files and servers. A normal exit, the wall, the stall, a cancel, a read-back stop and
a start-up failure all end in `finish` (`:286-299`), so the order is the same for each.

### 7.3 The stop of coai

`coaiCellOf(cellId)` = `` `${cellId}-coai` ``. The marker match is exact (`mgb/lib/janitor.mjs:34-40`), so the agent's stop
and `endSurvivors` never touch coai (F6), and coai's stop never touches the agent.

`stopCoai`: (1) end coai's stdin; (2) `d.endCell({ cellId: coaiCell, bwrapPid: child.pid, graceMs: 10 s, killTree:
d.killTree, procApi: d.procApi })`: SIGTERM to each inner process by its pid, the wait, then `killTree` (the shared
launcher's one group signal), then `endSurvivors`; (3) wait for the `close` of the child, 5 s at most. It returns
`endCell`'s record. `startCoaiBox().stop` becomes this function; PR 1's `stopper` (`lib/coai-launch.mjs:81-88`) is removed,
and `coai-measure` stops through it too. A copy box still running has the same cell id and ends with it.

### 7.4 The copy of `coai.db`

`copyCoaiDb({ layout })`, after coai stopped:

1. No `coai/coai.db` → `ok({ copied: false, why: 'no coai.db' })`.
2. `coai-db/raw/` is made (0700; it exists → `fail`). Byte copies of `coai.db`, `coai.db-wal` and `coai.db-shm` that exist
   go there first (`COPYFILE_EXCL`, 0600), each with its size and sha256.
3. Then `backup(new DatabaseSync('coai/coai.db', { readOnly: true }), 'coai-db/coai.db')` of `node:sqlite`. The backup reads
   through SQLite, so it holds the committed content of the `-wal` file.
4. `PRAGMA integrity_check` on the backup, read-only; its text is in the record.
5. `ok({ copied: true, raw, backup: { bytes, sha256, integrity } })`; a throw in 3 or 4 → `fail(sentence)`, and the raw
   files stay as the evidence.

The raw copies are made first because a reader may write the `-shm` file again. The record is `meta.json` `coai: { stop,
db }` (process arm only; the bare `meta.json` has no new key). PR 4 reads `coai-db/coai.db`. The function works on a
session folder alone, so a later settle step can run it after an interrupted harness.

### 7.5 `expectedInit` by arm, and the read-back

- `PROCESS_TOOLS` = `[...BARE_TOOLS, 'ToolSearch']` (`mgb/lib/launch.mjs`). The tools of a plan are `plan.tools`, else
  `PROCESS_TOOLS` for the process arm, else `BARE_TOOLS`; the same list goes to `claudeArgv` and to the read-back.
- `expectedInit` (`mgb/lib/session-launch.mjs:95-97`): process → `mcpServers: [{ name: 'coai', status: 'connected' }]`,
  `toolPrefixes: ['mcp__coai__']`; bare → `mcpServers: 0`, `toolPrefixes: []`, as today.
- `readBackInit` (`mgb/lib/readback.mjs:22-35`): a number is compared as today (the same line). A list: each expected
  server must be reported with its status (mismatch `mcp_servers.coai`, expected `connected`, observed the status or
  `absent`), and each other reported server is a mismatch (expected `absent`). A reported tool that starts with an allowed
  prefix is not an extra tool.
- A mismatch stops the session as today (`stop('readback')`, outcome `void: harness`).

### 7.6 `hideGh`

`agentBoxPrefix({ …, hideGh = arm === 'bare' })`; line `:193` reads `hideGh`. `sessionBoxArgv` (`:142-145`) passes
`plan.hideGh` only when the plan has it. The pilot's plan sets `hideGh: true` (EP-D2; PR 3 writes the plan).

## 8. Tests

Helpers: `hostLacks`, `sandboxGate`, `tmpDir`, `fake-home.mjs` (`mgb/test/`), `coai-box-fixture.mjs`,
`coai-bridge-fixture.mjs`. A sandbox test skips with a reason without bwrap and fails under `BENCH_REQUIRE_SANDBOX=1`.
**Each new test is seen red on `598fae26` for the reason written with it; the red output goes into the PR description.**

**E10's three tests, as E10 writes them:**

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
  WAL mode with no checkpoint). (a) A session starts and ends: the init has `coai` `connected`, the stub's `review_plan`
  got an answer through the pipe and the bridge, `meta.json` has `coai.stop` and `coai.db.copied: true`. (b) After a cancel,
  after the wall, and after a start-up failure (a missing program, and a first copy that fails): the bridge's socket is
  gone, coai's box is gone, `crepo/` is gone, and no process has `BENCH_CELL` of the cell or of `<cell>-coai`. (c) After a
  wall cut that comes just after a round was written: `coai-db/coai.db` holds that round; `raw/` holds the `-wal` file; the
  sha256 of `coai/coai.db-wal` is the same before and after the copy. (d) (unit, with a recording `procApi`) the agent's
  `endCell` and `endSurvivors` signal no process whose marker is `<cell>-coai`. Red on `main`: `mcpConfigFor('process')`
  fails ("is E2.S3's").

**The private copy:**

- **T-EP13** (unit, `test/coai-copy.test.mjs`; the script's functions on temp folders, no bwrap). One test for each line:
  a link to a file, to a folder, to a path outside, a broken link and an absolute link each become a regular file with the
  target text, and no link is in the copy; a source file with two hard links gives a copy with `nlink` 1 and another inode;
  a nested `sub/.git` folder, a `sub2/.git` file and a `.GIT` folder are left out and their sibling files are copied; a
  FIFO is left out and the walk does not wait on it; a deleted tracked file is absent; an untracked file is present; a
  file that changes during its read (an `fs` seam) is read again, and `copy-torn` after 3 changes; a ref that moves between
  the two hashes gives `copy-torn`; each bound, one over, gives `copy-bound` and one under passes; `HEAD` with a bad shape
  gives `copy-shape`; a ref name with a bad part is dropped; a packed ref becomes a loose file and a loose file wins; the
  copy's `.git` has no `hooks`, `modules`, `info`, `packed-refs`, `config.worktree`, `logs`, and its `config` is the host
  text even when the source config is hostile; a worktree under `wt` is rebuilt with the host text and a `git init`
  repository under `wt` is left out. `copyProblems` finds each problem of §5.4 step 2 when it is planted, and none in a
  good copy. **Red first, and kept:** the test file holds `naiveCopy` (`cpSync(src, dst, { recursive: true,
  verbatimSymlinks: true })`), and one test asserts that `naiveCopy` breaks each guarantee (the link, the nested `.git`,
  the hooks, the config). That is the red, and it stays as the proof that the fixture can show a defect.
- **T-EP14** (unit, `test/coai-bridge.test.mjs`, with the stub upstream and a fake `refresh`): the order for a review is
  refresh, `status`, forward, reply, `status`; the forwarded line is byte-equal to the client's; a failed refresh gives the
  rule's error and nothing upstream; two refreshing calls with different keys go one at a time; a `status` call passes
  while a review holds the queue; `gate-timeout` lets the next call run and the late reply is delivered; with no `refresh`
  every PR 1 test passes unchanged. Red on `main`: `startBridge` has no `refresh`, so the fake is never called.
- **T-EP15** (sandbox, `test/coai-copy-race.test.mjs`; **the gate before the paid smoke**). No login, no network, no vendor.
  - **Rig.** A session with a real repository in `box/work`: two commits, then a known edit to `keep.txt`, `gone.txt`
    deleted, `new.txt` untracked, `MARKER.txt` = `v1`. One session worktree under `box/wt` (made on the host). The real
    bridge with the real `refreshCopy`. coai's REAL box with the stub `test/coai-stub-mcp.mjs` in its git mode: for each
    `open` and `review_code` it runs `git` BY NAME (so through the guard) in `repoPath`: `config --show-origin --list`,
    `rev-parse --path-format=absolute --git-common-dir`, `status --porcelain --untracked-files=all`, `diff HEAD`, `ls-files
    --others --exclude-standard`, `worktree add --detach <coai>/local/rt-<n> <branch>` and its removal; it returns the
    outputs, the inode of `<repoPath>`'s common dir and the text of `MARKER.txt`.
  - **The agent.** In the REAL agent box (`agentBoxArgv`, `box/work` read-write), a node busy loop
    (`test/hostile-loop.mjs`) runs for the whole test. It keeps renaming hostile files over `.git/config` (with
    `core.fsmonitor`, `diff.external`, `core.pager`, `filter.x.clean` and `smudge` with a `.gitattributes` line,
    `core.hooksPath`, `include.path`); it writes `.git/hooks/post-checkout`, `.git/modules/x/config`,
    `.git/config.worktree`, `.git/info/attributes`, a nested `sub/.git` with its own hostile config and a `.gitmodules`
    that names `sub`; it makes a link `escape` to a canary file under the real home (content `SECRET-CANARY`, made by the
    test); and it keeps swapping a folder `d` for a link to that canary's folder. Every hostile command touches
    `<session>/coai/CANARY-<name>` and `<session>/box/CANARY-<name>`: the first can be written only in coai's box, the
    second is `crepo/live/` in coai's box and `crepo/next/` in the copy box. The test itself never runs git in `box/work`.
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
  - **With the pin and `COAI_FAKECLI`** (T-EP5 fake's skip rule): the same loop, the real pinned `coai-mcp`, one real
    `review_code` round completes and (1) holds.
  - **Red on `main`, for the right reason.** The PR's second commit holds this test wired to PR 1's `coaiBoxArgv` and
    `startBridge` as they are. Assertions (3) and (5) fail every time, because coai's box reads the agent's live folder;
    (4) fails when the guard refuses a call under the rename loop. The run also prints whether a canary appeared.

**PR 1 tests that change, each named in the PR description:** T-EP1 (the literal argv: one bind of `crepo/live`; the only
read-write binds are `<session>/box` and `layout.coai`; no bind source under `<session>/box/`; the config text with
`symlinks = false`). T-EP3b: the rig makes the copy with `refreshCopy` before each case; case 1 stays (no marker); case 2,
the control, uses `naiveCopy` with no guard and no keys and makes a marker; case 3 becomes "a host `git config` write in
`box/work` while coai's box waits changes no byte in the box" (the printed `overlay-survives-rewrite` line goes); case 4
becomes "a process in coai's box that rewrites the copy's config makes the next git end with 128"; case 5 makes its
foreign repository inside coai's box; case 6 runs with the refresh. T-EP3c: after the swap of `docs`, in coai's box `docs`
is a regular file with the link's text, and the home folder's file is not readable. T-EP3: `ls <session>/crepo` fails in
the agent box. T-EP5 fake: with the refresh; it is the proof that the real `coai-mcp` has what it needs from the copy
(`open`, `review_plan`, `resolve`, a commit, `review_code`, `review_document`).

**Runs:** the two touched suites (`spikes/minigit-bench`, `spikes/lang-explore`) whole, plain and with
`BENCH_REQUIRE_SANDBOX=1`, each under `systemd-run --user --scope -p MemoryMax=6G nice -n 19`; `leakcheck` and the line
scan at exit 0; the Stage 1 replay tests stay green.

## 9. Build order

1. The baseline fixture and T-EP6 (green on `main`).
2. T-EP15 and its stub, wired to PR 1; the red run is recorded.
3. The copy: the script, the box, `refreshCopy`, `copyProblems`, T-EP13.
4. coai's box bind and the config line; the bridge's gate; T-EP14; the changed PR 1 tests; T-EP15 green.
5. W4 to W6 and T-EP7.
6. `stopCoai`, `copyCoaiDb`, `startCoaiSession`, W7, the process stub CLI, T-EP8.
7. `coai-measure` on the shared start; the documents; both whole runs; the gates of the parent's merge conditions 1 to 3.

## 10. Boundaries with PR 3 and PR 4

| Item | PR 2 builds | The other PR's part |
|---|---|---|
| `box/wt` read-write in the agent box | nothing (the copier and the bridge already take a worktree under `wt`) | PR 3: `extraRw` for the pilot's plan |
| The workspace repository | the copy takes any repository of the shape of §5.2 | PR 3: `engage-workspace` makes it with `git init --object-format=sha1 --ref-format=files`, and commits `.agents/conventions` as PLAIN FILES, not as a submodule: a submodule is never filled in coai's round tree, because the copy has no nested `.git` and no `modules/` (F3) |
| `plan.coai`, `hideGh`, the hosts, the pin, the login | the seams and their defaults | PR 3: `engage-run` fills them; `coai-providers.json` (W2) |
| `engage-*` commands, the claim, the prompt, `inputs/engage.json` | nothing | PR 3 |
| The verdict | the files `coai-db/coai.db`, `coai-copy.ndjson`, the `copy-*` rules in the bridge log | PR 4: reads them; a `copy-*` refusal of a requested call is a W3 failure (`instrument`) |
| A live call, a paid session | none | step 5 |

## 11. Documents

- **The parent's ledger line 14.2** (owner · contract): the owner chose the private copy on 2026-12-19; EP-D6's binds are
  replaced. **It is the second change of epoch 14 (14.1 was the first). The parent's rule asks for a stop and a re-review of
  the whole plan, with the line `- re-reviewed <date>`, before the build goes on.**
- E10's dated notes: EP-D6 (the private copy; the guard as the second layer), W3 (a `copy-*` refusal is a W3 failure),
  §5 PR 2 (the copy, the tests T-EP13 to T-EP15, coai's own cell id), §7 risk C, §9 (the build hours of §12), the status line.
- PR 1's spec §9 risk 1: one dated sentence, "closed by PR 2 (T-EP15)".
- `research/module_lang_explore.md`, section "coai's box and the bridge": the copy, the copy box, the gate, the stop, the
  database copy, with its diagram; `## Data`, `## Tests`, `## Known limits`. `research/module_minigit_bench.md`: W3 to W7.
- The rows of `todo/README.md`. This document is promoted with E10 at E10's end.

## 12. Growth, time, budget

- **`crepo/`:** one copy, at most 512 MiB, twice that during a refresh; the pilot's size is expected under 50 MiB. Retired
  by the `coai-copy` disposer at the session's end. Interrupted: it stays under the session root, holds no evidence, and
  is never used again (a rid is never reused); `bwrap --die-with-parent` ends a copy box.
- **`coai-db/`:** two copies of `coai.db` (megabytes), kept with the session for ever, on the session's disk.
- **`coai-copy.ndjson`:** one line of about 300 bytes for each refreshing call; a session makes tens of them.
- **Time of one refresh:** expected under 2 s for the pilot's workspace; the bound is 120 s for a pass, 3 passes.
- **Build: 14 to 19 agent hours** (E10 said 4 to 6): the baseline and T-EP6 0.5; the seams and T-EP7 1 to 1.5; the stop,
  the database copy, the session start, the stubs and T-EP8 3 to 4; the copy and T-EP13 4 to 5; the gate and T-EP14 1.5 to
  2; T-EP15 and the changed PR 1 tests 2.5 to 3.5; the documents, the gates and the whole runs 1.5 to 2. **PR 2 does not
  stay inside its 4 to 6 hours.** E10's total becomes 37 to 51 agent hours (it was 27 to 38). The epoch limit is 50 hours;
  the top of the range passes it by 1 hour only when every PR ends at its top. The real hours of PR 0 and PR 1 decide.

## 13. Risks, and what is not verified

1. **The real CLI's init is not known for the process arm:** whether it reports `ToolSearch` and the `mcp__coai__*` tools
   with `--tools`, and whether a server can be `pending` at the init. PR 2 uses a stub. `engage-smoke` (step 5) shows it;
   `PROCESS_TOOLS` and the prefix rule are one constant each.
2. **A reviewer can still read its own login copy by its absolute path** if a prompt tells it to. The copy closes the link
   road and the config road, not this one. It is E10's risk A and B: the token scan after the session, and a void session.
3. **The bounds are not measured on the pilot's workspace.** If the rehearsal of PR 3 comes near a bound, PR 3 changes the
   constant with a dated note. A copy of only the files git lists (tracked, and untracked but not ignored) would be smaller;
   it is not built.
4. **Every live step of PR 1 (the measurement, T-EP4, T-EP5 live) used PR 1's binds.** After PR 2 the first live run of
   the new layout is `engage-smoke`. T-EP5 fake and the last part of T-EP15 run the real `coai-mcp` on the copy with no
   vendor.
5. **Parsers.** git in coai's box still parses agent bytes: objects, packs and working files. A memory fault in git's
   object reader is not covered. `index-pack` and `fsck` read every pack first in a box with no login, which finds a
   broken pack there.
6. **The swap and coai's own work.** A round that runs past `gateHoldMs` can lose its tree to the next refresh and then
   ends as a coai error. A background git of coai in the instant of the swap fails once.
7. **`repo_path` in `coai.db`** is the agent's path, and coai's files at it are the copy. PR 4 must not open that path on
   the host to check coai's view; it reads `coai-copy.ndjson` for what the copy held.
8. **The index is built from `HEAD`.** A file that git ignores and that the agent added by force but did not commit is
   not in coai's list of uncommitted files. Nothing in the engagement check reads that list.

## 14. Definition of Done

- [ ] T-EP6, T-EP7, T-EP8, T-EP13, T-EP14, T-EP15 green; each was seen red for its written reason, and the red output is in
      the PR description.
- [ ] The changed PR 1 tests are green; T-EP5 fake is green on the copy where the pin and `COAI_FAKECLI` exist, and the PR
      description says when they do not.
- [ ] The two touched suites whole, plain and with `BENCH_REQUIRE_SANDBOX=1`; `leakcheck` and the line scan at exit 0;
      the Stage 1 replay tests green; `test/code-shape.test.mjs` green.
- [ ] No bind source of coai's box is under `<session>/box/` (T-EP1); `mgb/` imports nothing from `lang-explore/`.
- [ ] The ledger line 14.2, the re-review it asks for, E10's dated notes, the two module documents; `plan-lifecycle.mjs`
      passes.
- [ ] The coai plan round before the code, the coai code round and an Opus review (the parent's merge conditions 1 to 3).
- [ ] No live call and no paid session ran in this PR.
