// What v1's rule functions (`aa-rules.mjs`, `aa-rules-twins.mjs`) are handed (F3.S2, PR 7): `ctx = { series, map, ledger, baseline, quiet, amendments, aa, pilot, all, smoke }` over the sessions of ONE series. v1's rows read the registered figures
// from the run-map (`map.pins.claude`, `map.caps.capUsd`, `map.harnessIdentity`); here those come from the registered inputs (the CLI pin and the cap in force, the manifest's harness identity), never from the series' own copy. A session is asked as the rules file says: the last attempt of each, or every
// attempt for a row whose `stopsWhenRefuted` is true.
import { readLedger } from '../../../spikes/minigit-bench/lib/ledger.mjs';
import { factsOf, jsonOr, missingSessions, pilotEntries } from './session-facts.mjs';
import path from 'node:path';

/** The facts of every attempt of every twin and pilot session, by rid. */
function factsByRid({ series, entries, samplers }) {
  return new Map([...entries.twinAttempts, ...entries.pilotAttempts, ...entries.recordedAttempts].map(entry => [entry.rid, factsOf({ series, entry, samplers })]));
}

const pick = (facts, list) => list.map(entry => facts.get(entry.rid));

/** The registered figures v1's rows read from the run-map, taken from the tag instead. */
const registeredMap = ({ runMap, tagData }) => ({ ...runMap, pins: { claude: tagData.explore.cli.version }, caps: { capUsd: tagData.explore.caps.capUsd }, harnessIdentity: tagData.manifest.identities.harness });

function contextOf({ base, aa, pilot }) {
  return { ...base, aa, pilot, all: [...aa, ...pilot] };
}

/**
 * The two contexts (the last attempts, and every attempt) and what the series lacks: `{ last, every, entries, missing, recorded }` (`recorded`: the facts of every attempt of the recorded A/A's twins, entry 12.2, which no context holds). `tagData` is `{ explore, quiet }` read at the tag; `amendments` the dated lines (`parseStageAmendments(...)`);
 * `smoke` the smoke fixture's B-T1 (`{ ok, cli, fixture, observed }`) or null; `tag` is `{ name, commit }`; `samplers` is `samplersOf`'s answer (each pair's file read once).
 */
export function pilotContexts({ series, loaded, tagData, amendments, smoke, tag, samplers }) {
  const entries = pilotEntries(loaded.map, loaded.state.pilot?.aa ?? null);
  const facts = factsByRid({ series, entries, samplers });
  const inputs = jsonOr(path.join(series, 'inputs.json'), null);
  const base = {
    series: loaded.map.seriesId, map: registeredMap({ runMap: loaded.map, tagData }), ledger: readLedger(path.join(series, 'ledger.ndjson')), baseline: jsonOr(path.join(series, 'aliases.json'), null),
    quiet: tagData.quiet, amendments: amendments.v1, smoke, inputs, tag,
  };
  const lacking = missingSessions({ state: loaded.state, entries });
  const missing = { twins: lacking.twins, six: [...lacking.twins, ...lacking.pilot], g10: [...lacking.pilot, ...(lacking.twins.length === 2 ? ['the A/A has no twin session for G-10 to be asked of'] : [])] };
  return {
    last: contextOf({ base, aa: pick(facts, entries.twins), pilot: pick(facts, entries.pilot) }), every: contextOf({ base, aa: pick(facts, entries.twinAttempts), pilot: pick(facts, entries.pilotAttempts) }), entries, missing,
    recorded: pick(facts, entries.recordedAttempts),
  };
}
