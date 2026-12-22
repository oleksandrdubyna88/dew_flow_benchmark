// Fixtures of the published-registry tests (plan research/PLAN_lang_comparison_v2_publication.md §10): a private side of INVENTED content for one or two quick tasks (references, a witness that is a copy of a reference with one defect line,
// a generator, an oracle file, a case, a manifest), the registry that publishes the references and the trap table, a bench repository whose `origin/main` holds it (or only its branch does), a task repository that holds the published
// files (or not), and one way to run `leakcheck` over them. Temp folders only: never the real private side, never a real repository. Not a test file.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { casesTreeHash } from '../lib/heldout-quick.mjs';
import { PUBLISHED_PATH, sha256Of } from '../lib/leak-published.mjs';
import { tmpDir } from '../../minigit-bench/test/helpers.mjs';
import { commit, git, newRepo, runCheck } from './quick-leak-repos-fixture.mjs';
import { exploreOf, quickHome, quickTask, writeQuickHeldout } from './quick-leak-fixture.mjs';

const put = (file, text) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text); };

export const SLUGS = Object.freeze({ '04': '04-rule-api', '05': '05-key-value-server', '06': '06-blog-api', '07': '07-stream-processor', '08': '08-ledger-api', 10: '10-dag-scheduler' });
/** Invented reference lines of a task: each is 30 characters or more, no import, no bare punctuation. */
export const refLine = (id, n) => `const publishedValue${n} = invent("pub-ref-${id}-${n}-7741");`;
export const DEFECT = id => `const witnessDefect = invent("only-the-witness-${id}-9931");`;
export const GEN = id => `value = generator_only("gen-line-${id}-5527")`;
export const ORACLE = id => `answer = oracle_only("oracle-line-${id}-6613")`;
/** A case line that a reference may hold as well (the overlap tests). */
export const CASE_LINE = id => `recv c "invented-case-answer-${id}-ABCXYZ-4410"`;

const refText = (id, extra = []) => `${[1, 2, 3].map(n => refLine(id, n)).concat(extra).join('\n')}\n`;
const nodeText = id => `${[4, 5].map(n => refLine(id, n)).join('\n')}\n`;
const witnessText = id => `${[refLine(id, 1), DEFECT(id), refLine(id, 3)].join('\n')}\n`;
const manifestOf = id => `${JSON.stringify({ caseCount: 1, cases: { h001: { in: 'a'.repeat(64), out: 'b'.repeat(64) } }, traps: { [`trap-${id}-one`]: { stack: 'both', cases: ['h001'] } }, witnesses: { [`W-${id}-01`]: { trap: `trap-${id}-one`, stack: 'csharp', kind: 'deterministic' } } }, null, 2)}\n`;

/** The ids a task's invented manifest names: the witness, the trap and the case. */
export const namedIdsOf = id => [`W-${id}-01`, `trap-${id}-one`, 'h001'];

/** The private files of one task as `{ relative path under refs-NN: text }`. */
export const refsOf = (id, over = {}) => ({ 'csharp/Rule.cs': refText(id), 'node/rule.js': nodeText(id), ...over });

/**
 * A private side for the tasks `ids` in a temp home, with the pins that name only them. `caseLines` (`{ id: line }`) puts a line into that task's case answer, `caseOutput` (`{ id: text }`) replaces the whole answer; `refs` (`{ id: { rel: text } }`)
 * adds to or replaces a task's references; `witness` false leaves out the defect witness.
 * -> `{ home, explore, ids, manifestOf }`.
 */
export function world({ ids = ['04'], caseLines = {}, refs = {}, caseOutput = {}, witness = true, witnessLines = null, extraCase = false } = {}) {
  const home = quickHome();
  const held = Object.fromEntries(ids.map(id => [id, refsOf(id, refs[id])]));
  for (const id of ids) {
    const cases = [{ id: 'h001', input: 'scenario 2\n', output: caseOutput[id] ?? `transcript ${id}\n${caseLines[id] ?? `recv c "plain-answer-${id}-for-the-published-tests-0021"`}\nexit 0\n` }, ...(extraCase ? [{ id: 'h002', input: 'scenario 3\n', output: `transcript ${id}b\nrecv c "second-answer-${id}-for-the-published-tests-0022"\nexit 0\n` }] : [])];
    const paths = writeQuickHeldout({ home, task: quickTask(id), cases, traps: cases.map(c => c.id), refs: held[id], gen: `# invented generator\n${GEN(id)}\n` });
    if (witness) put(path.join(paths.heldoutDir, 'mutants', `W-${id}-01`, 'csharp', 'Rule.cs'), witnessLines === null ? witnessText(id) : `${witnessLines.join('\n')}\n`);
    put(path.join(paths.heldoutDir, 'brute.py'), `# invented oracle\n${ORACLE(id)}\n`);
    put(path.join(paths.heldoutDir, 'manifest.json'), manifestOf(id));
  }
  return { home, explore: exploreOf(ids), ids, refs: held };
}

/** The private bytes of a file of the world, as text. */
export const privateText = (w, id, rel) => (rel === 'manifest.json' ? manifestOf(id) : w.refs[id][rel]);

/** The public place of a reference file or a trap table. */
export const publicOf = (id, rel) => (rel === 'manifest.json' ? `tasks/${SLUGS[id]}/trap-table.json` : `tasks/${SLUGS[id]}/reference/${rel}`);

/** One entry of the registry for a file, hashed by the code's own function. */
export const entryFor = (w, id, rel, over = {}) => ({ task: id, kind: rel === 'manifest.json' ? 'trap-table' : 'reference', source: rel, public: publicOf(id, rel), sha256: sha256Of(Buffer.from(privateText(w, id, rel), 'latin1')), ...over });

/** The registry text of the entries (`{ id: [rel] }`, default: every reference of each task of the world and no trap table). */
export function registryText(w, { files = null, table = [], over = {} } = {}) {
  const chosen = files ?? Object.fromEntries(w.ids.map(id => [id, Object.keys(w.refs[id])]));
  const entries = Object.entries(chosen).flatMap(([id, rels]) => rels.map(rel => entryFor(w, id, rel)));
  const tables = table.map(id => entryFor(w, id, 'manifest.json'));
  return JSON.stringify({ schema: 1, decision: { by: 'owner', on: '2026-12-21' }, files: [...entries, ...tables], ...over });
}

/** A bench repository whose `origin/main` holds the registry `text` (`onMain` false: only its branch holds it). `none` gives one with no registry at all. */
export function benchWith(text, { onMain = true, none = false } = {}) {
  const repo = newRepo({ 'README.md': 'a bench readme\n' });
  if (none) return repo;
  commit(repo, { [PUBLISHED_PATH]: text }, 'the registry');
  if (onMain) git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  return repo;
}

/** The published files of a world as `{ public path: text }`, for `files` (`{ id: [rel] }`, default every reference). */
export function publishedFiles(w, files = null) {
  const chosen = files ?? Object.fromEntries(w.ids.map(id => [id, Object.keys(w.refs[id])]));
  return Object.fromEntries(Object.entries(chosen).flatMap(([id, rels]) => rels.map(rel => [publicOf(id, rel), privateText(w, id, rel)])));
}

/** The private file of a task's reference (`rel`) in the world's home. */
export const refsPath = (w, id, rel) => path.join(w.home, 'rsd', 'lang-v2', 'explore', `refs-${id}`, rel);

/** The private mutant file of the defect witness. */
export const witnessPath = (w, id) => path.join(w.home, 'rsd', 'lang-v2', 'explore', `heldout-${id}`, 'mutants', `W-${id}-01`, 'csharp', 'Rule.cs');

/** A task repository whose `origin/main` holds only a readme and whose local branch holds `files` besides: the files are on the branch, not on `main`. */
export function taskRepoLocal(files) {
  const repo = newRepo({ 'README.md': 'a task readme\n' });
  commit(repo, files, 'the files, on the branch only');
  return repo;
}

/** A task repository holding `files` (`{ path: text }`) at its `origin/main` (`onMain` false: only its branch). */
export const taskRepo = (files, { onMain = true } = {}) => newRepo({ 'README.md': 'a task readme\n', ...files }, { published: onMain });

/** The held-out record of a world that registers the trap tables of `ids` (`{ id: sha256 }` of the manifest), as the sealed tasks of the real record do, with the operator's stamp that keeps the clear folder as it is. -> its path. */
export function frozenWith(w, ids, over = {}) {
  const file = path.join(tmpDir('p-frozen'), 'heldout-frozen.json');
  const tasks = Object.fromEntries(ids.map(id => {
    const dir = path.join(w.home, 'rsd', 'lang-v2', 'explore', `heldout-${id}`);
    put(path.join(dir, '.open'), `${JSON.stringify({ operator: true, at: '2026-12-21T00:00:00.000Z' })}\n`);
    return [id, { archive: `heldout-${id}/suite.enc`, archiveSha256: 'a'.repeat(64), caseCount: 1, keySha256: 'c'.repeat(64), manifestSha256: sha256Of(Buffer.from(manifestOf(id))), sealedOn: '2026-12-21', trapCount: 1, treeSha256: casesTreeHash(path.join(dir, 'cases')).value, ...over[id] }];
  }));
  put(file, JSON.stringify({ tasks }));
  return file;
}

/** `leakcheck` of a world: the bench repository, the task repository (when given) and a candidate (when given). -> `{ exit, said, progress }`. */
export function run(w, { bench, task = null, candidate = null, values = {}, io = {} }) {
  const taskValues = task === null ? {} : { 'task-repo': task };
  const candidateValues = candidate === null ? {} : { 'candidate-repo': candidate.repo, candidate: candidate.sha };
  return runCheck({ home: w.home, explore: w.explore, benchRepo: bench, values: { ...taskValues, ...candidateValues, ...values }, io });
}

/** The head commit of a repository. */
export const head = repo => git(repo, 'rev-parse', 'HEAD').trim();

/** The first `git` executable on PATH, found by looking in each folder (no shell, no process). */
export const gitOnPath = () => (process.env.PATH ?? '').split(path.delimiter).map(dir => path.join(dir, 'git')).find(file => existsSync(file));

/**
 * `fn` run with the `git` on PATH wrapped by a script that fails (exit 128, no output) for every `command` call (default `ls-tree`) whose arguments hold `pattern`, and runs the real git for the rest: a git that fails while the public blobs
 * (or the registry's commit) are read.
 */
export async function withGitFailing(pattern, fn, command = 'ls-tree') {
  const dir = tmpDir('p-gitfail');
  const real = gitOnPath();
  writeFileSync(path.join(dir, 'git'), `#!/bin/sh\ncase "$*" in *${command}*'${pattern}'*) exit 128;; esac\nexec '${real}' "$@"\n`, { mode: 0o755 });
  const before = process.env.PATH;
  process.env.PATH = `${dir}${path.delimiter}${before}`;
  try { return await fn(); } finally { process.env.PATH = before; }
}
