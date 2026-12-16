#!/usr/bin/env node
// `node research/lang-v2/tools/record-manifest.mjs --series <dir> [--out <data file>]` (F3.S3, PR 13, item 7): the sha256 of every raw record of the series, by v1's `manifest.mjs` (run as its own command over the series, never copied, through the shared bounded launcher `runBounded`), so that a later reader can tell
// that the records the data file was drawn from are the ones that exist. The list is written in a folder beside the data file, `<series name>.raw-manifest/` (v1's two files, `raw-manifest.tsv` and `raw-manifest.json`). It is written over the WHOLE tree, so it refuses a
// series in which any session still holds a `freed.json` and names `stage-restore` (the harness's own check, `freedSessionProblem`). `extract.mjs` and `render.mjs` need no freed folder and give the same bytes with or without it. Exit 0 written | 4 a refusal.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { runBounded } from '../../../spikes/minigit-bench/lib/run.mjs';
import { freedSessionProblem } from '../../../spikes/lang-explore/lib/stage-archive.mjs';
import { TOOL_ROOT } from './boundary.mjs';
import { DATA_DIR } from './extract.mjs';
import { isMainModule, parseFlags, refusalOf } from './tool-common.mjs';

export const TOOL = 'record-manifest';
const MANIFEST = fileURLToPath(new URL('../../minigit/tools/manifest.mjs', import.meta.url));
const TIMEOUT_MS = 600_000;

/** The folder the list is written in: beside the data file, named for the series. */
export const manifestFolder = ({ series, out }) => path.join(path.dirname(out ?? path.join(TOOL_ROOT, DATA_DIR, 'x')), `${path.basename(series)}.raw-manifest`);

/** The sentence for a v1 command that ended badly: its status, or that it timed out (the launcher killed its whole process group). */
const endedBadly = ({ done, lines }) => (done.timedOut ? `v1's manifest.mjs timed out and was killed: ${lines.join(' | ')}` : `v1's manifest.mjs ended with status ${done.code}: ${lines.join(' | ')}`);

/** v1's `manifest.mjs write` over the series folder, through the shared launcher (`runBounded`: exe and argv, a ceiling, the whole process group killed at the ceiling). -> `ok(lines)` | `fail`. */
async function runManifest({ series, folder, timeoutMs }) {
  const ran = await runBounded(process.execPath, [MANIFEST, 'write', '--runs', series, '--data', folder], { timeoutMs });
  if (!ran.ok) return fail(ran.reason);
  const lines = `${ran.value.stdout}${ran.value.stderr}`.split('\n').filter(Boolean);
  return ran.value.code === 0 && !ran.value.timedOut ? ok(lines) : fail(endedBadly({ done: ran.value, lines }));
}

/** The tool: `{ exit, lines }`. `timeoutMs` is the ceiling of v1's command. */
export async function recordManifest({ series, out, timeoutMs = TIMEOUT_MS }) {
  const freed = freedSessionProblem(series);
  if (freed !== null) return refusalOf(TOOL, freed);
  const folder = manifestFolder({ series, out });
  const done = await runManifest({ series, folder, timeoutMs });
  return done.ok ? { exit: 0, lines: [...done.value, `record-manifest: the list is in ${folder}`] } : refusalOf(TOOL, done.reason);
}

const FLAGS = Object.freeze({ '--series': 'series', '--out': 'out' });

async function main(argv) {
  const args = parseFlags({ argv, flags: FLAGS, required: ['series'] });
  const result = args.ok ? await recordManifest(args.value) : refusalOf(TOOL, args.reason);
  process.stdout.write(`${result.lines.join('\n')}\n`);
  process.exitCode = result.exit;
}

if (isMainModule(import.meta.url)) await main(process.argv.slice(2));
