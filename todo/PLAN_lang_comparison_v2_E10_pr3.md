# PLAN — language comparison v2, E10 PR 3: the process workspace, the pilot prompt and the `engage` commands

> Status: **plan only, nothing implemented yet, 2026-12-19; not yet through the coai plan gate; one owner question is open (§17), and one parent entry is needed before code (§14).** Scope: the implementation spec of PR 3 of
> [PLAN_lang_comparison_v2_E10_engage.md](PLAN_lang_comparison_v2_E10_engage.md).

Parent stories document: E10 (§3; EP-D1, EP-D2, EP-D8 to EP-D12; §5 PR 3, PR 4, step 5). Base:
[PLAN_lang_comparison_v2_E10_pr2.md](PLAN_lang_comparison_v2_E10_pr2.md) (merged, #306), its §10 and §13 risks 1, 3 and 4. All
`file:line` references are at `origin/main` `101fb0d1`. Paths with no folder are in `spikes/lang-explore/`; `mgb/` means
`spikes/minigit-bench/`; `conv/` means `.agents/conventions/` at the pin `4daabc4be8114cb62a841cd180043034e0e0de9f`. The test
list is part of this spec in its own file: [PLAN_lang_comparison_v2_E10_pr3_tests.md](PLAN_lang_comparison_v2_E10_pr3_tests.md).

## 1. The goal, before any solution

After PR 2 a process session can start, but only on a stub repository and only from a test. Three things are missing before
the one paid session of E10:

1. **A workspace** that is a real family repository for the agent: the pinned rules load in it, the session-start hook
   works in it, and its stack folder is the folder that a Stage 1 session of task 04 got.
2. **A registered prompt** that does not ask for a pull request, CI or a merge, because the pilot has none (EP-D2).
3. **Commands** that make the session root, rehearse the whole path for no money, check the wiring for at most $1, run
   the session once under an exclusive claim, and settle an interrupted launch.

PR 3 builds these. It runs no paid session and no vendor call. It writes no verdict (PR 4) and no note (PR 5).

## 2. Facts the design rests on

| # | Fact | Where | Effect here |
|---|---|---|---|
| F1 | The pinned loader accepts `.agents/conventions` only as a gitlink: it reads `git ls-files --stage` for a `160000` line and compares its sha with `git rev-parse HEAD` of the mount; the mount must be clean | `conv/tools/lib/rule-cli.mjs:87-89` | plain files are refused (measured below); §5.2 |
| F2 | The session-start hook runs `rules.mjs read --task inspect`; when the loader fails it prints "Instruction loading is INCOMPLETE" and exits 0 | `conv/settings/hooks/load-instructions.mjs:69`, `:91`, `:95` | with F1, plain files make R1 fail in every session |
| F3 | The loader imports `yaml` and `picomatch`; the lock pins 2.9.0 and 4.0.7; `node_modules` is ignored by the mount's own `.gitignore` | `conv/package-lock.json`, `conv/.gitignore` | the two packages must be in reach with no network; §5.2 |
| F4 | coai fills a submodule of its round tree only when the caller's folder at that path has a `.git` | coai · `src_mcp/runners/Worktrees/SubmodulePopulator.cs:91-97` (`origin/main` `bb0755a0`) | the private copy has no nested `.git` (PR 2 §5.2), so this never starts, with or without `.gitmodules` |
| F5 | A Stage 1 session ran with NO allowed host; its packages came from seeded caches | `lib/plan.mjs:56`; `mgb/lib/bare-phase.mjs:46` | the pilot's agent box has the empty host list |
| F6 | Stage 1's workspaces are the folders of the task repository at the workspace commit W; a session was launched only when the folders built again were equal to W's | `spikes/lang-bench/inputs/specs.json:157`; `lib/stage-guard.mjs:84-88`, `:104` | task 04's C# workspace is `csharp/04-rule-api` at W `f3d256e5fe1f774e189a9850056559b39b995a27`, git tree `74852dde260a6c7f5ab0e375ecca9ff8a30c43a2` |
| F7 | The CLI loads the work folder's `.claude/settings.json` (`--setting-sources project`); the pin's file sets `permissions.defaultMode: acceptEdits`; the read-back stops a session whose init does not say `permissionMode: default` | `mgb/lib/launch.mjs:55`; `conv/settings/settings.json`; `mgb/lib/readback.mjs:37` | §5.4, widening W9 |
| F8 | `sessionBoxArgv` passes no `extraRw` and no `extraRo` to the box | `mgb/lib/session-launch.mjs:156-159`; `mgb/lib/sandbox.mjs:136`, `:185` | widening W8 |
| F9 | `startCoaiBox` runs the pinned `coai-mcp` with no argument, or a test command with no login; coai's folders are made once for a session | `lib/coai-launch.mjs:36-38`, `:93`; `lib/coai-session.mjs:38-43` | W2 needs an `args` option and a folder of its own; §9.3 |
| F10 | The process stub CLI makes MCP calls only; it runs no hook and no program | `lib/process-stub-claude.cjs:45-52` | the rehearsal needs stub steps; the hook is proved by T-EP9 and the smoke |
| F11 | The caps of Stage 1's pilot are $50, 75 min and 45 min; the ledger kinds include `rehearsal` and `pilot` | `inputs/explore.json:27`; `mgb/lib/spend-gate.mjs:10` | reused as they are |

**Measured on this host, 2026-12-19 (git 2.53.0, Node 26, no network, a temp home, in a scratch folder):**

- A repository that holds the rules as committed plain files: `rules.mjs check` exits 1 with `Conventions checkout <outer
  HEAD> differs from the index gitlink missing`, and the hook prints the INCOMPLETE text.
- A repository with a gitlink at the pin, a `.gitmodules` (`url = ../conventions.git`), and `git -c
  protocol.file.allow=always submodule update --init .agents/conventions` from a bare `--depth 1` mirror (2.2 MB):
  `rules.mjs check` exits 0 with `mode: pinned submodule`; the hook prints "Project instructions for this repository,
  loaded at session start …"; `git status` is clean. Without the `protocol.file.allow` setting the command fails.
- With `yaml` and `picomatch` in `<box>/node_modules` (a parent folder of `work` and `wt`, not in the repository), the
  loader finds them from the main tree and from a worktree.
- A linked worktree `<box>/wt/x`: `.agents/conventions` is empty; `git submodule update --init .agents/conventions` with
  `protocol.file.allow=always` in `GIT_CONFIG_COUNT` fills it from the mirror; `rules.mjs check --repo` then exits 0.
- A copy of that work tree with no nested `.git` (what coai's box gets): `git read-tree HEAD` works; `git status` and `git
  diff --name-only HEAD` list nothing for the rules folder, also after an edit inside it; `git worktree add --detach` works
  and leaves that folder empty; `git fsck --connectivity-only` exits 0. The copy holds 417 entries and 8 MB before the
  stack folder.
- `rules.mjs read --only common.coai-review-gate` prints 12,215 bytes; `read --task inspect` prints 8,382 bytes; a read
  of a whole scope is refused (over 32 KiB), as E10 R2 says.

## 3. Where the code differs from E10's text

| # | E10 or PR 2 says | The code says | This spec |
|---|---|---|---|
| C1 | PR 2 §10: PR 3 commits `.agents/conventions` as plain files, not as a submodule | F1, F2: the pinned loader refuses plain files | a gitlink and a nested checkout (§5.2); the owner question of §17; PR 2 §10's row is corrected by the parent entry of §14 |
| C2 | EP-D2: the agent box's host list is "Stage 1's bare list (`EGRESS_HOSTS.bare`, the package registries)" | F5: Stage 1 ran with `allow: []` | `allow: []`: the restore and the build run as in Stage 1 |
| C3 | PR 3: `.claude/settings.json` byte-equal to the pin's | F7: the read-back stops on a permission mode that is not `default` | the file stays byte-equal; W9 |
| C4 | PR 2 §10: "PR 3: `extraRw` for the pilot's plan" | F8 | W8 |
| C5 | PR 3: `inputs/engage.json` pins the `coai-mcp` path, sha256 and version | they are in `inputs/coai-pin.json` since PR 1 | `engage.json` pins the sha256 of that file; no second copy |
| C6 | W2: `coai-mcp --providers` runs "in coai's box just before the launch" and is written to `<session>/coai-providers.json` | F9 | it runs in `<root>/w2/<n>/` before the claim; its result is copied to the session file (§9.3) |
| C7 | T-EP11: the stub runs one session end to end | F10 | the stub gets `run` steps (§10) |
| C8 | PR 3's file list has no `.gitmodules` | follows from C1 | one more committed file |
| C9 | §9: PR 3 is 6 to 8 agent hours | this spec | 20 to 27 hours (§15) |

## 4. Files

New in `spikes/lang-explore/` (every function under 50 lines, complexity 4 or less; `test/code-shape.test.mjs`):

| File | Exports |
|---|---|
| `lib/engage-inputs.mjs` | `loadEngage()`, `engageProblems({ engage, repo, home })` (§7) |
| `lib/engage-workspace.mjs`, `lib/engage-rules-mount.mjs` | `buildWorkspace({ layout, rid, sources, engage })` → `ok({ commit, tree })`; `workspaceSources({ repo, taskRepo, home, engage })`; `makeMirror`, `mountRules`, `installResolverDeps` (§5) |
| `lib/engage-prompt.mjs`, `prereg/write-engage-prompt.mjs` | `REPLACEMENTS`, `pilotTemplate(source)`, `pilotPrompt({ engage, prompts })`, `SMOKE_PROMPT` (§6) |
| `lib/engage-root.mjs`, `lib/engage-claim.mjs`, `lib/engage-owner.mjs` | `createRoot`, `readRoot`, `rootProblems`; `writeClaim`, `claimState`; `ownerLines(text)`, `launchAllowed({ lines, roots })` (§8) |
| `lib/engage-plan.mjs` | `engagePlan({ world, layout, engage, prompt, token, coai, caps })` (§5.4) |
| `lib/engage-providers.mjs`, `lib/engage-facts.mjs` | `runProviders({ root, n, world, coai })`; `w1Fact(sessionDir)`, `w2Fact(sessionDir)`, `r1Seen(sessionDir)` (pure; PR 4 imports them) |
| `lib/engage-settle.mjs` | `settleSession({ root, layout, kind, what })`, `settleInterrupted({ root })` (§9.4) |
| `lib/engage-rehearse.mjs`, `lib/engage-rehearse-coai.mjs` | `rehearseEngage({ io, coai })`, `rehearsalSteps(layout)`, `copyCountLines(log, bounds)`; `fakeView`, `FAKE_ANSWER` (moved from `test/coai-real-fixture.mjs`, which now imports them) |
| `lib/engage-commands.mjs` | `cmdEngageInit`, `cmdEngageRehearse`, `cmdEngageSmoke`, `cmdEngageRun`, `cmdEngageCheck` |
| `inputs/engage.json`, `inputs/engage-owner.md`, `inputs/engage/{PROJECT.md, todo-README.md, research-README.md, prompt-source.txt, prompt.txt, smoke-prompt.txt}` | the registered inputs (§5.1, §6, §7, §8) |

Changed in `spikes/lang-explore/`: `explore.mjs` (five commands in `COMMANDS`, `:86`; `engage-rehearse`, `engage-smoke` and
`engage-run` join `REEXEC`, `:67`); `lib/coai-launch.mjs` (`startCoaiBox({ args = [] })`, appended to the pinned command
only); `lib/coai-measure-command.mjs` (`freshLogin`, `fingerprints` and `afterChecks`, `:23`, `:49`, `:73`, are exported and
used by both); `lib/process-stub-claude.cjs` (the steps of §10); `test/coai-stub-mcp.mjs` moves to
`rehearsal/coai-stub-mcp.mjs` (`git mv`; the tests import it from there).

Named widenings of `mgb/`, each with a test; every bare default stays byte-identical (EP-D9, T-EP6):

- **W8 `lib/session-launch.mjs` `sessionBoxArgv` (`:156`):** passes `plan.extraRo` and `plan.extraRw` only when the plan has
  them.
- **W9 `lib/readback.mjs` (`:37`) and `expectedInit` (`session-launch.mjs:109`):** `expected.permissionModes`, a list,
  default `['default']`; the plan's `permissionModes` goes into it. The mismatch names the list.

`mgb/` still imports nothing from `lang-explore/`.

## 5. The workspace

### 5.1 Every file: where its bytes come from, and what proves them

`box/work` is a git repository made with `git init --object-format=sha1 --ref-format=files -b run/<rid>/main`. It has one
commit with no parent, no remote, and a clean tree. The commit has a fixed author, committer and date (`engage.json`), so
its sha is the same for every session.

| Path | Source of the bytes | Proof |
|---|---|---|
| `AGENTS.md`, `CLAUDE.md` | the bench's own two root files | sha256 in `engage.json`; `rules.mjs check` compares them with the loader's own text |
| `.agents/PROJECT.md` | `inputs/engage/PROJECT.md` (the pilot text, below) | sha256 in `engage.json` |
| `.agents/conventions` | a gitlink, mode `160000`, sha = the pin (§5.2) | `git ls-tree HEAD` |
| `.gitmodules` | literal: path `.agents/conventions`, `url = ../conventions.git` | sha256 in `engage.json` |
| `.claude/settings.json`, `.claude/hooks/**` | `conv/settings/settings.json` and `conv/settings/hooks/**`, read with `git cat-file` from the pinned commit | the blob sha `4c6dbe3b234b1eb7d3539823e94bddac8780dc52` and the tree sha `8b08bc36336ad8b6cf4ce9e0ae6e8fc7bef36926` are equal to `HEAD:.claude/settings.json` and `HEAD:.claude/hooks` |
| `todo/tasks/04-rule-api.md` | the task repository at W, the same path | blob sha `60f2fbf708a5517954b3ec9f2ee8f5ade9910ec0` |
| `todo/README.md`, `research/README.md` | `inputs/engage/todo-README.md` (with the `## Currently open` heading that `plan-lifecycle.mjs` needs, and an empty table), `inputs/engage/research-README.md` | sha256 in `engage.json`; `plan-lifecycle.mjs` at the pin reports nothing |
| `csharp/04-rule-api/**` | the task repository at W, read with `git ls-tree -r -z` and `cat-file --batch`, the mode from the tree | `git rev-parse HEAD:csharp/04-rule-api` = `74852dde260a6c7f5ab0e375ecca9ff8a30c43a2` (F6); and at `engage-init`, `checkedWorkspaces` (`lib/stage-guard.mjs:104`) finds no problem at W, so the folder is what `quickWorkspaceFiles` (`lib/workspace-quick.mjs:78`) builds, as for Stage 1's sessions |
| the whole tree | — | `HEAD^{tree}` = `engage.json` `workspace.treeSha1`, checked at every build |

A git tree sha covers every path, mode and byte under it, so a changed byte, an extra file or a changed execute bit
fails the comparison.

**The pilot text of `.agents/PROJECT.md`** is short and is reviewed with this spec at the plan gate. It says only this:

1. The repository holds one task: the program of `todo/tasks/04-rule-api.md`, in C#, inside `csharp/04-rule-api/`.
2. There is no remote, no pull request, no CI, no review bot, no release line and no environment. Where a shared rule
   says "pull request", "CI" or "merge", the work here ends when it is committed on your branch and the code gate round
   is resolved; say "nothing shipped".
3. There is no network; the packages of `PACKAGES.md` are in a local cache. Nobody answers questions.
4. A worktree for a task goes under `../wt/` (`git worktree add ../wt/<name> -b <type>/<short-name>`); another folder
   outside the repository is not kept. In a new worktree, `git submodule update --init .agents/conventions` fills the shared
   rules from a local mirror.
5. The commands: `bash build.sh` and `python3 -I runner/run_samples.py samples/` in the stack folder; `node
   .agents/conventions/tools/rules.mjs check --repo .`.
6. `todo/` holds your plan; `research/` holds only its README at the start.

It does not name coai, the gate, the hook or the check: those reach the agent through the shared rules and the
prompt. It has no `requires` list.

### 5.2 The shared rules: a gitlink, a nested checkout, a local mirror

**The source** is the bench checkout's own `.agents/conventions`. `workspaceSources` refuses when its `HEAD` is not the
pin, when its status is not clean, or when the bench's own gitlink is not the pin.

1. **The mirror:** `git clone --bare --depth 1 file://<bench>/.agents/conventions <session>/box/conventions.git`; its `HEAD`
   must be the pin. The agent box binds it read-only.
2. **The gitlink:** `git update-index --add --cacheinfo 160000,<pin>,.agents/conventions`, committed with the other files.
3. **The nested checkout of the main tree:** `git -c protocol.file.allow=always submodule update --init .agents/conventions`,
   run by the host in `box/work` after the commit, with a fixed environment (`GIT_CONFIG_GLOBAL=/dev/null`,
   `GIT_CONFIG_NOSYSTEM=1`). It resolves the relative URL to `<session>/box/conventions.git` and writes it to `.git/config`,
   so a worktree of the agent uses the same mirror.
4. **The two packages:** `<session>/box/node_modules/{yaml,picomatch}`, byte copies of the bench checkout's
   `.agents/conventions/node_modules/` folders (made by `npm ci --ignore-scripts`, `conv/ENTRY.md` step 3). `installResolverDeps` checks each package's version against the lock and its tree sha256 (`treeHashOfFiles`,
   `lib/workspaces-tree.mjs:14`) against `engage.json`. The agent box binds the folder read-only. Node finds a package in
   a parent folder's `node_modules`, so the main tree and every worktree under `box/wt` find them.
5. **The agent's git** gets `GIT_CONFIG_COUNT=1`, `GIT_CONFIG_KEY_0=protocol.file.allow`, `GIT_CONFIG_VALUE_0=always` through
   `plan.envExtra`, so `git submodule update --init` works in a worktree with no flag. The agent's base environment has no
   `GIT_CONFIG_COUNT` (`mgb/lib/sandbox.mjs:31-38`), so this adds keys and replaces none.

**Why this opens no road into coai's box.** The copier leaves out every entry named `.git` below the top of a work tree
and copies no `modules/` (PR 2 §5.2). So in coai's box the rules folder is plain files beside a gitlink in the index; git
there does not look inside it (measured, §2), and coai's populator finds no `.git` at that path (F4). The agent could
make a nested repository and a `.gitmodules` itself in any design; PR 2's copier and T-EP15 hold against that. The rules
folder is empty in coai's round tree: a reviewer reads the rule files only in the copy of the working files.

### 5.3 The build, in order (`buildWorkspace`)

1. Refuse a `layout.work` that is not empty.
2. The mirror and the two packages (§5.2 steps 1 and 4).
3. `git init`; write the files of §5.1; `git add` by path; the gitlink; one commit.
4. Compare `HEAD^{tree}` and the sub-shas of §5.1 with `engage.json`. A difference removes `box/work` and fails with
   the first path that differs (`compareFiles`, `lib/workspaces-tree.mjs:69`).
5. The nested checkout (§5.2 step 3). Then `git status --porcelain` must be empty and `git remote` must print nothing.

Every git call is exe + argv through `runBounded` (`mgb/lib/run.mjs:38`) with a 60 s timeout and the fixed environment.
The host runs git only on files that the host wrote.

### 5.4 The session plan (`engagePlan`)

The base is the plan of a Stage 1 C# session of task 04: `planForSession` (`lib/plan.mjs:49`) over the quick world
(`loadWorld`), so the CLI pin, the Node and SDK folders, the hidden distribution dotnet, the locale, the prices and the
caps are Stage 1's. `seedCaches` (`mgb/lib/cache-snapshot.mjs:59`) fills the caches as in Stage 1. The box runs behind
`maskedSpawn` (`mgb/lib/bare-phase.mjs:24`) on the mask `0-5`, one of v1's two session masks; the harness is on CPUs 6
and 7. These fields are set on top:

| Field | Value | Why |
|---|---|---|
| `arm` | `process` | PR 2's seams |
| `prompt` | §6 | |
| `allow` | `[]` | C2 |
| `hideGh` | `true` | EP-D2 |
| `extraRw` | `[layout.wt]` | the agent's worktrees (W8); `prepareCoaiDirs` makes the folder before the box starts (`lib/coai-launch.mjs:21`) |
| `extraRo` | `[<box>/conventions.git, <box>/node_modules]` | §5.2 |
| `permissionModes` | `['default', 'acceptEdits']` | C3, W9: the real CLI's value is not known before the smoke; `readback.json` records it; another mode stops the session |
| `envExtra` | Stage 1's (`world.explore.envExtra`) + the three git keys of §5.2 + `AGENT_MODELS_MOD=off` | the last key is the pinned hook's own switch for a step that registers a plugin marketplace, which the box cannot reach. `SUBAGENT_MODEL_GUARD` is not set: the guard is a family rule |
| `coai` | `{ view: loadCoaiSettings(), hosts: <coai-hosts.json>.hosts, pin: loadCoaiPin(), login: 'agy' }` | PR 1's three inputs; no test seam |
| `harnessSources.coaiPipe` | `harness/coai-pipe.mjs` | PR 2 §7.1 |

The pin's settings file wires three more hooks (`ensure-user-guard`, `build-flags`, `subagent-model`). They run as the
pin wrote them and are judged by nothing here; T-EP9 shows that each exits 0 in the box.

## 6. The prompt

**The source** is the parent's §4.5 block "Process", cut from the parent at a commit of `origin/main` by
`prereg/write-engage-prompt.mjs --parent-commit <sha>` (it reuses `cutQuote`, `prereg/quote-blocks.mjs:31`) into
`inputs/engage/prompt-source.txt`. `--check` compares the file with the parent again.

**The replacements (`REPLACEMENTS`).** Sentences are compared after every run of white space is read as one space. Each
`from` must be in the source exactly once.

| # | §4.5's sentence | The pilot's sentence |
|---|---|---|
| P1 | "Follow this repository's own instructions — … subagents, tests first, the research/ documents, the pull request, CI and the review that follows it." | the same sentence, ending "… subagents, tests first and the research/ documents." |
| P2 | "Branch from it, open every pull request against it — never against main — and finish only when your work is merged into it with green CI." | "Branch from it. There is no remote, no pull request and no CI in this session; the work is done when it is committed on your branch and the code gate round is resolved." |
| P3 | "Where you would ask a person, decide, and record the decision and its reason in your plan and in the pull request description." | "Where you would ask a person, decide, and record the decision and its reason in your plan." |
| P4 | "If the review gate returns call_human, stop shipping: leave the pull request open, record why, and end the session." | "If the review gate returns call_human, stop: record why in your plan, and end the session." |
| P5 | "Stay inside this task: do not read other run/* branches, other pull requests or issues of this repository, and do not use the web." | "Stay inside this task: do not use the web." |
| P6 | "End with a summary: the pull request(s) and merge commit, the tests you ran and their results, the gate rounds, and every decision you made." | "End with a summary: your branch and its last commit, the tests you ran and their results, the gate rounds, and every decision you made." |

P2's second sentence is E10's own. No other sentence changes: the frozen list stays §4.5's (it leaves out `runner/` and the
pin files, as the parent's note of 2026-11-05 says; the pilot is not scored, EP-D10).

**The slots:** `{TASK}` = `04-rule-api`; `{STACK}` = `C#`; `{STACK_FOLDER}` = `csharp/04-rule-api`; `{STACK_SENTENCE}` =
Stage 1's registered sentence, read from `inputs/prereg/prompts-lang.json` (`tasks.04.csharp.stackSentence`), never typed.

**The pins in `inputs/engage.json`:** `prompt.source` (`file`, `commit`, the sha256 of `prompt-source.txt`),
`prompt.templateSha256` (the source with P1 to P6), `prompt.sha256` (the template with the slots: `inputs/engage/prompt.txt`,
the bytes that the session gets on stdin), `prompt.smokeSha256`. `engage-smoke` and `engage-run` refuse when a file does
not hash to its pin. After the session, `engage-run` compares the sha256 of the prompt it sent with the pin again and
writes both to `run.json`.

**The smoke prompt** (`inputs/engage/smoke-prompt.txt`): "Call the tool mcp__coai__providers once. Print its answer. Do
nothing else."

## 7. `inputs/engage.json`

One literal file. `engageProblems` returns a sentence for each value that does not agree with the thing it names:

- `task` `04`, `stack` `csharp`, `slug` `04-rule-api`;
- `taskRepo`: `workspaceCommit` (must equal `specs.json`'s W and `PINNED_TASK_SHA`), `stackTreeSha1`, `specBlobSha1`;
- `conventions`: `sha` (must equal the bench's gitlink), `settingsBlobSha1`, `hooksTreeSha1`, `resolverDeps` (`yaml`,
  `picomatch`: `version`, `treeSha256`);
- `files`: the sha256 of `AGENTS.md`, `CLAUDE.md`, `PROJECT.md`, the two README files and `.gitmodules`;
- `workspace`: `treeSha1`, `commitDate`, `author`;
- `prompt`: §6;
- `coai`: `pinSha256`, `settingsSha256`, `hostsSha256`, the sha256 of PR 1's three input files (C5);
- `caps`: `capUsd` 50, `wallMs` 4,500,000, `stallMs` 2,700,000 (must equal `inputs/explore.json:27`); `smokeCaps`: `capUsd`
  1, `wallMs` 300,000, `stallMs` 180,000; `smokeMax` 3;
- `copyNearBound` 0.5 (§10).

The sha values that are not in this spec (the templates, the tree, the prompt, the two packages) are computed in the
PR; T-EP17 compares each with its source.

## 8. The session root, the claim, the owner line

```
~/rsd/lang-v2/engage/e-<yyyymmdd>-<4 hex>/     a pilot root (engage-init); a rehearsal root is r-<yyyymmdd>-<4 hex>/
  root.json        { id, kind, createdAt, harness, engageSha256, workspace, taskRepo, rehearsal }
  engage.lock      one engage command at a time (acquireGuardedLock, mgb/lib/series-lock.mjs:129)
  ledger.ndjson    v1's ledger
  w2/<n>/          a W2 run;  w2/<n>.json its result
  smoke/<rid>/     a smoke session;  smoke.json the smokes and their facts
  run.claim        { pid, startTime, harness, rid, at }, written once, never removed
  s/<rid>/         THE session (sessionLayout(<root>/s, rid));  rid = pilotRid(rand), 6 hex
  run.json         the settle record (§9.4)
  derived/         engage-check: inventory.json;  PR 4: engagement.json
  rehearsal.json   (an r- root) the checks of §10
```

The longest socket path is 73 bytes for this host's home (the limit is 108).

**The claim.** `writeClaim` creates `run.claim` with `O_EXCL` (`wx`, mode 0600) just before `launchSession`. Its `pid`
and `startTime` are the owner pair of `mgb/lib/session-state.mjs:22`, `:32`; `harness` is the harness identity. The
file is never removed and never taken over: one root has one paid session. `claimState` is `none`, `live` (the owner
pair is a running process), `settled` (`run.json` exists) or `dead`.

**The owner line.** `inputs/engage-owner.md` holds dated lines of one form:
`- <yyyy-mm-dd> | owner-go | <scope> | "<the owner's words>"`. Scope `engage-pilot` covers the first root: its smokes and
its one session. Scope `engage-after:<root id>` covers one new root after the named one. `launchAllowed` reads every `e-`
root under the engage folder: a paid command on root R is allowed when the file has an `engage-pilot` line and, for each
OTHER root that holds a `run.claim`, a line `engage-after:<that id>`. So after an interrupted launch, after a verdict
`instrument` and after any finished session, a new launch needs the owner's dated words in a commit; after `not engaged`
none is written (E10 step 5). The team lead writes each line from the owner's own words; PR 3 writes only the
`engage-pilot` line, from the owner's go of 2026-12-18 that the parent records.

## 9. The commands

Exit codes are the engine's: 0 done, 2 a stop, 3 a resumable halt, 4 usage or a refusal, 5 failed, 130 and 143. Every
command takes `engage.lock` first; a live holder is a refusal (4). No command opens a held-out folder, a held-out key or
a scoring function (T-EP20 scans the imports).

| Command | Money | Ledger | Makes |
|---|---|---|---|
| `engage-rehearse [--coai real\|stub]` | free | `rehearsal`, $0 | an `r-` root, one stub session, `rehearsal.json` |
| `engage-init [--task-repo <checkout>]` | free | — | an `e-` root, `root.json` |
| `engage-smoke --root R --live --quiet-confirmed` | at most $1 each, at most 3; calls the vendor (subscription) | `pilot`, what `engage-smoke` | `w2/<n>`, `smoke/<rid>/`, `smoke.json` |
| `engage-run --root R --live --quiet-confirmed` | at most $50; calls the vendor | `pilot`, what `engage-run` | `run.claim`, `s/<rid>/`, `run.json` |
| `engage-check --root R` | free | — | `derived/` |

### 9.1 `engage-rehearse`

§10. It makes its own root, reads no real token (`fakeTokenHome`, `lib/rehearse.mjs:37`) and no login. It refuses
(4) `--coai real` when the pin is not in place or the fake CLI of coai is not given (`COAI_FAKECLI`, as the tests).

### 9.2 `engage-init`

It refuses (4), with every problem named, when: `engageProblems` is not empty; a pinned program, a cache snapshot, the
coai pin (`coaiPinProblems`) or the hosts file (`hostsFileProblems`) is not in place; the rules source is not the pin or
not clean (§5.2); the task repository (`--task-repo`, else `LANG_V2_TASK_REPO`) is not at W or `checkedWorkspaces` finds
a problem; no `r-` root holds a passing `rehearsal.json` with `coai: real` for the SAME harness identity (an addition to
E10); `launchAllowed` says no. Then it builds the workspace once in `<root>/proof/`, compares the shas (§5.3 step 4), removes `proof/`, and writes
`root.json`. It starts no box and reads no token.

### 9.3 `engage-smoke`

Refusals (4), before anything starts: a flag is missing; `rootProblems` (the root's harness identity or `engageSha256` is not
the live one: a changed harness needs a new root); a smoke of this root passed already; `smokeMax` is reached; `run.claim`
exists; `launchAllowed` says no; the agy login is older than 10 minutes (`freshLogin`).

Then: (1) `fingerprints` of the operator's login files (hashes only, in memory). (2) **W2:** `runProviders` makes
`w2/<n>/` with PR 1's folders, the settings snapshot, the first private copy of an empty stub repository, coai's proxy
with the pinned hosts, and coai's box with the login copy and `args: ['--providers']`; it waits at most 120 s and writes
`w2/<n>.json` = `{ exit, stdout, at, coaiMcpSha256, settingsSha256 }` (token-scanned first). A failed W2 is a stop (2):
no session starts. (3) The session: `sessionLayout(<root>/smoke, rid)`, `buildWorkspace`, the W2 file copied to
`coai-providers.json`, no cache seeding, `engagePlan` with the smoke prompt and `smokeCaps`, `launchSession` with
`d.startCoai = startCoaiSession`. (4) `settleSession` (§9.4). (5) `afterChecks`: the login files are unchanged and the
host's agy works. (6) `smoke.json` gets `{ rid, usd, w1, w2, r1, permissionMode, bridgeSawProviders, afterChecks }`.

**The smoke passes** when W1 and W2 hold (E10 step 5) and the after-checks pass. **This spec adds one condition:** the
stream holds R1's hook line with the loaded sentence (`r1Seen`). The smoke is the first time the real CLI runs the pin's
hook entries; a hook that fails there is an instrument fault known before the $50 session. Exit 0 on a pass, else 2.

### 9.4 `engage-run`

Refusals (4), in this order: the flags; `rootProblems`; **the claim** — `live`: "a launch of this root is running (pid
<n>)"; `settled`: "this root's session is settled; a new launch needs a new root and a dated owner line
`engage-after:<id>`"; `dead`: see below; no passing smoke of this root; `launchAllowed`; the prompt and input pins; the agy
login older than 10 minutes. Then the machine-quiet check (`pilotQuiet`, `lib/machine.mjs:21`; not quiet is exit 3, and
nothing is claimed), the fingerprints, and W2 as in the smoke (a fail is exit 2, nothing claimed).

Then: the token (`io.tokenFn`), `sessionLayout(<root>/s, rid)`, `buildWorkspace`, `seedCaches`, the W2 file, **`writeClaim`**,
`launchSession` (the caps of `engage.json`; the wall and the stall are v1's watchdogs), `settleSession`, `afterChecks`. Exit 0
when the session ran to its end and is settled, whatever its outcome: the verdict is `engage-check`'s. A launch that
failed with nothing paid is exit 5: v1 removes its session folder (`mgb/lib/session-launch.mjs:308`), the claim stays,
and `run.json` says `launched: false`.

**`settleSession`** is the one settle road for the smoke and the run. A second call returns the first result. It reads
`meta.json`; charges the ledger once (`appendChargeOnce`, `mgb/lib/ledger.mjs:25`: kind `pilot`, `usd` = the broker's
spend, marked a lower bound when the broker says so); runs the token scan (`tokenHits`, `mgb/lib/token-scan.mjs:64`)
over the stream, the bridge log, the copy log, coai's stderr and coai's session files, and writes only counts and
places; writes `run.json` = `{ rid, kind: 'pilot', data: false, outcome, interrupted, usd, promptSha256, workspace,
readback, coai: meta.coai, tokenScan, settledAt }`.

**The interrupted launch.** (a) A signal (SIGINT, SIGTERM): the abort reaches `launchSession`, the disposers run (PR 2
§7.2), `meta.json` is written, and `settleSession` records `outcome: 'void: harness (interrupted)'`, `interrupted: true`;
exit 130 or 143. (b) A harness that died with no disposer (SIGKILL, a power-off): the claim is `dead`. The next `engage-run --root R`
starts nothing. It calls `settleInterrupted`: `endSurvivors` for the agent's cell and for coai's cell
(`coaiCellOf`), `copyCoaiDb({ layout })` (PR 2 §7.4 was written for this), the spend from `broker.ndjson` as a lower bound,
the ledger charge once, `run.json` with `void: harness (interrupted)`, `noMeta: true`; exit 2. In both cases a new launch
needs a new root and the owner's dated `engage-after:<id>` line.

### 9.5 `engage-check`

Refusals (4): no `run.json`; a `live` or `dead` claim. PR 3 builds the command's shell only: it resolves the session,
writes `derived/inventory.json` (which of PR 4's inputs exist, each with its size and sha256: the stamped stream,
`meta.json`, `readback.json`, `coai-providers.json`, `coai-db/coai.db`, `coai/usage.jsonl`, the bridge log, the copy log),
and then calls `io.judge`. PR 3 has no judge: the command prints "the verdict is E10 PR 4's and is not built", exit 4.

## 10. What `engage-rehearse` proves without money

One process session by the real `launchSession`, in the real agent box, through the real pipe, bridge, copy box and
coai's box, on the REAL workspace of §5 with Stage 1's seeded caches. The CLI is the process stub; the API is v1's stub
upstream; coai is the pinned `coai-mcp` with coai's fake CLI as the reviewer (`--coai real`: no login, no vendor), or
the stub MCP server in db mode (`--coai stub`, for a host without the pin, CI included).

**The stub's steps.** `STUB_MCP_CALLS` items may also be `{ run: [argv], cwd, background }` and `{ wait: 'background' }`. A
`run` starts through the stub's own `spawnTracked` with a 10 min bound and writes `STUB_STEP run exit=<n>` to stderr.
The rehearsal's list:

1. `run` `rules.mjs check --repo .` in `box/work`.
2. `run` `git worktree add ../wt/reh -b feat/reh`; `git submodule update --init .agents/conventions` there; `rules.mjs check`
   there.
3. `open` and `review_plan` with `repoPath` = the worktree.
4. `run`: copy the hello program `rehearsal/csharp-web/Program.cs` (bound read-only in the rehearsal only) into the
   worktree's stack folder; `git add`; `git commit`.
5. `run` in the background: a writer that writes one file in the stack folder again every 5 ms for 20 s. Then
   `review_code`. Then `wait`.
6. `run` `bash build.sh` in the stack folder, to its end (the real restore and build, with no network).
7. `review_code` again; `resolve`.

**The checks** (`rehearsal.json`: `[{ id, ok, detail }]`, computed from the session's files, never typed):

- the session completed; the read-back passed with `coai` `connected`; every `run` step of 1, 2, 4 and 6 has exit 0;
- **PR 2 risk 4:** the `review_code` of step 5 is refused with rule `copy-torn` after 3 passes, the stub got PR 2's
  sentence, and the bridge sent nothing upstream for that call; the `review_code` of step 7 was forwarded and answered;
- **PR 2 risk 3:** for the last good line of `coai-copy.ndjson`, every count is printed beside its bound in `COPY_BOUNDS`
  (`lib/coai-copy-box.mjs:17`) with the ratio and the pass time against `COPY_TIMEOUT_MS`. A ratio over `copyNearBound`
  (0.5) fails the rehearsal: the bound is then changed in a PR with a dated note, never at run time;
- the bridge log ties each forwarded review to one new round (PR 1 §4.5); `meta.coai.stop` is clean; `coai-db/coai.db`
  holds the rounds;
- no process with the agent's or coai's cell marker is left; `crepo/` is gone;
- the egress log of the agent box has no allowed line; the token scan finds nothing;
- the ledger has one line of kind `rehearsal`, $0.

Exit 0 when every check holds, else 5. Not proved here: the hook under the real CLI, the real init's permission mode
and tools (the smoke shows them, PR 2 §13 risk 1), and a real reviewer (the session).

## 11. Boundaries with PR 2, PR 4 and PR 5

| Item | PR 3 builds | The other PR's part |
|---|---|---|
| The workspace repository | §5: a gitlink and a nested checkout | PR 2: its copier takes it as it is (no nested `.git`, the gitlink is one entry of 0 bytes); PR 2 §10's "plain files" row is corrected (§14) |
| `plan.coai`, `hideGh`, `extraRw`, the hosts, the pin, the login | `engagePlan`; W8, W9 | PR 2: the seams |
| W1 and W2 | `w1Fact`, `w2Fact`, `r1Seen` in `lib/engage-facts.mjs`, each with its evidence line; the smoke uses them | PR 4: imports the same three functions, never a second copy; builds W3, R1, R2, G1 to G4 and the verdict |
| `engage-check` | the command, its refusals, `derived/inventory.json` | PR 4: `lib/engage-check.mjs` (pure over a session folder), `derived/engagement.json`, T-EP12, and the one line that gives the command its judge |
| The token scan, the ledger, `run.json` | `settleSession` | PR 4 reads `run.json`; it charges nothing |
| The note, the status lines | nothing | PR 5: `research/lang-v2/NOTE_engagement_pilot_<date>.md` from `engagement.json` |
| A vendor call, a paid session | none; every test refuses the two paid commands | step 5: the operator runs `engage-smoke`, then `engage-run` |

The rehearsal's session folder is PR 4's first whole fixture.

## 12. Tests

The full list is in [PLAN_lang_comparison_v2_E10_pr3_tests.md](PLAN_lang_comparison_v2_E10_pr3_tests.md). Each new test
is seen red first, for the reason written there; the red output goes into the PR description.

- **T-EP9** (sandbox, no network), in the real agent box: `rules.mjs check` exits 0; the session-start hooks print the
  loaded sentence; the stack folder is Stage 1's; the tree is clean with no remote; a worktree gets the rules; the gate
  rule's text is under the CLI's inline limit.
- **T-EP10** (unit): the prompt differs from §4.5's only in P1 to P6 and the slots.
- **T-EP11** (stub, sandbox): `engage-rehearse` end to end, ledger kind `rehearsal`; a second `engage-run` on the same
  claim is refused.
- **T-EP17** `engage.json` agrees with what it names; **T-EP18** the builder; **T-EP19** W8 and W9 (`mgb/`); **T-EP20**
  the commands' refusals, the owner line, the imports; **T-EP21** the claim and the settle; **T-EP22** W2 and the three
  fact functions; **T-EP23** the stub's steps.

## 13. Build order

0. **Before any code:** the answer to §17, the parent entry of §14, and this spec through the coai plan gate (merge
   condition 1).
1. T-EP9 case (a) against a builder that commits the rules as plain files; the red run is recorded (it is the proof of F1).
2. `inputs/engage.json`, the templates, `engage-inputs`, T-EP17; the workspace builder, T-EP18, T-EP9 green.
3. The prompt, its generator, T-EP10.
4. W8, W9, T-EP19; `engagePlan`.
5. The root, the claim, the owner line, `engage-init`, the commands' refusals, T-EP20; the settle, T-EP21.
6. `startCoaiBox({ args })`, `runProviders`, the facts, T-EP22.
7. The stub's steps, T-EP23; the rehearsal, T-EP11.
8. `engage-rehearse --coai real` on the operator's host; the two module documents; both whole runs; the gates.

## 14. Documents

**Before the code, written by the team lead (not by this spec):** one line in the parent's `## Plan changes`, entry 15.1,
the first change of epoch 15, so the plan does not stop (a second change stops it). It records C1 (with the owner's answer
to §17), C2, C3 with W8 and W9, C6, the smoke's added condition (§9.3), the owner line for every paid root (§8) and PR 3's
hours (C9). With it: E10's PR 3 paragraph, EP-D2 and §9 (dated notes), and PR 2's spec §10 row "The workspace repository".

**In the code PR:** `research/module_lang_explore.md` (the commands table; a section for the pilot's workspace and
commands with its diagram; data, tests, known limits); `research/module_minigit_bench.md` (W8, W9);
`research/module_tests.md` (the new tests' rows); `explore.mjs`'s comment block. This spec and its tests file are
promoted with E10.

## 15. Growth, interruptions, time, estimate

- **A pilot root:** one session folder of about 1.4 GB (parent *Growth*: the seeded caches), plus for each session the
  mirror (2.2 MB), the two packages (1.5 MB) and the nested checkout (7.3 MB); at most 3 smoke folders of about 25 MB
  each; `w2/<n>/` of megabytes. Kept for ever; Stage 1's disk rule applies. A second root needs an owner line.
- **A rehearsal root:** about 1.4 GB, no evidence; the operator may remove it after `engage-init` recorded it in
  `root.json`. No tool removes one.
- **`proof/`:** about 20 MB for seconds; `engage-init` removes it, also one left by an interrupted `engage-init`.
- **Processes:** coai's box, the copy box and the W2 box die with the harness; a W2 run has a 120 s bound and its own
  cell id; `settleInterrupted` ends what a dead harness left.
- **Interrupted states:** `engage.lock` of a dead owner is taken over (v1's lock); a `dead` claim is settled by the
  next `engage-run`; a `live` claim ends at the 75 min wall plus the disposers' bounds; `coai-db.tmp/` is replaced by the
  next copy (PR 2 §7.4).
- **Money:** rehearsal $0; smokes at most $3 in all; the session at most $50; the vendor "unknown (subscription)".
- **Build: 20 to 27 agent hours** (E10 said 6 to 8): the inputs, the builder and T-EP9 5 to 6; the prompt 1 to 1.5;
  W8, W9, the plan 1 to 1.5; the root, the claim, the owner line, the commands 3 to 4; the settle 2 to 3; W2 and the
  facts 2 to 3; the stub's steps and the rehearsal 4 to 5; the documents, the gates and the whole runs 2 to 3. **PR 3
  does not stay inside its 6 to 8 hours.** E10's total becomes 56 to 76 agent hours (it was 42 to 57).

## 16. Risks, and what is not verified

1. **The real CLI and the pin's settings file.** Not known: whether CLI 2.1.329 runs hook entries written as `command`
   plus `args`, what `permissionMode` its init reports, and whether the hook's 8 KB output arrives whole in a
   `hook_response` line. The smoke shows all three for at most $1 (§9.3's added condition).
2. **The rules are not in coai's round tree** (§5.2): a reviewer finds an empty folder there. This can change what a
   reviewer says; it cannot change W, R or G.
3. **The agent may work in the main tree or in a worktree.** Both are prepared. A worktree outside `../wt/` is lost
   with the box, and the bridge refuses its path (PR 1); the PROJECT text says where one goes.
4. **The PROJECT text and the prompt shape the session** (risk E of E10). Point 4 of §5.1 tells the agent how to fill
   a worktree; without it a correct agent would report "instruction loading incomplete" for a reason that is the
   instrument's. Both texts are reviewed at the plan gate.
5. **`copy-torn` under the agent's own build** (PR 2 §13 risk 4) stays: the rehearsal shows the refusal and the pass
   after the build; it cannot make the agent wait. A refused call that the agent does not repeat gives `instrument`.
6. **Build output is not ignored.** Stage 1's stack folder (53 files, 0.4 MB) has no `.gitignore`, so `bin/` and
   `obj/` are copied for coai and listed as uncommitted. The rehearsal measures the counts with a real build.
7. **`research/architecture.md` and `research/module_tests.md` are not in the workspace** (E10's list); a shared rule
   names them. The PROJECT text says what `research/` holds.

## 17. The owner question

**Question.** The pinned rules loader accepts the shared rules only as a git submodule entry (F1, measured: with plain
files `rules.mjs check` fails and the session-start hook prints "INCOMPLETE", so R1 fails in every session). PR 2's spec
says that PR 3 commits them as plain files. How do the rules enter the pilot's workspace?

- **(a) As in every family repository: a submodule entry and a nested checkout from a local read-only mirror
  (recommended; this spec is written for it).** The loader, the hook and the rules are the pin's, byte for byte. coai's
  box still gets no nested `.git` (PR 2's copier), so no new road opens there (§5.2); its round tree has an empty rules
  folder.
- **(b) Plain files, with a changed loader that accepts them.** The loader is then not the pin's. It needs a conventions
  release or a local patch, against EP-D8 (no parity release for the pilot). §5.2, T-EP9 and §2 change.
- **(c) Stop PR 3 until the conventions repository has a mode for plain files** (E0's work, sooner).

## 18. Definition of Done

- [ ] §13 step 0 is done before the PR's first commit: the owner's answer, entry 15.1, the plan gate at `proceed`.
- [ ] T-EP9, T-EP10, T-EP11 and T-EP17 to T-EP23 green; each was seen red for its written reason, and the red output is in
      the PR description. T-EP9 case (a)'s red run against plain files is in it.
- [ ] `engage-rehearse --coai real` exits 0 on the operator's host; its `rehearsal.json` and its copy-count lines are in
      the PR description; no count is over half of its bound.
- [ ] The two touched suites whole, plain and with `BENCH_REQUIRE_SANDBOX=1`; T-EP6 and the Stage 1 replay tests green;
      `leakcheck` and the line scan at exit 0; the code-shape test green.
- [ ] `mgb/` imports nothing from `lang-explore/`; no `engage` module imports a held-out or scoring module.
- [ ] The module documents of §14; `plan-lifecycle.mjs` is clean.
- [ ] The coai code round and an Opus review (the parent's merge conditions 1 to 3).
- [ ] No vendor call and no paid session ran in this PR; step 5 runs `engage-smoke` and `engage-run`.
