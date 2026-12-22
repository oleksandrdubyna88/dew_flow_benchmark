// The road scan of the published registry (plan §10, T20; `common.one-road-in` rule 4): a decision that must hold everywhere is made in ONE place. Here: `materialFor` is the only function that asks the registry's line sets, and one
// parser reads `published.json` for both checks (`leakcheck` and the push check). The scan is written over source texts, so a companion test can plant a second site and show that the scan finds it. No fixture, no repository.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SPIKES = fileURLToPath(new URL('../../', import.meta.url));
const LIB_DIRS = ['lang-explore/lib', 'lang-bench/lib'];

/** Every source text of the two lib folders as `Map(path below spikes -> text)`. */
const libTexts = () => new Map(LIB_DIRS.flatMap(dir => readdirSync(path.join(SPIKES, dir)).filter(f => f.endsWith('.mjs')).map(f => [`${dir}/${f}`, readFileSync(path.join(SPIKES, dir, f), 'utf8')])));

/** A source text without its comments (block and line comments), the lines kept so that numbers stay physical. */
const code = text => text.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const lines = text => code(text).split('\n').map((line, i) => ({ line, n: i + 1 }));

/** The first and last physical line of `export function materialFor`, or null. */
function regionOf(text) {
  const all = text.split('\n');
  const start = all.findIndex(l => l.startsWith('export function materialFor('));
  if (start === -1) return null;
  return { from: start + 1, to: all.findIndex((l, i) => i > start && l === '}') + 1 };
}

/** The sites that break the road: `file:line` of each use of the registry's line sets outside `materialFor` (and outside the verifier that makes them), and of each parse of `published.json` outside the one parser's two callers. */
function offences(texts) {
  const found = [];
  for (const [file, text] of texts) {
    const view = file === 'lang-explore/lib/leak-published-view.mjs' ? regionOf(text) : null;
    for (const { line, n } of lines(text)) {
      const lineSets = /\bregisteredLines\b/.test(line) && file !== 'lang-explore/lib/leak-published-verify.mjs' && !(view !== null && n >= view.from && n <= view.to);
      const parser = /\bparsePublished\s*\(/.test(line) && !['lang-bench/lib/published-registry.mjs', 'lang-explore/lib/leak-published-read.mjs', 'lang-bench/lib/push-inputs.mjs'].includes(file);
      const literal = /['"`][^'"`\n]*published\.json[^'"`\n]*['"`]/.test(line) && file !== 'lang-bench/lib/published-registry.mjs';
      if (lineSets || parser || literal) found.push(`${file}:${n}`);
    }
  }
  return found;
}

test('materialFor_is_the_only_caller_of_the_registrys_line_sets_and_one_parser_reads_the_registry_for_both_checks', () => {
  const texts = libTexts();
  assert.ok(texts.has('lang-explore/lib/leak-published-view.mjs') && regionOf(texts.get('lang-explore/lib/leak-published-view.mjs')) !== null, 'the scan found materialFor');
  assert.deepEqual(offences(texts), []);
});

test('The_road_scan_finds_a_planted_second_site_of_each_kind', () => {
  const texts = libTexts();
  const planted = new Map([...texts, ['lang-explore/lib/planted-a.mjs', 'const x = 1;\nconst lines = files.flatMap(f => [...f.registeredLines]);\n'], ['lang-bench/lib/planted-b.mjs', 'const r = parsePublished(text);\n'], ['lang-explore/lib/planted-c.mjs', "const p = path.join(root, 'inputs/published.json');\n"]]);
  assert.deepEqual(offences(planted), ['lang-explore/lib/planted-a.mjs:2', 'lang-bench/lib/planted-b.mjs:1', 'lang-explore/lib/planted-c.mjs:1']);
  const view = texts.get('lang-explore/lib/leak-published-view.mjs');
  const region = regionOf(view);
  const second = `${view}\nexport const peek = files => files[0].registeredLines;\n`;
  assert.ok(offences(new Map([...texts, ['lang-explore/lib/leak-published-view.mjs', second]])).length >= 1, `a second function of the view file that reads the line sets is found (materialFor is lines ${region.from}-${region.to})`);
});
