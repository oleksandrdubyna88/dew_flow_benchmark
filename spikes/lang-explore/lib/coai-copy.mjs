// The private copy of the agent's repository, host side (E10 PR 2, spec 5.1 and 5.4): `prepareCopy` makes the folders once, `refreshCopy` makes a new copy before each coai call that reads the repository and swaps it in. I/O only; the argv, the env, the bounds
// and the refusal sentences are `coai-copy-box.mjs` (pure), the swap and its recovery `coai-copy-swap.mjs`, the host's check of the staging folder `coai-copy-check.mjs`, and the script that reads the agent's folders is `harness/coai-copy.mjs`.
//
// `refreshCopy` never throws and never rejects: each failure is a value with a rule. A tree that changes while it is copied is tried again, three passes at most. The box that reads the agent's folders is bound by `runBounded`; an abort kills its tree by
// the one shared kill (`killTree`) and waits for its end, so nothing of the copy is left running.
import nodeFs from 'node:fs';
import path from 'node:path';
import { killTree } from '../../policy-ab-quick/lib/proc.mjs';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { runBounded } from '../../minigit-bench/lib/run.mjs';
import { COAI_GIT_CONFIG } from './coai-box.mjs';
import { copyBoxArgv, copyEnv, copyBinDir, copySpec } from './coai-copy-box.mjs';
import { copyProblems } from './coai-copy-check.mjs';
import { clearFolder, recoverSwap, swapCopy, swapDirs } from './coai-copy-swap.mjs';

export { COPY_BOUNDS, COPY_SENTENCES } from './coai-copy-box.mjs';
export { copyProblems } from './coai-copy-check.mjs';
export { recoverSwap, swapCopy } from './coai-copy-swap.mjs';

export const COPY_TIMEOUT_MS = 120_000;
export const COPY_PASSES = 3;
const SCRIPT_KEYS = Object.freeze({ coaiCopy: 'coai-copy.mjs', coaiCopyGit: 'coai-copy-git.mjs', coaiCopyTree: 'coai-copy-tree.mjs', coaiCopyProc: 'proc.mjs' });
const RESULT_RULES = new Set(['copy-shape', 'copy-bound', 'copy-torn', 'copy-verify']);
const STAGE_DIRS = Object.freeze(['work/.git/objects/pack', 'work/.git/refs/heads', 'work/.git/refs/tags', 'wt']);
const seqByLog = new Map();

const fsFailure = e => `${e.code ?? 'ERR'}`;

function makeCopyFolders(layout, harnessSources, fs) {
  fs.mkdirSync(layout.crepo, { mode: 0o700 });
  for (const dir of ['bin', 'live', 'live/work', 'live/wt', 'old']) fs.mkdirSync(path.join(layout.crepo, dir), { mode: 0o700 });
  for (const [key, name] of Object.entries(SCRIPT_KEYS)) {
    const to = path.join(copyBinDir(layout), name);
    fs.copyFileSync(harnessSources[key], to, nodeFs.constants.COPYFILE_EXCL);
    fs.chmodSync(to, 0o444);
  }
}

/** The folders of one copy, made once (spec 5.1): `crepo/` (0700), `bin/` with the three script files and the shared `proc.mjs` as byte copies (0444), `live/work`, `live/wt`, `old/`. A second call is a refusal. -> `ok({ crepo })` or `fail(reason)`. */
export function prepareCopy({ layout, harnessSources, fs = nodeFs }) {
  const missing = Object.keys(SCRIPT_KEYS).filter(k => typeof harnessSources?.[k] !== 'string');
  if (missing.length > 0) return fail(`prepareCopy: harnessSources lacks ${missing.join(', ')}`);
  try {
    makeCopyFolders(layout, harnessSources, fs);
    return ok({ crepo: layout.crepo });
  } catch (e) {
    return fail(`prepareCopy: ${layout.crepo} could not be made (${fsFailure(e)}); a session's copy is made once`);
  }
}

/** The staging folder of one pass: `next/` empty of what an earlier pass left, `old/` emptied, the folders git needs, the host's config (0444) and `spec.json`. */
function stage({ layout, fs, spec }) {
  const dirs = swapDirs(layout.crepo);
  fs.rmSync(dirs.next, { recursive: true, force: true });
  clearFolder(fs, dirs.old);
  for (const d of STAGE_DIRS) fs.mkdirSync(path.join(dirs.next, d), { recursive: true, mode: 0o755 });
  fs.writeFileSync(path.join(dirs.next, 'work', '.git', 'config'), COAI_GIT_CONFIG, { mode: 0o444 });
  fs.writeFileSync(layout.files.crepoSpec, JSON.stringify(spec), { mode: 0o600 });
}

const ruleOk = r => r.rule === null || RESULT_RULES.has(r.rule);
const gitOk = r => r.git === null || typeof r.git === 'string';
const countsOk = r => typeof r.counts === 'object' && r.counts !== null;
const boundOk = r => r.bound === undefined || r.bound === null || typeof r.bound === 'string';
const SHAPE_TESTS = Object.freeze([ruleOk, gitOk, boundOk, countsOk]);
const shaped = r => typeof r?.ok === 'boolean' && SHAPE_TESTS.every(test => test(r));

const lastLine = stdout => stdout.split('\n').filter(l => l.trim() !== '').pop() ?? '';

/** The last non-empty line of the box's output as the result line, or `null` when it is not the shape of spec 5.3 step 10. */
function parseResult(stdout) {
  try {
    const r = JSON.parse(lastLine(stdout));
    return shaped(r) ? r : null;
  } catch (e) {
    return null;
  }
}

const killLog = line => process.stderr.write(`coai-copy: ${line}\n`);

/** One run of the copy box; `signal` aborting kills the box's tree and the run is awaited to its end. -> `{ aborted, run }`. */
async function runBox({ argv, env, signal, run = runBounded }) {
  let child = null;
  const onAbort = () => child !== null && killTree(child.pid, { log: killLog });
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const run1 = await run(argv[0], argv.slice(1), { env, timeoutMs: COPY_TIMEOUT_MS, onChild: c => { child = c; if (signal?.aborted === true) onAbort(); } });
    return { aborted: signal?.aborted === true, run: run1 };
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

/** A harness error of the copy box goes to the operator's stderr (the tail of the box's own stderr, the exit and the signal): it is never in the refusal the agent reads. */
function reportBoxFailure(run) {
  const v = run.ok === true ? run.value : { code: null, signal: null, timedOut: false, stderr: run.reason ?? '' };
  process.stderr.write(`coai-copy: the copy box failed (exit ${v.code}, signal ${v.signal}, timed out ${v.timedOut}): ${String(v.stderr).slice(-400)}\n`);
}

const boxFailed = run => {
  reportBoxFailure(run);
  return { rule: 'copy-error' };
};

const boxOk = run => run.ok === true && run.value.timedOut !== true && run.value.code === 0 && run.value.signal === null;

/** One pass: stage, run the box, read its line. -> `{ rule }` (a stop), or `{ result }` (the script's line). */
async function onePass(ctx) {
  const { layout, operatorHome, nodeDir, cellId, command, seams, signal } = ctx;
  const fs = seams.fs ?? nodeFs;
  stage({ layout, fs, spec: seams.spec ?? copySpec({ layout }) });
  const argv = seams.argv ?? copyBoxArgv({ layout, operatorHome, nodeDir, exists: seams.exists ?? (p => nodeFs.existsSync(p)), command });
  const { aborted, run } = await runBox({ argv, env: copyEnv({ cellId }), signal, run: seams.run });
  if (aborted) return { rule: 'copy-abort' };
  const result = boxOk(run) ? parseResult(run.value.stdout) : null;
  return result === null ? boxFailed(run) : { result };
}

/** What the host's check and the swap say about a good pass: `{ rule }` or `{ done: true }`. */
function checkAndSwap({ layout, seams }) {
  const fs = seams.fs ?? nodeFs;
  const { next } = swapDirs(layout.crepo);
  const spec = seams.spec ?? copySpec({ layout });
  const problems = copyProblems(next, { final: spec.final, bounds: spec.bounds, fs });
  if (problems.length > 0) {
    fs.rmSync(next, { recursive: true, force: true });
    const over = problems.find(p => p.rule === 'copy-bound');
    return over === undefined ? { rule: 'copy-verify' } : { rule: 'copy-bound', bound: over.bound };
  }
  const swapped = swapCopy({ crepo: layout.crepo, fs });
  return swapped.ok ? { done: true, counts: null } : { rule: swapped.reason };
}

const STOPS = new Set(['copy-shape', 'copy-bound']);

const boundOfStop = result => (result.rule === 'copy-bound' ? result.bound ?? null : null);

/** The script's own line: a good one goes to the host's check and the swap, `copy-torn` is a retry, `copy-shape` and `copy-bound` end the refresh; any other rule is `copy-error`. */
function judgeResult(ctx, result) {
  if (result.ok) return { ...checkAndSwap(ctx), counts: result.counts };
  if (result.rule === 'copy-torn') return { torn: true, git: result.git };
  return { rule: STOPS.has(result.rule) ? result.rule : 'copy-error', bound: boundOfStop(result), counts: result.counts };
}

/** One pass and what follows it: the stop, a retry (`torn`), or the end. -> `{ rule?, torn?, git?, done?, counts? }`. */
async function passAndCheck(ctx) {
  const pass = await onePass(ctx);
  return pass.rule === undefined ? judgeResult(ctx, pass.result) : pass;
}

const abortedBefore = (ctx, n) => (ctx.signal?.aborted === true ? { rule: 'copy-abort', passes: n - 1 } : null);

const afterThird = last => ({ rule: last.git === null ? 'copy-torn' : 'copy-verify', git: last.git, passes: COPY_PASSES });

/** At most `COPY_PASSES` passes: `copy-torn` starts the next; after the third, `copy-verify` when the last failure was a git call, else `copy-torn`. -> `{ rule?, done?, counts, passes }`. */
async function passes(ctx, n = 1) {
  const stop = abortedBefore(ctx, n);
  if (stop !== null) return stop;
  const last = { ...(await passAndCheck(ctx)), passes: n };
  if (last.torn !== true) return last;
  return n >= COPY_PASSES ? afterThird(last) : passes(ctx, n + 1);
}

/** One line of `coai-copy.ndjson` (append, 0600): `{ t, seq, tool, id, passes, ms, rule, git, bound, recovered, counts }`. A write that fails is reported on stderr and does not change the result. */
function logLine({ layout, tool, id, seams }, facts) {
  const now = seams?.now ?? Date.now;
  const file = layout.files.coaiCopyLog;
  const seq = (seqByLog.get(file) ?? 0) + 1;
  seqByLog.set(file, seq);
  try {
    nodeFs.appendFileSync(file, `${JSON.stringify({ t: new Date(now()).toISOString(), seq, tool: tool ?? null, id: id ?? null, ...facts })}\n`, { mode: 0o600 });
  } catch (e) {
    process.stderr.write(`coai-copy: the copy log could not be written (${fsFailure(e)})\n`);
  }
}

/** The worktrees of the copy now in `live/wt` (the bridge checks a `repoPath` under `wt` against them). */
function worktreeNames({ layout, seams }) {
  try {
    return (seams.fs ?? nodeFs).readdirSync(path.join(layout.crepo, 'live', 'wt')).sort();
  } catch (e) {
    return [];
  }
}

function finish(ctx, { r, recovered, started }) {
  const facts = { passes: r.passes ?? 0, ms: Date.now() - started, rule: r.rule ?? null, git: r.git ?? null, bound: r.bound ?? null, recovered, counts: r.counts ?? null };
  logLine(ctx, facts);
  return r.done === true ? ok({ passes: facts.passes, ms: facts.ms, counts: facts.counts, recovered, worktrees: worktreeNames(ctx) }) : fail(r.rule, { passes: facts.passes, ms: facts.ms, bound: facts.bound });
}

async function guarded(ctx, started) {
  const back = recoverSwap({ crepo: ctx.layout.crepo, fs: ctx.seams.fs ?? nodeFs });
  if (!back.ok) return finish(ctx, { r: { rule: 'copy-recover' }, recovered: false, started });
  return finish(ctx, { r: await passes(ctx), recovered: back.value.recovered, started });
}

/**
 * A new copy of the agent's folders, swapped in (spec 5.4). `seams` (tests only): `now`, `fs`, `run` (the launcher of the box), `argv` (a replacement of the whole box argv), `spec`, `exists`. `command` replaces the script's command inside the real box.
 * -> `ok({ passes, ms, counts, recovered })` or `fail(rule, { passes, ms })`; never throws.
 */
export async function refreshCopy({ layout, operatorHome, nodeDir, cellId, tool, id, signal, command = null, seams = {} }) {
  const started = Date.now();
  const ctx = { layout, operatorHome, nodeDir, cellId, tool, id, signal, command, seams };
  try {
    return await guarded(ctx, started);
  } catch (e) {
    return finish(ctx, { r: { rule: 'copy-error' }, recovered: false, started });
  }
}
