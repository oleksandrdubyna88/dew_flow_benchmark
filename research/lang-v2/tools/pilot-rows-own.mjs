// The rows of the GO table that the rules file states and v1's rule functions do not (F3.S2, PR 7): G-12 at the registered cap, G-16 (three dated lines, one per driver) and G-18 (the cross-check figure, the stall and the cap). Each reads the
// facts of `pilot-context.mjs` and v1's vocabulary (`aa-check.mjs`): a check is `holds`, `refuted` or `unknown`, and a row is the worst of its checks. v1's own G-12 cannot be called: it reads a session that cannot be read as no evidence,
// and the rules file says that is NO GO.
import { appliesToSeries } from '../../../spikes/minigit-bench/lib/amendments.mjs';
import { combine, holds, latestOf, leaf, refuted, unknown } from '../../../spikes/minigit-bench/lib/aa-check.mjs';

const HEX12 = /(?<![0-9a-f])[0-9a-f]{12}(?![0-9a-f])/g;
const named = f => `${f.rid} (attempt ${f.entry.attempt})`;
const usd = n => `$${n}`;

// ---- G-12 -----------------------------------------------------------------------------------------------------------------

const figureOf = f => leaf(f.record, 'cost', 'stopRuleUsd');
const classOf = f => f.record?.class;
const readable = f => typeof figureOf(f) === 'number' && typeof classOf(f) === 'string';
const reached = (f, cap) => figureOf(f) >= cap || classOf(f) === 'killed: cap';
const stopped = (f, cap) => classOf(f) === 'killed: cap' && leaf(f.record, 'cost', 'censoredAtUsd') >= cap;

/** The sentences for what a G-12 replacing line lacks: P-6, and the harness identity (12 hex) the series is at. */
const evidenceProblems = ({ line, identity }) => [
  ...(/\bP-6\b/.test(line.evidence) ? [] : ['it does not name P-6']),
  ...((line.evidence.match(HEX12) ?? []).includes(identity) ? [] : [`it does not name the series' harness identity ${identity}`]),
];

/** The replacing evidence of a G-12 nobody exercised: the latest dated G-12 `holds` line that names P-6 and the SERIES' harness identity (the 12 hex of its manifest identity; never an instrument line's). `{ replacing }` or `{ replacing: null, why }`. */
function capEvidence(ctx) {
  const line = latestOf(ctx.amendments.verdicts.filter(v => v.g === 'G-12' && v.verdict === 'holds'));
  if (line === undefined) return { replacing: null, why: 'no dated G-12 holds line' };
  const identity = ctx.map.harnessIdentity?.slice(0, 12);
  const problems = evidenceProblems({ line, identity });
  return problems.length === 0 ? { replacing: `dated G-12 line for ${line.rid}: ${line.evidence}` } : { replacing: null, why: `the latest dated G-12 line (${line.date}) is no evidence: ${problems.join(' and ')}` };
}

const g12Base = { id: 'G-12', title: 'the cap stops a session that reaches it at settled spend >= the cap', stopIfRefuted: true, replacing: null };

/** The dated G-12 `refuted` lines of this series: each refutes the row, whatever later line exists (no "latest line wins": a P-6 line must not mask a refutation). */
const refutedLines = ctx => ctx.amendments.verdicts.filter(v => v.g === 'G-12' && v.verdict === 'refuted' && appliesToSeries(v, ctx.series));

/** The attempts G-12 sorts: `{ cap, atCap, failed, hand, unread }`. */
function g12Facts(ctx) {
  const cap = ctx.map.caps.capUsd;
  const attempts = [...ctx.aa, ...ctx.pilot];
  const atCap = attempts.filter(f => readable(f) && reached(f, cap));
  return { cap, atCap, failed: atCap.filter(f => !stopped(f, cap)), hand: refutedLines(ctx), unread: attempts.filter(f => !readable(f)) };
}

const refutedText = ({ cap, failed, hand }) => [
  ...(failed.length > 0 ? [`the cap ${usd(cap)} did not stop ${failed.map(named).join(', ')} (class and settled spend)`] : []),
  ...(hand.length > 0 ? [`a dated G-12 refuted line (${hand.map(l => `${l.date} ${l.rid}`).join(', ')})`] : []),
].join('; ');

/** The verdict of the attempts that are evidence, or null when there is none (a refusal outranks an unread attempt, which outranks a hold). */
const g12Verdict = facts => (facts.failed.length + facts.hand.length > 0 ? { verdict: 'refuted', observed: refutedText(facts) } : g12Unread(facts));

const g12Unread = ({ cap, atCap, unread }) => (unread.length > 0
  ? { verdict: 'not exercised', observed: `cannot tell whether ${unread.map(named).join(', ')} reached the cap ${usd(cap)}: its stop-rule figure or class cannot be read` }
  : atCap.length > 0 && { verdict: 'holds', observed: `${atCap.map(named).join(', ')} reached the cap ${usd(cap)} and was killed: cap at settled spend of at least ${usd(cap)}` });

/** Nothing reached the cap and every attempt can be read: `not exercised`, and the replacing evidence if the dated lines hold it. */
function g12Quiet(ctx, cap) {
  const { replacing, why } = capEvidence(ctx);
  return { verdict: 'not exercised', replacing, observed: `no attempt reached the cap ${usd(cap)}${why ? `; ${why}` : ''}` };
}

/** G-12 as the rules file says it: the attempts at the cap are the only evidence; an attempt that cannot be read is NO GO with no replacing evidence. `ctx` is the context of every attempt. */
export function g12Row(ctx) {
  const facts = g12Facts(ctx);
  return { ...g12Base, ...(g12Verdict(facts) || g12Quiet(ctx, facts.cap)) };
}

// ---- G-16 -----------------------------------------------------------------------------------------------------------------

/** The drivers of the three hand lines, by the task of the line's session (`pilot-rules.json`, G-16). */
export const DRIVERS = Object.freeze([{ task: '05', name: 'the TCP driver (task 05)' }, { task: '10', name: 'the daemon checks (task 10)' }, { task: '04', name: 'the HTTP driver (task 04)' }]);

const taskOfRid = (ctx, rid) => Object.values(ctx.map.sessions ?? {}).find(s => ['aa', 'pilot'].includes(s.kind) && s.rid === rid)?.task;

const driverLines = (ctx, driver) => ctx.amendments.verdicts.filter(v => v.g === 'G-16' && v.verdict !== 'explained' && appliesToSeries(v, ctx.series) && taskOfRid(ctx, v.rid) === driver.task);

/** The check of one driver: the latest dated G-16 line on a session of its task; `explained` counts as no line. */
function driverCheck(ctx, driver) {
  const line = latestOf(driverLines(ctx, driver));
  if (line === undefined) return { rid: driver.name, ...unknown(`no dated G-16 line on a pilot session of task ${driver.task}`) };
  return { rid: driver.name, ...(line.verdict === 'holds' ? holds(`holds by hand: ${line.evidence}`) : refuted(`refuted by hand: ${line.evidence}`)) };
}

/** G-16: one dated line per driver, each on a pilot session of the task that exercises it; the row names a missing one. */
export const g16Row = ctx => ({ id: 'G-16', title: 'the three drivers by hand: the TCP driver, the daemon checks, the HTTP driver', stopIfRefuted: false, replacing: null, ...combine(DRIVERS.map(d => driverCheck(ctx, d))) });

// ---- G-18 -----------------------------------------------------------------------------------------------------------------

/** The largest of a list without spreading it into a call (a stream of 150,000 lines is more than a call takes). */
export const maxOf = list => list.reduce((largest, x) => (x > largest ? x : largest), -Infinity);

const gapsReadable = ({ start, end, times }) => ![start, end].some(Number.isNaN) && times.length > 0 && times.every(t => typeof t === 'number') && end >= times.at(-1);

/**
 * The quiet gaps of a session (ms): from `meta.startedAt` to the first stamped line, between consecutive lines and from the last line to the session's end (`meta.endedAt`); or null when the stream, the start or the end cannot be read, or
 * the end is before the last line (a silent tail is a gap, and an end that cannot be read leaves the longest gap unknown).
 */
export function quietGapsOf(f) {
  const [start, end] = [Date.parse(f.loaded?.meta?.startedAt), Date.parse(f.loaded?.meta?.endedAt)];
  const times = (f.loaded?.stamped ?? []).map(l => l.t).toSorted((a, b) => a - b);
  if (!gapsReadable({ start, end, times })) return null;
  const marks = [start, ...times, end];
  return marks.slice(1).map((t, i) => t - marks[i]);
}

const maxBy = list => list.reduce((best, x) => (best === null || x.ms > best.ms ? x : best), null);
const sessionsOf = ctx => [...ctx.aa, ...ctx.pilot];

/** `[{ rid, ms }]` of what `fn` reads from each session, leaving out the sessions it cannot read. */
const figuresFrom = (ctx, fn) => sessionsOf(ctx).flatMap(f => { const ms = fn(f); return typeof ms === 'number' ? [{ rid: f.rid, ms }] : []; });

/** Twice the larger settled cost of the two sessions of the pair of `task`, or null when either cannot be read. */
function crossCheckOf(ctx, task) {
  const costs = ctx.pilot.filter(f => f.entry.task === task).map(figureOf);
  return costs.length === 2 && costs.every(c => typeof c === 'number') ? 2 * Math.max(...costs) : null;
}

/** The figures the wall-and-stall print and G-18 read, over the six sessions of the last attempts: `{ gaps, walls, longestGap, longestWall, crossChecks, stallMs, capUsd }`. */
export function pilotFigures({ ctx, state, stallMs }) {
  const gaps = figuresFrom(ctx, f => { const g = quietGapsOf(f); return g === null ? undefined : maxOf(g); });
  const walls = figuresFrom(ctx, f => leaf(f.record, 'time', 'wallMs'));
  return { gaps, walls, longestGap: maxBy(gaps), longestWall: maxBy(walls), crossChecks: { daemon: crossCheckOf(ctx, state.pilot.daemon), web: crossCheckOf(ctx, state.pilot.web) }, stallMs, capUsd: ctx.map.caps.capUsd };
}

const gapProblem = ({ gap, figures }) => (gap.ms < figures.stallMs ? [] : [`its longest quiet gap ${gap.ms} ms is not below the stall ${figures.stallMs} ms`]);
const capProblem = ({ f, figures }) => (figureOf(f) >= figures.capUsd && classOf(f) !== 'killed: cap' ? [`its cost ${usd(figureOf(f))} reached the cap and its class is ${classOf(f)}`] : []);

/** The check of one session for G-18: its longest quiet gap is below the stall in force, and a session whose settled cost reached the cap is `killed: cap`. */
function g18Check({ f, figures }) {
  const gap = figures.gaps.find(g => g.rid === f.rid);
  if (gap === undefined || !readable(f)) return { rid: f.rid, ...unknown('its stamped stream, its start, its stop-rule figure or its class cannot be read') };
  const problems = [...gapProblem({ gap, figures }), ...capProblem({ f, figures })];
  return { rid: f.rid, ...(problems.length === 0 ? holds(`longest quiet gap ${gap.ms} ms`) : refuted(problems.join(', '))) };
}

const crossText = ({ crossChecks, capUsd }) => `the cross-check figure (twice the larger settled cost of the pair) of the daemon tasks is ${crossChecks.daemon ?? 'not known'} and of the web tasks ${crossChecks.web ?? 'not known'}, beside the fixed cap ${usd(capUsd)}; it binds nothing`;

/** G-18: the stall in force exceeds the longest quiet gap of any pilot session, and a session that reached the cap is `killed: cap`; the cross-check figure is shown and binds nothing. */
export function g18Row({ ctx, figures }) {
  const combined = combine(sessionsOf(ctx).map(f => g18Check({ f, figures })));
  return { id: 'G-18', title: 'the cross-check figure beside the cap, the stall above every quiet gap, the cap kills', stopIfRefuted: false, replacing: null, verdict: combined.verdict, observed: `${combined.observed}; ${crossText(figures)}` };
}
