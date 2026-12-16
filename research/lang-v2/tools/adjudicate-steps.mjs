// The three steps between the packets and the revised file (F3.S3, PR 12; rules `step-one` and `step-two`). v1's `classifyAmbiguity`, `revealFor` and `classifyOrigin` work on v1's cell layout (one `step1.json` rewritten on every answer, a map of cells, `readCells`)
// and write files that are replaced; a series of this tool is read and written through `writeDerived({ once: true })` only, so each step here is the tool's own and v1 is not edited. What the rules fix is kept:
//   step 1 (`classify`)  `spec-ambiguity` or `not-ambiguous`, with a reason, from the packet alone; an answer may be given again until the reveal, the highest-numbered file is the current one, and the reveal freezes them
//   `reveal`             refused until every packet has a step-1 answer; writes the map of blind ids to sessions and cases, once
//   step 2 (`class`)     after the reveal: `product` or `harness`, with a reason; the FIRST answer of a blind id stands and a second is refused (no correction path)
// Errors are values: `ok({ lines })` | `fail(sentence)`.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { STEP1_WORDS, STEP2_WORDS } from './adjudication-contract.mjs';
import { FORMAT, REVEAL_FILE, STEP1_DIR, STEP2_DIR, jsonText } from './adjudicate-state.mjs';

const pad = n => String(n).padStart(3, '0');
const isText = x => typeof x === 'string' && x.trim() !== '';

/** The sentence refusing an answer that is not for a known blind id, not one of the words, or without a reason, or null. */
function answerProblem({ state, blindId, verdict, reason, words }) {
  if (state.map.entries[blindId] === undefined) return `unknown blind id ${JSON.stringify(blindId)}: the map names the packets`;
  if (!words.includes(verdict)) return `the verdict is one of ${words.join(' | ')} (got ${JSON.stringify(verdict)}): a word the rules do not hold is a refusal`;
  return isText(reason) ? null : 'a reason is required with every verdict';
}

const published = ({ written, line }) => (written.ok ? ok({ lines: [line] }) : written);

/** Step 1: one answer for a blind id. Refused after the reveal. */
export function classifyStep({ series, state, blindId, verdict, reason, write }) {
  if (state.reveal !== null) return fail('the reveal exists: the step-1 answers are frozen by it, and a blind verdict is not revised after the reveal');
  const problem = answerProblem({ state, blindId, verdict, reason, words: STEP1_WORDS });
  if (problem !== null) return fail(problem);
  const n = (state.step1.get(blindId)?.n ?? 0) + 1;
  const text = jsonText({ format: FORMAT, blindId, n, verdict, reason: reason.trim() });
  return published({ written: write({ series, rel: `${STEP1_DIR}/${blindId}-${pad(n)}.json`, text, once: true }), line: `recorded: step 1, answer ${n} of ${blindId}` });
}

/** The blind ids that have no step-1 answer. */
const unanswered = state => Object.keys(state.map.entries).filter(id => !state.step1.has(id)).sort();

const revealLine = e => `${e.blindId}  ${e.caseId}  ${e.rid}  task ${e.task}  stack ${e.stack}  round ${e.round}  attempt ${e.attempt}  ${e.session}`;

/** The reveal: refused until every packet has a step-1 answer; then the map of blind ids to sessions and cases is written once. Its lines are what the step-2 judge is given. */
export function revealStep({ series, state, write }) {
  const missing = unanswered(state);
  if (missing.length > 0) return fail(`reveal refused: ${missing.length} packet(s) have no step-1 answer: ${missing.join(', ')}`);
  const entries = Object.entries(state.map.entries).sort(([a], [b]) => (a < b ? -1 : 1)).map(([blindId, e]) => ({ blindId, ...e, session: `s/${e.rid}` }));
  const written = write({ series, rel: REVEAL_FILE, text: jsonText({ format: FORMAT, entries }), once: true });
  return written.ok ? ok({ lines: [`revealed ${entries.length} packet(s); the step-1 answers are frozen`, ...entries.map(revealLine)] }) : written;
}

/** Step 2: one answer for a blind id, after the reveal; the first stands and a second is refused. */
export function classStep({ series, state, blindId, verdict, reason, write }) {
  if (state.reveal === null) return fail('step 2 needs the reveal first: run reveal once every packet has its step-1 answer');
  const problem = answerProblem({ state, blindId, verdict, reason, words: STEP2_WORDS });
  if (problem !== null) return fail(problem);
  if (state.step2.has(blindId)) return fail(`${blindId} has its step-2 answer already: the first answer stands and every answer written stays as written (there is no correction path)`);
  const text = jsonText({ format: FORMAT, blindId, verdict, reason: reason.trim() });
  return published({ written: write({ series, rel: `${STEP2_DIR}/${blindId}.json`, text, once: true }), line: `recorded: step 2 of ${blindId}` });
}
