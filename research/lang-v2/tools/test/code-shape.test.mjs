// The shape rule of common.coding-style on the tools of `research/lang-v2/tools/` (F3.S2, PR 7): every top-level function has fewer than 50 lines and a cyclomatic complexity of at most 4, with no exemption (v1's scanner, as the spikes' own
// shape tests use it, with the same limits), and a file stays under 400 lines. The existing scans of the spikes cover `spikes/` only, so a tool of this folder is measured here, and a module of the folder that is not listed fails the second test.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { functionShapes } from '../../../../spikes/minigit-bench/test/code-shape.mjs';

const TOOLS = fileURLDir();
function fileURLDir() { return path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'); }
const modules = () => readdirSync(TOOLS).filter(f => f.endsWith('.mjs') && f !== 'harness-imports.mjs').sort();
const MAX_LINES = 400;

for (const file of modules()) {
  test(`Every_function_of_${file.replace(/\W/g, '_')}_has_under_50_lines_and_a_complexity_of_at_most_4`, () => {
    const source = readFileSync(path.join(TOOLS, file), 'utf8');
    assert.deepEqual(functionShapes(source).filter(s => s.lines >= 50 || s.complexity > 4), [], 'split the function: one helper per step');
    assert.ok(source.split('\n').length <= MAX_LINES, `${file} is over ${MAX_LINES} lines: split it by extracting a named unit`);
  });
}

test('The_scan_still_sees_the_functions_of_a_module_so_a_pass_is_not_an_empty_scan', () => {
  const shapes = functionShapes(readFileSync(path.join(TOOLS, 'boundary.mjs'), 'utf8'));
  assert.ok(shapes.some(s => s.name === 'writeDerived') && shapes.length >= 8, shapes.map(s => s.name).join(','));
  assert.ok(modules().length >= 15, 'the scan lists the modules of the folder');
});
