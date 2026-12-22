// Presentation of two things the report printed raw (F3.S3, fix/lang-v2-report-third-reading, item 8): the figures of row G-18, from the fields the extraction read (`extract-g18.mjs`), and the scope of an owner's go; each is a pure function of the value the data file holds, so no figure changes, only how it is printed. Pure.
import { STACK_LABEL, usd } from './render-format.mjs';

/** A cost figure of the cross-check in dollars, or the words for one that is not known: never a zero. */
const costWords = x => (x === null ? 'not known (missing)' : usd(x, 2));

/** One clause of G-18's sessions: the quiet gap in whole milliseconds, or the session's own note. */
const clauseWords = ({ rid, gapMs, note }) => (gapMs === null ? `${rid === null ? '' : `${rid}: `}${note}` : `${rid}: longest quiet gap ${Math.round(gapMs)} ms`);

/** The observed text of row G-18 from the extraction's fields alone: the sessions' clauses, then the cross-check figures of the daemon and web tasks beside the fixed cap. */
export const g18Words = ({ clauses, crossCheck }) => `${clauses.map(clauseWords).join('; ')}; the cross-check figure (twice the larger settled cost of the pair) of the daemon tasks is ${costWords(crossCheck.daemon)} and of the web tasks ${costWords(crossCheck.web)}, beside the fixed cap ${usd(crossCheck.capUsd, 0)}; it binds nothing`;

const AA = /^aa-(\w+)$/;
const isRounds = scope => typeof scope?.from === 'number' && typeof scope?.to === 'number';

/** The words of an object scope that no registered form names: each key with its value, never the raw JSON. */
const pairsOf = scope => Object.entries(scope ?? {}).map(([key, value]) => `${key} ${value}`).join(', ');

/** The words of the scope `aa-<stack>`: the recorded A/A of that stack (plan entry 12.2); any other string as it is. */
function stringScope(scope) {
  const stack = AA.exec(scope)?.[1];
  return stack === undefined ? scope : `recorded A/A, ${STACK_LABEL[stack] ?? stack}`;
}

/** The scope of an `owner-go` line in words: `pilot`, `recorded A/A, <stack>` for `aa-<stack>`, `rounds <a> to <b>` for `{ from, to }`; any other string as it is, any other object as its keys and values. */
export const scopeWords = scope => (typeof scope === 'string' ? stringScope(scope) : isRounds(scope) ? `rounds ${scope.from} to ${scope.to}` : pairsOf(scope));
