# tools/shared

This repository's own copy of the helper tools its tests, spikes and CI run. They were taken from the shared rules
repository at commit `4daabc4` when that repository was retired, and are maintained here from now on. Comments in
them that name `common/*.md` rule files or a mounted submodule describe where they came from.

| File | Used by |
|------|---------|
| `http-run.mjs`, `http-coverage.mjs`, `post-deploy-check.mjs` | CI job `contract`, `http/`, `POST_DEPLOY.md` |
| `low-priority.mjs` | local build and test commands, the spike test runners |
| `lib/owned.mjs`, `lib/leftovers-sweep.mjs` | the spikes' owned temp resources |
| `lib/sweeper-scan.mjs` | the C# leftovers guard, for scripts and workflows |
| `janitor.sh` | by hand: lists and removes leftover temp resources |
| `fixtures/owner-vectors.json` | `tests/Bench.Tests/Leftovers` |
| `common/test-leftovers-detail.md` | the token table the leftovers guard reads |
