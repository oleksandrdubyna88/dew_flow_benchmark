# Architecture — the system as it is

> Status: **current as of 2026-09-27.** Describes what exists and runs, not what is planned; the plan is
> [todo/PLAN_rag_bench_repo.md](../todo/PLAN_rag_bench_repo.md) and the evidence behind the design is
> [MEASURED_LESSONS.md](MEASURED_LESSONS.md). Where the two disagree, this file is wrong and should be
> corrected — a description that has drifted from the code is the failure this convention exists to catch.

## What it is

A benchmark that answers *"is configuration A better than configuration B"* about **any repository, at any
commit, measured by any engine, answered by any model**. Its output is a comparison, not a pass or a fail,
and almost every structure below exists to stop that comparison from being confidently wrong.

## The layers

Ports and adapters, with the domain as a leaf that depends on nothing. `ArchitectureTests` asserts it by
reading assembly references, so a violation is a red build rather than a review comment.

```mermaid
flowchart TB
    subgraph hosts["hosts"]
        cli["Cli — plan · run · judge · report · sweep · prune<br/>telemetry · variants · questions · models · sessions · gate · probes · scouts · version/help"]
        apihost["Api — bench-api, READ only, starts nothing"]
        collector["Collector — bench-collector, the WRITE door for<br/>session traces, loopback 5177"]
        hook["Hook — bench-hook, one run per agent tool call"]
        apphost["AppHost — Aspire, own Postgres + bench-api + bench-collector"]
    end
    subgraph api["Bench.Api — the route group"]
        routes["GET /runs · /runs/id/report · /runs/id/scoreboard<br/>POST /plan"]
        proberoutes["GET /api/bench/probes/runs · /runs/id — read only"]
        sessionroutes["GET /sessions · /sessions/id<br/>POST /sessions/events — collector only"]
    end
    subgraph app["Bench.Application — use cases + PORTS"]
        runner["LegRunner · LegDrain · LegRecorder"]
        plan["PlanRun / PlanRequestHandler"]
        report["RunReport → RunReportView<br/>RunReportContract"]
        codecs["MetricCodec · TelemetryCodec · SuiteJsonLoader<br/>QuestionJson · VariantJson · ResponseMetaJson · RagPrompt"]
        ports["IRunStore · IResultStore · IEngine · IRetriever · IModelRuntime<br/>IRunTrace · IJudge · ICheckoutProvider · ITelemetryStore<br/>IVariantCatalog · IQuestionBank · IModelRegistry<br/>IFunnelSink · IHardwareSampler · ISessionStore<br/>IGateStore · IGateArtifactStore · IMcpSessionFactory<br/>IProductPinReader · IRecordingTapFactory · IGateCheckouts · IGateReviewerCatalog<br/>IGateVerdictStore · IGateAssessmentFiles<br/>IGateImportStore · IImportSource · ICommitResolver<br/>IGateReads · IGateSuiteTasks<br/>IProbeStore · IProbeReads · IProbeRunner · IProbeArtifacts · IProbeFixtures · IProbeOracle<br/>IScoutStore · IScoutReads · IScoutRunner · IScoutTrees · IScoutStreams · IScoutVerdicts · IScoutAssessmentFiles"]
        scoutuse["ScoutCampaign · ScoutRecoveryStep · ScoutScoring · ScoutAssessCampaign<br/>ScoutClaimAssessor · ScoutReport (one pure report)"]
    end
    subgraph dom["Bench.Domain — no packages, no IO"]
        contract["Targets · Suites · Runs · Splitting"]
        scoring["AnswerScoring · RetrievalScoring<br/>Discrimination · PhasePlan"]
        obs["Trace · Telemetry · Models · Retrieval"]
        axes["Variants · Authoring · Engines · Bank · Registry"]
        sessions["Sessions — ToolTaxonomy · CommandClassifier<br/>PhaseClassifier · SessionAnalysis (pure, no model)"]
        gate["Gate — GateSuite · GateReviewer · CoaiVendorRow · ProductPin<br/>GateCell · GateMatrix · GateRunFacts · Verdict · GateReport<br/>(a sibling context; module_gate.md)"]
        probes["Probes — ProbeSubject · ProbeMatrix · ProbeCell · ProbeFacts · ProbeVerdicts<br/>(the question consultant's capability probes; module_probes.md)"]
        scouts["Scouts — ScoutArms · ScoutCell · ScoutReadBack · PathAudit · SpendLedger<br/>ScoutAnalysis · ScoutBootstrap · ScoutDecisions · ScoutAssessment<br/>(the scout calibration; module_scouts.md)"]
    end
    subgraph infra["Bench.Infrastructure — adapters"]
        pg["Postgres: runs · results · funnels · hits<br/>telemetry · variants · bank · registry<br/>session_runs · session_tool_calls<br/>gate_* (nine tables, ids · hashes · numbers)<br/>probe_runs · probe_cells<br/>scout_* (six tables, the spend ledger on scout_runs)"]
        artroot["FileSystemGateArtifactStore · ProbeArtifacts · ScoutArtifacts<br/>the artefact root — OUTSIDE git"]
        probeclis["CliProbeRunner · CoaiApiProbeRunner<br/>claude · codex · agy · coai-mcp --probe-api"]
        scoutclis["CliScoutRunner (claude) · ScoutTrees (history-free)<br/>codex for assess · PostgresScoutVerdicts"]
        git["GitCheckoutProvider + ProcessRunner"]
        eng["FilesystemEngine · QlnEngine · QlnRetriever"]
        rt["OpenAiCompatibleRuntime"]
        tr["LiveTrace · FixtureTrace"]
    end
    subgraph arms["tools/model-arms — the part-6 launcher; nothing references it"]
        armsexe["model-arms (console) — fourteen verbs; the only project that touches<br/>files · processes · clock · environment (module_model_arms.md)"]
        armscore["ModelArms.Core — every decision, pure:<br/>the experiment file · paths · launch options · step ends · isolation · chain plan"]
    end
    contracts["Bench.Contracts — wire shapes, depends on nothing"]
    hosting["Bench.Hosting — CommandLine · ExitCodes · ShutdownSignal<br/>(namespace Bench.Cli, shared by the CLI hosts)"]
    delivered["Bench.Delivered — the delivered-work instrument<br/>cleaned LOC · path fates · the policy trail<br/>a SIBLING LEAF: sees nothing, seen only by app"]

    cli --> app
    cli --> hosting
    apihost --> api
    apihost --> infra
    collector --> api
    collector --> infra
    hook -- "POST /sessions/events" --> collector
    api --> app
    apphost --> pg
    apphost --> apihost
    apphost --> collector
    app --> dom
    app --> delivered
    infra --> app
    app --> contracts
    api --> contracts
    hook --> contracts
    armsexe --> armscore
    armsexe --> infra
    armsexe --> hosting
    armscore --> app
    armscore --> dom
```

`Bench.Hosting` is a project of its own rather than a folder of the CLI because more than one host needs the flag parser, the
exit-code contract and the root cancellation token, and an exe may not reference an exe
(`research/PLAN_model_arms.md` D3); it keeps the namespace `Bench.Cli` so no `using` changed, and it references nothing.

Two projects depend on **nothing** and are the layers' floor: `Bench.Domain` and `Bench.Contracts`. That is not
tidiness — a wire contract able to reference the domain is a contract that leaks it, and a domain able to
reference a package is a domain whose rules cannot be tested without one. `Bench.Hosting` is a third leaf, held by
its own architecture assertion (`Hosting_references_nothing_beyond_the_runtime`): a host that takes the parser takes
no layer along.

**A fourth depends on nothing and is not a layer at all: `Bench.Delivered`.** It is the delivered-work
instrument, ported *mechanism rather than repository* from the operator's `scoreMeter` V2
(`todo/PLAN_scoremeter_port.md`), and it is a SIBLING LEAF — it may not see `Bench.Domain` either. Two
architecture assertions hold it there: it references nothing, and nothing outside the Application layer may
reference it. The second is the load-bearing one, because the property the port exists to preserve is that
policy and figures recompute over historical runs **without one model call**, and that holds only while
there is exactly one orchestration. Strings in, values out: it never calls a model, touches a store or
reads a file.

What is inside it is the deterministic half of a score that volume cannot buy — the cleaned-LOC family
(case-sensitive first-match-wins path fates, line normalization that folds continuations so a wrapped
statement costs what the one-liner costs) and the two corrections that run after the model (a cap on units
that DECLARE themselves repeats, and an allowance that stops rescued points from pricing a one-line diff at
79). Every constant it inherited from that corpus lives in one file with the measurement that produced it,
and that file is designed to SHRINK: a constant re-measured here moves out of it.

## Module map

The retrieval benchmark is described in this file; the sibling contexts that grew beside it have a module document
each.

| Module | Document | What it measures | Its own storage |
|---|---|---|---|
| Gate | [module_gate.md](module_gate.md) | which reviewer MODEL, on each of coai's three review gates, finds the planted defects — at what cost, how repeatably | nine `gate_*` tables; the artefact root's `runs/` |
| Probes | [module_probes.md](module_probes.md) | what each CLI build and api vendor can actually do for coai's question consultant — web search, reads outside the working directory, confinement under denied file tools | `probe_runs`, `probe_cells`; the artefact root's `probes/` |
| Scouts | [module_scouts.md](module_scouts.md) | whether a Sonnet team of ⌈1.5·N⌉ read-only scouts finds the files an Opus team of N finds, without more wrong claims — and how fast, at what price | six `scout_*` tables; the artefact root's `scouts/`; the history-free trees under the trees root |
| minigit bench | [module_minigit_bench.md](module_minigit_bench.md) | not a series yet: the instruments a two-stack minigit comparison will be scored with — a sandboxed scorer, a sealed and calibrated held-out suite, cost counters with cross-checks T1–T4, and an exclusive time partition (Node, in `spikes/minigit-bench/`, outside the C# product) | none — Node files; `score/score.json` per session, the sealed `heldout/suite.enc` |
| language comparison v2 bench | [module_lang_bench.md](module_lang_bench.md) | Stage 1's series ran with these (2026-12-05 to 12-16; its report is `research/lang-v2/RESULTS_lang_v2_stage1_2026-12-16.md`): the tools the v2 comparison of a C# and a Node stack is built and published with — the pre-push check of the public task repository (`push-check.mjs`), the run base's tree cut and its needle scan (`lib/run-base-tree.mjs`), `workspace-diff`, and (E1.S4) the two cache snapshots with `make-snapshots.mjs`, the D40 gate lock and the derived `PACKAGES.md` (Node, in `spikes/lang-bench/`, outside the C# product; the runner, the execution layer and the rest are written by other stories, one `##` section each). **Dependency: `spikes/lang-bench` imports `spikes/minigit-bench`'s cache, sandbox, package, egress and bwrap modules** (`lib/cache-snapshot.mjs`, `sandbox.mjs`, `packages.mjs`, `egress.mjs`, `bwrap.mjs`: the snapshot maker, the agent box, the package readers, the egress proxy) and reuses them by optional parameters, never by copy; the conventions' `owned.mjs` and `leftovers-sweep.mjs` (the submodule) decide who owns what; the dependency runs one way in the libraries (v1's libraries do not import v2; one v1 test, `cache-snapshot.test.mjs`, imports `lang-bench/lib/preflight-box.mjs` for S5's store paths). **The freeze (F2.S2 (d)): one contract across the two spikes, with no import.** `spikes/lang-bench/freeze.mjs record` writes `inputs/specs.d/spec-states.json` and reads, as a FILE, the output of lang-explore's `explore.mjs workspaces --check --root <checkout at W>` (`--workspaces-check <file>`): its last line, exactly `workspaces-check ok commit <40-hex W> tasks 04,05,06,07,08,10 stacks csharp,node`, must name W; lang-bench never calls or imports lang-explore (`spikes/lang-explore/test/quick-contract.test.mjs` scans for it), and lang-explore's `lib/freeze-consumers.mjs` is the table of the record's fields that F3.S1's guard reads. The contract test is on the lang-explore side, where the import is allowed: `spikes/lang-explore/test/quick-freeze-record.test.mjs` runs lang-bench's real `record` on a synthetic task repository and hands the file it wrote to that table. The gated bytes of the six specs are pinned in lang-explore's `inputs/explore.json` (`tasks.NN.spec.sha256`); `freeze.mjs` reads that DATA file by path (`lib/freeze-pins.mjs`, `--pins` for tests), never its code, and refuses to freeze a spec whose bytes differ from the pin. The workspaces themselves have one writer (the lang-explore engine); `build-workspaces.mjs` refuses the six quick tasks and names that verb | none — Node files; the credit terms and the needle list in `spikes/lang-bench/inputs/` |
| language comparison v2 engine (the quick run, then Stage 1's series) | [module_lang_bench.md](module_lang_bench.md) (section "The quick run's code on `main` (exploratory)") and [module_lang_explore.md](module_lang_explore.md) | **one engine, two uses.** Stage 1's pre-registered series ran on it at the tagged harness (six tasks, 30 pairs, ten scoring passes per session, 2026-12-05 to 12-16): its data file and report are under `research/lang-v2/`, made by the tools outside the harness in `research/lang-v2/tools/` (extract, render, the blind adjudication, the raw records' hashes), which read the series and never write into the harness. **The quick run is exploratory, not a result:** the owner's two-day quick run of 2026-11-05, bare C# and Node sessions on six daemon and web tasks, scored by the visible samples and a held-out set that was written quickly and not validated against two references or mutants; its numbers are a first reading, not the language comparison's verdict (Node, in `spikes/lang-explore/`, outside the C# product). It is the harness that drives the daemon and web runner of `spikes/lang-bench/runner/` through the execution layer (`spikes/lang-bench/lib/exec-layer/`): it builds the agent's tree in the stack's box, hands the runner the visible and held-out pairs, and records the verdicts, the costs and the evidence of rejects; it imports `spikes/lang-bench` and `spikes/minigit-bench` and neither imports it. **Cross-spike use of the sealed held-out folder (bench PR 4a):** the seal of a quick task's clear held-out folder (`lib/package-seal.mjs`) uses `spikes/minigit-bench`'s `sealTree` (`lib/heldout-seal.mjs`: pack, AES-256-GCM seal, round-trip check, shared with v1's `sealSuite`), its `unseal`, `readKey` and `packDir`/`unpackTo`, and its guarded takeover lock (`lib/series-lock.mjs` `acquireGuardedLock`, which `acquireSeriesLock` is built on: the per-task lock `heldout-NN/.clear.lock` and the registry's lock `heldout-frozen.json.lock` are that lock, taken in that order); the direction is unchanged (lang-explore imports minigit-bench, never the reverse). The two Mermaid diagrams of this file show the C# product and do not touch the spikes, so none changes | none in git — the private held-out folders, reference solutions, series records and ledgers live under `~/rsd/lang-v2/explore/`, outside git |
| Model arms | [module_model_arms.md](module_model_arms.md) | not a measurement of this benchmark — the launcher of the owner's part-6 and part-7 experiment ported from bash: headless Claude Code "arms" of steps on one frozen plan in a target repository (schemes C, CR, SRS, CHH), fourteen verbs from `init` to `chain`, resume and usage-limit waits, the gate step through one lock, file-mode isolation, keep-awake, the objective checks. A console of its own (`tools/model-arms/ModelArms`) over a pure `ModelArms.Core`; Core sees `Bench.Domain` and `Bench.Application`, the console also `Bench.Infrastructure` and `Bench.Hosting`; **nothing under `src/` or `hosts/` references it**, and `ModelArmsArchitectureTests` says so. The analysis half is a later plan | none in the benchmark's store — an experiment root outside every checkout (`experiment.json`, `r/<token>/` per arm, `pids/`, `chain/`) |
| Tests | [module_tests.md](module_tests.md) | not a measurement — the scenario harness (`tests/Bench.Tests/Cli`, real store, real git, `tests/FakeCli` for the paid CLIs) and the flow catalogue derived from the CLI's verbs and the API's routes; a second harness, the Node suite of the minigit stack bench's agent sandbox (`spikes/minigit-bench/test`, run by `spikes/minigit-bench/run-tests.mjs`, catalogued by `module-tests-catalog.test.mjs`) | none |

## The measurement contract

One result row is identified by, and comparable only within, this tuple:

```
target   = (repoUrl, commitSha, exclusions[])     -- pinned, never ambient
engine   = (kind, endpoint, version, indexFingerprint, backend)  -- backend ECHOED, never assumed
suite    = (suiteId, suiteVersion)                -- frozen and hashed, from a file or a bank selection
subject  = (modelId, samplingAsSent)              -- 1..N, each with its OWN endpoint (SubjectRoster)
lane     = (toolSurface, preamble)                -- 1..N
variant  = (name, definitionHash)                 -- 1..N, from the catalog; absent on a run planned without it
arm      = full | investigate-only | implement-only  -- which slice of a fix task the leg runs; Full by default
repeat   = ordinal                                -- n >= 2 to rank anything
```

`ComparisonScope` is the part that must match before two results may be put beside each other: the target
and the suite. Everything else is an axis you compare *along*.

### The variant catalog

A **variant** is one named retrieval configuration — engine, channels, fusion, corpus recipe, reranker,
result limit — held as a row rather than as code, so a new configuration is a catalog entry and not a
migration. Three properties carry the weight:

- **A definition is never edited.** Results name the variant they ran under, so changing a recipe in place
  would relabel numbers already measured. A variant is added and retired; both states resolve forever
  (`RetrievalVariant`, mirroring `Suite`'s freeze).
- **The recipe is hashed.** Two rows with the same hash are the same configuration under two names — a
  duplicate the catalog can detect rather than a coincidence a report has to explain.
- **An axis this build does not know is refused, never dropped.** The definition is stored as JSON and
  read with unknown members disallowed, so a configuration nobody can honour fails by name instead of
  running as something else. The stored shape is camelCase because that row is published with the results.

`VariantSelection` is what a leg carries: `Selected(id, name)` or `NotApplicable` — a distinct state for a
run planned before the catalog existed, deliberately not an empty id that reads as a variant nobody can
look up. `Leg.Canonical` appends the variant only when there is one, so identities stored before the axis
existed still mean what they said.

**Identity is separate from configuration.** `ModelRef` is an id; `ModelEndpoint` holds the address and the
prices. Every aggregate, every discrimination reading and every saturation label is keyed by the id, so
folding an address into it would make the same model at a different port a different subject.

### The lane catalog, and the loop (2026-08-19)

A **lane** is one named TOOL SURFACE — which tools are offered, in which words, under which ordering
instruction, through which shape, for how many turns. It has been an axis of the measurement tuple since
the founding plan, as a bare NAME resolving to nothing; `ToolLane` is what a name finally resolves to, and
it mirrors the variant catalog row for row: never edited, hashed, unknown fields refused.

Two things about it are not copies of the variant catalog, and both are measured:

- **`Presentation` is part of the identity**, because the shape moved a score nine times: the same four
  tools over the MCP wire scored **4 of 63** against **36 of 63** in-process, replicated at sixteen tools as
  4/47 against 11/47. A leaderboard that could not tell those apart would attribute to wording what belongs
  to the shape.
- **The `Doctrine` — the ordering instruction — enters the identity as a hash and is stored beside it as
  TEXT.** Rewriting that one paragraph moved a score **16.5 points of 63** with everything else held, while
  swapping the toolbox from 4 tools to 18 moved **1**. It is the largest single effect measured in this
  system, which is why it is an axis and not a preamble; the text travels in the row so a published
  database explains its own numbers without a second artefact.

`ToolLane.Select()` returns the EXISTING `Lane(Name, Preamble)` axis record with its preamble finally set.
That field was declared on day one, documented, and read by nothing. There is no `cells.LaneId`:
`RunCell.LaneName` already carries the identity, and a catalog changes what a name resolves TO rather than
how a cell stores it — so the axis cost no schema change to `cells`.

**The loop.** `ToolLoopRunner` asks, invokes what the model requested, appends the answers and asks again.
`LegRunner` stays the assembly it was — the loop scores nothing, persists nothing and settles nothing.
Four decisions carry it:

- **The turn budget is confirmed HERE**, which is the component `OpenAiCompatibleRuntime`'s refusal has
  named since the day it was written: *"one completion has no turns — a turn ceiling belongs to an agentic
  loop, not to this runtime"*. A budget nobody confirmed is a budget that does not exist.
- **A leg that spends its ceiling settles as `CapExceeded(Turns)`** — never a crash and never a wrong
  answer, so it stays out of paired deltas. A model still working when the ceiling arrived did not get
  anything wrong, and averaging it in reports the instrument's limit as the subject's score. The ceiling is
  checked AFTER the last permitted turn's calls, because being busy when time ran out is what the cap is
  reporting.
- **Argument JSON is never re-serialized**, on either side of the wire. A local model emits broken JSON
  regularly and "can it form the arguments" is one of the three questions this benchmark exists to answer;
  a parse-and-rewrite would repair the mistake on its way in and make the observation impossible.
- **The transcript is kept**, not discarded after the last turn. The user prompt is on the result, the
  doctrine is in the lane and the advertised tools are in the surface fingerprint — the middle of a loop
  exists nowhere else, and "show me the prompts that were sent" reads exactly that record.

**Scoring.** `ExpectationKind.ToolUsed` / `ToolNotUsed` carry the tool's name in `Expectation.Text`, and
`ToolUsageObservation` mirrors `RetrievalObservation` including its fairness rule: a tool expectation in a
lane with no tools is **not applicable**, never a miss, emitted as text so the numeric aggregate reports a
smaller denominator rather than a diluted mean. Scoring the floor zero for not calling a tool it never had
would make the baseline look worse than it is and flatter every tool lane by exactly that much.
`ToolNotUsed` is the trap half: a description that makes a model reach for a tool where it should not have
is a defect in the DESCRIPTION, and it is invisible unless something asserts the negative.

**One reversal is recorded rather than tidied.** An unknown expectation kind used to fall back to `File`,
deliberately and with its own test — one bad entry should not cost a whole suite, and with four kind names
that look nothing like each other a typo was unlikely. `ToolUsed` and `ToolNotUsed` differ from a
misspelling by one character, and the cost was never "one loose expectation" but a `File` anchor against an
empty path: a retrieval miss the author never wrote, scored forever, silently. It now refuses by name, like
every other unknown value in this system.

### The retrieval lane (single-shot RAG)

A cell whose variant names a retrieval recipe gets retrieval performed **for** it by the harness, and its
prompt is assembled from what came back. This is the single-shot lane; the agentic loop where a subject
decides what to search and when is a separate measurement (see *What does NOT exist yet*).

Two ports, not one, and the separation is measured rather than stylistic:

| port | what it models | who serves it |
|---|---|---|
| `IEngine` | retrieval as a **surface** a subject works — tools, refusals, whatever it decides to call | `FilesystemEngine`, `QlnEngine` |
| `IRetriever` | retrieval as a **call** the harness makes for one question | `QlnRetriever`, `NoRetriever` |

The same four tools behind a different surface shape once scored 4/63 against 37/63 on identical tasks, so
collapsing these into a single `SearchAsync` would make the surface measurement inexpressible — and folding
the single-shot lane into a tool loop would make its funnel unattributable, since a subject that never
searched produces no funnel at all. `QlnEngine` composes `QlnRetriever` for its search tool: one round trip,
one funnel path, whichever lane asked.

**A recipe becomes a request in exactly one place** (`QlnRequest.From`), which is also where the stored
"asked for" axes come from — so what a run records is literally what went out, not a second mapping that
agrees with the first until somebody edits one. An axis the run did not set is **omitted** from the JSON
rather than sent as a C# default: a call that meant to set only a limit would otherwise send
`rerank: false, rerankPool: 0, rrfK: 0`, and the engine would clamp those into a configuration in no catalog
row.

**What the engine can serve, and what it cannot.** As of 2026-08-17 a recipe reaches it whole: the channels,
both weights, the rank constant, the fusion **algorithm** and its normalization, the reranker and its pool,
the result limit, and the corpus **text shape** (which rides beside the axes, since it selects a collection
rather than a knob). Fusion and normalization arrived that morning in the sibling plan's step 1; before it
they were refused here, because the engine would have accepted the request, ignored the field, and served
rank fusion under a record that said `wsum` — the reranker scar exactly.

Still not request axes: **chunk size and embed model**. The engine derives those from its own configured
recipe, so a search cannot select them — two variants differing only in chunk size are two variants it cannot
yet distinguish.

**They are verified instead of selected.** Before a single cell exists, one GET reads what is actually in the
index a search will reach — collection, point count, text shape, window and overlap tokens, embedder,
tokenizer, and the commit of the newest succeeded pass that wrote it — and a recipe that disagrees ends the
run naming both values (`IRetriever.InspectAsync`, `IndexReadiness`). This was missing for exactly one
measurement: on 2026-08-17 a variant declaring 512 embed tokens was recorded against a 256-token index, every
number in it real and the row naming them describing a corpus that would have produced different ones.

Three comparisons in that check are not verbatim, and every direction matters:

- **The embedder name.** An operator types `bge-m3` into a catalog row and the engine reports
  `BAAI/bge-m3 (dense, FP32)`. Vendor prefix and parenthetical detail are dropped before comparing, because
  verbatim equality would refuse every correct recipe — while a CONTAINMENT rule would accept `bge-m3`
  against a `bge-m3-large` index, and a false accept is indistinguishable from a correct measurement
  afterwards.
- **The tokenizer — the UNIT of the chunk number, and the only check here where both sides already agree.**
  `chunkTokens` is an `int`, and `256` counted by two models' tokenizers is two different amounts of text; a
  corpus whose windows were counted by another model than the recipe names is refused even though the numbers
  match exactly. Whose tokens is not the same question as which embedder — a model may be served by one
  engine and counted by another — so it is its own field, normalised through the same rule the embedder name
  uses, since a tokenizer is also named by a model id. Both sides must speak: an engine that reports no
  tokenizer has not disagreed, so the cell is measured and the run prints that the unit went UNVERIFIED.
  Declared on a variant with `bench variants add --tokenizer`, and optional — see the three-state note below.
- **The commit, in three states.** Matched, differing, or **unstamped** — and the third is not the second.
  Every index built before the engine began recording its commit is unstamped, so strict equality would have
  blocked every cell against every index in existence on the day the stamp landed. Unstamped is refused by
  default and passable with `--allow-unstamped-index`, which keeps printing that the tree is UNVERIFIED — the
  same shape as `--no-checkout`. An index built from a DIRTY tree is refused outright: its stamp then names a
  commit the index does not contain, which is worse than no stamp because it reads as evidence.

**The optional corpus axes are three-state, and stay out of the hash until declared.** The vector width
(`EmbedDimensions`) and the tokenizer are both *declared · not declared*, never *empty*, and both append to a
variant's canonical form only when given. That is not tidiness: a catalog row is immutable — added and
retired, never edited — so a canonical that grew a segment unconditionally would silently re-identify every
variant already measured against. `PLAN_corpus_axis_integrity` §3.1 asked for an unset tokenizer to be a
REFUSAL; that could not hold, because the same parse reads stored rows back and every row written before the
axis existed would have become unreadable. The width is the sharper of the two — a model NAME does not
identify an embedder and a width cannot be spelled two ways — and until 2026-08-23 no surface could declare
one, so its guard existed and could never fire.

## The delivered-work score

A code-lane arm produces a diff, and the question *"how much work is that"* has an obvious wrong answer:
count the lines. The instrument here is ported — mechanism rather than repository — from the operator's
`scoreMeter` V2, whose inflation test measured the failure precisely: ten times the cleaned lines, added as
reachable code that cannot change what the change DOES, bought **×1.7 the score**.

**The zero band is why it does not.** The weigher in that test was not fooled — it priced the padding at 1
and 2 and said so in its own words — and it had no number to record that judgement with, because the scale
floor was 1 and **a floor is a payment**: 158 padded steps supplied 46 % of the inflated score. With a zero
band the same padding bought ×0.88, and 160 of 160 padded steps landed on zero.

Four things run in order, and only the middle two cost a call:

| step | what it does | model? |
|---|---|---|
| cleaned LOC | path fates, comment and blank removal, continuation joining, wrap at 100 | no |
| decompose | what the change did, step by step, each anchored in the diff | yes |
| the gate | is enough of the change accounted for — accept · retry once · fail | no |
| weigh → policy | price each step on the scale, then apply the deterministic corrections | yes, then no |

**The figures are computed before anything is asked**, so a leg whose model half refuses still reports what
the diff itself says — evidence that cost no call to produce.

**The gate has six statuses, not a boolean.** "Accepted" covers a decomposition that met its band, one that
fell short with an admissible cause, one that fell short with an unlisted cause, and one the arithmetic
could not judge at all; collapsing them would publish four different claims as one. A cap with an unlisted
cause is accepted and FLAGGED rather than refused — sincerity is not machine-decidable, and a real cause
nobody enumerated has to stay sayable. The gate allows exactly ONE re-ask, and an unreadable reply spends
that attempt rather than retrying free, or a model that never produces JSON would be asked forever.

**The corrections run after the model, in code.** A step whose own justification calls it a mirror of a
same-file sibling is capped; rescued points are admitted only up to an allowance. Both exemptions matter as
much as the rules — co-location alone never caps, and a cross-file mirror never caps — because without them
a cap on repetition becomes a penalty on large files. The raw score and the applied score are both kept
with the rule that changed each: a report able to show only the second could not say whether the model or
the correction produced a number.

**Every exchange is stored, permanently.** `stage_payloads` keeps each reply as it ARRIVED, unparsed, with
the prompt hash and the protocol string beside it — so `bench rescore` can replay the policy over a
published run with **zero model calls**, which is the property the whole port exists to preserve. A stored
parse would be a stored interpretation; a payload aged out would be a score that can no longer be
re-derived. That table's growth is a budget line the footprint read prints, not a cleanup target.

**Everything it inherited is marked.** The scale's ten lines, the coverage bands, the two policy constants
and the cap vocabulary were all fitted on a PHP/JS corpus and none has been re-measured here, so they live
in one file with the measurement behind each, and every score carries
`delivered-work-v1 (anchors inherited: …)`. The file is designed to SHRINK: a constant re-measured on this
corpus moves out of it. Until that happens the badge stands, and what would retire it is the one thing
still missing — see *What does NOT exist yet*.

Two refusals remain, and both happen **before any cell exists**: a recipe naming another engine, and a
corpus shape this one does not have. `IRetriever.CanServe` is the check — a mapping, not a round trip — asked
once per variant while the run is being planned, for the same reason the model registry is resolved there: a
recipe the engine has no field for would otherwise arrive as ten thousand identical leg failures. Its
success value is the axes it WOULD send, so an operator can read what a variant actually becomes.

**Its axes contract refuses members it does not know** (`JsonUnmappedMemberHandling.Disallow`, landed the
same day). So a stray field in this side's request record is now a broken retrieval rather than harmless
noise — which is exactly how one was found, a computed property that had been serialising itself into the
request all along.

**The variant is looked up per cell, exactly as the subject is.** `VariantRoster.For(cell.Variant)` mirrors
`SubjectRoster.For(cell.SubjectModelId)`: a run holds several recipes because the variant is an axis, and a
cell whose recipe is not in the roster is **settled** rather than measured under another one. A cell planned
without a variant resolves to the control arm, which is what every run planned before this lane existed is.

**The prompt is the artefact.** `RagPrompt` assembles it deterministically in rank order — path, span,
signature and the hit's own text — and stores it on the result. It says when a snippet was truncated and when
the engine returned no text for a hit, because the stored prompt has to describe what the model actually
read. There is deliberately **no cap on the number of hits**: that is the variant's `limit` axis, with a name
and a hash, and a second cap here would be an unnamed axis applied to every arm.

**Anchor recall stops reading *not applicable*.** `RetrievalScoring` matches the returned hits against the
question's anchors and feeds `AnswerScoring`'s existing recall metric — one definition of recall in the
system — then adds recall@5, recall@10, MRR and a first-hit rank. Matching is by the readable `Type.Member`
identity or by **line overlap**, never by member name alone: a suffix rule would let `NoRetry` answer for
`Retry`, and a recall figure inflated that way is indistinguishable from a real one. A leg that performed no
retrieval gets **no** rank metrics at all, so the control arm keeps exactly the metric set it had before this
lane existed instead of entering every retrieval aggregate at the bottom.

### What a retrieval leg stores, and who owns its growth

| surface | holds | owner |
|---|---|---|
| `results.Prompt` / `Answer` / `ThinkingText` | the artefact — a published number re-checked against the text that produced it | **kept forever**; its size is a budget line, not a cleanup target |
| `results.ResponseMetaJson` | tokens in/out, latency, stop reason, response bytes, sampling AS SENT | kept forever; unrecoverable after the fact, since a re-run is a different call |
| `funnels` | one row per leg: contract version, stages, total, absent stages, degraded + reason, payload bytes, elapsed, collection, **requested and applied axes** | kept forever — small, fixed-size, and the white-box evidence |
| `retrieved_hits` | rank, path, span, both member identities, signature, score, ordering, channels, per-channel ranks, snippet | **rolled up**: everything a metric computes from is kept forever, the snippet TEXT is released after a window |

`results.ThinkingReason` sits beside the text and is empty exactly when the text was captured — a model that
hides its reasoning and one that reasoned about nothing are different facts, and an empty string alone
merges them. The same three-state discipline covers a hit's snippet: **present**, **never reported by the
engine**, or **released by retention** — a row whose text was dropped must never read as a hit the engine
sent no text for, so the byte count survives the drop.

Retention is `bench prune` and a pass at every `bench run` startup, beside the crash sweep and for the same
reason: a budget that only runs when somebody remembers to run it is not a budget. Default window seven
days, `--hit-retention-days 0` keeps everything. It is an `ExecuteUpdate` filtered on the hit row's **own**
`CreatedAt` — denormalised from the result on write — so the largest table in the system is never joined to
`results` to decide what is old.

### Where questions come from

Two doors, one set of rules. **Import** takes a hand-authored file; **author** drives a CLI coding agent to
write candidates for one group (`bench questions author`, `PLAN_question_authoring.md`). Both land as the
same rows through the same admission rules, and authored ones are `Proposed` until something vouches for them
— which is what keeps "a machine wrote a thousand overnight" from meaning "a thousand are measurable".

Authoring exists because it is the project's one unavoidable bottleneck, in the founding plan's words:
*"Running is cheap and authoring is not."* Every axis built — variants, subjects, lanes, repeats — multiplies
over a question set, and the set is the one factor nothing else compensates for.

- **`ICliAgentRuntime` is not `IModelRuntime`.** One launches a process to do work FOR the harness; the other
  is a completion endpoint measured AS a subject. The same executable will be measured through the second port
  with turn ceilings and telemetry (`todo/PLAN_tool_benchmark.md` step 11), and conflating them would make
  measuring an agent indistinguishable from using one.
- **Over the one launcher**, which grew stdin for this: a prompt runs to kilobytes and an argument list caps
  out around 32 KB, so argv would have failed on the machine with the biggest target repository.
- **The agent is launched inside the target's checkout.** An author that cannot read the repository cannot
  anchor a question in it — asked to write about a commit it had no access to, the agent refused and said so
  rather than inventing line numbers.
- **The answer is `BankQuestionFile`** — the shape `import` already reads, seed and all — so an authored batch
  is literally an importable file and there is one format, not two that agree until somebody edits one.
- **Nothing repairs an answer.** A malformed reply is a rejection carrying the parse error and a SAMPLE of what
  was said, because the next edit to the prompt is made from exactly that text. The array is EXTRACTED from a
  fence or a prose preface — that changes no question — and anything the author said outside it is reported as
  a note rather than dropped. That note is how the environment finding below became visible at all.
- **Prompts are a hashed catalog** (`prompts/author`, `prompts/review`): shared contract plus per-group brief,
  and the hash covers both, so editing the contract changes every group's identity. A prompt in a string
  literal would be an unversioned axis with the largest measured effect in the system — one rewritten ordering
  instruction moved a score 16.5 points of 63 where swapping 4 tools for 18 moved 1.
- **A seed date is never invented.** Unknown reads as *may recall*; a guessed date reads as *safe*, which is
  the lie the whole memorisation check would rest on. `QuestionSeed` normalises to UTC in the domain, because a
  date written `2026-05-14` deserialises to the reading machine's offset and Postgres accepts only UTC.
- **`code-writing` is refused by name.** Its authoring needs three gates — the bug reproduces, the reference
  fix works, the tree is rebuilt to the buggy state — which need a sandbox worktree and a build
  (`todo/PLAN_code_lane.md`).

Measured on the first live batch (2026-08-17, Claude CLI 2.1.216, target `dew_flow_rag_qln` at `64865c68`):
two questions authored and stored, both anchored at members the agent verified in the checked-out tree. Two
environment facts came out of it and are not yet fixed: **git history is not readable inside the worktree** (a
`git worktree` makes `.git` a redirect file, which the agent treats as untrusted and declines), so seed dates
came back `unstated` — which the `pr-diff` group depends on entirely; and a CLI that prints diagnostics beside
its answer is why the runtime reads **stdout alone** rather than the merged output.

**An untrusted checkout costs the whole wall, so the pass pre-trusts it.** Measured on the first real batch
(2026-08-18): two of four groups produced nothing and burned their full 900-second wall each — half an hour —
because the CLI printed *"Ignoring 5 permissions.allow entries: this workspace has not been trusted"* and then
waited on a dialog no headless run can answer. The other two groups succeeded with the same warning printed, so
the warning is not the failure: the blocked tool call behind it is. `WorkspaceTrust` now sets
`hasTrustDialogAccepted` for the tree before any launch — for **both** keys, the worktree and the bare
repository its `.git` pointer names, because the CLI's own message names the bare path while the agent is
launched in the worktree and the lookup is by string. Three properties, because the file is the operator's and
not ours: only paths **under the benchmark's checkout root** may be trusted (trusting an arbitrary path would
hand any repository this benchmark is pointed at the permissions of a trusted workspace), exactly one boolean is
written with every sibling field preserved and a non-object `projects` refused rather than replaced, and the
write goes through a staged file with a backup. It never fails the verb — a tree that could not be pre-trusted
still runs and the printed `trust` line says so; `--no-trust` skips it. Verified against the live config: 51
top-level keys unchanged, one entry added, one boolean flipped in a ten-field entry, and the workspace warning
gone from the next run's output.

**There are SIX groups, and five of them can be authored.** `code-writing` is a real group of this benchmark —
`data/bank-seed.json` seeds it as a row and `BankSeedTests` holds the count at six — and it is the one
`bench questions author` refuses by name, because its three gates need a sandbox worktree and a build. The row
exists so a hand-authored code task has a home and so every report that groups by key counts six; the seed file
is committed because the number was once answered from memory and was wrong by one.

### Vetting: who marks a machine's questions

`bench questions vet` walks a group's `Proposed` questions and asks every **bound** reviewer slot for a verdict,
storing each mark through the same path `bench questions review` uses — so a mark written by an agent and one
typed by a person are indistinguishable afterwards. That is correct rather than sloppy: a review is a
judgement, and its provenance is the slot, which is recorded either way.

- **The mechanical half runs FIRST, and a broken anchor costs no launches.** `AnchorCheck` verifies every
  retrieval expectation against the checked-out tree — the file is present, the line span does not run past the
  end of the file, the member's name occurs inside the span — before a single reviewer is asked. Measured
  2026-08-18: all three live reviewer notes on the first vetted pair *led* with exactly this check, and the
  review contract's first rejection reason is an expectation pointing at nothing, so three agent launches per
  question were buying arithmetic. A question that fails is reported with where the name actually is (the
  difference between a wrong question and a stale line range is what the operator does next) and stays
  `Proposed`: a broken anchor is a defect to fix, not a verdict. What the check does NOT prove is that the
  member is *defined* there — a name in a comment satisfies it — and it says nothing about whether the question
  is any good. Anchor paths are data an agent wrote, so they resolve through `RootedPath` (shared with
  `FilesystemEngine`, which had the only copy of that arithmetic): a path that escapes the tree reads as
  nothing to find.
- **The gate grew two more checks, both taken from what reviewers actually wrote.** `QuestionSanity` reads a
  question against its own reference answer: every required `AnswerContains` term must appear in it, no
  `AnswerExcludes` term may, and no required term may sit in the prompt where any on-topic answer would contain
  it. Comparison is `OrdinalIgnoreCase`, matching `AnswerScoring` — a gate stricter than the scorer would refuse
  questions that score fine. `SeedCheck` compares a `commit` seed's date against what the repository says. Both
  exist because a live panel found exactly these defects and charged three launches each to do it; run over the
  whole bank they flagged **22 of 56 questions**, and the two dominant classes were the contract's fault rather
  than any author's — the rule was never written down. It is now, in `prompts/author/_shared.md`, and the class
  vanished from the next batch's twenty questions.
- **The author is handed the history it cannot read.** A question's seed date is the memorisation check's only
  input, and an agent inside a `git worktree` cannot get one: the `.git` is a redirect file its CLI declines to
  follow. So `GitHistory` gathers first-parent changes — our own git has no objection — and the brief carries
  them. Commits rather than merges, corrected on measurement: the target is trunk-based and has no merge commits
  at all, so the group specified around pull requests would have stayed unauthorable.
- **And the date is DERIVED, not authored** — kept, but for a different reason than the one first written here.
  The justification was *"handed the correct dates and told verbatim to copy them, both Claude and Codex wrote
  the same wrong one"*. **Retracted 2026-08-19: that was our own arithmetic.** A bare `"at": "2026-08-17"`
  deserialises to midnight in the reading machine's offset, and `QuestionSeed.At` normalised the instant to UTC —
  on this UTC+2 machine, one day back. Replayed through the real types, a report reading *"the author dated it
  2026-08-16"* is what an author that wrote **2026-08-17** produces. Both models had copied faithfully; the
  reviewer that rejected three questions for this rejected them over a defect of ours. Fixed at the boundary in
  `QuestionSeed.Written`, which keeps the calendar day rather than converting it to an instant, and the one
  comparison lives in `SeedCheck.Stated` so there is no second spelling to be wrong in.
  The derivation stays on the argument that survives: the author names the CHANGE and the repository dates it,
  the same principle as the harness performing retrieval instead of trusting a model's account of it — and it
  serves the case the contract asks for, where an author honestly omits a date it cannot establish. A
  disagreement still prints as a `fixed` line, and now that line means something.
- **A reviewer slot names its model, as data.** `reviewers.ModelKey` is a registry key, empty for a person. It
  is a column and not a command-line flag because the self-review rule compares a reviewer's model against the
  question's author model, and "who is reviewer-2" has to be answerable from the bank years later. Three slots
  were seeded on 2026-08-17 naming nobody, and this pass could not be written until they did.
- **A slot is RETIRED, never deleted, and retirement is reversible.** `reviewers.Enabled` plus
  `bench questions disable|enable --reviewer <key>`. One slot bound to a model that failed every launch froze
  the entire bank — the strict rule below waits forever on a mark that can never arrive, and unbinding does not
  help because a slot with no model is a *person*, still eligible and still silent. A retired slot is not
  launched, not waited for, and keeps its marks. Both directions have now been used on the same slot: gemini
  was retired 2026-08-19 when it could not answer and restored 2026-08-23 when it could.
- **Each real model on the panel rejects a class the others are blind to, measured twice.** Three slots on one
  model produced 2 rejections in 57 marks, both reproducible by substring arithmetic. A second family
  (`gpt-5.6-terra`) rejected 7 of 9 on its first batch, reading the target's git history against the seed date —
  a check nothing here can perform mechanically. A third (`gemini-3.1-flash`, 2026-08-23) rejected on its first
  mark for a COMPOUND question, where every anchor resolved and every required term was present. The panel's
  cost is therefore paid for by evidence rather than by symmetry.
- **A model never marks its own writing** — refused before any launch, comparing the resolved **model id**
  rather than the slot or registry key, because two rows bound to two keys that both resolve to
  `claude-sonnet-4-6` are one opinion. `--allow-self-review` takes the mark anyway and **prints what it costs**;
  the run's report carries that sentence, so a batch marked this way cannot be quoted without it.
- **The reviewer is shown the question, not its provenance.** `BankExport.ForReview` omits `authorModel`,
  `state` and the other reviewers' marks: a mark that knows who wrote the question, or how the others voted, is
  partly about the author and partly about agreement. The seed IS shown — the reviewer is asked whether the date
  looks invented.
- **An unreadable verdict is never an approval.** The pass reads its own wire shape rather than the import's
  `ReviewFile`, whose verdict defaults to `Approved` — right for a file a person wrote, and the failure that
  looks like success for an agent whose answer lost a field. A rejection with no note is refused outright: it is
  the only record of what an author gets wrong.
- **Promotion is the strict rule over the ELIGIBLE reviewers.** `Promotion.Decide` accepts only when every
  reviewer eligible for that question has approved — every slot that still serves, except one whose model wrote
  it. It rejects on any single rejection (a defect somebody named outranks any count of approvals), and
  otherwise waits. An empty `reviewers` table promotes nothing — "every configured reviewer approved" is
  vacuously true of none, and would accept a whole machine-written bank on an empty table. A majority rule would
  be a quality claim nobody here has measured.
  Eligibility is what makes the one-third design work: with three authors writing a third of a group each, every
  question's panel is the two models that did not write it, the author is out of its own panel by construction
  rather than by a flag, and a question costs two launches instead of three. Without it the strict rule waits
  forever on a mark the self-review refusal will never allow.
- **A reviewer slot can be RETIRED, and until 2026-08-19 it could not.** `reviewers.Enabled`, with
  `bench questions disable --reviewer <key>`; a retired slot is not launched and not waited for, and the marks it
  already made are kept. It exists because the strict rule turned one broken slot into a frozen bank: three slots
  configured, the third bound to a model that failed on every launch, so every question waited forever on a mark
  that could never arrive — and there was no way out. Unbinding the model does not help, because a slot with no
  model is a *person*: eligible, and equally silent. The model registry had already solved exactly this — disabled,
  never deleted, so history stays readable — and this is that same move, arrived at one design generation late.
- **A decided question is not re-vetted.** Only `Proposed` rows are walked, so a machine cannot overwrite a
  person's mark.

**A mark records the model that made it**, not only the slot (`question_reviews.ModelId`). The slot looked like
provenance until it stopped being one: `reviewer-2` held `claude-sonnet-4-6` for thirty-three marks and
`gpt-5.6-terra` for the next seven, so a per-reviewer statistic needed a timestamp filter to be honest. Marks
older than the column stay empty rather than backfilled — which model held a slot in the past is knowable from a
session's memory, not from the database.

**The panel is three different models** (2026-08-18): `claude-sonnet-4-6`, `gpt-5.6-terra`, `gemini-3.1-flash`,
each verified by `bench models probe` — one trivial question through the same path authoring uses, writing
nothing, because a wrong headless flag does not fail but opens an interactive session that waits on a terminal
nobody watches. **And a second model earned its cost immediately**: on one batch Claude approved 3 and rejected
0 while Codex approved 2 and rejected **7**, against 2 rejections in 57 marks from three slots of one model. Its
reasons were not substring arithmetic — it read the target's git history and checked seed dates against it, a
class of defect the single-model panel never once raised.

**Historically all three slots were bound to one model** (`claude-reviewer` → `claude-sonnet-4-6`, the operator's
decision of 2026-08-18 while one CLI author is verified). That is *one opinion sampled three times, not three
reviewers*, `bench questions reviewers` says so when it sees identical bindings, and every number derived from
such a batch has to be reported that way.

### The question bank

Questions live in Postgres in named **groups**, with per-**reviewer** marks — both rows rather than enum
members, so a sixth group and a fourth reviewer each cost one insert instead of a migration and a redeploy.
A question carries the suite-facing id every cell and every result quotes, the ordinal an operator selects
by ("group 1, questions 1–10"), what it was authored against, and the **seed** it was derived from with the
date that material entered the world — the memorisation check's only input, and deliberately not the import
date, which would certify every question as clear against every subject's cutoff.

Three properties carry the weight:

- **One way to mint a suite stamp.** A selection from the bank is promoted through the same
  `AuthoringBatch.Promote` + `Suite.Freeze` a file goes through (`BankFreeze`), so a test built either way
  names the same kind of hashed stamp and a result cannot tell which door its questions came through.
  Freezing inherits the refusals already written there: nothing accepted, two questions about the same
  lines, and — added here — one suite-facing id twice.
- **Only what somebody vouched for is selectable.** `BankQuery.Selection` is accepted-only by construction
  rather than by a filter each caller remembers, and admission itself is `QuestionCandidate.Propose`'s rule
  rather than a second one written for the store.
- **Group membership is versioned, and a report does not move.** The current home is a column, the moves
  are rows (`question_group_moves`, refused without a reason), and `run_questions` is the per-test snapshot
  of which group each question was in **when the test was created**. A report reads the snapshot; re-filing
  a question next month cannot move a finished test's numbers into a different column.

`bench questions import|author|vet|list|groups|reviewers|bind|review|accept|reject|move` is the surface;
`bench run --bank-group` freezes a selection instead of reading a suite file. A file-selected run writes no snapshot rows, which is
the honest reading rather than a gap: a file has no groups.

### The model registry

Models are configuration, never constants. A row is a key, a runtime, a hosting, and a configuration that
holds **references, never values** — the NAME of the environment variable that holds an endpoint or a key,
resolved on this machine at use. That is the publication rule with teeth: this database is meant to go out
unedited, and a guarantee scoped to result rows while the registry sits in the same schema would be a
redaction pass nobody has scheduled. Sampling and prices stay as values — neither is secret nor
machine-specific, and a run must be able to say what it asked for and what its tokens cost. `ModelConfig`
refuses a url or an absolute path *by name*, and a test re-reads every stored row through that same rule.

A test chooses its **subjects** and its ordered **arbiters** from the enabled rows, and the choice is
stored on the run (`run_subjects`, `run_judges`): the registry can change afterwards without rewriting
what a finished test says it measured. Resolution happens before a single cell exists — a disabled model,
an unknown key, a runtime this build cannot drive, and a reference that is unset on this machine are each
refused by name, rather than discovered three hours into a sweep as a wall of identical transport
failures. A subject may be ADDED to an existing test (that is how a settled test reopens); removing one is
not, because its settled cells would dangle. An arbiter added later continues the order rather than
restarting it.

**One endpoint per SUBJECT, looked up per cell.** `SubjectRoster` closed a defect the registry uncovered:
the matrix has always planned a list of subjects while the runner held a single endpoint, so a two-subject
run would have sent every leg to the first model and labelled the results with the cell's subject — two
models named, one measured, invisible in every report. A cell whose subject this run cannot reach is
settled with that reason, never redirected.

`bench models add|list|disable|enable` is the surface — the listing says which references resolve *here* —
and `bench run --subjects <keys> [--judges <keys>]` composes a test from them. The ad-hoc `--model` pair
still works for pointing the harness at something once; such a run records no roles, because a role names
a registry key and it named none.

## One leg, end to end

`LegRunner` is the assembly. Every piece it uses existed and was tested separately before it; this is where
the seams are actually proved.

```mermaid
sequenceDiagram
    participant R as LegRunner
    participant S as IRunStore (Postgres)
    participant E as IRetriever
    participant M as IModelRuntime
    participant D as Answer + RetrievalScoring (domain)
    participant V as IResultStore (Postgres)

    R->>S: ClaimNextAsync(run, owner = label@host#pid)
    Note over S: guarded UPDATE — exactly one worker wins
    S-->>R: cell
    R->>V: HasResultAsync(cell)
    Note over R,V: re-entrancy: a leg scored but never settled is FINISHED, not re-measured
    R->>R: Subjects.For(cell.subject) · Variants.For(cell.variant) — looked up, never assumed
    R->>R: LegDeadline.For(budgets, now) — ONE deadline for the whole leg
    R->>E: RetrieveAsync(question, recipe)
    Note over R,E: skipped entirely for the control arm — NotPerformed is a state, not an empty list
    E-->>R: hits · funnel · collection · axes asked and applied
    R->>R: RagPrompt.Assemble(question, context) — the stored prompt IS what was sent
    R->>M: AskAsync(prompt, sampling, deadline.ForCall(now))
    M-->>R: answer · thinking · tokens · latency · samplingAsSent · stopReason
    R->>D: Score(question, answer, observed) + Score(question, context)
    D-->>R: metrics — expectations, anchor recall, recall@k, MRR, first-hit rank
    R->>V: SaveAsync(result + funnel + hits + thinking + meta)
    R->>S: SettleAsync(cell, outcome)
```

**Result first, settle second.** A crash between them leaves the cell claimed rather than settled, so the
sweep hands it back and a retry finishes the interrupted job. Settling first would lose the result
invisibly.

**An answer cut off at a ceiling settles as `CapExceeded`, not `Completed`** — scored as a wrong answer it
would measure the ceiling, and only a recorded cap keeps the leg out of paired deltas.

**One wall budget per LEG, not per call** (`LegDeadline`, `src/Bench.Domain/Runs/LegDeadline.cs`). The
deadline is computed when the leg's model work starts, and every call is handed the REMAINDER through
`ForCall(now)`; a leg that spends it settles `CapExceeded(Wall, …)` and stores no result, while a leg that
failed inside its budget still settles `Crashed`. The distinction is what a per-completion timeout cannot
express: under a 25-turn lane, a 10-minute per-call ceiling is 4 h 10 m of one leg, and a breaker that
fires at twenty consecutive failures needs ~3.5 days to say what the first hang already said. `bench run`
asks for the ceiling with `--leg-wall-seconds` (default 600) and **confirms it with the runtime before any
cell exists** (`BudgetConfirmation`) — a budget the runtime refuses ends the preparation instead of being
believed. When the tool-calling loop arrives it turns inside `LegRunner.AskAsync`, checking
`Exhausted(now)` between turns; nothing else may introduce a second deadline.

## Phases

A leg runs phases, and phases are ours: the adopted evaluation library's unit is a single evaluation with
no notion of one. `TaskKind` picks the plan — `Reading` answers once and is judged; `Fix` runs
**investigate → fix → verify → judge**, and `FixArm` slices it (investigate-only materialises
`Investigate → Judge`). A phase cannot start while an earlier one is unfinished, and a ceiling or a crash
stops the **leg**, not just the phase.

**Who closes what (2026-08-21).** The runner closes the WORKING phase from the outcome the cell settled
with — after the fact, on every path out, the re-entry branch included, so a crash's orphaned record does
not read as forever mid-investigation. The Judge phase deliberately waits `Pending` for the judge pass, and
`JudgeRunner` closes it when the verdict lands (a silent arbiter closes it too: its *not judged* metric
means no later pass will ever revisit the leg). A cut-off leg settles as a cap and stores **no diagnosis
metrics** — metric rows are what every aggregate groups over, and scoring truncated text would enrol the
ceiling in the FixArm averages.

## Three vantage points on the same call

| | bench-side trace (`IRunTrace`, `LegRecorder`) | server-side telemetry (`ITelemetryStore`) | session trace (`ISessionStore`, 2026-08-23) |
|---|---|---|---|
| covers | this harness's own legs | **all** traffic, benchmark and real sessions | one agent session, whatever it does |
| sees NATIVE tool calls (Read · Edit · Bash) | only its own loop's | never — an MCP server cannot see them | **yes, every one** |
| knows the prompt, the answer, the cost | yes | no | no |
| knows server processing time, the payload returned, the project scope | by inference | exactly | the payload and its true size; no server time |
| shipped by | this repository | `dew_flow_mcp` / `dew_flow_rag_qln`, ingested here from a spool | this repository — `bench-hook` → `bench-collector` |

**None of the three is averaged into another.** `SessionRun.Source` (`Hook` · `Proxy` · `Otel` · `InProcess`)
is a first-class column for exactly that reason: the same session watched by a hook and by a proxy is two
rows about one thing, which is the only shape in which two instruments can be compared rather than merged.

### The session trace, and what it is for

`todo/ai_math/PLAN_math_over_ai.md` asks which steps of an agent's work a formula could do instead. Answering
it needs the one thing neither older vantage point has: the **native** tool calls of a real session — the
reads, the searches, the edits, the builds. A hook fires before and after every one of them, so that is where
the capture lives, and nothing in the path ever sees a credential (the `ANTHROPIC_BASE_URL` proxy was
considered and rejected for five measured reasons, recorded in the plan).

A **call** is a row opened by the pre-event and closed by the post one, rather than written once when it is
over. That is the durable-status shape this repository already uses for anything that can outlive its writer,
and here it buys a specific fact: a call that opened and never closed — a tool the operator DENIED, an agent
interrupted, a session killed — survives as a record instead of as an absence. A tool that FAILS fires
`PostToolUseFailure` **instead of** `PostToolUse`, so that event closes a call too; without it every failed
call sat open forever, and failed calls are precisely the work a replacement map is hunting.

Three decisions shape the schema, each one a state that would otherwise have been silently rendered as a fact:

- **Phases are three, not two.** `Research` · `Execution` · `Verification`. A build after an edit is not
  research, and the compile-failure count has nowhere else to come from — and with only two phases the loop
  detector is wrong by construction, because a read after an edit is healthy verification.
- **The working tree outranks the tool's name.** `Bash` is `git status` and it is also `rm -rf`, so a
  `git status --porcelain` digest is taken either side of every SHELL call — including ones the allowlist
  calls read-only, since a wrong allowlist entry can only be caught by checking what it claims is safe. Where
  the two instruments disagree, both readings are kept and the disagreement is a finding about **us**.
- **`NotChecked` is never `Unchanged`, and a truncated size is never the size.** Both rules were broken in
  the first build and both were caught by reading real traces rather than by reading the code.

Two more decisions are about *pairing and time*, and both replaced an assumption that turned out to be false:

- **A close is matched to its open by ARGUMENTS, not by recency.** The first version matched "the newest open
  call of this tool", on the stated assumption that a session's calls are serial. An agent BATCHES them, so
  `Pre(A) · Pre(B) · Post(A) · Post(B)` handed each response, size and duration to the other file — with
  nothing erroring and both rows looking plausible.
- **Each hook stamps the instant closest to the tool boundary it observes** — a pre-event as late as it can,
  a post-event the instant it was entered. Before that rule, reading one file recorded ~220 ms of which the
  read was a handful: the duration column was measuring the instrument.

The detectors (`SessionAnalysis`) are pure and run on the way OUT, so a better one reaches every session
already measured. **No model call is reachable from the analyzer**, and that is structural rather than
remembered: every detector lives in `Bench.Domain`, which depends on nothing, and `ArchitectureTests` names
them so that moving one into the layer where `IModelRuntime` is declared is a red build. An instrument that
asked a model would inherit its variance into the denominator of every later measurement.

**The instrument spends no tokens**, and two channels were checked rather than assumed: the hook writes zero
bytes to stdout on all five of its events (an agent injects some hooks' stdout into its own context), and it
modifies no tool call. What it spends is wall-clock — about 350 ms per call, and ~130 ms more on shell calls
for the porcelain read. Proving a replacement WORKS is a different matter: that goes through `bench run`,
which is the one verb that reaches a model.

The editor half is deliberately **not in this repository**: starting a scoped session and watching it live
belong to `dew_flow_rag_qln · tools/vscode-extension`, which already owns the `dewflow` activity-bar
container and the cross-repo plan tree a session links itself to.

The trace port has **two** implementations — live black-box and fixture-replay white-box — because an
interface with one implementation proves nothing about its own shape. The white-box funnel
(collection → embed-query → retrieve → fuse → collapse → rerank → cut) is what answers *"recall failure or
ranking failure"*, and it is no longer a fixture: `dew_flow_rag_qln` emitted its first real one on
2026-08-15 (five of `trace/v0`'s seven drafted stage names were wrong, and the emitter won every
disagreement), and since 2026-08-17 every retrieval leg **persists** it to `funnels` — including a degraded
one, with the reason it could not be read. In the single-shot lane the funnel travels back as part of
`RetrievedContext` rather than through the sink; the sink remains the tool lane's path, where the subject
makes the call and the funnel has no return value to ride on.

Telemetry records carry a **caller-supplied** correlation (leg + phase). The emitter cannot know what a
benchmark leg is, so a real session records as unattributed — and unattributed traffic is excluded from a
leg's totals rather than folded in.

## The one verb that spends money

`bench run` is the only command that reaches a model. It plans the matrix, persists every cell, then drains
the queue leg by leg through `LegRunner` — one claim at a time, so a second process running the same
command is a second worker rather than a duplicate run.

**It checks the target out first.** A bare mirror per url and a worktree per commit, under a cache root
this process owns (`--checkout-root`, default under the user's local application data) — never a directory
anyone works in. A LOCAL source (a `file://` url or a plain path, e.g. a private scout task's working clone)
is mirrored with its remote-tracking refs as well (`+refs/remotes/*:refs/source-remotes/*`, after the clone
and on every refresh), because a working clone's default-branch history lives there; https/ssh sources are
fetched as before. A commit that is unpushed, on a fork, or garbage-collected ends the run *there*, by name,
instead of producing a campaign of results labelled with a tree nobody ever saw. The provider had existed,
tested, since the first commits with **no caller**; until it was wired in, every run printed that its
commit was "recorded but unverified" and measured anyway. `--no-checkout` keeps that older behaviour for a
target this machine cannot clone, and keeps the warning, because then it is true.

**It reports; it does not judge.** No bar has been agreed, so the exit code answers *did the measurement
happen* — never *was the subject good*. `0` a run that produced legs, `5` a run that produced none, `3` an
unreachable store or a missing checkout, `4` a malformed invocation. A low score exits `0`, and that is the
whole point of the split: an agent that reads "the model answered badly" as "the harness is broken" will
keep reporting the wrong news.

Its first live execution — Polly, three questions, no tools, two repeats — settled 6 legs and passed 0. That
zero is the SUITE's result, not the model's: it is the mechanical memorisation check, and it is recorded in
[MEASURED_LESSONS.md](MEASURED_LESSONS.md) §4c.

### What the drain survives, and what ends it

The loop is `LegDrain` (`src/Bench.Application/LegDrain.cs`), and it is a separate unit because of what a
campaign of ten thousand cells has to live through overnight:

- **One failed leg is recorded and skipped.** Every leg — its scope, its service resolution and its work —
  runs inside its own `try`. A transient `NpgsqlException` on leg 3 001 fails *that* leg and the remaining
  7 000 still run. Until 2026-08-16 it did not, and one blip took the process with every pending cell.
- **A run of failures ends the campaign.** `--max-consecutive-failures` (default 20) stops a run whose
  environment is broken, with a reason naming the last error, and exits `3`. A leg that merely SCORED badly
  resets the run — the harness still reports rather than judges.
- **A stop is planned.** Ctrl+C / SIGTERM cancel a root token: no further cell is claimed, the leg in flight
  keeps its token for a 30-second grace so it can settle, and the verb exits `5` — the run is resumable, not
  finished, and an orchestrator must be able to tell that from a completed one.
- **Recovery runs first.** Every `bench run` sweeps before it drains, so cells a killed host left `Claimed`
  come back. `bench sweep --db … [--stale-after-minutes 30]` is the same recovery as an operator verb, for
  after a `kill -9`. The store had this from its first commit and *nothing called it*, which is the audit
  finding this whole section exists to prevent repeating.
- **A stopped run is FINISHED with `bench resume --run <id>`.** The bullet above said a stopped run is
  "resumable, not finished" — and until 2026-08-22 nothing could resume it from a cold start: the sweep only
  hands back cells inside a drain still running, and `bench run` always plans a NEW run. So an interrupted
  campaign left its cells `Pending` in a run stuck at `Running` for good, which is the stuck in-flight state
  rule 8 forbids. `resume` rebuilds the questions from the bank and PROVES them against the stamp the run
  froze, takes subjects, lanes and variants off the run's own cells, and drains through the same
  `ExecuteAsync` the first half went through. Only the endpoint and the wall are named again, because a run
  stores neither: an endpoint is where a model was reachable that day, not a property of the measurement. A
  `--model` that disagrees with the cells is refused, a RETIRED lane resumes fine, and a run with no tool
  lane needs no checkout at all.
- **And retention runs beside it**, for the same reason: `bench run` releases hit snippets past the window
  before it drains, and `bench prune --db … [--hit-retention-days 7]` is the same pass as an operator verb.
  A policy that only runs when somebody remembers to run it is the pattern above, one table larger.
- **And it is ownership-checked, because the sweep is now live.** A claim records the worker's LABEL, HOST
  and PID (`WorkerIdentity`, `cells.owner_host` / `cells.owner_pid`); the sweep loads only the stale
  candidates and hands back the ones whose owner is provably gone. Time alone would be wrong the moment a
  second `bench run` starts — the architecture invites exactly that — because "claimed longer than the
  window" also describes a colleague on a slow leg, and requeuing it puts two workers on one measurement
  and refuses the honest one's settle. The window (30 min against a 10-min leg wall) is a MARGIN, not a
  death certificate. Three rules decide: an owner with no host/pid recorded is gone by definition (it
  predates the columns and nothing can vouch for it); an owner on **another machine is left alone** — that
  host's process table is the only one that can answer, and ending a live leg is worse than leaving a stale
  row for its own host's next sweep; a live pid here is not gone, whatever the clock says. Mirrors
  `dew_flow_rag_qln · src/Rag.Infrastructure/Indexing/IndexPassStore.cs:191` (`SweepOrphansAsync`).

The CLI is a host like any other: `run`, `judge` and `sweep` build a container wired to the same Serilog
sinks as the AppHost — coloured console, one file per run under `logs/{yyyy-MM-dd}/`. `help` and `version`
touch nothing and write nothing.

**`logs/` has a named retention owner: the host, at startup.** Creating the logger also retires day-folders
older than `Serilog:RetentionDays` (default 14), best effort — a folder another host holds open is skipped
rather than fatal, and a folder whose name is not a `yyyy-MM-dd` day is never deleted, because the method
removes directory trees. Zero disables it, which is the shared rule's other option: an operator job owns
the folder instead. A file per run with no reaper is a disk that fills, and on a machine running 24/7 the
"eventually" is a date.

**Nothing in a long run accumulates per leg.** `LiveTrace` retires a leg's recorder in the capture that
hands its trace over (`Close` covers the abandon path), and `GitCheckoutProvider`'s per-repository gates are
reference-counted — created on first use, disposed when the last caller leaves, including when the checkout
failed. Both were `GetOrAdd`-forever maps: harmless while only the CLI drives one leg at a time, and a leak
with a shape the moment a long-running worker wires them in. `bench telemetry ingest` streams its spools and
commits in chunks (`--chunk-size`, default 500) so memory and the store's parameter list are bounded by a
size this process chose rather than by how productive the emitter has been, and the run summary counts its
two integers in SQL instead of hydrating every prompt, answer and metric of the run to fold them here.

## A CLI as a measured subject, and the attended executors (2026-08-21)

`bench run --subjects claude-sonnet` routes a subject to a whole COMMAND-LINE AGENT rather than an
OpenAI-compatible endpoint — `PLAN_tool_benchmark.md` step 11 met at exactly the worker/subject seam.
`SubjectRouter` dispatches per model id (every route keeps a budget veto, so a ceiling ANY runtime refuses
still ends the preparation), and `CliSubjectRuntime` stages each ask:

- **A disposable worktree per leg** at the run's pinned commit, under the checkout root — never temp,
  because `WorkspaceTrust` may only pre-trust paths under the root it was scoped to, and an untrusted
  workspace is a wall spent waiting on a dialog nobody can answer. The trust edit itself is serialised
  behind a named mutex: two parallel bench processes read-modify-write the operator's ONE `~/.claude.json`,
  and the loser's write would silently drop the winner's grant.
- **Deny-writes settings planted** (`.claude/settings.local.json`) and the tree AUDITED afterwards — the
  settings are advisory hardening, the audit is the evidence, and a leg that wrote carries the fact in its
  stored record. The planted file is excluded from the audit by exact path, so a write anywhere else under
  `.claude/` still flags.
- **The envelope is the meter**: tokens (cache included) and the CLI's own cost come from its JSON
  envelope — stdout alone, never merged output; a trust warning beside the envelope defeated the parse
  once. Sampling is NOT CAPTURED: a CLI exposes no temperature or seed, and claiming the requested values
  were applied is the unpinned-sampler lie. The wall is the one enforceable ceiling (the process is killed
  at it); `Turns` and `CostUsd` budgets are refused by name.

Measured (`todo/PLAN_investigate_vs_implement.md` §4 pilot): Haiku ~$0.25/leg at ~2.7 min; Sonnet needs a
1200 s wall (its longer leg thought for 915 s) at ~$1.42/leg — and produced the pilot's first judged YES on
the mechanism. The audit flagged no writes on any leg.

Beside the scheduled path stand two ATTENDED executors. They build model-influenced trees — arbitrary code
execution by design — so they run while an operator watches, and nothing wires them into `LegRunner`'s
queue (the code lane's isolation gate, `PLAN_code_lane.md` §4.2):

- **`HarvestGates`** proves a harvested task is well-formed: a scratch worktree at base, the fix's own
  tests checked out into it, red at base → green at the fix.
- **`SolutionSignals`** (`bench solve`) scores ONE implement-given-diagnosis leg: the solver's diff at the
  base tree — applies · builds · touches a causal file · hidden tests green.

Both spend ONE `GateDeadline` across all their steps, never a budget per step — `--gate-timeout-seconds
900` applied per step is a fifteen-minute flag whose real worst case was measured at ~8× that. Worktree
cleanup has its own 60 s ceiling for the same reason in reverse: a hung remove must not hold a leg's whole
wall.

## The arbiter, and why it never re-runs a leg

`bench judge` reads a finished run's STORED answers and appends one metric row per leg. It re-scores; it
never re-measures. That is the property the port exists for: the expensive artefact is the subject's output,
so changing the arbiter — or adding a second one that disagrees — costs its own inference and nothing else.

- **Named per arbiter.** The metric is `Judge verdict · {modelId}`, so two arbiters over one run are two
  series that cannot collide, and the same arbiter re-run sees only what it never finished. Work is selected
  by NOT-EXISTS against that name, which makes idempotency and crash-resumability the same query.
- **Asked a binary, at temperature 0.** A judge asked for a score invents a scale and drifts along it
  between runs. YES/NO means the same thing in March and in August.
- **An unreadable verdict is a refusal, never a NO.** Defaulting to NO makes a broken arbiter look exactly
  like a wrong subject, on every leg it touched.
- **No reference answer is a gap in the SUITE**, recorded as *not judgeable* — not a failing leg.
- **Self-judging is marked, not refused.** Measured the day it shipped: the subject model passed 6 of 6 of
  its own answers that an independent arbiter and the mechanical scorer both failed
  ([MEASURED_LESSONS.md](MEASURED_LESSONS.md) §4d).
- **The wrong suite is refused whole.** A verdict issued against a reference from a different suite is the
  one wrong result this system could not detect later, because it would look like a normal one.
- **A verdict closes the leg's Judge phase** (2026-08-21). `JudgeableLeg` carries the cell id for exactly
  this; before it did, every judged fix leg read as forever mid-judgement.

The judge sits BESIDE the mechanical score, never instead of it. Two arbiters need a third thing to be
checked against, and the deterministic metrics in the same result are it.

### The compute backend, and why two sidecars were one row

An engine's identity carries the arm it computed on — `route/provider/device`, as `wsl/migraphx/R9700`,
`windows/dml/R9700`, or `windows-to-wsl/migraphx/R9700`. Without it two qln engines differing only in which
sidecar they call have the same kind, the same version and, the corpus being unchanged, the same index
fingerprint; they differ in `endpoint`, which is a machine-local address rather than a description of
anything. The operator's own question — on one R9700, is the sidecar faster under WSL/MIGraphX or on
Windows/DirectML — was measured on 2026-08-18 and had nowhere in this schema to live.

**The first segment is a ROUTE, not the sidecar's operating system, and that correction came from the
operator on 2026-08-19.** Three topologies run on this machine, and the two that share a sidecar are the
fastest and the slowest configurations ever measured on it (`dew_flow_rag_qln ·
research/GPU_BACKEND_WSL_VS_WINDOWS.md` §10):

| arm | counting | wall |
|---|---|---|
| `windows/dml/R9700` — Windows host → Windows sidecar | 84.5 s | 18:32 |
| `windows-to-wsl/migraphx/R9700` — Windows host → WSL sidecar | **237.7 s** | 21:30 |
| `wsl/migraphx/R9700` — WSL host → WSL sidecar | **82.7 s** | **17:18** |

The last two are the same binary on the same card with the same provider; 155 s separates them, and all of
it is the per-call crossing repeated 53 083 times. Naming the arm after the sidecar alone would have folded
them into one row — this axis's own defect, one level up, and it survived the first implementation until it
was pointed out.

- **The three parts are one value, because the hardware does not separate them.** MIGraphX exists only under
  Linux/WSL and DirectML only on Windows, so *"WSL against Windows"* and *"MIGraphX against DirectML"* are
  one comparison with two names. The CPU pair is the only one that holds the provider constant, and is
  therefore the only evidence about the operating system itself — an ordinary value here, not a special case.
- **A boundary crossed is part of the arm.** `windows-to-wsl` is a route, not a host, and it is where 155 s
  of one index pass went. A daemon and a sidecar on opposite sides of the VM are a different configuration
  from either of them native, however identical the sidecar.
- **Echoed, never inferred.** The engine reports it on its index-state read; a url is not a description of
  the host, provider or card that answered, and inferring one would reintroduce the confound wearing a
  stored field's authority.
- **Three states, the `IndexCommit` shape**: matched · mismatched · **not declared**. Silence is not
  agreement, and an implementation that let it compare equal would fold an unattributed row into an arm's
  aggregate.
- **A variant may name the arm it measures**, optionally. A recipe that names none hashes exactly as it did
  before this axis existed and stores no field at all — a definition is never edited, so an added axis may
  relabel no number already measured.
- **A disagreement ends the run before a cell exists**, naming both values, beside the corpus and commit
  checks and in that order: corpus, arm, commit, most specific first.
  `--allow-undeclared-backend` measures against an engine that declares nothing and keeps printing that
  which arm the numbers describe is UNVERIFIED — the `--allow-unstamped-index` precedent.
- **Parsing is structural, not an allow-list.** An engine reporting `macos/coreml/M3` has declared something
  real; refusing to represent it would record it as *nothing known*, which is a claim about the engine rather
  than about this build's vocabulary.

**No engine sends the field yet**, so every run reads *not declared* and nothing changed for any of them.
The producer half is `dew_flow_rag_qln`, which already holds the value — `RuntimeInspector` reads
`active_provider` and `compiled_providers` off the sidecar's `/health` — so it is a field on an existing
response rather than a new capability.

## The comparison, and the word a false winner is printed with

`bench report` and `GET /api/runs/{id}/report` read a finished run's stored metrics and assemble the thing
this project exists to produce. `RunReport` decides; both surfaces render — and the CLI's `--json` emits the
same `RunReportDto` the endpoint returns, so an agent reading one and a browser reading the other cannot be
told two different truths about a run.

**It exists because the guard against false winners had never been consulted.** `SeedSplit.Proof`,
`Discrimination.Over` and `MetricByDimension.Legs` were written, tested, and called by nothing: the suite was
split into a selection half and a held-out half, `bench plan` printed the assignment, `bench run` measured
both, and no code ever compared them. That is the third time this shape has appeared here — `SweepAsync` and
`ICheckoutProvider` were both fully built with no caller, and both were found by an audit rather than by use —
and it is the most consequential of the three, because what it left unbuilt was not a guard but the product.

- **Four axes, from columns that already existed.** `AverageByAsync(runId, dimension, metric, scope)` groups by
  engine, lane, subject or variant; `cells` carries each as its own column precisely so this is a group-by
  rather than string parsing. One method rather than six near-copies — the two that existed
  (`AverageByEngineAsync`/`AverageByLaneAsync`) were removed rather than kept as delegations.
- **The verdict is `ProofState`, and `Unproven` is a WORD.** Every arm is read on both halves against the
  baseline: won on both is *Confirmed*, won only where it was chosen is **Unproven**, won only on the held-out
  half is *Suspicious* and is printed rather than hidden. Unproven renders as *"won only where it was chosen"*
  and never as a smaller number, because a false winner reads as a modest success until it is named.
- **A half nobody ran is `unmeasured`, never a loss.** An absent measurement and a defeat are different facts;
  there is no margin over a half that was never run.
- **The baseline is the control arm or an operator's choice — never a nomination.** With neither, the arms are
  reported side by side and none is called a winner, with a warning saying so: picking one by score would
  define the result into existence.
- **The margin is reported and is not a threshold.** A floor nobody has measured would be a quality claim.
- **A thin mean prints and does not rank.** Below `--min-legs` the averages still appear and the ranking is
  withheld naming the counts — `MetricByDimension.Legs` exists for exactly this, and whether to spend more
  repeats is the operator's call rather than a suppressed table.
- **The split is derived, never stored.** `SeedSplit.Assign(Suite.IdOf(stamp), questionId)` — from the suite
  **id** inside the stamp, so freezing a new version cannot reshuffle the halves under a comparison that spans
  versions. A run whose questions all land on one side gets a warning that nothing there can be confirmed.
- **Nothing in a report proposes retiring a question**, and a test asserts it. Discrimination is a property of
  a comparison rather than of a question: pruning what saturates the strongest models deletes the range in
  which cheaper models still differ.
- **`4` against `3`, and `400` against `404`, are the same distinction.** A request that named no metric asked
  wrongly; a run this database does not hold is different news. `--metric` has no default at all — the metric
  that answers a retrieval question means nothing for the control arm.
- **A low score still exits `0`.** The report reports; it does not judge, exactly as `bench run` does not.

**The aggregate stopped reading the campaign to average one number.** It used to `Include` the result, its cell
and its run and materialise full rows — every prompt, answer and `ResponseMetaJson` of a run crossed the wire
to produce one mean. It is a projection now: five short columns per leg. The fold stays in C# rather than
becoming an `AVG` in SQL because *not a number* must be EXCLUDED rather than cast to zero, and a cast would
throw on the row the rule exists to skip.

**`bench-api` serves it and starts nothing.** Read-only routes, no migrations — the CLI owns the schema, and
two processes racing `Migrate()` against one database is a defect rather than a race worth winning. `bench run`
remains the one verb that reaches a model, so nothing an orchestrator restarts can begin spending money; a
start button waits for the console's own worker and the accelerator lease that makes two drains against one
card safe.

## The gate benchmark — a sibling context (2026-09-27)

The retrieval benchmark's run is one target × one suite × subjects × lanes × variants × repeats, whose leg is a
completion the harness prompts. The **gate** benchmark measures a REVIEWER MODEL on the product's three review
gates — plan, code, feature — and its run is seven targets (one seeded repository per task, at its own variant
commit) × reviewers × repeats, whose leg is a multi-turn product session the harness never prompts, and whose
result is a reply of findings plus a ledger. Folding that into `cells` and `results` would have left half the
columns empty per row, so it is a sibling context, `Bench.Domain.Gate`, with its own `gate_*` tables (six in E2,
one migration that touches no existing table; E4 adds a seventh, E5 an eighth) and its own report — and the parts that ARE the same were made shared rather than duplicated:
`Claimable` (the four claim fields and the claim/settle/reclaim/stale transitions, composed by `RunCell` and
`GateCell`) and `SlotRotation` (the global slot rotation, called by both matrices). `CellLifecycleTests` and
`MatrixOrderTests` are byte-for-byte unchanged, which is the proof the extraction changed nothing.

The tuple, the guard and every entity are in [module_gate.md](module_gate.md). Three things are worth stating
here because they cut across modules:

- **The scope is `(suiteStamp, gate, product.versionText, product.binarySha256, settingsHash)`**, and the
  product pin is stored per CELL at claim time — a campaign allowed to change product mid-way partitions rather
  than averages, the compute-backend lesson one level up; the binary's sha is in the scope because a dirty
  rebuild at one HEAD prints the same version text from different bytes. The suite stamp hashes the tasks'
  length-prefixed canonical forms (a separator inside free text cannot forge a boundary) and NOT where the
  clones are, so the operator's suite file may name absolute paths and stamp identically on another machine.
- **The publication guard is structural first.** The repository is public and seven of the fourteen task
  repositories behind the feature trial are corporate, so a finding's text never enters the domain record
  (`GateFinding` has hashes only; its file hash is an HMAC under a key that lives only in the artefact root, so
  a published hash cannot be confirmed by guessing paths) and nothing a gate DTO can reach carries free text: a
  test walks every `Gate*Dto` into its nested types and collections and holds every text-bearing property to
  an allow-list keyed by `Type.Property`, with the redacted failure cause as the one named exception. One
  rubric per table — id, kind and hash — and one verdict per finding: two rubrics never share a row or a mean,
  exactly as `--metric` has no default.
- **The vendors string the product reads is produced in exactly one place.** `CoaiVendorsSetting.From` is the
  only factory — it lives inside the type, whose constructor and variable name are private, and
  `ArchitectureTests` proves by reflection over every production assembly that nothing else returns a setting
  and no constant exposes the name, plus a literal scan of `src/` and `hosts/`, each with a planted negative
  and a companion that proves the scan still sees the sanctioned member. It ticks only the gate under
  measurement and writes the product's own runtime WORDS (pinned against the product's `RuntimeNames`).

- **Private text has two homes, and only one of them is published** (E2). The `gate_*` tables hold ids, hashes,
  enum names, numbers, references and one redacted failure sentence; every request, reply, prompt, answer and
  finding body lives in the ARTEFACT ROOT — a directory outside every git checkout (a root inside one is
  refused), laid out by one path function (`CellPaths`), written through a staged-flushed-hashed-renamed commit,
  and joined to the database only by `ArtifactRef` (relative path, SHA-256, length). `bench gate export --public`
  is built from database rows ONLY and runs the same `PublicationGuard` the re-read test runs; nothing inside an
  artefact can reach it, because no export step opens one.

The store (E2) exists — `PostgresGateStore`, `FileSystemGateArtifactStore`, the publication guard,
`bench gate export --public` and `bench gate prune` — and so does the driver (E3, 2026-09-28): `bench gate run |
resume | status | sweep | probe | reviewers | suite verify` drive the product over MCP stdio, ONE `coai-mcp` process
per cell (`ProcessSession` beside the one-shot `ProcessRunner`, sharing its kill rule), each cell attempt in a fresh
data directory with its own caller session, the vault key joined last into an environment that cannot print it, an
`api` reviewer's calls through a loopback recording tap, the product pinned at every claim, and the per-endpoint cap
enforced at the claim itself. It is the one place outside the API that hosts HTTP (the tap's Kestrel), which is why
`Bench.Infrastructure` carries the ASP.NET Core framework reference. It was run against the real coai-mcp 0.39.0
(`GateDriverLiveTests`). The blinded strict assessment (E4, 2026-09-28) exists too: `bench gate assess` reads every
finding's TEXT from the artefact store, shows it to a CLI assessor (codex read-only with the output schema enforced, or
the Claude CLI in plan mode with the write tools denied — the one repository-wide widening is `AgentAskOptions` on
`CliArgv.For`, which refuses a guarantee a CLI has no flag for) under a fresh blinded id whose key never leaves the
artefact root, and writes verdicts per batch — the log with its text to the artefact root, the verdict (ids, enum
names, a keyed cluster hash) to `gate_verdicts`. A strict percentage is withheld until a person's hand-check of twenty
verdicts is recorded (`gate_hand_checks`, the seventh table). The import (E5, 2026-09-28) brings the measurements
that already exist in without re-spending anything: `bench gate import calib | coai-bench | summary` read the other
harnesses' files READ-ONLY and write SETTLED cells of FINISHED campaigns directly (never a claim), with DERIVED ids so a
second import changes nothing; verdicts enter through the same `IGateVerdictStore` a native assessment writes through.
Two cross-cutting consequences: an imported pin's version text names the POPULATION the other harness compared within
(`imported from calib-py phase 2`), not its commit — the commit stays on the pin per cell — so its table is held against
the published one like with like; and a harness that kept no ledger marks its turn-level facts *not captured*
(`GateRunFacts.TurnFactsCaptured`), never zeros. Published tables whose raw data is gone are `gate_summaries` rows
(the eighth table) — numbers with a citation, read by no report.

The report, the API and the page (E6, 2026-09-28) read it back. One use case, `GateReportQuery` over a READ port
(`IGateReads` — records, the suite's recorded tasks, the rubrics the rows carry, verdicts, hand-checks, a prompt hash;
nothing that writes), answers both `bench gate report --json` and `GET /api/bench/gate/scopes · /{gate}/models ·
/{gate}/runs · /runs/{id}` with one mapping (`GateReportContract`), and the console's Gate tab renders that object.
Three cross-cutting facts: a scope has a KEY (`GateScope.Id`, twelve hex over its five length-prefixed fields) that the
flag, the query string and the page control all carry; a read builds its rubric catalog from the stored rows, because a
read host carries no prompt folder; and the report needs the suite's TASKS (language, calibration, seeds) that used to
live only in the private suite file — so they are recorded as ids and words in `gate_suite_tasks` (the ninth table) by
every verb that loads a suite, with `bench gate suite record` as the backfill, and a scope whose tasks are not recorded
answers 409 rather than folding its calibration tasks into the measured rows. The gate routes are mapped from
`MapBenchApi` and resolve the port from the request's services — a host that never registered it (the qln daemon
registers its bench ports by hand) answers 503 naming the registration, where a plain parameter would have been inferred
as a body and failed every route of that host at startup. The first campaign (E7) ran 2026-09-28/29 — the design record
is [PLAN_coai_gate_model_benchmark.md](PLAN_coai_gate_model_benchmark.md), the results RESULTS_gate_aa_cs2.md and
RESULTS_gate_s73.md.

## The capability probes — a second sibling context (2026-10-01)

coai's question consultant blocks a row whose model cannot honour its prompt's capability (`disk`, `web`, `none`), and
those rows rest on facts about each CLI BUILD: does it search the web headless, does it read outside its working
directory with and without a grant, does it still read the disk when its file tools are denied. `Bench.Domain.Probes`
measures them as a third shape of run — probes × subjects × repeats × GENERATIONS, each cell one CLI launch (or one
`coai-mcp --probe-api` call) against random tokens in a file inside the working directory and a canary outside it, and
the npm registry's `@openai/codex` version frozen on the run. The tuple, the launch table, the verdict rules and the
artefacts are in [module_probes.md](module_probes.md); the conclusions are written up in the product repository,
`dew_flow_connect_other_ais · research/RESULTS_question_consultant_capabilities.md`. What cuts across modules:

- **The same claim lifecycle, composed again.** `ProbeCell` composes `Claimable` and `ProductPin` exactly as `GateCell`
  does; `Claimable.Reclaim` was widened with a forgiven count (the gate passes zero) so a quota hand-back never counts
  toward abandonment. The store reuses the gate store's guarded claim and owner-checked sweep; the probe tables joined
  the gate's publication walk, so `bench gate export --public` guards them with the same `PublicationGuard`.
- **A re-run APPENDS a generation; a run has no status.** The gate's forward-only `Finished` is what makes a re-run
  impossible there, so a probe run's open/finished is derived from its cells and `bench probes rerun` inserts generation
  max + 1 beside the old one; every read takes the highest SETTLED generation per lineage.
- **The one launcher was widened, not copied.** `AgentAskOptions` gained `AddDirectories`, `WebSearch`, `JsonEvents`, a
  tool allow-list and restricted mode; `ModelRuntimeKind` gained `CliAntigravity`; `CliArgv.For` refuses by name every
  option a CLI has no flag for. A second port, `ICliAgentTranscripts`, beside `ICliAgentRuntime`, hands the probes the
  failure shapes (exit code, both pipes, the wall) over the same launch, and `AgentAsk.Environment` lets a caller replace
  the child's environment — every existing caller still inherits; the probes pass a minimal set by NAME and scrub every
  secret-named and `BENCH_*` value from what the CLI printed. `ArtifactCommit` (stage → flush → hash → rename) was
  extracted from the gate's artefact store so both stores commit one way.
- **The read side is the gate's shape.** One pure `ProbeReport` answers `bench probes report --json`, `GET
  /api/bench/probes/runs[/{id}]` (mapped from `MapBenchApi`, the read port resolved per request, 503 when a host never
  registered it) and the console's **Probes** tab, byte for byte; the tab polls every 3 s through `LivePoller` while a
  cell is open, and re-measuring stays a CLI verb the page shows as a command (`bench-api` is read-only by decision).

## The scout calibration — a third sibling context (2026-10-12)

Until 2026-10-13 the shared rule put every subagent on Opus; the operator asked whether the read-only SCOUTS can run on Sonnet, ⌈1.5·N⌉
of them, without finding fewer of the files that matter or making more wrong claims. `Bench.*.Scouts` measures it per team
size (W1–W3): one cell = one `claude -p --model opus` session in a task's history-free tree, launching N scouts in one
message, read back from its stream (every child told apart by `parent_tool_use_id`). The tuple, the launch, the read-back,
the ledger, the analysis and the verbs are in [module_scouts.md](module_scouts.md); the plan is
[PLAN_scout_model_calibration.md](PLAN_scout_model_calibration.md) (IMPLEMENTED 2026-10-14). **Measured:** at one effort (`high`), Sonnet
teams found at least as many of the needed files as Opus teams, 1.6–1.8× faster and 34–56 % cheaper, with more wrong claims —
[RESULTS_scout_models.md](RESULTS_scout_models.md) (preliminary, 8 tasks), every cell in
[scout-calibration/cells.md](scout-calibration/cells.md); the pilot's Sonnet scouts had run at `xhigh` against Opus at `high` and
looked slow and dear until `--effort` pinned one level ([scout-calibration/pilot.md](scout-calibration/pilot.md) §11). The read API and
the Scouts tab are open in [todo/PLAN_scout_calibration_followups.md](../todo/PLAN_scout_calibration_followups.md).
What it COMPOSES from the contexts beside it, and what it ADDS:

- **Composed.** The probes' claim lifecycle and generations (`ScoutCell` = `Claimable` + `ProductPin`, a run with no
  status, re-runs appended), the gate store's guarded claim and owner-checked sweep, the one launcher (widened again:
  `ForwardSubagentText`, `MaxBudgetUsd`, `McpConfigFile`, `NoSessionPersistence`, and a line-by-line stdout sink in
  `ProcessRunner`), `ArtifactCommit`, the publication walk and `PublicationGuard` (the six `scout_*` tables joined it), the
  gate's blinded ids (`BlindedId.Mint`) and its codex read-only assessor launch (`FindingAssessor.OptionsFor`), the gate's
  quantile (`Quantile.Interpolated`, widened unrounded), and the probes' wire words (`ProbeReport.Kebab`).
- **Added: money that survives a crash.** A spend ledger on the run row — every attempt reserves its cap plus 20 %, is
  marked *launching* BEFORE the CLI starts, and settles exactly once: from its `result`'s `total_cost_usd`, or charged its
  whole reservation as unknown cost when no result survived. The stream is written to the artefact root as it arrives.
- **Added: a trust boundary measured, not assumed.** History-free trees (`git archive P` + one commit), an allow-list
  launch, a grant guard over the user settings, and a path audit that STOPS the campaign on an outside read that returned
  content.
- **Added: a pre-registered analysis.** Recall and wrong claims per task (runs averaged first, claims POOLED), the
  not-measured rule, a paired bootstrap that resamples whole REPOSITORIES with a fixed seed (`SeededDraws`, SplitMix64 —
  never `Random`), and `ScoutDecisions.Decide`, which reads only the one-sided bounds against the operator's margins. A run's
  KIND is frozen on it: a PRELIMINARY run (D7) reports its intervals and states no verdict.
- **Added (E2 S4, 2026-10-13): private tasks behind ONE projection.** A task is classified public or private (D10); a private
  task's id is its label (`p03`), so every tree, artefact and log path carries the label only. `ScoutPublication` is the one
  door every public writer takes — `tasks.json`, the report and its JSON and text, `cells.jsonl`, the RESULTS skeleton, the
  hand-check Markdown, the export walk's rows (`ScoutRowPublication`, projected copies), console and log lines, the refusals
  of trees and mirrors (the detail withheld to a local file), and `Program.cs`'s exception path for a scouts verb. What a
  private task publishes instead is an HMAC commitment (`ScoutCommitment`, `scout-commit-v1`: length-prefixed fields under a
  campaign key composed from the gate's `FileHashKey`/`FileHashKeyFile`, created once by `bench scouts key init` outside every
  checkout, root and grant, never regenerated). The deny-list scan of staged blobs (`bench scouts hygiene`, the opt-in
  `.githooks/`) is the second line, behind the projection. A second migration (`ScoutTaskPrivacy`) carries the classification.
- **The read side so far is the CLI.** One pure `ScoutReport` answers `bench scouts report [--json]` (byte-deterministic);
  the read API and the console's Scouts tab answer the same object in E3 S8 (D8). The scenario test that drives the whole
  flow is `ScoutsScenarioTests`, catalogued in [module_tests.md](module_tests.md).

## Guards that shape the API

Each is here because something went wrong that it now prevents; the catalogue is
[MEASURED_LESSONS.md](MEASURED_LESSONS.md).

- **Nothing is captured-or-zero.** `Captured` / `CapturedCount` carry a flag beside every value. Unreported
  tokens make a cost *unknown*, never free.
- **Unset is a refusal.** An empty model id or base url is refused rather than defaulted — an empty
  reranker id once resolved to a paid cloud model inside an arm labelled "$0 local".
- **A budget records the runtime that accepted it**, and a runtime refuses ceilings it cannot enforce. A
  cost ceiling is enforced by the harness not starting the next leg, never by a completion endpoint.
- **Discrimination is a property of a comparison**, not of a question, and nothing is deleted for being
  easy. Difficulty is a measured label per subject tier.
- **A suite version is frozen and hashed**; ground truth is commit-scoped and re-targeting is explicit.
- **Checkouts are read-only** — a bare clone per url, a worktree per commit, never a directory anyone works
  in.
- **A retrieval expectation in a lane with no retrieval is *not applicable*, not a miss.** Scoring it zero
  would make the no-tools baseline look worse than it is, and that baseline exists to be compared fairly.
- **A comparison names the MACHINE its numbers came off.** Target and suite were only half the scope: two
  runs on two machines differ for a reason that has nothing to do with the arm being compared.
  `MachineAgreement` (`src/Bench.Domain/Trace/MachineAgreement.cs`) folds a population of `MachineFacts`
  into four states — `OneMachine` · `SeveralMachines` · `PartlyRecorded` · `NotRecorded` — carried by every
  scope AND by every arm inside it, since the scope cannot say which arm is the mean over two populations.
  It is reported and **never refused**: a benchmark unable to span a driver update would be useless, so a
  fingerprint is a fingerprint and not a gate. The fourth state is the one a real database produces —
  partly probed — and folding it into agreement would let one probed run vouch for a population nobody
  read. This guard is younger than the defect it names: `ArmComparison` folded runs across machines in
  silence from 2026-08-20 to 2026-08-23 (`PLAN_hardware_sampler.md`).

## What does NOT exist yet

Stated because a description that quietly implies more than is built is the same defect as a stale diagram.

- **The delivered-work score has never run against a real model.** The pipeline is complete —
  `DeliveredWorkStage` decomposes, gates, weighs and corrects; `stage_payloads` keeps every exchange; and
  `bench rescore` replays the policy over them with no call. What has not happened is a single leg scored
  by a live model, so every number the instrument can produce is still a number from a scripted test. Its
  constants are also all inherited (`Bench.Delivered/Inherited.cs`), and the arm that would retire the
  *inherited calibration* badge — re-measuring the inflation property on this corpus — needs a solved code
  task, which the code lane's sandbox does not yet provide (`todo/PLAN_scoremeter_port.md` step 5).

- **Nothing here BUILDS a corpus, and the machine for it is complete and uncalled.** A run reads whatever the
  operator already indexed — `ApproveCorpusAsync` inspects the collection a search will reach and refuses a
  recipe that disagrees — and it never starts an index pass. `IndexPreparation` (four states, an owner, a
  heartbeat, a stranding rule that needs both a stale beat and a provably dead owner), the
  `index_preparations` table and `PostgresPreparationStore` all exist and are tested; audited 2026-08-23,
  `IPreparationStore` has **no caller and no DI registration** anywhere in `src/` or `hosts/`. Two
  consequences worth stating together: cells are never gated on a corpus being `Ready`, and this harness
  cannot leak a corpus — so `todo/PLAN_corpus_litter.md` is preventive rather than curative, and its `bench_`
  namespace has nothing to name until the wiring (`todo/PLAN_variant_matrix.md` step 5) lands. This is the
  largest instance of the "built and never called" class this repository keeps meeting.

- **Session tracing covers ONE runtime, and its completeness is unmeasured.** The Claude Code path runs
  end to end — hooks, collector, schema, classifier, detectors, the Math tab and the editor branch — but
  the other three vantage points in `todo/ai_math/PLAN_session_measurement.md` are open: the universal
  OpenAI-compatible proxy (Codex · Kimi · local models), Gemini's own OTLP, and the in-process adapter.
  The last of those is the one that matters most and is easiest to underrate: `ToolLoopRunner` sees every
  turn **by construction**, so it is the only lane that can say what a hook MISSES. Until the same task is
  traced both ways, every completeness claim about the hook path is an assumption. The hook's own latency
  is likewise measured by hand (~175 ms) and asserted by nothing.

- **The investigate arm runs END TO END; the diff-producing arms wait for the sandbox.** `FixArm`
  (full · investigate-only · implement-only, `todo/PLAN_investigate_vs_implement.md`) is a matrix axis,
  a `cells` column defaulting `Full`, a leg-identity suffix (`!investigate-only`) and a report
  dimension. `bench run --task-kind fix [--arm investigate-only]` plans it; the leg's prompt is the
  statement plus the diagnosis CONTRACT (`DiagnosisPrompt` — one fenced JSON block: anchors, mechanism,
  fixIntent), the answer is scored by `DiagnosisScoring` (parses · anchor recall against the question's
  own causal anchors · precision · the symptom trap where authored) beside the ordinary metrics, and
  the leg records PHASES (`leg_phases`: Investigate closed from the settled outcome, Judge left Pending
  for the judge pass, later phases Stopped on a cap or crash). The `full` and `implement-only` arms are
  refused at PLAN time by name — the sandbox executor does not exist and the code lane is
  attended-only (`PLAN_code_lane.md` §4.2), so a cell the runner could only block cannot be created.
  Code tasks land through `bench questions harvest` (a merged fix: derived base/seed/anchors, the two
  gates, `CodeTaskJson`); the landed reference answer is the reference FIX itself, and that is what the
  diagnosis judge frames its verdict around (`JudgeFraming.Diagnosis`, chosen by the run's stored kind —
  this bullet used to say harvested tasks were *not judgeable*, and stopped being true when the harvest
  began landing the fix as the reference). The console declares the CODE kind its own tab —
  `/benchmarking/code`, the fix runs alone. The Sidecar tab remains the sidecar question's: its stopgap
  flat list briefly rendered fix runs under a hardware comparison, caught by the operator 2026-08-21;
  task detail on the code tab (statement, phases, diff, signals) is `PLAN_code_lane.md` §7 step 8's
  open tail.
- **The tool loop EXISTS and nothing reaches it.** `ToolLoopRunner` turns, the doctrine reaches the system
  prompt, a spent turn ceiling settles as a cap, and a tool expectation scores (*The lane catalog, and the
  loop*, above) — but `LegPlan.Lanes` is populated by **nobody**, so every cell resolves to the floor and
  the runner takes the single-completion path it always took. Three things stand between here and a first
  agentic leg, in this order:

  1. **No engine advertises a real JSON Schema.** Both `FilesystemEngine` and `QlnEngine` describe their
     arguments in a shorthand — `{"path":"string","startLine":"int?"}` — which is valid JSON and is not a
     schema: no `type`, no `properties`. The runtime parses it and sends it as `parameters`, so a model
     would be handed nonsense and the symptom would read as *"the model cannot use tools"* rather than
     *"we sent it a broken schema"*. This is the one that must be fixed first, because everything measured
     before it would be measuring our own defect.
  2. ~~**Nothing resolves a lane name into a surface.**~~ **DONE.** `bench run --lanes <names>` joins the
     catalog to the plan: each named lane is an ARM of the matrix, resolved before a single cell exists, so
     a retired lane, an unknown name, or a presentation this build cannot serve ends the run there rather
     than three hours in as a wall of identical leg failures. The engine is built in the plan path and
     TRAVELS inside `ToolSurface.Looping` — the prediction that it needed a container registration was
     wrong, and wrong in a way worth keeping: it has to be rooted at the run's pinned checkout, a path
     nobody knows until well after the container is composed, and `LegRunner` already reads its engine off
     the surface. So there is no engine factory and no DI entry, only a constructor call where the tree is
     finally known.
  2b. **And nothing carried the loop's call ledger to the scorer.** `ToolLoopResult.Calls` existed,
     `AnswerScoring` had a rule for a `ToolUsed` expectation, and no code joined them — so every leg scored
     as though no tools existed. **DONE**: `LegRunner` now observes what the subject called and the metric
     reports three readings a passing suite could not previously tell apart. *Called* is a 1; *offered and
     ignored* is a real 0 — one of the more interesting results the wording experiment can produce; and
     *never offered* is the only not-applicable, because scoring the floor zero for a tool it never had
     would flatter every tool lane by exactly that much. The gap was invisible precisely because the missing
     wiring rendered as "not applicable", a sentence that reads like a considered verdict. A **refused** call
     still counts as called: the expectation is about SELECTION, which is what a description is measured on,
     and the outcome survives on the `ToolCall` record for the different question.

  3. **Then the MCP bridge.** `dew_flow_mcp` is not vendored here and `McpBridgeEngine` does not exist —
     which is what the 4/63-against-36/63 comparison needs, since that arm must be measured genuinely
     in-process. It is NOT a prerequisite for the first agentic leg — which has now RUN: `FilesystemEngine`
     already serves four
     real tools and is the native-tools baseline that scored 36/63.

  The loop's per-leg wall budget was designed before any of this (`LegDeadline`), deliberately:
  retrofitting it after the first long agentic campaign means discovering it from a multi-day gap in a log.
  **It was designed and not connected, and that was found by reading rather than by running** — the loop
  computed `ForCall` ONCE, outside the turn loop, so every turn received the wall as it stood before turn
  one. The type's own doc comment describes the mechanism the call site defeated: narrowing the wall to the
  remainder "is what makes twenty-five turns share one ceiling instead of each starting a fresh one". A
  25-turn lane against one hanging endpoint would therefore have spent 25 walls — 4 h 10 m where 10 minutes
  was declared, which is the exact arithmetic `LegDeadline`'s summary uses to argue for itself. The loop now
  takes the deadline and a clock, recomputes the remainder each turn, and stops BETWEEN turns when the wall
  is gone: as a failure, so the existing `UnansweredAsync` settles it as a wall `CapExceeded` rather than a
  crash. No campaign had run long enough to show it, which is the point — a budget nothing enforces reads
  identically to one that works until the day it costs a week.

  **The first agentic run, 2026-08-22 — the number this repository exists to produce.**
  `Gemma4-26B-A4B-Uncensored:latest` over Ollama, nine `code-lookup` questions against `dew_flow_rag_qln`
  at `0daa9254`, both lanes in ONE run so the pairing is within-run:

  | lane | legs | passed every expectation | failed metric assertions |
  |---|---|---|---|
  | `fs-bridge` — four filesystem tools, locate-first doctrine, 12 turns | 9 | **6** | 3 |
  | `floor` — no tools, no doctrine | 9 | **0** | 12 |

  Same model, same questions, same seed, same wall; 18 legs in 6.5 minutes, none refused or faulted. The
  target is a repository no model has seen, so a passing answer naming a private method in a named file is
  evidence of reading rather than of recall.

  **The unpredicted observation.** Floor answers average **3 291 characters** and tool answers **417**.
  Given nothing to read the model writes long speculative prose; given a tree it answers short and specific.
  Answer length is therefore a candidate signal for "answered from weights" that costs nothing to record.

  **The ledger, built the same day, and the first thing it falsified.** Every tool call a leg makes is now
  durable — order, turn, phase, arguments as sent, and each call's outcome (`tool_calls`, plus a
  `results.ToolsOffered` column, because an empty row set alone cannot tell "this lane had no tools" from
  "the subject ignored four"). With it, a third lane `fs-mute` ran the identical four tools with **no
  doctrine at all**:

  | lane | passed of 9 | legs opening with a blind `read_file` | tool calls | mean answer chars |
  |---|---|---|---|---|
  | `fs-bridge` — locate-first doctrine | 6 | **0 of 9** | 27 (3.0/leg) | 417 |
  | `fs-mute` — same tools, no doctrine | **7** | **0 of 9** | 23 (2.6/leg) | 1 218 |
  | `floor` — no tools | 0 | n/a | 0 | 3 291 |

  **The doctrine is inert for this subject.** Every leg in BOTH lanes opened with `search_literal` or
  `list_directory`; not one opened by reading a file it had guessed at. The doctrine's whole claim — locate
  before you read — is one this model already satisfies unprompted, so the instruction had nothing to add,
  cost ~15 % more calls, and scored one leg lower (noise at n=9, but not support). This does not refute
  doctrine-wording effects in general: the 16.5-of-63 swing that motivated the axis came from a different
  model over a different tool set. It is a result only the ledger could produce — without a record of call
  order the claim was unfalsifiable and would have been carried forward as a design belief.

  **THE FULL BANK, AND A REVERSAL WITHIN THE DAY.** 26 accepted questions, six groups, three lanes, 78 legs,
  none refused or faulted: `fs-bridge` (tools + doctrine) **18/26**, `fs-mute` (same tools, no doctrine)
  **14/26**, `floor` **2/26**. The "inert" verdict above came from `code-lookup` alone — and `code-lookup` is
  the ONE group where the doctrine loses (6 against 7). The doctrine's whole margin is `bug-root-cause`, 6
  against 2 on seven questions. Repeat noise is zero, so neither number is jitter; the slice was simply not
  the population, which is the exact failure this family's rule about held-out splits was written against.

  **The ledger also says the MECHANISM was misread.** Both lanes open with a locating tool essentially always
  (0 of 32 legs opened with a blind `read_file`), so the doctrine's stated claim really is one this model
  satisfies unprompted. What it changes is engagement: `fs-bridge` makes 4.3 tool calls a leg whether it
  passes (4.4) or fails (4.1), while `fs-mute` averages 2.2 — 3.7 when it passes and **0.5 when it fails**.
  Undirected, the model had four tools and answered from its weights anyway. So the doctrine removes the
  *don't bother* failure mode rather than reordering anything, which is why it is worth four legs on "why does
  Y happen" and nothing on "where is X". **"A good tool nobody calls" is no longer a hypothetical: it is the
  measured failure mode of an undirected tool lane.**

  **L1, and the bound on that verdict.** Six one-turn micro-tasks whose expectation is WHICH tool was
  called, three wordings, one run — the third adversarial on purpose (*read first, search later*), because
  three similar-good wordings cannot tell an inert channel from a redundant instruction. Correct tool choice:
  **6/6 locate-first, 5/6 no doctrine, 4/6 read-first**, monotone and in the predicted order. So the doctrine
  channel is NOT inert; the L2 doctrine was **redundant** — the model already ordered its calls correctly on
  those questions, while at L1 the same doctrine fixed the one case where the default was wrong (it listed a
  directory instead of reading a file whose exact path it had been given). The adversarial arm produced the
  failure this axis exists to catch, on demand: on the file-names question it made **no tool call at all**.
  Not yet a calibration — repeat noise is unmeasured and n = 6.

  **Repeat noise: ZERO, measured (2026-08-22).** Nine questions × five repeats, one lane, one seed. Not a
  single verdict flipped, and at the finer grain every question produced exactly ONE distinct tool sequence
  across all five. Temperature 0 with the seed as sent reproduces the behaviour, not merely the score. So a
  spread of one leg is already above this stand's noise, and the remaining uncertainty is about the QUESTION
  SET — nine is nine — rather than about the instrument. The prediction written before the run (about one leg
  in nine would flicker) was wrong in the safe direction.

  **`bench resume --run <id>`, and the claim it made honest.** `RunCommand`'s summary said the harness "is
  built to be stopped and resumed", and that held for one thing only: the sweep hands back cells a dead host
  CLAIMED, inside a drain still running. Nothing could pick a run up from a cold start — `bench run` always
  plans a NEW one — so a campaign killed part-way left its cells `Pending` in a run stuck at `Running`
  forever, which is also the stuck in-flight state rule 8 forbids. Found by losing 6 of 45 legs to a shell
  timeout, then verified by finishing that exact run.

  The boundary it draws is the interesting part: **a run's identity comes from storage, only its reachability
  from the operator.** Questions are rebuilt from the bank and proved byte for byte against the stamp the run
  froze (the same guard the judge applies, now one shared function rather than two copies); subjects, lanes
  and variants come off the cells; a `--model` that disagrees with them is refused, because the second half of
  a campaign measured on a different model under the first half's label is a substitution nothing downstream
  could detect. The endpoint and the wall are named again, because a run stores neither — an endpoint is where
  a model was reachable that day, not a property of the measurement. A **retired** lane resumes fine, which is
  what retired rows stay listable for; two orderings were wrong first and both were caught by tests, not by
  review: the checkout was demanded unconditionally (a `--no-checkout` run could not resume), and a lane name
  the catalog never held was refused as "deleted" when it is the default `no-tools` floor.

  **And the metric a console offered that could never match anything.** The run page's metric control listed a
  published catalog containing `Tool use` — while every stored tool metric is named per tool,
  `Tool use: search_literal`. Verified: `--metric "Tool use"` reports `0 of 0 discriminate`. So the one axis a
  tool run produces rendered as an empty table, which reads as a broken run rather than as a metric nobody
  recorded. The page now asks the run what it measured, exactly as the arms page already did — the comment
  explaining why was already written there, on the route the run page had not copied.

  **A defect the L1 rung exposed before it could be built.** A leg that spent its turn ceiling was discarded
  WHOLE — no result, no ledger — so a one-turn lane, where spending the turn on a call is the success
  condition, settled as a refusal every time and could never be scored. Verified against a live model: two
  legs, one tool call each, **zero results and zero calls stored**. Storing and scoring are now separate. A
  capped leg keeps its artefact and its ledger with NO metrics, so the most diagnostic leg there is — the one
  that thrashed through its entire ceiling — stops being the one whose evidence is destroyed, and no unscored
  leg is enrolled in an average. `MaxTurns = 1` is read as the L1 rung rather than a smaller L2.

  **The answer-length gradient sharpened**: 3 291 chars with no tools, 1 218 with tools and no doctrine, 417
  with tools and the doctrine. The doctrine did change behaviour measurably — it made the model terser — it
  just did not change the ordering it was written to change.

- **The gate benchmark drives the product and assesses nothing yet.** Its store (E2) and its driver (E3) exist
  (*The gate benchmark*, above): cells run and settle with facts and hash-only findings. There is no assessor
  launch, no import, no route and no tab, so no supported-% exists; the first number worth reading waits on E4 and on
  E7's A/A against a Python run at the same product sha (`research/PLAN_coai_gate_model_benchmark.md`).
- **No cloud runtime.** Only the OpenAI-compatible local one.
- **No hardware sampler** and no UI. The API route group IS hosted now — `hosts/Api` (`bench-api`), the
  AppHost's only project resource — but it is READ-only: nothing over HTTP starts a run, and that is a
  boundary rather than a gap (*The comparison*, above).
- **`Discrimination.Usable` still has no caller**, alone among the pieces the report wired in. It returns the
  questions a report may RANK on, and calling it would change what a ranking is — from the mean over a run's
  questions to the mean over the ones that separate these subjects. That is a decision about the measurement
  and not a wiring gap, so it is named here rather than made silently.
- **`Mindex` and `Http` are `EngineKind` members with no adapter.** A run naming one gets `NoRetriever`, which
  refuses by name before any cell exists — honest, but the axis reads as available in the enum and is not.
- **`IBenchStore` / `InMemoryBenchStore` are dead** — nothing calls them.
- **The bank COVERS two of its six groups**, which is the one gap no amount of running compensates for: every
  axis multiplies over the question set, so a comparison drawn from this bank today is a comparison about two
  groups. Open work is `research/PLAN_question_bank_coverage.md`, and `gemini` has still authored nothing across
  several distinct failures.

  > This bullet used to say the pipeline had *no throughput number*, that **`pr-diff` cannot be authored at
  > all**, and that **all three reviewer slots are one model**. All three had stopped being true — the
  > throughput is measured in `PLAN_question_authoring.md` (17 accepted of 22, ~7 min per accepted question),
  > `GitHistory` hands the author the history it could not read and `pr-diff` questions have since been vetted,
  > and *Vetting*, above, records a panel of three different models. The gap list had drifted from the body of
  > its own file, which is exactly the defect this file's status line warns about; corrected 2026-08-19.
- **Two variant axes cannot be honoured yet, and they are the corpus ones.** `bench run --variants` plans one
  leg per variant and the engine serves everything a recipe names except **chunk size** and **embed model**,
  which it derives from its own configured recipe rather than from a request. So two variants differing only
  in chunk size are two variants it cannot distinguish, and what a run records instead is the collection that
  answered. They land with the index preparations below and with `dew_flow_rag_qln ·
  todo/PLAN_search_variant_axes.md` steps 3–4.
- **A pass cannot be TRIGGERED from here.** The echoed axes are now asserted and a mismatched cell is blocked
  (`EngineAxes.AssertAppliedIn` → `LegRunner.BlockAsync`), and `index_preparations` holds a preparation's owner,
  heartbeat and stranding sweep — but nothing starts an index pass over HTTP, so a corpus the engine has not
  built is a refusal the operator satisfies by hand. That is the tail of step 5 in
  `todo/PLAN_variant_matrix.md`.
- ~~**The checked-out tree is verified but not yet READ.**~~ Corrected 2026-08-21: two lanes read it now —
  the fs-bridge agentic lane roots `FilesystemEngine` at the run's pinned checkout, and a CLI subject
  investigates its own disposable worktree copy of that tree (*A CLI as a measured subject*, above). The
  retrieval lane still reads the engine's index, which is its design rather than a gap.

## Agent instructions and the Claude adapter (2026-11-11)

The family's shared rules are the `dew_flow_conventions` submodule at `.agents/conventions`, pinned at its `release`,
and read through its resolver (`.agents/conventions/tools/rules.mjs`) as `AGENTS.md` and `.agents/conventions/ENTRY.md`
say. This repository's own instructions are `.agents/PROJECT.md`; the root `CLAUDE.md` only imports `AGENTS.md`.

Claude Code gets its rules through the **adapter** in `.claude/` (story 3.B of the conventions plan, 2026-11-11): five
hook files byte-identical to the release's `settings/hooks`, registered in `.claude/settings.json`, which is the
family template; its permissions are the ones this repository had before.
- `load-instructions.mjs` (SessionStart) puts the resolver's every-task rules into the session, or says INCOMPLETE,
  with the restore commands, when the mount is missing.
- `ensure-user-guard.mjs` (SessionStart) installs the user-level subagent-model guard into `~/.claude`.
- `build-flags.mjs` (PreToolUse on Bash/PowerShell) refuses `dotnet build`, `msbuild`, `publish`, `pack` or `restore`
  without the worker-pool limit (`-m:4`). It reads only the command text an agent runs: a script the command calls is
  not inspected, and CI runs no hooks. Every documented build line carries the limit.
- `subagent-model.mjs` (PreToolUse on Agent/Task) refuses a subagent launch without a model alias.

**With the session traces.** `bench sessions install` writes its measurement hooks into `.claude/settings.local.json`
(`hosts/Cli/SessionHooks.cs`). Claude Code merges the hooks of both files and runs all of them, so nothing is
duplicated. One effect is visible in a trace: a call that `build-flags.mjs` refuses gets its `PreToolUse` event and no
`PostToolUse`, because the tool never runs, so it shows as a call without an end.

The hooks are the conventions repository's code, tested there. CI's plans job runs `adapter-check`, which fails when a
copy drifts or a registration is missing, and `pin-check`, which fails when the pin lags `release`. A pin bump recopies
the hooks.

## Local test runs are capped and lowered (2026-10-11)

The shared rule `common.local-cpu-budget` applies here. `tests/Bench.Tests/xunit.runner.json` sets
`maxParallelThreads: 8` and is copied to the output. Measured on xunit.v3 4.0.1: an uncopied file is never read, and
the runner then takes one thread per CPU. Builds and test runs go through `.agents/conventions/tools/low-priority.mjs`
(BelowNormal on Windows, nice 19 elsewhere). CI is exempt and unchanged. `LocalCpuBudgetTests` checks four things:

- the config and its Content item;
- the copy this run read;
- the documented commands;
- an observed peak, from nine probe classes that must never all run at once.
