# PLAN — language comparison v2, E10 PR 1: coai's box, the bridge and the settings snapshot

> Status: **IMPLEMENTED, 2026-12-20.** Implemented by #305 (598fae26): coai's own sandbox, the bridge, the settings snapshot and the measured vendor host list. Deviation: entry 14.2 replaced this PR's binds of the live work tree with a private copy, built in PR 2 (#306). Checked: the merge commit's message and the module docs; the unticked test list was not re-run for this promotion. Before: **plan only, nothing implemented yet, 2026-12-18.** Scope: the implementation spec of PR 1 of
> [PLAN_lang_comparison_v2_E10_engage.md](PLAN_lang_comparison_v2_E10_engage.md) (written by Fable; security judgement).

Parent stories document: E10 (§3, §4 EP-D3 to EP-D7, EP-D11, EP-D12, §5 PR 1). The owner's decision of 2026-12-18
(ledger 14.1, written by this PR): the reviewer is Antigravity (`agy`) alone, with a per-session writable copy of its login
on a tmpfs inside coai's box, after a check that it is the standard Google consumer sign-in; Codex is left out (its CLI
rotates its refresh login; step 0b evidence, private note). A direct check on 2026-12-18 supports the decision: across one normal agy
renewal on the operator's machine (new access value, new expiry), a local sha256 fingerprint of the refresh value stayed the
same, so agy does not rotate it (the fingerprints are in a private note; no value left the machine).

## 0. Facts from coai's source (`dew_flow_connect_other_ais` `origin/main` `0f210335`) that change the design

| # | Fact | Effect here |
|---|---|---|
| F1 | The reply of `review_plan` / `review_code` (`ReviewAnswer`, `src_mcp/src/Server/ServerJsonContext.cs:214`) has no session id and no round number; only `open` and `status` (`SessionAnswer`, `:171`) give `sessionId` and `rounds[] {stage, number, verdict, status}`; `rounds` is `UNIQUE (session_id, stage, number)` (`Store/Schema.cs:52`) | G4 cannot read the ids from the review reply: the bridge calls `status` itself before and after each review call (§4.5) |
| F2 | Hidden aliases `consult`, `close_consult`, `ask_consultants` are not in `tools/list` but answer `tools/call` (`RenamedTools.cs`); `ask_human`, `review_feature`, `validate_work`, `start_role`, `role_status`, `role_cancel`, `start_work`, `work_status`, `work_cancel`, `roles` are listed | the allow rule is a literal table, never "what coai answers" |
| F3 | With no `COAI_VENDORS`, the reviewers are `codex` and `antigravity` (`PanelSettings.cs:1144`) | the snapshot must set `COAI_VENDORS` with the one agy row |
| F4 | The settings file is a flat JSON object, the base; the environment wins key by key (`SettingsFile.cs:15`); a vendor row may hold `executablePath` | a test settings file can point the agy row at coai's fake CLI |
| F5 | coai starts `git` by name from `PATH` in `repoPath`; a child inherits coai's whole environment (`ProcessLauncher.cs`) | `GIT_CONFIG_*`, the proxy keys and a `PATH`-first git guard reach every git and agy child |
| F6 | agy lookup: `agy` on `PATH`, else `$HOME/.local/bin/agy` (`AntigravityRuntime.cs:216-242`); agy runs from `<LocalApplicationData>/coai-agy/<key>`; review trees in `<LocalApplicationData>/coai-mcp/review-worktrees` (`ReviewTreeRoot.cs:47`) | `XDG_DATA_HOME=<session>/coai/local` keeps all of it in coai's data folder |
| F7 | The installed `coai-mcp` is a native binary plus 9 `.so` files in one folder; `~/.local/bin/agy` is one file its updater replaces in place | both are copied once to `~/rsd/lang-v2/toolchains/` and pinned file by file |

## 1. Files

New, in `spikes/lang-explore/` (every top-level function under 50 lines and complexity 4 or less, `test/code-shape.test.mjs`;
add `harness/` to its measured set):

| File | Exports |
|---|---|
| `lib/coai-box.mjs` (pure) | `COAI_ENV_KEYS`, `COAI_GIT_CONFIG`, `coaiEnv({ layout, operatorHome, cellId, extra = {} })`, `coaiBoxArgv({ layout, operatorHome, nodeDir, coaiMcpDir, agyBinary, loginFd = null, command = null, extraRo = [], exists })`, `coaiGitBin({ layout, nodeDir, realGit })` (the text of `cbox/bin/git`) |
| `lib/coai-launch.mjs` (I/O) | `prepareCoaiDirs({ layout, nodeDir, harnessSources, realGit = '/usr/bin/git' })`, `startCoaiBox({ layout, operatorHome, nodeDir, pin, login, cellId, extra, extraRo })` → `{ child, upstream, stop() }`, `hostAgyCheck({ operatorHome, timeoutMs = 120000 })` |
| `lib/coai-login.mjs` (I/O) | `stageAgyLogin({ operatorHome })` → `ok({ fd, facts })` or `fail`; `loginFingerprint(file)` (sha256 hex, memory only); `storeUnchanged(before, file)` |
| `lib/coai-bridge-policy.mjs` (pure) | `GATE_TOOLS`, `FORWARD_METHODS`, `RULES`, `checkMessage(msg, ctx)`, `filterToolsList(result)`, `roundKeyOf(tool, args)`, `statusArgsOf(tool, args)` |
| `lib/coai-bridge.mjs` (I/O) | `startBridge({ socketPath, upstream, logPath, work, wt, now, fsSeams })` → `{ close() }`; `upstreamOfChild(child)` → `{ send(line), onLine(cb), onClose(cb) }` |
| `lib/coai-settings.mjs` | `loadCoaiSettings(file)`, `snapshotBytes(snapshot)`, `settingsProblems(view)`, `writeCoaiSettings({ layout, view })` |
| `lib/coai-pin.mjs` | `loadCoaiPin(file)`, `coaiPinPaths(pin, home)`, `coaiPinProblems({ pin, home })` |
| `lib/coai-hosts.mjs` | `candidateOk(host)`, `DENY_PATTERNS`, `measureStep({ lines, allow })` → `{ add, knownRefused, outside }`, `loadCoaiHosts(file)`, `hostsFileProblems(obj)` |
| `harness/coai-pipe.mjs` | agent-box half: `node coai-pipe.mjs <socket>`; stdin → socket, socket → stdout, no parsing; exit 0 on stdin end; on the socket's `end`/`close` it drains stdout and exits 1 with one stderr line (`bench bridge closed`); exit 1 with one stderr line on a socket error; node builtins only |
| `harness/coai-git.mjs` | coai-box git guard (§3.3) |
| `inputs/coai-settings.json`, `inputs/coai-pin.json`, `inputs/coai-hosts.json` | §6, §2.3, §5 |
| `lib/commands.mjs` + `explore.mjs` | one new command `coai-measure` (§5) |

Named widenings of `spikes/minigit-bench/`, each with a test:

- **W1 `lib/sandbox.mjs` `layoutPaths`:** add `wt: box/wt`, `coai: coai`, `cbox: cbox`; `sockets.coai: net/coai.sock`,
  `sockets.coaiProxy: cbox/px.sock`; `files.coaiPipe: harness/coai-pipe.mjs`, `cboxInit: cbox/box-init.mjs`, `coaiGitGuard:
  cbox/coai-git.mjs`, `coaiGitBin: cbox/bin/git`, `coaiGitConfig: cbox/gitconfig`, `coaiSettings: coai/settings.json`,
  `coaiBridgeLog: coai-bridge.ndjson`, `coaiEgressLog: coai-egress.ndjson`, `coaiArgv: coai-argv.json`, `coaiLogin:
  coai-login.json`, `coaiStderr: coai-stderr.txt`, `coaiProviders: coai-providers.json`. `DIRS` and every old key stay.
  `prepareCoaiDirs` makes `box/wt` (0755), `coai`, `coai/local`, `cbox`, `cbox/bin` (0700). Test
  `test/sandbox-layout-coai.test.mjs`: the old keys equal a literal copy; `sessionLayout` makes the same folders as before;
  the two new socket paths are no longer than `sockets.proxy`.
- **W2 `lib/token-scan.mjs` `SHAPES`:** add `google-access` `/ya29\.[A-Za-z0-9_-]{30,}/g` and `google-refresh`
  `/1\/\/0[A-Za-z0-9_-]{30,}/g`, so risk B's scan finds an agy login. Test: one hit each; no hit for `1//0` plus 5
  characters.

**coai's proxy socket is not in `net/`:** the agent box binds `net/` read-only, and a unix socket in a read-only bind still
accepts connections (v1 N-2), so a socket there would give the agent the vendor hosts. `cbox/` is bound only in coai's box,
and coai's box never binds `net/`.

## 2. coai's box

### 2.1 argv (`coaiBoxArgv`), in this order

```
bwrap --ro-bind / /  --dev /dev --proc /proc
  --tmpfs <each of hiddenPaths({ operatorHome, exists })>          # home, /mnt, /run, /tmp, /var/tmp
  --tmpfs <each of COAI_EXTRA_HIDDEN that exists>                   # /home, /root, /srv, /media, /opt, /var, /boot, /snap
  --perms 0700 --dir <home>/.gemini  --perms 0700 --dir <home>/.gemini/antigravity-cli
  --perms 0600 --file <loginFd> <home>/.gemini/antigravity-cli/antigravity-oauth-token   # only when loginFd is given
  --ro-bind <agyBinary> <home>/.local/bin/agy
  --ro-bind <nodeDir> <nodeDir>   --ro-bind <coaiMcpDir> <coaiMcpDir>   --ro-bind <layout.cbox> <layout.cbox>
  [--ro-bind p p for each extraRo]                                  # tests only
  --ro-bind <layout.work> <layout.work>   --ro-bind <layout.wt> <layout.wt>
  --bind <layout.work>/.git <layout.work>/.git
  --ro-bind <layout.files.coaiGitConfig> <layout.work>/.git/config
  --bind <layout.coai> <layout.coai>
  --ro-bind <layout.files.coaiSettings> <layout.files.coaiSettings>
  --unshare-net --unshare-pid --die-with-parent --new-session --unshare-ipc
  --chdir <layout.coai> --
  <nodeDir>/bin/node <layout.files.cboxInit> 3128:<layout.sockets.coaiProxy> -- <coaiMcpDir>/coai-mcp
```

- **Host data outside the session is hidden too** (gate finding): `COAI_EXTRA_HIDDEN` = `/home`, `/root`, `/srv`, `/media`,
  `/opt`, `/var`, `/boot`, `/snap` are tmpfs'd before the binds (the operator's home is re-created under the `/home` tmpfs
  by the later `--dir` and binds; the session root under `~/rsd/` is bound back by its own binds). What stays visible is the
  read-only system: `/usr`, `/lib*`, `/bin`, `/sbin`, `/etc` (agy needs `/etc/ssl` and `/etc/resolv.conf`). T-EP1 pins the
  list; T-EP3c adds a canary under `/srv` (or a temp folder under `/var/tmp` of the host) that coai's box cannot read.
- Built from the primitives of `bwrap.mjs`. `command` (tests) replaces `coai-mcp`. No `--setenv`, no `--clearenv`: the
  environment is the spawn's `env` (the rule of `sandbox.mjs:6`).
- `cbox/box-init.mjs` is a byte copy of `spikes/minigit-bench/harness/box-init.mjs` (the forwarder; unchanged).
- `HOME` = the operator's real home path; in the box it is an empty tmpfs holding only the agy login copy, the agy binary and
  what agy and coai write at run time.
- **Never bound** (T-EP1 pins the list): the operator's `~/.gemini` (its conversations, brain, history, summaries,
  settings, cache, logs, other logins, config), `~/.codex`, `~/.vibe`, `~/.claude*`, `~/.config`, `~/.local/share`, `~/.ssh`,
  `layout.net`, `layout.harness`, `box/config`, `box/home`, `box/out`, `box/tmp`, `box/nuget`, `box/npm`, `otel/`,
  `transcripts/`, any held-out folder.
- agy headless needs its binary and `antigravity-oauth-token` (step 0b note); it makes its other files again on the tmpfs;
  an absent `~/.gemini/config/mcp_config.json` means "no MCP server", which a reviewer must have.
- `/tmp` in the box is the hide list's tmpfs, so a stray login copy is never on disk.

### 2.2 Environment (`COAI_ENV_KEYS`, literal, sorted; `extra` may only add)

`BENCH_CELL`=cellId · `COAI_DATA_DIR`=`layout.coai` · `GIT_ATTR_NOSYSTEM`=`1` · `GIT_CONFIG_COUNT`=`2` ·
`GIT_CONFIG_GLOBAL`=`/dev/null` · `GIT_CONFIG_KEY_0`=`core.hooksPath` · `GIT_CONFIG_KEY_1`=`core.fsmonitor` ·
`GIT_CONFIG_NOSYSTEM`=`1` · `GIT_CONFIG_VALUE_0`=`/dev/null` · `GIT_CONFIG_VALUE_1`=`false` · `GIT_TERMINAL_PROMPT`=`0` ·
`GODEBUG`=`tlsechgrease=0` (added 2026-12-18 after the live run: agy is Go `crypto/tls` and sends a GREASE ECH extension on every hello, which the egress proxy refuses; the proxy rule is unchanged) ·
`HOME`=operatorHome · `HTTPS_PROXY`=`HTTP_PROXY`=`http://127.0.0.1:3128` · `LANG`=`C.UTF-8` · `NO_PROXY`=`127.0.0.1,localhost`
· `PATH`=`<layout.cbox>/bin:/usr/bin:/bin` · `TMPDIR`=`/tmp` · `XDG_DATA_HOME`=`<layout.coai>/local`.

Not in it, by test: `COAI_DATA_SIDE`, every `CLAUDE_*` and `ANTHROPIC_*` key, the held-out key, `SSH_AUTH_SOCK`,
`XDG_RUNTIME_DIR`, `DBUS_SESSION_BUS_ADDRESS` (no keyring: agy uses its file).

### 2.3 The pins (`inputs/coai-pin.json`)

`{ decidedOn, coaiMcp: { dirParts: ["rsd","lang-v2","toolchains","coai-mcp-<sha12>"], exe: "coai-mcp", files: { "<name>":
"<sha256>", … every file }, versionText }, agy: { pathParts: ["rsd","lang-v2","toolchains","agy-<version>","agy"], sha256,
version } }`. `<sha12>` = the first 12 hex of the sha256 of `coai-mcp`. The operator copies both once (the PR description
gives the two commands). `coaiPinProblems` gives one sentence for each missing file, each differing hash, and each file in
the folder that `files` does not name; `startCoaiBox` refuses when the list is not empty.

### 2.4 The agy login copy (`stageAgyLogin`)

1. File `<operatorHome>/.gemini/antigravity-cli/antigravity-oauth-token`: `lstat` a regular file, `mode & 0o077 === 0`,
   size 16 KiB or less; else `fail`.
2. `fd = openSync(file, O_RDONLY | O_NOFOLLOW)`; read once with a positional `readSync` (the offset stays 0).
3. `facts = { keys, tokenKeys, authMethod, bytes, mtimeMs }` (key names only; `authMethod` only when it matches
   `/^[a-z_]{1,32}$/`); then `buf.fill(0)`.
4. `authMethod !== 'consumer'` → `fail("the agy login is not the standard Google sign-in …; agy is left out")`, close the fd.
5. `startCoaiBox` spawns bwrap with the fd as fd 3 and `--file 3 <dest>`; bwrap copies the bytes to the tmpfs; the harness
   closes its fd after the spawn and writes `coai-login.json` (`{ vendor: 'antigravity', facts, codex: 'left out: its CLI
   rotates the refresh login (step 0b)' }`) and `coai-argv.json`.
6. No function returns, logs or throws a string made from a value of the file, except the checked `authMethod`. Unit test:
   a fake login with three canary values; no canary in `facts`, in a thrown message or in the two written files.

`stop()`: end coai's stdin, wait 10 s, then SIGKILL bwrap (`--die-with-parent` ends the rest). PR 2 replaces this with the
SIGTERM of the inner process and the database copy.

## 3. git in coai's box (EP-D6)

### 3.1 The host-owned config (`COAI_GIT_CONFIG`, written by `prepareCoaiDirs` to `cbox/gitconfig`, mode 0444)

Exactly these lines (tab-indented): `[core]`, `repositoryformatversion = 0`, `filemode = true`, `bare = false`,
`logallrefupdates = true`, `hooksPath = /dev/null`, `fsmonitor = false`. No `include`, `includeIf`, `extensions`, `filter`,
`diff`, `merge`, `alias`, `url`, `credential`, `core.pager`, `core.sshCommand`, `core.attributesFile`. `prepareCoaiDirs`
fails when `<work>/.git` is not a real directory or `<work>/.git/config` is not a regular file.
*(2026-12-19, parent entry 14.2: PR 2 adds the line `symlinks = false`; the same text is the `.git/config` of coai's private
copy, and `prepareCoaiDirs` no longer reads `<work>/.git`; PR 2 spec §4 and §5.5)*

### 3.2 Why each agent-written thing does nothing

| Thing | Why |
|---|---|
| `.git/config`: `diff.external`, `filter.*`, `core.pager`, `core.sshCommand`, `core.fsmonitor`, `core.hooksPath`, `include.path` | git reads the host-owned file bound over it; the two `GIT_CONFIG_KEY_*` win over any repository file |
| `.git/hooks/*` (`post-checkout` runs on `git worktree add`) | `core.hooksPath=/dev/null` in the config and the environment |
| `config.worktree` | read only with `extensions.worktreeConfig`, which the host-owned config lacks |
| `.gitattributes`, `.git/info/attributes` naming `filter=x`, `diff=x`, `merge=x` | a driver needs `filter.x.*` etc. in a config, and none has one; `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1`, `GIT_ATTR_NOSYSTEM=1` close the other sources |
| a second repository made by the agent, a nested one, a `.git` replaced by a new one | the bridge's rule `repo-not-session` (§4.3) and the guard (§3.3) |

### 3.3 The git guard (added by this spec)

**Why:** the read-only bind over `.git/config` sits on a directory entry the agent can change from its own box; a rename over
a mount point of another mount namespace is allowed on Linux and removes that mount, and each `git config` write is a lock
file renamed over `config`. T-EP3b case 3 measures it; the guard makes both outcomes fail closed.

- `cbox/bin/git` (0555, from `coaiGitBin`): `#!/bin/sh` + `exec '<node>' '<cbox>/coai-git.mjs' '<realGit>' '<work>/.git'
  '<coai>' -- "$@"` (quoted with `shellQuote` of `capture/capture-plan.mjs`).
- `coai-git.mjs <realGit> <sessionGitDir> <coaiDir> -- <args>`, node builtins only:
  1. args exactly `--version` or `version` → the real git;
  2. `GIT_DIR`, `GIT_COMMON_DIR`, `GIT_WORK_TREE` in the environment, or `--git-dir` / `--work-tree` before the subcommand →
     exit 128 `bench git guard: <name> is not allowed`;
  3. `probe = <realGit> [-C pairs] rev-parse --path-format=absolute --git-common-dir`; not 0 (no repository) → the real git;
  4. `realpath(probe)` under `<coaiDir>/` or `/tmp/` → the real git;
  5. `realpath(probe) !== <sessionGitDir>` → exit 128 `… is not the session's repository`;
  6. the bytes of `<sessionGitDir>/config` differ from `gitconfig` beside the script → exit 128 `… the repository config is
     not the host-owned one`;
  7. else the real git with the same arguments and stdio; its exit code (128 + signal for a signal).
- Limit: a window of microseconds between step 6 and git's read; a second layer, not a proof.

## 4. The bridge (host half; EP-D5, EP-D7)

### 4.1 Protocol

- One JSON object per line, UTF-8, both ways; a forwarded line is forwarded byte for byte.
- Socket `net/coai.sock`: `rmSync`, listen, `chmodSync(0o600)`. One client at a time: a second connection gets one line
  `{"jsonrpc":"2.0","id":null,"error":{"code":-32001,"message":"bench bridge: second-client"}}`, is closed and logged.
- Not JSON → `-32700`, `id: null`, the connection stays. Not an object, a batch array, or no `jsonrpc: "2.0"` → `-32600`. A
  line over 8 MiB → dropped up to the next `\n`, `-32600` rule `oversized`. An `id` starting `bench-bridge/` → `-32600` rule
  `reserved-id`.
- From coai: a response or a notification is forwarded; a request from coai is answered `-32601` and logged, never
  forwarded. A response from the client is dropped and logged.
- coai's stdout ends → every open client request gets `-32001` rule `upstream-closed`; the client is closed.

### 4.2 Methods

Forward `initialize`, `ping`, `tools/list`, `prompts/list`, every `notifications/*`; `tools/call` per §4.3; any other
method → `-32601` rule `method-not-allowed` (a notification is dropped). `filterToolsList` keeps only the names of
`GATE_TOOLS`; other fields pass.

### 4.3 `GATE_TOOLS` (literal; a name not in it → `-32001` rule `unknown-tool`, so also the hidden aliases of F2)

Kinds: `repo` absolute repository path · `path` inside that repository · `paths` a string holding a JSON array of `path` ·
`ref` · `text` · `bool`; `!` = required.

| Tool | Arguments |
|---|---|
| `providers` | none |
| `open` | `repoPath!` repo, `branch!` ref, `callerModel` text |
| `review_plan` | `repoPath!` repo, `branch!` ref, `planText` text, `committedPlan` path, `expectedCommit` ref, `workItem` path, `featureFolder` path |
| `review_code` | `repoPath!` repo, `branch!` ref, `baseRef!` ref, `planText!` text, `again` bool, `workItem` path |
| `review_document` | `repoPath!` repo, `branch!` ref, `purposeText!` text, `documentPath` path, `documentText` text, `documentName` text, `newReview` bool, `workItem` path |
| `resolve` | `repoPath!` repo, `branch!` ref, `decisions!` text, `document` path, `feature` path |
| `status` | `repoPath!` repo, `branch!` ref, `document` path, `feature` path |
| `cons` | `repoPath!` repo, `problem!` text, `suspectedFiles` paths, `consultationId` text, `workItem` path |
| `cons_close` | `repoPath!` repo, `consultationId!` text, `outcome!` text, `note` text |
| `consask` | `repoPath!` repo, `question!` text, `context!` text, `document` path, `feature` path, `workItem` path |

T-EP5 (a) compares this table with coai's real `tools/list`; the fixture wins. Rules, in order; each refusal is
`-32001` with message `bench bridge: <rule>: '<argument or tool name>'`, never an argument's value:

1. `arguments` absent or an object, else `argument-type`; a name not in the row → `unknown-argument`; a missing `!` →
   `missing-argument`; `text`, `ref`, `repo`, `path`, `paths` strings and `bool` booleans, else `argument-type`.
2. `ref` matches `/^[A-Za-z0-9][A-Za-z0-9._\/@^~{}-]{0,199}$/` with no `..`, else `ref-shape` (no option reaches git).
3. `repo`: absolute, no `..` segment, `realpath` exists, else `repo-outside`. The anchor is the first folder up from the
   real path with a `.git` entry. Accept only (a) anchor = `realpath(work)` with `.git` a real directory, or (b) anchor = a
   direct child of `realpath(wt)` whose `.git` is a regular file `gitdir: <realpath(work)>/.git/worktrees/<id>` (`<id>`
   `/^[A-Za-z0-9._-]+$/`). Outside `work` and `wt` → `repo-outside`; inside with another anchor → `repo-not-session`.
4. `path` (and each element of `paths`; a `paths` value that is not a JSON array of strings → `argument-type`): no `..`
   segment after `path.posix.normalize`, else `path-dotdot`; `full = path.resolve(anchor, value)` must be the anchor or under
   it, and so must the `realpath` of its lowest existing ancestor, else `path-link-outside`; a path not yet existing passes.
5. `text` and `bool` values are not read.

The check is not the boundary: coai's box binds only the work folders, so a path swapped after the check finds nothing
outside them (T-EP3c).

### 4.4 Log `coai-bridge.ndjson` (append; no argument value, no reply text)

`{ t, seq, kind, id, method, tool, verdict, rule, arg, argNames, argsSha256, toolUseId, ms, isError, sessionId, round, rounds
}`, `null` where a field does not apply. `kind`: `call`, `reply`, `bridge-status`, `upstream-request`, `client-response`,
`client` (connect, close, second-client), `malformed`. `verdict`: `forwarded`, `refused`, `dropped`, `answered`.
`argsSha256` = sha256 of `JSON.stringify(arguments)` with sorted keys (PR 4 matches the stream's `tool_use.input` by it);
`toolUseId` = `params._meta['claudecode/toolUseId']` when it matches `/^toolu_[A-Za-z0-9_]+$/`. A `reply` line carries the
call's `id`, `ms`, `isError`, `sessionId`, `round`.

### 4.5 The session and round ids (G4), because of F1

For `review_plan`, `review_code`, `review_document`: (1) calls with the same `roundKeyOf` (`realpath(anchor)`, branch,
document) are forwarded one at a time; (2) before the forward the bridge sends its own `tools/call` `status`
(`id: "bench-bridge/<n>"`) and keeps `before = { sessionId, rounds }` (an error answer = no session yet); (3) after coai's
reply, the same `status` again = `after`; (4) exactly one new `(stage, number)` → the `reply` line gets `sessionId` and
`round { stage, number, verdict, status }`; none or more → `round: null`, `rounds: new`; the client's reply is then sent,
unchanged; (5) `open` and `status` from the client: `sessionId` from the reply itself; (6) replies to `bench-bridge/` ids
never reach the client (logged as `bridge-status`); no answer within 30 s → `round: null`, `rule: 'status-timeout'`, the
client's reply still delivered.

## 5. The vendor host list (T-EP4; `explore.mjs coai-measure --live --quiet-confirmed`)

`candidateOk(host)`: ends `.googleapis.com` or `.google.com`, or is `antigravity.google`. `DENY_PATTERNS`:
`/updat|telemetry|analytics|crash|firebaselogging|play\.googleapis\.com|dl\.google\.com|storage\.googleapis\.com/`.

1. Refuse unless `--live` and `--quiet-confirmed`, the pin holds, `stageAgyLogin` passes, and the operator's agy login file
   is younger than 10 minutes. Fingerprint the operator's agy file and `~/.codex/auth.json` (memory only).
2. Pass k from `allow = []`, at most 6: a new session folder under `~/rsd/lang-v2/engage/measure-<date>-<HHMMSS>/p<k>`
   (one folder per run, so a same-day retry never collides), a stub
   repository (one commit, a 3-line `PLAN.md`), `egressProxy({ socketPath: sockets.coaiProxy, allow, log })`, coai's box, the
   bridge; through the bridge `initialize`, `tools/list`, `providers`, `open`, `review_plan` with `planText`; stop all.
3. `measureStep` over the refused lines: not `candidateOk` → `outside`; `DENY_PATTERNS` → `knownRefused`; else `add`.
4. `outside` not empty → stop, exit 2, write nothing, print the names for the owner. No refused host and no answered round →
   stop, exit 2 (agy may need local DNS; §9).
5. A verdict `proceed`, `revise` or `good_enough` with a reviewer answering → step 6; else `allow += add`, next pass.
6. Keep the candidate `{ measuredOn, coaiMcpSha256, agyVersion, agySha256, model, hosts, knownRefused, passes }` in the run
   folder only; one more pass with exactly `hosts` must pass with no new `add`; only then publish `inputs/coai-hosts.json`
   atomically (write a temporary file beside it, then rename). A failed, timed-out or killed confirming pass publishes nothing.
7. After the last box is gone: `storeUnchanged` for both operator files, then `hostAgyCheck`; print both.

`hostsFileProblems` (unit): sorted; every host passes `candidateOk`; none in `EGRESS_HOSTS.bare` or `.process`; none matches
`DENY_PATTERNS`. The list is exact names, not minimised.

## 6. The settings snapshot (EP-D11)

`inputs/coai-settings.json` = `{ decidedOn, reason, sha256, snapshot: { COAI_VENDORS: [ { id: "antigravity", runtime:
"antigravity", model: "gemini-4-neon-low", plan: true, code: true, document: true, feature: false } ], COAI_CONS_ENABLED: "0", COAI_CONSASK_ENABLED: "0"
} }`. `snapshotBytes` = `JSON.stringify(snapshot, null, 2) + '\n'`; `writeCoaiSettings` writes `<session>/coai/settings.json`
(`0o600`, `wx`) and checks the sha256 read back. `settingsProblems`: keys a subset of those three; exactly one vendor row,
runtime `antigravity`, optional `model`, no `key`, `baseUrl`, `executablePath`, `remoteVendor`; no name matching
`/key|token|secret|password|cred/i`; `tokenHits` empty. `COAI_DATA_SIDE` unset. Tests use their own settings through the
same writer (with `executablePath`).

## 7. Tests

Use `hostLacks`, `sandboxGate`, `tmpDir` (`spikes/minigit-bench/test/helpers.mjs`) and `fake-home.mjs`. Sandbox tests skip
with a reason without bwrap and fail under `BENCH_REQUIRE_SANDBOX=1`. Live tests run only with `ENGAGE_LIVE=1`. Each test is
seen red first.

- **T-EP1** (unit, `test/coai-box.test.mjs`): the bind sources equal a literal list; no argument holds `.codex`, `.vibe`,
  `.claude`, `/net`, `/harness`, `box/config`, `box/out`; every destination under the home is `--file`, `--dir` or
  `--ro-bind`, the only `--bind` destinations are `<work>/.git` and `layout.coai`; `coaiEnv` keys equal `COAI_ENV_KEYS` and an
  `extra` key in the base throws; `--unshare-net`, `--unshare-pid`, `--die-with-parent`, no `--setenv`; no `--file` without
  `loginFd`. Plus the support tests of §2.3, §2.4, §5, §6, W1, W2.
- **T-EP2** (unit, `test/coai-bridge.test.mjs`): each tool forwarded byte for byte with `repoPath` = `work` and with a worktree
  under `wt`; each refused with its rule and nothing upstream: a `repoPath` outside, a `..`, a link leaving the work folder (as
  `repoPath` and as each `path` argument), `suspectedFiles: '["ok.cs","../x"]'`, a `git init` repository under `wt`,
  `start_role`, the alias `consult`, an unknown argument, `branch: "--upload-pack=x"`; `tools/list` filtered to the ten names;
  `notifications/initialized`, `ping`, `notifications/cancelled` pass; `{not json`, a 9 MiB line, then `tools/list` give
  `-32700`, `oversized`, the list; a second client refused; `review_plan`'s `reply` line has the call's `id`, `sessionId` and
  `round` from the stub's two `status` answers; two calls for one key reach the upstream in turn; no new round → `round: null`;
  a canary in `planText` is in no log line.
- **T-EP3** (sandbox, `test/coai-bridge-box.test.mjs`): through the pipe inside a real agent box, `initialize` and the filtered
  `tools/list`; when the bridge closes the client, the pipe exits within 2 s; a call with this repository as `repoPath` → `repo-outside`; a raw client on `net/coai.sock` without the pipe
  gets the same; `ls <session>/cbox` and `ls <session>/coai` fail inside the agent box.
- **T-EP3b** (sandbox, `test/coai-git-box.test.mjs`): an agent-written `.git/config` with `diff.external`, `core.pager`,
  `filter.x.smudge`/`clean`, `core.fsmonitor`, `core.hooksPath` (a folder with `post-checkout`), `include.path`,
  `extensions.worktreeConfig`, plus `config.worktree`, `.gitattributes` and `info/attributes` naming `filter=x diff=x`, each
  command touching `MARK-<name>`; in coai's real box `git worktree add`, `git diff HEAD~1`, `git status`, `git log -p -1`:
  (1) no marker; (2) control without the config bind, the two keys and the guard makes a marker; (3) a host `git config a.b
  c` in `box/work` while a coai box waits, then `git diff HEAD~1`: no marker, and the test prints
  `overlay-survives-rewrite: true|false`; (4) `.git` replaced by a `git init`: exit 128, no marker; (5) `git -C <wt>/evil
  status`: exit 128; (6) with `COAI_FAKECLI`, a real `review_code` round through the bridge completes with no marker. Cases
  (1)-(5) are gated on bwrap only; case (6) is gated on the pin and `COAI_FAKECLI` with T-EP5 fake's skip and
  `BENCH_REQUIRE_SANDBOX=1` rule.
- **T-EP3c** (sandbox, same file): `docs` swapped to a link to a folder under the real home after the bridge accepted
  `committedPlan: 'docs/plan.md'`: `cat` fails in coai's box, succeeds on the host (control); same for another session's
  `box/work`. Stated limit: a link to a system path under the read-only root still reads; the hide list is the boundary there.
- **T-EP5 fake** (sandbox, `test/coai-real.test.mjs`; needs the pin and `COAI_FAKECLI`, unset → skip, unset under
  `BENCH_REQUIRE_SANDBOX=1` → fail naming it): the real pinned `coai-mcp` in its box, the proxy `allow = []`, no login, the
  agy row's `executablePath` = the fake (`extraRo`): (a) save the unfiltered `tools/list` as
  `spikes/minigit-bench/test/fixtures/real/coai-mcp-<sha12>-tools-list.json` and compare `GATE_TOOLS` with it (the fixture
  wins); (b) `open`, `review_plan`, `resolve`, a commit, `review_code`, `resolve` answer without error, the bridge log ties
  each review call to one round, a `review_document` round on a stub document answers too, `coai.db` has those rows, the box's home holds only `.gemini`, `.local` and the session
  path's skeleton, the egress log has no `allowed` line.
- **T-EP4** (live, `test/coai-live.test.mjs`, `ENGAGE_LIVE=1`, after the operator ran agy on the host): §5 (or its same-day
  result); `providers` shows the agy row with its CLI and a sign-in; one plan round not `not_reviewed`; in coai's box `ls
  ~/.codex` fails and a file written beside the login copy is not on the host; `storeUnchanged` for the operator's agy file and
  `~/.codex/auth.json`; `hostAgyCheck` passes; each box's environment keys as listed, with no held-out key or Claude login;
  `tokenHits` empty over the bridge log, the egress log, `coai-stderr.txt`, coai's text files and `box/work/.git`'s small files.
- **T-EP5 live** (same file, once): T-EP5 (b) with real agy and the pinned hosts; then the first real fixtures of
  `coai-usage.mjs` as `fixtures/real/coai-<sha12>/db.json` (schema + rows with free text replaced by its length and paths by
  `<session>`) and a `tokenHits`-clean `usage.jsonl`; the raw `coai.db` is never committed; the real `stage`, `status` and
  `verdict` strings go into `research/module_minigit_bench.md`.

## 8. Documents

- The parent ledger line **14.1** (owner · contract — agy alone, accepted with the check; Codex left out), the parent status
  line, E10's dated notes under EP-D4, EP-D6, EP-D7, G4 and PR 1 (the git guard, the two token shapes, `coai-measure`, the ids
  from the bridge's own `status` calls), E10's status line, and one sentence in E10's W3: a refusal by rule `repo-not-session`
  is never a W3 failure.
- `research/module_lang_explore.md`: a section "coai's box and the bridge (E10 PR 1)" before `## Data`; `## Commands`,
  `## Data`, `## Tests`, `## Known limits`.
- `research/module_minigit_bench.md`: the agent box's new layout keys and why coai's proxy socket is not in `net/`; the two
  token shapes; the coai ledger reader's real fixtures; the isolation facts of T-EP3b case 3, T-EP3c and T-EP4.
- This document is promoted with E10 at E10's end.

## 9. Risks, and what is not verified

1. The config bind may be removed by an agent-side config write (§3.3). If T-EP3b case 3 prints `false`, sessions where the
   agent writes git config end with coai's git refused (`instrument`); before PR 2 the owner chooses between binding
   `.git/config` onto itself in the agent box and another way. Free hardening for PR 2: `<work>/.git` in the agent box's
   `extraRw`, so the agent cannot rename `.git`.
   **STOP before any agent session (code gate of 2026-12-18, finding 6, declined for PR 1 only):** the agent can also RACE
   the guard: replace `.git/config` between the guard's byte check and git's own read, so a hostile config (a diff driver,
   a filter) runs a program in coai's box, where the agy login copy is. PR 1 starts no agent session, so it cannot happen
   here. PR 2 must make the agent unable to replace `.git/config` (for example the agent-box bind above) or give coai a
   private copy of the repository; the owner chooses, after the consultants, and a test shows the race closed before the
   paid smoke. T-EP3b case 3 printed `false` on 2026-12-18 (the overlay does not survive a host rewrite).
   *(2026-12-19: the owner chose the private copy, parent entry 14.2; PR 2 builds it, and its T-EP15 is that test)*
   *(2026-12-19: closed in PR 2 step 4: coai's box binds only the private copy, and T-EP15 is green, with the real pinned coai-mcp round and a control that makes the canaries)*
2. agy in an empty home is not tested; it may need local DNS or stop when its update check is refused. T-EP4 shows it; no
   resolver is added without a new decision. **Settled 2026-12-18:** it needs no local DNS (the proxy resolves); its update check is refused and it still answers.
3. `hostAgyCheck`'s argv (`agy --print "Reply with the single word OK." --mode plan` in an empty temp folder) is confirmed
   with `agy --help` by the coder; else coai's own form.
4. The pinned `coai-mcp` (installed 2026-11-23) may differ from the sources read; T-EP5 (a) decides.
5. A read-only `settings.json` may fail if coai writes it at start; the fallback is a writable file checked by sha256 after. **Settled 2026-12-18:** the live runs passed with the file read-only; no fallback is needed.
6. The agy row's model is the binary's default unless the operator's non-secret model string is given. **Settled by the live run of 2026-12-18:** coai's built-in default (`gemini-3.8-flash-high`) is unknown to the pinned agy 1.6.0, which refuses before any review, so the row names `gemini-4-neon-low`, the model of the operator's own agy plan and code reviewer row.
7. The tmpfs can be swapped to disk by the kernel, and the parsed login is a JavaScript string; "never on disk" means no file
   in any retained folder.
8. PR 1 changes Stage 1's harness folders; Stage 1 is closed and no test may pin the identity of `HEAD`.
9. The fake vendor CLI is an unpinned test build; the committed fixtures come from the live run.
10. coai's git and the agent share `.git`; an `index.lock` clash is recorded if T-EP5 shows it.
