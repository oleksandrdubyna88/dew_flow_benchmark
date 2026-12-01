// A session's stored facts as the read-back reads them (F3.S2, PR 7): what the frozen harness stored per session (PR 3, item 11: `argv.json`, `harness/settings.json`, `plan.json`, `stage-facts.json`, `score/passes/*`) and the launch's read-back
// of the pair's masks (`<series>/readback/p<slot>-<utc>.json`). A stored field the read-back needs and does not find, or that the harness stored as `{ known: false, why }`, is a REFUSAL naming it, never a blank
// (`readback.missingField` of `pilot-rules.json`). `storedProblems` is the harness's own list of what a session's files lack.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { STORED_FIELDS, storedProblems } from '../../../spikes/lang-explore/lib/stage-facts.mjs';
import { jsonOr } from './session-facts.mjs';

/** The stored fields the read-back needs (`scoring.runSh` is the scoring's own). */
const NEEDED = Object.freeze(STORED_FIELDS.map(f => f.id).filter(id => id !== 'scoring.runSh'));

const textOrNull = file => { try { return readFileSync(file); } catch { return null; } };
const at = (object, dotted) => dotted.split('.').reduce((x, k) => (x === undefined || x === null ? undefined : x[k]), object);

const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);

/** The pass files of the session: `{ passes: [{ name, json }] (the completed ones, in name order), unreadable: [name] }`. A file that cannot be read or parsed, or is no object, is named: it is never read as "no completed pass". */
function passFiles(dir) {
  const folder = path.join(dir, 'score', 'passes');
  const names = existsSync(folder) ? readdirSync(folder).filter(n => n.endsWith('.json')).sort() : [];
  const read = names.map(name => ({ name, json: jsonOr(path.join(folder, name), null) }));
  return { passes: read.filter(p => isObject(p.json) && p.json.kind === 'completed'), unreadable: read.filter(p => !isObject(p.json)).map(p => p.name) };
}

/** The stored fields of the facts file that the harness stored as unknown: `[{ field, why }]`. */
const unknownFacts = facts => STORED_FIELDS.filter(f => f.file === 'stage-facts.json' && NEEDED.includes(f.id)).map(f => ({ field: f.id, value: at(facts, f.at) })).filter(x => x.value?.known === false).map(x => ({ field: x.field, why: x.value.why }));
const unknownBoxes = passes => passes.filter(p => p.json.box?.known === false).map(p => ({ field: 'pass.box', why: `${p.name}: ${p.json.box.why}` }));

/** The launch's read-back that holds `mask`: the latest `readback/p<slot>-<utc>.json` of the series that names it (the file is whole and never rewritten), or null. */
function launchReadbackFor({ series, slot, mask }) {
  const folder = path.join(series, 'readback');
  const names = existsSync(folder) ? readdirSync(folder).filter(n => n.startsWith(`p${slot}-`) && n.endsWith('.json')).sort() : [];
  return names.map(n => jsonOr(path.join(folder, n), null)).filter(j => j?.masks?.[mask] !== undefined).at(-1) ?? null;
}

/** The files the read-back reads of a session, as paths from the series (for the artefact's fingerprints). */
export const sessionFilesOf = rid => ['argv.json', 'harness/settings.json', 'plan.json', 'stage-facts.json', 'score/passes'].map(rel => path.join('s', rid, rel));

/** Refusals of the files a session must hold: `[sentence]`. */
function fileProblems({ session }) {
  const named = [['argv.json', session.argv], ['harness/settings.json', session.settings.json], ['plan.json', session.plan], ['stage-facts.json', session.facts]];
  return named.filter(([, value]) => value === null || value === undefined).map(([file]) => `${file} cannot be read`);
}

/** Every stored field the session lacks, as sentences naming each: the harness's own `storedProblems`, a field it stored as unknown, a file that is not there. */
function lacking({ dir, session }) {
  const files = fileProblems({ session });
  if (files.length > 0) return files;
  const stored = storedProblems(dir).filter(p => NEEDED.includes(p.field)).map(p => `${p.field} (${p.why})`);
  return [...stored, ...[...unknownFacts(session.facts), ...unknownBoxes(session.passes)].map(u => `${u.field} (stored as unknown: ${u.why})`)];
}

/** One session as the read-back reads it: `{ rid, stack, entry, argv, argvBytes, settings, plan, facts, passes, inputs, launchReadback, lacking: [sentence] }`. `inputs` is the series' `inputs.json`. */
export function readbackSession({ series, entry, slot }) {
  const dir = path.join(series, 's', entry.rid);
  const argvBytes = textOrNull(path.join(dir, 'argv.json'));
  const settingsBytes = textOrNull(path.join(dir, 'harness', 'settings.json'));
  const facts = jsonOr(path.join(dir, 'stage-facts.json'), null);
  const files = passFiles(dir);
  const session = {
    rid: entry.rid, stack: entry.stack, entry, argv: jsonOr(path.join(dir, 'argv.json'), null), argvBytes, settings: { bytes: settingsBytes, json: jsonOr(path.join(dir, 'harness', 'settings.json'), null) },
    plan: jsonOr(path.join(dir, 'plan.json'), null), facts, passes: files.passes, inputs: jsonOr(path.join(series, 'inputs.json'), null),
    launchReadback: launchReadbackFor({ series, slot, mask: facts?.launch?.affinity?.mask ?? entry.mask }),
  };
  const launch = session.launchReadback === null ? [`the launch's read-back readback/p${slot}-<utc>.json (no file of the slot names the mask ${facts?.launch?.affinity?.mask ?? entry.mask})`] : [];
  return { ...session, lacking: [...files.unreadable.map(n => `score/passes/${n} cannot be read or parsed`), ...lacking({ dir, session }), ...launch, ...(session.inputs === null ? ['the series\' inputs.json cannot be read'] : [])] };
}
