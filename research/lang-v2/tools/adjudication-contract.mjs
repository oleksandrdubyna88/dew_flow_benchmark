// The ONE contract of the blind adjudication's two files (F3.S3, PR 13; the plan round's finding 1): the validator of `adjudication/summary.json` and `adjudication/revised.json` as the PR 12 section of the stories document defines them (the rows,
// `complete`, the allowed keys, the artefact head), and the fingerprint of the sessions' `score.json` files. `extract.mjs` (through `extract-adjudication.mjs`) imports this module and PR 12's writer imports the same one, so the writer and the reader
// cannot drift. Pure over values but for the fingerprint, which reads the bytes of the score files (never their content) and refuses a link. Errors are values: a validator gives sentences, never throws.
import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { VERDICTS } from '../../../spikes/lang-explore/lib/verdict.mjs';
import { sha256Of } from './boundary.mjs';
import { STACK_IDS } from './record-constants.mjs';

export const SUMMARY_FILE = 'adjudication/summary.json';
export const REVISED_FILE = 'adjudication/revised.json';
const SHA256 = /^[0-9a-f]{64}$/;
const BLOB = /^[0-9a-f]{40}$/;

/** The keys of one row of `revised.json`: a session, by rid, with counts and flags only (D41: no case id, no blind id, no reason, no requirement id). */
export const REVISED_ROW_KEYS = Object.freeze(['rid', 'task', 'stack', 'round', 'attempt', 'primaryVerdict', 'revisedVerdict', 'primaryAccepted', 'revisedAccepted', 'packets', 'droppedCases', 'buildFailed', 'harnessCases', 'harnessPivotal']);
export const REVISED_KEYS = Object.freeze(['head', 'rows', 'droppedCasesPerTask', 'complete', 'fingerprint']);
export const SUMMARY_ROW_KEYS = Object.freeze(['task', 'stack', 'packets', 'buildFailed', 'step1', 'step2', 'mixed', 'alwaysFailing']);
export const SUMMARY_KEYS = Object.freeze(['head', 'rows', 'complete']);
/** The words of the two steps, as PR 12's section gives them. */
export const STEP1_WORDS = Object.freeze(['spec-ambiguity', 'not-ambiguous']);
export const STEP2_WORDS = Object.freeze(['product', 'harness']);

const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const isCount = x => Number.isInteger(x) && x >= 0;
const isText = x => typeof x === 'string' && x !== '';
const keyProblems = ({ value, allowed, at }) => [
  ...Object.keys(value).filter(k => !allowed.includes(k)).map(k => `${at}: the key ${k} is not one of the allowed keys`),
  ...allowed.filter(k => value[k] === undefined).map(k => `${at}: the key ${k} is missing`),
];
const must = (holds, sentence) => (holds ? [] : [sentence]);

/** The artefact head every adjudication file starts with: the tool's name, the tag and the rule file's sha256 (and the fingerprints it read). */
export function headProblems(head) {
  if (!isObject(head)) return ['head: the artefact head is missing'];
  return [
    ...must(isText(head.tool?.name), 'head.tool: the tool\'s name is missing'),
    ...must(isText(head.tag?.name) && BLOB.test(head.tag?.commit ?? ''), 'head.tag: the tag and its commit are missing'),
    ...must(SHA256.test(head.rules?.sha256 ?? ''), 'head.rules: the sha256 of the rule file is missing'),
  ];
}

const isVerdict = x => VERDICTS.includes(x);

const isPositive = x => Number.isInteger(x) && x >= 1;
const ACCEPTED_PAIRS = Object.freeze([['primaryVerdict', 'primaryAccepted'], ['revisedVerdict', 'revisedAccepted']]);

/** The problems of the verdict and its flag of one row: the flag is true exactly when the verdict is accepted. */
const verdictProblems = ({ row, at }) => ACCEPTED_PAIRS.flatMap(([verdict, flag]) => must(isVerdict(row[verdict]) && row[flag] === (row[verdict] === 'accepted'), `${at}: ${verdict} is one of the four verdicts and ${flag} is true exactly when it is accepted`));

/** The problems of the counts and flags of one row. */
const countProblems = ({ row, at }) => [
  ...['packets', 'droppedCases', 'harnessCases'].flatMap(k => must(isCount(row[k]), `${at}: ${k} is a count`)),
  ...must(typeof row.buildFailed === 'boolean' && typeof row.harnessPivotal === 'boolean', `${at}: buildFailed and harnessPivotal are flags`),
  ...must(row.harnessPivotal !== true || row.harnessCases >= 1, `${at}: harnessPivotal is true with no harness case`),
];

/** The problems of the name, the place and the attempt of one row. */
const identityProblems = ({ row, at }) => [
  ...must([row.rid, row.task].every(isText) && STACK_IDS.includes(row.stack), `${at}: rid, task and stack are texts and the stack is csharp or node`),
  ...must([row.round, row.attempt].every(isPositive), `${at}: round and attempt are positive integers`),
];

/** One row of `revised.json`. */
function rowProblems(row, i) {
  const at = `rows[${i}]`;
  if (!isObject(row)) return [`${at}: a row is an object`];
  return [...keyProblems({ value: row, allowed: REVISED_ROW_KEYS, at }), ...identityProblems({ row, at }), ...verdictProblems({ row, at }), ...countProblems({ row, at })];
}

/** The problems of `droppedCasesPerTask`: a count for each task. */
const droppedProblems = dropped => (isObject(dropped) && Object.values(dropped).every(isCount) ? [] : ['droppedCasesPerTask: a count for each task']);

/** The sentences saying where a parsed `revised.json` departs from the registered shape; `[]` when it holds. */
export function revisedProblems(file) {
  if (!isObject(file)) return ['revised.json is not an object'];
  const rows = Array.isArray(file.rows) ? file.rows : null;
  return [
    ...keyProblems({ value: file, allowed: REVISED_KEYS, at: 'revised.json' }), ...headProblems(file.head),
    ...(rows === null ? ['rows: the rows are a list'] : rows.flatMap(rowProblems)), ...droppedProblems(file.droppedCasesPerTask),
    ...must(SHA256.test(file.fingerprint ?? ''), 'fingerprint: a sha256 in hex'), ...must(typeof file.complete === 'boolean', 'complete: a flag'),
  ];
}

const wordsOf = (value, words, at) => (isObject(value) && Object.keys(value).sort().join() === [...words].sort().join() && Object.values(value).every(isCount) ? [] : [`${at}: counts for ${words.join(' and ')} only`]);

/** One row of `summary.json`: counts only. */
function summaryRowProblems(row, i) {
  const at = `rows[${i}]`;
  if (!isObject(row)) return [`${at}: a row is an object`];
  return [
    ...keyProblems({ value: row, allowed: SUMMARY_ROW_KEYS, at }),
    ...must(isText(row.task) && STACK_IDS.includes(row.stack), `${at}: task and stack are texts and the stack is csharp or node`),
    ...['packets', 'buildFailed', 'mixed', 'alwaysFailing'].flatMap(k => must(isCount(row[k]), `${at}: ${k} is a count`)),
    ...wordsOf(row.step1, STEP1_WORDS, `${at}.step1`), ...wordsOf(row.step2, STEP2_WORDS, `${at}.step2`),
  ];
}

/** The sentences saying where a parsed `summary.json` departs from the counts-only shape; `[]` when it holds. */
export function summaryProblems(file) {
  if (!isObject(file)) return ['summary.json is not an object'];
  return [
    ...keyProblems({ value: file, allowed: SUMMARY_KEYS, at: 'summary.json' }), ...headProblems(file.head),
    ...(Array.isArray(file.rows) ? file.rows.flatMap(summaryRowProblems) : ['rows: the rows are a list']), ...must(typeof file.complete === 'boolean', 'complete: a flag'),
  ];
}

/** The sentence refusing a file that is not `complete`, naming the file (the revised one by default) and how many rows it holds, or null. */
export const completeProblem = (file, name = REVISED_FILE) => (file?.complete === true ? null : `${name} holds ${file?.rows?.length ?? 0} row(s) and is not complete (complete is ${JSON.stringify(file?.complete)}): the last step writes it whole or not at all`);

/** The sentence saying the file's fingerprint is not the one of the score files now (a re-score after the adjudication), naming the rows it holds, or null. */
export const staleProblem = ({ file, fingerprint }) => (file.fingerprint === fingerprint ? null : `the revised file is stale: it holds ${file.rows.length} row(s) and its fingerprint is not the one of the sessions' score.json files now, so a re-score came after the adjudication; the adjudication runs again`);

/** The sentence saying the rows are not exactly the data sessions `rids` (counts and rids), or null. */
export function dataRowsProblem({ rows, rids }) {
  const named = rows.map(r => r.rid);
  const twice = named.filter((rid, i) => named.indexOf(rid) !== i);
  const [missing, extra] = [rids.filter(rid => !named.includes(rid)), named.filter(rid => !rids.includes(rid))];
  const parts = [[twice, 'row(s) name a session twice'], [missing, 'data session(s) have no row'], [extra, 'row(s) name no data session']].filter(([list]) => list.length > 0);
  return parts.length === 0 ? null : `the revised file's rows are not exactly the ${rids.length} data session(s) of the run-map: ${parts.map(([list, what]) => `${list.length} ${what}: ${list.join(', ')}`).join('; ')}`;
}

// ---- the fingerprint -----------------------------------------------------------------------------------------------------------

/**
 * The canonical text the fingerprint is taken over: one line `<rid> <sha256 of s/<rid>/score/score.json>` and a newline for each session, the lines sorted by rid (code units). `hashes` is a Map of rid to hash.
 */
export const fingerprintText = hashes => [...hashes].sort(([a], [b]) => (a < b ? -1 : Number(a > b))).map(([rid, hash]) => `${rid} ${hash}\n`).join('');

/** The sha256 of one session's score file by its bytes, or a `fail` naming the session: absent, or a link (never followed). */
function scoreHash({ series, rid }) {
  const file = path.join(series, 's', rid, 'score', 'score.json');
  try {
    if (lstatSync(file).isSymbolicLink()) return fail(`s/${rid}/score/score.json is a link: the fingerprint follows no link`);
    return ok(sha256Of(readFileSync(file)));
  } catch {
    return fail(`s/${rid}/score/score.json cannot be read: the session has no score file`);
  }
}

/** The fingerprint of the score files of `rids`: `ok(sha256 in hex)` over `fingerprintText`, or a `fail` naming the first session whose file cannot be read. The adjudication stores it; a re-score changes it. */
export function scoreFingerprint({ series, rids }) {
  const hashes = new Map();
  for (const rid of rids) {
    const hash = scoreHash({ series, rid });
    if (!hash.ok) return hash;
    hashes.set(rid, hash.value);
  }
  return ok(sha256Of(fingerprintText(hashes)));
}
