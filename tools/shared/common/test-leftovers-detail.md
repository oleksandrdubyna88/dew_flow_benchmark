# Test leftovers: the token table

The machine-wide temp root is shared by the test suites of several repositories on one machine, so every one of
them names its resources with its own token. The leftovers guard (`tests/Bench.Tests/Leftovers`) checks that the
token of this repository is a row here, is listed once and belongs to this repository. A row's wording is frozen:
the guard compares it. No token matches the owner grammar `[uw][0-9]{1,10}`.

## Tokens

| token | family | repository |
|---|---|---|
| `conventions` | dew_flow | the shared-rules repository |
| `creds` | dew_flow | the developer-credentials server and extension |
| `mcp` | dew_flow | the MCP server |
| `sidecar` | dew_flow | the embedding sidecar |
| `coai` | dew_flow | the multi-model review extension and server |
| `bench` | dew_flow | the measuring harness |
| `qln` | dew_flow | the code-search product |
| `r9700` | dew_flow | the R9700 vLLM tuning toolkit |
