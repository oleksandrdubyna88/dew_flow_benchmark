# PLAN — language comparison v2: closeout (the open items after the final verdict)

> Status: **plan only, nothing implemented yet, 2026-12-20.** Scope: the work that is still open after the owner closed
> the comparison on 2026-12-20 (parent ledger entry 15.1): the move of the parent plan, the publication, the credential
> check, and five follow-up todos. No new measurement and no paid run.

Parent: [PLAN_lang_comparison_v2.md](PLAN_lang_comparison_v2.md) (entry 15.1, *Stage 2: the dated decision*). The final
verdict: [FINAL_VERDICT_lang_v2_2026-12-20.md](../research/lang-v2/FINAL_VERDICT_lang_v2_2026-12-20.md). Stage 1 is done
(report #302), Stage 2 is cancelled, and these stories documents are promoted to `research/`:
[F1](../research/PLAN_lang_comparison_v2_E7_F1.md), [F2](../research/PLAN_lang_comparison_v2_E8_F2.md),
[F3](../research/PLAN_lang_comparison_v2_E9_F3.md), [E10](../research/PLAN_lang_comparison_v2_E10_engage.md) and its
three PR documents. This plan is not a plan change: it only lists work that other plans already named.

## 1. The items

| # | Item | Needs | Where it was recorded |
|---|---|---|---|
| 1 | **Promote the parent and E1.** Both are finished and still sit in `todo/`. Code reads their paths, so the move is not docs only (§2). | a decision on §2, then one pull request | `common.planning-docs` (parent and stories promote together); parent status |
| 2 | **Publish the references and the trap coverage table** in the task repository. This is public and cannot be undone. | the owner's own go, after seeing the exact content and the destination | parent, Definition of Done item *Publication* (line 687) and item 11 of the operative part (line 593); the Stage 2 line of 2026-12-20; verdict § 6 |
| 3 | **The credential teardown check.** The Definition of Done says "credentials torn down after the series" (parent line 686). No file in this repository records that it was done (searched: `research/`, `todo/`). Check the live state and record it: the fine-grained token and the deploy key are revoked or deleted, and no ruleset on the task repository keeps a bypass actor. | the credential owner (access to the GitHub account) | parent line 686; F3 stories, "Left to the parent's own Definition of Done" |
| 4 | **v1's status line.** `PLAN_minigit_stack_bench.md` should say that its process arm moved to this plan, and that v1 closes after its bare arm (searched for such a line: none). A status update, not a plan change. | a text edit | parent Definition of Done (line 695) |
| 5 | **A sentence that repeats the claim's limit** beside the prediction verdicts that rest on ratios near one. | a change to the record tools, with the coai gates | F3 stories, "Follow-ups", item 1 (`research/PLAN_lang_comparison_v2_E9_F3.md:1509`) |
| 6 | **Rounding in the pilot tools.** `pilot-rows-own.mjs` writes raw floats into row G-18 of a new GO table; only the render rounds them. | a code fix with a red-green-red test | F3 stories, "Follow-ups", item 2 (`:1511`) |
| 7 | **The archive tool fix.** A copy that the backup folder refuses must be reported as a refusal, not a crash. The fix is commit `6486109f` on the local branch `archive/lang-v2-stage1-final-list` (not pushed); port it to `main` with its test. | a small pull request | the team lead's notes; verdict § 6 |
| 8 | **An explicit C# guard test.** `LeftoversRepositoryGuardTests` is explicit and fails on `main` for four lines that were there before this work. Dispose of the four lines, then switch the test on (story S7 of the test-leftovers plan). | the test-leftovers plan (S7) | `research/module_tests.md:2277` for the explicit test; the "four lines" count is the lead's note of 2026-12-20, not a line in a plan |
| 9 | **`hostAgyCheck` writes a plan file** (agy runs in plan mode in an empty temporary folder). Find where the file goes and make the check leave nothing behind. | a small code fix with a test | `research/module_lang_explore.md:822` and the PR 1 spec describe the check; the side effect itself is the lead's note of 2026-12-20, not a line in a plan |

Two more follow-ups of the F3 stories stay as recorded there and are not new work: the per-task count of cases excluded
at step 1 (a recorded limit, item 3 of the same list) and the declined items in `research/module_tests.md` (item 4).

## 2. Item 1 in detail: why the parent and E1 did not move on 2026-12-20

The move itself is a `git mv`. The problem: code and tests read these two paths, so a move without a code change turns
tests red or makes a guard fail closed. Listed by file (read on 2026-12-20, not run):

- `spikes/lang-explore/prereg/extract-contract.mjs`: `PARENT_FILE = 'todo/PLAN_lang_comparison_v2.md'`. It reads the
  parent at a pinned commit of `origin/main` and writes the path into the header of
  `spikes/lang-explore/inputs/prereg/analysis-contract.md`, a pre-registered file. At the pinned commit the path is under
  `todo/`; on `main` after the move it is under `research/`. One constant cannot serve both.
- `spikes/lang-explore/test/stage-prereg.test.mjs` (line 32, at module level) and `spikes/lang-explore/test/plan.test.mjs`
  (line 29): read the parent from the working tree.
- `research/lang-v2/tools/extract-quotes.mjs` (imports `PARENT_FILE`) and `research/lang-v2/tools/test/fixture-record.mjs`,
  `render.test.mjs` and `extract.test.mjs`: read or copy the parent at that path.
- `spikes/lang-bench/lib/push-public.mjs`: `PUBLIC_PLAN_PATHS` lists the parent and E1. The push check reads them at
  `origin/main` and **fails closed** when one is missing. A change that updates the constant is checked against the old
  `origin/main`, where the new path does not exist yet. The order of the two merges needs a decision. Its tests
  (`push-cli.test.mjs`, `push-visible.test.mjs`, `run-base-tree.test.mjs`) name the same paths.
- Comment lines only (no behaviour): `spikes/lang-explore/lib/stage-schedule.mjs:1`, `lib/plan.mjs:32`,
  `lib/init-quick.mjs:20`, `inputs/prompts.json:2` cite `todo/PLAN_lang_comparison_v2*.md`. They are left as they are,
  because the pre-registration may pin these files by hash; check that before editing them.

To decide (the lead or the owner): how the pre-registration tools read the parent after the move, and in which order the
`PUBLIC_PLAN_PATHS` change and the move reach `main`. When it is done, the status lines of the parent and of E1 change as
`common.planning-docs` says, and the verdict's link `../../todo/PLAN_lang_comparison_v2.md` changes to
`../PLAN_lang_comparison_v2.md`.

## 3. Build order

1. Item 3 (the teardown check): it is the only item with a security cost if it waits.
2. Item 2 (publication): the lead prepares the list of what goes out and where; the owner decides.
3. Item 1 (the move), after the decision of §2; items 4 to 9 in any order, each as its own small pull request.

## 4. Test plan

Items 1, 5, 6 and 9 change code or tool output and carry a red-green-red test each, run capped as the repository's rules
say. Item 2 is checked by `leakcheck` over the task repository and the line scan, before and after the push. Items 3 and
4 are checked by reading the live state and the file. Item 8: the test passes on `main` with no exempt line left for the
four.

## 5. Definition of Done

- [ ] Item 1: the parent and E1 are in `research/` with their status lines; the tests of §2 pass; `plan-lifecycle.mjs` is clean.
- [x] Item 2: the owner saw the exact list and the destination and gave the go; the publication is done and `leakcheck` is clean.
  *(2026-12-22: the owner's go of 2026-12-21; task repository pull request #13, merge commit `a154db9b`, 163 files; `leakcheck` over the bench repository and the task repository's `main` clean, `published-check` exit 0, the line scan 0 hits. The README rows were left out; see the final report §7.)*
- [ ] Item 3: the teardown is checked against the live state and the result is one dated line in the parent.
- [ ] Items 4 to 9: each done, or dropped with a reason in this file.
- [ ] This plan is promoted when the boxes above are closed.

## 6. Boundary: item 2 is built by the publication plan (2026-12-21)

The owner gave the go for item 2 on 2026-12-21. The published files would make `leakcheck` fail on every later scan, so item 2
has its own plan: [PLAN_lang_comparison_v2_publication.md](../research/PLAN_lang_comparison_v2_publication.md). This is not a new item.

| Item | Which plan builds it | The other plan's part |
|---|---|---|
| The registry of published material, the `leakcheck` change, the conditional push-check change | the publication plan | none |
| The publication pull request in the task repository and its checks | the publication plan | this plan's item 2 names it and is closed by it |
| Items 1 and 3 to 9 | this plan | none; disjoint. Item 1 changes `PUBLIC_PLAN_PATHS`; if it merges first, the publication plan's parent link changes |

Order: item 3 stays first. The publication plan can run before or after item 1.
