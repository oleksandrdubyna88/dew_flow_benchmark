// The world of the report tests (F3.S3, fix/lang-v2-report-figures-contract and fix/lang-v2-report-blinding-limit): the extraction and the render over a fixture series, and the series of the spend test, shared by `report-contract.test.mjs` and `report-figures2.test.mjs`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tmpDir } from '../../../../spikes/minigit-bench/test/helpers.mjs';
import { extract } from '../extract.mjs';
import { render } from '../render.mjs';
import { defaultSpecs, recordFixture, specOf } from './fixture-record.mjs';

export const sectionOf = (text, n) => { const start = text.indexOf(`\n## ${n}. `); const next = text.indexOf('\n## ', start + 1); return text.slice(start, next === -1 ? undefined : next); };
export const rowsOf = (text, word) => text.split('\n').filter(l => new RegExp(`^\\| ${word} \\|`).test(l));

/** The extraction and the render of a fixture: `{ f, data, text, dataFile }`. */
export async function world(options = {}) {
  const f = await recordFixture(options);
  const done = await extract(f.options);
  assert.equal(done.exit, 0, done.lines.join('\n'));
  const r = render({ data: f.options.out, out: tmpDir('lv2-contract-out') });
  assert.equal(r.exit, 0, r.lines.join('\n'));
  return { f, dataFile: f.options.out, data: JSON.parse(readFileSync(f.options.out, 'utf8')), text: r.text };
}

/** The series of the spend test: a void (08 TS, 4 usd) with its re-run (1 usd, slot 6 unpaired), slot 2 loaded (foreign load), and the pilot side: two pilot sessions, the recorded A/A twin of the other stack (kind `pilot`) and an A/A twin. */
export const SPEND_EXTRA = Object.freeze([{ rid: 'pp1', kind: 'pilot', task: '10', stack: 'csharp', usd: 1 }, { rid: 'rt1', kind: 'pilot', task: '05', stack: 'csharp', usd: 4 }, { rid: 'aa1', kind: 'aa', task: '05', stack: 'node', usd: 16 }]);
export const LOADED = 'foreign load: 3 cpus busy';
export const spendSpecs = () => [
  ...defaultSpecs(({ task, stack }) => {
    if (task === '08' && stack === 'node') return { cls: 'void: contaminated', data: false, accepted: false, reach: true, usd: 4 };
    return task === '07' && stack === 'node' ? { runFlags: [LOADED], flags: [LOADED] } : {};
  }),
  specOf({ slot: 6, task: '08', stack: 'node', attempt: 2, usd: 1 }),
];
let spendWorld;
export const spendFixture = () => { spendWorld ??= world({ specs: spendSpecs(), extra: SPEND_EXTRA }); return spendWorld; };
