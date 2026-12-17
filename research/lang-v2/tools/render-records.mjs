// The record blocks of the report (F3.S3, PR 13, item 6): the identities, the pilot's table with the twin spread, the amendments, the prediction beside the observation, the memory causes, the culture and `run.sh` block, every attempt, the quiet flags, the five
// spend lines, the voids replayed with the current scan, the adjudication's counts, and the exploratory controls. Every cell is from the data file. Pure.
import { harnessCounts } from './render-adjudication.mjs';
import { g18Words, scopeWords } from './render-present.mjs';
import { DASH, STACK_LABEL, table, usd } from './render-format.mjs';
import { twinSummary } from './render-twin.mjs';

const lines = list => list.map(l => `> ${l}`.trimEnd()).join('\n');
const dash = x => (x === null || x === undefined || x === '' ? DASH : String(x));

/** The identities: the registered manifest's, then what the sessions say of the harness, the CLI and the model, the dates and each tool's version (the blob ids of its files). */
export function identities(data) {
  const own = [['series', data.series.id], ['date of the last ledger line', data.series.date], ['pre-registration tag', data.series.state.preregTag], ['pre-registration commit', dash(data.series.state.preregCommit)],
    ['harness identity (sessions)', data.series.harnessIdentities.join(', ')], ['CLI version (sessions)', data.series.cliVersions.join(', ')], ['model ids (sessions)', [...new Set(data.sessions.map(s => s.model).filter(Boolean))].sort().join(', ')]];
  const registered = Object.entries(data.identities).map(([name, value]) => [name, dash(typeof value === 'string' ? value : JSON.stringify(value))]);
  const tools = Object.entries(data.head.tool.files).map(([file, blob]) => [`tool file ${file}`, dash(blob)]);
  return table(['Identity', 'Value'], [...own, ...registered, [`tool ${data.head.tool.name}`, `tag ${data.head.tag.name} at ${data.head.tag.commit}`], ...tools]);
}

/** The words after the verdict when some rows rest on a dated plan entry (a later reading than the tag's text), the rows in the table's order with their entry; nothing when no row does. */
function datedReadings(rows) {
  const dated = rows.filter(r => r.readUnder !== null);
  return dated.length === 0 ? '' : `; rows read under a dated entry: ${dated.map(r => `${r.id} (${r.readUnder})`).join(', ')}`;
}

/** The observed text of a row: row G-18's from the fields the extraction read (its figures rounded as the others are), a string as it is, any other value as JSON. */
const observedOf = ({ row, g18 }) => (row.id === 'G-18' && g18 !== null ? g18Words(g18) : typeof row.observed === 'string' ? row.observed : JSON.stringify(row.observed));

/** The pilot's table: each rule's row and verdict, then the twin spread the table recorded (G-9, and G-19 when it was run). */
export function pilot(data) {
  const p = data.pilot;
  const rows = p.rows.map(r => [r.id, dash(r.title), dash(r.verdict), dash(observedOf({ row: r, g18: p.g18 }))]);
  return `The GO table is the immutable copy named \`verdicts:${p.verdictsSha12}\` (computed ${p.computedAt}, verdict ${p.verdict}${datedReadings(p.rows)}).\n\n${table(['Rule', 'Title', 'Verdict', 'Observed'], rows)}\n\n${twinSummary(data)}`;
}

/** The rows of the registered amendments, each kind by the word the file's own line form uses: the owner's go, the caps, the pilot's GO, a by-hand verdict (`G-<n> holds|refuted|explained`, G-1 being the read-back's) and an instrument line. */
const amendmentRows = a => [
  ...a.ownerGo.map(l => [l.date, 'owner-go', scopeWords(l.scope), l.words]), ...a.caps.map(l => [l.date, 'caps', `wall ${l.wallMs} ms, stall ${l.stallMs} ms`, l.reason]),
  ...a.pilotGo.map(l => [l.date, 'pilot GO', `verdicts:${l.verdicts12}`, l.who]), ...a.byHand.map(l => [l.date, `${l.g} ${l.verdict}`, l.rid, l.who]),
  ...a.instrument.map(l => [l.date, 'instrument', `harness:${l.identity}`, l.reason]), ...a.inputs.map(l => [l.date, 'instrument', `input:${l.file}:${l.hash12}`, l.reason]),
];

/** The registered amendments' own lines, the by-hand verdicts and the instrument lines (an accepted harness identity changes the instrument; the contract allows it only before the first data session). */
export function amendments(data) {
  const a = data.amendments;
  const none = a.instrument.length + a.inputs.length === 0 ? '\n\nNo instrument line is registered: the harness identity is the pre-registration\'s.' : '';
  return `The amendments file hashes to ${a.sha256}.\n\n${table(['Date', 'Kind', 'Scope or subject', 'Words'], amendmentRows(a))}${none}${a.malformed.length > 0 ? `\n\nLines not counted: ${a.malformed.join('; ')}` : ''}`;
}

/** The culture and `run.sh` block: per stack the sessions that held, with every exception by rid. */
export function culture(data) {
  const row = (name, stack, c) => [name, STACK_LABEL[stack], `${c.holding} of ${c.sessions}`, c.exceptions.length === 0 ? 'none' : c.exceptions.join(', ')];
  const rows = Object.entries(data.culture.perStack).map(([s, c]) => row(`both boxes at ${data.culture.locale}`, s, c));
  const sh = Object.entries(data.runSh.perStack).map(([s, c]) => row('scored run.sh was the frozen file', s, c));
  return table(['Fact', 'Stack', 'Held', 'Exceptions'], [...rows, ...sh]);
}

/** The flags of a session, each once: the record's flags and the run's flags overlap (a run flag is also on the record). */
const flagsOf = s => [...new Set([...s.flags, ...s.runFlags])];
const flagsText = s => (flagsOf(s).length === 0 ? DASH : flagsOf(s).join('; '));

/** Every attempt of the data kind, voids and re-runs included. */
export function attempts(data) {
  const rows = data.sessions.map(s => [s.rid, s.slot, s.round, s.task, STACK_LABEL[s.stack], s.attempt, s.label, s.class, dash(s.verdict), s.data ? (s.revised?.verdict ?? '—') : '—', usd(s.metrics['cost.headlineUsd']?.value?.usd ?? null, 2), flagsText(s)]);
  return table(['Session', 'Slot', 'Round', 'Task', 'Stack', 'Attempt', 'Label', 'Class', 'Verdict', 'Revised verdict', 'Cost', 'Flags'], rows);
}

const byRid = (a, b) => (a.rid < b.rid ? -1 : Number(a.rid > b.rid));

/**
 * The flags of a pair, each with the session it belongs to (a flag two sessions carry is shown for both: no merging of identical strings across sessions), then the flags the pair record alone holds as `pair record: <flag>`. A session's own flags are its record's and its run's, each once
 * (the record's flags and the run's flags overlap, and a session can carry a flag the pair record lacks).
 */
function pairFlagEntries({ data, pair }) {
  const sessions = data.sessions.filter(s => s.slot === pair.slot).toSorted(byRid);
  const carried = new Set(sessions.flatMap(flagsOf));
  return [...sessions.flatMap(s => flagsOf(s).map(flag => `${s.rid}: ${flag}`)), ...pair.flags.filter(flag => !carried.has(flag)).map(flag => `pair record: ${flag}`)];
}

/** The quiet flags: each pair's, each flag with its session, and each session's own flags and run flags with its label; every column has a header. */
export function quiet(data) {
  const pairs = data.pairs.map(p => [`pair ${p.slot}`, p.task, pairFlagEntries({ data, pair: p }).join('; ') || 'none', p.unpaired ? 'unpaired' : 'paired']);
  const own = data.sessions.filter(s => flagsOf(s).length > 0).map(s => [s.rid, s.task, flagsText(s), s.label]);
  return `${table(['Pair', 'Task', 'Flags (each with its session)', 'State'], pairs)}\n\n${own.length === 0 ? 'No session carries a flag of its own.' : table(['Session', 'Task', 'Flags', 'Label'], own)}`;
}

/** The adjudication's counts and the files it names by their sha256 (the evidence stays in the private folder). */
export function adjudication(data) {
  const c = data.adjudication.counts.revised;
  const rows = [['sessions with a revised row', c.rows], ['rejected, accepted on revision', c.rejectedToAccepted], ['accepted, rejected on revision', c.acceptedToRejected], ['packets', c.packets], ['sessions whose build failed', c.buildFailed],
    ['sessions with a harness case', c.harnessSessions.length], ['sessions where the harness case was pivotal', c.harnessPivotalSessions.length]];
  const lists = `Harness cases: ${c.harnessSessions.join(', ') || 'none'}. Pivotal: ${c.harnessPivotalSessions.join(', ') || 'none'}.`;
  return `${table(['Count', 'Value'], rows)}\n\n${lists}\n\n${harnessCounts(data.adjudication.counts)}\n\nThe revised file hashes to ${data.adjudication.revisedSha256}; the summary file to ${data.adjudication.summarySha256}.`;
}

/** The exploratory controls, by file and sha256. */
export function controls(data) {
  return table(['File', 'sha256'], data.controls.map(c => [c.file, c.sha256]));
}
