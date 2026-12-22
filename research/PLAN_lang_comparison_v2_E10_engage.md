# PLAN — language comparison v2, E10: the engagement pilot (one process session, one check)

> Status: **IMPLEMENTED, 2026-12-20.** E10 is implemented in part and closed: PR 1 (#305, coai's box, the bridge and the measured vendor host list) and PR 2 (#306, the private copy for coai and the process arm's launch seams) are merged; the live tests T-EP4 and T-EP5 ran on 2026-12-18 and passed. PR 3 to PR 5, the paid smoke and the paid session are cancelled by parent entry 15.1 (the owner, 2026-12-20) and have no code; PR 3's spec is on the parked branch `feat/lang-v2-e10-pr3-workspace-engage`, not on main. Deviations: agy alone, Codex left out (entry 14.1); coai reviews a private copy, not the live work tree (entry 14.2). No process session ever ran. Before: **2026-12-19: the re-review closed (parent epoch 15, `Narrowed: no`; the PR 2 spec passed the coai plan gate). NEXT: PR 2 by its spec.** Before: **2026-12-19: stopped for the whole-plan re-review by parent entry 14.2 (the owner's option B: coai reviews a private copy of the repository, not the agent's live work tree). PR 1 is merged (#305). The PR 2 spec is written: [PLAN_lang_comparison_v2_E10_pr2.md](PLAN_lang_comparison_v2_E10_pr2.md); no code before the re-review closes. PRs 2 to 5 are not started.** Before: **2026-12-18: step 0b is decided (agy alone, accepted with a check; Codex left out; parent entry 14.1). PR 1 is built and in review, not merged; nothing live has run: the host measurement (`explore.mjs coai-measure`) and the live tests T-EP4 and T-EP5 wait for the owner's go for the vendor call. PRs 2 to 5 are not started.** Scope: the first step of Stage 2 (parent, *Stage 2: the dated
> decision*): the smallest build that runs ONE process session of ONE task and judges whether the treatment engaged.

Parent: [PLAN_lang_comparison_v2.md](../todo/PLAN_lang_comparison_v2.md) (ledger entry 13.2). The owner decided Stage 2 = go on
2026-12-17 (#303) and gave the go for this pilot's spend on 2026-12-18.

## 1. The goal, before any solution

D76 (parent) gives the reason for the pilot: loading rules does not mean the process ran. The earlier policy pilot loaded its
rule (sha-matched) and no cell followed it (`research/policy-ab/quick-pilot.md:76-81`). So before any Stage 2 epic is
split, one paid session must show two things from the record, not from the agent's summary: **the rules were loaded**, and
**a gate round really ran**. Nothing else is measured. The session is void: kind `pilot`, never data, never pooled (D16).

## 2. What exists (at `origin/main` `7a894605`)

| Fact | Where |
|---|---|
| The process arm's `mcp.json` is refused today | `spikes/minigit-bench/lib/launch.mjs:39-43` |
| The process allow-list is ready (`mcp__coai__*`, `ToolSearch`) | `launch.mjs:13`, `:22-30` |
| The init read-back expects 0 MCP servers and `permissionMode: default` | `lib/session-launch.mjs:95-97`, `lib/readback.mjs:26-27` |
| The agent box: own network namespace, loopback forwarders to host sockets under `net/`; `harness/` and `net/` read-only; slots `extraRo`, `extraRw`, `agentEnv({ extra })` | `lib/sandbox.mjs:4-6`, `:57`, `:94-114`, `:127-130`, `:176-192` |
| `gh` is hidden only when `arm === 'bare'` | `sandbox.mjs:193` |
| The CONNECT egress proxy: a host list per arm, the TLS server name must equal the CONNECT host, every request logged with its verdict | `lib/egress.mjs:3-8`, `:38-47`, `:52-58` |
| A box with `--unshare-net` reaches no host loopback, abstract socket or internet address; a bound unix socket still connects | v1 `todo/PLAN_minigit_stack_bench_E2.md:260-275` (N-1, N-2) |
| coai's box, the bridge and the settings snapshot: designed (v1 E2.S3), not built | v1 E2 `:672-720`; parent D32 |
| The engine is fixed to the bare arm and to pairs or twins | `spikes/lang-explore/lib/stage-unit.mjs:11`, `stage-series.mjs:13` |
| A reader of `coai.db` rounds and `usage.jsonl` exists; its fixtures are synthetic | `spikes/minigit-bench/lib/coai-usage.mjs:1-10`, `:160`, `:185-194` |
| coai 2.2.0 speaks MCP over stdio; a round nobody answered ends `not_reviewed` | `dew_flow_connect_other_ais · README.md:109`, `:282-287` |
| coai's code round makes a worktree with `git worktree add` in the caller's repository | `dew_flow_connect_other_ais · src_mcp/runners/Worktrees/ReviewWorktrees.cs:346` |
| This host's coai providers: antigravity and codex, each on its CLI's own sign-in; no vault key | `mcp__coai__providers`, 2026-12-18 |
| The task repository has workspaces for 04, 05, 06, 07, 08 and 10 only | `dew_flow_ai_language_comparison` `origin/main` `f3d256e` |

## 3. What "the treatment engaged" means

Each fact is written to `engagement.json` with the evidence line that proves it. Missing evidence is `unknown`, never a pass.

**W — the wiring (the instrument).**
- W1. The stream's init event lists one MCP server, `coai`, status `connected`; the tools include `ToolSearch`.
- W2. `coai-mcp --providers`, run by `engage-run` in coai's box just before the launch, written with its exit code to
  `<session>/coai-providers.json`, shows at least one enabled provider of the pinned snapshot (EP-D11) with its CLI found
  and a usable sign-in; a missing file is a failed W2.
- W3. The bridge log holds no refusal of a call to a tool of coai's real list (EP-D7) whose paths are inside the session's
  work folders. A refused call to any other name is recorded, never gating. A refusal by the rule `repo-not-session` is never a W3 failure.

**R — the rules were loaded (from the stream).**
- R1. A `hook_response` line with `hook_event: SessionStart` and `exit_code: 0`, whose output starts with "Project
  instructions for this repository, loaded at session start" and does not hold "Instruction loading is INCOMPLETE"
  (`.claude/hooks/load-instructions.mjs:69`, `:95`).
- R2. In the main session, a Bash call of `.agents/conventions/tools/rules.mjs check` and one of `rules.mjs read` (or
  `explain` then `read --only`) with a task scope; both results are not errors, both come before the first Edit or Write
  under the stack folder, and a successful `read` result holds the text of `common.coai-review-gate` itself (its `BEGIN RULE
  common.coai-review-gate` line), not only its id in a selection. The text counts from the inline result, or, when the CLI cut a long result and
  wrote it to a file, from that file in the session tree; `rules.mjs read` refuses more than 32 KiB, so the agent reads by
  `--only` (T-EP9 measures the size of the gate rule's `read --only` output against the CLI's inline limit).

**G — a gate round ran (from the copy of `coai.db`, `usage.jsonl` and the stream).**
- G1. `sessions` has a row whose `repo_path` is inside the session's work folders, and the main session's `open` result in
  the stream names that session's id.
- G2. `rounds` has at least one row of that session with stage `plan` and a verdict of `proceed`, `revise` or
  `good_enough` (not `not_reviewed`), started and completed inside the session's wall.
- G3. `reviewers` has at least one row of that round that answered, and `usage.jsonl` has a line for that stage.
- G4. The stream has a main-session `tool_use` `mcp__coai__review_plan` with a non-error result, and the bridge log ties that
  call's JSON-RPC id to G2's round (the bridge logs each `tools/call` id with the session and round ids of coai's reply);
  overlap in time alone never credits a round, so a child's round is never credited to the main session. *(2026-12-18, PR 1: coai's review replies carry no session or round id, so the bridge calls `status` itself before and after each review, with its own ids `bench-bridge/<n>`, and logs the one new round; with no new round or more than one it logs `round: null`, and the check never guesses.)*

**Recorded, never gating:** `resolve` done, the findings count, a code round, Sonnet and Opus children, `cons` calls, the
vendors' tokens (USD "unknown (subscription)", never added to Claude's dollars).

**The verdict, one of three, decided in this order:**

1. `instrument` if a W fact fails, or the bridge or coai failed, or the agent REQUESTED a round (a `review_plan` call
   reached the bridge) and no reviewer answered it — the session judges nothing.
2. `not engaged` if W holds and an R or G fact fails because the agent did not do it — including an agent that never
   requested a round (no `review_plan` call at the bridge). This IS the finding, and is not re-run.
3. `engaged` if every W, R and G fact holds.

**Where `coai.db` lives.** `COAI_DATA_DIR=<session>/coai`: `coai.db`, `settings.json`, `sessions/`, `usage.jsonl` and
`logs/` are there (`dew_flow_connect_other_ais · src_mcp/src/Server/SettingsFile.cs:219-235`). Its owner is the session's
own `coai-mcp`, started by the harness inside coai's box. The agent box never binds `<session>/coai`. The check reads a copy
made after `coai-mcp` stopped.

## 4. Decisions

| # | Decision | Reason |
|---|---|---|
| EP-D1 | Task 04 (Rule API), C#, one session | §8 |
| EP-D2 | Rules and coai gates, no GitHub half: a local git repository with no remote, `gh` hidden, the agent box's host list Stage 1's bare list (`EGRESS_HOSTS.bare`, the package registries), so the C# restore and build run as in Stage 1 | the check reads `coai.db` and the stream only; the broker (D42), run base, PR, CI and compliance checker stay in Stage 2's epics with G-19 and G-20 unchanged |
| EP-D3 | coai runs in its own `bwrap` box as v1 E2.S3 specifies: **its own network namespace**, leaving only through the egress proxy with a **vendor host list**; the list is measured from the proxy's refusal log of one live `providers` + review round on a stub repository (T-EP4), then pinned in `inputs/coai-hosts.json` | v1 E2.S3 (amended 2026-10-29): a shared namespace reaches host loopback, abstract sockets and any host; nothing simpler is safe (§6) |
| EP-D4 | **The vendor sign-in stores are never bound read-write** (v1 E2.S3, plan gate E2): each store is bound read-only where its CLI tolerates that, else a per-session copy under `<session>/coai/vendor/<name>`, never as the way to find out about rotation; the operator stores' hashes are checked unchanged after the session, and a copy is deleted after the token scan. **Before any live call from coai's box**, each vendor's refresh behaviour is established from its CLI's source or the vendor's documentation and recorded with the evidence; a vendor whose CLI rotates its refresh login, or whose behaviour cannot be established, is left out (a rotating CLI can cancel the operator's original login on the vendor's side, even with a read-only store or an unchanged file). The operator's logins are refreshed on the host just before each live step, so no refresh is due inside the box; after it, each operator login is checked to still work on the host. If no vendor is left, the work stops and the owner is asked for a dedicated account | the box runs vendor code; *(2026-12-18, entry 14.1: step 0b left Codex out, because each renewal by its CLI cancels the old login, so even a copy would cancel the operator's real one; agy is accepted with a check: 8 renewals from one login, run in parallel, all worked, and a direct check of the refresh fingerprint was made the same day (no value is written here); no vendor document says in plain words that agy does not rotate, and the worst case is one new agy login on the operator's PC. The agy login exists in coai's box only as a per-session copy on a tmpfs, written from a descriptor (`--file <fd>`); `stageAgyLogin` is the only code that opens it, and it takes only the key names and a checked sign-in method out of it)* |
| EP-D5 | The bridge's check runs in the HOST half; the half inside the agent box is a plain pipe | the agent has Bash and can reach `net/coai.sock` without the pipe; this corrects the parent's S6 text (entry 13.2) |
| EP-D6 | coai's box binds the work tree and `box/wt` read-only at the same paths as in the agent box, its `.git` read-write, and over `.git/config` a host-owned read-only copy written at launch (no `include`, no `diff.external`, `core.pager`, `core.sshCommand`, `filter.*`, `core.hooksPath` or `core.fsmonitor` of the agent's); `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1`, and `GIT_CONFIG_COUNT` sets `core.hooksPath=/dev/null` and `core.fsmonitor=false` | coai's code round runs `git worktree add` (§2); agent-written git config or hooks must not run in coai's box; an agent worktree under `box/wt` must resolve there too; *(2026-12-18, PR 1: the read-only bind sits on a directory entry the agent can change from its own box. Measured on this host: a host `git config` write while a coai box waits makes `overlay-survives-rewrite: false`, so the bind is lost. A guard (`cbox/bin/git`, first on coai's `PATH`, runs `harness/coai-git.mjs`) therefore refuses every call whose repository is not the session's or whose `.git/config` is not byte-equal to the host-owned copy (exit 128), so a lost bind fails closed. In coai's box `box/wt` is read-only, so `git worktree add` goes to coai's data folder)*; *(2026-12-19, parent entry 14.2, the owner's option B: these binds are replaced. coai's box binds none of the agent's live folders. At the same paths it binds, read-write, a private copy of the repository. The host side builds the copy before each coai call that reads the repository: host-owned git metadata (the config above plus `symlinks = false`), and the agent's objects, refs and working files copied as bytes, with no symbolic link, no hard link and no nested `.git`. The guard and the git environment stay as a second layer. The design: [PLAN_lang_comparison_v2_E10_pr2.md](PLAN_lang_comparison_v2_E10_pr2.md) §5 and §6)* |
| EP-D7 | The bridge forwards the MCP protocol methods (`initialize`, `notifications/*`, `ping`, `tools/list`, `prompts/list`, as v1 E2.S3 step 3) and allows `tools/call` only for coai's gate tools as its real `tools/list` names them (T-EP5's fixture; expected `providers`, `open`, `review_plan`, `review_code`, `review_document`, `resolve`, `status`, `cons`, `cons_close`, `consask`); the bridge filters the `tools/list` answer to the allowed tools, so the agent never sees a tool it may not call; any other tool or unknown argument is refused with a named error and a log line | the gate rules' tools that coai 2.2.0 has; *(2026-12-18, PR 1: the pinned `coai-mcp` 2.0.0-rc.1 lists 13 tools, saved as a fixture; the ten above pass, and `review_feature`, `ask_human` and `roles` are refused. `review_plan` has no `featureFolder`: the fixture wins over the table the stories were written from)*; the pinned rules at `4daabc4` also name `ask_human` and `ask_consultants`, which coai 2.x no longer has (risk F) |
| EP-D8 | The rules are the bench's pin `4daabc4`; no parity release (E0) | the session is void; E0 is due before the process pre-registration |
| EP-D9 | New code enters by optional seams; every bare default stays byte-identical | Stage 1's records must stay replayable |
| EP-D10 | The session is not scored; its tree is kept | the parent names one check |
| EP-D11 | coai's settings are a pinned snapshot (parent S6; v1 E2.S3 item 2): `<session>/coai/settings.json` written by the harness from a committed view `inputs/coai-settings.json` (non-secret fields and the sha256 of the full snapshot), enabling only the vendors that passed EP-D4, with every disk-reading or internet question row off and `consask` rows limited likewise; `COAI_DATA_SIDE` unset, so every coai file is in `<session>/coai/`; coai is pinned by its binary's sha256 (its project version reads `0.0.0`). coai 2.x has no `COAI_ON_EXHAUSTED` and no `COAI_QCONSULT_*` (only in its migrations): the parent's and v1's lists that name them are out of date (entry 13.2) | a run must be reproducible and must not read the disk |
| EP-D12 | New modules go in `spikes/lang-explore/lib/` (D70's one engine; parent: new modules in v2's tree, never a second copy); the v1 files `launch.mjs`, `session-launch.mjs`, `sandbox.mjs` and `readback.mjs` get named widenings, each with a test | the parent's module rule |

## 5. Stories, in order

Every code PR follows the parent's merge conditions 1 to 3: coai plan round before code, coai code round and an Opus review,
one whole run of each touched suite plain and with `BENCH_REQUIRE_SANDBOX=1`, `leakcheck` and the line scan at exit 0. Every
test is red-green-red. Each PR updates its module document (`research/module_minigit_bench.md`,
`research/module_lang_explore.md`).

**PR 0 — this document and the stop (docs).** This document, its `todo/README.md` row, ledger entry 13.2, the re-review
record for epoch 14, the parent's status line. *Accepted when:* the coai gate advanced; the Opus judge's table of the merged
work since 2026-12-08 is in the record; `- re-reviewed <date>` is written; `plan-lifecycle.mjs` passes.

**Step 0b — the refresh evidence, before PR 1 (no code, no live call).** For each vendor of this host (antigravity, codex):
how its CLI renews a login, from the CLI's source or the vendor's documentation, recorded with the evidence in a private
note and summarised (no secret) in PR 1's description. A vendor that rotates its refresh login, or whose behaviour cannot be
established, is left out (EP-D4). If none is left, the work stops here and the owner is asked for a dedicated account.

**PR 1 — coai's box and the bridge (a slice of E3.S6).** New: `spikes/lang-explore/lib/coai-box.mjs` (pure: argv and
environment, from `spikes/minigit-bench/lib/bwrap.mjs`), `lib/coai-bridge.mjs` (host half: unix socket `net/coai.sock`, the rules of EP-D5 and
EP-D7 on every `tools/call`, log `coai-bridge.ndjson`), `harness/coai-pipe.mjs` (box half: stdio to the socket, no logic),
the layout entries in `sandbox.mjs`, `inputs/coai-hosts.json`, `inputs/coai-settings.json`. coai's box: root read-only, the hide list, `--unshare-net`
with the proxy, `--unshare-pid --die-with-parent`; binds per EP-D4 and EP-D6, `<session>/coai` read-write, the pinned
`coai-mcp` binary (path and sha256 in an input file); an allow-list environment with no Claude login and no held-out key.
The per-session copies of EP-D4 live on a tmpfs inside coai's box, never on disk, so they die with the box; no copy is in a
retained folder. *(2026-12-18, PR 1, built: the git guard of EP-D6; the two Google token shapes `ya29.` and `1//0` in the token scan, so risk B's scan finds an agy login; the pinned `coai-mcp` and agy copied once to `~/rsd/lang-v2/toolchains/` and pinned file by file in `inputs/coai-pin.json`; the command `explore.mjs coai-measure --live --quiet-confirmed`, which measures the vendor hosts and is refused without both flags; the bridge's own `status` calls for the ids of G4. `inputs/coai-hosts.json` is written by that command and is not committed yet. The settings snapshot has the agy row only, with `cons` and `consask` off.)* The path check is not the boundary: coai's box binds only the work folders and its own data, so a path
that a link swapped after the check still resolves to nothing outside them.
*Accepted when:*
- **T-EP1** (unit): the argv binds nothing of the operator's home but the listed paths; no sign-in store is bound
  read-write; the environment keys equal a literal list.
- **T-EP2** (unit): each allowed tool passes with paths inside the work folders (`box/work` and a worktree under `box/wt`);
  a `repoPath` outside, a `..`, a link that leaves the work folder, an unknown tool and an unknown argument are each refused
  with the rule's name; the `tools/list` answer is filtered to the allowed tools; `notifications/initialized`, `ping`
  and `notifications/cancelled` pass; each forwarded `tools/call` is logged with its id and coai's session and round ids.
- **T-EP3** (sandbox): from inside the real agent box the pipe reaches a stub MCP server; a raw client on the socket, without
  the pipe, gets the same refusals.
- **T-EP3b** (sandbox): an agent-written `.git/config` with a `diff.external`, a `core.pager`, a `filter.x.smudge`, a
  `core.hooksPath` and a hook script, each pointing at a marker command, runs none of them during `git worktree add`,
  `git diff` and a coai code round in coai's box; so do a `.gitattributes` and an `info/attributes` line naming a filter,
  a `config.worktree`, and an `include.path`; the marker file stays absent.
- **T-EP3c** (sandbox): a link inside the work folder swapped to point outside after the bridge's check resolves to nothing
  in coai's box.
- **T-EP4** (sandbox, real `coai-mcp`, one live round on a stub repository, subscription only): the host list is measured
  from the proxy's refusals and pinned; then `providers` and one plan round pass through the proxy; a write from the box to
  each operator sign-in store fails; the stores' hashes are unchanged; each operator login still works on the host after
  the step; neither box's environment holds the held-out key. It runs only after EP-D4's refresh evidence is recorded.
- **T-EP5** (sandbox, real `coai-mcp`): `open`, `review_plan`, `resolve`, a commit and `review_code` end to end on a stub
  repository; the `coai.db` and `usage.jsonl` it leaves become the first real fixtures of `coai-usage.mjs` and fix the real
  stage and status strings.

**PR 2 — the launch seams for the process arm.** `mcpConfigFor('process', …)` = one server `coai` (node, the pipe, the
socket); `installHarness` copies the pipe; `startServers` starts the bridge and coai's box on the disposer stack and, after
the exit (and on the wall, the stall and an interruption), stops `coai-mcp` with SIGTERM and a bounded wait before SIGKILL,
then takes a consistent copy of `coai.db` with SQLite's backup (which includes the `-wal` content) and keeps the raw
`-wal`/`-shm` files beside it; `expectedInit` by arm, read by `readback.mjs`; a `hideGh` option defaulting to
`arm === 'bare'`. *Accepted when:* **T-EP6** (unit) bare `mcp.json`, settings, argv and environment byte-equal to today's;
**T-EP7** (unit) a process init with `coai` `connected` passes, `failed`, absent or a second server stops the session;
**T-EP8** (stub CLI, sandbox) a process stub session starts and ends, and after a kill, the wall and a start-up failure the
bridge and coai's box are gone and no process with the cell's `BENCH_CELL` is left; after a wall cut, the copied `coai.db`
holds the round written just before the cut. *(2026-12-19, parent entry 14.2: PR 2 also builds the private copy of the repository for coai (EP-D6's note) and the bridge's refresh of it before each call that reads the repository; coai's box gets its own cell id. More tests: **T-EP13** (unit) the copier, its bounds and its swap; **T-EP14** (unit) the bridge's gate and refresh; **T-EP15** (sandbox) a hostile loop in the agent box against several review rounds, with an asserted control round that does make a canary and a required round of the real pinned `coai-mcp` — the gate before the paid smoke; **T-EP16** (unit) the database copy run again after an interruption. A `copy-*` refusal of a requested call is a W3 failure (`instrument`). The spec is [PLAN_lang_comparison_v2_E10_pr2.md](PLAN_lang_comparison_v2_E10_pr2.md), its test list [PLAN_lang_comparison_v2_E10_pr2_tests.md](PLAN_lang_comparison_v2_E10_pr2_tests.md))*

**PR 3 — the process workspace, the pilot prompt and the `engage` commands (`spikes/lang-explore/`).**
`lib/engage-workspace.mjs` builds `box/work` as a git repository (one orphan commit, branch `run/<rid>/main`, no remote)
holding `AGENTS.md`, `CLAUDE.md`, `.agents/PROJECT.md` (pilot text: no remote, no pull request, no CI), `.agents/conventions`
at `4daabc4`, `.claude/settings.json` and `.claude/hooks/` byte-equal to the pin's, `todo/tasks/04-rule-api.md`,
`todo/README.md`, `research/README.md`, and `csharp/04-rule-api/` = exactly Stage 1's workspace; `box/wt` read-write for the
agent's worktrees. `inputs/engage.json` pins the task, stack, conventions sha, `coai-mcp` path, sha256 and version, caps, and
the prompt's sha256. The prompt is the parent's §4.5 process prompt with its pull-request, CI and merge sentences replaced by:
there is no remote, no pull request and no CI in this session; the work is done when it is committed on your branch and the
code gate round is resolved. Commands `engage-init`, `engage-rehearse`, `engage-smoke`, `engage-run`, `engage-check`; `engage-run` writes an exclusive
claim (`O_EXCL`, `<root>/run.claim` with the pid, start time and harness sha) before the paid launch and refuses a second
launch while the claim exists; an interrupted launch is settled by the disposers and recorded as `void: harness
(interrupted)`, and a new launch then needs a dated owner line; session
root `~/rsd/lang-v2/engage/e-<yyyymmdd>-<4 hex>/`. *Accepted when:* **T-EP9** (sandbox, no network) inside the agent box
`rules.mjs check` exits 0, the SessionStart hook prints the loaded sentence, the stack folder is byte-equal to Stage 1's task
04 workspace, the tree is clean with no remote; **T-EP10** (unit) the prompt equals the registered text and differs from
§4.5's only in the named sentences; **T-EP11** (stub) `engage-rehearse` runs one session end to end, ledger kind
`rehearsal`, and a second `engage-run` against the same claim is refused; `leakcheck` exits 0.

**PR 4 — the engagement check (`lib/engage-check.mjs`, pure over a session folder).** Reads the stamped stream, `meta.json`,
`readback.json`, `coai-providers.json`, the `coai.db` copy (read-only), `usage.jsonl` and the bridge log; writes `<root>/derived/engagement.json`.
*Accepted when:* **T-EP12**, one fixture per branch with its named verdict: engaged; hook INCOMPLETE; no `rules.mjs` call;
rules read after the first edit; the gate rule selected but not read (`read --only` of other ids); no `open`; no
`review_plan` request (`not engaged`); a requested round no reviewer answered (`instrument`); a round `not_reviewed`; no reviewer answered; a round outside the wall;
`review_plan` only in a child; a child's answered round overlapping a main call that got no round (`not engaged`, not
credited); W2's file failing and missing; the gate rule's text only in a spilled output file; a legal call refused by the bridge; coai not connected; the db missing.

**Step 5 — the run (paid), then PR 5 (docs).** (1) `engage-smoke`: one headless session whose only prompt is to call coai
`providers`; W1 and W2 must hold (at most $1). (2) The quiet check, then `engage-run` once: $50, 75 min wall, 45 min stall;
ledger kind `pilot`. (3) `engage-check`; the team lead reads each evidence line by hand once. (4) PR 5:
`research/lang-v2/NOTE_engagement_pilot_<date>.md` generated from `engagement.json`, the status lines, the module documents.
After a verdict `instrument`: fix by a PR, and one more session only with the owner's word. After `not engaged`: no re-run.

## 6. Simpler forms, and why each is refused

| Form | Refused because |
|---|---|
| `coai-mcp` inside the agent box | parent §7 keeps the vendor sign-ins out of the agent box, and that box has no network |
| `coai-mcp` on the host, or coai's box in the host's network namespace | Codex reviewers "read anywhere and no flag removes the shell" (v1 E2 `:675-677`); a shared namespace reaches host loopback, abstract sockets and any host (v1 E2 `:260-262`) |
| The operator's own running coai | the same, and its data folder is not per session (parent §7) |
| A local model as the only reviewer | not the family's treatment; it leaves the vendor CLIs and their sign-ins untested |
| A fake reviewer in the paid session | the round would not be the treatment; used in free tests only |

## 7. Risks

- **A, outside text in a finding.** coai's box leaves only through the proxy to the measured vendor hosts and sees only the
  work tree and its data; the session is void; the bridge log and coai's session files are kept and read.
- **B, the sign-ins.** EP-D4; the existing token scan (`lib/token-scan.mjs`) runs over the stream, the bridge log and coai's
  session files after the session.
- **C, agent-written git config, attributes or hooks in coai's git.** EP-D6, T-EP3b.
- **D, rate limits.** The operator's own gates share the accounts; a starved round ends `not_reviewed` → verdict
  `instrument`. The session runs while no development gate runs; W2 just before the launch.
- **E, the rules ask for a PR.** The pinned rules tell the agent to open a pull request; `.agents/PROJECT.md` and the prompt
  say there is no remote. The check gates on neither delivery nor its absence.
- **F, the rules and coai's version.** The pinned rules were written for an older coai (`ask_human`, `ask_consultants`,
  holds); coai 2.2.0 has `consask` and no holds. A `not engaged` verdict can come from this gap; the note says so when the
  stream shows the agent looking for a tool coai does not have.

## 8. The task, and void

Task 04, C#. Q7's tasks 1 and 3 belong to the four-session process pilot of §11, have no workspace in the task repository,
and are outside "the same six tasks". Task 04 is the smallest web task (D16), Stage 1's web pilot task, accepted 5 of 5 on
both stacks at $0.83 and $0.84 (`research/lang-v2/RESULTS_lang_v2_stage1_2026-12-16.md`), with no flagged pair. C# because
the Node parity audit (E0) is not done, so a Node miss could mean "rules missing", not "not engaged". Void (D16).

## 9. Spend, time, growth

- **Spend:** the smoke at most $1; the session expected $8 to $25, hard stop $50; vendors "unknown (subscription)".
- **Session time:** 40 to 90 min expected against the 75 min wall; the plan round is early, so a session cut at the wall can
  still be judged.
- **Build:** PR 0 3-4 h, PR 1 8-12 h, PR 2 4-6 h, PR 3 6-8 h, PR 4 4-5 h, the run and PR 5 2-3 h: 27 to 38 agent hours. *(2026-12-19, parent entry 14.2: PR 2 is 19-25 h with the private copy, so the total is 42 to 57 agent hours)*
- **Growth:** one session folder (about 1.4 GB, parent *Growth*) plus coai's data folder (megabytes); kept for ever on the
  same disk; Stage 1's disk rule applies. Interrupted: `void: harness (interrupted)`, settled by the disposers; coai's box
  dies with its parent (`--die-with-parent`).

## 10. Test plan

T-EP1 … T-EP12 above, each watched failing first; the touched suites whole, plain and with `BENCH_REQUIRE_SANDBOX=1`; the
Stage 1 replay tests stay green (EP-D9).

## 11. What is NOT built

The GitHub broker and per-run bare repository (S7a, D42); the process runner, run bases, PATs, deploy key, rulesets and CI
(S7, E1.S7's process half); the 17-item compliance checker (S8); P0 and the full smoke set (S9); the parity audit and release
(E0); the process pre-registration, prompts registry and pairs; the anchor round; scoring of the pilot's tree; a second
session. The process clone as the generated tree of the frozen tag (D39, parent §7) is not used: the pilot's workspace
holds one task, which is enough for a void session.

## 12. Definition of Done

PR 0 to PR 4 merged; one session run; `engagement.json` holds one of the three verdicts; the note merged; the spend in the
ledger as pilot spend; the parent's status names the verdict. Then the Stage 2 epics are split, outside this document.
