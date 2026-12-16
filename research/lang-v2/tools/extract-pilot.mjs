// What the extraction takes from the pilot and the registered amendments (F3.S3, PR 13, item 1; entry 11.1): the registered amendments' own lines (the owner's go, the caps, the pilot's GO) and the IMMUTABLE copy of the GO table that the GO line's
// `verdicts:<12 hex>` names, `derived/pilot-verdicts-<12 hex>.json`. The copy's sha256 prefix is checked against the line, so a later run of the pilot tool that rewrote `derived/pilot-verdicts.json` changes nothing this reads, and a copy whose bytes
// are not the ones named is refused. Read only.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { parseStageAmendments, pilotGoProblem } from '../../../spikes/lang-explore/lib/stage-amendments.mjs';
import { sha256Of } from './boundary.mjs';

/** The amendments' own lines as the report shows them. */
export function amendmentsOf(text) {
  const lines = parseStageAmendments(text);
  return {
    sha256: sha256Of(text), ownerGo: lines.ownerGo.map(l => ({ date: l.date, scope: l.scope, words: l.words })), caps: lines.caps.map(l => ({ date: l.date, wallMs: l.wallMs, stallMs: l.stallMs, reason: l.reason })),
    pilotGo: lines.pilotGo.map(l => ({ date: l.date, verdicts12: l.verdicts12, who: l.who })), malformed: [...lines.malformed, ...lines.v1.malformed].map(m => m.why), readback: lines.v1.verdicts.map(v => ({ rid: v.rid, date: v.date, verdict: v.verdict })),
  };
}

/** The sentence refusing the pilot's GO, or null: a dated GO line must exist. */
export const goProblem = text => pilotGoProblem({ lines: parseStageAmendments(text) });

/** What the report keeps of the GO table: its verdict, the rules' rows and the figures (the twin spread). */
const tableOf = ({ table, hex12 }) => ({ verdictsSha12: hex12, computedAt: table.computedAt, verdict: table.verdict, stops: table.stops ?? [], failing: table.failing ?? [], rows: table.rows ?? [], figures: table.figures ?? null });

/** The copy the GO line names: `ok({ verdictsSha12, ... })` | `fail` (no GO line; no copy; a copy whose bytes do not hash to the 12 hex of the line). */
export function pilotOf({ series, text }) {
  const bad = goProblem(text);
  if (bad !== null) return fail(`${bad} (the report needs the GO line: the pilot's table is the copy it names)`);
  const hex12 = parseStageAmendments(text).pilotGo[0].verdicts12;
  const file = path.join(series, 'derived', `pilot-verdicts-${hex12}.json`);
  let bytes;
  try { bytes = readFileSync(file); } catch { return fail(`the GO line names verdicts:${hex12}, and ${path.relative(series, file)} cannot be read: the immutable copy of the GO table is missing`); }
  if (sha256Of(bytes).slice(0, 12) !== hex12) return fail(`the copy derived/pilot-verdicts-${hex12}.json does not hash to ${hex12} (its sha256 differs from the one the GO line names): the copy was changed`);
  return ok(tableOf({ table: JSON.parse(bytes.toString('utf8')), hex12 }));
}
