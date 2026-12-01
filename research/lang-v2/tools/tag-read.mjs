// Reads of the pre-registration's tag (F3.S2, PR 7; stories document section 3, condition 1): every registered rule, input and fixture a tool reads is read at the TAG'S COMMIT with `git cat-file`, never from the working tree,
// so the tool applies what was registered and nothing a later commit moved. Read only. A file that is not at the tag, or is not JSON when JSON is asked for, is a `fail` naming the path: the caller refuses, it never defaults.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { finished, git, resolveCommit } from '../../../spikes/lang-explore/lib/leak-git.mjs';

/** The bytes of `file` at `commit` of `repo`: `ok(Buffer)` | `fail`. */
async function bytesAt({ repo, commit, file }) {
  const r = await git(repo, ['cat-file', 'blob', `${commit}:${file}`], { bytes: true });
  return finished(r) ? ok(r.value.stdoutBytes) : fail(`${file} is not at the tag's commit ${commit.slice(0, 12)}: a rule or input the tool reads must be a registered file`);
}

/** The JSON of a text: `ok(value)` | `fail` naming the file. */
function parsed(file, text) {
  try { return ok(JSON.parse(text)); } catch (e) { return fail(`${file} at the tag is not JSON (${e.message})`); }
}

/** The names of the files directly in `dir` at the commit: `ok([name])` | `fail`. */
async function namesAt({ repo, commit, dir }) {
  const r = await git(repo, ['ls-tree', '--name-only', commit, `${dir}/`]);
  return finished(r) ? ok(r.value.stdout.split('\n').filter(Boolean).map(line => line.slice(dir.length + 1))) : fail(`${dir} is not at the tag's commit ${commit.slice(0, 12)}`);
}

/** The reader of one tag: `ok({ tag, commit, bytes(file), text(file), json(file), names(dir) })` | `fail` when the tag names no commit. Every method is `async` and returns `ok(..)` | `fail`. */
export async function tagReader({ repo, tag }) {
  const resolved = await resolveCommit(repo, tag);
  if (!resolved.ok) return fail(`the pre-registration tag ${tag} is not in ${repo}: ${resolved.reason}`);
  const commit = resolved.value;
  const bytes = file => bytesAt({ repo, commit, file });
  const text = async file => { const b = await bytes(file); return b.ok ? ok(b.value.toString('utf8')) : b; };
  const json = async file => { const t = await text(file); return t.ok ? parsed(file, t.value) : t; };
  return ok({ repo, tag, commit, bytes, text, json, names: dir => namesAt({ repo, commit, dir }) });
}
