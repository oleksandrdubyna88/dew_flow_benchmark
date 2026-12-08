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
