// G-4 of the GO table, stated from the rules file (F3.S2, PR 7; `pilot-rules.json`, row G-4). v1's `g4` reads a twin without `time.children` as zero launches, so a missing figure could pass; the file says a twin without `t3.status`, `t4.status` or
// `time.children` is `not exercised` (NO GO). The row: main holds when both twins' T3 and T4 are pass; the subagent half holds on the twins when main holds and a twin launched a subagent; with main holding and no launch, the replacing evidence
// is the B-T1 of the fixture whose cliVersion is the pinned CLI's, named by its folder. A recomputed B-T1 that does not hold replaces nothing: G-4 is NO GO and the T3 rule is `fallback-t2`. The tag's own tree contradicts the frozen sentence "the only
// fixture at the tag is claude-2.1.310" (it also holds claude-2.1.329-bare-smoke), so when the fixture is used the row says what it read and says that the row's general rule is applied.
import path from 'node:path';
import { combine, fromStatus, leaf, unknown } from '../../../spikes/minigit-bench/lib/aa-check.mjs';
import { t3Rule } from '../../../spikes/minigit-bench/lib/aa-rules-twins.mjs';

const statusOf = (f, t) => leaf(f.record, 'cost', 'checks')?.[t]?.status;
const launchedOf = f => leaf(f.record, 'time', 'children')?.launched;
const base = { id: 'G-4', title: 'T3 and T4 over matched sources: main and subagent', stopIfRefuted: false };

/** What a twin lacks of the three figures the row reads. */
const lacksOf = f => [
  ...['t3', 't4'].filter(t => typeof statusOf(f, t) !== 'string').map(t => `cost.checks ${t}.status`), ...(typeof launchedOf(f) === 'number' ? [] : ['time.children']),
];

/** The check of one twin: unknown naming what it lacks, else its T3 and T4 (refuted when one breaches, unknown when one is not checked). */
function twinCheck(f) {
  const lacks = lacksOf(f);
  if (lacks.length > 0) return { rid: f.rid, ...unknown(`lacks ${lacks.join(', ')}`) };
  const [t3, t4] = ['t3', 't4'].map(t => ({ rid: f.rid, ...fromStatus(statusOf(f, t), t.toUpperCase()) }));
  return [t3, t4].find(c => c.status === 'refuted') ?? [t3, t4].find(c => c.status === 'unknown') ?? { rid: f.rid, status: 'holds', note: 'T3 and T4 pass' };
}

const twinText = f => `${f.rid}: T3 ${statusOf(f, 't3') ?? 'missing'}, T4 ${statusOf(f, 't4') ?? 'missing'}, ${launchedOf(f) ?? 'an unknown number of'} subagent(s) launched`;

const SENTENCE = (folder) => `the frozen sentence that the only fixture at the tag is 2.1.310 is contradicted by the tagged folder ${folder}; the row's general rule is applied`;

/** The smoke evidence usable for the subagent half: B-T1 holds on a fixture whose cliVersion is the pinned CLI's. */
const smokeOn = ctx => (ctx.smoke?.ok === true && ctx.smoke.cli === ctx.map.pins.claude ? ctx.smoke : null);

/** What the replacing evidence read, in words: the tag, the folder, both CLI versions, B-T1 under the tagged prices and policy. */
const smokeText = ({ ctx, smoke }) => {
  const folder = path.posix.basename(smoke.fixture);
  const verdict = smoke.ok === true ? smoke.observed : `${smoke.observed} (B-T1 does not hold)`;
  return `tag ${ctx.tag.commit.slice(0, 12)}; fixture folder ${folder}; the pinned CLI ${ctx.map.pins.claude} and the fixture's cliVersion ${smoke.cli}; B-T1 recomputed with the tagged prices and policy: ${verdict}${smoke.ok === true ? `; ${SENTENCE(folder)}` : ''}`;
};

const replacingOf = usable => (usable === null ? null : `the subagent half: the E2.S2 smoke fixture's B-T1 on CLI ${usable.cli} (${usable.fixture}): ${usable.observed}`);

const evidenceText = ctx => (ctx.smoke ? smokeText({ ctx, smoke: ctx.smoke }) : 'no smoke fixture of the pinned CLI at the tag could be read');

/** The row when main holds and no twin launched a subagent: only the smoke fixture can stand in for the subagent half. */
const quietRow = ({ ctx, twins, rule }) => ({ ...base, verdict: 'not exercised', t3Rule: rule, observed: `${twins}; no twin launched a subagent; ${evidenceText(ctx)}`, replacing: replacingOf(smokeOn(ctx)) });

const mainHolds = checks => checks.length > 0 && checks.every(c => c.status === 'holds');
const anyLaunched = ctx => ctx.aa.some(f => launchedOf(f) > 0);

/** G-4. `ctx` is the context of the twins' last attempts. */
export function g4Row(ctx) {
  const checks = ctx.aa.map(twinCheck);
  const main = mainHolds(checks);
  const subHere = main && anyLaunched(ctx);
  const rule = t3Rule({ main, subHere, subSmoke: smokeOn(ctx) !== null });
  const twins = ctx.aa.map(twinText).join('; ');
  const combined = combine(checks);
  return main && !subHere ? quietRow({ ctx, twins, rule }) : { ...base, ...combined, replacing: null, t3Rule: rule, observed: `${twins}; ${combined.observed}` };
}
