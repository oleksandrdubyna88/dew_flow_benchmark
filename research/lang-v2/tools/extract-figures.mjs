// The figures of the data file (F3.S3, PR 13, item 3): the primary reading and the revised reading, each over all the pairs and without the flagged ones, by the same functions (`figuresOf`) over the same sessions and the same costs; only `accepted`
// (and the verdict counted) is the revised file's in the revised reading. The rows the figures read are `{ entry, record, verdict, accepted }`. Pure.
import { figuresOf } from './record-figures.mjs';
import { KINDS } from './record-constants.mjs';

const TASKS = Object.freeze(Object.values(KINDS).flat().toSorted());

/** The rows of a reading: `primary` takes the record's own verdict and acceptance, `revised` the adjudication's for a data session (a void keeps what it has). */
export function figureRows({ sessions, adjudication, reading }) {
  return sessions.map(({ row, record, entry }) => {
    const revised = reading === 'revised' && row.data ? adjudication.byRid[row.rid] : undefined;
    return { entry, record, verdict: revised?.verdict ?? row.verdict, accepted: revised?.accepted ?? row.accepted };
  });
}

/** `{ primary: { all, withoutFlagged }, revised: { all, withoutFlagged } }`. `flagged` are the slots a "without" line leaves out, `models` the models of the series' data attempts (`tokenModelsOf`, computed once by the caller). */
export function figuresOfReadings({ sessions, adjudication, flagged, models }) {
  const keep = row => !flagged.includes(row.entry.pair);
  const reading = name => {
    const rows = figureRows({ sessions, adjudication, reading: name });
    const call = filter => figuresOf({ rows, tasks: TASKS, kinds: KINDS, acceptedOf: r => r.accepted, models, ...(filter ? { keep } : {}) });
    return { all: call(false), withoutFlagged: call(true) };
  };
  return { primary: reading('primary'), revised: reading('revised') };
}
