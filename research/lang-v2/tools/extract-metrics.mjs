// The v1 metrics of a session record, as the data keeps them (F3.S3, PR 13, item 6; D34): one entry for each path of the harness's `REQUIRED_PATHS` that is not the `explore` section's (the cost views, the cost checks T1 to T5, the time partition and
// the rest). A leaf keeps its `{ known, value | why }` shape; a value that could hold a case (the held-out result) is cut to counts, so no case id and no reason leaves the record. The list of paths is the harness's own, never retyped: a path added there is
// a column the render must have (`render-v1.mjs` fails otherwise). Pure.
import { REQUIRED_PATHS } from '../../../spikes/lang-explore/lib/records.mjs';

export const V1_PATHS = Object.freeze(REQUIRED_PATHS.filter(p => !p.startsWith('explore.')));
const at = (object, dotted) => dotted.split('.').reduce((x, k) => (x === undefined || x === null ? undefined : x[k]), object);
const leaf = (known, value) => (known ? { known: true, value } : { known: false, why: 'not in the record' });

/** The held-out result as counts only: the percentage, the number of defects, the blocked and failed counts and whether it is the primary 100 %. */
const heldoutOf = value => ({ percent: value.percent, defects: value.defects?.count ?? null, blocked: value.blocked, failed: value.failed, total: value.total, primary100: value.primary100 });

const visibleOf = list => list.map(v => ({ script: v.script, passed: v.passed, failed: v.failed, expectedTotal: v.expectedTotal, hundredPercent: v.hundredPercent }));

const PROJECT = Object.freeze({ 'quality.heldout': heldoutOf, 'quality.visible': visibleOf });

/** The projection of one path of a record: the leaf with its value cut to what the report keeps; an absent path is `{ known: false }`. */
function projectOf({ path, value }) {
  if (value === undefined) return leaf(false);
  const cut = PROJECT[path];
  return value?.known === true && cut !== undefined ? { known: true, value: cut(value.value) } : value;
}

/** `{ <path>: leaf }` of every v1 path of a record. */
export const metricsOf = record => Object.fromEntries(V1_PATHS.map(path => [path, projectOf({ path, value: at(record, path) })]));
