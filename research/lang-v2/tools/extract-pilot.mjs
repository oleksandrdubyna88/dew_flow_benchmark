// What the extraction takes from the pilot and the registered amendments (F3.S3, PR 13, item 1; entry 11.1): the registered amendments' own lines (the owner's go, the caps, the pilot's GO) and the IMMUTABLE copy of the GO table that the GO line's
// `verdicts:<12 hex>` names, `derived/pilot-verdicts-<12 hex>.json`. The copy's sha256 prefix is checked against the line, so a later run of the pilot tool that rewrote `derived/pilot-verdicts.json` changes nothing this reads, and a copy whose bytes
// are not the ones named is refused. Read only.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { parseStageAmendments, pilotGoProblem } from '../../../spikes/lang-explore/lib/stage-amendments.mjs';
import { sha256Of } from './boundary.mjs';
import { g18Of } from './extract-g18.mjs';
import { g19Of } from './extract-g19.mjs';

/** The by-hand verdict lines (`G-<n> | holds|refuted|explained | rid`), the instrument lines (an accepted harness identity, an amended input) as the report shows them: the evidence path is not kept (it names a private folder). */
function handLinesOf(v1) {
  return {
    byHand: v1.verdicts.map(v => ({ date: v.date, g: v.g, verdict: v.verdict, rid: v.rid, who: v.who })),
    instrument: v1.instrument.map(l => ({ date: l.date, identity: l.identity, reason: l.reason })), inputs: v1.inputs.map(l => ({ date: l.date, file: l.file, hash12: l.hash12, reason: l.reason })),
  };
}

/** The amendments' own lines as the report shows them. */
export function amendmentsOf(text) {
  const lines = parseStageAmendments(text);
  return {
    sha256: sha256Of(text), ownerGo: lines.ownerGo.map(l => ({ date: l.date, scope: l.scope, words: l.words })), caps: lines.caps.map(l => ({ date: l.date, wallMs: l.wallMs, stallMs: l.stallMs, reason: l.reason })),
    pilotGo: lines.pilotGo.map(l => ({ date: l.date, verdicts12: l.verdicts12, who: l.who })), malformed: [...lines.malformed, ...lines.v1.malformed].map(m => m.why), ...handLinesOf(lines.v1),
  };
}

/** The sentence refusing the pilot's GO, or null: a dated GO line must exist. */
export const goProblem = text => pilotGoProblem({ lines: parseStageAmendments(text) });

const READ_UNDER = /\[read under plan entry (\d+(?:\.\d+)*)[,\]]/;

/** The dated plan entry a row's verdict was read under (the words `[read under plan entry 12.1, ...]` that the pilot tool writes into the row), or null: a verdict of the registered text alone, or a row whose observation is no text. */
export const readUnderOf = observed => (typeof observed === 'string' ? (READ_UNDER.exec(observed)?.[1] ?? null) : null);

const TITLE_ENTRY = /\(entry (\d+(?:\.\d+)*)[;)]/;

/** The plan entry that registered the recorded A/A of the other stack, as the title of row G-19 of the GO table names it (`(entry 12.2; ...)`), or null when the table holds no such row or its title names none: the `other` line of the spend is this entry's. */
export const otherEntryOf = rows => {
  const title = rows.find(r => r.id === 'G-19')?.title;
  return typeof title === 'string' ? (TITLE_ENTRY.exec(title)?.[1] ?? null) : null;
};

/** The rows of the GO table as the report keeps them, each with the entry its verdict was read under (`readUnder`, null for none). */
const rowsOfTable = rows => rows.map(row => ({ ...row, readUnder: readUnderOf(row.observed) }));

/** What the report keeps of the GO table: its verdict, the rules' rows, the figures and the twin spread. */
const tableOf = ({ table, hex12, twinSpread, g18 }) => ({ verdictsSha12: hex12, computedAt: table.computedAt, verdict: table.verdict, stops: table.stops ?? [], failing: table.failing ?? [], rows: rowsOfTable(table.rows ?? []), figures: table.figures ?? null, twinSpread, g18 });

const NO_RATIOS = 'row G-9 of the GO table does not hold its ratios as a JSON object after "{": the twin spread cannot be read';
const isPlainObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);

/** The ratios as a JSON object: `ok(object)` | `fail` (not JSON). The text starts at a "{", so what it parses to is an object. */
function parseRatios(json) {
  try { return ok(JSON.parse(json)); } catch { return fail(NO_RATIOS); }
}

/** The ratios of row G-9 as the table's row holds them: `<twin> against <twin>: {json}` (or the object itself): `ok({ pair, ratios })` | `fail`; a text with no "{" is a refusal. */
function g9Of(observed) {
  if (isPlainObject(observed)) return ok({ pair: '', ratios: observed });
  const text = String(observed);
  const at = text.indexOf('{');
  if (at < 0) return fail(NO_RATIOS);
  const ratios = parseRatios(text.slice(at));
  return ratios.ok ? ok({ pair: text.slice(0, at).replace(/:\s*$/, '').trim(), ratios: ratios.value }) : ratios;
}

/** The row G-19 as values: `ok(null)` when the table holds no such row (the recorded A/A was not run), `ok({ perStack, text })`, or a refusal naming the row when it is present and cannot be read. */
function g19RowOf(rows) {
  const row = rows.find(r => r.id === 'G-19');
  return row === undefined ? ok(null) : g19Of(row.observed);
}

/** The row G-18 as values: `ok(null)` when the table holds no such row, `ok({ clauses, crossCheck })`, or a refusal naming the row when it is present and cannot be read. */
function g18RowOf(rows) {
  const row = rows.find(r => r.id === 'G-18');
  return row === undefined ? ok(null) : g18Of(row.observed);
}

/** The twin spread the GO table records (contract G-9, shown beside every ratio as a reference; G-19 for the other stack's twins when it was run): `ok({ g9, g19 })` | `fail` naming the row that is missing. */
function twinSpreadOf(rows) {
  const g9 = rows.find(r => r.id === 'G-9');
  if (g9 === undefined) return fail('the GO table holds no row G-9: the twin spread, which the report shows beside every ratio, has no source');
  const parsed = g9Of(g9.observed);
  const g19 = g19RowOf(rows);
  if (!parsed.ok) return parsed;
  return g19.ok ? ok({ g9: parsed.value, g19: g19.value }) : g19;
}

/** The rows the report reads as values: `ok({ twinSpread, g18 })` | the first refusal (a row that is missing or present and cannot be read). */
function rowsReadOf(rows) {
  const spread = twinSpreadOf(rows);
  if (!spread.ok) return spread;
  const g18 = g18RowOf(rows);
  return g18.ok ? ok({ twinSpread: spread.value, g18: g18.value }) : g18;
}

/** The bytes of the immutable copy a GO line names: `ok(bytes)` | `fail` (no copy; a copy whose bytes do not hash to the 12 hex of the line). */
function copyBytesOf({ series, hex12 }) {
  const file = path.join(series, 'derived', `pilot-verdicts-${hex12}.json`);
  let bytes;
  try { bytes = readFileSync(file); } catch { return fail(`the GO line names verdicts:${hex12}, and ${path.relative(series, file)} cannot be read: the immutable copy of the GO table is missing`); }
  return sha256Of(bytes).slice(0, 12) === hex12 ? ok(bytes) : fail(`the copy derived/pilot-verdicts-${hex12}.json does not hash to ${hex12} (its sha256 differs from the one the GO line names): the copy was changed`);
}

/** The copy the GO line names: `ok({ verdictsSha12, ... })` | `fail` (no GO line; no copy; a copy whose bytes do not hash to the 12 hex of the line; a table with no row G-9). */
export function pilotOf({ series, text }) {
  const bad = goProblem(text);
  if (bad !== null) return fail(`${bad} (the report needs the GO line: the pilot's table is the copy it names)`);
  const hex12 = parseStageAmendments(text).pilotGo[0].verdicts12;
  const copy = copyBytesOf({ series, hex12 });
  if (!copy.ok) return copy;
  const table = JSON.parse(copy.value.toString('utf8'));
  const read = rowsReadOf(table.rows ?? []);
  return read.ok ? ok(tableOf({ table, hex12, ...read.value })) : read;
}
