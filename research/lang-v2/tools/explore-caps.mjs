// `explore.json` as it is in force (F3.S2, PR 7 review, round 2): the file is read at the tag, and ONLY its two cap fields, `caps.wallMs` and `caps.stallMs`, are taken from the checkout (the one `caps` line of the amendments changes those two and
// `stage-sync` carries them; every other field is the tag's: `cli.version`, `locale`, `caps.capUsd`, the task configuration). The overlay is the harness's own, `withWallAndStall` of `stage-branch.mjs`, which writes the two values into the tag's text and
// refuses a result that differs from it in anything else. The artefact names both sources: `tag:<file>` and `checkout:<file>` with the fields taken from it.
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { withWallAndStall } from '../../../spikes/lang-explore/lib/stage-branch.mjs';
import { fingerprintInForce, readInForce } from './in-force.mjs';
import { fingerprintOfTagText } from './reads.mjs';

export const CAP_FIELDS = Object.freeze(['caps.wallMs', 'caps.stallMs']);

const isCap = v => Number.isFinite(v) && v > 0;

/** The three reads of the file: the tag's text and bytes and the checkout's: `ok({ text, bytes, checkout })` | the first `fail`. */
async function sourcesOf({ reader, root, file }) {
  const [text, bytes, checkout] = [await reader.text(file), await reader.bytes(file), readInForce({ root, file })];
  const refused = [text, bytes, checkout].find(r => !r.ok);
  return refused ?? ok({ text: text.value, bytes: bytes.value, checkout: checkout.value });
}

const capsProblem = (caps, file) => (isCap(caps?.wallMs) && isCap(caps?.stallMs) ? null : `${file} in the checkout states no positive caps.wallMs and caps.stallMs: the two caps are the only fields read from it`);

/** `ok({ json, fingerprints })` | `fail`: the tag's `file` with the checkout's two caps written into it. */
export async function exploreWithCaps({ reader, root, file }) {
  const sources = await sourcesOf({ reader, root, file });
  if (!sources.ok) return sources;
  const { text, bytes, checkout } = sources.value;
  const problem = capsProblem(checkout.json.caps, file);
  const overlaid = problem === null ? withWallAndStall(text, { wallMs: checkout.json.caps.wallMs, stallMs: checkout.json.caps.stallMs }) : fail(problem);
  const fingerprints = [fingerprintOfTagText({ file, bytes }), { ...fingerprintInForce(checkout), fields: [...CAP_FIELDS] }];
  return overlaid.ok ? ok({ json: JSON.parse(overlaid.value), fingerprints }) : overlaid;
}
