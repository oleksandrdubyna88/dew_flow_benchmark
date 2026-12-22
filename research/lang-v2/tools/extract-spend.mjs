// The five spend lines of the series, from the ledger and the run-map (F3.S3, fix/lang-v2-report-figures-contract, item 9; the pre-registration's section 6, `analysis-contract.md`, lines 215-220): the lines are the harness's own `spendLines` (imported, never retyped), taken
// charge by charge so the data keeps which sessions each line holds, and once more over the pairs a "without the flagged pairs" line leaves out (C:499). The pilot line is the charges of the sessions of the two pilot pairs and the A/A line those of the two twins (C:217-218,
// G-9's). The two sessions of the recorded A/A of the other stack (plan entry 12.2, G-19) are twins too, but the contract names no line for them, and the run-map holds them as kind `pilot`, so the harness's line would put them with the pilot pairs: they are moved to the `other`
// line (what no registered line names), so that the lines add up to the ledger, and their rids are kept in `recordedTwins` for the report's words. Pure over the run-map and the ledger.
import { isOwnCharge } from '../../../spikes/minigit-bench/lib/ledger.mjs';
import { DATA_KIND, isRecordedTwin } from '../../../spikes/lang-explore/lib/stage-schedule.mjs';
import { SPEND_LINES, spendLines } from '../../../spikes/lang-explore/lib/stage-status.mjs';

const PILOT_LINE = 'pilot';
const OTHER = 'other';

/** The harness's line of one charge: the line that holds it when it is the only charge of the ledger (a charge of 1, so a charge of 0 is told apart too). */
function harnessLine({ map, charge }) {
  const alone = spendLines({ map, ledger: [{ ...charge, usd: 1 }] });
  return SPEND_LINES.find(name => alone.lines[name] > 0) ?? OTHER;
}

/** Is the session of `rid` one of the recorded A/A's twins of the other stack (`aa` is the series' `{ task, stack }` of the A/A)? */
const isTwinOf = ({ map, rid, aa }) => Boolean(aa) && isRecordedTwin(aa)(map.sessions[rid] ?? {});

/** The line a charge belongs to in the report: the harness's, with the recorded A/A's twins on the `other` line (the contract names no line for them). */
function lineOf({ map, charge, aa }) {
  const line = harnessLine({ map, charge });
  return line === PILOT_LINE && isTwinOf({ map, rid: charge.rid, aa }) ? OTHER : line;
}

/** The charges that fall on a data slot a "without the flagged pairs" line leaves out. */
const inFlaggedSlot = ({ map, rid, flagged }) => map.sessions[rid]?.kind === DATA_KIND && flagged.includes(map.sessions[rid].pair);

/** The lines, what no line holds and the total of a list of charges `[{ usd, line }]`. */
function sumLines(charges) {
  const sumOf = line => charges.filter(c => c.line === line).reduce((total, c) => total + c.usd, 0);
  return { lines: Object.fromEntries(SPEND_LINES.map(name => [name, sumOf(name)])), other: sumOf(OTHER), ledgerTotal: charges.reduce((total, c) => total + c.usd, 0) };
}

/** The sessions of each line, sorted, each once: `{ <line>: [rid] }`. */
const sessionsOf = charges => Object.fromEntries([...SPEND_LINES, OTHER].map(name => [name, [...new Set(charges.filter(c => c.line === name).map(c => c.rid))].toSorted()]));

/** What the ledger charged each session, by rid (the sum of its charges, in the order of the ledger, the keys in the order of the rids), grouped in one pass: the report puts it beside the headline recompute of a void, which CPC_all adds and the spend lines do not. */
function chargesOf(charges) {
  const byRid = new Map();
  for (const charge of charges) byRid.set(charge.rid, (byRid.get(charge.rid) ?? 0) + charge.usd);
  return Object.fromEntries([...byRid.keys()].toSorted().map(rid => [rid, byRid.get(rid)]));
}

/** The sessions of the recorded A/A of the other stack among the charges, sorted, each once. */
const twinsOf = ({ map, charges, aa }) => [...new Set(charges.filter(c => isTwinOf({ map, rid: c.rid, aa })).map(c => c.rid))].toSorted();

/**
 * `{ lines, other, ledgerTotal, sessions, chargeByRid, recordedTwins, withoutFlagged: { lines, other, ledgerTotal } }`. `state` is the series' state (its `pilot.aa` names the A/A's task and stack), `flagged` the slots of the pairs a "without" line leaves out.
 */
export function spendOf({ state, map, ledger, flagged = [] }) {
  const aa = state?.pilot?.aa;
  const charges = ledger.filter(isOwnCharge).map(charge => ({ rid: charge.rid, usd: charge.usd, line: lineOf({ map, charge, aa }) }));
  return { ...sumLines(charges), sessions: sessionsOf(charges), chargeByRid: chargesOf(charges), recordedTwins: twinsOf({ map, charges, aa }), withoutFlagged: sumLines(charges.filter(c => !inFlaggedSlot({ map, rid: c.rid, flagged }))) };
}
