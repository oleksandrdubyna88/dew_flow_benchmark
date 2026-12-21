# PLAN — language comparison v2: publish the references and the trap tables, and make the leak checks know what is published

> Status: **plan only, nothing implemented yet, 2026-12-21.** Scope: item 2 of the closeout plan. One registry of published
> material in the bench repository, the change to `leakcheck` that reads it, a conditional change to the push check, and the order of the publication in the task repository.

Parent: [PLAN_lang_comparison_v2.md](PLAN_lang_comparison_v2.md) (entry 15.1: Stage 2 cancelled, 2026-12-20; the Definition of
Done item *Publication*, line 687; item 11 of the operative part, line 593). Closeout: [PLAN_lang_comparison_v2_closeout.md](PLAN_lang_comparison_v2_closeout.md),
item 2. The owner gave the go for this publication on 2026-12-21. The task repository is `oleksandrdubyna88/dew_flow_ai_language_comparison`
(cited by name, parent D39: it holds no plan file).

**Rule for every agent that works on this plan (parent D41).** Do not open, list or read anything under `~/rsd/lang-v2/explore/`
and do not read a `heldout.key`. Code and tests use invented fixtures only. Only the team lead runs a command against the real
private side, on the host. This plan was written from the code, the plans and a public clone of the task repository; the
private side was not read.

## 1. Goal and symptom

**Goal.** Publish, in the task repository, the reference solutions and the trap coverage tables of tasks 04, 05, 06, 07, 08
and 10. After the publication, the leak checks must treat exactly the published files as public and must still catch all
other private material.

**Symptom (2026-12-21, the team lead's local scan).** One candidate commit that adds the references to a clone of the task
repository was scanned with `explore.mjs leakcheck --candidate-repo <clone> --candidate HEAD`. The result was FAILED with 8858
places. The first ten places named defect-witness files. This is the design of the check, not a defect: reference lines are
needles, a witness overlay is a copy of the reference with one defect, so it shares almost all its lines with the reference,
and the trap and witness ids are forbidden words. Without a change, every later scan of the task repository fails after the publication.

## 2. What is published and what is not

| Part | Private source | Public place | Count |
|---|---|---|---|
| 1. References | `refs-NN/**` for each of the six tasks (C# sources, Node sources, `ref.py`, `ws/build.sh`, `ws/run.sh`, `samples/`), without `__pycache__`, `bin`, `obj`, `node_modules` | `tasks/<NN-slug>/reference/<same path>` | 160 files |
| 2. Trap coverage tables | `heldout-NN/manifest.json`, byte for byte (its sha256 is `manifestSha256` in `spikes/lang-explore/inputs/heldout-frozen.json`) | `tasks/<NN-slug>/trap-table.json` | 6 files |
| 3. README | new text: two rows in the *Layout* table of the task repository's `README.md` (§7.3) | `README.md` | 1 file changed |

**Not published:** the held-out cases (`cases/`, `suite.enc`), the defect witnesses (`mutants/`), `gen.py`, the oracle files,
`traps.txt`, the private notes, the test-design aids, every key, and the blind-adjudication packets (open point O1).

## 3. Facts from the code

All paths are from the bench repository's root. `LE` is `spikes/lang-explore/lib`, `LB` is `spikes/lang-bench/lib`.

| # | Fact | Where |
|---|---|---|
| F1 | The code needles of a quick task are the lines (30 characters or more, not an import, not bare punctuation) of `heldout-NN/mutants/**`, `gen.py`, `brute.py`, `handcheck.md` and of every source file under `refs-NN/`. The first file that holds a text names the needle. | `LE/leak-material.mjs:31`, `:66`, `:72`, `:80` |
| F2 | One collision rule exists for code needles: a line that the committed runner or a public template also holds is dropped and counted per task (`collisions`). Case lines never use it. | `LE/leak-material.mjs:72-77`, `:122-128` |
| F3 | The public sets are read at `origin/main`, never at HEAD, so a line on the branch under scan cannot exempt itself. A ref that cannot be read gives no exemption. | `LE/leak.mjs:31`, `:42`, `:45` |
| F4 | The case tiers (short case lines, exact line, window, chunk) read `cases/` only. The code needles feed the substring tier and the exact-line tier. | `LE/leak-material.mjs:163-172`, `LE/leak-lines.mjs`, `LE/leak-windows.mjs`, `LE/leak-chunks.mjs` |
| F5 | The ids of a quick task are the entries of `traps.txt` and the witness ids and trap names of `manifest.json`. They are forbidden as whole words in `research/lang-v2/*.md` and in the gate records. No id scan reads the task repository. | `LE/leak.mjs:57-74`, `:77`, `:175-184`, `LE/package-manifest.mjs:68`, `LE/leak-gates.mjs:16-21` |
| F6 | The gate records have a second rule that reads no list: any `h` and three digits is a finding. | `LE/leak-gates.mjs:9` |
| F7 | The private-note shingles are six-word windows minus the windows of the plans and the pins file. A person's reading (`leak-reviewed.json`, hashes only, outside git) is the only way to exempt a private line, phrase or chunk. | `LE/leak.mjs:88`, `:96`, `LE/leak-reviewed.mjs:1-15` |
| F8 | The task repository's half and the candidate scan use the same material and have no baseline exemption. The task half scans the tree at HEAD, so published lines fail on every later run, not only on the publication commit. | `LE/leak-task-repo.mjs:56`, `LE/leak-candidate.mjs:73`, `LE/leak-texts.mjs:1-3` |
| F9 | `manifest.json` holds `caseCount`, `cases` (ids and two sha256 per case), `traps`, `witnesses`, `load`, and **`references`: free text per stack, "the author's notes; never read by the tool"**. | `LE/package-manifest.mjs:3-7`, `:15` |
| F10 | The road into the task repository: a pull request, pushed through the `pre-push` hook, which runs the push check on the exact sha. The task repository has no CI (no `.github/` in its tree at `f3d256e`, a clone of 2026-12-16), so its pull requests follow merge condition 5: the bench-side checks run on a checkout of the head, and their commands, exits and the head sha are recorded in the pull request. | `spikes/lang-bench/push-check.mjs:1-34`, `research/PLAN_lang_comparison_v2_E8_F2.md:106-116` |
| F11 | The push check has its own needles and rules, which `leakcheck` does not have: six-word runs and literal tokens of the private test-design aids, secrets, and for every path a link rule (`https?://`), the known-task needles and the family names; for paths under `tasks/` also the plan-id rules (for example a `D` and one or two digits). | `LB/push-check.mjs:16`, `LB/push-visible.mjs:6-19`, `LB/push-needles.mjs:45-81` |
| F12 | Parent D52 (3): an exemption of the push check names an approved value at an approved place (a path, or a passage pinned by its hash), never a class of text. | `todo/PLAN_lang_comparison_v2.md:1323` |
| F13 | The second D41 check, the private line scan (`~/rsd/lang-v2/briefs/leakscan-lines.py`), is outside git and reads `heldout-NN` and `refs-NN` as whole lines. A change to it is recorded as a dated line in `spikes/lang-bench/inputs/checkpoints.md` (the precedent of 2026-11-10 was owner-approved). | `todo/PLAN_lang_comparison_v2.md:721-726`, `spikes/lang-bench/inputs/checkpoints.md:98` |
| F14 | The frozen set of the comparison is bound to the pinned workspace commit and to the tag `spec-frozen-B-20261118`, not to the tip of the task repository's `main`. | `LB/task-repo.mjs:15`, `LB/freeze-hashes.mjs:1-3` |

## 4. Decisions

| # | Decision | Reason |
|---|---|---|
| P1 | **One registry, committed in the bench repository:** `spikes/lang-explore/inputs/published.json`. It is the decision record of what is public. | One place for one decision (`common.one-road-in`). Both checks can read it. |
| P2 | **The registry is read at `origin/main` of the bench repository**, by git, never from the working tree. | F3. A registry committed on the branch under scan cannot exempt that branch. |
| P3 | **The check exempts from the PRIVATE copy, verified by hash.** For each entry the check reads the private file, computes its sha256 and compares it with the registry. It does not read the task repository to learn what is public. | (a) The candidate commit must pass before it is public. (b) A scan of a candidate alone has no task repository. (c) If the check read the task repository's `main`, a leak that reached `main` once would exempt itself for ever. (d) A remote ref moves with each fetch; a hash in a reviewed pull request does not. |
| P4 | **A registry that is there and wrong is a refusal (exit 4), never "no exemption".** This covers: not JSON, a wrong shape, an unknown field, a bad path, a private file that is missing, a private file with another sha256, a trap table whose sha256 is not `manifestSha256` of the frozen record. | The owner's rule for this plan: no silent false pass and no silent false fail. |
| P5 | **No registry is a legal state and is said.** When `origin/main` holds no `published.json`, or the ref does not resolve, nothing is exempt and a progress line says so. | It is the state of every checkout before pull request 1 merges and of every test fixture. It is the stricter result (F3). A later FAILED run shows the line, so the cause is visible. |
| P6 | **The exemption is by text, for code needles only.** A code needle is dropped when its normalised text is a line of a registered, verified reference file. The source of the needle does not matter: a witness line, a `gen.py` line or an oracle line that equals a published line is dropped too. | The check cannot tell two copies of one text apart in a haystack. A text that stands in a published file is public. |
| P7 | **Every case tier is untouched.** The registry is asked in one place, `codeNeedle` (`LE/leak-material.mjs:72`). A case line that a published file also holds stays a needle. | A reference that holds a case line is a finding a person must read. |
| P8 | **Note shingles do not change.** A six-word note phrase that stands in a published file stays a finding. The only way out is the person-reviewed list (F7). | The references were written as private files. The shingle tier and the case tiers are the only mechanical reading of them before they go public. Alternative, NOT taken: add the published text to `decidedPublicText`. It needs the owner's word and a line in `## Changes` (open point O4). |
| P9 | **Ids of a registered trap table are public words in the public notes.** For a task with a registered, verified trap table, the ids that the manifest names (witness ids, trap names, the case ids of `cases`) leave the list that `leakIds` scans for. An id of `traps.txt` that the manifest does not name stays. | The trap table publishes exactly these words. |
| P10 | **The gate records keep the full id list and their case-id rule (F6).** | Parent D25's rule is about the form of a gate record. The publication does not change it, and no new gate record is made. |
| P11 | **The registry can make only two kinds of file public:** `reference` (a file under `refs-NN/`) and `trap-table` (exactly `heldout-NN/manifest.json`). An entry that names any other private file is a refusal. | A wrong or hostile registry entry can never exempt a case, a witness, `gen.py` or an oracle file. |
| P12 | **The whole registry is verified in every run, also with `--task NN`.** The set of public lines is one set for all tasks. | A needle of task 04 can equal a published line of task 05 (shared scaffolding). `refs-NN/` and `manifest.json` are clear files; the build confirms this from `LE/heldout-context.mjs` and `LE/heldout-lifecycle.mjs`. Cost: with a registry in force, a host that holds only a part of the private side cannot run the check. |
| P13 | **A new tier `file`:** a haystack file whose bytes are the bytes of a private code file that is not registered (a witness file, `gen.py`, an oracle file, an unregistered reference) is a finding. | P6 opens one hole: a witness whose defect is a removed line, a short line or a boilerplate line has no needle of its own any more. Before this plan, a copy of it was found by its other lines. The `file` tier finds a byte-equal copy. A partial paste stays unseen (§11). This is the first part to cut if the build must shrink; cutting it is a line in `## Changes`. |
| P14 | **The publication is byte-equal and is checked by a tool** (`published-check`, §6.5): each registered public path of the candidate holds the registered sha256, and the candidate holds no other file under `tasks/*/reference/` or `tasks/*/trap-table.json`. | "Exactly the published material" in both directions. The references are evidence: the package verdicts were given on these bytes. |
| P15 | **The road is the normal one (F10):** a pull request in the task repository, pushed through the hook, under merge condition 5. No direct push, no `--no-verify`. | `common.one-road-in`; the ruleset on `main` refuses anything else. |
| P16 | **Push-check refusals are measured first (step 0) and never worked around.** If they exist, the push check reads the same registry (§7.2). `secrets` can never be exempt. | F11, F12. |

## 5. The registry

```json
{
  "schema": 1,
  "decision": { "by": "owner", "on": "2026-12-21" },
  "files": [
    { "task": "04", "kind": "reference", "source": "<path under refs-04>", "public": "tasks/04-rule-api/reference/<the same path>", "sha256": "<64 hex>" },
    { "task": "04", "kind": "trap-table", "source": "manifest.json", "public": "tasks/04-rule-api/trap-table.json", "sha256": "<64 hex>" }
  ]
}
```

**Shape rules (each failure is a refusal that names the entry by its number, never a value):** only the keys shown; `task` is a
quick task of the pins; `kind` is one of the two; `sha256` is 64 lower-case hex digits; `source` and `public` are relative
paths of the characters `A-Z a-z 0-9 . _ @ + -` in segments joined by `/`, with no empty segment, no `.` or `..` segment and at most 240
characters; for `reference`, `public` is `tasks/<NN>-<slug>/reference/` plus `source`; for `trap-table`, `source` is exactly
`manifest.json` and `public` is `tasks/<NN>-<slug>/trap-table.json`; no `public` path and no `(task, kind, source)` appears twice.
A file name outside the character set is a refusal at the fill step; the set is widened only by a reviewed change.
An optional per-entry key `pushExempt` exists only if §7.2 is built.

**Reading (`readPublished`).** `git rev-parse --verify origin/main^{commit}`, then `git ls-tree origin/main -- <path>` (exit 0
and no line means the file is absent; another exit is a refusal), then the blob. The three results: no registry (P5), a
registry, or a refusal (git fails, the blob cannot be read, or the shape rules fail). The identity of a registry is the short commit of `origin/main`, the first 12 hex digits of the sha256 of the
blob, and the entry count. A test seam gives another ref (`io.publicRef`, the seam that exists); the command line has no option for it.

**Verifying (`verifyPublished`).** For every entry: the private path is `refs-NN/<source>` (`refsDirOf`, `LE/heldout-quick.mjs:84`)
or `heldout-NN/manifest.json`. The existing link refusal runs first (`LE/leak-material.mjs:51`). The file is read once as bytes:
sha256 for the comparison, then the same bytes as latin1 text, split at `\n` and normalised with `normLine`, exactly as the
needles are built (`LE/leak-material.mjs:85`). A trap table is also compared with `manifestSha256` of the task in the frozen
record the run was given; a task with no entry there cannot have a registered trap table. The result: the set of public lines,
the public ids per task, and the counts. Refusal sentences name the task, the registry path and the kind of problem. They never hold a line.

**The fill (the team lead, on the host).** `explore.mjs published-print` (§6.5) prints the registry from the private side. The
lead compares the count with the owner's list (160 + 6 = 166) and reads the path list, then commits the file.

## 6. What changes in the check

### 6.1 Code needles

`codeNeedle` (`LE/leak-material.mjs:72`) gets the set of public lines beside `runnerLines`. Order: too short or boilerplate
→ no needle (as now); a runner or template line → collision (as now); **a public line → dropped and counted per task**; else a
needle. The set travels on the one road: `openedMaterial` (`LE/leak.mjs:206`) reads and verifies the registry once per run →
`leakMaterial` → `buildMaterial` → `substringNeedles` → `addTask` → `codeNeedles`. `codeNeedles` has one call site
(`LE/leak-material.mjs:126`); a test keeps it so. Because the exact-line tier's code keys are built from the same needles
(`codeByKey`, `LE/leak-material.mjs:170`), both tiers follow with no second change.

What stays a needle, by construction: every case line of every tier; a witness line that no published file holds (the defect
line, when it has 30 characters or more and is not boilerplate); every line of `gen.py`, `brute.py` and `handcheck.md` that no
published file holds; every line of a reference file that is not registered; every note shingle.

### 6.2 The `file` tier (P13)

The material gains `fileHashes`: the sha256 of the bytes of every private code file of F1 that is not a registered, verified
file, with its task and source name. `scanText` (`LE/leak-scan.mjs:47`) hashes each text that is a file or a blob once (its callers say which; a diff and a
commit message are not hashed); an equal hash is a finding `{ tier: 'file', file, line: null, task, caseFile: <source>, … }`. It has no
baseline exemption (like a shingle finding). Empty files are skipped.

### 6.3 Ids (P9, P10)

`withIds` (`LE/leak.mjs:149`) returns two lists: `ids` for `leakIds` (the public notes), which is the full list minus the public
ids of §5, and `gateIds`, the full list, for `leakGates`. `quickManifestIdsOf` keeps its refusal for a manifest that is not JSON.

### 6.4 Counting and reporting

Counts only, never a text, a hash of a line or an id.

- Progress (stderr), always: `published registry: none at origin/main (<commit12 or "not resolved">): nothing is exempt as published`, or
  `published registry: <sha12> at origin/main <commit12>, <N> files of tasks <list>: verified against the private copies`.
- The material line gains `, code lines public by the registry <N>, whole-file hashes <N>`.
- Report (stdout), once per run and only when a registry is in force:
  `leakcheck [published registry <sha12>] <N> file(s) verified; code lines that are public and no needle: task 04: <n>, …; ids that are public: task 04: <n>, …`.
- `module_lang_explore.md` lists `published` beside `collisions` in the material.

### 6.5 Two small verbs

| Verb | What it does | Exit |
|---|---|---|
| `explore.mjs published-print [--task NN]` | Reads the private side: every regular file under `refs-NN/` outside the build-output folders (the one pattern, `BUILD_OUTPUT`, `LE/leak-material.mjs:59`, exported) and `heldout-NN/manifest.json`. Prints the registry JSON (paths and hashes; the slug from `slugOf`, `LE/workspaces-sources.mjs:15`). Writes nothing. Refuses on a link, a name outside the character set, or a manifest that is not the frozen one. | 0, 4 |
| `explore.mjs published-check [--candidate-repo <path> --candidate <commit>]` | Reads the registry at `origin/main` (none is a refusal here) and runs `verifyPublished`. With a candidate: P14, from the candidate's own blobs (the bounded readers of `LE/leak-git-read.mjs`); each entry must be a regular file. Names the public paths that are missing, differ or are not registered. | 0 equal, 5 a difference, 4 refused |

## 7. The road into the task repository

### 7.1 The checks on the publication pull request (merge condition 5)

`TASK` is a new checkout of the task repository that nobody works in, with the hook installed (`push-check.mjs --install-hook`).
Each command, its exit and the head sha go into the pull request description.

```bash
node spikes/lang-explore/explore.mjs published-check --candidate-repo "$TASK" --candidate <sha>
node spikes/lang-explore/explore.mjs leakcheck --task-repo "$TASK" --candidate-repo "$TASK" --candidate <sha>
node spikes/lang-bench/push-check.mjs --repo "$TASK" --branch <branch>
python3 -I ~/rsd/lang-v2/briefs/leakscan-lines.py "$TASK" history
node spikes/lang-bench/workspace-diff.mjs --root "$TASK"          # the workspaces did not move
```

The frozen set does not move (F14): the tag and the pinned workspace commit stay; the new commit only adds files under `tasks/` and two README rows.
The coai code gate runs on the pull request's diff with this plan as its scope (`common.pull-requests` rule 2); its verdict and reviewer count go into the description.

### 7.2 The push check: measured first, changed only if it refuses (P16)

**Step 0** runs `push-check.mjs --repo "$TASK" --branch <candidate>` on the local candidate with Parts 1 and 2. It pushes nothing.
The result is one dated line in this plan: the count of findings per named check.

*2026-12-21, step 0, lead:* candidate `ef9df6d` (Parts 1 and 2 over `origin/main` `f3d256e`), exit 1. `leakcheck`, `secrets`,
`attribution`, `family-names`, `known-task-credits`, `stack-folders`, `tree-shape`: PASS. `run-base-text`: FAIL (1), a
*decision id* (`\bD[0-9]{1,2}\b`) at `tasks/08-ledger-api/reference/csharp/Money.cs:31`; the matched token is `D2`, read as a
.NET number format, not a plan id. So bench pull request 2 is needed for one `pushExempt` entry (`run-base-text`), after the
owner's word (O5).

| Check that refuses | What happens |
|---|---|
| none | Nothing is built. The line says so. |
| `secrets` | Stop. A person reads each place. A real secret leaves the publication (the registry entry is removed; the owner is told). There is no exemption. |
| `leakcheck` of the push check: a literal token | A person reads it. If the token is a trap name or id that the trap table makes public, the lead retires that token from the private token file and records a dated line in `inputs/checkpoints.md`. No code change. |
| `leakcheck` of the push check: a six-word run of an aid | A person reads each place and the owner gets the count. The aids stay private. If the owner accepts the place, it is listed in `pushExempt` of that entry. |
| `run-base-text` (a link, a plan-id pattern, a known-task needle), `family-names` | Expected for source code (for example a local URL in a server). The file is not edited (P14). The owner gets the count per check; with their word, the check is listed in `pushExempt` of the entries concerned. |
| `attribution`, `known-task-credits`, `stack-folders`, `tree-shape` | Not expected. Stop and diagnose; no exemption is designed. |

**The change, built only if a row above needs `pushExempt` (bench pull request 2).** `LB/push-inputs.mjs` loads the registry
the same way as the public plans (`LB/push-public.mjs:44-50`: one batch read at `origin/main`, a file absent at the ref means
none, anything else fails closed). In `entryFindings` (`LB/push-scan.mjs:69`), a finding of check C on a blob is dropped and
counted when the entry of that exact path has the sha256 of that exact blob and lists C in `pushExempt`. The legal values are
`run-base-text`, `family-names` and `leakcheck`; `secrets` in the list is a parse refusal. The report gains one row,
`published by decision <n> finding(s) of <m> file(s) not reported`. This is an exact value at an exact place (F12).

### 7.3 The README rows (new public text; the owner sees them with this plan)

```markdown
| `tasks/<NN-slug>/reference/` | tasks 04 to 08 and 10: the reference solutions of the task (C# and Node sources, `ref.py`, `ws/build.sh`, `ws/run.sh`, a copy of the samples); published after the comparison closed |
| `tasks/<NN-slug>/trap-table.json` | tasks 04 to 08 and 10: the trap coverage table (the trap rows, the ids of the hidden cases with the sha256 of each pair, the list of defect witnesses); it holds no case text |
```

## 8. The private line scan (F13)

The script is outside git, so no pull request changes it. The team lead changes it and records one dated line in
`spikes/lang-bench/inputs/checkpoints.md`. The contract: it reads `published.json` with
`git -C <bench checkout> show origin/main:spikes/lang-explore/inputs/published.json`; it verifies the sha256 of each registered
`refs-NN` file; it drops, from its needles, each whole line that a verified registered file holds; a registry that is there
and wrong, or a hash that differs, is its exit 2 ("the private sets could not be read"); no registry means no change. Its
check: one planted line of an invented file, in a temporary folder, is found before the registry names the file and not after.
This plan asks the owner to approve this script change with the plan (O3).

## 9. Build order

| Step | Who | What | Done when |
|---|---|---|---|
| 0 | lead | The push check on the local candidate (§7.2). It needs no new code, so it runs first. | The dated line with the counts per check is in this plan. |
| a1 | builder | **Bench pull request 1:** `LE/leak-published.mjs` (parse, read, verify), the wiring of §6.1 to §6.4, the two verbs, the tests of §10, the docs: `research/module_lang_explore.md` (*The leak check*), `research/module_tests.md`, the D41 sentence in the header of `LE/leak.mjs:1-4` ("…ever enters git, except the files that `inputs/published.json` at `origin/main` registers as published by the owner's decision, each verified by its sha256"), the commands table. No registry file yet. | The suite of `spikes/lang-explore` passes whole, plain and with `BENCH_REQUIRE_SANDBOX=1`; coai plan and code gates resolved. |
| a2 | lead | **REGISTRY FILL — the marked step.** On the host, from the pull request's branch: `node spikes/lang-explore/explore.mjs published-print > spikes/lang-explore/inputs/published.json`. Check: exit 0; 166 entries (160 `reference`, 6 `trap-table`); the path list equals the list the owner saw; the six `references` texts were read (O2). Commit the file to the same branch. | The committed-registry test (§10, T19) passes. |
| a3 | lead | **Dry run before the merge.** In a scratch clone of the bench at the branch head, set `refs/remotes/origin/main` to that head by hand, then run the `leakcheck` line of §7.1 on the candidate with Parts 1 and 2. This is evidence for the pull request, not a pass. Report to the owner: the residual findings as counts by tier, task and source kind (§9.1). | The owner has the counts. Pull request 1 merges after its checks. |
| a4 | builder | Bench pull request 2, only if step 0 asks for it (§7.2), and the line-scan change (§8, the lead). | As a1. |
| b | lead | After the merge and a fetch: the commands of §7.1 on the candidate, for real. | All exit 0, or the residual is handled by §9.1. |
| c | lead | The publication pull request in the task repository (P15), with the record of §7.1. Merge. | Merged; the merge sha is recorded. |
| d | lead | After a fetch of both repositories: `leakcheck --task-repo "$TASK"` over both, the line scan on both, `published-check` on the task repository's `origin/main`. Then one bench pull request with: item 2 of the closeout plan closed, a dated line at the parent's *Publication* item, this plan promoted with its deviations. | Both checks exit 0 on both repositories. |

### 9.1 Residual findings: reported, never exempted by a tool

After the registry is in force, a finding in the candidate is one of these. Each goes to the owner as a count; a person reads each place.

| Kind | Example | The only ends |
|---|---|---|
| A case line in a published file (any case tier) | a reference source that holds a literal line of a hidden case | a `line` or `chunk` entry in `leak-reviewed.json` by a person's reading, under a class the owner approved; or the file leaves the publication; or stop |
| A note phrase in a published file (shingle) | a comment that repeats a sentence of the private notes | a `shingle` entry by a person's reading; or the file leaves; or stop |
| A witness, generator or oracle line inside a longer published line (substring) | a defect line that is a part of a reference line | a `line` entry by a person's reading; or stop |
| A `file` finding | a witness file among the candidate's files | stop: the candidate is wrong |

No pattern, no bulk rule and no tool writes the reviewed list. A file that leaves the publication changes the registry by a
bench pull request and is told to the owner (the list they approved gets smaller).

## 10. Test plan

Fixtures are invented text in a temp home and temp git repositories, in the style of `test/quick-leak-fixture.mjs` and
`test/quick-leak-repos-fixture.mjs` (`newRepo` sets `refs/remotes/origin/main`). New file: `test/quick-leak-published.test.mjs`,
with a fixture helper that commits a registry on `origin/main` or on the branch only. **Red, green, red for each behaviour:**
the test is written first and seen to fail for its real symptom on the old code; it passes after the change; the change is
removed and the test fails again. Both observations go into the pull request. Test runs are capped: the
spike has no runner of its own and runs through the minigit-bench runner (`research/module_lang_explore.md:965`), at low
priority, under a memory cap; a cap hit is a failure.

| # | Behaviour | Red symptom before the change |
|---|---|---|
| T1 | The lines of a registered, verified reference file are no needles: a candidate that holds the file is clean; the count is the number of distinct lines. | FAILED naming `refs/…` |
| T2 | A witness line that equals a registered reference line is no needle (the 8858 case). | FAILED naming `mutants/…` |
| T3 | A witness defect line (30+ characters) in the candidate is still a finding that names `mutants/…`, exit 5. | a guard: seen red against a draft that is too wide (every code needle of a registered task dropped) |
| T4 | A `gen.py` line and an oracle line in the candidate are still findings. | a guard, as T3 |
| T5 | A case line is still found when a registered reference holds the same line (substring and exact-line tier). | red if the public set is asked for case needles |
| T6 | A window of three case lines and a chunk of a long case line inside a registered file are still found. | a guard: seen red against a draft that asks the public set in every tier |
| T7 | A six-word note phrase inside a registered file is still a shingle finding (P8). | a guard: seen red against a draft that adds the published text to the public text |
| T8 | A registry committed on the branch only (not at `origin/main`) exempts nothing; so does an edited working-tree file. The progress line says `none`. | red if the registry is read from HEAD or the disk |
| T9 | A private file with one byte changed: exit 4, the sentence names the registry path and holds no line; nothing is scanned. The same for a private file that is missing. | clean or FAILED instead of refused |
| T10 | A registry that is there and wrong is refused, one row each: not JSON; an unknown key; a `..` segment; an absolute path; a `public` path twice; an unknown kind; a `trap-table` entry whose source is not `manifest.json` (for example `gen.py`); a task that is not quick; a trap table whose sha256 is not the frozen `manifestSha256`; a trap table of a task with no frozen entry. | not refused |
| T11 | A reference file that is not registered keeps its needles (a partial registry). | a guard, as T3 |
| T12 | Ids: with a registered, verified trap table, its witness ids, trap names and case ids in `research/lang-v2/x.md` of the fixture are not flagged; the ids of an unregistered task are; an entry of `traps.txt` that the manifest does not name is. | all flagged |
| T13 | A gate record that names an id of a registered task is still a finding (P10). | a guard: seen red against a draft with one id list |
| T14 | With `--task NN`, the whole registry is verified and a needle of the named task that equals a published line of another task is dropped (P12). | FAILED |
| T15 | The `file` tier: a byte-equal copy of a witness file whose only difference from the reference is a removed line is a finding; a registered file is not; an empty file is not. | clean (the hole of P13) |
| T16 | Nothing in the output names a private text: every refusal, the clean line, the registry line and the progress lines of T1 to T15 are searched for the invented needles and tokens (the pattern of `test/quick-leak-no-text.test.mjs`). | — |
| T17 | `published-print`: exactly the files outside the build-output folders, with their hashes and public paths; a link is a refusal; the output holds no file content. | the verb does not exist |
| T18 | `published-check`: equal → 0; one byte changed in the candidate → 5 naming the path; a file missing → 5; an extra file under `reference/` → 5; no registry → 4. | the verb does not exist |
| T19 | The committed registry, when the file is there: it parses; each `trap-table` hash equals `heldout-frozen.json`; the public paths are unique. It reads no private file, so CI runs it. | — |
| T20 | The road scan (`common.one-road-in` rule 4): `codeNeedles(` has one call site under `lib/`, and `readPublished` is the only reader of `published.json`; a companion proves the scan finds a planted second site. | — |
| T21 | No registry: every existing leak test passes unchanged. | regression |
| T22 | Only if §7.2 is built: a blob at a registered path with the registered hash drops a `run-base-text` finding and counts it; one byte changed, or another path, or a check not listed, keeps the finding; `secrets` in `pushExempt` is a parse refusal; a `secrets` finding is never dropped. | findings reported |

The real material is used only by the lead: step a3, step b and step d. Their observed lines go into the pull requests.

## 11. Risks, and what the change does not prove

- **It does not prove that the published files hold no private case content.** The case tiers and the shingles stay on for
  that, with their known limits (`research/module_lang_explore.md`, "What it does NOT catch": a paraphrase, a recomputed value, one or two short lines).
- **It does not prove that the registry is the list the owner approved.** A person compares the 166 paths at step a2.
- **Exemption by text is wide by nature.** After the change, a private code line that equals a published line is invisible
  wherever it stands. A witness whose defect is a removed, short or boilerplate line has no needle; only a byte-equal copy is
  found (P13). A partial paste of such a witness is not seen. No tool copies `mutants/`: `published-print` reads `refs-NN/`
  and `manifest.json` only, and the registry cannot name anything else (P11).
- **The trap table's `references` field is free text by the authors (F9)** and is published byte for byte. A person must read the six texts before the push (O2).
- **The trap table holds the sha256 of each case pair.** Anyone can confirm a guessed case file with it; nobody can derive a case from it.
- **After the publication the six tasks cannot serve a new blind series**, and a run base cut from the tip of `main` would hold
  the answers under `tasks/`. This is the parent's decided end state; the frozen tag and commit are unchanged (F14).
- **A stale `origin/main` in a checkout gives an old registry or none.** The identity line shows which one was read. Fetch first.
- **The single-ref rule moves trust to the bench repository's `main`.** Who can merge there can register a reference file. P11 bounds what an entry can do.
- **The private line scan and the push check's private token file are outside git.** Their changes are recorded as dated lines only (§7.2, §8).
- **The harness identity of Stage 1 moves** with any change under `spikes/lang-explore/lib` (as it did with #305 and #306). No series runs any more; the pull request says so.
- **Guard narrowed, explained (`.agents/PROJECT.md`, Definition of Done).** D41 forbade this material in git "before the series
  ends". The series ended (entry 15.1) and the parent's Definition of Done orders the publication. The guard is narrowed by
  166 files named by path and hash, and by nothing else.
- **The publication cannot be undone.** Step c happens only after step b is clean and the owner has the residual counts of step a3.

## 12. Growth budget

| Thing | Size | Who retires it |
|---|---|---|
| `spikes/lang-explore/inputs/published.json` | 166 entries of about 230 bytes: about 38 KB | kept for ever (a decision record); it grows only by a new publication decision |
| The task repository: 166 new files | measured by the lead at step a2 (`du` of the candidate's new paths), written into the pull request | kept for ever; public |
| Scratch clones of steps a3 and b | two clones | the lead removes them at step d |

No table, cache or process is added. An interrupted `published-print` leaves nothing (it writes to stdout only).

## 13. Open points for the owner

| # | Question | Recommendation |
|---|---|---|
| O1 | Parent D49 says the blind-adjudication packets are "published with the final record". They may hold case text. Do they stay private? | Yes, private (the team lead's recommendation). This plan does not publish them. |
| O2 | The trap tables are published byte for byte, with the `references` free text of each manifest (F9). The go of 2026-12-21 named trap rows, case ids with hashes and the witness list. | A person reads the six texts at step a2. If one holds case text, stop and decide: a derived table without that field is a new file with a new hash, and no longer equals `manifestSha256`. |
| O3 | The private line scan is changed outside git (§8). | Approve with this plan; the precedent of 2026-11-10 was approved the same way. |
| O4 | If step a3 shows many shingle findings, reading each one may be too slow. | Decide then, with the count: the person-reviewed list (P8), or the alternative of P8 as a plan change. |
| O5 | `pushExempt` per check (§7.2), after the counts of step 0. | The owner's word per check; never `secrets`. |
| O6 | The two README rows (§7.3). | Approve the text, or give another. |

## 14. Boundary with the closeout plan

| Item | Which plan builds it | The other plan's part |
|---|---|---|
| The registry, the `leakcheck` change, the verbs, the conditional push-check change | this plan | none |
| The publication pull request in the task repository and its checks | this plan | the closeout plan's item 2 names it and is closed by it |
| Items 1 and 3 to 9 of the closeout plan | the closeout plan | none; disjoint. Item 1 (the move of the parent) changes `PUBLIC_PLAN_PATHS` in `LB/push-public.mjs:11`; if it merges first, this plan's parent link changes to `../research/` |

Order: this plan can run before or after item 1. Item 3 (the credential check) stays first in the closeout plan.

## 15. Definition of Done

- [ ] Bench pull request 1 is merged: the registry is read at `origin/main`, verified against the private copies, and wrong registries are refused (T8 to T10).
- [ ] The tests T1 to T21 pass, each with its red, green, red record; the whole `spikes/lang-explore` suite passes plain and with `BENCH_REQUIRE_SANDBOX=1`.
- [ ] `published.json` is on `main` with 166 entries, and a person compared its paths with the owner's list and read the six `references` texts.
- [ ] Step 0's line is in this plan; if it asked for it, bench pull request 2 is merged with T22.
- [ ] The line scan's change is recorded as a dated line in `spikes/lang-bench/inputs/checkpoints.md`.
- [ ] The owner received the residual counts by tier (step a3); every residual finding ended by one of the ends of §9.1.
- [ ] The publication pull request is merged in the task repository through the hook, with the commands, exits and head sha of §7.1 in its description.
- [ ] After the merge: `leakcheck` over both repositories exits 0, the line scan exits 0 on both, `published-check` on the task repository's `origin/main` exits 0.
- [ ] `research/module_lang_explore.md`, `research/module_tests.md` and the header of `LE/leak.mjs` say what runs; the closeout plan's item 2 is closed; a dated line stands at the parent's *Publication* item.
- [ ] This plan is promoted to `research/` with its deviations; `plan-lifecycle.mjs` is clean.

## Changes

None yet. Each change to scope, order or decisions after approval is one dated line here. At the second line, stop and re-review the whole plan.

## Epics

| Epic | Goal | Scope | Depends on | Done when | Cornerstone |
|---|---|---|---|---|---|
| E1 | `leakcheck` knows what is published | §5, §6, T1 to T21, the docs; steps a1 to a3 | step 0 only for its dated line | bench pull request 1 merged with the registry | yes: §5 (read, verify, refuse) and §6.1 are a security judgement; the judge is `fable`, the coder `sonnet` (`common.subagent-models`) |
| E2 | The push check and the line scan accept the publication | §7.2, §8, T22; step a4 | step 0's counts; O3, O5 | bench pull request 2 merged, or the line "not needed" written; the checkpoint line written | no |
| E3 | The publication | §7.1, §7.3, §9.1; steps b to d | E1, E2; O1, O2, O6 | the Definition of Done | yes: step c cannot be undone |

The stories documents are written when an epic starts, only if an epic needs more detail than this plan holds.
