# Measured lessons — the evidence this benchmark is built on

> Status: **carried over 2026-08-14** from an earlier measurement programme run against a different
> codebase (the DewFlow / `claudeRag` monorepo, eval series 1–8, roughly 2026-07 … 2026-08). That
> repository is **out of scope for this project and is not touched**; this document exists so nothing
> here depends on having it checked out.
>
> Every number below was produced by a run, not by reasoning. They are reproduced because each one
> either **refutes something plausible** or **explains a guard** in
> [todo/PLAN_rag_bench_repo.md](../todo/PLAN_rag_bench_repo.md) and in the domain types. Read this
> before proposing a shortcut: most attractive shortcuts here have already been measured and lost.
>
> **What does not transfer.** The absolute quality numbers are about one engine, one corpus and one task
> set. Nothing here says "your retrieval should score 88/182". What transfers is the **shape of the
> failures** — and those turned out to be properties of measurement, not of that engine.

## 1. A sweep finds winners that are not there

Three separate configurations were chosen on convincing evidence and then reversed by a wider check.

| chosen on | reversed by |
|---|---|
| Reranker pool 20 beat the shipped 50 on a 50-task grid: **32 matched / ΣMRR 1.628** against **29 / 1.352** (pool 10 scored 29/1.612, reranker off 29/1.552) | The full set, 64 tasks / 182 expectations: **pool 50 = 88/182, pool 20 = 80/182**; the opaque-name slice 31 against 25, the architecture slice 8 against 5. A narrow pool sharpens a single-target answer and starves a multi-target one |
| Filtering the semantic channel to opaque-named members — "the first configuration that improves both sides instead of trading one for the other" — **60/107** against 59 (all) and 51 (off) | The same flag on the full set two days later: **64/182 against 88/182**. It gutted the very slice it existed to protect (opaque 31 → 14, coverage 62 % → 28 %), and was reverted within the hour |
| A 28-cell grid of signal combinations × query registers was expected to separate the registers | Predicted **flat before it ran**, and was. The prediction was recorded in advance precisely so flatness would read as a confirmation rather than a disappointment |

**And a fourth, 2026-08-22 — the first this benchmark produced about ITSELF.** A tool lane with an ordering
doctrine was measured against the same lane without one on the 9-question `code-lookup` group: 6 against 7,
recorded the same day as *"the doctrine is inert — it was redundant"*. The full 26-question bank reversed it
within hours: **18 against 14**, and `code-lookup` turned out to be the ONE group of six where the doctrine
loses. Its entire margin lives in `bug-root-cause`, 6 against 2 on seven questions.

Two things make this one worth more than the three above. First, **repeat noise had been measured at
literally zero** — nine questions x five repeats, no verdict flipped and every question produced ONE distinct
tool-call sequence — so neither number was jitter and the slice was simply not the population. A stable
instrument does not protect you from a narrow one. Second, **the call ledger explained it and the scores
could not**: both lanes locate before reading (0 of 32 legs opened with a blind read), so the doctrine's
stated claim really was redundant — what it actually changes is engagement. Undirected, the FAILING legs
averaged **0.5 tool calls**: four tools offered and the model answered from its weights anyway. Directed, 4.1
even when failing. The doctrine removes a *don't bother* failure mode rather than reordering anything, which
is why it is worth four legs on "why does Y happen" and nothing on "where is X".

**What this buys the design.** Repeats defend against variance *within* one configuration; the
selection/held-out split defends against choosing *among many*. They are different guards and this
benchmark carries both. A configuration that won only on the half that selected it renders as
`Unproven` — not as "worse", and not as a result.

The second row also carries the sharper lesson: **a measurement is only valid against the corpus it
ran on.** The reversal was not a mistake in either run; 3 234 members had been re-described in
between, and the flag and the signal had come to select against each other. Everything measured before
that point reverted to being a hypothesis. This is why the target here is `(repoUrl, commitSha)`.

## 2. Ranking cannot fix what admission never let in

With the reranker off and the candidate pool read to its end, ten natural-language queries returned
**126–145 candidates out of 7 239, and the target was in none of them for 9 of 10** (the tenth sat at
rank 14).

> No reranker, no fusion reweighting and no rescoring can promote a member that never enters the
> candidate set — this closes a whole class of proposed fixes.

Two things follow. First, a probe that answers "recall or ranking?" is worth having **as a by-product
of every run**, which is what the white-box funnel is for; obtaining that answer once cost a
purpose-built expedition. Second, a first probe at `limit=100` proved nothing because the pipeline
silently capped the response at 20 through the reranker's return count — **read the raw fused list,
not the reranked response, when asking a recall question.**

Related, and measured on the same results: asked at *file* granularity instead of *member*
granularity, the same searches answer roughly twice as well in every category — the architecture slice
goes 3 % → 35 % inside a window of 20, and 19 % → 71 % read to full depth. That is a property of
granularity, not of conceptual questions.

## 3. Cost, ceilings and the ways a run lies about itself

| observation | consequence for this benchmark |
|---|---|
| A reranker row with an **empty model id** did not fall back to "the local model" — it resolved to the installation's system default, a paid cloud model, and an arm labelled "local, $0" was one invocation from billing ~100 requests | `ModelRef.Parse` refuses an unset id. Never a fallback |
| A context-compaction ceiling was configured, believed and reasoned from for a whole series; it was a knob of the *local tool loop* and reached **no CLI arm at all**, so a real degradation was attributed to a flooded window that never happened | `Budget` records the runtime that **accepted** it; unverified says so |
| A stale pinned port left the cross-encoder **dead for four arms** — `reranker = 0, sent = 0` — while the settings page still read `CrossEncoder`. Only a search response exposed it | Engine capability is declared and echoed, never assumed. A run records the engine and index fingerprint that actually served it |
| The eval command without an explicit run id wrote into *the project's newest run whatever its status*, and honoured `--label` only on a path it never took: **~14 evaluations overwrote each other in one session** | There is no implicit run selection. A command creates a run or names one |
| Repeat spread reached **4 points — the same magnitude as the effects being chased**; repeated control legs of one configuration diverged by up to **65 % on input tokens** | `n = 1` cannot rank. The report refuses to |
| Balancing leg order by the repeat index alone deals **2:1 at odd repeat counts**, identically for every question, so the bias never averages out | `Matrix` rotates on a global slot counter; a test reproduces the naive scheme |
| A refused tool call and an executed one were indistinguishable, because the ledger recorded a result's **length** rather than its outcome. A read-only guarantee was asserted on that basis for months and was false | `ToolCall.Refused` is a field, and "not captured" is a distinct state from "empty" |

## 4. What retrieval was and was not worth

Reported because it shapes what is worth *measuring*, not because it settles anything here.

- **Tools against no tools, same model, same questions, same turn cap**: a plain-filesystem tool set
  scored **36/63** against a full retrieval surface's **37/63**, while retrieval cost **52 % more
  wall-clock**. One question inverted it violently in the other direction (8/8 in 254 s against 0/8 in
  1 058 s), which is why per-task columns matter more than totals.
- **The same four tools behind a different surface shape** scored **4/63** — nine times worse — from
  the form of the surface alone. Surface shape is a variable, hence lanes.
- **Two engines compared across three models** came out indistinguishable; the cheap model on the
  cheap engine bought ~90 % of the expensive result for ~20 % of the money. Series cost: $164.16.
- **An LLM re-scorer reading full descriptions** lost to a cross-encoder **70/182 against 85** — and 15
  expectations stopped being *found* at all, not merely reordered.

**Read this section with its confound stated, because it is a large one.** Every number above came from
a **single small repository the same team wrote**, so "retrieval bought one point out of sixty-three" may
be a property of the *corpus* rather than of retrieval: on a small tree `grep` is cheap, and cheap `grep`
is precisely the condition under which retrieval cannot win. The direction on a large unfamiliar
codebase is **not predicted** — `grep` gets dearer with size, which helps retrieval, while retrieval also
gets *worse* with size, which does not: published work has measured embedders collapsing from 71.7/96.9
to **20.3/48.0** when moved into an agentic setting, with Recall@100 falling on dense repositories.

This is the strongest single argument for the design in [the plan](../todo/PLAN_rag_bench_repo.md): the
target is a **parameter**, and a finding that has only ever been reproduced on one corpus is a hypothesis
about that corpus until it is run against another.

**And there is no public set to borrow.** Of the repository-QA benchmarks surveyed, every one is Python;
the only C# set found is patch-and-test rather than question-answering. So the **methodology** can be
borrowed — a pull-request → gold-answer → discrete-facts pipeline, whose last step is exactly what an
`AnswerContains` expectation already is — but the data has to be authored. Two properties belong on every
authored question and both are cheap to forget: a seed change **newer than any plausible training
cutoff**, and a deliberate **memorisation trap** — a question whose obvious answer is the well-known one
and whose correct answer is not.

## 4b. Reading saturates; fixing does not (2026-08-15)

Measured against `dotnet/aspnetcore` on a reading set built to be hard — chain depth, precision plus
rewrite, breadth over three implementations, diagnosis from a symptom:

| task | shape | Opus | threshold ≤80 % reached? |
|---|---|---|---|
| q1 | chain depth | 9,9,8,9 of 9 | no |
| q2 | precision + rewrite | 17–19 of 19 | no |
| q3 | breadth, three implementations | 23/23 twice | no |
| q4 | diagnosis from a symptom | 17/18 | no |

The single miss is worth recording because it is the honest kind: both DI files carrying
`AddAuthorization` were named line by line, and only the first link was absent — that
`AddInteractiveServerComponents` pulls in `AddSignalR`, which is why those calls execute at all. Verified
from the call ledger that no leg reached the internet.

**A subject that answers perfectly measures its own ceiling and nothing else.** So the reading lane keeps
its value as a regression guard and stops being the interesting question; the discriminator is fixing a
real bug, where the scoring is mechanical rather than judged.

### And an issue tracker is not evidence about a tree

The fix intended for issue #51132 turned out to be **already implemented on HEAD** — as a warning, commit
`294cab2f9b`, six days before the task was picked. The bug was formally open and half-closed quietly.

Two consequences, both now design constraints rather than anecdotes: a task must verify its bug
**reproduces at the pinned commit**, and this is a second independent argument for measuring a pinned
checkout rather than trusting anything about a model's weights — the tracker and the tree disagreed, and
only one of them can be run.

### The trap that produces a false red

During the pilot the working tree was restored but the **binary** was not rebuilt, so it still carried
the fix. A solver invoked with `--no-build` would have been handed a passing tree described as failing,
and would have "fixed" a bug that was not there. Rebuild to the buggy state and confirm the failure
before handing over. Cycle cost measured: rebuild ~7 s, tests ~90 ms.

## 4c. The no-tools floor on Polly is zero, and that is the number the suite needed (2026-08-15)

The first live run this harness ever executed, and its first result is about the SUITE rather than the
subject. `bench run` against `App-vNext/Polly@a603169f`, `polly-smoke` (3 questions), one local model,
lane `no-tools`, two repeats:

| | legs | passed every expectation |
|---|---|---|
| `qwen2.5-coder-14b-uncensored_64kv` · no tools | 6 settled, 0 abandoned | **0** |

Zero is the good outcome here. A no-tools lane is a mechanical **memorisation check**: the subject
answers from its weights and nothing else, so a pass would mean the question is answerable without ever
reading the tree — and a question like that measures training data, not retrieval. Both repeats agreed on
every leg, so the floor is stable rather than lucky.

What the answers actually said is the stronger evidence:

- *circuit-open-condition* — the model answered about **electrical** circuit breakers ("excessive current",
  "overvoltage"). The question names no library, and without a tree there is nothing to disambiguate it.
- *retry-jitter-formula* — a generic Python `exponential_backoff_with_jitter` with an independent random
  factor per attempt. Which is precisely the wrong mechanism: Polly's is decorrelated and carries state
  between attempts.
- *timeout-vs-caller-cancellation* — hedged across Java, C# and "the framework being used".

The `AnswerExcludes 'consecutive'` trap fired on both repeats: the textbook answer ("a number of
consecutive failures") is exactly what a subject with no access to `AdvancedCircuitBehavior` produces, and
the trap was written to catch it. **A trap that never fires is not evidence that it works.**

### The reason line has to be readable in one pass

The same run printed, for a required term that was MISSING:

```
'throughput' was absent, and must not have been
```

Grammatically an elision of "must not have been absent" — and it parses just as easily as "was present and
must not have been", the opposite verdict. The first consumer of this output is an agent. Fixed to say what
the answer had to do rather than what must not have been: `'throughput' was absent, and the answer had to
contain it`. **Never write a verdict whose two readings are opposite conclusions.**

## 4d. A model marking its own homework passed every answer it got wrong (2026-08-15)

The arbiter went in the same day as the first live run, so the first thing it was pointed at was that run's
six legs — three Polly questions, two repeats, one local subject with no tools, every answer already stored.
Two arbiters read the SAME six answers, at temperature 0 with a fixed seed, over the same prompt:

| arbiter | relationship to the subject | verdict |
|---|---|---|
| `Gemma4-26B-A4B-Uncensored_vk64` | independent | **0 of 6 pass** |
| `qwen2.5-coder-14b-uncensored_64kv` | **is the subject** | **6 of 6 pass** |

Total disagreement, in the direction anyone would have predicted and at a size nobody would have guessed:
not a lean, a reversal. The mechanical scorer and the independent arbiter agree exactly (0 of 6), and the
independent arbiter's reasons name the actual defect — *"describes physical electrical circuit breakers,
whereas the reference describes a specific software implementation"*, *"provides a generic implementation
instead of naming the specific functions (`DecorrelatedJitterBackoffV2`)"*. The self-judge read the same
answer as *"describes the mechanism of computing the delay between attempts…"* and passed it.

Six legs, three questions, one model pair, one prompt — so this measures THIS pair, not self-judging in
general. It is enough for the design consequence, which was already in the code and now has a number behind
it: **every verdict carries `selfJudged` in its metadata and the runner counts them separately**, so a
report cannot quietly average an independent reading together with a self-issued one. Self-judging is not
refused — it is a legitimate reading, and one this project will want when a model is the only arbiter
available — but it is not the SAME reading, and the schema has to be able to say which it was after the
fact rather than only while someone is watching.

The mechanical scorer is what makes this legible at all. Had the run been judged only, the two arbiters
would be two opinions with no third thing to check them against; because the deterministic score sits
beside them in the same result, one of the two is demonstrably the outlier.

## 5. How agents actually search

A model working with no retrieval tools, five tasks, every call recorded: **not one of 37 searches was
in natural language.** Every opening move was an alternation of guessed CamelCase identifiers, often
followed by a structural glob, with documentation consulted second and searched by heading regex.

Replaying those wordings against a semantic pipeline beside the hand-authored concept sentences: the
same recall (3 of 9 targets each), differing only in rank (MRR 0.094 against 0.064).

**Consequences here.** The register a question is *authored* in is not the register it will be *asked*
in, so a lane's preamble is part of its identity. And a benchmark whose questions are all written in
polished prose is measuring a register its consumer does not use.

## 6. Where the time went

From one instrumented arm (10 questions, per-call latency recorded):

| channel | calls | median | total |
|---|---|---|---|
| semantic search | 39 | **7 996 ms** | **332.1 s** |
| doc search | 8 | 894 ms | 14.9 s |
| graph calls | 3 | 433 ms | 8.0 s |
| file read | 63 | 13 ms | 1.1 s |

The same model's no-retrieval arm spent **16.7 s in total** across all of its tools.

Component timings, warm, same query: embedding **0.38 s** on the integrated GPU against 0.23 s on the
discrete card; **cross-encoder rerank of 20 documents: 3.5–3.8 s** (2.2 s on the discrete card).
Measured components summed to ~4.3 s of an ~8 s call — **roughly half was never attributed**, and the
instrument that should have shown it printed the *sum of the stages it knew about* and called that the
total. A sum cannot show a missing part.

**Two retracted explanations, both plausible, both wrong**, recorded because the pattern is the point:
"search is slow because it runs on the integrated GPU" was wrong by an order of magnitude (the whole
card difference on the embed is 0.15 s), and "the literal search is slow because of a full tree walk"
was wrong too — the walk was 250 ms of an 11 220 ms call; the cost was reading 1.7 GB, of which 1.66 GB
was a gitignored build tree. Both were settled by measuring components before optimising.

**Consequence here.** Time is reported in three buckets — tools, thinking, infrastructure wait — and
the third exists because a busy accelerator otherwise reads as a slow model.

## 7. The synthetic asset can be quietly poisoned

An audit of 7 086 described members and 34 736 generated questions found the generator **copying the
prompt's own illustrative examples**: 43 % of members carried at least one verbatim template sentence,
26 % had nothing else, and **11 617 of 34 736 stored question rows were one of five sentences** (one of
them stored 2 536 times). Those vectors were live and serving searches.

**Consequence here.** Any generated asset gets a hygiene gate before it is measured, and a null result
from a poisoned asset is a verdict on the asset, not on the mechanism. The offline bake-off pattern —
score candidate prompts against stored material without writing to the index — cost $0 and is the
right shape for that check.

## 7a. A required check that never starts blocks every merge (2026-12-02)

From about 22:50 UTC on 2026-12-02, every run of `pr-title.yml` (then on `pull_request_target`) ended in
startup_failure with **zero jobs**, and the run page blamed "a workflow file issue" for a file that had not changed.
Cause: GitHub's new default blocks `pull_request_target` in public repositories. The required check
`pr · semantic title` never appeared, so pull requests #268 to #270 and #272 could not merge, also with `--admin`
(admins are enforced). Measured RED and GREEN on GitHub itself: the old trigger failed on every pull request from
22:55 on; the same job on `pull_request` (#271) ran and passed on its first event.

**The guard this weakens, and why it is accepted.** Under `pull_request` the workflow file is the branch's own, so a
pull request that edits `pr-title.yml` can change its own title check; `pull_request_target` read it from `main`. The
check is a style rule for the history line, not a security control: it reads the title with a read-only token, checks
out nothing, and an edit of the workflow shows in the diff the merge is judged on. The alternative, an Actions event
policy that allows `pull_request_target` again, is a repository setting outside the code.

## 7b. A path only a paid run takes was never run before the first paid launch (2026-12-05)

The first paid unit of Stage 1 (series `x-20261205-ff18`, the A/A) stopped before its launch with
`ERR_INVALID_ARG_TYPE` from `registeredEntry`: nothing was launched and nothing was charged. The slot's backup check
(`backupRefusal`, `lib/stage-heldout.mjs`) read `heldout.frozenFile` as given, and the command line never gives it
(`heldoutBase` names it only for a test seam); every other held-out operation fills it through `ctxOf`. The tests passed
because every test gives `frozenFile`; the rehearsal passed because a rehearsal series skips the held-out folder
(`underHeldout`). RED: a slot given the command line's context (no `frozenFile`) threw the same error; GREEN: the check
takes `ctxOf`'s defaults and refuses with a sentence; RED again with the old line. A free check on the real home then
ran task 05's slot with a function that does nothing: the folder was opened from the archive, present in the slot, and
removed after it. **The lesson:** a seam that tests always fill is a default nobody tests; a path that only a paid run
takes needs one test given exactly what the command line gives. The fix reaches the series as an instrument amendment
(F3 §6 step P, item 6: the fix on `main`, a dated `instrument | harness:` line, `stage-sync --accept-harness`), before
any data session. **A second one, the same day:** after the fix was accepted, the A/A was planned and the preflight's mask read-back threw
`Cannot read properties of undefined (reading 'csharpHigh')`: it took the masks from the quick run's random `draw`, which
a Stage 1 series does not have (its schedule gives each session its mask). A rehearsal passes no mask probe, so this path
too had never run. Nothing was launched or charged; the masks now come from the unit's planned sessions in the run-map.

## 7c. Starting the first paid series on 2026-12-05: four things the rehearsals could not show

1. **The 2 TB drive as Windows mounted it could not hold a series.**
   - E: in WSL is drvfs (9p). It has no Unix sockets ("Operation not supported"), it ignores file modes, and it is
     case-insensitive. The sandbox and the broker need all three.
   - The series root now lives on an ext4 disk image on E: (`E:\lang-v2\lang-v2.vhdx`, label `langv2`). It is attached
     with `wsl --mount --vhd ... --bare` and bound at `~/rsd/lang-v2/explore`. The old root is kept as
     `explore.pre-langv2-20261205`; the copy was checked by a second rsync pass that found nothing left to copy.
   - After a Windows restart, the owner attaches the disk again (an admin step), then runs
     `~/rsd/lang-v2/tools/langv2-disk-remount.sh` with `sudo` in a WSL terminal. `wsl -u root` from PowerShell does not
     work: it runs in a mount namespace of its own, so its mounts are invisible to the user's sessions.
2. **`stage-init` and `stage-sync` blocked each other.**
   - The owner's go line (PR 8) merged before `stage-init` ran. `stage-init` refuses an amendable file that is not
     `origin/main`'s blob. `stage-sync` refuses when no paid series exists yet.
   - The exported `stageSync` skips the series check when it is given no `series`. Called once that way, it made exactly
     the commit `stage-sync` would make (`amendments.md` only). After that, `stage-init` made `x-20261205-ff18`.
   - Todo: `stage-init` should take the amendable files from `main` itself, or `stage-sync` should run before the first
     series.
3. **`stage-sync --accept-harness` counted the rehearsals' stub sessions.**
   - `frozenProblem` (`lib/stage-prereg-commands.mjs`) reads every Stage 1 series of the explore root. The branch check
     beside it (`seriesFacts`) reads only the paid ones.
   - The two rehearsals (`r-20261119-3b67`, and `r-20261120-69d1` of step T) hold 12 stub sessions each, so the
     acceptance said the instrument was frozen. A rehearsal never runs from the series' branch.
   - Following the plan's own rule (a rehearsal is no data and leaves the root once PR 7's tools have read it), both
     were moved, whole, to `/mnt/langv2/rehearsals/` (29722 and 29721 files, counted before and after). G-14 of
     `pilot-verdicts` now needs `--rehearsal /mnt/langv2/rehearsals/r-20261120-69d1`.
   - Todo: `frozenProblem` over `paidStageSeriesDirs`, with its own test. It is a harness file, so it waits until
     nothing paid runs.
4. **Long timed tests fail under load from other sessions.**
   - At load averages of 19 to 40 on 14 CPUs, each whole run failed a different long test:
     - the heldout-real mutant test, with a different mutant each run;
     - the rehearsal of task 03;
     - the pilot loop;
     - v1's quiet-wait cancel and phase sampler;
     - lang-bench's Python group kill.
   - `main`'s own code failed the same mutant test under the same load. Every one passed on rerun at a load average of
     about 8.
   - A whole run counts only at a quiet moment; a failure seen under load is rerun alone before it is called a defect.
   - Git over SSH from WSL also hung at times (two `stage-init` fetches stopped at 120 s). The series commands then
     reached GitHub over HTTPS through `GIT_CONFIG_COUNT`/`url.<https>.insteadOf` in the environment of each command,
     with the repository's configuration unchanged.

## 7d. The first Stage 1 pilot was NO GO (2026-12-05), and one of its rows could never hold

The pilot of series `x-20261205-ff18` ran its six sessions ($7.05, void spend; every session 100 % of the visible and
the held-out cases). `pilot-verdicts.mjs` said **NO GO**:

1. **G-6 and G-11 missed on the A/A twins only.** The machine is shared with other agent sessions; after an hour with no
   quiet window the owner had the units started anyway (`--accept-noisy`, "the PC will never be free"). The twins
   started in a busy afternoon (`started not quiet`, a 7.2 s sampler gap); the two pilot pairs passed the quiet check at
   their launch in the evening. The unattributed share of the wall follows the load: 0.5 % with no foreign load,
   1 to 3 % with some, 5.5 % and 34.5 % for the twins. **The lesson:** a quiet window exists on this machine, but not on
   demand; a unit started noisy cannot reach GO (G-11 asks for the quiet check), so noisy starts buy nothing in a pilot.
   Also seen as a launch blocker: `foreign-agent`, the `codex exec` of coai consults, this session's own among them.
2. **G-7 could never hold in Stage 1.** Its registered evidence asks that every `quality` entry of a twin's record be
   known; every Stage 1 record carries `latency` unknown by design (no latency runs; D34 keeps the metric). The tool's
   tests never saw it because the fixture's good record had no `latency` at all. Fixed by plan entry 12.1 (the owner,
   2026-12-06) in the tool, with the fixture given the real record shape. **The lesson:** a fixture of a record is
   copied from a real record of the instrument, not written from the rule it is meant to satisfy.
3. **A settled A/A cannot be run again in the same series.** The schedule repeats an A/A only after a void twin
   (`pilotStep` answers nothing more for two completed twins), although F3 counts repeat pairs after a NO GO. The owner
   chose a new series (`x-20261205-3ced`, stage-init the same evening) over building a repeat path; the first series
   stays as the recorded NO GO.
4. **An out-of-memory event on the host ends a unit with exit 1.** At 20:55 another session's test grew to 13.5 GB and
   the kernel's OOM killer ran; the quiet check's spin probe died with it ("the spin probe printed no time") and the
   error escaped as exit 1, not as the resumable exit 3, so the runner stopped. Nothing was launched or charged; a
   restart resumed the planned pair. Todo (an instrument fix, between units only): a probe that dies is a machine that
   is not quiet.

## 8. Provenance

These findings live in the DewFlow / `claudeRag` repository under `research/` (chiefly
`RESULTS_rag_eval_v3.md`, `PLAN_eval_v8/`, `PLAN_search_latency_where_the_eight_seconds_go.md`,
`RESULTS_native_toolset_arms.md`). That repository is **not a dependency of this one** and is not
modified by this project. Anything quoted here that later needs re-checking should be re-measured by
this benchmark against a pinned commit rather than looked up there — which is, after all, the point.
