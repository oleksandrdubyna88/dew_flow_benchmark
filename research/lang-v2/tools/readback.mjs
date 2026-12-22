#!/usr/bin/env node
// `node research/lang-v2/tools/readback.mjs --series <dir> --pair <slot> [--amendments <file>]` (F3.S2, PR 7): the read-back of a pair (measurement rule 1 for Stage 1, `pilot-rules.json` section `readback`). It reads what the frozen harness stored for
// both sessions of the slot (the last attempt of each stack) and prints each field the rules file names beside the registered value, with a mark where they differ; it writes the same as
//   <series>/derived/readback-<slot>-<utc>.json
// It refuses a slot that is not scored, and a stored field it needs and does not find (naming it: never a blank). For a read-back slot of the schedule it ends by naming the dated lines the schedule's gate still waits for. It decides nothing: an Opus
// judge reads the print and writes one dated by-hand line per session, `YYYY-MM-DD | G-1 | holds|refuted | <rid> | <evidence path> | <who>`. Exit 0 printed, 4 a refusal.
import { realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXIT } from '../../../spikes/minigit-bench/lib/bare-exit.mjs';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { REPO } from '../../../spikes/lang-explore/lib/paths.mjs';
import { readStageAmendments, readbackLinesOf } from '../../../spikes/lang-explore/lib/stage-amendments.mjs';
import { PREREG_DIR } from '../../../spikes/lang-explore/lib/stage-lists.mjs';
import { isRehearsal } from '../../../spikes/lang-explore/lib/series.mjs';
import { DATA_SLOTS, slotsOf, unreadReadbackSlots } from '../../../spikes/lang-explore/lib/stage-schedule.mjs';
import { loadStageSeries } from '../../../spikes/lang-explore/lib/stage-series.mjs';
import { artefactHead, importsProblem, sha256Of, writeDerived } from './boundary.mjs';
import { RULES_FILE } from './pilot-rules.mjs';
import { fingerprintsOf, linkProblem } from './reads.mjs';
import { FIELDS, compareField } from './readback-fields.mjs';
import { readbackInputs } from './readback-inputs.mjs';
import { loadReadbackRules } from './readback-rules.mjs';
import { readbackSession, sessionFilesOf } from './readback-session.mjs';
import { readbackLines } from './readback-print.mjs';
import { AMENDMENTS_REL, PREREG_TAG, andThen, isMainModule, loggedRethrow, parseFlags, refusalOf } from './tool-common.mjs';
import { absentSubfields } from './readback-absent.mjs';
import { tagReader } from './tag-read.mjs';

export const TOOL = 'readback';
const STACKS = Object.freeze(['csharp', 'node']);

const refusal = sentence => refusalOf(TOOL, sentence);

/** The slot's number: `ok(n)` | `fail` (1 to 30). */
const slotOf = text => (/^\d+$/.test(String(text)) && Number(text) >= 1 && Number(text) <= DATA_SLOTS ? ok(Number(text)) : fail(`--pair is a slot number from 1 to ${DATA_SLOTS} (got ${JSON.stringify(text)})`));

/** The last attempt of each stack of the slot's data sessions: `ok([entry])` | `fail` for a stack with no session or one that is not scored yet. */
function sessionEntries({ map, slot }) {
  const mine = Object.values(map.sessions ?? {}).filter(s => s.kind === 'data' && s.pair === slot);
  const last = STACKS.map(stack => mine.filter(s => s.stack === stack).toSorted((a, b) => a.attempt - b.attempt).at(-1));
  const absent = STACKS.filter((_, i) => last[i] === undefined);
  if (absent.length > 0) return fail(`slot ${slot} has no session in the run-map for ${absent.join(' and ')}`);
  const open = last.filter(s => s.status !== 'scored');
  return open.length > 0 ? fail(`slot ${slot} is not scored yet: ${open.map(s => `${s.rid} (${s.stack}) is ${s.status}`).join(', ')}; the read-back is done on a scored slot, never before`) : ok(last);
}

const revealedSeed = ({ state, repo }) => { const text = readSeedFile(path.join(repo, PREREG_DIR, 'seed.txt')); return text !== null && sha256Of(text) === state.seedSha256 ? ok(text) : fail('the seed is not revealed (inputs/prereg/seed.txt does not hash to the series\' seedSha256): whether the slot is a read-back slot is not known'); };

const rehearsalSeed = state => (state.rehearsalSeed === undefined ? fail('the rehearsal series holds no rehearsalSeed') : ok(state.rehearsalSeed));

/** The seed the schedule's slots come from: a rehearsal's own, or the revealed seed that hashes to the series' `seedSha256`. `ok(seed)` | `fail`. */
const seedOf = ({ state, repo, series }) => (isRehearsal(series) ? rehearsalSeed(state) : revealedSeed({ state, repo }));

const readSeedFile = file => { const r = readStageAmendments(file); return r.ok && r.value !== '' ? r.value.trim() : null; };

/** The lines the schedule's gate still waits for in this slot: `{ readbackSlot, awaiting: [rid] }`. A rehearsal has no judge: its lines count as read (the harness's own rule). */
function gateOf({ slots, slot, map, text, rehearsal }) {
  const row = slots[slot - 1];
  if (!row.readback) return { readbackSlot: false, awaiting: [] };
  const unread = unreadReadbackSlots({ map, slots, readbackLines: readbackLinesOf(text) }).find(r => r.slot === slot);
  return { readbackSlot: true, awaiting: rehearsal ? [] : (unread?.rids ?? []) };
}

/** The dated lines' text, once the tool's harness imports are the blobs of the base the text names (the tag, or the commit the newest dated harness line accepted: `importsProblem`). -> `ok(text)` | `fail`. */
async function checkedText({ repo, root, tag, amendments, harnessFiles }) {
  const text = readStageAmendments(amendments ?? path.join(repo, AMENDMENTS_REL));
  if (!text.ok) return text;
  const bad = await importsProblem({ tool: TOOL, root, repo, tag, text: text.value, ...(harnessFiles === undefined ? {} : { files: harnessFiles }) });
  return bad === null ? text : fail(bad);
}

/** What the tool needs before it reads the series: `ok({ reader, rules, inputs, text })` | `fail`. */
async function prepare({ repo, root, tag, amendments, harnessFiles, rulesSha256 }) {
  const reader = await tagReader({ repo, tag });
  if (!reader.ok) return reader;
  const text = await checkedText({ repo, root, tag, amendments, harnessFiles });
  if (!text.ok) return text;
  const [rules, inputs] = [await loadReadbackRules(reader.value, rulesSha256), await readbackInputs(reader.value, repo)];
  const first = [rules, inputs].find(r => !r.ok);
  return first ?? ok({ reader: reader.value, rules: rules.value, inputs: inputs.value, text: text.value });
}

/** The comparison of one session: `{ rid, stack, attempt, fields }`. */
const compared = ({ session, partner, inputs, home, series }) => ({ rid: session.rid, stack: session.stack, attempt: session.entry.attempt, fields: FIELDS.map(spec => compareField({ spec, context: { session, partner, inputs, home, series } })) });

const lackingSentence = ({ slot, sessions }) => `slot ${slot}: ${sessions.filter(s => s.lacking.length > 0).map(s => `${s.rid} (${s.stack}) lacks: ${s.lacking.join('; ')}`).join('; ')}: the read-back never shows a blank, so it refuses until the harness has stored them`;

const stamp = date => date.toISOString().replace(/\.\d+Z$/, 'Z').replaceAll(/[-:]/g, '');

/** The artefact: the boundary's head, then the comparison. */
function reportOf({ head, loaded, slot, row, sessions, gate, date }) {
  return { ...head, schema: 'readback/1', computedAt: date.toISOString(), series: loaded.map.seriesId, slot, round: row.round, task: row.task, readbackSlot: gate.readbackSlot, awaiting: gate.awaiting, sessions };
}

function readsOf({ series, entries, prepared }) {
  const own = fingerprintsOf({ root: series, rels: ['explore-series.json', 'inputs.json', 'run-map.json', ...entries.flatMap(e => sessionFilesOf(e.rid)), 'readback'] }).map(f => ({ ...f, path: `series:${f.path}` }));
  return [...prepared.inputs.tagReads, { path: 'amendments', sha256: sha256Of(prepared.text) }, ...own];
}

/** The series' real path (a relative or linked name is compared as what it is, so the session's own binds are never strays): `ok(path)` | `fail`. */
function realSeries(series) {
  try { return ok(realpathSync(series)); } catch (e) { return fail(`${series} is not a folder that exists (${e.code ?? e.message})`); }
}

/** The files the read-back reads in the series' own folder, which must not be, or lie behind, a link. */
const TOP_FILES = Object.freeze(['explore-series.json', 'inputs.json', 'run-map.json', 'readback']);

/** The series, the slot and what the tool needs, in order, each refusal as it comes: `ok({ slot, series, prepared, loaded, entries })` | `fail`. */
function resolve({ series, pair, repo, tag, options }) {
  return andThen(realSeries(series), real => andThen(linkChecked(real), () => resolveIn({ series: real, pair, repo, tag, options })));
}

const linkChecked = series => { const linked = linkProblem({ root: series, rels: TOP_FILES }); return linked === null ? ok(series) : fail(linked); };

function resolveIn({ series, pair, repo, tag, options }) {
  return andThen(slotOf(pair), slot => andThen(prepare({ repo, root: options.root, tag, amendments: options.amendments, harnessFiles: options.harnessFiles, rulesSha256: options.rulesSha256 }), prepared => andThen(loadStageSeries(series), loaded => andThen(sessionEntries({ map: loaded.map, slot }), entries => ok({ slot, series, prepared, loaded, entries })))));
}

/** The read-back of one slot. `options`: `repo`, `tag`, `home`, `amendments`, `now`, and the seam of a test (`harnessFiles`). -> `{ exit, lines }`. */
export const readback = args => loggedRethrow(TOOL, () => readIn(args), args.log);

async function readIn({ series, pair, ...options }) {
  const { repo = REPO, tag = PREREG_TAG, home = os.homedir(), now = () => new Date() } = options;
  const found = await resolve({ series, pair, repo, tag, options });
  return found.ok ? finish({ ...found.value, options: { repo, home, now } }) : refusal(found.reason);
}

/** The sessions of the slot as stored, with what each lacks: the stored fields, the files, and then every sub-field the comparison reads. */
function readSessions({ series, entries, slot, inputs, repo }) {
  const sessions = entries.map(entry => readbackSession({ series, entry, slot }));
  const linked = linkProblem({ root: series, rels: entries.flatMap(e => sessionFilesOf(e.rid)) });
  return sessions.map(s => (s.lacking.length > 0 || linked !== null ? { ...s, lacking: [...s.lacking, ...(linked === null ? [] : [linked])] } : { ...s, lacking: absentSubfields({ session: s, inputs }) }));
}

function finish({ series, slot, loaded, entries, prepared, options }) {
  const sessions = readSessions({ series, entries, slot, inputs: prepared.inputs, repo: options.repo });
  if (sessions.some(s => s.lacking.length > 0)) return refusal(lackingSentence({ slot, sessions }));
  const seed = seedOf({ state: loaded.state, repo: options.repo, series });
  if (!seed.ok) return refusal(seed.reason);
  const slots = slotsOf({ seed: seed.value });
  const gate = gateOf({ slots, slot, map: loaded.map, text: prepared.text, rehearsal: isRehearsal(series) });
  const done = sessions.map((session, i) => compared({ session, partner: sessions[1 - i], inputs: prepared.inputs, home: options.home, series }));
  const date = options.now();
  const head = artefactHead({ tool: TOOL, tag: prepared.reader.tag, tagCommit: prepared.reader.commit, rules: { file: RULES_FILE, sha256: sha256Of(prepared.rules.bytes) }, reads: readsOf({ series, entries, prepared }) });
  const report = reportOf({ head, loaded, slot, row: slots[slot - 1], sessions: done, gate, date });
  const written = writeDerived({ series, rel: `derived/readback-${slot}-${stamp(date)}.json`, text: `${JSON.stringify(report, null, 2)}\n`, once: true });
  const lines = readbackLines({ report, written });
  return written.ok ? { exit: EXIT.done, lines } : { exit: EXIT.config, lines: [...lines, `readback refuses: ${written.reason}`] };
}

// ---- the command ------------------------------------------------------------------------------------------------------------

const FLAGS = Object.freeze({ '--series': 'series', '--pair': 'pair', '--amendments': 'amendments' });

/** The flags: `ok({ series, pair, amendments })` | `fail`. */
export const parseArgs = argv => parseFlags({ argv, flags: FLAGS, required: ['series', 'pair'] });

async function main(argv) {
  const args = parseArgs(argv);
  const result = args.ok ? await readback(args.value) : refusal(args.reason);
  process.stdout.write(`${result.lines.join('\n')}\n`);
  process.exitCode = result.exit;
}

if (isMainModule(import.meta.url)) await main(process.argv.slice(2));
