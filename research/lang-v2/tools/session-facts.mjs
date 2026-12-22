// The facts of a Stage 1 series' sessions, as v1's rule functions read them (F3.S2, PR 7): `{ rid, entry, record, loaded, loadWhy, samples, hasScore }`. Read only: every session folder goes through v1's `loadSessionDir` (the one loader that
// refuses a link) and the records are read as the frozen harness wrote them. The sampler's file is the Stage 1 one, `pairs/p<pair>-cpu.ndjson` (`pilot-rules.json`, `pilot.sampler`), which v1's own reader does not look for.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { leaf } from '../../../spikes/minigit-bench/lib/aa-check.mjs';
import { loadSessionDir, STAGED } from '../../../spikes/minigit-bench/lib/smoke-load.mjs';
import { STACK_ORDER } from '../../../spikes/lang-explore/lib/series.mjs';

export const jsonOr = (file, fallback) => {
  try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback; } catch { return fallback; }
};

const latest = list => list.toSorted((a, b) => a.attempt - b.attempt).at(-1);

/** The entries of `kind` in the run-map, grouped by `keyOf`: `[[key, [entries by attempt]]]`. */
const groups = (map, kinds, keyOf) => [...Map.groupBy(Object.values(map.sessions ?? {}).filter(s => kinds.includes(s.kind)), keyOf).entries()];

/** Is the run-map entry one of the recorded A/A's twins (entry 12.2)? They are kind `pilot` on the A/A's task, which no pilot pair runs. `aa` is the pre-registration's `{ task, stack }`, or null. */
const isRecorded = aa => s => aa !== null && s.kind === 'pilot' && s.task === aa.task;

/**
 * The sessions the pilot's rows are asked of: `{ twins, pilot }` (the last attempt of each twin and of each task and stack) and `{ twinAttempts, pilotAttempts }` (every attempt, re-runs included); and, apart, the recorded A/A's twins
 * `{ recorded, recordedAttempts }` (entry 12.2), which no registered row reads. `aa` is the pre-registration's `{ task, stack }` (null: no recorded twins are told apart).
 */
export function pilotEntries(map, aa = null) {
  const own = { ...map, sessions: Object.fromEntries(Object.entries(map.sessions ?? {}).filter(([, s]) => !isRecorded(aa)(s))) };
  const twins = groups(own, ['aa'], s => s.twin ?? s.rid);
  const pilot = groups(own, ['pilot'], s => `${s.task}:${s.stack}`);
  const recorded = groups({ sessions: Object.fromEntries(Object.entries(map.sessions ?? {}).filter(([, s]) => isRecorded(aa)(s))) }, ['pilot'], s => s.twin ?? s.rid);
  return {
    twins: twins.map(([, list]) => latest(list)), pilot: pilot.map(([, list]) => latest(list)), twinAttempts: twins.flatMap(([, list]) => list), pilotAttempts: pilot.flatMap(([, list]) => list),
    recorded: recorded.map(([, list]) => latest(list)), recordedAttempts: recorded.flatMap(([, list]) => list),
  };
}

/** The sessions the series' state says the pilot holds and the run-map does not: `{ twins, pilot }` of sentences, for the A/A's twins `a` and `b` and for each pilot task in both stacks. */
export function missingSessions({ state, entries }) {
  const twins = ['a', 'b'].filter(t => !entries.twins.some(s => s.twin === t)).map(t => `the A/A twin ${t} (task ${state.pilot.aa.task}, ${state.pilot.aa.stack}) has no session in the run-map`);
  const tasks = [state.pilot.daemon, state.pilot.web].flatMap(task => STACK_ORDER.map(stack => ({ task, stack })));
  return { twins, pilot: tasks.filter(t => !entries.pilot.some(s => s.task === t.task && s.stack === t.stack)).map(t => `the pilot session of task ${t.task} in ${t.stack} has no session in the run-map`) };
}

const parses = line => { try { JSON.parse(line); return true; } catch { return false; } };

/** One pair's sampler file, read once: `{ samples }` (a file that is not there has none) or `{ problem }` naming the first line that is not JSON (a line that does not parse is a refusal, never dropped). `read(file, 'utf8')` is the seam of a test. */
function readSampler({ file, rel, read }) {
  if (!existsSync(file)) return { samples: [] };
  const lines = read(file, 'utf8').split('\n');
  const at = lines.findIndex(l => l.trim() !== '' && !parses(l));
  return at < 0 ? { samples: lines.filter(l => l.trim() !== '').map(l => JSON.parse(l)) } : { problem: `${rel} line ${at + 1} is not JSON: the sampler's samples are read whole or not at all` };
}

/**
 * The sampler files of the sessions' pairs (`pairs/p<pair>-cpu.ndjson`), each read and validated ONCE for the run and cut into a session's window afterwards: `{ problem, byPair: Map(pair -> samples) }`. `problem` is the first malformed line's
 * sentence, or null.
 */
export function samplersOf({ series, entries, read = readFileSync }) {
  const pairs = [...new Set([...entries.twinAttempts, ...entries.pilotAttempts, ...(entries.recordedAttempts ?? [])].map(e => e.pair))].sort();
  const parsed = pairs.map(pair => [pair, readSampler({ file: path.join(series, 'pairs', `p${pair}-cpu.ndjson`), rel: `pairs/p${pair}-cpu.ndjson`, read })]);
  return { problem: parsed.map(([, r]) => r.problem).find(p => p !== undefined) ?? null, byPair: new Map(parsed.map(([pair, r]) => [pair, r.samples ?? []])) };
}

/** The sampler's samples inside one session's window (`meta.startedAt` to `meta.exitedAt`; `endedAt` for a meta without it). */
function windowOf({ samples, meta }) {
  const [from, to] = [Date.parse(meta?.startedAt), Date.parse(meta?.exitedAt ?? meta?.endedAt)];
  return samples.filter(s => s.t >= from && s.t <= to);
}

/** One session's facts; `samplers` is `samplersOf`'s answer. */
export function factsOf({ series, entry, samplers }) {
  const dir = path.join(series, 's', entry.rid);
  const loaded = loadSessionDir(dir);
  const value = loaded.ok ? loaded.value : null;
  return { rid: entry.rid, entry, record: jsonOr(path.join(dir, 'record.json'), null), loaded: value, loadWhy: loaded.ok ? null : loaded.reason, samples: windowOf({ samples: samplers.byPair.get(entry.pair) ?? [], meta: value?.meta }), hasScore: existsSync(path.join(dir, 'score', 'score.json')) };
}

const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);

/**
 * The shapes the rules read from a record, checked where the record is read, so a malformed one is a value and never a throw inside a rule: a known `time.partition` without a `categories` object (v1's G-6 sums it). -> `[sentence]`.
 */
export function shapeProblems(sessions) {
  return sessions.map(f => [f, leaf(f.record, 'time', 'partition')]).filter(([, part]) => part !== undefined && !isObject(part?.categories)).map(([f]) => `${f.rid}: record.json time.partition lacks categories`);
}

/** The paths (from the series) of the files a session's facts were read from that exist: the loader's named files, the transcripts, the record, the sampler's file. */
export function sessionReadPaths({ series, entry }) {
  const dir = path.join('s', entry.rid);
  const named = [...Object.keys(STAGED), 'record.json', 'stage-facts.json', 'plan.json', 'score/score.json'].map(rel => path.join(dir, rel));
  const transcripts = existsSync(path.join(series, dir, 'transcripts')) ? ['transcripts'] : [];
  return { files: [...named, path.join('pairs', `p${entry.pair}-cpu.ndjson`)].filter(rel => existsSync(path.join(series, rel))), folders: transcripts.map(t => path.join(dir, t)) };
}
