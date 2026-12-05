// The read-back of the pair's CPU masks before a paid launch (F1.S2 open point 4; *The scoring CPUs*). The session masks (`0-5` and `8-13`) are applied by the launch, and the in-flight observation 15 s after it only RECORDS; a
// mask the kernel did not apply would be found after the money was spent. So the preflight probes each mask of the pair with `taskset` first and refuses the launch (exit 3, resumable, nothing planned or paid) when a probe reads
// back another mask. On success the read-back is kept as a file of its own under `<series>/readback/`, one new file per preflight.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { affinityProblem } from './affinity.mjs';
import { systemClock } from './clock.mjs';
import { publishNamed } from './publish-once.mjs';
import { STACK_ORDER, maskOf } from './series.mjs';

const problemOf = ({ mask, got }) => (got.ok ? affinityProblem({ wanted: mask, observed: got.value }) : got.reason);

/** This preflight's read-back as a file of its own, `readback/p<pair>-<utc>.json` (a second one in the same millisecond gets `-2`): published whole and once, none ever rewritten. */
function keepReadback({ seriesDir, pair, seen, now }) {
  const at = now().toISOString();
  const stamp = at.replaceAll(/[-:.]/g, '');
  const text = `${JSON.stringify({ pair, at, masks: Object.fromEntries(seen.map(s => [s.mask, s.got.value])) }, null, 2)}\n`;
  return publishNamed({ dir: path.join(seriesDir, 'readback'), names: n => `p${pair}-${stamp}${n === 1 ? '' : `-${n}`}.json`, text });
}

const CPU_LIST = /^\d+(-\d+)?(,\d+(-\d+)?)*$/;

/** The sessions of the unit (its pair and kind) in the run-map (`ctx.runMapFile`): `ok([session])` | `fail`. */
function unitSessions(ctx) {
  try {
    const map = JSON.parse(readFileSync(ctx.runMapFile, 'utf8'));
    return ok(Object.values(map.sessions ?? {}).filter(s => s.pair === ctx.pair && s.kind === ctx.kind));
  } catch (e) {
    return fail(`the run-map ${ctx.runMapFile} cannot be read for the masks of pair ${ctx.pair}: ${e.message}`);
  }
}

/** The masks of the unit's sessions, sorted and distinct: `ok([mask])` | `fail` when one of them carries no CPU list (that session's mask could not be read back, so none is launched). */
function plannedMasks(ctx) {
  const sessions = unitSessions(ctx);
  if (!sessions.ok) return sessions;
  const bad = sessions.value.find(s => typeof s.mask !== 'string' || !CPU_LIST.test(s.mask));
  if (bad !== undefined) return fail(`a session of pair ${ctx.pair} (${ctx.kind}) carries no CPU mask in the run-map (${JSON.stringify(bad.mask ?? null)}): its mask cannot be read back before the launch`);
  return ok([...new Set(sessions.value.map(s => s.mask))].sort());
}

/**
 * The masks to read back: a quick-run series draws them (`maskOf` over its `draw`); a Stage 1 series has no draw, and its schedule gave each planned session of the unit its mask, kept in the run-map (2026-12-05: the first paid
 * unit of Stage 1 threw here reading `draw.csharpHigh`). -> `ok([mask])` | `fail` (none planned is a refusal, never a launch with nothing probed).
 */
function pairMasks(ctx) {
  if (ctx.series?.draw !== undefined) return ok([...new Set(STACK_ORDER.map(stack => maskOf({ draw: ctx.series.draw, pair: ctx.pair, stack })))]);
  const planned = plannedMasks(ctx);
  if (!planned.ok || planned.value.length > 0) return planned;
  return fail(`pair ${ctx.pair} (${ctx.kind}) has no planned session with a mask in the run-map, and the series has no draw: no mask can be read back before the launch`);
}

/** Probe every mask of the pair (`probe(cpus)` -> `ok(observed)` | `fail`). -> `ok(null)` | `fail(sentence)`. */
export async function maskReadBack({ ctx, probe, now = systemClock }) {
  const masks = pairMasks(ctx);
  if (!masks.ok) return masks;
  const seen = await Promise.all(masks.value.map(async mask => ({ mask, got: await probe(mask) })));
  const bad = seen.map(problemOf).find(Boolean);
  if (bad) return fail(bad);
  keepReadback({ seriesDir: ctx.seriesDir, pair: ctx.pair, seen, now });
  return ok(null);
}
