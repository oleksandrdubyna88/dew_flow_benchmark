# PLAN — language comparison v2, E10 PR 3: the tests of the workspace, the prompt and the `engage` commands

> Status: **plan only, nothing implemented yet, 2026-12-19.** Scope: the test list (§12) of
> [PLAN_lang_comparison_v2_E10_pr3.md](PLAN_lang_comparison_v2_E10_pr3.md), in its own file to keep that spec under the size limit.

This file is one part of the PR 3 spec. It has no decision of its own: the goal, the design, the build order, the risks,
the owner question and the Definition of Done are in the spec, and `§` here means a section of the spec. It is read,
changed, reviewed and promoted with the spec. Paths with no folder are in `spikes/lang-explore/`; `mgb/` means
`spikes/minigit-bench/`; `conv/` means `.agents/conventions/` at the pin.

## 1. Rules for every test

- **Red first.** Each new test is seen red on `origin/main` `101fb0d1`, or on the PR's own earlier commit, for the reason
  written with it. The red output goes into the PR description.
- Helpers: `hostLacks`, `sandboxGate`, `tmpDir`, `fake-home.mjs` (`mgb/test/`), `coai-box-fixture.mjs`,
  `coai-real-fixture.mjs`, `stage-guard-fixture.mjs`. A sandbox test skips with a reason without bwrap and fails under
  `BENCH_REQUIRE_SANDBOX=1`.
- No test uses a login, the network, a vendor or the real token. No test reads a login file. Every test home is a temp
  folder. No test opens a held-out folder or a held-out key.
- **Two kinds of sources.** A *fixture* test builds its own small task repository in a temp folder (one stack folder of
  three files and a spec file) and an `engage` object whose shas are computed from that fixture; it always runs. A *real*
  test uses the bench's own rules checkout and the task repository named by `LANG_V2_TASK_REPO`; it skips with a reason
  when the rules checkout has no `node_modules` or the task repository is not given. The Definition of Done needs the real
  tests green on the operator's host.
- **Runs:** the two touched suites (`spikes/minigit-bench`, `spikes/lang-explore`) whole, plain and with
  `BENCH_REQUIRE_SANDBOX=1`, each under `systemd-run --user --scope -p MemoryMax=6G nice -n 19`; `leakcheck` and the line
  scan at exit 0; the Stage 1 replay tests and T-EP6 stay green.

## 2. E10's three tests, as E10 writes them

- **T-EP9** (sandbox, no network, `test/engage-workspace-box.test.mjs`; real sources; each command runs inside the real
  agent box through `sessionBoxArgv` with the plan of §5.4, an empty host list and the stub upstream, so a network call
  fails). Red on `main`: `lib/engage-workspace.mjs` does not exist. **Second red, recorded in the PR:** case (a) against a
  builder that commits the rules as plain files fails with "differs from the index gitlink missing" (F1).
  - (a) `node .agents/conventions/tools/rules.mjs check --repo .` in `box/work` exits 0 and prints `resolved` with `mode`
    `pinned submodule` and the pin.
  - (b) `node .claude/hooks/load-instructions.mjs` with `CLAUDE_PROJECT_DIR` = `box/work` exits 0; its output starts with
    the loaded sentence of the hook (`conv/settings/hooks/load-instructions.mjs:95`), does not hold "INCOMPLETE", and is
    under 10,000 bytes. The test reads the two sentences from the pinned hook's source, never from a typed copy.
  - (c) The three other hook entries of the pinned settings file (`ensure-user-guard.mjs`; `build-flags.mjs` with a `Bash`
    tool input on stdin; `subagent-model.mjs` with an `Agent` tool input) each exit 0 in the box within their timeout,
    with the environment of §5.4.
  - (d) `git rev-parse HEAD:csharp/04-rule-api` is `engage.json`'s `stackTreeSha1` (Stage 1's tree, F6);
    `HEAD:.claude/hooks` and `HEAD:.claude/settings.json` are the pin's two shas; `HEAD:todo/tasks/04-rule-api.md` is
    `specBlobSha1`; `HEAD^{tree}` is `workspace.treeSha1`. The host computes the pin's two shas again with `git -C
    .agents/conventions rev-parse <pin>:settings/hooks` and `<pin>:settings/settings.json`.
  - (e) `git status --porcelain` prints nothing; `git remote` prints nothing; `git rev-list --count HEAD` is 1; the branch
    is `run/<rid>/main`; `git ls-tree HEAD .agents/conventions` is mode `160000` with the pin.
  - (f) A worktree: `git worktree add ../wt/t -b feat/t`, then `git submodule update --init .agents/conventions` there (no
    flag), then `rules.mjs check --repo ../wt/t` exits 0. A write to `box/wt` works; a write to `box/conventions.git` and
    to `box/node_modules` fails (read-only).
  - (g) `rules.mjs read --repo . --task plan --only common.coai-review-gate` exits 0, its output holds the `BEGIN RULE
    common.coai-review-gate` line, and its size (measured: 12,215 bytes) is under the named constant
    `CLI_INLINE_LIMIT_BYTES`. **Not verified in this spec:** the value of the CLI's inline limit for one tool result. The
    builder takes it from CLI 2.1.329's documentation or source and writes the constant with that source; R2 also
    counts a result that the CLI wrote to a file, so a wrong constant cannot change the verdict.
  - (h) `node .agents/conventions/tools/plan-lifecycle.mjs` in `box/work` exits 0 with no finding.
  - (i) In the stack folder, `bash build.sh` exits 0 with no network (Stage 1's seeded caches). This case needs the pinned
    SDK and the cache snapshots; it skips with a reason without them.
- **T-EP10** (unit, `test/engage-prompt.test.mjs`). Red on `main`: `lib/engage-prompt.mjs` does not exist.
  - (a) `inputs/engage/prompt-source.txt` is the parent's §4.5 "Process" block at `prompt.source.commit`: the test cuts
    the block from `git show <commit>:todo/PLAN_lang_comparison_v2.md` with `cutQuote` and compares the bytes; the
    file's sha256 is the pin.
  - (b) Each `from` of `REPLACEMENTS` is in the source exactly once (white space read as one space); there are six.
  - (c) `pilotTemplate(source)` hashes to `prompt.templateSha256`. A word-level difference of the source and the template
    touches only the six sentences of §6: every other sentence of the source is in the template, unchanged.
  - (d) The words "pull request", "CI", "merge" and "merged" are not in the template (whole words, any case), except in
    P2's "no pull request and no CI".
  - (e) P2's replacement holds E10's sentence word for word: the test reads it from
    `todo/PLAN_lang_comparison_v2_E10_engage.md` (the quoted sentence of its PR 3 paragraph).
  - (f) `pilotPrompt` fills the four slots; no `{` is left; the stack sentence is `prompts-lang.json`'s
    `tasks.04.csharp.stackSentence`; `inputs/engage/prompt.txt` equals the result and hashes to `prompt.sha256`.
  - (g) A changed byte in `prompt.txt`, in the source or in a replacement gives a named problem from `engageProblems`.
  - (h) `smoke-prompt.txt` hashes to `prompt.smokeSha256` and names `mcp__coai__providers`.
- **T-EP11** (stub CLI, sandbox, `test/engage-rehearse.test.mjs`). Red on `main`: `explore.mjs engage-rehearse` is an
  unknown command (exit 4).
  - (a) Fixture sources, `--coai stub`: `main(['engage-rehearse', '--coai', 'stub'], seams)` exits 0; the `r-` root has
    `rehearsal.json` with every check `ok`; the ledger has exactly one line, kind `rehearsal`, $0; the stream's init has
    `coai` `connected`; the `review_code` under the writer was refused with `copy-torn` and the later one was forwarded;
    the copy-count lines name every key of `COPY_BOUNDS`.
  - (b) The same with one bound of the seam set below the measured count: the rehearsal exits 5 and names the count.
  - (c) **The second `engage-run` on the same claim is refused.** With a stub harness (the stub CLI, the stub upstream, a
    fake token home, the seams of `main`): the first `engage-run` writes `run.claim` and `run.json`; the second exits 4
    with "this root's session is settled" and starts no box (the spawn seam counts 0 calls); the claim file's bytes are
    unchanged. While the first is held open (`STUB_HOLD_MS`), a second call exits 4 with "a launch of this root is
    running" and starts nothing.
  - (d) Real sources and `--coai real` (the pinned `coai-mcp` and `COAI_FAKECLI`; skips with a reason without them): the
    rehearsal of §10 exits 0, the build step has exit 0, and `coai-db/coai.db` holds the rounds. This is the run whose
    output goes into the PR description.

## 3. The other tests of PR 3

- **T-EP17** (unit, `test/engage-inputs.test.mjs`). Red on `main`: `inputs/engage.json` does not exist.
  - `engageProblems` is empty for the committed file on the operator's host (the parts that need a missing source are
    reported as "not checked: <reason>", never as passed).
  - `taskRepo.workspaceCommit` equals `specStates.freeze.workspaceCommit` of `spikes/lang-bench/inputs/specs.json` and
    `PINNED_TASK_SHA`; `conventions.sha` equals the bench's gitlink (`git ls-tree HEAD .agents/conventions`); the caps
    equal `inputs/explore.json`'s; `coai.pinSha256`, `settingsSha256` and `hostsSha256` equal the sha256 of PR 1's three
    input files; each `files` sha256 equals its source file; the two package versions equal `conv/package-lock.json`.
  - One changed value at a time (a table of every key): each gives exactly one problem that names the key.
  - An unknown key in the file is a problem; a missing key is a problem.
- **T-EP18** (unit, `test/engage-workspace.test.mjs`; fixture sources; git with a temp home). Red on `main`: the module
  does not exist.
  - Two builds in two folders give the same `HEAD` and the same `HEAD^{tree}`; the tree has exactly the paths of §5.1.
  - The work tree is clean; no remote; one commit; `.git/config` has `submodule..agents/conventions.url` = the session's
    mirror; the object format is sha1 and the ref format is files.
  - Refused, each with a named reason and with `box/work` removed: a `box/work` that is not empty; a rules source whose
    `HEAD` is not the pin; a rules source with a changed file; a task repository that lacks W; a stack folder whose tree
    sha is not the pin's (one changed byte; one added file; one changed execute bit); a template whose sha256 is not
    the pin; a package whose tree sha256 is not the pin; a mirror whose `HEAD` is not the pin.
  - The host's git calls carry `GIT_CONFIG_GLOBAL=/dev/null` and `GIT_CONFIG_NOSYSTEM=1` and no value of the parent's
    environment (a recording `run` seam); each has a timeout.
  - The private copy of the built workspace (PR 2's real copy box; sandbox): `ok`; the copy has no `.git` below the
    top and no `modules/`; `git status --porcelain` in the copy lists nothing under `.agents/conventions`; the counts are
    under half of every bound.
- **T-EP19** (unit, `mgb/test/session-launch.test.mjs`, `mgb/test/readback.test.mjs`). Red on `main`: `sessionBoxArgv`
  drops the two keys, and a `permissionMode` of `acceptEdits` is a mismatch for every plan.
  - W8: a plan with `extraRw` and `extraRo` gives an argv with one `--bind` and one `--ro-bind` pair for each path; a
    plan with neither gives the argv of `main` (T-EP6's fixture, byte-equal).
  - W9: `expected.permissionModes` `['default', 'acceptEdits']` accepts both and refuses `bypassPermissions` with a
    mismatch that names the list; with no `permissionModes` the read-back accepts `default` only, as on `main`.
  - `engagePlan` (in `test/engage-plan.test.mjs`): `allow` is `[]`, `hideGh` is true, `extraRw` is `[layout.wt]`, the three
    git keys and `AGENT_MODELS_MOD` are in `envExtra`, no key of `AGENT_ENV_KEYS` is replaced, `coai.login` is `agy` and
    no test seam is set (`seamsRefusal` is null).
- **T-EP20** (unit, `test/engage-commands.test.mjs`; every paid seam is a counter that must stay at 0). Red on `main`: the
  five commands are unknown.
  - `engage-init`: each refusal of §9.2, one at a time; a good call writes `root.json` with the harness identity, and
    `proof/` is gone; a second root on the same day gets another id.
  - `engage-smoke` and `engage-run`: without `--live`, without `--quiet-confirmed`, with a root of another harness
    identity, with a changed `engage.json`, with an old login (the seam's clock), with no owner line, with a prompt
    file that does not hash to its pin: exit 4, nothing started, no ledger line, no claim. `engage-run` with no passing
    smoke: exit 4. `engage-smoke` after `smokeMax` smokes, after a passing smoke, and after a claim: exit 4.
  - A failed W2 (the seam answers exit 1): exit 2, no session folder, no claim, no charge.
  - The owner line: `ownerLines` accepts the one form and refuses a line with no date, an unknown scope or no quoted
    words; `launchAllowed` is false with no `engage-pilot` line; false for a second root when the first holds a claim
    and no `engage-after:<first id>` line exists; true with that line; a line for another id does not count.
  - `engage-check`: no `run.json` → 4; a `live` claim → 4; a settled root → `derived/inventory.json` lists each input with
    its size and sha256, a missing input is listed as missing, and the command exits 4 with the "not built" sentence;
    with a fake `io.judge` the command returns the judge's exit code.
  - The imports: no `engage-*` module and no module it reaches imports a module whose name holds `heldout`, `score`,
    `oracle` or `mutant` (a scan of the import graph); `REEXEC` holds the three commands that start a session.
  - Two engage commands at once: the second exits 4 on `engage.lock`.
- **T-EP21** (unit, `test/engage-claim.test.mjs`, `test/engage-settle.test.mjs`). Red on `main`: the modules do not exist.
  - `writeClaim` twice: the second fails and the file's bytes are the first's; the mode is 0600.
  - `claimState`: `none`; `live` (this process's pid and start time); `dead` (a pid that is gone; and this pid with
    another start time, so a reused pid is `dead`); `settled` (with `run.json`).
  - `settleSession` on a finished session fixture: one ledger line of kind `pilot` with the broker's spend; `run.json`
    has `data: false`; a second call adds no line and returns the same record.
  - A signal: `launchSession` aborted by the seam → `run.json` has `outcome: 'void: harness (interrupted)'` and
    `interrupted: true`; exit 130.
  - A dead harness: a root with a claim of a dead pair, a session folder with a broker log of two calls and no
    `meta.json` → `engage-run` starts nothing, calls `endSurvivors` for both cells and `copyCoaiDb` (recording seams),
    writes the lower-bound spend once, `run.json` has `noMeta: true`, exit 2. A second `engage-run` exits 4 ("settled").
  - A token shape planted in the bridge log fixture: `run.json` has the count and the place, never the text.
- **T-EP22** (unit and sandbox, `test/engage-providers.test.mjs`, `test/engage-facts.test.mjs`). Red on `main`:
  `startCoaiBox` has no `args`, and the modules do not exist.
  - `coaiBoxArgv` with `args: ['--providers']` ends with the pinned program and that one argument; with a test
    `command` and `args` the call is refused; the default argv is byte-equal to `main`'s.
  - `runProviders` (sandbox; the stub MCP program as the box's command through a test seam, no login): `w2/<n>.json`
    has `exit`, `stdout` and the two shas; a run over 120 s is stopped and recorded as failed; nothing of it is left
    running; a second run makes `w2/2/` and does not touch `w2/1/`.
  - `w2Fact` (E10 W2): true only for exit 0 and an output that shows an enabled provider of the settings snapshot with
    its CLI found and a usable sign-in; false, with the reason, for a missing file, for exit 1, for an empty list, for a
    provider that the snapshot does not hold, and for a provider with no CLI or no sign-in. The output fixtures are
    made by the pinned `coai-mcp --providers` with coai's fake CLI, never typed.
  - `w1Fact` (E10 W1): true for an init line with exactly one MCP server, `coai`, `connected`, and `ToolSearch` in the
    tools; false, with the reason, for `pending`, `failed`, a second server and no `ToolSearch`.
  - `r1Seen`: true for a stream fixture with a `hook_response` line that holds the loaded sentence; false for the
    INCOMPLETE text, for no hook line, and for the sentence in a line that is not a session-start hook line.
- **T-EP23** (unit, `test/process-stub.test.mjs`). Red on `main`: the stub fails on an item with no `name`.
  - A `run` item runs its argv in its `cwd` and writes `STUB_STEP run exit=<n>`; a non-zero exit is reported and the
    list goes on; a `run` over its bound is killed with its tree.
  - A `background` item does not block the next item; `wait` returns when it ends; at the stub's end no child is left.
  - A list with MCP calls only gives the stderr lines of `main` (T-EP8's fixture is unchanged).

## 4. Test files and helpers

New: `test/engage-fixture.mjs` (the fixture task repository, the fixture `engage` object with computed shas, a fake
rules source made from the bench's own checkout with `git clone`, the command seams with counters). Moved:
`test/coai-stub-mcp.mjs` → `rehearsal/coai-stub-mcp.mjs`; `fakeView` and `FAKE_ANSWER` → `lib/engage-rehearse-coai.mjs`
(`test/coai-real-fixture.mjs` imports them; `test/coai-real.test.mjs` stays green unchanged). Every new test file is
under 400 lines; a longer one is split by its subject.
