// The read-back's print (F3.S2, PR 7): for both sessions of the slot, each field the rules file names with its rows, a `=` where the stored value is the registered one and a `!` where it differs, and the lines the schedule's gate still waits for.
// Values are hashes, keys, paths and counts: no case, no trap and no witness is in a stored fact.
const clip = value => { const text = JSON.stringify(value) ?? 'undefined'; return text.length > 700 ? `${text.slice(0, 697)}...` : text; };

const rowLine = r => (r.same ? `    = ${r.what}: ${clip(r.stored)}` : `    ! ${r.what}: stored ${clip(r.stored)}, registered ${clip(r.expected)}`);

const statusWord = field => ({ same: 'same', refuted: 'DIFFERS (refuted)', 'not compared': `not compared (${field.note})` })[field.status];

const sessionLines = s => [`session ${s.rid} (${s.stack}, attempt ${s.attempt})`, ...s.fields.flatMap(f => [`  ${f.field}: ${statusWord(f)}`, ...f.rows.map(rowLine)])];

const LINE = 'YYYY-MM-DD | G-1 | holds|refuted | <rid> | <evidence path> | <who>';

/** What the schedule's gate still waits for: the lines named, or that none is awaited, or that the slot is no read-back slot. */
function gateLines(report) {
  if (!report.readbackSlot) return [`slot ${report.slot} is not a read-back slot of this series' schedule: no dated line is awaited`];
  if (report.awaiting.length === 0) return [`slot ${report.slot} is a read-back slot: both sessions that count have their dated read-back line (or the series is a rehearsal, which has no judge): none is awaited`];
  return [`slot ${report.slot} is a read-back slot: the schedule's gate waits for one dated line for each of ${report.awaiting.join(', ')}, written as ${LINE}`];
}

/** The printed read-back: a header, both sessions, the differing fields, the gate. `written` is `writeDerived`'s result. */
export function readbackLines({ report, written }) {
  const differing = report.sessions.flatMap(s => s.fields.filter(f => f.status === 'refuted').map(f => `${s.rid}: ${f.field}`));
  return [
    `read-back of slot ${report.slot} (round ${report.round}, task ${report.task}) of ${report.series}; tag ${report.tag.name} ${report.tag.commit.slice(0, 12)}`,
    ...report.sessions.flatMap(sessionLines),
    differing.length === 0 ? 'no field differs from the registered value' : `fields that differ: ${differing.join('; ')}`,
    ...gateLines(report), written.ok ? `written: ${written.value}` : 'not written',
  ];
}
