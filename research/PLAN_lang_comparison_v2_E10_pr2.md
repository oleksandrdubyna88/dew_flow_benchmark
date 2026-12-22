# PLAN — language comparison v2, E10 PR 2: the launch seams for the process arm, and a private copy of the repository for coai

> Status: **IMPLEMENTED, 2026-12-20.** Implemented by #306 (101fb0d1): the private copy of the repository for coai, the bridge's gate and refresh, and the process arm's launch seams, with the gate test T-EP15. Deviation: the spec's "Change, 2026-12-19" paragraph below records the coai code gate's fix round. The paid smoke that T-EP15 was the gate for is cancelled (entry 15.1). Before: **plan only, nothing implemented yet, 2026-12-19; the coai plan gate passed (round 2 `proceed`).** Scope: the implementation spec of PR 2 of
> [PLAN_lang_comparison_v2_E10_engage.md](PLAN_lang_comparison_v2_E10_engage.md) (written by Fable; security judgement).

> **Change, 2026-12-19, after the coai code gate (fix round; the text below is changed only here):** §6 point 6: after `gateHoldMs` the gate is NOT released (a `gate-timeout` log line only; it is released by the upstream reply or the upstream's end, and the session wall bounds a hung coai); §5.4 step 4: the swap does not empty `old/`, the next refresh's staging does (so a `resolve`, `status` or `cons_close` that started before the swap keeps its tree); §5.4 step 3: the host check is an allow-list (under `objects` only loose objects and pack files, under `refs` only `heads` and `tags` with 41-byte refs, a worktree id must start with a letter, a digit or `_`, every `wt` folder belongs to a listed worktree); §2.2 and §5.3: `safe.bareRepository=explicit` is a third git config key (22 keys in coai's environment, 16 in the copy box's); §5.4: a `copy-bound` result names its bound (`bound`) and the refusal states that limit and a remedy that fits it; `COPY_BOUNDS` gains `objectBytes`, `refDepth`, `refEntries` and `gitTimeoutMs`.

Parent stories document: E10 (§4 EP-D6, EP-D9, EP-D12; §5 PR 2). Base: [PLAN_lang_comparison_v2_E10_pr1.md](PLAN_lang_comparison_v2_E10_pr1.md)
(merged, #305), its §3, §4 and §9 risk 1. All `file:line` references are at `origin/main` `598fae26`. Paths with no folder
are in `spikes/lang-explore/`; `mgb/` means `spikes/minigit-bench/`. The test list is one part of this spec, in its own
file: [PLAN_lang_comparison_v2_E10_pr2_tests.md](PLAN_lang_comparison_v2_E10_pr2_tests.md).

## 1. The goal, before any solution

**The symptom.** In PR 1, coai's box binds the agent's live work folder and its live `.git` (`lib/coai-box.mjs:54-60`). The
agent has Bash. It can replace `.git/config` between the byte check of the git guard and git's own read
(`harness/coai-git.mjs:4`, `:97-105`). A hostile config (a diff driver, a filter, a pager, `core.fsmonitor`) then runs a
program in coai's box. The agy login copy is in that box. PR 1 §9 risk 1 is a
STOP before any agent session.

**The owner's decision (2026-12-19): option B, a private copy.** Before each coai call that reads the repository, the host
side makes a private repository that the agent cannot reach. coai works only on that copy, never on the
agent's live folders. Both consultants chose B.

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
- `ctime` (ext4 and tmpfs, kernel 6.18): a file written again at once has a new `ctimeNs`; `utimes` that puts `mtime` back
  changes `ctimeNs` again; 2,000 rewrites with a stat between them gave no equal pair.
- A pack of 0.3 MiB can hold a 300 MiB file. `index-pack` on it under `prlimit --as` of 100 MiB ends with 128 and `Out of
  memory`; under 1 GiB it passes with 311 MB; under a small `--fsize` it ends by `SIGXFSZ`. Ten tree objects can name 10^8
  files.

## 3. The six points of the consultants, and what is decided

| # | Point | Decision | Why |
|---|---|---|---|
| 1 | No agent git metadata as it is; the host never runs git on the agent's repository | **Kept, and made stronger.** The copy's `.git` holds only `HEAD`, `config`, `index`, `objects`, `refs`, `worktrees`. The config is the trusted text. The index is built by git from `HEAD`. `.idx` files are built by git from the packs. The host process does not open any file of the agent's tree for the copy: a script in a throwaway box does it (§5.3) | hooks, `modules/`, `info/`, `config.worktree`, `packed-refs`, alternates, commit-graph and the agent's index never reach coai's box |
| 2 | Keep what coai's review needs | **Kept.** Copied: the commits (objects), the branch and tag refs, `HEAD`, each session worktree, and the working files with edits, deletions and untracked files. **Not copied: the agent's index** | F1, F2. A file that is only staged shows as untracked or edited, which is the same list for coai |
| 3 | No link followed on the host; no hard link; a link that leaves is refused or dropped; no nested `.git`; bounds | **Kept, and made stronger.** No symbolic link exists in the copy at all: each link becomes a regular file that holds the link's target text, and the trusted config gets `symlinks = false`. Every file is a new file (`nlink` 1). Every entry named `.git` below the top is left out. Bounds on the source AND on what git makes from it (§5.3, §5.4), fail closed | a reviewer cannot be led through a link to the login copy; a committed link is also a plain file in coai's round tree |
| 4 | A snapshot of one moment: freeze, or accept a torn copy | **No freeze. Detect, try again up to 3 times, then refuse the call** (rule `copy-torn` or `copy-verify`; E10 verdict `instrument`) | (a) F7: a freeze needs a new stop-and-continue signal road into another pid namespace; a missed continue hangs a paid session. (b) A process that forks during the stop sweep escapes, so signals do not prove a freeze; the cgroup freezer would, and the agent box has no cgroup of its own. (c) The detection is whole: a second walk shows a change to any working entry after its read, the refs hash shows a moved ref, and `fsck` shows a missing object (§5.3 steps 2 and 6 to 9), so a good pass IS the tree of one moment. (d) The safety of point 1 does not depend on a consistent copy |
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
| `lib/coai-copy.mjs`, `lib/coai-copy-swap.mjs` (I/O) | `prepareCopy({ layout, harnessSources })`, `refreshCopy({ layout, operatorHome, nodeDir, cellId, tool, id, signal })` → `ok(facts)` or `fail(rule)`, `copyProblems(dir)`, `COPY_TIMEOUT_MS`; `swapCopy`, `recoverSwap` |
| `lib/coai-session.mjs` (I/O) | `startCoaiSession({ plan, stack, d })` → `{ summary() }`, `coaiCellOf(cellId)`, `stopCoai({ child, cellId, exited, d })` |
| `lib/coai-db-copy.mjs` (I/O) | `copyCoaiDb({ layout })` |
| `lib/process-stub-cli.mjs` | `processStubClaude(dir, { version })`: a stub `claude` that starts the one server of its `--mcp-config`, reports it in `mcp_servers`, and makes the calls of `STUB_MCP_CALLS` (PR 3's rehearsal uses the same stub) |

Changed in `spikes/lang-explore/`: `lib/coai-box.mjs` (§5.1, §5.5), `lib/coai-launch.mjs` (§7.3; `prepareCoaiDirs` no
longer reads `<work>/.git`: the copier's `copy-shape` check replaces that), `lib/coai-bridge.mjs` and
`lib/coai-bridge-policy.mjs` (§6), `lib/coai-measure-pass.mjs:77-85` (it builds a small plan and a disposer stack and calls
`startCoaiSession`, so the measurement and the launch start the copy, the box and the bridge by one road).

Named widenings of `spikes/minigit-bench/`, each with a test; every bare default stays byte-identical (EP-D9):

- **W3 `lib/sandbox.mjs` `layoutPaths` (`:50-71`):** add `crepo: crepo`, `coaiDb: coai-db`, `coaiDbTmp: coai-db.tmp`;
  `files.crepoSpec: crepo/spec.json`, `crepoSwap: crepo/swapping`, `coaiCopyLog: coai-copy.ndjson`, `coaiDbCopy:
  coai-db/coai.db`. `DIRS` (`:73`) and every old key stay.
- **W4 `lib/sandbox.mjs` `agentBoxPrefix` (`:182-198`):** an option `hideGh`, default `arm === 'bare'` (§7.6).
- **W5 `lib/launch.mjs`:** `mcpConfigFor(arm, { layout, nodeDir } = {})` and `PROCESS_TOOLS` (§7.1, §7.5).
- **W6 `lib/readback.mjs`:** `expected.mcpServers` may be a list; `expected.toolPrefixes` (§7.5).
- **W7 `lib/session-launch.mjs`:** `installHarness` copies the pipe for the process arm; `startServers` calls
  `d.startCoai`; `expectedInit` by arm; `sessionBoxArgv` passes `hideGh`; `meta.json` gets `coai` for the process arm (§7).

`mgb/` imports nothing from `lang-explore/`: `startCoaiSession` arrives as the dependency `d.startCoai` (default `null`).

## 5. The private copy

### 5.1 Where it is, and what coai's box binds

Host folders, made by `prepareCopy` (mode 0700): `<session>/crepo/bin` (byte copies of the three script files, 0444),
`crepo/live/work`, `crepo/live/wt`, `crepo/old` (empty; a refresh removes its content, never the folder), and during a
refresh `crepo/next`. The agent box binds none of them.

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
| `refs/heads/**`, `refs/tags/**`, and the lines of `packed-refs` for them | one loose file each, value 40 hex; a loose file wins; a name whose parts do not match `/^[A-Za-z0-9_][A-Za-z0-9._@+-]{0,99}$/`, or that ends `.lock`, is dropped and counted; when the dropped ref is the one `HEAD` (or a worktree's `HEAD`) names, the pass ends with `copy-shape` |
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
  <nodeDir>/bin/node --max-old-space-size=256 <crepo>/bin/coai-copy.mjs <crepo>/spec.json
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
- The host runs it with `runBounded` (`mgb/lib/run.mjs:38`: exe + argv, `COPY_TIMEOUT_MS` = 120 s, the whole process tree
  killed on the timeout). Its `onChild` gives the child, so an abort kills the same tree by `killTree` (§5.4 step 5).

**Before the box starts, the host** removes `crepo/next` and the content of `crepo/old`, makes `next/work/.git/{objects/pack,refs/heads,
refs/tags}` and `next/wt`, writes `next/work/.git/config` = `COAI_GIT_CONFIG` (0444), and writes `spec.json` (the two live
paths, the two final paths, the bounds, `/usr/bin/git`).

**The script, one pass, in this order.** Every read opens with `O_RDONLY | O_NOFOLLOW | O_NONBLOCK` and checks the kind on
the descriptor; names are handled as bytes; every stat is a bigint stat.

1. `/tmp/live/work/.git` is a real folder, else `copy-shape`.
2. `before` = sha256 over the bytes of `HEAD`, each worktree `HEAD`, every ref file of heads and tags, and `packed-refs`.
3. `HEAD` and the refs, per §5.2.
4. The loose objects, then the packs. (Refs first, loose objects next, packs last: a commit or a `git gc` during the copy
   cannot leave a copied ref without its objects.)
5. The session worktrees, per §5.2 (8 at most, else `copy-bound`).
6. **The first walk** copies the working files of `work` and of each accepted worktree, per §5.2. A file is read between
   two `fstat` calls; a change in size, time or inode means one more read, 3 at most, then `copy-torn`. For each entry it
   meets, the script keeps the name, the kind and `(size, mtimeNs, ctimeNs, ino)`: for a file from its last `fstat`, for a
   folder from BEFORE its listing, for a link from `lstat`. The top `.git` is not in the walks (steps 2 to 4 and 8 cover
   it). The bounds are checked while it walks.
7. **The second walk** starts after the last file is written. It reads no content: it lists the live folders again and
   takes `lstat` of each entry. The names, the kinds and the four values must equal the first walk's (for a left-out
   entry: the name and the kind). Any difference → `copy-torn`. So no entry changed between its read and its second look,
   and every read ended before the second walk started: the copy is the working tree of that one moment. A process with
   no privilege cannot set `ctime`, so an `mtime` that is put back hides nothing (§2).
8. `after` = the hash of step 2; `after !== before` → `copy-torn`. Steps 2 and 8 also keep `(ino, ctimeNs)` from `lstat` of
   `HEAD`, each worktree `HEAD`, each ref file and `packed-refs`; any difference → `copy-torn`. git writes a ref by a lock file and a
   rename, so a ref moved and moved back has a new inode. So the refs did not move across that moment.
9. git, in the copy. Each call is `/usr/bin/prlimit --as=<gitMemBytes> --fsize=<gitFileBytes> --cpu=<gitCpuSeconds> --
   /usr/bin/git <argv>` (exe + argv), with a 60 s timeout and `SIGKILL`: `index-pack --threads=1 <pack>` for each pack; the
   expanded-size check; `fsck --connectivity-only --no-dangling`; then, where `rev-parse -q --verify HEAD^{commit}` is 0,
   `read-tree HEAD`, in `work` and in each worktree. A call that ends by a signal or by its timeout, or with `Out of
   memory` or `Cannot allocate memory` on stderr → `copy-bound`. Any other failure → `copy-torn`, with the subcommand's name.
10. One JSON line on stdout: `{ ok, rule, git, counts: { entries, bytes, objects, packs, refs, refsDropped, worktrees,
    foreignWt, links, nestedGit, special, treeEntries, treeBytes } }`. No file name and no content. Exit 0.

**The expanded-size check** bounds what git can make from a small source (§2). coai checks a commit out in its own box
(F1), so the bound is on every commit object of the copy:

- `cat-file --batch-all-objects --batch-check` gives every object's type and size: 200,000 objects at most, none over 64 MiB.
- One `cat-file --batch` process gives the script every tree and commit (256 MiB in all at most). For each tree the script
  computes ONCE the entries and the bytes it expands to, as the sum over its entries (a submodule entry is one entry of
  0 bytes). A tree that is met again costs one lookup, so a tree that repeats cannot make the script walk it out.
- The root tree of every commit: 20,000 entries, 512 MiB and 64 levels at most. Over a bound → `copy-bound`. A tree that
  names a missing object → `copy-torn`.

### 5.4 The host side: `refreshCopy`

`refreshCopy` never throws and never rejects: each failure is a value with a rule. Its steps:

1. **Recovery first (`recoverSwap`), before anything is removed.** The marker file `crepo/swapping` exists → the last swap
   was cut. Then, for `wt` and for `work`: when `old/<x>` exists, a `live/<x>` (the new one) goes back by `rename(live/<x>,
   next/<x>)`, then `rename(old/<x>, live/<x>)`. Then the marker is removed. With no marker nothing is restored. At the end
   `live/work` and `live/wt` must both exist. A rename that fails, or a state that the fixed order of step 4 cannot give
   (`old/<x>`, `live/<x>` and `next/<x>` all exist) → `copy-recover`: nothing is removed, and the next refresh starts with
   this step again. The step can be cut at any rename and run again.
2. **At most `COPY_PASSES` = 3 passes.** A pass: remove `next/` and the CONTENT of `old/`; the host steps of §5.3; the
   box; the result line. `copy-torn` starts the next pass. After the third: `copy-verify` when the last failure was a git
   call, else `copy-torn`. No result line, a wrong shape, a non-zero exit or the box's timeout → `copy-error`.
3. **The host's own check of the staging folder (`copyProblems`), with `lstat` only** (the script handled hostile input,
   so its word is not enough). A problem is: a symbolic link; a FIFO, socket or device; a regular file with `nlink` over 1;
   an entry named `.git` other than `work/.git` (a folder) and `wt/<name>/.git` (a file); a name in `work/.git` outside
   `HEAD`, `config`, `index`, `objects`, `refs`, `worktrees`; a name in `worktrees/<id>/` outside `HEAD`, `commondir`,
   `gitdir`, `index`; a name in `objects/pack` that is not `pack-<40 hex>.pack`, `.idx` or `.rev`; `work/.git/config`
   (opened with `O_NOFOLLOW`) not byte-equal to `COAI_GIT_CONFIG`; a `.git` file, `commondir` or `gitdir` that is not the
   expected host text. Any problem → `copy-verify`. A staging folder over `stagedBytes` or `stagedEntries` → `copy-bound`.
   In both cases the staging folder is removed.
4. **The swap (`swapCopy`), all synchronous**, so no abort and no other step of the harness runs inside it. Write the
   marker (a temp file, then `rename`). For `work`, then `wt`: `rename(live/<x>, old/<x>)`, then `rename(next/<x>,
   live/<x>)`. Remove the marker. Remove the content of `old/`. A rename that fails → `recoverSwap` at once, so the old
   pair is back, and `copy-error`; when the recovery fails too → `copy-recover`. No coai call for the repository is open
   then (§6). A git of coai's own in that instant finds no repository and fails; the guard fails closed too. coai's round
   trees are in coai's data folder; coai removes each at its round's end and sweeps a leftover at its next `open`.
5. **Abort.** `signal` aborted before a pass → `copy-abort`. Aborted while the box runs → `killTree` on the box's child
   (the shared launcher's kill), the end of `runBounded` is awaited, then `copy-abort`. The swap is never cut by it.
6. One line in `coai-copy.ndjson` (append, 0600): `{ t, seq, tool, id, passes, ms, rule, git, recovered, counts }`.

**Bounds (`COPY_BOUNDS`, one literal object, also in `spec.json`; over a bound → `copy-bound`, nothing swapped).**
*The source:* 20,000 working entries; 512 MiB copied in all; 64 MiB for one file; depth 64; 2,000 refs; 50 packs; 8
worktrees; 200,000 loose objects. *What git makes from it:* the object and tree bounds of §5.3; for each git call
`gitMemBytes` 1 GiB, `gitFileBytes` 256 MiB, `gitCpuSeconds` 60; the script's own heap 256 MiB. *The staging folder:*
`stagedBytes` 1 GiB, `stagedEntries` 250,000. The pilot's workspace is one C# task with its build output; PR 3's rehearsal
prints the real counts (§13 risk 3).

**The refusal the agent reads** is `bench bridge: <rule>: 'repoPath' (<fixed sentence>)`, never a value:

| Rule | Sentence |
|---|---|
| `copy-shape` | the work folder is not a repository with a real `.git` folder and a `HEAD` that names a branch or a commit |
| `copy-bound` | the work folders or a commit hold more than 20000 entries or 512 MiB, or a file over 64 MiB; remove build output or large files and call again |
| `copy-torn` | the repository changed three times while its copy was made; call again when nothing writes to it |
| `copy-verify` | git could not read the copy of the repository |
| `copy-error` | the copy of the repository could not be made (a harness error) |
| `copy-recover` | the copy of the repository is broken after an interrupted refresh (a harness error) |

`copy-abort` is a log rule only: the session is ending, and no answer is sent.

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
3. At its turn: `refresh({ tool, id, signal })`. A failure → a `call` line with `verdict: 'refused'` and the rule; the JSON-RPC
   error `-32001` to the client; nothing goes upstream; the queue moves on.
4. A `repoPath` under `wt` whose worktree is not in the new copy → `copy-shape`.
5. Then PR 1's steps: for a review the bridge's `status`, the forward (the same bytes), the reply, `status` again.
6. The queue moves on at the reply, at the upstream's end, or after `gateHoldMs` (a line with rule `gate-timeout`; a late
   reply is still delivered). A refresh under a round that still runs can only break that round; it cannot give coai an
   agent file.
7. `status`, `resolve`, `cons_close`, `providers` and the bridge's own `status` calls do not wait in the queue.
8. **`close()`** (the `coai-bridge` disposer) takes no new line, aborts the bridge's one `AbortController` (its `signal`
   goes into every `refresh` call), drops the calls that wait in the queue, AWAITS the refresh in flight (it ends as
   `copy-abort`: a log line, nothing upstream), then closes the sockets, and returns only then. A `refresh` that throws
   or rejects is caught as `copy-error`. The `coai-copy` disposer runs later in the stack (§7.2), so `crepo/` is never
   removed under a copy box that still runs.

`RULES` gets the six refusal rules of §5.4 (`-32001`), and `copy-abort` and `gate-timeout` (log only). The log fields of
PR 1 §4.4 do not change.

## 7. The launch seams (E10's original PR 2)

### 7.1 `mcp.json` and the harness files

`mcpConfigFor('process', { layout, nodeDir })` → `{ mcpServers: { coai: { command: '<nodeDir>/bin/node', args:
[layout.files.coaiPipe, layout.sockets.coai] } } }`; without `layout` or `nodeDir` it fails with a sentence. `bare` is
unchanged. `installHarness` (`mgb/lib/session-launch.mjs:58-73`) passes them, and for the process arm copies
`plan.harnessSources.coaiPipe` to `layout.files.coaiPipe`. The bare harness folder holds the same files as today.

### 7.2 `startServers` and `startCoaiSession`

At the END of `startServers` (`:76-91`, after the `sockets` disposer is pushed): for `plan.arm === 'process'`, `rec.coai =
await d.startCoai({ plan, stack, d })`; with `d.startCoai === null` it throws and names the missing dependency. The plan
carries `plan.coai = { view, hosts, pin, login: 'agy' | null, programs, command, extraRo, copyCommand }` (the last four are
the tests'). `startCoaiSession` awaits its first copy, so no disposer runs under it.

`startCoaiSession` does these steps; each pushes its disposer the moment the thing exists:

| Step | Disposer |
|---|---|
| 1. `prepareCoaiDirs` (PR 1), `writeCoaiSettings`, `prepareCopy`; its disposer is pushed at once, BEFORE the first `refreshCopy` (a failure is a start-up failure; T-EP8 (c)) | `coai-copy`: remove `crepo/` (a cache; `coai-copy.ndjson` stays) |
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

`copyCoaiDb({ layout })`, after coai stopped. It can be cut at any point and run again:

1. `coai-db/` exists → the copy is done: return its `record.json` with `already: true`, and write nothing.
2. No `coai/coai.db` → `ok({ copied: false, why: 'no coai.db' })`.
3. Remove `coai-db.tmp/` (the part of an interrupted run), then make it and its `raw/` (0700).
4. Byte copies of `coai.db`, `coai.db-wal` and `coai.db-shm` that exist go to `raw/` first (0600), each with its size and
   sha256; each copy is read back and its sha256 compared.
5. The `raw/` files are copied to `coai-db.tmp/stage/`; `stage/coai.db` is opened read-write (after a SIGKILL SQLite
   needs write access to recover the `-wal`); `backup(db, 'coai-db.tmp/coai.db')` of `node:sqlite`; close in a `finally`;
   remove `stage/`. SQLite never opens `coai/coai.db*` or `raw/`. T-EP16 adds a `-wal` with no `-shm`.
6. `PRAGMA integrity_check` on the backup, read-only. Its text goes into the record as it is; PR 4 judges it.
7. Write `coai-db.tmp/record.json` (`{ copied: true, raw, backup: { bytes, sha256, integrity } }`), then
   `rename(coai-db.tmp, coai-db)`. So `coai-db/` exists only whole.

A throw in 3 to 7 → `fail(sentence)`; the temp folder stays until the next call replaces it. The raw copies are made
first because a reader may write the `-shm` file again; a read-only open does not write the `-wal` file (T-EP8 (c) checks
its hash). The record is `meta.json` `coai: { stop, db }` (process arm only; the bare `meta.json` has no new key). PR 4
reads `coai-db/coai.db`. The function works on a session folder alone, so a later settle step can run it after an
interrupted harness.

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

The full list is in [PLAN_lang_comparison_v2_E10_pr2_tests.md](PLAN_lang_comparison_v2_E10_pr2_tests.md), one part of
this spec. Each new test is seen red first, for the reason written there; the red output goes into the PR description.

| Test | Kind | It proves |
|---|---|---|
| T-EP6 | unit | the bare `mcp.json`, settings, argv and environment are byte-equal to today's (E10's text) |
| T-EP7 | unit | a process init with `coai` `connected` passes; `failed`, absent or a second server stops the session (E10's text) |
| T-EP8 | stub CLI, sandbox | a process stub session starts and ends; after a cancel, the wall, a start-up failure and a wall cut DURING a refresh, the bridge, coai's box, the copy box and `crepo/` are gone and no process has a cell marker; after a wall cut the copied `coai.db` holds the last round |
| T-EP13 | unit | the copier: links, hard links, nested `.git`, deletions, metadata; a torn copy, also when a file that is ALREADY copied changes; the bounds on the source and on what git makes from it (a small pack that expands, a tree that repeats); the host's check; the swap and its recovery at each transition |
| T-EP14 | unit | the bridge's gate and refresh order; byte-equal lines; `close()` during a refresh |
| T-EP15 | sandbox | **the gate before the paid smoke:** the hostile loop of the brief against 20 rounds, an ASSERTED control round that does make a canary, and a round of the real pinned `coai-mcp` that the gate requires |
| T-EP16 | unit | the database copy can be run again after an interruption |
| T-EP1, T-EP3, T-EP3b, T-EP3c, T-EP5 fake | changed | PR 1's tests on the new binds; T-EP5 fake shows that the real `coai-mcp` has what it needs from the copy |

## 9. Build order

0. **Before any build, in the stop PR (this branch):** entry 14.2 is recorded and the parent plan is `stopped` (done,
   `de3d6ba6`), with the pointers of §11. **No code and no fixture is written before the whole-plan re-review closes** with
   the line `- re-reviewed <date>` and the new epoch line in the parent.
1. The baseline fixture and T-EP6 (green on `main`).
2. T-EP15 with its control round and its stub, wired to PR 1; the red run is recorded.
3. The copy: the script with its two walks and its git limits, the box, `refreshCopy`, `copyProblems`, the swap and its
   recovery, T-EP13.
4. coai's box bind and the config line; the bridge's gate and its `close()`; T-EP14; the changed PR 1 tests; T-EP15 green.
5. W4 to W6 and T-EP7.
6. `stopCoai`, `copyCoaiDb` and T-EP16, `startCoaiSession`, W7, the process stub CLI, T-EP8.
7. `coai-measure` on the shared start; the two module documents; both whole runs, T-EP15's required round on the
   operator's host; the gates of the parent's merge conditions 1 to 3.

## 10. Boundaries with PR 3 and PR 4

| Item | PR 2 builds | The other PR's part |
|---|---|---|
| `box/wt` read-write in the agent box | nothing (the copier and the bridge already take a worktree under `wt`) | PR 3: `extraRw` for the pilot's plan |
| The workspace repository | the copy takes any repository of the shape of §5.2 | PR 3: `engage-workspace` makes it with `git init --object-format=sha1 --ref-format=files`, and commits `.agents/conventions` as PLAIN FILES, not as a submodule: a submodule is never filled in coai's round tree, because the copy has no nested `.git` and no `modules/` (F3) |
| `plan.coai`, `hideGh`, the hosts, the pin, the login | the seams and their defaults | PR 3: `engage-run` fills them; `coai-providers.json` (W2) |
| `engage-*` commands, the claim, the prompt, `inputs/engage.json` | nothing | PR 3 |
| The verdict | the files `coai-db/coai.db`, `coai-copy.ndjson`, the `copy-*` rules in the bridge log | PR 3: the rehearsal prints the counts of `coai-copy.ndjson`. PR 4: reads them; a `copy-*` refusal of a requested call is a W3 failure, so `copy-torn` or `copy-bound` under the agent's own build makes the verdict `instrument` |
| A live call, a paid session | none | step 5 |

## 11. Documents

**Written in the stop PR (this branch), before the re-review, not in the code PR:**

- the parent's entry 14.2 (the second change of epoch 14) and `state: stopped`;
- the parent's S6: a dated note that entry 14.2 replaces "the work tree read-only and its `.git` read-write" by the
  private copy;
- E10: the status line, EP-D6, the PR 2 paragraph (the copy, T-EP13 to T-EP16, a `copy-*` refusal as a W3 failure), the
  build hours of §12, and the `sandbox.mjs` line reference;
- PR 1's spec: §3.1 (`symlinks = false`) and §9 risk 1 (the owner's choice; PR 2 closes it);
- the rows of `todo/README.md` for this spec and its tests file.

**Written by the re-review:** the line `- re-reviewed <date>` and the new epoch line.

**Written in the code PR, with the code:** `research/module_lang_explore.md`, section "coai's box and the bridge" (the
copy, the copy box, the gate, the stop, the database copy, with its diagram; `## Data`, `## Tests`, `## Known limits`);
`research/module_minigit_bench.md` (W3 to W7); PR 1's spec §9 risk 1, one dated sentence "closed, T-EP15 green". This
spec and its tests file are promoted with E10 at E10's end.

## 12. Growth, time, budget

- **`crepo/`:** one copy, at most 512 MiB, twice that during a refresh; the pilot's size is expected under 50 MiB. Retired
  by the `coai-copy` disposer at the session's end. Interrupted: it stays under the session root, holds no evidence, and
  is never used again (a rid is never reused); `bwrap --die-with-parent` ends a copy box.
- **`coai-db/`:** two copies of `coai.db` (megabytes), kept with the session for ever, on the session's disk. A
  `coai-db.tmp/` of an interrupted run is replaced by the next call.
- **`coai-copy.ndjson`:** one line of about 300 bytes for each refreshing call; a session makes tens of them.
- **Time of one refresh:** expected under 2 s for the pilot's workspace; the bound is 120 s for a pass, 3 passes.
- **Build: 19 to 25 agent hours** (E10 said 4 to 6; this spec's first draft said 14 to 19, before the plan gate's eight
  findings): the baseline and T-EP6 0.5; the seams and T-EP7 1 to 1.5; the stop, the database copy, the session start, the
  abort, the stubs, T-EP8 and T-EP16 4 to 5; the copy (two walks, git limits, the expanded-size check, the swap and its
  recovery) and T-EP13 7 to 9; the gate and T-EP14 2 to 2.5; T-EP15 and the changed PR 1 tests 3 to 4; the module
  documents, the gates and the whole runs 1.5 to 2. **PR 2 does not stay inside its 4 to 6 hours.** E10's total becomes 42
  to 57 agent hours (it was 27 to 38). This plan has no hour limit per epoch; the growth is recorded in entry 14.2 and
  read by the re-review.

## 13. Risks, and what is not verified

1. **The real CLI's init is not known for the process arm:** whether it reports `ToolSearch` and the `mcp__coai__*` tools
   with `--tools`, and whether a server can be `pending` at the init. PR 2 uses a stub. `engage-smoke` (step 5) shows it;
   `PROCESS_TOOLS` and the prefix rule are one constant each.
2. **A reviewer can still read its own login copy by its absolute path** if a prompt tells it to. The copy closes the link
   road and the config road, not this one. It is E10's risk A and B: the token scan after the session, and a void session.
3. **The bounds and the git limits are not measured on the pilot's workspace.** PR 3's rehearsal prints the counts; if it
   comes near a bound, PR 3 changes the constant with a dated note.
4. **A copy under a running build is refused.** The second walk makes every pass `copy-torn` while a process of the agent
   still writes working files. The agent must call coai when its build has ended; else the verdict is `instrument` (§10).
5. **The second walk rests on `ctime`.** A filesystem with a coarse clock could give a rewrite the same `ctime`. On this
   host none did (§2). It would weaken the snapshot, not the safety of §3 point 1.
6. **PR 1's live steps (the measurement, T-EP4, T-EP5 live) are built on PR 1's binds.** After PR 2 the first live run of
   the new layout is `engage-smoke`. T-EP5 fake and T-EP15's required round run the real `coai-mcp` on the copy with no
   vendor.
7. **Parsers.** git in coai's box still parses agent bytes: objects, packs and working files. A memory fault in git's
   object reader is not covered. `index-pack` and `fsck` read every pack first in a box with no login and under limits.
8. **The swap and coai's own work.** A round that runs past `gateHoldMs` can lose its tree to the next refresh and then
   ends as a coai error. A background git of coai in the instant of the swap fails once.
9. **`repo_path` in `coai.db`** is the agent's path, and coai's files at it are the copy. PR 4 must not open that path on
   the host to check coai's view; it reads `coai-copy.ndjson` for what the copy held.
10. **The agent's index is dropped; the copy's is built from `HEAD`.** A file that git ignores and that the agent added by
    force but did not commit is not in coai's list of uncommitted files. Nothing in the engagement check reads that
    list. Record for S6 proper: decide there whether a real series needs the staged state.

## 14. Definition of Done

- [ ] The whole-plan re-review closed BEFORE the PR's first commit (§9 step 0): the parent has its `- re-reviewed <date>`
      line and its new epoch line.
- [ ] T-EP6, T-EP7, T-EP8, T-EP13, T-EP14, T-EP15, T-EP16 green; each was seen red for its written reason, and the red
      output is in the PR description.
- [ ] **The gate:** T-EP15 is green in the `BENCH_REQUIRE_SANDBOX=1` run on the operator's host, with its asserted control
      round and its round of the real pinned `coai-mcp`. A skipped round is not a pass. Its output is in the PR
      description. T-EP5 fake is green on the copy in the same run.
- [ ] The changed PR 1 tests are green.
- [ ] The two touched suites whole, plain and with `BENCH_REQUIRE_SANDBOX=1`; `leakcheck` and the line scan at exit 0;
      the Stage 1 replay tests green; `test/code-shape.test.mjs` green.
- [ ] No bind source of coai's box is under `<session>/box/` (T-EP1); `mgb/` imports nothing from `lang-explore/`.
- [ ] The two module documents, and the closing sentence in PR 1's spec §9 risk 1; `plan-lifecycle.mjs` is clean.
- [ ] The coai code round and an Opus review (the parent's merge conditions 1 to 3); the coai plan round ran on this spec
      before the code.
- [ ] No live call and no paid session ran in this PR.
