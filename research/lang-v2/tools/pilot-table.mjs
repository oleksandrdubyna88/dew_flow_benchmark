// The table of the pilot's GO decision: every row of `pilot-rules.json` in the file's order (F3.S2, PR 7). v1's rows come from `pilot-rows.mjs`, the rows the file states alone from `pilot-rows-own.mjs`, G-14 from the free rehearsal series and G-17
// from the registry. A session a row asks about that the series lacks makes the row `not exercised` (never a hold).
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { g14Facts, g14Row, qualifies, rehearsalCandidates } from './pilot-g14.mjs';
import { g17Problems, gatedFromTaskRepo, packageRecordRels, packageRecords } from './pilot-g17.mjs';
import { fingerprintsOf } from './reads.mjs';
import { v1Rows, withMissing } from './pilot-rows.mjs';
import { g12Row, g16Row, g18Row, pilotFigures } from './pilot-rows-own.mjs';
import { smokeAtTag } from './smoke-at-tag.mjs';
import { pilotContexts } from './pilot-context.mjs';
import { capsOf } from '../../../spikes/lang-explore/lib/stage-amendments.mjs';

/** The stall and the wall in force: the registered ones, or the one dated `caps` line's. -> `{ wallMs, stallMs }` or `{ problem }` (two `caps` lines: the file leaves open which is in force). */
export function capsInForce({ lines, explore }) {
  const caps = capsOf(lines);
  if (caps?.problem !== undefined) return { problem: caps.problem };
  return { wallMs: caps?.wallMs ?? explore.caps.wallMs, stallMs: caps?.stallMs ?? explore.caps.stallMs };
}

const g17Base = { id: 'G-17', title: 'the twelve references, every witness caught, the frozen specs', stopIfRefuted: false, replacing: null };

const g17Row = problems => (problems.length === 0
  ? { ...g17Base, verdict: 'holds', observed: 'twelve references registered at the one value, every witness of every package caught, the frozen specs equal to the gated ones' }
  : { ...g17Base, verdict: 'refuted', observed: problems.join('; ') });

/** G-14's facts over the rehearsal series: `ok(facts | null)` | `fail` when more than one qualifies. */
function rehearsalOf({ series, harness, rehearsal }) {
  const found = rehearsal === undefined ? rehearsalCandidates({ parent: path.dirname(series), harness }) : [rehearsal].filter(dir => qualifies({ dir, harness }));
  if (found.length > 1) return fail(`${found.length} rehearsal series qualify for G-14 (${found.map(d => path.basename(d)).join(', ')}): name the one with --rehearsal; the registered rules do not choose`);
  return ok(found.length === 0 ? null : g14Facts({ dir: found[0], harness }));
}

/** The six rows the registry and the rehearsal give. */
async function registryRows({ series, loaded, data, rehearsal, options }) {
  const facts = rehearsalOf({ series, harness: data.manifest.identities.harness, rehearsal });
  if (!facts.ok) return facts;
  const gated = options.gated ?? (reg => gatedFromTaskRepo({ reg, taskRepo: loaded.inputs?.taskRepo?.root, explore: data.explore }));
  const problems = g17Problems({ reg: { ...data.reg }, records: options.records ?? packageRecords(options.home), gated: await gated(data.reg) });
  return ok({ rows: [g14Row(facts.value), g17Row(problems)], reads: [...rehearsalReads(facts.value), ...homeReads(options.home)] });
}

/** What G-14 and G-17 read beyond the series and the tag: the rehearsal series' map and records, and the private package records (fingerprinted by their path from the home). */
const rehearsalReads = facts => (facts === null ? [] : fingerprintsOf({ root: facts.dir, rels: facts.reads }).map(f => ({ ...f, path: `rehearsal:${f.path}` })));
const homeReads = home => fingerprintsOf({ root: home, rels: packageRecordRels(home) }).map(f => ({ ...f, path: `home:${f.path}` }));

/** The smoke fixture's B-T1: the seam of a test, or the fixture of the pinned CLI at the tag. */
const smokeOf = ({ reader, data, options }) => (options.smoke === undefined ? smokeAtTag({ reader, root: options.repo, explore: data.explore }) : options.smoke(data));

/** The fixture, the price file and the policy the smoke verdict read (the tag's bytes, shown equal by `treeProblem`). */
const smokeReads = ({ smoke, repo }) => (smoke === null ? [] : fingerprintsOf({ root: repo, rels: smoke.readRels ?? [] }).map(f => ({ ...f, path: `tag:${f.path}` })));

/** The rows in the rules file's order: `ok({ rows, figures, contexts, caps })` | `fail`. */
export async function pilotTable({ series, loaded, prepared, options }) {
  const { reader, rules, data, lines } = prepared;
  const caps = capsInForce({ lines, explore: data.explore });
  if (caps.problem !== undefined) return fail(caps.problem);
  const smoke = await smokeOf({ reader, data, options });
  const contexts = pilotContexts({ series, loaded, tagData: data, amendments: lines, smoke });
  const figures = pilotFigures({ ctx: contexts.last, state: loaded.state, stallMs: caps.stallMs });
  const own = await registryRows({ series, loaded: { ...loaded, inputs: contexts.last.inputs }, data, rehearsal: options.rehearsal, options });
  if (!own.ok) return own;
  const byId = new Map([...v1Rows({ rules, contexts }), withMissing(g12Row(contexts.every), contexts.missing.six), g16Row(contexts.last), withMissing(g18Row({ ctx: contexts.last, figures }), contexts.missing.six), ...own.value.rows].map(row => [row.id, row]));
  return ok({ rows: rules.rules.rows.map(r => byId.get(r.id)), figures, contexts, caps, reads: [...own.value.reads, ...smokeReads({ smoke, repo: options.repo })] });
}
