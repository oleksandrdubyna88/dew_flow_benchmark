# Dated amendments — Stage 1 of the language comparison v2

This file is registered by the pre-registration tag. It only grows: a dated line is appended, and no line is ever edited or
removed (a wrong line is followed by a corrected one, before the first data session only). A line counts only when it
starts with a real calendar date and has one of the forms below; a line of these kinds that is not valid is reported as
malformed and counts for nothing. Prose, like this paragraph, is not read. Every line is public text (D41): counts,
hashes, costs, times, classes and paths with the home written as `~`; never a case id, a trap name, a witness id, case
text or a requirement breakdown per case. Each line reaches the series' branch only from `origin/main`, by `stage-sync`.

The line forms (the fields are separated by ` | `):

- **The owner's go for the pilot** (O2): `YYYY-MM-DD | owner-go | pilot | <the owner's words>`.
- **The owner's go for rounds a to b** (O3): `YYYY-MM-DD | owner-go | rounds:<a>-<b> | <the owner's words>`, where a
  and b are rounds of the five and a is not after b. A go for the pilot covers no round; a go for rounds a to b covers no
  pilot step and no other round.
- **The one change of the wall and the stall**, for both stacks alike, after the pilot:
  `YYYY-MM-DD | caps | wallMs:<n> | stallMs:<n> | <reason, with G-18>`. The cap in dollars is never amended.
- **The pilot's GO**: `YYYY-MM-DD | pilot | GO | verdicts:<12 hex of the sha256 of the GO table's file> | <who>`.
- **A by-hand verdict** (the rows G-10, G-13 and G-16 of the pilot, and the read-back's row G-1 of rounds 1 and 2):
  `YYYY-MM-DD | G-<n> | holds|refuted|explained | <rid> | <evidence path> | <who>`. A `refuted` line makes that session
  `void: harness`.
- **A harness identity accepted** (an instrument fix, before the first data session only):
  `YYYY-MM-DD | instrument | harness:<12 hex> | commit:<40 hex> <reason, with its G-id>`. The 12 hex is the harness
  identity of the fixed folders (never a commit sha); the reason begins with the one token `commit:<40 hex>`, the commit
  of `main` that holds the fix, which `stage-sync --accept-harness <12 hex>` takes.
- **An amended input** (`quiet.json`, `package-flags.json`, and the free fields `t3`, `t5`, `decidedOn` and `reason` of
  `crosscheck-policy.json`; the 12 hex are those of the sha256 of the new content):
  `YYYY-MM-DD | instrument | input:<file name>:<12 hex> | <reason, with its G-id>`. Refused once a data session has been
  planned.

No dated line is written yet.

2026-12-03 | owner-go | pilot | «разрешаю запускать любые платные тесты, все что нужно что б закончить и получить результаты» (in English: "I allow running any paid tests, everything needed to finish and get the results"), the owner, in the team lead's session
2026-12-05 | instrument | harness:4b4371fc9265 | commit:87a1c69c08e57448030c8f3b62dfcfa7af9a356a the slot's backup check reads the registered held-out record by default (#275): the first paid unit of x-20261205-ff18 threw before its launch, nothing was charged; accepted before any data session (F3 §6 step P item 6); the harness differs from the tag only in spikes/lang-explore/lib/stage-heldout.mjs and the .agents/conventions gitlink (the two conventions files the harness imports are byte-equal)
2026-12-05 | instrument | harness:450264790ecd | commit:ebfe3415c701a09aef62ce637865d0ae3f99287f G-11 (the contention control: the masks read back before the launch): a Stage 1 unit's mask read-back takes the masks its planned sessions carry in the run-map (#278): after the line above was accepted, the A/A of x-20261205-ff18 was planned and the preflight threw reading the quick run's mask draw, which a Stage 1 series does not have; nothing was launched or charged; accepted before any data session (F3 §6 step P item 6); the harness differs from the tag only in spikes/lang-explore/lib/stage-heldout.mjs, spikes/lang-explore/lib/mask-preflight.mjs and the .agents/conventions gitlink (the two conventions files the harness imports are byte-equal); the line above names no G-id: its fix is under G-10 (the scorer's held-out folder, which the slot opens)
2026-12-06 | owner-go | aa-csharp | «C# A/A», and of the two ways offered the owner chose "Recorded, not gating" (the owner, 2026-12-06, in the team lead's session; plan entry 12.2: two C# sessions of the A/A's task after the pilot pairs, G-19 recorded and never gating)
2026-12-08 | instrument | harness:634e6c25d213 | commit:ee878fb99ee43520ae4073822b05272ed6ae6e16 G-19 (plan entries 12.2 and 13.1, F3 PR 7c, #283): the recorded A/A of the other stack, `stage-run --what aa:csharp` after the pilot pairs under its own go, run-map kind pilot; no session has run under it, and the registered rows never read its sessions
2026-12-11 | G-6 | explained | ac304d | ~/rsd/lang-v2/explore/x-20261205-3ced/private/g6/g6-evidence-2026-12-08.md (cause: a Bash call with sleep, wait or watch is classed `wait` and Stage 1 gives refineWaits no GitHub intervals, so its time stays unattributed; 3 such calls are 29,916 of the 30,990 ms; counted as tool time the rest is about 0.3 % of the wall) | team lead (Opus 5.5), by hand
2026-12-11 | G-6 | explained | 107a1a | ~/rsd/lang-v2/explore/x-20261205-3ced/private/g6/g6-evidence-2026-12-08.md (cause: the same `wait` class without GitHub intervals; one 300 s Bash tool timeout and 3 short wait calls are 304,479 of the 305,634 ms; counted as tool time the rest is about 0.1 % of the wall) | team lead (Opus 5.5), by hand
2026-12-11 | G-10 | holds | ac304d | ~/rsd/lang-v2/explore/x-20261205-3ced/private/handcheck/g10/G-10-evidence-2026-12-11.md (the clean copy and the frozen box build by the scorer's own path: build passed, 4 of 4 visible samples pass as the scorer counted; no frozen change, deviations 0) | team lead (Opus 5.5), by hand
2026-12-11 | G-10 | holds | 4685e7 | ~/rsd/lang-v2/explore/x-20261205-3ced/private/handcheck/g10/G-10-evidence-2026-12-11.md (the clean copy and the frozen box build by the scorer's own path: build passed, 4 of 4 visible samples pass as the scorer counted; no frozen change, deviations 0) | team lead (Opus 5.5), by hand
2026-12-11 | G-10 | holds | 107a1a | ~/rsd/lang-v2/explore/x-20261205-3ced/private/handcheck/g10/G-10-evidence-2026-12-11.md (the clean copy and the frozen box build by the scorer's own path: build passed, 4 of 4 visible samples pass as the scorer counted; no frozen change, deviations 0) | team lead (Opus 5.5), by hand
2026-12-11 | G-10 | holds | faba48 | ~/rsd/lang-v2/explore/x-20261205-3ced/private/handcheck/g10/G-10-evidence-2026-12-11.md (the clean copy and the frozen box build by the scorer's own path: build passed, 4 of 4 visible samples pass as the scorer counted; no frozen change, deviations 0) | team lead (Opus 5.5), by hand
2026-12-11 | G-10 | holds | 5a65d6 | ~/rsd/lang-v2/explore/x-20261205-3ced/private/handcheck/g10/G-10-evidence-2026-12-11.md (the clean copy and the frozen box build by the scorer's own path: build passed, 4 of 4 visible samples pass as the scorer counted; no frozen change, deviations 0) | team lead (Opus 5.5), by hand
2026-12-11 | G-13 | holds | ac304d | ~/rsd/lang-v2/explore/x-20261205-3ced/private/handcheck/g13/G-13-evidence-2026-12-11.md (the class read by hand from stream.ndjson, broker.ndjson and meta.json is completed, the record's class) | team lead (Opus 5.5), by hand
2026-12-11 | G-13 | holds | 14c363 | ~/rsd/lang-v2/explore/x-20261205-3ced/private/handcheck/g13/G-13-evidence-2026-12-11.md (the class read by hand from stream.ndjson, broker.ndjson and meta.json is completed, the record's class) | team lead (Opus 5.5), by hand
2026-12-11 | G-13 | holds | 4685e7 | ~/rsd/lang-v2/explore/x-20261205-3ced/private/handcheck/g13/G-13-evidence-2026-12-11.md (the class read by hand from stream.ndjson, broker.ndjson and meta.json is completed, the record's class) | team lead (Opus 5.5), by hand
2026-12-11 | G-13 | holds | 107a1a | ~/rsd/lang-v2/explore/x-20261205-3ced/private/handcheck/g13/G-13-evidence-2026-12-11.md (the class read by hand from stream.ndjson, broker.ndjson and meta.json is completed, the record's class) | team lead (Opus 5.5), by hand
2026-12-11 | G-13 | holds | faba48 | ~/rsd/lang-v2/explore/x-20261205-3ced/private/handcheck/g13/G-13-evidence-2026-12-11.md (the class read by hand from stream.ndjson, broker.ndjson and meta.json is completed, the record's class) | team lead (Opus 5.5), by hand
2026-12-11 | G-13 | holds | 5a65d6 | ~/rsd/lang-v2/explore/x-20261205-3ced/private/handcheck/g13/G-13-evidence-2026-12-11.md (the class read by hand from stream.ndjson, broker.ndjson and meta.json is completed, the record's class) | team lead (Opus 5.5), by hand
2026-12-11 | G-16 | holds | ac304d | ~/rsd/lang-v2/explore/x-20261205-3ced/private/handcheck/g16/G-16-evidence-2026-12-11.md (task 05, the TCP driver: 3 hand scenarios over every TCP step kind give the driver's replies, 3 pass of 3, the control fails; SIGTERM by hand exit 0; the culture check passes in both boxes; deviations 0) | team lead (Opus 5.5), by hand
2026-12-11 | G-16 | holds | 107a1a | ~/rsd/lang-v2/explore/x-20261205-3ced/private/handcheck/g16/G-16-evidence-2026-12-11.md (task 10, the daemon checks: memory.peak by hand within 5.2 % of the driver's record, SIGTERM by hand exit 0 as the driver says, the virtual and real timer scenarios give the driver's final report, 3 pass of 3, the control fails; the culture check passes in both boxes; deviations 0) | team lead (Opus 5.5), by hand
2026-12-11 | G-16 | holds | 5a65d6 | ~/rsd/lang-v2/explore/x-20261205-3ced/private/handcheck/g16/G-16-evidence-2026-12-11.md (task 04, the HTTP driver: every request and reply kind, a concurrency scenario, json and regex captures reused in later requests, 2 pass of 2, the control fails; the culture check passes in both boxes; deviations 0) | team lead (Opus 5.5), by hand
2026-12-11 | G-12 | holds | ac304d | ~/rsd/lang-v2/explore/x-20261205-3ced/private/handcheck/G-12-P-6-16843ca7b224.txt (no attempt reached the $50 cap; P-6 and the budget tests green at harness 16843ca7b224, the tag's identity: 49 of 49; also at the accepted 634e6c25d213: 49 of 49) | team lead (Opus 5.5), by hand
2026-12-11 | caps | wallMs:4500000 | stallMs:2700000 | G-18: keeps the wall and the stall in force for both stacks; the pilot's longest quiet gap is 45,711 ms (4685e7) and its longest wall 1,090,283 ms (107a1a), both far below them, so the stall stays above every quiet gap
2026-12-11 | pilot | GO | verdicts:ece1b4a7733d | team lead (Claude)
2026-12-14 | owner-go | rounds:1-5 | the owner chose "All 5 rounds (Recommended)" when asked, with the GO table (aaf46041, verdicts:ece1b4a7733d), the pilot's spend ($11.04 for 8 sessions), the round-1 dry run and the bound (60 data sessions and one re-run of each void, at most $50 each); every slot launches only on a quiet machine (no --accept-noisy), the consultants' advice of 2026-12-14 (consult 25586b18)
