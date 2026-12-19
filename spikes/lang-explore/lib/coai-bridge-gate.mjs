// The one queue of the coai bridge when a private copy is in use (E10 PR 2, spec 6): a checked call of a refreshing tool waits for its turn, and at its turn the bridge refreshes the copy, forwards the call and waits for the reply. One call at a time for the
// whole session, because a refresh under a round that still runs could only break that round. The queue moves on when the step ends, or after `holdMs` (the call is then logged `gate-timeout`; a late reply is still delivered by the bridge). Pure scheduling:
// the bridge gives the steps.
import { COPY_SENTENCES, boundSentence } from './coai-copy-box.mjs';

/** `holdMs` after which the queue moves on; `onHold(info)` and `onError(error)` are the bridge's log calls. `run` never rejects. */
export class Gate {
  #tail = Promise.resolve();
  #closed = false;

  constructor({ holdMs, onHold, onError }) {
    this.holdMs = holdMs;
    this.onHold = onHold;
    this.onError = onError;
  }

  /** Queue `step` (it runs at its turn); a closed gate runs `skip` at the turn instead. -> a promise that settles when the queue has moved on past this call. */
  run({ info, step, skip }) {
    const turn = this.#tail.then(() => (this.#closed ? skip() : this.#held(info, step()))).catch(e => this.onError(e));
    this.#tail = turn;
    return turn;
  }

  /** No new step starts from now on; the calls that wait run their `skip`. */
  close() {
    this.#closed = true;
  }

  async #held(info, work) {
    let timer = null;
    const guarded = Promise.resolve(work).catch(e => this.onError(e));
    const hold = new Promise(resolve => {
      timer = setTimeout(() => { this.onHold(info); resolve(); }, this.holdMs);
    });
    try {
      await Promise.race([guarded, hold]);
    } finally {
      clearTimeout(timer);
    }
  }
}

const COPY_RULES = new Set(['copy-shape', 'copy-bound', 'copy-torn', 'copy-verify', 'copy-error', 'copy-recover', 'copy-abort']);

/** The rule a refresh's answer ends in: `null` for a good one (`{ ok: true }`); a refusal's own rule when it is one of the copy rules; anything else (no answer, a wrong shape, an unknown rule) is `copy-error`. */
export const ruleOfRefresh = answer => (answer?.ok === true ? null : COPY_RULES.has(answer?.reason) ? answer.reason : 'copy-error');

/** Spec 6 step 4: a `repoPath` under `wt` whose worktree is not in the new copy is `copy-shape`. `anchor` is the real path of the checked repository, `realWt` the real path of `wt`, `names` the worktrees of the new copy (`undefined`: the refresh does not say, so nothing is checked). */
const nameUnder = (anchor, realWt) => (anchor !== null && realWt !== null && anchor.startsWith(`${realWt}/`) ? anchor.slice(realWt.length + 1).split('/')[0] : null);
export const worktreeMissing = ({ anchor, realWt, names }) => {
  const name = nameUnder(anchor, realWt);
  return Array.isArray(names) && name !== null && !names.includes(name);
};

/** The sentence of a copy rule, for the refusal the agent reads; `copy-bound` takes the sentence of the bound that was reached (`bound`). */
export const sentenceOf = (rule, bound = null) => (rule === 'copy-bound' ? boundSentence(bound) : COPY_SENTENCES[rule] ?? null);
