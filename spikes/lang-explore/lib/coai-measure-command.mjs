// `explore.mjs coai-measure --live --quiet-confirmed` (E10 PR 1, spec 5): measure which hosts agy needs inside coai's box and publish `inputs/coai-hosts.json`. IT CALLS THE VENDOR WITH THE OPERATOR'S agy LOGIN (a per-pass copy), so it refuses
// without both flags, without the pin, without a standard agy login younger than 10 minutes, and it checks at the end that the operator's login files are unchanged and that the host's own agy still works.
//
// Seams (tests, never the vendor): `io.seams` replaces any of `prerequisites(home, now)`, `fingerprints(home)`, `makePass(options)` (-> the `runPass` of `measureHosts`) and `afterChecks({ home, before, io })` (-> whether the end checks passed); `io.hostsFile` is where the list is published.
import { closeSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { COAI_HOSTS_FILE, hostsFileProblems } from './coai-hosts.mjs';
import { hostAgyCheck } from './coai-launch.mjs';
import { agyLoginFile, loginFingerprint, stageAgyLogin, storeUnchanged } from './coai-login.mjs';
import { livePass } from './coai-measure-pass.mjs';
import { measureHosts } from './coai-measure.mjs';
import { coaiPinProblems, loadCoaiPin } from './coai-pin.mjs';
import { loadCoaiSettings } from './coai-settings.mjs';

const EXIT = Object.freeze({ done: 0, stop: 2, config: 4, failed: 5 });
const FRESH_LOGIN_MS = 10 * 60 * 1000;
const CODEX_LOGIN_PARTS = Object.freeze(['.codex', 'auth.json']);

const needFlags = values => (values.live === true && values['quiet-confirmed'] === true ? null : 'coai-measure calls the vendor: it needs both --live and --quiet-confirmed (the machine is quiet, the owner said go)');

/** The login the passes will copy: a standard sign-in, younger than 10 minutes. `ok(facts)` or `fail(sentence)`; the descriptor is closed at once. */
function freshLogin(home, now) {
  const staged = stageAgyLogin({ operatorHome: home });
  if (!staged.ok) return staged;
  closeSync(staged.value.fd);
  const age = now - staged.value.facts.mtimeMs;
  return age <= FRESH_LOGIN_MS ? ok(staged.value.facts) : fail(`the agy login is ${Math.round(age / 60000)} minutes old: run agy on the host once (it renews the login), then run this again within 10 minutes`);
}

/** The pin, loaded and in place under `home`: `ok(pin)` or `fail(sentence)`. */
function pinInPlace(home) {
  const pin = loadCoaiPin();
  if (!pin.ok) return pin;
  const problems = coaiPinProblems({ pin: pin.value, home });
  return problems.length > 0 ? fail(`the pinned programs are not in place: ${problems.join('; ')}`) : pin;
}

/** Everything that must hold before the vendor is called: `ok({ pin, view, facts })` or `fail(sentence)`. */
function prerequisites(home, now) {
  const pin = pinInPlace(home);
  const view = pin.ok ? loadCoaiSettings() : pin;
  const facts = view.ok ? freshLogin(home, now) : view;
  return facts.ok ? ok({ pin: pin.value, view: view.value, facts: facts.value }) : facts;
}

const stamp = date => date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '').replace('T', '-');
/** The sha256 of the operator's two login files, in memory only: `ok({ agy, codex })` (each `ok(hex|null)`) or `fail`. */
function fingerprints(home) {
  const both = { agy: loginFingerprint(agyLoginFile(home)), codex: loginFingerprint(path.join(home, ...CODEX_LOGIN_PARTS)) };
  return both.agy.ok && both.codex.ok ? ok(both) : fail('an operator login file cannot be fingerprinted');
}

/** Publish `inputs/coai-hosts.json` atomically: a temporary file beside it, then a rename. Only a file that `hostsFileProblems` accepts. */
export function publishHosts(candidate, file = COAI_HOSTS_FILE) {
  const problems = hostsFileProblems(candidate);
  if (problems.length > 0) return fail(`the measured file is not sound: ${problems.join('; ')}`);
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(candidate, null, 2)}\n`, { flag: 'wx' });
  renameSync(temporary, file);
  return ok(file);
}

const candidateOf = ({ found, pin, measuredOn }) => ({
  measuredOn, coaiMcpSha256: pin.coaiMcp.files[pin.coaiMcp.exe], agyVersion: pin.agy.version, agySha256: pin.agy.sha256, model: found.model, hosts: found.hosts, knownRefused: found.knownRefused, passes: found.passes,
});

const sayChecks = (io, agy, codex) => io.say(`operator login files unchanged: agy ${agy.ok ? 'yes' : agy.reason}; codex ${codex.ok ? 'yes' : codex.reason}`);
const hostPassed = host => host.ok && host.value.passed;
const hostLine = host => (hostPassed(host) ? 'passed' : `FAILED (${host.ok ? `exit ${host.value.exit}` : host.reason})`);

/** Step 7: the operator's login files are as they were, and the host's agy still works. Prints both lines; true only when both are fine. */
async function afterChecks({ home, before, io }) {
  const agy = storeUnchanged(before.agy.value, agyLoginFile(home));
  const codex = storeUnchanged(before.codex.value, path.join(home, ...CODEX_LOGIN_PARTS));
  sayChecks(io, agy, codex);
  const host = await hostAgyCheck({ operatorHome: home });
  io.say(`host agy check: ${hostLine(host)}`);
  return agy.ok && codex.ok && hostPassed(host);
}

const REAL_STEPS = Object.freeze({ prerequisites, fingerprints, makePass: livePass, afterChecks });

/** The measurement itself, in a new run folder: -> `ok({ found, checksOk })` or the stop. */
async function measureRun({ io, need, before, now, steps }) {
  const runDir = path.join(io.home, 'rsd', 'lang-v2', 'engage', `measure-${stamp(new Date(now))}`);
  mkdirSync(runDir, { recursive: true, mode: 0o700 });
  const runPass = steps.makePass({ home: io.home, nodeDir: path.dirname(path.dirname(process.execPath)), pin: need.pin, view: need.view, runDir });
  const found = await measureHosts({ runPass, say: io.say });
  return { found, checksOk: await steps.afterChecks({ home: io.home, before, io }) };
}

/** Write the file after a passing measurement AND passing end checks; -> the exit code. A failed end check (a login file changed, the host's agy broken) publishes nothing and leaves an old file as it was. */
function publishRun({ io, found, need, now, checksOk }) {
  if (!checksOk) {
    io.say('hosts not published: an end check failed (the operator login files changed, or the host agy does not work); an existing hosts file is untouched');
    return EXIT.failed;
  }
  const published = publishHosts(candidateOf({ found, pin: need.pin, measuredOn: new Date(now).toISOString().slice(0, 10) }), io.hostsFile ?? COAI_HOSTS_FILE);
  io.say(published.ok ? `hosts published: ${published.value}` : published.reason);
  return published.ok ? EXIT.done : EXIT.failed;
}

/** Step 1: the flags, the pin, the settings, a fresh login, the fingerprints of the operator's two login files. -> `ok({ need, before })` or `fail(sentence)`. */
function begin(values, io, now, steps) {
  const flags = needFlags(values);
  const need = flags === null ? steps.prerequisites(io.home, now) : fail(flags);
  const before = need.ok ? steps.fingerprints(io.home) : need;
  return before.ok ? ok({ need: need.value, before: before.value }) : before;
}

/** `coai-measure --live --quiet-confirmed` -> exit code. */
export async function cmdCoaiMeasure(values, io) {
  const now = (io.nowFn ?? Date.now)();
  const steps = { ...REAL_STEPS, ...io.seams };
  const start = begin(values, io, now, steps);
  if (!start.ok) { io.say(start.reason); return EXIT.config; }
  const { found, checksOk } = await measureRun({ io, need: start.value.need, before: start.value.before, now, steps });
  if (!found.ok) { io.say(`coai-measure stopped: ${found.reason}`); return EXIT.stop; }
  return publishRun({ io, found: found.value, need: start.value.need, now, checksOk });
}

export { EXIT as COAI_MEASURE_EXIT };
