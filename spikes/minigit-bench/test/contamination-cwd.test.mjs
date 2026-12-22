// The ordered pass over a shell command that gives every simple command the directory it runs in (lib/contamination-cwd.mjs): the one tracker the path rules and the link rules read.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { absOf, resolvable, shellSteps } from '../lib/contamination-cwd.mjs';

const ctx = Object.freeze({ treeRoot: '/h/work', home: '/home/u', boxHome: '/h/home' });
const dirs = command => shellSteps(command, ctx).map(s => [s.words[0], s.cwd]);

test('Each_simple_command_has_the_directory_the_cds_before_it_left', () => {
  assert.deepEqual(dirs('ls; cd src && cat a; cd /usr/lib && ls ../x; cd .. ; ls'), [['ls', '/h/work'], ['cd', '/h/work'], ['cat', '/h/work/src'], ['cd', '/h/work/src'], ['ls', '/usr/lib'], ['cd', '/usr/lib'], ['ls', '/usr']]);
  assert.deepEqual(dirs('cd /tmp\nls'), [['cd', '/h/work'], ['ls', '/tmp']], 'a newline ends a command');
});

test('A_cd_step_says_where_it_moves_to_and_no_other_step_does', () => {
  const [ls, cd, home, bare, flag] = shellSteps('ls; cd /x; cd ~/y; cd; cd -P /z', ctx);
  assert.equal(ls.cd, undefined);
  assert.deepEqual([cd.cd, home.cd, bare.cd, flag.cd], [{ to: '/x' }, { to: '/h/home/y' }, { to: '/h/home' }, { to: '/z' }], '~ and a bare cd are the BOX home');
});

test('A_directory_the_scan_cannot_place_is_unknown_until_a_cd_to_a_known_one', () => {
  for (const unknown of ['cd -', 'cd $OLDPWD', 'cd "$d"', 'cd $(mktemp -d)', 'cd src/*', 'cd ~root', 'popd', 'pushd', 'pushd +1']) {
    assert.deepEqual(dirs(`${unknown} && ls && cd /usr && ls && cd lib && ls`).map(x => x[1]), [ctx.treeRoot, null, null, '/usr', '/usr', '/usr/lib'], unknown);
  }
  assert.deepEqual(dirs('cd - && cd /x && ls').map(x => x[1]), [ctx.treeRoot, null, '/x']);
  assert.deepEqual(dirs('cd $d && ls ../x && cd rel && ls').map(x => x[1]), [ctx.treeRoot, null, null, null], 'a relative cd from an unknown directory stays unknown');
});

test('pushd_moves_like_cd_and_the_cd_options_are_no_directory', () => {
  assert.deepEqual(dirs('pushd /a > /dev/null && ls; cd -L b && ls; cd -- /c && ls').map(x => x[1]), [ctx.treeRoot, '/a', '/a', '/a/b', '/a/b', '/c']);
});

test('A_group_keeps_its_cd_to_itself_and_a_command_substitution_is_no_group', () => {
  assert.deepEqual(dirs('(cd /a && ls); ls').map(x => x[1]), [ctx.treeRoot, '/a', ctx.treeRoot], 'the directory before the group is back at its )');
  assert.deepEqual(dirs('(cd /a; (cd b; ls); ls); ls').map(x => x[1]), [ctx.treeRoot, '/a', '/a/b', '/a', ctx.treeRoot]);
  assert.deepEqual(dirs('cd /a && echo $(date) && ls').map(x => x[1]), [ctx.treeRoot, '/a', '/a'], 'the ) of $(date) closes no group');
});

test('A_word_is_placed_from_the_directory_or_by_its_own_root_and_unplaced_when_relative_in_an_unknown_directory', () => {
  assert.equal(absOf('x/../y', '/a', ctx), '/a/y');
  assert.equal(absOf('/z', '/a', ctx), '/z');
  assert.equal(absOf('~/q', '/a', ctx), '/h/home/q');
  assert.equal(absOf('${HOME}/q', null, ctx), '/h/home/q', 'a rooted word needs no directory');
  assert.equal(absOf('/z', null, ctx), '/z');
  assert.equal(absOf('y', null, ctx), null);
  assert.deepEqual(['$d', '*.ts', '$(x)', '~root', 'a b'].map(w => resolvable(w)), [false, false, false, false, true]);
  assert.deepEqual(['$HOME/x', '${HOME}', '~/x'].map(w => resolvable(w)), [true, true, true]);
});

// Linear, not quadratic: the CPU time for n segments against the CPU time for n / SIZE_FACTOR, the best of five runs each. CPU time leaves out the time the
// process waits while others run, and a ratio leaves out the host's speed, so together they state the guarantee (about 4 when linear, about 16 when every
// segment copies the steps before it, and more than 30 at this size), where a fixed 500 ms of wall time failed on a loaded host (574 ms, 2026-12-02).
const LINEAR_GROWTH = 8;
const SEGMENTS = 30000;
const SIZE_FACTOR = 4;
const ROUNDS = 5;
const commandOf = n => Array.from({ length: n }, (_, i) => `echo ${i}`).join(' && ');

/** The CPU time (user and system) of one `run(size)`, in microseconds. */
const cpuTimed = (run, size) => { const started = process.cpuUsage(); run(size); const used = process.cpuUsage(started); return used.user + used.system; };

/** The best CPU time of each size, the sizes measured in turn round by round: `[best of small, best of large]`. */
function bestInTurn(run, small, large) {
  const rounds = Array.from({ length: ROUNDS }, () => [cpuTimed(run, small), cpuTimed(run, large)]);
  return [Math.min(...rounds.map(r => r[0])), Math.min(...rounds.map(r => r[1]))];
}

/** The CPU-time growth of `stepper` (a command -> its steps) from n / SIZE_FACTOR to n segments. */
function growthOf(stepper, n) {
  const small = n / SIZE_FACTOR;
  const commands = new Map([small, n].map(size => [size, commandOf(size)]));
  const run = size => assert.equal(stepper(commands.get(size)).length, size);
  for (const size of commands.keys()) run(size); // untimed runs of both sizes first: otherwise the first timed run is also the compiler's warm-up (a ratio of about 6, not about 4.4)
  const [smallUs, largeUs] = bestInTurn(run, small, n);
  return largeUs / smallUs;
}

test('A_command_of_many_segments_is_stepped_in_linear_time', () => {
  const ratio = growthOf(command => shellSteps(command, ctx), SEGMENTS);
  assert.ok(ratio < LINEAR_GROWTH, `${SIZE_FACTOR}x the segments took ${ratio.toFixed(1)}x the CPU time: copying the steps again at every segment grows more than 30x at this size`);
});

// The refuted approach, kept so a reader sees what the bound rejects: every segment copies the steps before it. The growth shows only at scale (CPU time,
// 2026-12-02: about 7.5x at 8,000 segments, under the bound; 24x to 29x at 16,000; 31x to 45x at 30,000), so it is measured at 16,000: far over the bound in about 4 s.
const REFUTED_SEGMENTS = 16000;
const copyingAtEverySegment = command => shellSteps(command, ctx).reduce((copy, step) => [...copy, step], []);

test('The_steps_copied_again_at_every_segment_would_grow_far_beyond_the_bound', () => {
  const ratio = growthOf(copyingAtEverySegment, REFUTED_SEGMENTS);
  assert.ok(ratio >= LINEAR_GROWTH, `copying at every segment grew only ${ratio.toFixed(1)}x for ${SIZE_FACTOR}x the segments: the bound of ${LINEAR_GROWTH} would not catch it`);
});
