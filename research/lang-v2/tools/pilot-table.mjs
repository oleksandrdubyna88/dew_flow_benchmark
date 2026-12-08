// The table of the pilot's GO decision: every row of `pilot-rules.json` in the file's order (F3.S2, PR 7). v1's rows come from `pilot-rows.mjs`, the rows the file states alone from `pilot-rows-own.mjs`, G-14 from the free rehearsal series and G-17
// from the registry. A session a row asks about that the series lacks makes the row `not exercised` (never a hold).
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { g14Facts, g14Row, qualifies, rehearsalCandidates } from './pilot-g14.mjs';
import { exploreRoot } from '../../../spikes/lang-explore/lib/paths.mjs';
import { g17Problems, gatedFromTaskRepo, packageRuns } from './pilot-g17.mjs';
import { fingerprintsOf, linkProblem } from './reads.mjs';
import { pilotEntries, samplersOf, sessionReadPaths, shapeProblems } from './session-facts.mjs';
import { v1Rows, withMissing } from './pilot-rows.mjs';
import { g12Row, g16Row, g18Row, pilotFigures } from './pilot-rows-own.mjs';
import { g19Row } from './pilot-g19.mjs';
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

/** The sentence refusing a link among the files G-14 and G-17 read (the rehearsal series' map and records, the private package records), or null. */
function linkedReads({ facts, runs, home }) {
  const records = runs.rels.map(rel => path.relative(exploreRoot(home), path.join(home, rel)));
  return (facts === null ? null : linkProblem({ root: facts.dir, rels: facts.reads })) ?? linkProblem({ root: exploreRoot(home), rels: records });
}

/** The rows the registry and the rehearsal give. */
async function registryRows({ series, loaded, data, rehearsal, options }) {
  const facts = rehearsalOf({ series, harness: data.manifest.identities.harness, rehearsal });
  if (!facts.ok) return facts;
  const runs = packageRuns({ home: options.home, packages: data.reg.packages });
  const linked = linkedReads({ facts: facts.value, runs, home: options.home });
  if (linked !== null) return fail(linked);
  const gated = options.gated ?? (reg => gatedFromTaskRepo({ reg, taskRepo: loaded.inputs?.taskRepo?.root, explore: data.explore }));
  const problems = g17Problems({ reg: { ...data.reg }, records: runs.records, runProblems: runs.problems, gated: await gated(data.reg) });
  return ok({ rows: [g14Row(facts.value), g17Row(problems)], reads: [...rehearsalReads(facts.value), ...fingerprintsOf({ root: options.home, rels: runs.rels }).map(f => ({ ...f, path: `home:${f.path}` }))] });
}

/** What G-14 reads beyond the series and the tag: the rehearsal series' map and records. */
const rehearsalReads = facts => (facts === null ? [] : fingerprintsOf({ root: facts.dir, rels: facts.reads }).map(f => ({ ...f, path: `rehearsal:${f.path}` })));

/** The smoke fixture's B-T1: the seam of a test, or the fixture of the pinned CLI at the tag. */
const smokeOf = ({ reader, data, options }) => (options.smoke === undefined ? smokeAtTag({ reader, root: options.repo, explore: data.explore }) : options.smoke(data));

/** What the smoke verdict read: the fixture and the price file (the tag's bytes, shown equal by `treeProblem`) and the policy, which is amendable and read in force. */
const smokeReads = ({ smoke, repo }) => (smoke === null ? [] : [
  ...fingerprintsOf({ root: repo, rels: smoke.readRels ?? [] }).map(f => ({ ...f, path: `tag:${f.path}` })),
  ...fingerprintsOf({ root: repo, rels: smoke.inForceRels ?? [] }).map(f => ({ ...f, path: `checkout:${f.path}` })),
]);

/** What the series' sessions are read from: `{ problem }` for a link among a session's files or a malformed sampler line, else `{ samplers }` (each pair's file read once). */
function seriesInputs({ series, loaded, readSampler }) {
  const entries = pilotEntries(loaded.map, loaded.state.pilot?.aa ?? null);
  const read = [...entries.twinAttempts, ...entries.pilotAttempts, ...entries.recordedAttempts].map(entry => sessionReadPaths({ series, entry }));
  const linked = linkProblem({ root: series, rels: read.flatMap(r => [...r.files, ...r.folders]) });
  if (linked !== null) return { problem: linked };
  const samplers = samplersOf({ series, entries, read: readSampler });
  return samplers.problem === null ? { samplers } : { problem: samplers.problem };
}

/** The sentence for a record whose shape a rule cannot read (a malformed stored file), or null. */
function malformedRecords(contexts) {
  const shape = shapeProblems([...contexts.every.aa, ...contexts.every.pilot, ...contexts.recorded]);
  return shape.length === 0 ? null : `a stored file is malformed, so a row cannot be read: ${shape.join('; ')}`;
}

/** The rows in the rules file's order: `ok({ rows, figures, contexts, caps })` | `fail`. */
export async function pilotTable({ series, loaded, prepared, options }) {
  const caps = capsInForce({ lines: prepared.lines, explore: prepared.data.explore });
  const inputs = seriesInputs({ series, loaded, readSampler: options.readSampler });
  const problem = caps.problem ?? inputs.problem;
  return problem === undefined ? buildTable({ series, loaded, prepared, options, caps, samplers: inputs.samplers }) : fail(problem);
}

/** G-19 (entry 12.2), after the rules file's rows: the A/A's twins (the last attempts) and the recorded twins of the other stack. */
const recordedRow = ({ contexts, aa }) => g19Row({ aa: contexts.last.aa, recorded: contexts.recorded, stacks: { aa: aa?.stack ?? 'the A/A\'s stack', recorded: otherStackOf(aa) } });
const otherStackOf = aa => (aa?.stack === 'node' ? 'csharp' : 'node');

async function buildTable({ series, loaded, prepared, options, caps, samplers }) {
  const { reader, rules, data, lines } = prepared;
  const smoke = await smokeOf({ reader, data, options });
  const contexts = pilotContexts({ series, loaded, tagData: data, amendments: lines, smoke, tag: { name: reader.tag, commit: reader.commit }, samplers });
  const malformed = malformedRecords(contexts);
  if (malformed !== null) return fail(malformed);
  const figures = pilotFigures({ ctx: contexts.last, state: loaded.state, stallMs: caps.stallMs });
  const own = await registryRows({ series, loaded: { ...loaded, inputs: contexts.last.inputs }, data, rehearsal: options.rehearsal, options });
  if (!own.ok) return own;
  const byId = new Map([...v1Rows({ rules, contexts }), withMissing(g12Row(contexts.every), contexts.missing.six), g16Row(contexts.last), withMissing(g18Row({ ctx: contexts.last, figures }), contexts.missing.six), ...own.value.rows].map(row => [row.id, row]));
  const rows = [...rules.rules.rows.map(r => byId.get(r.id)), recordedRow({ contexts, aa: loaded.state.pilot?.aa })];
  return ok({ rows, figures, contexts, caps, reads: [...own.value.reads, ...smokeReads({ smoke, repo: options.repo })] });
}
