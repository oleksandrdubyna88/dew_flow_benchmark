# Language comparison v2: the final verdict (C# / .NET 10 against TypeScript / Node 26)

> Status: **final, 2026-12-20.** The owner closed the comparison on 2026-12-20: Stage 2 (the process arm) is cancelled,
> and Stage 1 is the final result. Every figure comes from the Stage 1 report
> [RESULTS_lang_v2_stage1_2026-12-16.md](RESULTS_lang_v2_stage1_2026-12-16.md) (#302). The decision is ledger entry 15.1
> of [the parent plan](../../todo/PLAN_lang_comparison_v2.md), with its dated Stage 2 line.

## 1. The answer in one paragraph

**C# was a little cheaper and faster, and the design cannot show that the difference is real; it also shows no
quality difference (30 of 30 C# sessions accepted, 29 of 30 TypeScript).** On the six tasks, the same model (Opus 5.5), with no review process, C# had the lower cost per correct solution
on all six tasks when all pairs are read (median ratio 0.96, geometric mean 0.88). But five pairs per task separate
per-task medians only at about **1.5 times**, and a 20 % difference is not distinguished. Only one task (07) shows a gap
near that limit. Without the four flagged pairs (pairs that hold a session that ran unpaired or under foreign load on the machine), C#
costs more on two of the six tasks, and the median ratio is 0.99.
So the honest verdict is: **no winner that this design can show; a small lead for C#, mostly from task 07.**

## 2. What was measured

- **Six tasks**: four original (04, 07, 08, 10) and two known (05, 06); three web services (04, 06, 08) and three
  daemons (05, 07, 10).
- **Five pairs per task, 30 pairs in all**: one C# session and one TypeScript session per pair, the same model, the same
  prompt shape, the same sandbox and the same caps ($50 a session, 75 minutes of wall time).
- **The bare arm only**: the agent had no family rules and no review gate. Stage 2 would have measured those; it is
  cancelled (§5).
- **Every solution was scored** by held-out tests, and the one reject had a blind adjudication.

## 3. The figures

### Quality

| | C# | TypeScript |
|---|---|---|
| Data sessions accepted | 30 of 30 | 29 of 30 |

The one reject was task 06, TypeScript. The blind adjudication judged it a real product defect. The success-rate ratio
has a median of 1.00 over the six tasks.

### Cost per correct solution, per task (all pairs)

| Task | Kind | C# | TypeScript | C# / TS |
|---|---|---|---|---|
| 04 | web | $0.83 | $0.84 | 0.99 |
| 05 | daemon | $1.52 | $1.56 | 0.98 |
| 06 | web | $1.32 | $1.40 | 0.94 |
| 07 | daemon | $1.16 | $1.82 | **0.64** |
| 08 | web | $0.74 | $0.75 | 0.98 |
| 10 | daemon | $1.78 | $2.17 | 0.82 |

Without the flagged pairs (slots 7, 13, 14 and 21), the ratios on tasks 05 and 06 turn above 1: 1.08 and 1.19. The
others stay about the same. A pair is flagged when it holds a session that ran unpaired or under foreign load on the
machine. The report gives both readings side by side; the second one shows how much the C# lead depends on those four
pairs, and the answer is: on tasks 05 and 06, all of it.

### Over the six tasks

| Measure (C# / TS) | All pairs: median | All pairs: geometric mean | Without flagged pairs: median |
|---|---|---|---|
| Cost per correct solution | 0.96 | 0.88 | 0.99 |
| — daemon tasks | 0.82 | 0.80 | 0.85 |
| — web tasks | 0.98 | 0.97 | 0.99 |
| Wall time | 0.82 | 0.68 | 0.91 |
| Model API time | 0.93 | 0.86 | 1.03 |

A ratio under 1 means C# needed less. The limit of the claim stands beside every ratio: five pairs per task separate
per-task cost medians only at about 1.5 times; over 30 pairs the pooled direction is read; a 20 % difference is not
distinguished.

### Spend

The whole Stage 1 series cost **$91.21** (the ledger total): data sessions $75.88, pilot $4.95, A/A $2.76, the other
stack's A/A $3.34, voids $2.05 and re-runs $2.24 (each part is rounded to the cent, so the parts add up to $91.22). The Stage 2 engagement pilot built tools only and ran **no paid
session**.

## 4. What the verdict means in practice

- **The reading per kind is an observation, not a finding.** On the daemon tasks the C# / TS ratio was 0.82, and on the
  web tasks 0.98. Neither ratio shows a C# advantage for daemons, or a difference between the kinds, at this design's
  limit.
- **Do not choose a stack on cost alone from this result.** The cost gap is smaller than the spread between two runs of
  the same stack on the same task (the A/A twins differed by 1.22 times in cost for C#).
- **Quality is not a reason to choose either.** C# had 30 of 30 sessions accepted and TypeScript 29 of 30; one reject in
  30 does not show a quality difference.
- **Outside the claim.** The four olympiad tasks (01, 02, 03 and 09) were separate exploratory controls, not part of the
  six tasks above. Nothing here is a claim about the languages in
  general, about other models, or about work under a review process.

## 5. Why Stage 2 is cancelled

The owner decided on 2026-12-20 to close the comparison within one day. Stage 2 would have measured whether a review
process (the family rules plus coai's review gate) changes cost and quality. It still needed its engagement pilot (about
50 to 70 agent hours) and then one to two weeks of epics and paid runs, so it could not end in that time.

The pilot left working parts on `main`: coai's own sandbox and bridge (E10 PR 1, #305) and the private copy of the
repository that coai reviews, with the process arm's launch seams (E10 PR 2, #306). Its third PR (the rules workspace,
the prompt and the `engage-*` commands) has a spec on the parked branch `feat/lang-v2-e10-pr3-workspace-engage` and no
code.

## 6. What is still open

The open items are listed in [PLAN_lang_comparison_v2_closeout.md](../../todo/PLAN_lang_comparison_v2_closeout.md).
The team lead (the agent session that runs this work) owns each next step; nothing there blocks this verdict.

- **Publication of the references and the trap coverage table.** The plan says they are published in the task
  repository when the Stage 2 line is *cancel*. They stay private until the owner gives the go for that publication.
  The team lead prepares the list of what goes out and where, and shows it to the owner first.
- **The follow-up todos** (still to be done, not cancelled) recorded in the plan (a sentence on the limit beside the verdicts near ratio 1, rounding in the
  pilot tools, the archive tool fix, an explicit guard test that fails on `main`).
