// The rows of the GO table that v1's exported rule functions state (F3.S2, PR 7): G-1 to G-3, G-5, G-6, G-8 and G-11 (`SESSION_ROWS`), G-7, G-9, G-10 and G-13 (`aa-rules-twins.mjs`), called as they are over the contexts of
// `pilot-context.mjs`. Where the rules file says something v1 does not (a series that lacks a session is `not exercised`, fewer than two twins refute G-7, G-9 is recorded and never `not exercised`), this module says it. A row is
// `{ id, title, verdict, observed, replacing, stopIfRefuted }` with v1's words.
import { SESSION_ROWS } from '../../../spikes/minigit-bench/lib/aa-rules.mjs';
import { g10, g13, g7, g9 } from '../../../spikes/minigit-bench/lib/aa-rules-twins.mjs';
import { leaf } from '../../../spikes/minigit-bench/lib/aa-check.mjs';
import { g4Row } from './pilot-g4.mjs';

/** v1's row in this tool's one shape. */
const normalize = ({ id, title, verdict, observed, replacing, stopIfRefuted, recorded, t3Rule }) => ({
  id, title, verdict, observed: observed || '(nothing observed)', replacing: replacing ?? null, stopIfRefuted: Boolean(stopIfRefuted), ...(recorded === undefined ? {} : { recorded }), ...(t3Rule === undefined ? {} : { t3Rule }),
});

/** A row a session the series lacks keeps from standing: it is `not exercised`, with no replacing evidence, and names what is missing (a row that is already refuted stays refuted). */
export const withMissing = (row, sentences) => (sentences.length > 0 && row.verdict !== 'refuted' ? { ...row, verdict: 'not exercised', replacing: null, observed: sentences.join('; ') } : row);

/** The alias drift a twin shows against the series' baseline (D12): a used alias that resolves to another id, or an alias check that says stop. v1's `aliasProblems` is private to its module, so the rule is written here for the case v1 skips. */
function driftOf(f, ctx) {
  const used = leaf(f.record, 'cost', 'aliases');
  const base = ctx.baseline?.aliases ?? {};
  const moved = Object.entries(used?.aliases ?? {}).filter(([alias, id]) => base[alias] !== undefined && base[alias] !== id).map(([alias, id]) => `${f.rid}: alias drift: ${alias} -> ${id} (baseline ${base[alias]})`);
  return [...moved, ...(used?.check?.verdict === 'stop' ? [`${f.rid}: the alias check says stop`] : [])];
}

const G7_TITLE = 'the same record kinds for each twin; aliases per D12';

/** Is `latency` the Stage 1 shape: present, `known: false` and a reason (D34 keeps the v1 metric; Stage 1 runs no latency runs)? */
const isStage1Latency = l => l?.known === false && typeof l.why === 'string' && l.why.trim() !== '';

/**
 * Entry 12.1 (the owner, 2026-12-06): G-7's score kind in Stage 1. The registered evidence asks that "every record.json quality entry is known", and every Stage 1 record
 * carries `latency` unknown by design (the series runs no latency runs; D34 keeps the metric in the record), so v1's check could never hold. The twin's record as v1's
 * `g7` reads it leaves out a `latency` of exactly the Stage 1 shape; every other quality entry must still be known. A new object; the facts are not changed.
 */
function stage1View(f) {
  const quality = f.record?.quality;
  if (!quality || !isStage1Latency(quality.latency)) return f;
  const { latency: _stage1, ...rest } = quality;
  return { ...f, record: { ...f.record, quality: rest } };
}

/** An unknown `latency` with no reason: not the Stage 1 shape. */
const isUnexplained = l => l?.known === false && !isStage1Latency(l);

/** What entry 12.1 still asks of `latency`: it is in the record (D34), and unknown only with its reason. A record without quality is v1's own finding. -> a sentence or null. */
function latencyProblem(f) {
  const quality = f.record?.quality;
  if (!quality) return null;
  if (!Object.hasOwn(quality, 'latency')) return `${f.rid} lacks the latency entry (D34: the v1 metric stays in every record, in Stage 1 explicitly unknown)`;
  return isUnexplained(quality.latency) ? `${f.rid}: latency is unknown without its reason` : null;
}

/** v1's row with entry 12.1's latency findings added: any one of them refutes it (NO GO); a stop v1's row carries stays. */
function withLatency(row, problems) {
  if (problems.length === 0) return row;
  const before = row.verdict === 'refuted' ? [row.observed] : [];
  return { ...row, verdict: 'refuted', observed: [...before, ...problems].join('; ') };
}

/** The row says it is entry 12.1's reading, and what the tag's text alone says when its verdict or its reason differs (the coai code round), so a later reader never takes the amended verdict for the registered one. */
function labelled(row, tagOnly) {
  const tag = tagOnly.verdict === row.verdict && tagOnly.observed === row.observed ? 'the same' : `${tagOnly.verdict} (${tagOnly.observed})`;
  return { ...row, observed: `${row.observed} [read under plan entry 12.1, the Stage 1 latency left out; the tag's text alone says: ${tag}]` };
}

/** G-7 as the rules file says it, with entry 12.1's score kind: fewer than two twins is refuted (NO GO), not a stop, unless a twin there is shows alias drift, which is a STOP that outranks the missing twin. */
function g7Row(ctx) {
  if (ctx.aa.length >= 2) return labelled(withLatency(g7({ ...ctx, aa: ctx.aa.map(stage1View) }), ctx.aa.map(latencyProblem).filter(Boolean)), g7(ctx));
  const drift = ctx.aa.flatMap(f => driftOf(f, ctx));
  return { id: 'G-7', title: G7_TITLE, verdict: 'refuted', observed: [...drift, `the A/A needs two twins, found ${ctx.aa.length}`].join('; '), stopIfRefuted: drift.length > 0 };
}

/** G-9 as the rules file says it: the spread is recorded, or recorded as missing; it is never `not exercised` and never gates. */
function g9Row(ctx) {
  const row = g9(ctx);
  return row.verdict === 'recorded' ? row : { ...row, verdict: 'recorded', observed: `recorded as missing: ${row.observed}` };
}

const ASKED = Object.freeze({
  'G-1': SESSION_ROWS['G-1'], 'G-2': SESSION_ROWS['G-2'], 'G-3': SESSION_ROWS['G-3'], 'G-4': g4Row, 'G-5': SESSION_ROWS['G-5'], 'G-6': SESSION_ROWS['G-6'], 'G-7': g7Row, 'G-8': SESSION_ROWS['G-8'], 'G-9': g9Row,
  'G-10': g10, 'G-11': SESSION_ROWS['G-11'], 'G-13': g13,
});

/** The sessions each row asks about, by what the series lacks: the six, the twins, or (G-10) one twin and the four pilot sessions. */
const lacksFor = (id, missing) => ({ 'G-4': missing.twins, 'G-7': missing.twins, 'G-9': [], 'G-10': missing.g10 })[id] ?? missing.six;

/** The sessions that lack a figure G-5 compares (the broker's total and the envelope's): the rule says that is `not exercised`, which v1 reads as the T5 status alone. */
const g5Lacks = ctx => ctx.all.map(f => [f, ['brokerUsd', 'cliTotalUsd'].filter(k => typeof leaf(f.record, 'cost', k) !== 'number')]).filter(([, keys]) => keys.length > 0).map(([f, keys]) => `${f.rid} lacks ${keys.map(k => `cost.${k}`).join(', ')}`);

const extraLacks = (id, ctx) => (id === 'G-5' ? g5Lacks(ctx) : []);

/** The v1 rows, in the table's order: `[row]`. `contexts` is `{ last, every, missing }`; a row whose rule says `stopsWhenRefuted: true` is asked of every attempt. */
export function v1Rows({ rules, contexts }) {
  const ctxOf = id => (rules.rowOf(id).stopsWhenRefuted === true ? contexts.every : contexts.last);
  return Object.entries(ASKED).map(([id, rule]) => withMissing(normalize(rule(ctxOf(id))), [...lacksFor(id, contexts.missing), ...extraLacks(id, ctxOf(id))]));
}
