// The quotes the report carries, read from the parent plan at the commit the pre-registration quoted (F3.S3, PR 13, item 5; the Opus review M3) and stored in the data file, so that the render needs neither git nor the parent. The commit is the one the
// tagged `analysis-contract.md` names; the parent's blocks are cut by the contract generator's own `extractQuotes` (never copied), and each threat's sentence is the italic sentence of its row. §9's older paragraph is not read: it speaks of ten tasks.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { PARENT_FILE, extractQuotes } from '../../../spikes/lang-explore/prereg/extract-contract.mjs';
import { readAtCommit } from '../../../spikes/minigit-bench/prereg/parent.mjs';
import { PREREG_DIR } from '../../../spikes/lang-explore/lib/stage-lists.mjs';

const CONTRACT_FILE = `${PREREG_DIR}/analysis-contract.md`;

export const THREAT_IDS = Object.freeze(['T3', 'T5', 'T6, T9', 'T23', 'T25', 'T26', 'T27', 'T28']);
const COMMIT_IN_CONTRACT = /quoted word for word from `[^`]+` at `([0-9a-f]{7,40})`/;
const SENTENCE = /\*"(.+?)"\*/;

/** The commit the tagged contract says it quoted: `ok(sha)` | `fail`. */
export const commitOf = text => { const m = COMMIT_IN_CONTRACT.exec(text); return m === null ? fail('the tagged analysis contract does not name the parent commit it quotes') : ok(m[1]); };

/** The threat rows: `{ <id>: { row, sentence } }`; a row without an italic quoted sentence is a `fail`. */
function threatsOf(blocks) {
  const rows = THREAT_IDS.map(id => ({ id, block: blocks.find(b => b.name.startsWith(`Threat ${id}:`)) }));
  const lacking = rows.find(r => r.block === undefined || !SENTENCE.test(r.block.lines.join(' ')));
  if (lacking !== undefined) return fail(`the parent's row of threat ${lacking.id} holds no sentence in quotes for the report`);
  return ok(Object.fromEntries(rows.map(r => [r.id, { row: r.block.lines.join('\n'), sentence: SENTENCE.exec(r.block.lines.join(' '))[1] }])));
}

/** The parent's text at the commit the contract names: `ok({ commit, text })` | `fail`. */
async function parentOf({ repo, reader, ref }) {
  const contract = await reader.text(CONTRACT_FILE);
  const commit = contract.ok ? commitOf(contract.value) : contract;
  if (!commit.ok) return commit;
  const parent = await readAtCommit({ repo, commit: commit.value, file: PARENT_FILE, ref });
  return parent.ok ? ok({ commit: commit.value, text: parent.value }) : fail(`the parent plan at ${commit.value} cannot be read: ${parent.reason}`);
}

/** `ok({ commit, blocks: { <name>: [line] }, threats })` | `fail`, from the parent at the commit the tagged contract names. `ref` is the branch the commit must be an ancestor of. */
export async function quotesOf({ repo, reader, ref }) {
  const parent = await parentOf({ repo, reader, ref });
  if (!parent.ok) return parent;
  const found = extractQuotes(parent.value.text);
  const threats = found.ok ? threatsOf(found.value) : found;
  return threats.ok ? ok({ commit: parent.value.commit, blocks: Object.fromEntries(found.value.map(b => [b.name, b.lines])), threats: threats.value }) : threats;
}
