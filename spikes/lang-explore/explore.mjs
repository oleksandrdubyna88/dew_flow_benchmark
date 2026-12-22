#!/usr/bin/env node
// The exploratory pilot's command line (plans research/PLAN_lang_explore_task1.md and research/PLAN_lang_explore_olympiad.md): olympiad tasks (01, 02, 03, 09) on the v1 bare harness, three C# and TypeScript pairs each. Exploratory, not evidence.
// `--task NN` names the task on every command that works on one (a missing or unknown task is exit 4); a series records its task and a command given another task refuses.
//
//   node spikes/lang-explore/explore.mjs prepare                       the ONLY step that uses the network: TypeScript 6.0.3, the Node cache snapshot, the C# snapshot re-hashed, the spin calibration
//   node spikes/lang-explore/explore.mjs calibrate --task NN           FREE: the oracle (brute.py, handcheck.md), both references through the judge at the 30 s ceiling, the limits (TL, ML), every mutant against its predicted cases
//   node spikes/lang-explore/explore.mjs rehearse --task NN            FREE: one pair end to end with v1's stub CLI and stub upstream, a fake token; exit 0 when every criterion holds
//   node spikes/lang-explore/explore.mjs init --task NN                creates a series of the task (the mask draw is made and recorded)
//   node spikes/lang-explore/explore.mjs stage-init [--rehearsal] [--task-repo <checkout>] [--prereg-tag <name>]   FREE: the ONE series of Stage 1 (F3.S1): the A/A, the pilot and the 30 slots of the six tasks; a paid series needs the pre-registration's guard (PR 5), a rehearsal series (`r-`) needs none
//   node spikes/lang-explore/explore.mjs stage-run --series <dir> --what aa|pilot:<NN>|next [--until round] [--dry-run] [--accept-noisy <why>]   SPENDS MONEY (a rehearsal series: stub CLI, $0): ONE unit chosen by the schedule; no flag names another data pair; needs the owner's go line for its scope
//   node spikes/lang-explore/explore.mjs stage-status --series <dir>   FREE: the rounds, the slots, the pilot and the spend on five lines (pilot, A/A, data, void, re-run)
//   node spikes/lang-explore/explore.mjs stage-archive --series <dir> --to <backup dir>   FREE: copy the whole series to the private backup, verify the copy file by file against the sha256 list, record it in archive.json; deletes nothing
//   node spikes/lang-explore/explore.mjs stage-free --series <dir>   FREE: the ONLY verb that frees local disk: the three cache folders (box/nuget, box/npm, box/home/.dotnet) of final sessions in finished slots, each file only when the verified archive proves it
//   node spikes/lang-explore/explore.mjs stage-restore --series <dir> [--rid <rid>]   FREE: copy the freed folders of one session (or every freed session) back from the archive, verified against freed.json
//   node spikes/lang-explore/explore.mjs quiet [--accept-noisy <why>]  the machine-quiet check alone
//   node spikes/lang-explore/explore.mjs run --task NN --pair k --series <dir> [--rerun csharp|node] [--accept-noisy <why>] [--allow-over <the owner's words and date>]     SPENDS MONEY: one pair
//   node spikes/lang-explore/explore.mjs readback --task NN [--series <dir>]   what each session was launched with, against the registered prompt and environment
//   node spikes/lang-explore/explore.mjs status --task NN [--series <dir>]     node spikes/lang-explore/explore.mjs note --task NN [--out <file>] [--force]     node spikes/lang-explore/explore.mjs prune --task NN [--series <dir>]
//   node spikes/lang-explore/explore.mjs rescore --task NN --series <dir> --rid R [--wait S]   FREE: an ended void whose evidence now classes as data is scored and recorded (the ledger's spend is unchanged)
//   node spikes/lang-explore/explore.mjs replay --task NN --series <dir> --rid R --case ID [--times N]   FREE and DIAGNOSTIC: reads a rejected case again on the current runner; changes no record, verdict or spend; writes s/<rid>/replay/<time>.json only
//   node spikes/lang-explore/explore.mjs repartition --series <dir>   FREE: the time partition of every kept session recomputed from its retained evidence with v1's classifier as it is, into a NEW dated file in <dir>/partition-recomputed/; no record changes
//   node spikes/lang-explore/explore.mjs leakcheck [--task NN] [--range A..B] [--task-repo <path>] [--task-base <ref>]   v1's leak check with the held-out outputs, reference lines and notes' shingles of EVERY task (or of the one named) as the needles,
//       over the bench repository AND the task repository (`--task-repo`, else the variable LANG_V2_TASK_REPO; with neither it refuses): its files at HEAD, its history over what `--task-base` (default origin/main) does not hold, its staged
//       changes and its working tree. `--candidate-repo <path> --candidate <commit>` scans ONE commit about to be published (its tree, message and diff); with no `--task-repo` it is the only thing scanned
//   node spikes/lang-explore/explore.mjs published-print [--task NN]   FREE and read only: the registry of published material (`inputs/published.json`, plan research/PLAN_lang_comparison_v2_publication.md §5) printed from the private side: every regular file under `refs-NN/` outside the build-output folders and `heldout-NN/manifest.json` (it must be the frozen one), each with its public place and sha256; writes nothing, prints no file content
//   node spikes/lang-explore/explore.mjs published-check [--candidate-repo <path> --candidate <commit>]   FREE and read only: the registry at origin/main of the bench repository against the private copies (a missing registry is a refusal here); with a candidate also against that commit's own blobs: every registered public path holds the registered sha256 and no other file stands under tasks/*/reference/ or tasks/*/trap-table.json (exit 0 equal, 5 a difference, 4 a refusal)
//   node spikes/lang-explore/explore.mjs heldout-open --task NN [--key-file <file>] [--key-backup <file> --share-mount <dir>]   FREE: the clear held-out folder of a sealed quick task made from its archive (the key's sha256 is checked before any decryption), held for the operator until heldout-close
//   node spikes/lang-explore/explore.mjs heldout-close --task NN --key-backup <file> --share-mount <dir> [--key-file <file>]   FREE: the clear folder removed, only after the key's backup copy is verified on the share's mount (there is no override); a folder held by another live process is refused
//   node spikes/lang-explore/explore.mjs heldout-check --tasks NN,NN [--key-file <file>] [--key-backup <file> --share-mount <dir>]   FREE and read only: the registry entry, the archive's hash, the key and the unsealed tree of each task, as counts
//       the backup file and the mount may also come from the private file ~/.config/lang-v2/heldout-backup.json (mode 600); the flags win. An entry point that must remove a stale clear folder needs them too.
//   node spikes/lang-explore/explore.mjs package --task NN [--only refs|witnesses|suite|load|all] [--register] [--seal] [--accept-noisy <why>] [--task-repo <task repository>]   FREE: a task's validation package (F2.S1): the suite and the gate, S, both references through the ten-pass driver, F-LOAD's measured duration, the defect witnesses; `--register` writes inputs/packages.json after every item is green, `--seal` then seals the archive (the seal is last)
//   node spikes/lang-explore/explore.mjs register-memory   FREE: writes the memory value's registration field once all six packages have both references accepted at it
//   node spikes/lang-explore/explore.mjs workspaces --tag <ref> --task-repo <task repository> --out <dir>   FREE: the twelve freeze workspaces (tasks 04 05 06 07 08 10, both stacks), exactly what a session is given, the spec and FORMAT read at <ref>, into <dir>/csharp/<NN-slug>/ and <dir>/node/<NN-slug>/ (F2.S2 (d)); <dir> is refused inside any git worktree
//   node spikes/lang-explore/explore.mjs workspaces-copy --from <dir> --into <worktree of the task repository>   FREE: the separate, reviewed copy of those folders into a clean worktree at the commit they were made from; resumable (an equal folder is skipped, a different one refused)
//   node spikes/lang-explore/explore.mjs workspaces --check --root <checkout>   FREE and read only: the twelve built again from the checkout's HEAD and compared with the committed folders; the last line of a pass is `workspaces-check ok commit <HEAD> tasks … stacks …`, exit 1 on a finding
//   node spikes/lang-explore/explore.mjs seed-commit                  FREE: the Stage 1 seed (`lv2-` and 16 hex) drawn so that the schedule accepts it, written to ~/rsd/lang-v2/seeds/stage1.seed (mode 600, outside git) and its sha256 to inputs/prereg/seed.sha256; the last step before the tag
//   node spikes/lang-explore/explore.mjs seed-reveal                  FREE: inputs/prereg/seed.txt, after the A/A; the seed must hash to the committed value
//   node spikes/lang-explore/explore.mjs stage-sync [--series <dir>] [--accept-harness <12 hex>]   FREE: on the series' own branch, holds the series lock of every Stage 1 series while it fetches origin, takes the registered files that may change (amendments, seed.txt, the policy, the two caps of explore.json, quiet.json, package-flags.json) from origin/main and commits them; never pushes. With `--accept-harness <12 hex>` it takes the harness folders (and the shared rules' commit) of the commit that the dated `instrument | harness:<12 hex> | commit:<40 hex> ...` line of origin/main names, which must be reachable from origin/main, checks that their identity is the 12 hex, and is refused once a data session has left `planned`; a bare flag is refused naming the value it needs
//   node spikes/lang-explore/explore.mjs coai-measure --live --quiet-confirmed   CALLS THE VENDOR with a copy of the operator's agy login (E10 PR 1): measures the hosts agy needs inside coai's box, over passes from an empty allow list, one confirming pass, then inputs/coai-hosts.json; checks afterwards that the operator's login files are unchanged and the host's agy works; exit 2 on a stop
//
// Exit codes: 0 done | 1 a finding of `workspaces --check` | 2 a stop | 3 a resumable halt (the machine not quiet, the preflight) | 4 usage, configuration or a refusal | 5 failed | 130 / 143 cancelled by SIGINT / SIGTERM.
// `run` and `rehearse` re-execute themselves under `taskset -c 6,7` (an env marker stops a loop), so the broker, the receiver, the proxy and the sampler sit on the harness core, as v1's runner does.
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { calibrateCommand } from './lib/calibrate.mjs';
import { cmdHeldoutCheck, cmdHeldoutClose, cmdHeldoutOpen } from './lib/heldout-commands.mjs';
import { EXIT, cmdInit, cmdLeakcheck, cmdNote, cmdPrune, cmdQuiet, cmdReadback, cmdRehearse, cmdRepartition, cmdReplay, cmdRescore, cmdRun, cmdStatus } from './lib/commands.mjs';
import { cmdCoaiMeasure } from './lib/coai-measure-command.mjs';
import { cmdPublishedCheck } from './lib/leak-published-commands.mjs';
import { cmdPublishedPrint } from './lib/leak-published-print.mjs';
import { cmdPackage, cmdRegisterMemory } from './lib/package-command.mjs';
import { cmdSeedCommit, cmdSeedReveal, cmdStageSync } from './lib/stage-prereg-commands.mjs';
import { cmdStageArchive, cmdStageFree, cmdStageInit, cmdStageRestore, cmdStageRun, cmdStageStatus } from './lib/stage-commands.mjs';
import { prepare } from './lib/prepare.mjs';
import { cmdWorkspaces, cmdWorkspacesCopy } from './lib/workspaces-command.mjs';
import { taskFromValues } from './lib/tasks.mjs';
import { isQuick } from './lib/quick.mjs';
import { loadWorld } from './lib/world.mjs';

const OPTIONS = { task: { type: 'string' }, 'allow-over': { type: 'string' }, pair: { type: 'string' }, series: { type: 'string' }, rerun: { type: 'string' }, 'accept-noisy': { type: 'string' }, out: { type: 'string' }, range: { type: 'string' }, 'task-repo': { type: 'string' }, 'task-base': { type: 'string' }, 'candidate-repo': { type: 'string' }, candidate: { type: 'string' }, force: { type: 'boolean' }, rid: { type: 'string' }, wait: { type: 'string' }, case: { type: 'string' }, times: { type: 'string' }, tasks: { type: 'string' }, 'key-file': { type: 'string' }, 'key-backup': { type: 'string' }, 'share-mount': { type: 'string' }, only: { type: 'string' }, register: { type: 'boolean' }, seal: { type: 'boolean' }, tag: { type: 'string' }, from: { type: 'string' }, into: { type: 'string' }, check: { type: 'boolean' }, root: { type: 'string' }, rehearsal: { type: 'boolean' }, what: { type: 'string' }, until: { type: 'string' }, 'dry-run': { type: 'boolean' }, to: { type: 'string' }, 'accept-harness': { type: 'string' }, 'prereg-tag': { type: 'string' }, live: { type: 'boolean' }, 'quiet-confirmed': { type: 'boolean' } };
/** The options that may be given with or without a value: `--accept-harness` alone is as good as `--accept-harness <12 hex>`, so a bare flag reaches stage-sync's refusal that names the value it needs (a bare string option is a usage error of the parser). */
const OPTIONAL_VALUE = new Set(['--accept-harness']);
const isBare = (arg, next) => OPTIONAL_VALUE.has(arg) && (next === undefined || next.startsWith('-'));
/** `args` with each bare optional-value option written as `--name=` (an empty value). */
const withOptionalValues = args => args.map((arg, i) => (isBare(arg, args[i + 1]) ? `${arg}=` : arg));

/** The commands that run or score under the two scoring CPUs: every scoring of the quick run, the diagnostic, the re-score and a package validation included, so the numbers they compare are measured in the same conditions. */
export const REEXEC = new Set(['run', 'rehearse', 'rescore', 'replay', 'package', 'stage-run']);

async function cmdPrepare(values, io) {
  const r = await prepare({ say: io.say });
  if (r.ok) { io.say(`prepare done: ${JSON.stringify(r.value)}`); return EXIT.done; }
  io.say(`prepare stopped at ${r.step}: ${r.reason}`);
  return r.resumable ? EXIT.halt : EXIT.failed;
}

async function cmdCalibrate(values, io) {
  const given = taskFromValues(values, io.exploreFn);
  if (!given.ok) { io.say(given.reason); return EXIT.config; }
  if (isQuick(given.value.task)) { io.say(`task ${given.value.task.id} is a quick-run task: its time and build limits are fixed (explore.json quick.limits), its memory limit is the one registered value (inputs/memory-limit.json), and nothing is calibrated`); return EXIT.config; }
  const r = await calibrateCommand({ home: io.home, say: io.say, worldFn: io.worldFn ?? loadWorld, task: given.value.task });
  if (r.ok) { io.say(`calibrated task ${given.value.task.id}: TL ${r.value.calibration.limits.timeMs} ms, ML ${r.value.calibration.limits.memoryBytes} bytes; written to ${r.value.file}`); return EXIT.done; }
  io.say(`calibration stopped: ${r.reason}`);
  return EXIT.failed;
}

const COMMANDS = Object.freeze({ prepare: cmdPrepare, calibrate: cmdCalibrate, rehearse: cmdRehearse, init: cmdInit, quiet: cmdQuiet, run: cmdRun, status: cmdStatus, readback: cmdReadback, note: cmdNote, prune: cmdPrune, leakcheck: cmdLeakcheck, 'published-print': cmdPublishedPrint, 'published-check': cmdPublishedCheck, rescore: cmdRescore, replay: cmdReplay, repartition: cmdRepartition, 'heldout-open': cmdHeldoutOpen, 'heldout-close': cmdHeldoutClose, 'heldout-check': cmdHeldoutCheck, package: cmdPackage, 'register-memory': cmdRegisterMemory, workspaces: cmdWorkspaces, 'workspaces-copy': cmdWorkspacesCopy, 'stage-init': cmdStageInit, 'stage-run': cmdStageRun, 'stage-status': cmdStageStatus, 'stage-archive': cmdStageArchive, 'stage-free': cmdStageFree, 'stage-restore': cmdStageRestore, 'seed-commit': cmdSeedCommit, 'seed-reveal': cmdSeedReveal, 'stage-sync': cmdStageSync, 'coai-measure': cmdCoaiMeasure });

/** SIGINT and SIGTERM abort the run: the reason and the exit code are recorded for the loop, then the controller aborts. */
function armSignals(abort, ctl) {
  for (const [sig, code] of [['SIGINT', 130], ['SIGTERM', 143]]) process.on(sig, () => { abort.reason = sig; abort.exit = code; ctl.abort(); });
}

/** `argv` -> the exit code. `seams` (`{ home, say, worldFn, tokenFn }`) are for tests only. */
export async function main(argv, seams = {}) {
  const [command, ...rest] = argv;
  let values;
  try { values = parseArgs({ args: withOptionalValues(rest), options: OPTIONS, allowPositionals: false }).values; } catch (e) { process.stderr.write(`explore: usage error: ${e.message}\n`); return EXIT.config; }
  if (!Object.hasOwn(COMMANDS, command ?? '')) { process.stderr.write(`explore: '${command ?? ''}' is not a command; the commands are ${Object.keys(COMMANDS).join(', ')}\n`); return EXIT.config; }
  const abort = { reason: null, exit: 130 };
  const ctl = new AbortController();
  armSignals(abort, ctl);
  return COMMANDS[command](values, { home: os.homedir(), say: line => process.stdout.write(`${line}\n`), abort, signal: ctl.signal, ...seams });
}

/** Re-execute under `taskset -c 6,7` unless the marker says this IS the re-executed process. */
function reexec() {
  const child = spawn('taskset', ['-c', '6,7', process.execPath, ...process.argv.slice(1)], { env: { ...process.env, EXPLORE_PINNED: '1' }, stdio: 'inherit' });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
  child.on('exit', (code, signal) => process.exit(code ?? (signal === 'SIGINT' ? 130 : 143)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!REEXEC.has(process.argv[2]) || process.env.EXPLORE_PINNED === '1') process.exitCode = await main(process.argv.slice(2));
  else reexec();
}
