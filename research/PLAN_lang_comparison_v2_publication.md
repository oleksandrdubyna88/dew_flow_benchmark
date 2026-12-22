# PLAN — language comparison v2: publish the references and the trap tables, and make the leak checks know what is published

> Status: **implemented, 2026-12-22.** The registry and the check changes merged in #308; the publication is the task repository's
> pull request #13 (merge commit `a154db9b`, 163 files). Deviations: the registry parser lives in `spikes/lang-bench/lib/published-registry.mjs`
> (lang-bench may not import lang-explore); 163 entries, not 166 (three backups left out on the owner's word); the task repository's
> push hook runs from a dedicated bench checkout; the two README rows of §7.3 were left out, because the push check read the README's
> public link back to the parent plan as a leak (final report §7).
> Was: plan only, 2026-12-21. Scope: item 2 of the closeout plan. One registry of published
> material in the bench repository, the change to `leakcheck` and to the push check that read it, and the order of the publication in the task repository.

Parent: [PLAN_lang_comparison_v2.md](../todo/PLAN_lang_comparison_v2.md) (entry 15.1: Stage 2 cancelled, 2026-12-20; the Definition of
Done item *Publication*, line 687; item 11 of the operative part, line 593). Closeout: [PLAN_lang_comparison_v2_closeout.md](../todo/PLAN_lang_comparison_v2_closeout.md),
item 2. The owner gave the go for this publication on 2026-12-21. The task repository is `oleksandrdubyna88/dew_flow_ai_language_comparison`
(cited by name, parent D39: it holds no plan file).

**Rule for every agent that works on this plan (parent D41).** Do not open, list or read anything under `~/rsd/lang-v2/explore/`
and do not read a `heldout.key`. Code and tests use invented fixtures only. Only the team lead runs a command against the real
private side, on the host. This plan was written from the code, the plans and a public clone of the task repository.

## 1. Goal and symptom

**Goal.** Publish, in the task repository, the reference solutions and the trap coverage tables of tasks 04 to 08 and 10.
After the publication, the leak checks must treat exactly the published files as public and must still catch all other
private material.

**Symptom (2026-12-21, the team lead's local scan).** A candidate commit that adds the references to a clone of the task
repository was scanned with `explore.mjs leakcheck --candidate-repo <clone> --candidate HEAD`. The result was FAILED with 8858
places; the first ten named defect-witness files. This is the design of the check, not a defect: reference lines are needles,
a witness overlay is a copy of the reference with one defect, and the trap and witness ids are forbidden words. Without a
change, every later scan of the task repository fails after the publication.

## 2. What is published and what is not

| Part | Private source | Public place | Count |
|---|---|---|---|
| 1. References | `refs-NN/**` for each of the six tasks (C# sources, Node sources, `ref.py`, `ws/build.sh`, `ws/run.sh`, `samples/`), without `__pycache__`, `bin`, `obj`, `node_modules` | `tasks/<NN-slug>/reference/<same path>` | 160 files |
| 2. Trap coverage tables | `heldout-NN/manifest.json`, byte for byte (its sha256 is `manifestSha256` in `spikes/lang-explore/inputs/heldout-frozen.json`) | `tasks/<NN-slug>/trap-table.json` | 6 files |
| 3. README | new text: two rows in the *Layout* table of the task repository's `README.md` (§7.3) | `README.md` | 1 file changed |

**Not published:** the held-out cases (`cases/`, `suite.enc`), the defect witnesses (`mutants/`), `gen.py`, the oracle files,
`traps.txt`, the private notes, the test-design aids, every key, and the blind-adjudication packets (O1).

## 3. Facts from the code

All paths are from the bench repository's root. `LE` is `spikes/lang-explore/lib`, `LB` is `spikes/lang-bench/lib`.

| # | Fact | Where |
|---|---|---|
| F1 | The code needles of a quick task are the lines (30 characters or more, no import, no bare punctuation) of `heldout-NN/mutants/**`, `gen.py`, `brute.py`, `handcheck.md` and of every source file under `refs-NN/`. The first file that holds a text names the needle. | `LE/leak-material.mjs:31`, `:66`, `:72`, `:80` |
| F2 | One collision rule exists for code needles: a line that the committed runner or a public template also holds is dropped and counted per task (`collisions`). Case lines never use it. | `LE/leak-material.mjs:72-77`, `:122-128` |
| F3 | The public sets are read at `origin/main`, never at HEAD, so a line on the branch under scan cannot exempt itself. A ref that cannot be read gives no exemption. | `LE/leak.mjs:31`, `:42`, `:45` |
| F4 | The case tiers (short case lines, exact line, window, chunk) read `cases/` only. The code needles feed the substring tier and the exact-line tier. | `LE/leak-material.mjs:163-172` |
| F5 | The ids of a quick task are the entries of `traps.txt` and the witness ids and trap names of `manifest.json`. They are forbidden as whole words in `research/lang-v2/*.md` and in the gate records. No id scan reads the task repository. | `LE/leak.mjs:57-74`, `:77`, `:175-184`, `LE/package-manifest.mjs:68`, `LE/leak-gates.mjs:16-21` |
| F6 | The gate records have a second rule with no list: any `h` and three digits is a finding. | `LE/leak-gates.mjs:9` |
| F7 | The note shingles are six-word windows minus those of the plans and the pins file. A person's reading (`leak-reviewed.json`, hashes only, outside git) is the only way to exempt a private line, phrase or chunk. | `LE/leak.mjs:88`, `:96`, `LE/leak-reviewed.mjs:1-15` |
| F8 | The task repository's half and the candidate scan use the same material, with no baseline exemption. The task half scans the tree at HEAD, so published lines fail on every later run. | `LE/leak-task-repo.mjs:56`, `LE/leak-candidate.mjs:73`, `LE/leak-texts.mjs:1-3` |
| F9 | The code allows a free-text `references` key (`LE/package-manifest.mjs:7`, `:15`); the six real manifests have none (lead, 2026-12-21). Their free text is per case: `note` (one line on what the hidden case tests) and `comparison` (the comparison word). | lead's read, O2 |
| F10 | The road into the task repository: a pull request, pushed through the `pre-push` hook, which runs the push check on the exact sha. It has no CI (no `.github/` at `f3d256e`), so its pull requests follow merge condition 5: the bench-side checks run on a checkout of the head and are recorded in the pull request. | `spikes/lang-bench/push-check.mjs:1-34`, `research/PLAN_lang_comparison_v2_E8_F2.md:106-116` |
| F11 | The push check has rules that `leakcheck` does not have: six-word runs and literal tokens of the private test-design aids, secrets, for every path a link rule, the known-task needles and the family names, and under `tasks/` the plan-id patterns (for example a `D` and one or two digits). | `LB/push-check.mjs:16`, `LB/push-visible.mjs:6-19`, `LB/push-needles.mjs:45-81` |
| F12 | Parent D52 (3): an exemption of the push check names an approved value at an approved place (a path, or a passage pinned by its hash), never a class of text. | `todo/PLAN_lang_comparison_v2.md:1323` |
| F13 | The second D41 check, the private line scan (`~/rsd/lang-v2/briefs/leakscan-lines.py`), is outside git and reads `heldout-NN` and `refs-NN` as whole lines. A change to it is a dated line in `spikes/lang-bench/inputs/checkpoints.md` (the one of 2026-11-10 was owner-approved). | `todo/PLAN_lang_comparison_v2.md:721-726`, `spikes/lang-bench/inputs/checkpoints.md:98` |
| F14 | The frozen set of the comparison is bound to the pinned workspace commit and to the tag `spec-frozen-B-20261118`, not to the tip of the task repository's `main`. | `LB/task-repo.mjs:15`, `LB/freeze-hashes.mjs:1-3` |

## 4. Decisions

| # | Decision | Reason |
|---|---|---|
| P1 | **One registry, committed in the bench repository:** `spikes/lang-explore/inputs/published.json`. It is the decision record of what is public. | One place for one decision (`common.one-road-in`). Both checks read it. |
| P2 | **The registry is read at `origin/main` of the bench repository**, by git, never from the working tree. | F3. A registry on the branch under scan cannot exempt that branch. |
| P3 | **The public lines come from the PRIVATE copy, verified by hash.** For each entry the check reads the private file and compares its sha256 with the registry. The task repository is never the source of the lines and never decides alone what is public. | One normal form for the needles and the public lines. If the task repository alone decided, a leak that reached its `main` once would exempt itself for ever. |
| P17 | **An entry is in force only where its bytes are public (the second lock).** *General:* the task repository's own `origin/main`, as fetched, holds the entry's `public` path with the registered sha256; this is checked in every run. *A candidate scan:* also the entries whose `public` path the candidate commit itself holds with the registered sha256; a candidate scanned alone has only these. An entry that is not in force exempts nothing and is counted; this is not a refusal. | The merged registry must not exempt private text that is not public yet. Before the publication only the exact approved candidate passes; after it, the general exemption is active. The ref is a constant: no option names it, so a local branch cannot switch an entry on. |
| P4 | **A registry that is there and wrong is a refusal (exit 4), never "no exemption".** This covers: not JSON, a wrong shape, an unknown field, a bad path, a private file that is missing or has another sha256, a trap table whose sha256 is not the frozen `manifestSha256`. | The owner's rule for this plan: no silent false pass and no silent false fail. |
| P5 | **No registry is a legal state and is said.** When `origin/main` holds no `published.json`, or the ref does not resolve, nothing is exempt and a progress line says so. | It is the state of every checkout before pull request 1 merges and of every fixture, and the stricter result (F3). A FAILED run shows the line, so the cause is visible. |
| P6 | **The exemption is by text, for code needles only.** A code needle is dropped when its normalised text is a line of a reference file whose entry is in force (P17). The source of the needle does not matter: a witness line, a `gen.py` line or an oracle line that equals a published line is dropped too. | The check cannot tell two copies of one text apart in a haystack. A text that stands in a published file is public. |
| P7 | **Every case tier is untouched.** The registry is asked in one place (§6.1), for needles of kind `code` only. A case line that a published file also holds stays a needle. | A reference that holds a case line is a finding a person must read. |
| P8 | **Note shingles do not change.** A six-word note phrase in a published file stays a finding. The only way out is the person-reviewed list (F7). | The references were written as private files; the shingle and case tiers are the only mechanical reading of them before they go public. Not taken: add the published text to `decidedPublicText` (it needs the owner's word and a line in `## Changes`, O4). |
| P9 | **Ids of a published trap table are public words in the public notes.** For a task whose trap table is in force generally (P17), the ids that the manifest names (witness ids, trap names, the case ids of `cases`) leave the list that `leakIds` scans for. An id of `traps.txt` that the manifest does not name stays. | The trap table publishes exactly these words. |
| P10 | **The gate records keep the full id list and their case-id rule (F6).** | Parent D25's rule is about the form of a gate record; the publication does not change it. |
| P11 | **The registry can make only two kinds of file public:** `reference` (a file under `refs-NN/`) and `trap-table` (exactly `heldout-NN/manifest.json`). An entry that names any other private file is a refusal. | A wrong or hostile registry entry can never exempt a case, a witness, `gen.py` or an oracle file. |
| P12 | **The whole registry is verified against the private copies in every run, also with `--task NN`.** The public lines are one set for all tasks. | A needle of task 04 can equal a published line of task 05 (shared scaffolding). `refs-NN/` and `manifest.json` are clear files (the build confirms it from `LE/heldout-lifecycle.mjs`). Cost: a host with only a part of the private side cannot run the check. |
| P13 | **A new tier `file`:** a haystack file whose bytes are the bytes of a private code file with no entry in force (a witness file, `gen.py`, an oracle file, an unregistered reference) is a finding. | P6 opens one hole: a witness whose defect is a removed, short or boilerplate line has no needle of its own any more; before, its other lines found a copy. The `file` tier finds a byte-equal copy; a partial paste stays unseen (§11). It is the first part to cut if the build must shrink (a line in `## Changes`). |
| P14 | **The publication is byte-equal and is checked by a tool** (`published-check`, §6.5): each registered public path of the candidate holds the registered sha256, and the candidate holds no other file under `tasks/*/reference/` or `tasks/*/trap-table.json`. | "Exactly the published material" in both directions. The package verdicts were given on these bytes. |
| P15 | **The road is the normal one (F10):** a pull request in the task repository, pushed through the hook, under merge condition 5. No direct push, no `--no-verify`. | `common.one-road-in`; the ruleset on `main`. |
| P16 | **Push-check refusals were measured first (step 0) and are never worked around.** Step 0 found one, so the push check reads the same registry (§7.2), in bench pull request 1. `secrets` can never be exempt. | F11, F12. |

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
A file name outside the character set is a refusal at the fill step.
One optional key per entry, `pushExempt`: a list, without repeats, of `run-base-text`, `family-names` and `leakcheck` (§7.2).
`secrets` or any other word in it is a refusal.

**Reading (`readPublished`).** `git rev-parse --verify origin/main^{commit}`, then `git ls-tree origin/main -- <path>` (exit 0
and no line means the file is absent; another exit is a refusal), then the blob. The three results: no registry (P5), a
registry, or a refusal (git fails, the blob cannot be read, or the shape rules fail). The identity of a registry is the short commit of `origin/main`, the first 12 hex digits of the blob's sha256
and the entry count. A test seam gives another ref (`io.publicRef`, which exists); the command line has no option for it.

**Verifying (`verifyPublished`).** For every entry: the private path is `refs-NN/<source>` (`refsDirOf`, `LE/heldout-quick.mjs:84`)
or `heldout-NN/manifest.json`. The existing link refusal runs first (`LE/leak-material.mjs:51`). The file is read once as bytes:
sha256 for the comparison, then the same bytes as latin1 text, split at `\n` and normalised with `normLine`, exactly as the
needles are built (`LE/leak-material.mjs:85`). A trap table is also compared with `manifestSha256` of the task in the frozen
record the run was given; a task with no entry there cannot have a registered trap table. The result: per entry its lines (or its ids),
and the counts. A refusal names the task, the registry path and the kind of problem, never a line.

**In force (`inForce`, P17).** After the private verification, the check reads the blobs of the registered `public` paths from
one commit (the bounded readers of `LE/leak-git-read.mjs`) and compares their sha256: at the task repository's
`origin/main` (`git rev-parse --verify origin/main^{commit}` in the task repository; the constant, never `--task-base`), and
at the candidate commit when there is one. A path that is absent or has other bytes leaves its entry out of force. A ref that
does not resolve leaves every entry out of force, and the line says so. A git failure is a refusal.

**If the publication is abandoned.** Nothing is in force generally, because the task repository never holds the files. One
thing stays: a candidate that holds the registered bytes at the registered paths still passes the candidate scan, and the push
check still honours `pushExempt` for that blob. So the first step of abandoning is a bench pull request that removes
`published.json` (or the entries). After its merge the checks behave as before this plan (P5).

**The fill (the team lead, on the host).** `explore.mjs published-print` (§6.5) prints the registry from the private side. The
lead compares the count with the owner's list (160 + 6 = 166) and reads the path list, then commits the file.

## 6. What changes in the check

### 6.1 Code needles

The material is built once, as now, with every code needle. `openedMaterial` (`LE/leak.mjs:206`) reads and verifies the
registry once per run and gives the material one more field: for each verified `reference` entry, the set of its normalised
lines. **Each part of the scan then gets its own view** (`materialFor(material, entriesInForce)`): the code needles whose text
is a line of an entry in force for that part are dropped and counted per task, and the substring index and the code keys
(`buildSubstringIndex`, `codeByKey`, `LE/leak-material.mjs:169-170`) are built again from the needles that stay. The case
tiers' indexes are shared and never rebuilt. The parts and their entries: the bench half and the task repository's half use
the general set; a candidate uses the general set (when the run has a task repository) plus what the candidate itself holds
(P17). `materialFor` is the one place that asks the registry, and it filters needles of kind `code` only (`LE/leak-material.mjs:72-76`);
a test keeps it the only one.

What stays a needle, by construction: every case line of every tier; a witness line that no published file holds (the defect
line, when it has 30 characters or more and is not boilerplate); every line of `gen.py`, `brute.py` and `handcheck.md` that no
published file holds; every line of a reference file with no entry in force; every note shingle.

### 6.2 The `file` tier (P13)

The material gains `fileHashes`: the sha256 of the bytes of every private code file of F1, with its task and source name; the view of a part leaves out the files of the entries in force for it. `scanText` (`LE/leak-scan.mjs:47`) hashes each text that is a file or a blob once (its callers say which; a diff and a
commit message are not hashed); an equal hash is a finding `{ tier: 'file', file, line: null, task, caseFile: <source>, … }`. It has no
baseline exemption (like a shingle finding). Empty files are skipped.

### 6.3 Ids (P9, P10)

`withIds` (`LE/leak.mjs:149`) returns two lists: `ids` for `leakIds` (the public notes), which is the full list minus the ids of the trap tables
that are in force generally (P17), and `gateIds`, the full list, for `leakGates`. `quickManifestIdsOf` keeps its refusal for a manifest that is not JSON.

### 6.4 Counting and reporting

Counts only, never a text, a hash of a line or an id.

- Progress (stderr), always: `published registry: none at origin/main (<commit12 or "not resolved">): nothing is exempt as published`, or
  `published registry: <sha12> at origin/main <commit12>, <N> files of tasks <list>: verified against the private copies`.
- The material line gains `, whole-file hashes <N>`.
- Report (stdout), once per run when a registry was read:
  `leakcheck [published registry <sha12>] <N> file(s) verified; in force: <n> of <N> at the task repository's origin/main <commit12 | "not resolved" | "no task repository">; code lines that are public and no needle: task 04: <n>, …; ids that are public: task 04: <n>, …`.
  A candidate's line adds `; the candidate holds <n> of <N> registered file(s) byte for byte`.
- `module_lang_explore.md` lists `published` beside `collisions` in the material.

### 6.5 Two small verbs

| Verb | What it does | Exit |
|---|---|---|
| `explore.mjs published-print [--task NN]` | Reads the private side: every regular file under `refs-NN/` outside the build-output folders (the one pattern, `BUILD_OUTPUT`, `LE/leak-material.mjs:59`) and `heldout-NN/manifest.json`. Prints the registry JSON (paths and hashes; the slug from `slugOf`, `LE/workspaces-sources.mjs:15`). Writes nothing. Refuses a link, a name outside the character set, or a manifest that is not the frozen one. | 0, 4 |
| `explore.mjs published-check [--candidate-repo <path> --candidate <commit>]` | Reads the registry at `origin/main` (none is a refusal here) and runs `verifyPublished`. With a candidate: P14, from the candidate's own blobs; each entry must be a regular file. Names the public paths that are missing, differ or are not registered. | 0 equal, 5 a difference, 4 refused |

## 7. The road into the task repository

### 7.1 The checks on the publication pull request (merge condition 5)

`TASK` is a new checkout of the task repository, with the hook installed (`push-check.mjs --install-hook`).
Each command, its exit and the head sha go into the pull request description.

```bash
node spikes/lang-explore/explore.mjs published-check --candidate-repo "$TASK" --candidate <sha>
node spikes/lang-explore/explore.mjs leakcheck --candidate-repo "$TASK" --candidate <sha>     # the candidate alone (P17)
node spikes/lang-bench/push-check.mjs --repo "$TASK" --branch <branch>
python3 -I ~/rsd/lang-v2/briefs/leakscan-lines.py "$TASK" history
node spikes/lang-bench/workspace-diff.mjs --root "$TASK"          # the workspaces did not move
```

The whole scan is not run on `$TASK` before the merge: its task half reads the local branch, where no entry is in force yet.
It runs at step d, when `origin/main` holds the files. The frozen set does not move (F14): the tag and the pinned workspace commit stay; the new commit only adds files under `tasks/` and two README rows.
The coai code gate runs on the diff with this plan as its scope; its verdict and reviewer count go into the description.

### 7.2 The push check: measured at step 0, changed in bench pull request 1 (P16)

**Step 0** ran `push-check.mjs --repo "$TASK" --branch <candidate>` on the local candidate with Parts 1 and 2. It pushes nothing.

*2026-12-21, step 0, lead:* candidate `ef9df6d` (Parts 1 and 2 over `origin/main` `f3d256e`), exit 1. `leakcheck`, `secrets`,
`attribution`, `family-names`, `known-task-credits`, `stack-folders`, `tree-shape`: PASS. `run-base-text`: FAIL (1), a
*decision id* (`\bD[0-9]{1,2}\b`) at `tasks/08-ledger-api/reference/csharp/Money.cs:31`; the matched token is `D2`, read as a
.NET number format, not a plan id. So one `pushExempt` entry (`run-base-text`) is needed, after the owner's word (O5).

The file is not edited (P14). If a later run refuses something else: `secrets` → stop, a person reads, a real secret leaves
the publication, no exemption; an aid token or run → a person reads, the aids stay private, the owner decides;
`run-base-text` or `family-names` in another file → the owner's word per file, then `pushExempt`; any other check → stop and diagnose.

**The change (bench pull request 1).** `LE/leak-published.mjs` parses and validates `pushExempt` (§5). `LB/push-inputs.mjs`
loads the registry the same way as the public plans (`LB/push-public.mjs:44-50`: one batch read at `origin/main` of the bench;
a file absent at the ref means none; anything else fails closed) through that one parser. In `entryFindings`
(`LB/push-scan.mjs:69`), a finding of check C on a blob is dropped and counted when the entry of that exact path has the
sha256 of that exact blob and lists C. A `secrets` finding is never dropped. The report gains one row,
`published by decision   <n> finding(s) in <m> file(s) not reported`. This is an exact value at an exact place (F12): it acts
only on the registered bytes at the registered path, so it needs no second lock.

### 7.3 The README rows (new public text; the owner sees them with this plan)

```markdown
| `tasks/<NN-slug>/reference/` | tasks 04 to 08 and 10: the reference solutions of the task (C# and Node sources, `ref.py`, `ws/build.sh`, `ws/run.sh`, a copy of the samples); published after the comparison closed |
| `tasks/<NN-slug>/trap-table.json` | tasks 04 to 08 and 10: the trap coverage table (the trap rows, the ids of the hidden cases with the sha256 of each pair, the list of defect witnesses); it holds no case text |
```

## 8. The private line scan (F13)

The script is outside git, so no pull request changes it. The team lead changes it and records one dated line in
`spikes/lang-bench/inputs/checkpoints.md`. This plan asks the owner to approve the change with the plan (O3). The contract:

1. **Read like `readPublished` (§5):** `git -C <bench checkout> rev-parse --verify origin/main^{commit}`; then
   `git ls-tree origin/main -- spikes/lang-explore/inputs/published.json` (exit 0 and no line: no registry, nothing changes;
   any other exit: exit 2); then the blob. A registry that does not parse is exit 2 ("the private sets could not be read").
2. **Verify every entry, both kinds:** a `reference` entry against `refs-NN/<source>`, a `trap-table` entry against
   `heldout-NN/manifest.json`, by sha256. A file that is missing or differs is exit 2.
3. **In force (P17):** an entry counts when the task repository's `origin/main` holds its `public` path with the registered
   sha256, or when the commit under scan holds it so. The task repository is the scanned repository, or `LANG_V2_TASK_REPO`.
4. **Drop** from the needles each whole line that a file of an entry in force holds, a trap table's lines included.
   **Every other file of `heldout-NN` and `refs-NN` keeps its lines as needles.**

**Acceptance (the lead, invented files in temporary folders only; the commands and exits go into the checkpoint line):**

| # | Check | Expected |
|---|---|---|
| L1 | a line of an invented registered reference, in a scanned commit that holds the file byte for byte | found without the registry; not found with it |
| L2 | the same for a line of an invented registered `manifest.json` | as L1 |
| L3 | a line of an invented unregistered held-out file (a case, a witness, `gen.py`) beside them | found, with the registry in force |
| L4 | one byte changed in a private registered file (each kind) | exit 2 |
| L5 | a registered file that no public commit holds, its line pasted at another path | found |
| L6 | `ls-tree` made to fail; a registry that is not JSON | exit 2; with no registry the result equals the old script's |

## 9. Build order

| Step | Who | What | Done when |
|---|---|---|---|
| 0 | lead | **Done 2026-12-21.** The push check on the local candidate (§7.2): one `run-base-text` finding. | The dated line is in §7.2. |
| a1 | builder | **Bench pull request 1:** `LE/leak-published.mjs` (parse, read, verify, in force), the wiring of §6.1 to §6.4, the two verbs, the push-check wiring of §7.2 (`LB/push-inputs.mjs`, `LB/push-scan.mjs`, the report row), the tests of §10, the docs: `research/module_lang_explore.md` (*The leak check*), `research/module_lang_bench.md` (the push check), `research/module_tests.md`, the D41 sentence in the header of `LE/leak.mjs:1-4` (it gains: "except the files that `inputs/published.json` at `origin/main` registers, each verified by its sha256 and in force only where its bytes are public"). No registry file yet. | The suites of `spikes/lang-explore` and `spikes/lang-bench` pass whole, plain and with `BENCH_REQUIRE_SANDBOX=1`; coai code gate resolved. |
| a2 | lead | **REGISTRY FILL — the marked step.** On the host, from the pull request's branch: `node spikes/lang-explore/explore.mjs published-print > spikes/lang-explore/inputs/published.json`. Check: exit 0; 166 entries (160 `reference`, 6 `trap-table`); the path list equals the list the owner saw; the six `references` texts were read (O2). After the owner's word (O5), add by hand `"pushExempt": ["run-base-text"]` to the one entry of `tasks/08-ledger-api/reference/csharp/Money.cs`. Commit the file to the same branch. | The committed-registry test (T19) passes. |
| a3 | lead | **Dry run before the merge.** In a scratch clone of the bench at the branch head, set `refs/remotes/origin/main` to that head by hand, then run the first three commands of §7.1 on the candidate. This is evidence, not a pass. Report to the owner: the residual findings as counts by tier, task and source kind (§9.1). | The owner has the counts. Pull request 1 merges after its checks. |
| a4 | lead | The line-scan change and its acceptance (§8). | The checkpoint line is written. |
| b | lead | After the merge and a fetch: the commands of §7.1 on the candidate, for real. | All exit 0, or the residual is handled by §9.1. |
| c | lead | The publication pull request in the task repository (P15), with the record of §7.1. Merge. | Merged; the merge sha is recorded. |
| d | lead | Fetch both repositories. `M` is the commit of the task repository's fetched `origin/main`; `$TASK` is a new clone checked out at `M`. Run `published-check --candidate-repo "$TASK" --candidate M` (it reads the published blobs: a missing, changed or extra file fails), `leakcheck --task-repo "$TASK"` over both repositories (its registry line must say 166 of 166 in force), and the line scan on both. Record `M` and each exit. Then one bench pull request: item 2 of the closeout plan closed, a dated line at the parent's *Publication* item with `M`, this plan promoted with its deviations. | All exit 0 on both repositories; `M` and the results are recorded. |

*2026-12-21, lead: a2 and a3 done; 163 entries (the owner left out three `ref.py.bak-20261112`); dry run clean on all four checks after 55 reviewed entries. Record: `spikes/lang-bench/inputs/checkpoints.md`, same date.*

### 9.1 Residual findings: reported, never exempted by a tool

With the registry read, a finding in the candidate is one of these. Each goes to the owner as a count; a person reads each place.

| Kind | The only ends |
|---|---|
| A case line in a published file (any case tier) | a `line` or `chunk` entry in `leak-reviewed.json` by a person's reading, under a class the owner approved; or the file leaves the publication; or stop |
| A note phrase in a published file (shingle) | a `shingle` entry by a person's reading; or the file leaves; or stop |
| A witness, generator or oracle line inside a longer published line (substring) | a `line` entry by a person's reading; or stop |
| A `file` finding (for example a witness file in the candidate) | stop: the candidate is wrong |

No pattern, no bulk rule and no tool writes the reviewed list. A file that leaves the publication changes the registry by a
bench pull request, and the owner is told.

## 10. Test plan

Fixtures are invented text in a temp home and temp git repositories, in the style of `test/quick-leak-fixture.mjs` and
`test/quick-leak-repos-fixture.mjs` (`newRepo` sets `refs/remotes/origin/main`). New file: `test/quick-leak-published.test.mjs`,
with a fixture helper that commits a registry on `origin/main` or on the branch only. **Red, green, red for each behaviour:**
the test is written first and fails for its real symptom on the old code; it passes after the change; with the change removed
it fails again. A guard test is shown red against the named wrong draft. The observations go into the pull request. The spike
has no runner of its own: it runs through the minigit-bench runner (`research/module_lang_explore.md:965`), at low priority,
under a memory cap; a cap hit is a failure.

| # | Behaviour | Red symptom before the change |
|---|---|---|
| T1 | The lines of a reference file in force are no needles: a candidate that holds the file at its registered path is clean; the count is the number of distinct lines. | FAILED naming `refs/…` |
| T2 | A witness line that equals a registered reference line is no needle (the 8858 case). | FAILED naming `mutants/…` |
| T3 | A witness defect line (30+ characters) in the candidate is still a finding naming `mutants/…`, exit 5. | a guard: red against a too-wide draft (every code needle of a registered task dropped) |
| T4 | A `gen.py` line and an oracle line in the candidate stay findings. | a guard, as T3 |
| T5 | A case line is still found when a registered reference holds the same line (substring and exact-line tier). | red if the public set is asked for case needles |
| T6 | A window of three case lines and a chunk of a long case line inside a registered file are still found. | a guard: red against a draft that asks the registry in every tier |
| T7 | A six-word note phrase inside a registered file is still a shingle finding (P8). | a guard: red against a draft that adds the published text to the public text |
| T8 | A registry committed on the branch only (not at `origin/main`) exempts nothing; so does an edited working-tree file. The progress line says `none`. | red if the registry is read from HEAD or the disk |
| T9 | A private file with one byte changed: exit 4, the sentence names the registry path and holds no line; nothing is scanned. The same for a private file that is missing. | clean or FAILED instead of refused |
| T10 | A registry that is there and wrong is refused, one row each: not JSON; an unknown key; a `..` segment; an absolute path; a `public` path twice; an unknown kind; a `trap-table` source that is not `manifest.json` (for example `gen.py`); a task that is not quick; a trap table whose sha256 is not the frozen `manifestSha256`, or of a task with no frozen entry. | not refused |
| T11 | A reference file that is not registered keeps its needles (a partial registry). | a guard, as T3 |
| T12 | Ids: with a trap table in force generally, its witness ids, trap names and case ids in a public note of the fixture are not flagged. Flagged: the ids of an unregistered task; the ids of a registered trap table that the task repository's `origin/main` does not hold; an entry of `traps.txt` that the manifest does not name. | all flagged |
| T13 | A gate record that names an id of a registered task is still a finding (P10). | a guard: red against a draft with one id list |
| T14 | With `--task NN`, the whole registry is verified and a needle of the named task that equals a published line of another task is dropped (P12). | FAILED |
| T15 | The `file` tier: a byte-equal copy of a witness file whose only difference from the reference is a removed line is a finding; a registered file is not; an empty file is not. | clean (the hole of P13) |
| T16 | Nothing in the output names a private text: every refusal, clean line, registry line and progress line of these tests is searched for the invented needles and tokens (as `test/quick-leak-no-text.test.mjs` does). | — |
| T17 | `published-print`: exactly the files outside the build-output folders, with their hashes and public paths; a link is a refusal; the output holds no file content. | the verb does not exist |
| T18 | `published-check`: equal → 0; one byte changed in the candidate → 5 naming the path; a file missing → 5; an extra file under `reference/` → 5; no registry → 4. | the verb does not exist |
| T19 | The committed registry, when the file is there: it parses; each `trap-table` hash equals `heldout-frozen.json`; the public paths are unique. It reads no private file, so CI runs it. | — |
| T20 | The road scan (`common.one-road-in` rule 4): `materialFor` is the only caller of the registry's line sets, and one parser reads `published.json` for both checks; a companion proves the scan finds a planted second site. | — |
| T21 | No registry: every existing leak test passes unchanged. | regression |
| T22 | The push check: a blob at a registered path with the registered hash and `pushExempt: ["run-base-text"]` drops a `run-base-text` finding and counts it; one byte changed, or another path, or a check not listed, keeps the finding; a `secrets` finding in that blob is never dropped; a registry on the branch only changes nothing; a wrong registry fails closed. | the finding is reported |
| T23 | `pushExempt` in the parser: the three legal words pass; `secrets`, an unknown word, a repeat or a value that is not a list is a refusal, for `leakcheck` and for the push check alike. | not refused |
| T24 | **Not public yet (P17).** The registry is on the bench's `origin/main` and the private copies verify, but the task repository's `origin/main` does not hold the file: a reference line in a bench file or on the task repository's local branch is a FINDING. The line says 0 in force. | clean (the first lock alone) |
| T25 | The task repository's `origin/main` holds the file byte for byte at the registered path: the same scan is clean. With one byte changed there, or the file at another path: a finding, and the line says one entry less in force. | — |
| T26 | A candidate alone: it holds the registered bytes at the registered path → clean. The same lines at another path, or one byte changed at the registered path → FAILED. | clean in both cases |
| T27 | The ref is a constant: `--task-base` set to a local branch that holds the files puts nothing in force. A task repository whose `origin/main` does not resolve: nothing in force, said, not a refusal. A git failure while the public blobs are read: exit 4. | — |

The real material is used only by the lead: step a3, step b and step d. Their observed lines go into the pull requests.

## 11. Risks, and what the change does not prove

- **It does not prove that the published files hold no private case content.** The case tiers and the shingles stay on for
  that, with their known limits (a paraphrase, a recomputed value, one or two short lines).
- **It does not prove that the registry is the owner's list.** A person compares the 166 paths at step a2.
- **Exemption by text is wide by nature.** Once an entry is in force, a private code line that equals one of its lines is
  invisible wherever it stands. A witness whose defect is a removed, short or boilerplate line has no needle; only a byte-equal
  copy is found (P13), not a partial paste. No tool copies `mutants/`, and the registry cannot name them (P11).
- **The trap table's per-case `note` texts are free text (F9)**, published byte for byte; read on 2026-12-21 (O2).
- **The trap table holds the sha256 of each case pair.** Anyone can confirm a guessed case file with it; nobody can derive a case from it.
- **After the publication the six tasks cannot serve a new blind series**: a run base cut from the tip of `main` would hold
  the answers. This is the parent's decided end state; the frozen tag and commit are unchanged (F14).
- **Both refs are local tracking refs.** A stale one gives an old registry or fewer entries in force; the report shows the commits. A person who moves a tracking ref by hand can switch an entry on in their own clone: the check does not ask the network. Fetch first.
- **An abandoned publication** leaves the exact candidate passable until the registry is removed (§5).
- **Trust moves to the bench repository's `main`:** who can merge there can register a reference file. P11 and P17 bound what an entry can do.
- **The private line scan is outside git.** Its change is a dated line, proven by L1 to L6 only (§8).
- **The harness identity of Stage 1 moves** with any change under the two `lib` folders (as with #305 and #306). No series runs any more.
- **Guard narrowed, explained (`.agents/PROJECT.md`, Definition of Done).** D41 forbade this material in git "before the series
  ends". The series ended (entry 15.1) and the parent orders the publication. The guard is narrowed by 166 files named by path
  and hash, each only where its bytes are public, and by nothing else.
- **The publication cannot be undone.** Step c happens only after step b is clean and the owner has the counts of step a3.

## 12. Growth budget

| Thing | Size | Who retires it |
|---|---|---|
| `spikes/lang-explore/inputs/published.json` | 166 entries of about 230 bytes: about 38 KB | kept for ever (a decision record); it grows only by a new decision |
| The task repository: 166 new files | measured by the lead at step a2 (`du`), written into the pull request | kept for ever; public |
| Scratch clones of steps a3, b and d | at most three | the lead removes them at step d |

No table, cache or process is added. Per run the check reads 166 private files and at most 332 public blobs.

## 13. Open points for the owner

| # | Question | Recommendation |
|---|---|---|
| O1 | Parent D49 says the blind-adjudication packets are "published with the final record". They may hold case text. Do they stay private? | Yes, private. This plan does not publish them. |
| O2 | The free text of the trap tables (F9). | Done 2026-12-21: the lead read the 140 `note` and the `comparison` values; no input, output or expected value. |
| O3 | The private line scan is changed outside git (§8). | Approve with this plan, as on 2026-11-10. |
| O4 | If step a3 shows many shingle findings, reading each one may be too slow. | Decide then, with the count: the person-reviewed list (P8), or the alternative of P8 as a plan change. |
| O5 | One `pushExempt` entry: `run-base-text` for `tasks/08-ledger-api/reference/csharp/Money.cs` (step 0: the token `D2`, a .NET number format, matches the decision-id pattern at line 31). | Approve; the exemption holds for these exact bytes at this exact path only. |
| O6 | The two README rows (§7.3). | Approve the text, or give another. |

*Owner, 2026-12-21: "принимаю все рекомендед" — O1, O3, O5, O6 as recommended; O2 read by the lead.*

## 14. Boundary with the closeout plan

| Item | Which plan builds it | The other plan's part |
|---|---|---|
| The registry, the `leakcheck` change, the verbs, the push-check change | this plan | none |
| The publication pull request in the task repository and its checks | this plan | its item 2 names it and is closed by it |
| Items 1 and 3 to 9 of the closeout plan | the closeout plan | none; disjoint. If item 1 (the move of the parent) merges first, this plan's parent link changes to `../research/` |

Order: this plan can run before or after item 1. Item 3 (the credential check) stays first.

## 15. Definition of Done

- [ ] Bench pull request 1 is merged: the registry is read at `origin/main`, verified against the private copies, in force only where its bytes are public, and wrong registries are refused (T8 to T10, T24 to T27).
- [ ] The tests T1 to T27 pass, each with its red, green, red record; the whole suites of `spikes/lang-explore` and `spikes/lang-bench` pass plain and with `BENCH_REQUIRE_SANDBOX=1`.
- [ ] `published.json` is on `main` with 166 entries, and a person compared its paths with the owner's list and the per-case notes were read (O2).
- [ ] `published.json` holds the one `pushExempt` entry, after the owner's word (O5).
- [ ] The line scan's change and its acceptance L1 to L6 are recorded as a dated line in `spikes/lang-bench/inputs/checkpoints.md`.
- [ ] The owner received the residual counts by tier (step a3); every residual finding ended by one of the ends of §9.1.
- [ ] The publication pull request is merged in the task repository through the hook, with the commands, exits and head sha of §7.1 in its description.
- [ ] After the merge (step d): `published-check` on the fetched `origin/main` commit `M` of the task repository exits 0, `leakcheck` over both repositories exits 0 with 166 of 166 in force, the line scan exits 0 on both; `M` and the results are recorded.
- [ ] `research/module_lang_explore.md`, `module_lang_bench.md`, `module_tests.md` and the header of `LE/leak.mjs` say what runs; the closeout plan's item 2 is closed; a dated line stands at the parent's *Publication* item.
- [ ] This plan is promoted to `research/` with its deviations; `plan-lifecycle.mjs` is clean.

## Changes

None yet. Each change to scope, order or decisions after approval is one dated line here. At the second line, stop and re-review the whole plan.
The revision of 2026-12-21 applies the findings of the coai plan gate and the result of step 0. It is a part of the gate, not a change after approval.

## Epics

| Epic | Goal | Scope | Depends on | Done when | Cornerstone |
|---|---|---|---|---|---|
| E1 | `leakcheck` and the push check know what is published | §5, §6, §7.2, T1 to T27, the docs; steps a1 to a3 | step 0 (done) | bench pull request 1 merged with the registry | yes: §5 (read, verify, in force, refuse) and §6.1 are a security judgement; the judge is `fable`, the coder `sonnet` (`common.subagent-models`) |
| E2 | The line scan accepts the publication | §8, L1 to L6; step a4 | O3 | the checkpoint line written | no |
| E3 | The publication | §7.1, §7.3, §9.1; steps b to d | E1, E2; O1, O2, O5, O6 | the Definition of Done | yes: step c cannot be undone |

