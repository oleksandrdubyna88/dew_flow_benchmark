// Which cost each view adds (F3.S3, fix/lang-v2-report-third-reading, item 1 and the code gate's findings 1, 3, 6 and 8; the registered contract's first section: `CPC_all` is the same as CPC "with void attempts' cost added to the numerator", with cost "the headline
// recompute", and the spend lines are the charges of the ledger). The two can differ for a void, so ONE generated sentence says what each view uses and gives, for each void, the ledger's charge, the headline recompute and the cost `CPC_all` adds, all from the data file.
// The render computes no cost: the cost `CPC_all` summed, its basis and the headline recompute are the extraction's (`spend.cpcAllCostByRid`, from the helper the figures use). A stop-rule figure is named as such and never called a headline recompute; a value that is
// not known is said to be missing, never a zero, and an unknown headline has no difference. It stands beside `CPC_all` and beside the spend lines. Pure.
import { usd } from './render-format.mjs';

const has = x => typeof x === 'number' && Number.isFinite(x);

/** A cost in dollars, or the words for one that is not known: never a zero. */
const costText = x => (has(x) ? usd(x, 4) : 'not known (missing)');

/** The difference of the ledger's charge and the headline recompute when both are known (`, difference $x`), else nothing. */
const differenceText = ({ ledger, headline }) => (has(ledger) && has(headline) ? `, difference ${usd(ledger - headline, 4)}` : '');

const BASIS_WORDS = Object.freeze({ headline: ' (the headline recompute)', 'stop-rule': ' (the stop-rule figure, which is not a headline recompute)' });

/** What CPC_all adds for a session: its value with the words of its basis, or the words for no figure. */
const addsText = ({ usd: value, basis }) => `${costText(value)}${BASIS_WORDS[basis] ?? ''}`;

/** The words of one void: its ledger charge, its headline recompute, their difference and the cost CPC_all adds. */
const voidWords = ({ rid, charge, cost }) => `${rid} ledger charge ${costText(charge)}, headline recompute ${costText(cost.headlineUsd)}${differenceText({ ledger: charge, headline: cost.headlineUsd })}, CPC_all adds ${addsText(cost)}`;

const BASIS = 'CPC_all adds the cost of each void as the figure of the record that the cost per correct solution takes (the headline recompute when it is known and the session was not killed, else the stop-rule figure), and the spend lines add the charge the ledger holds for each session';

/** The sentence: what each view adds, and for each void the ledger charge, the headline recompute and the cost CPC_all adds (`the series holds no void` when it holds none). */
export function costBasis(data) {
  const voids = data.sessions.filter(s => !s.data).toSorted((a, b) => (a.rid < b.rid ? -1 : 1));
  if (voids.length === 0) return `${BASIS}; the series holds no void.`;
  return `${BASIS}; for the voids they are: ${voids.map(({ rid }) => voidWords({ rid, charge: data.spend.chargeByRid[rid], cost: data.spend.cpcAllCostByRid[rid] })).join('; ')}.`;
}
