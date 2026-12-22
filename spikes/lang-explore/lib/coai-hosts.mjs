// The vendor host list of coai's box (E10 PR 1, spec 5): which hosts the proxy lets agy reach. The list is MEASURED (the proxy refuses everything on a first pass, the refused hosts are the candidates) and then written once to `inputs/coai-hosts.json`;
// nothing here starts a process. The list is exact names, not minimised: a host the measurement saw and the rules allow stays.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { EGRESS_HOSTS } from '../../minigit-bench/lib/egress-hosts.mjs';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';
import { INPUTS } from './paths.mjs';

export const COAI_HOSTS_FILE = path.join(INPUTS, 'coai-hosts.json');
/** Hosts that are never added, though they end in a vendor suffix: updates, telemetry, crash and log intake, downloads, storage. They are reported as `knownRefused`. */
export const DENY_PATTERNS = Object.freeze([/updat|telemetry|analytics|crash|firebaselogging|play\.googleapis\.com|dl\.google\.com|storage\.googleapis\.com|googleusercontent\.com/]);
const SHA256 = /^[0-9a-f]{64}$/;
const DATE = /^\d{4}-\d\d-\d\d$/;
const HOST = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/;

/** A host the vendor may be reached at: `*.googleapis.com`, `*.google.com` or `antigravity.google`. */
const VENDOR_SUFFIXES = Object.freeze(['.googleapis.com', '.google.com']);
const vendorName = host => host === 'antigravity.google' || VENDOR_SUFFIXES.some(s => host.endsWith(s));
export const candidateOk = host => typeof host === 'string' && HOST.test(host) && vendorName(host);
const denied = host => DENY_PATTERNS.some(p => p.test(host));
const sortedUnique = list => [...new Set(list)].sort();

/**
 * What one pass taught: from its egress log `lines`, the refused hosts (an `allow`ed one is not a new name) split three ways. `add`: a candidate the rules allow; `knownRefused`: any host the deny patterns hold back (a candidate or not: it stays refused, so it is no owner question);
 * `outside`: a host that is no candidate at all (the measurement stops on it: the owner decides). Each list is sorted and unique.
 */
export function measureStep({ lines, allow }) {
  const refused = sortedUnique(lines.filter(l => l?.verdict === 'refused' && typeof l.host === 'string').map(l => l.host)).filter(h => !allow.includes(h));
  const knownRefused = refused.filter(denied);
  const rest = refused.filter(h => !denied(h));
  return { add: rest.filter(candidateOk), knownRefused, outside: rest.filter(h => !candidateOk(h)) };
}

const isList = v => Array.isArray(v) && v.every(x => typeof x === 'string');
const isSorted = list => list.every((x, i) => i === 0 || list[i - 1] < x);

const SHAPE_CHECKS = Object.freeze([
  [o => DATE.test(o?.measuredOn ?? ''), 'measuredOn is not a date (YYYY-MM-DD)'],
  [o => SHA256.test(o?.coaiMcpSha256 ?? '') && SHA256.test(o?.agySha256 ?? ''), 'coaiMcpSha256 and agySha256 are not sha256 hex'],
  [o => typeof o?.agyVersion === 'string' && typeof o?.model === 'string', 'agyVersion and model are not text'],
  [o => Number.isInteger(o?.passes) && o.passes >= 2, 'passes is not a whole number of at least 2'],
  [o => isList(o?.hosts) && o.hosts.length > 0 && isList(o?.knownRefused), 'hosts is empty or hosts and knownRefused are not lists of text'],
]);

const HOST_CHECKS = Object.freeze([
  [h => !candidateOk(h), 'is not a vendor host'],
  [h => EGRESS_HOSTS.bare.includes(h) || EGRESS_HOSTS.process.includes(h), 'is already a host of an arm'],
  [h => denied(h), 'matches a deny pattern'],
]);

/** The problems of a hosts file as sentences (empty = sound): shape; sorted and unique; each host a candidate, in no arm's list and under no deny pattern. */
export function hostsFileProblems(obj) {
  const shape = SHAPE_CHECKS.filter(([holds]) => !holds(obj)).map(([, why]) => why);
  if (shape.length > 0) return shape;
  const order = [obj.hosts, obj.knownRefused].some(l => !isSorted(l)) ? ['hosts and knownRefused must be sorted with no duplicates'] : [];
  const each = obj.hosts.flatMap(h => HOST_CHECKS.filter(([bad]) => bad(h)).map(([, why]) => `host ${h} ${why}`));
  return [...order, ...each];
}

/** The measured hosts file: `ok(obj)` or `fail(sentence)` (a missing file says the measurement has not been run). */
export function loadCoaiHosts(file = COAI_HOSTS_FILE) {
  let obj;
  try {
    obj = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    return fail(e.code === 'ENOENT' ? `${file} does not exist: run explore.mjs coai-measure first` : `${file} cannot be read (${e.code ?? 'not JSON'})`);
  }
  const problems = hostsFileProblems(obj);
  return problems.length === 0 ? ok(Object.freeze(obj)) : fail(`${file}: ${problems.join('; ')}`);
}
