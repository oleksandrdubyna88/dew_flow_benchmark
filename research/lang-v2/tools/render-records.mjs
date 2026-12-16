// The record blocks of the report (F3.S3, PR 13, item 6): the identities, the pilot's table with the twin spread, the amendments, the prediction beside the observation, the memory causes, the culture and `run.sh` block, every attempt, the quiet flags, the five
// spend lines, the voids replayed with the current scan, the adjudication's counts, and the exploratory controls. Every cell is from the data file. Pure.
import { COUNT_KEYS } from './record-constants.mjs';
import { DASH, STACK_LABEL, summaryCells, table, usd } from './render-format.mjs';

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

/** The pilot's table: each rule's row and verdict, then the twin spread. */
export function pilot(data) {
  const p = data.pilot;
  const rows = p.rows.map(r => [r.id, dash(r.title), dash(r.verdict), dash(typeof r.observed === 'string' ? r.observed : JSON.stringify(r.observed))]);
  const spread = p.figures?.twinSpread;
  const tail = spread === undefined || spread === null ? 'The table holds no twin spread.' : `Twin spread: ${JSON.stringify(spread)}`;
  return `The GO table is the immutable copy named \`verdicts:${p.verdictsSha12}\` (computed ${p.computedAt}, verdict ${p.verdict}).\n\n${table(['Rule', 'Title', 'Verdict', 'Observed'], rows)}\n\n${tail}`;
}

/** The registered amendments' own lines and the read-back lines. */
export function amendments(data) {
  const a = data.amendments;
  const rows = [...a.ownerGo.map(l => [l.date, 'owner-go', JSON.stringify(l.scope), l.words]), ...a.caps.map(l => [l.date, 'caps', `wall ${l.wallMs} ms, stall ${l.stallMs} ms`, l.reason]),
    ...a.pilotGo.map(l => [l.date, 'pilot GO', `verdicts:${l.verdicts12}`, l.who]), ...a.readback.map(l => [l.date, 'read-back', l.rid, l.verdict])];
  return `The amendments file hashes to ${a.sha256}.\n\n${table(['Date', 'Kind', 'Scope or subject', 'Words'], rows)}${a.malformed.length > 0 ? `\n\nLines not counted: ${a.malformed.join('; ')}` : ''}`;
}

/** The registered prediction, as written before the series, beside what the series observed (the overall CPC ratio of both readings). */
export function prediction(data) {
  const obs = reading => { const s = data.figures[reading].all.overall.cpc; return summaryCells(s); };
  const rows = [['primary', ...obs('primary')], ['revised', ...obs('revised')]];
  return `${lines(data.prediction.lines)}\n\nObserved, the CPC ratio C# over TS over the six tasks:\n\n${table(['Reading', 'Defined', 'Median', 'Geometric mean', 'C# higher'], rows)}`;
}

/** The memory causes per task, stack and arm, and the two flags (counts over the completed passes; a cell with no completed pass shows a dash, never a zero). */
export function memory(data) {
  const cell = c => (c.counts === null ? COUNT_KEYS.map(() => '—') : COUNT_KEYS.map(key => c.counts[key]));
  const rows = Object.entries(data.memory).flatMap(([task, stacks]) => Object.entries(stacks).flatMap(([stack, arms]) => Object.entries(arms).map(([arm, c]) => [task, STACK_LABEL[stack], arm, c.sessions - c.withoutPasses, ...cell(c)])));
  return table(['Task', 'Stack', 'Arm', 'Sessions counted', 'Kernel kills', '.NET aborts', 'V8 aborts', 'Unattributed', 'abortBelowEvidence', 'childAbortLine'], rows);
}

/** The culture and `run.sh` block: per stack the sessions that held, with every exception by rid. */
export function culture(data) {
  const row = (name, stack, c) => [name, STACK_LABEL[stack], `${c.holding} of ${c.sessions}`, c.exceptions.length === 0 ? 'none' : c.exceptions.join(', ')];
  const rows = Object.entries(data.culture.perStack).map(([s, c]) => row(`both boxes at ${data.culture.locale}`, s, c));
  const sh = Object.entries(data.runSh.perStack).map(([s, c]) => row('scored run.sh was the frozen file', s, c));
  return table(['Fact', 'Stack', 'Held', 'Exceptions'], [...rows, ...sh]);
}

/** Every attempt of the data kind, voids and re-runs included. */
export function attempts(data) {
  const rows = data.sessions.map(s => [s.rid, s.slot, s.round, s.task, STACK_LABEL[s.stack], s.attempt, s.label, s.class, dash(s.verdict), s.data ? (s.revised?.verdict ?? '—') : '—', usd(s.metrics['cost.headlineUsd']?.value?.usd ?? null, 2), s.flags.length]);
  return table(['Session', 'Slot', 'Round', 'Task', 'Stack', 'Attempt', 'Label', 'Class', 'Verdict', 'Revised verdict', 'Cost', 'Flags'], rows);
}

/** The quiet flags: each pair's, and each session's own flags and run flags. */
export function quiet(data) {
  const pairs = data.pairs.map(p => [`pair ${p.slot}`, p.task, p.flags.length === 0 ? 'none' : p.flags.join('; '), p.unpaired ? 'unpaired' : 'paired']);
  const own = data.sessions.filter(s => s.flags.length + s.runFlags.length > 0).map(s => [s.rid, s.task, [...s.flags, ...s.runFlags].join('; '), '']);
  return `${table(['Pair', 'Task', 'Flags', 'State'], pairs)}\n\n${own.length === 0 ? 'No session carries a flag of its own.' : table(['Session', 'Task', 'Flags', ''], own)}`;
}

/** The five spend lines and what the ledger holds. */
export function spend(data) {
  const rows = Object.entries(data.spend.lines).map(([name, usdValue]) => [name, usd(usdValue, 4)]);
  return table(['Line', 'Spend'], [...rows, ['other', usd(data.spend.other, 4)], ['ledger total', usd(data.spend.ledgerTotal, 4)]]);
}

/** The voids replayed with the current scan, and the sessions with a high hit that the run-map did not record as a void. */
export function replay(data) {
  const r = data.replay;
  const rows = r.voids.map(v => [v.rid, STACK_LABEL[v.stack], v.recordedClass, v.high, v.low]);
  const found = r.foundByTheScan.length === 0 ? 'The scan finds no other session with a high hit.' : `The scan alone finds a high hit in: ${r.foundByTheScan.map(f => f.rid).join(', ')}.`;
  return `${r.sessionsReplayed} sessions replayed, ${r.sessionsWithoutStream} without a stream. The scan is identified by ${Object.entries(r.scan).map(([f, h]) => `${f} ${h}`).join(', ')}.\n\n${table(['Session', 'Stack', 'Recorded class', 'High hits now', 'Low hits now'], rows)}\n\n${found}`;
}

/** The adjudication's counts and the files it names by their sha256 (the evidence stays in the private folder). */
export function adjudication(data) {
  const c = data.adjudication.counts.revised;
  const rows = [['sessions with a revised row', c.rows], ['rejected, accepted on revision', c.rejectedToAccepted], ['accepted, rejected on revision', c.acceptedToRejected], ['packets', c.packets], ['sessions whose build failed', c.buildFailed],
    ['sessions with a harness case', c.harnessSessions.length], ['sessions where the harness case was pivotal', c.harnessPivotalSessions.length]];
  const lists = `Harness cases: ${c.harnessSessions.join(', ') || 'none'}. Pivotal: ${c.harnessPivotalSessions.join(', ') || 'none'}.`;
  return `${table(['Count', 'Value'], rows)}\n\n${lists}\n\nThe revised file hashes to ${data.adjudication.revisedSha256}; the summary file to ${data.adjudication.summarySha256}.`;
}

/** The exploratory controls, by file and sha256. */
export function controls(data) {
  return table(['File', 'sha256'], data.controls.map(c => [c.file, c.sha256]));
}
