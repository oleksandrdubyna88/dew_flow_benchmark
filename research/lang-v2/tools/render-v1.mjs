// Every v1 metric has its column (F3.S3, PR 13, item 6; D34, T-L26): the columns are one list, each naming the path of the record it shows (`extract-metrics.mjs` keeps every path of the harness's own `REQUIRED_PATHS` outside the `explore` section). `coverageProblem`
// names a path of that list that no column shows, so a column removed from the list, or a path added to the harness's, fails the render. A value that is not known is `—`. Pure.
import { DASH, table, usd } from './render-format.mjs';

const isLeaf = m => m !== null && typeof m === 'object' && 'known' in m;
/** The value of a metric of a row: a leaf's value (null when it is not known), or the plain value a path holds (the class, the flags, a status). */
const valueOf = ({ row, path }) => { const m = row.metrics[path]; return isLeaf(m) ? (m.known ? m.value : null) : (m ?? null); };
const text = x => (x === null || x === undefined ? DASH : String(x));
const json = x => (x === null || x === undefined ? DASH : JSON.stringify(x));
const money = x => (typeof x === 'number' ? usd(x, 4) : DASH);
const secs = x => (typeof x === 'number' ? (x / 1000).toFixed(1) : DASH);
const headline = x => (x === null || x === undefined ? DASH : `${usd(x.usd, 4)}${x.exact ? '' : ' (not exact)'}`);
const count = key => x => (x === null || x === undefined ? DASH : String(x[key] ?? DASH));
const length = x => (Array.isArray(x) ? String(x.length) : DASH);
const perModel = x => (x === null || x === undefined ? DASH : Object.entries(x).map(([m, v]) => `${m} ${usd(v.usd, 4)}`).join(', '));
const tokens = x => (x === null || x === undefined ? DASH : Object.entries(x).map(([m, t]) => `${m} in ${t.input} out ${t.output} cr ${t.cacheRead} cw ${t.cacheWrite}`).join('; '));

const col = (path, label, cell = text, group = 'host') => Object.freeze({ path, label, cell, group });

/** The columns, grouped for the tables they appear in. A path may be shown by one column or by several (the five checks are five columns of `cost.checks.value.tN`). */
export const V1_COLUMNS = Object.freeze([
  col('class', 'class', text, 'run'), col('flags', 'flags', x => (Array.isArray(x) && x.length > 0 ? x.join(', ') : DASH), 'run'), col('ids.label', 'label', text, 'run'),
  col('run.mask', 'mask', text, 'run'), col('run.quiet', 'quiet before', x => (x === null ? DASH : String(x.quiet)), 'run'), col('run.spin', 'spin', json, 'run'), col('run.harnessIdentity', 'harness identity', x => (x ? x.slice(0, 12) : DASH), 'run'),
  col('cost.cliTotalUsd', 'CLI total', money, 'cost'), col('cost.brokerUsd', 'broker', money, 'cost'), col('cost.headlineUsd', 'headline', headline, 'cost'), col('cost.stopRuleUsd', 'stop rule', money, 'cost'),
  col('cost.perModel', 'per model', perModel, 'cost'), col('cost.tokens', 'tokens per model (input, output, cache read, cache write)', tokens, 'cost'),
  ...['t1', 't2', 't3', 't4', 't5'].map(t => col(`cost.checks.value.${t}`, `cost check ${t.toUpperCase()}`, x => x?.status ?? DASH, 'cost')),
  col('time.wallMs', 'wall (s)', secs, 'time'), col('time.modelApiMs', 'model_api (s)', secs, 'time'), col('time.activeMs', 'active (s)', secs, 'time'), col('time.activeMinusModelApiMs', 'active − model_api (s)', secs, 'time'),
  col('time.partition', 'partition (ms by category)', x => (x === null ? DASH : Object.entries(x.categories).map(([k, v]) => `${k} ${v}`).join(', ')), 'time'),
  col('time.descriptive', 'descriptive', json, 'time'), col('time.turns', 'turns', count('envelope'), 'time'), col('time.children', 'subagents launched', count('launched'), 'time'),
  col('quality.buildOk', 'build ok', text, 'quality'), col('quality.visible', 'visible scripts', x => (Array.isArray(x) ? x.map(v => `${v.script} ${v.passed}/${v.expectedTotal}`).join(', ') : DASH), 'quality'),
  col('quality.heldout', 'held-out (percent, defects)', x => (x === null ? DASH : `${x.percent} %, ${x.defects} defect(s)`), 'quality'),
  col('egress', 'egress hosts allowed', x => (x === null ? DASH : String(Object.keys(x.allowed ?? {}).length)), 'host'), col('packages', 'packages', x => (x === null ? DASH : String(x.packages?.length ?? DASH)), 'host'),
  col('loc', 'lines of code', count('lines'), 'host'), col('workspace', 'workspace phase', count('phase'), 'host'), col('process', 'process', json, 'host'),
].map(c => Object.freeze({ get: row => valueOf({ row, path: c.path }), ...c })));

/** The sentence naming the paths of the harness's list (`paths`, which the data file carries) that no column shows, or null. `columns` is a list like `V1_COLUMNS`. */
export function coverageProblem(columns, paths) {
  const shown = new Set(columns.map(c => c.path));
  const missing = paths.filter(p => !shown.has(p));
  return missing.length === 0 ? null : `${missing.length} v1 metric(s) have no column in the report: ${missing.join(', ')}`;
}

const GROUPS = Object.freeze({ run: 'The run', cost: 'The cost views and the cost checks', time: 'The times', quality: 'The quality', host: 'The host' });

/** The sessions a group lists: every attempt for the cost views and checks (C:56-58, C:85: a void's cost is in `CPC_all` and every attempt appears in the report), the data sessions alone for the other groups. */
const listedIn = ({ data, group }) => (group === 'cost' ? data.sessions : data.sessions.filter(s => s.data));

/** The session's name in a table: a void carries the word, because it is outside every measure but `CPC_all`. */
const nameOf = s => (s.data ? s.rid : `${s.rid} (void)`);

/** A cell of a void whose value is not known: the dash and the word `missing`, never a zero. A data session's unknown stays a dash. */
const voidCell = ({ s, text }) => (!s.data && text === DASH ? `${DASH} (missing)` : text);

/** The table of one group: a row for each listed session, a column for each metric of the group. */
function groupTable({ data, group }) {
  const columns = V1_COLUMNS.filter(c => c.group === group);
  const rows = listedIn({ data, group }).map(s => [nameOf(s), ...columns.map(c => voidCell({ s, text: c.cell(c.get(s)) }))]);
  return table(['Session', ...columns.map(c => c.label)], rows);
}

/** The v1 metrics of every data session, in five tables (the cost views of the voids too). */
export function v1Metrics(data) {
  const bad = coverageProblem(V1_COLUMNS, data.v1Paths);
  if (bad !== null) throw new Error(bad);
  return Object.entries(GROUPS).map(([group, title]) => `**${title}**\n\n${groupTable({ data, group })}`).join('\n\n');
}

/** The five cost checks of every attempt, the voids marked (cost check T1 to cost check T5): `p` pass, `B` breach, `u` unchecked, `—` not run. */
export function costChecks(data) {
  const columns = V1_COLUMNS.filter(c => c.path.startsWith('cost.checks.'));
  const mark = status => ({ pass: 'p', breach: 'B', unchecked: 'u' }[status] ?? DASH);
  const rows = data.sessions.map(s => [nameOf(s), ...columns.map(c => voidCell({ s, text: mark(c.get(s)?.status) }))]);
  return table(['Session', ...columns.map(c => c.label)], rows);
}
