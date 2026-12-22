// G-19 of the GO table (plan entry 12.2, epoch 13; F3.S2, PR 7c): the recorded A/A of the other stack. Two sessions of the A/A's task in the stack the A/A does not run, twin `a` on mask A and `b` on mask B, run after the pilot
// pairs. The row prints, for the A/A's twins and for the recorded twins, each twin's wall, cost, output tokens and the share of its wall that no category holds, and per stack the ratio of the larger twin to the smaller. It is
// `recorded`, never gating: it is not in the tag's rules file, GO does not read it, and a twin that is missing or void is recorded as missing. Pure over the facts of `pilot-context.mjs`.
import { leaf } from '../../../spikes/minigit-bench/lib/aa-check.mjs';
import { shapeProblems } from './session-facts.mjs';

const TITLE = 'the recorded A/A of the other stack: each stack\'s twin spread (entry 12.2; recorded, never gating)';

const num = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** The output tokens of a session: `cost.tokens` is per model (`{ <model>: { input, output, cacheRead, cacheWrite } }`), so the sum over its models, or null when it has no model or a model lacks the figure (absent is not zero). */
function outputOf(byModel) {
  const outputs = Object.values(byModel ?? {}).map(m => num(m?.output));
  return outputs.length === 0 || outputs.includes(null) ? null : outputs.reduce((a, b) => a + b, 0);
}

/** The figures of one twin: `{ wallMs, usd, outputTokens, unattributed }`, each a number or null (absent is not zero). */
function figuresOf(f) {
  const wallMs = num(leaf(f.record, 'time', 'wallMs'));
  const gap = num(leaf(f.record, 'time', 'partition')?.unattributed);
  return { wallMs, usd: num(leaf(f.record, 'cost', 'brokerUsd')), outputTokens: outputOf(leaf(f.record, 'cost', 'tokens')), unattributed: wallMs > 0 && gap !== null ? gap / wallMs : null };
}

/** A twin G-19 can show: its record is readable (a malformed one is recorded as missing here, and never refuses the registered table) and its class is `completed`. */
const isData = f => shapeProblems([f]).length === 0 && f.record?.class === 'completed';

const shown = (value, text) => (value === null ? '—' : text(value));

const twinText = (twin, f) => {
  const x = figuresOf(f);
  return `${twin} ${f.rid}: wall ${shown(x.wallMs, v => `${(v / 60000).toFixed(1)} min`)}, ${shown(x.usd, v => `$${v.toFixed(4)}`)}, output ${shown(x.outputTokens, v => `${v} tokens`)}, unattributed ${shown(x.unattributed, v => `${(v * 100).toFixed(1)} %`)}`;
};

/** The ratio of the larger to the smaller of two figures, or null when one is missing or zero. */
const ratioOf = (a, b) => (a === null || b === null || Math.min(a, b) <= 0 ? null : Math.max(a, b) / Math.min(a, b));

const spreadText = (a, b) => {
  const [x, y] = [figuresOf(a), figuresOf(b)];
  const parts = [['wall', ratioOf(x.wallMs, y.wallMs)], ['cost', ratioOf(x.usd, y.usd)], ['output', ratioOf(x.outputTokens, y.outputTokens)], ['unattributed', ratioOf(x.unattributed, y.unattributed)]];
  return `spread ${parts.map(([name, r]) => `${name} ${shown(r, v => `${v.toFixed(2)}x`)}`).join(', ')}`;
};

/** The last attempt of each twin, `a` and `b`, among the facts (undefined for a twin with none). */
const twinsOf = facts => ['a', 'b'].map(twin => facts.filter(f => f.entry.twin === twin).toSorted((p, q) => p.entry.attempt - q.entry.attempt).at(-1));

/** Why a twin's figures are not shown: its class, and whether its record could be read. */
const notShown = (twin, f) => `${twin} ${f.rid}: ${f.record?.class ?? 'no class'}${shapeProblems([f]).length === 0 ? '' : ', record unreadable'}`;

/** One twin's part of the sentence: no session, its figures, or why they are not shown. */
function lineOf(twin, f) {
  if (f === undefined) return `${twin}: no session`;
  return isData(f) ? twinText(twin, f) : notShown(twin, f);
}

/** One stack's sentence: both twins with data give their figures and the spread; a twin without a session or without data is recorded as missing. */
function stackText({ stack, facts }) {
  const twins = twinsOf(facts);
  const missing = ['a', 'b'].filter((twin, i) => twins[i] === undefined || !isData(twins[i]));
  const lines = twins.map((f, i) => lineOf('ab'[i], f));
  return `${stack}: ${lines.join('; ')}; ${missing.length === 0 ? spreadText(twins[0], twins[1]) : `recorded as missing: twin ${missing.join(', ')}`}`;
}

/**
 * The G-19 row: `{ id, title, verdict: 'recorded', observed, replacing: null, stopIfRefuted: false }`. `aa` is the A/A's twins' facts (the last attempts), `recorded` the recorded twins' facts, `stacks` `{ aa, recorded }` their stacks.
 */
export function g19Row({ aa, recorded, stacks }) {
  const observed = recorded.length === 0
    ? `recorded as missing: the recorded A/A (${stacks.recorded}) has no session; ${stackText({ stack: stacks.aa, facts: aa })}`
    : [stackText({ stack: stacks.aa, facts: aa }), stackText({ stack: stacks.recorded, facts: recorded })].join(' | ');
  return { id: 'G-19', title: TITLE, verdict: 'recorded', observed, replacing: null, stopIfRefuted: false };
}
