// What the command line of every tool outside the harness identity shares (F3.S2, PR 7; PRs 12 and 13 reuse it): the pre-registration's tag, the registered amendments' path, the refusal's shape and the flag parser. A tool's flags are
// named pairs; an unknown flag, a flag without its value and a missing required flag are each a refusal naming it.
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { EXIT } from '../../../spikes/minigit-bench/lib/bare-exit.mjs';
import { fail, ok } from '../../../spikes/minigit-bench/lib/result.mjs';
import { PREREG_DIR } from '../../../spikes/lang-explore/lib/stage-lists.mjs';

/** The tag that froze the registered rules, and the registered amendments' path in a checkout. */
export const PREREG_TAG = 'prereg/lang-v2-20261120';
export const AMENDMENTS_REL = `${PREREG_DIR}/amendments.md`;

/** How a tool ends on a refusal: exit 4 and one line naming the tool and the reason. */
export const refusalOf = (tool, sentence) => ({ exit: EXIT.config, lines: [`${tool} refuses: ${sentence}`] });

const badSentence = ([flag, value], flags) => `${flag}${value === undefined ? ' has no value' : ' is not a flag'}: the flags are ${Object.keys(flags).join(', ')}`;

const absentSentence = absent => `${absent.join(', ')} ${absent.length === 1 ? 'is' : 'are'} required`;

/** The flags of a command line, `flags` being `{ '--name': 'key' }` and `required` the keys that must be there: `ok({ key: value })` | `fail`. */
export function parseFlags({ argv, flags, required }) {
  const pairs = Array.from({ length: Math.ceil(argv.length / 2) }, (_, i) => [argv[2 * i], argv[2 * i + 1]]);
  const bad = pairs.find(([flag, value]) => flags[flag] === undefined || value === undefined);
  const found = Object.fromEntries(pairs.map(([flag, value]) => [flags[flag], value]));
  const absent = required.filter(key => found[key] === undefined);
  if (bad !== undefined) return fail(badSentence(bad, flags));
  return absent.length === 0 ? ok(found) : fail(absentSentence(absent));
}

/** Run `next(value)` after an ok result and give a failure back as it is; `result` may be a promise. */
export async function andThen(result, next) {
  const settled = await result;
  return settled.ok ? next(settled.value) : settled;
}

/** True when `metaUrl` is the file the process was started with (so a module runs its command only when it is the command). */
export function isMainModule(metaUrl) {
  try { return metaUrl === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; }
}

/**
 * Run a tool's work and let an unexpected failure through: it is logged with the exception first (`log`, the standard error by default) and rethrown, so the command ends non-zero with the stack. Malformed stored files are not this: they are
 * values at the place a file is read (`readback-absent.mjs`, `shapeProblems` of `session-facts.mjs`), so they end in a refusal sentence long before anything throws.
 */
export async function loggedRethrow(tool, work, log = line => process.stderr.write(`${line}\n`)) {
  try {
    return await work();
  } catch (e) {
    log(`${tool} failed unexpectedly: ${e?.stack ?? e}`);
    throw e;
  }
}
