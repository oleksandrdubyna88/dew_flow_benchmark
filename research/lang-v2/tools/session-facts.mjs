// The facts of a Stage 1 series' sessions, as v1's rule functions read them (F3.S2, PR 7): `{ rid, entry, record, loaded, loadWhy, samples, hasScore }`. Read only: every session folder goes through v1's `loadSessionDir` (the one loader that
// refuses a link) and the records are read as the frozen harness wrote them. The sampler's file is the Stage 1 one, `pairs/p<pair>-cpu.ndjson` (`pilot-rules.json`, `pilot.sampler`), which v1's own reader does not look for.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { loadSessionDir, STAGED } from '../../../spikes/minigit-bench/lib/smoke-load.mjs';
import { STACK_ORDER } from '../../../spikes/lang-explore/lib/series.mjs';

export const jsonOr = (file, fallback) => {
  try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback; } catch { return fallback; }
};

const latest = list => list.toSorted((a, b) => a.attempt - b.attempt).at(-1);

/** The entries of `kind` in the run-map, grouped by `keyOf`: `[[key, [entries by attempt]]]`. */
const groups = (map, kinds, keyOf) => [...Map.groupBy(Object.values(map.sessions ?? {}).filter(s => kinds.includes(s.kind)), keyOf).entries()];

/** The sessions the pilot's rows are asked of: `{ twins, pilot }` (the last attempt of each twin and of each task and stack) and `{ twinAttempts, pilotAttempts }` (every attempt, re-runs included). */
export function pilotEntries(map) {
  const twins = groups(map, ['aa'], s => s.twin ?? s.rid);
  const pilot = groups(map, ['pilot'], s => `${s.task}:${s.stack}`);
  return { twins: twins.map(([, list]) => latest(list)), pilot: pilot.map(([, list]) => latest(list)), twinAttempts: twins.flatMap(([, list]) => list), pilotAttempts: pilot.flatMap(([, list]) => list) };
}

/** The sessions the series' state says the pilot holds and the run-map does not: `{ twins, pilot }` of sentences, for the A/A's twins `a` and `b` and for each pilot task in both stacks. */
export function missingSessions({ state, entries }) {
  const twins = ['a', 'b'].filter(t => !entries.twins.some(s => s.twin === t)).map(t => `the A/A twin ${t} (task ${state.pilot.aa.task}, ${state.pilot.aa.stack}) has no session in the run-map`);
  const tasks = [state.pilot.daemon, state.pilot.web].flatMap(task => STACK_ORDER.map(stack => ({ task, stack })));
  return { twins, pilot: tasks.filter(t => !entries.pilot.some(s => s.task === t.task && s.stack === t.stack)).map(t => `the pilot session of task ${t.task} in ${t.stack} has no session in the run-map`) };
}

/** The sentence for the first line of a sampler file that is not JSON, or null: a line that does not parse is a refusal naming the file and the line, never dropped. */
function badLine(file, rel) {
  if (!existsSync(file)) return null;
  const lines = readFileSync(file, 'utf8').split('\n');
  const at = lines.findIndex(l => l.trim() !== '' && !parses(l));
  return at < 0 ? null : `${rel} line ${at + 1} is not JSON: the sampler's samples are read whole or not at all`;
}

const parses = line => { try { JSON.parse(line); return true; } catch { return false; } };

/** The sentence refusing a malformed line in the sampler files the sessions are cut from (`pairs/p<pair>-cpu.ndjson`), or null. */
export function samplerProblem({ series, entries }) {
  const pairs = [...new Set([...entries.twinAttempts, ...entries.pilotAttempts].map(e => e.pair))].sort();
  return pairs.map(pair => badLine(path.join(series, 'pairs', `p${pair}-cpu.ndjson`), `pairs/p${pair}-cpu.ndjson`)).find(p => p !== null) ?? null;
}

const ndjson = file => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } }) : []);

/** The sampler's samples inside one session's window (`meta.startedAt` to `meta.exitedAt`; `endedAt` for a meta without it). */
function samplesIn({ series, entry, meta }) {
  const [from, to] = [Date.parse(meta?.startedAt), Date.parse(meta?.exitedAt ?? meta?.endedAt)];
  return ndjson(path.join(series, 'pairs', `p${entry.pair}-cpu.ndjson`)).filter(s => s.t >= from && s.t <= to);
}

/** One session's facts. */
export function factsOf({ series, entry }) {
  const dir = path.join(series, 's', entry.rid);
  const loaded = loadSessionDir(dir);
  const value = loaded.ok ? loaded.value : null;
  return { rid: entry.rid, entry, record: jsonOr(path.join(dir, 'record.json'), null), loaded: value, loadWhy: loaded.ok ? null : loaded.reason, samples: samplesIn({ series, entry, meta: value?.meta }), hasScore: existsSync(path.join(dir, 'score', 'score.json')) };
}

/** The paths (from the series) of the files a session's facts were read from that exist: the loader's named files, the transcripts, the record, the sampler's file. */
export function sessionReadPaths({ series, entry }) {
  const dir = path.join('s', entry.rid);
  const named = [...Object.keys(STAGED), 'record.json', 'stage-facts.json', 'plan.json', 'score/score.json'].map(rel => path.join(dir, rel));
  const transcripts = existsSync(path.join(series, dir, 'transcripts')) ? ['transcripts'] : [];
  return { files: [...named, path.join('pairs', `p${entry.pair}-cpu.ndjson`)].filter(rel => existsSync(path.join(series, rel))), folders: transcripts.map(t => path.join(dir, t)) };
}
