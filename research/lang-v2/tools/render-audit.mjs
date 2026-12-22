// The record blocks that show a set of figures twice or a count of sessions (F3.S3, fix/lang-v2-report-figures-contract): the memory causes over all the pairs and without the flagged pairs with the evidence threshold of D56 (the pre-registration's section 10, lines 495-499),
// the spend lines with the sessions each holds (section 6, and an `other` line only when a session is on it) and the voids replayed with the current scan (the parent plan: every void is replayed and the record says which were the scan's). Every cell is from the data file. Pure.
import { COUNT_KEYS } from './record-constants.mjs';
import { costBasis } from './render-cost-basis.mjs';
import { DASH, STACK_LABEL, SETS, noun, setCaption, table, usd } from './render-format.mjs';

/** The memory causes per task, stack and arm, and the two flags (counts over the completed passes; a cell with no completed pass shows a dash, never a zero). */
function memoryTable(memory) {
  const cell = c => (c.counts === null ? COUNT_KEYS.map(() => DASH) : COUNT_KEYS.map(key => c.counts[key]));
  const rows = Object.entries(memory).flatMap(([task, stacks]) => Object.entries(stacks).flatMap(([stack, arms]) => Object.entries(arms).map(([arm, c]) => [task, STACK_LABEL[stack], arm, c.sessions - c.withoutPasses, ...cell(c)])));
  return table(['Task', 'Stack', 'Arm', 'Sessions counted', 'Kernel kills', '.NET aborts', 'V8 aborts', 'Unattributed', 'abortBelowEvidence', 'childAbortLine'], rows);
}

/** The sentence of the evidence threshold (D56), with the number the registered contract names. */
const thresholdSentence = e => `A runtime's own abort counts as the cause of a memory limit only when \`memory.peak\` is at least ${e.thresholdPercent} % of \`memory.max\` (the evidence threshold of D56, as the registered ${e.source} states it); below it the case carries the flag \`abortBelowEvidence\`.`;

/** The memory causes over each set, and the evidence threshold they are counted under. */
export function memory(data) {
  const memoryOf = { all: data.memory, withoutFlagged: data.memoryWithoutFlagged };
  const tables = SETS.map(([set]) => `${setCaption({ data, set })}\n\n${memoryTable(memoryOf[set])}`).join('\n\n');
  return `${tables}\n\n${thresholdSentence(data.memoryEvidence)}`;
}

/** The count of the registered lines, in words (the report types no number). */
const NUMBER_WORDS = Object.freeze(['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']);

/** What the `other` line holds, from its sessions: the recorded A/A of the other stack, under the plan entry the data records for it, when every one is such a twin; else sessions that no registered line names. */
function otherWords({ sessions, recordedTwins, entry }) {
  if (!sessions.every(rid => recordedTwins.includes(rid))) return 'sessions no registered line names';
  return `${entry === null ? '' : `under plan entry ${entry} `}for the recorded A/A of the other stack`;
}

/** The `other` line's own words: `an \`other\` line` and what it holds, with `for` before a description that does not start with it. */
const otherClause = ({ sessions, recordedTwins, entry }) => {
  const words = otherWords({ sessions, recordedTwins, entry });
  return `an \`other\` line ${words.startsWith('sessions') ? `for ${words}` : words}`;
};

/** The sentence over the table: the contract's spend lines, and, only when a session is on the `other` line, that line and what it holds. */
function spendSentence({ names, data }) {
  const { sessions, recordedTwins, otherEntry } = data.spend;
  const registered = `The spend is shown on the contract's ${NUMBER_WORDS[names.length] ?? names.length} spend lines: ${names.join(', ')}`;
  return sessions.other.length === 0 ? `${registered}.` : `${registered}, and ${otherClause({ sessions: sessions.other, recordedTwins, entry: otherEntry })}, so that the lines add up to the ledger.`;
}

/** The registered spend lines, the sessions each holds, the spend and the spend without the flagged pairs, an `other` line only when a session is on it, and what the ledger holds. */
export function spend(data) {
  const { lines, sessions, withoutFlagged: without } = data.spend;
  const names = Object.keys(lines);
  const rows = names.map(name => [name, sessions[name].length, usd(lines[name], 4), usd(without.lines[name], 4)]);
  const other = sessions.other.length === 0 ? [] : [['other', sessions.other.length, usd(data.spend.other, 4), usd(without.other, 4)]];
  const tail = [['ledger total', DASH, usd(data.spend.ledgerTotal, 4), usd(without.ledgerTotal, 4)]];
  return `${spendSentence({ names, data })}\n\n${table(['Line', 'Sessions', 'Spend', 'Spend without the flagged pairs'], [...rows, ...other, ...tail])}\n\n${costBasis(data)}`;
}

/** What the scan did with the voids: all read again, or some with no stream not replayed (their hits are not known, which is not zero). */
function scanSentence(voids) {
  const missed = voids.filter(v => !v.replayed).length;
  if (missed === 0) return 'The scan read each of them again, and the table gives its hits now.';
  return `The scan read ${voids.length - missed} of them again; ${missed} had no stream and was not replayed, so its hits are not known.`;
}

/** The sentence that says what the run-map holds of voids: none; some, none of them recorded `void: contaminated`; or some of them recorded so. */
function voidSentence(voids) {
  const contaminated = voids.filter(v => v.contaminated).length;
  if (voids.length === 0) return 'The run-map holds no void, so there is no void to replay.';
  if (contaminated === 0) return `The run-map holds ${noun(voids.length, 'void')}; none of them is \`void: contaminated\`. ${scanSentence(voids)}`;
  return `${contaminated} of the ${noun(voids.length, 'void')} the run-map holds ${contaminated === 1 ? 'is' : 'are'} \`void: contaminated\`. ${scanSentence(voids)}`;
}

/** The hits of a void now; a void with no stream was not replayed, and its hits are not known. */
const hitsOf = v => (v.replayed ? [v.high, v.low] : ['not replayed (no stream)', DASH]);
const voidRow = v => [v.rid, STACK_LABEL[v.stack], v.recordedClass, v.contaminated ? 'yes' : 'no', ...hitsOf(v)];

/** The voids replayed with the current scan, and the sessions with a high hit that the run-map did not record as a void (the scan's own finds). */
export function replay(data) {
  const r = data.replay;
  const rows = r.voids.map(voidRow);
  const found = r.foundByTheScan.length === 0 ? 'The scan finds no other session with a high hit.' : `The scan alone finds a high hit in: ${r.foundByTheScan.map(f => f.rid).join(', ')}.`;
  const scan = Object.entries(r.scan).map(([f, h]) => `${f} ${h}`).join(', ');
  const listing = rows.length === 0 ? '' : `${table(['Session', 'Stack', 'Recorded class', 'Recorded as contaminated', 'High hits now', 'Low hits now'], rows)}\n\n`;
  return `${r.sessionsReplayed} sessions with a stream replayed (every session the run-map holds, not only the voids), ${r.sessionsWithoutStream} without a stream. The scan is identified by ${scan}.\n\n${voidSentence(r.voids)}\n\n${listing}${found}`;
}
