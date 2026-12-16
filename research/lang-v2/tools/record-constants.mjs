// What the record tools share (F3.S3, PR 13): the stacks, the two kinds of task and the known and original tasks as the pre-registration's claim names them (`analysis-contract.md`, the claim and its stated limit: five pairs per task over six tasks of two
// kinds; two known tasks, 05 and 06, and four original ones, 04, 07, 08 and 10), the seven measures of the parent's section 9 and the words of the five cases of a ratio. No figure of a result is here.
export const STACK_IDS = Object.freeze(['csharp', 'node']);
export const KINDS = Object.freeze({ daemon: Object.freeze(['05', '07', '10']), web: Object.freeze(['04', '06', '08']) });
export const KNOWN_TASKS = Object.freeze(['05', '06']);
export const ORIGINAL_TASKS = Object.freeze(['04', '07', '08', '10']);

/** The measures, in the order the report shows them: the cost per correct solution and the same with the voids, the success rate, the tokens and the three times. `label` is what the report prints and `means` what the heading says the measure is. */
export const MEASURES = Object.freeze([
  { id: 'cpc', label: 'CPC', means: 'the cost of the data attempts per accepted attempt; the voids are not in it' },
  { id: 'cpcAll', label: 'CPC_all', means: 'the cost of every attempt, the voids included, per accepted attempt' },
  { id: 'successRate', label: 'success rate', means: 'accepted attempts over data attempts' },
  { id: 'tokens', label: 'tokens', means: 'the tokens of the data attempts per accepted attempt' },
  { id: 'wallMs', label: 'wall', means: 'the wall time of the data attempts per accepted attempt' },
  { id: 'modelApiMs', label: 'model_api', means: 'the model API time of the data attempts per accepted attempt' },
  { id: 'activeMinusModelApiMs', label: 'active − model_api', means: 'the active time less the model API time of the data attempts per accepted attempt' },
].map(Object.freeze));
export const MEASURE_IDS = Object.freeze(MEASURES.map(m => m.id));

/** The five cases of a ratio (the parent's section 9) and the case a figure that is not known makes. */
export const CASES = Object.freeze({ defined: 'defined', tsNone: 'ts-none', csNone: 'cs-none', neither: 'neither', notRun: 'not-run', unknown: 'unknown' });

/** The run-map class of a void whose scoring the environment exhausted, and the verdict words the record counts. */
export const UNSCORED_CLASS = 'void: unscored environment';
export const VERDICT_WORDS = Object.freeze(['accepted', 'rejected', 'intermittently incorrect', 'unscored: environment']);

/** The memory causes of a case that ended `memory limit` and the two flags of the harness (`rs_abort.py`); `COUNT_KEYS` are the keys of a memory count, in the order the report shows them. */
export const CAUSES = Object.freeze({ kernelKill: 'kernel kill', dotnetAbort: '.NET abort', v8Abort: 'V8 abort', unattributed: 'unattributed' });
export const FLAG_NAMES = Object.freeze(['abortBelowEvidence', 'childAbortLine']);
export const COUNT_KEYS = Object.freeze([...Object.values(CAUSES), ...FLAG_NAMES]);
