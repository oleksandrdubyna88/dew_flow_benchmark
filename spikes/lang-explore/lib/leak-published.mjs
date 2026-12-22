// The registry of published material, for the explore spike (plan research/PLAN_lang_comparison_v2_publication.md, §5): this module is the name `leakcheck` and the two verbs import. The ONE parser is written in the bench's library
// (`spikes/lang-bench/lib/published-registry.mjs`), because the push check, which lives in the bench, reads the same registry through the same parser, and the bench never imports the engine (`quick-contract.test.mjs`: "the bench is the base").
export * from '../../lang-bench/lib/published-registry.mjs';
