// The figures of row G-18 of the GO table, read into numbers at the extraction (F3.S3, fix/lang-v2-report-third-reading, plan gate finding 2): the row holds one text written by `pilot-rows-own.mjs`, `<rid>: <note>; ...; the cross-check figure (...) of the daemon tasks
// is <x|not known> and of the web tasks <y|not known>, beside the fixed cap $<n>; it binds nothing`, where a note that holds is `longest quiet gap <n> ms`. As G-19 is (`extract-g19.mjs`), the text is read here, once, so the render formats fields and never reads prose:
// a row that is present and does not read is a refusal naming the row. A figure the row shows as `not known` is `null`, never a zero. Pure.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';

const FIGURE = '(\\d+(?:\\.\\d+)?|not known)';
const CROSS = new RegExp(`; the cross-check figure \\([^)]*\\) of the daemon tasks is ${FIGURE} and of the web tasks ${FIGURE}, beside the fixed cap \\$(\\d+(?:\\.\\d+)?); it binds nothing$`);
const GAP = /^longest quiet gap (\d+(?:\.\d+)?) ms$/;
const CLAUSE = /^(\w+): (.+)$/s;

const figureOf = word => (word === 'not known' ? null : Number(word));

/** One clause of the head: `{ rid, gapMs, note }`; a note that is the quiet gap of a session that holds gives `gapMs` and no note, any other note is kept as it is, and a clause that names no session has no rid. */
function clauseOf(text) {
  const named = CLAUSE.exec(text);
  if (named === null) return { rid: null, gapMs: null, note: text };
  const gap = GAP.exec(named[2]);
  return gap === null ? { rid: named[1], gapMs: null, note: named[2] } : { rid: named[1], gapMs: Number(gap[1]), note: null };
}

const refuse = why => fail(`row G-18 of the GO table is present and cannot be read (${why}): the quiet gaps and the cross-check figures have no source`);

/** The row G-18's observed text as values: `ok({ clauses: [{ rid, gapMs, note }], crossCheck: { daemon, web, capUsd } })` | `fail` naming the row. */
export function g18Of(observed) {
  if (typeof observed !== 'string') return refuse('its observed value is not a text');
  const cross = CROSS.exec(observed);
  if (cross === null || cross.index === 0) return refuse('it holds no "the cross-check figure ... of the daemon tasks is ... and of the web tasks ..., beside the fixed cap ..." after the sessions\' notes');
  const clauses = observed.slice(0, cross.index).split('; ').map(clauseOf);
  return ok({ clauses, crossCheck: { daemon: figureOf(cross[1]), web: figureOf(cross[2]), capUsd: Number(cross[3]) } });
}
