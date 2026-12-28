// Lowers this process — and every worker it starts — through this repository's one implementation
// (tools/shared/low-priority.mjs; it does nothing on CI).
//
//   node --import ./scripts/lower-priority.mjs --test --test-concurrency=8
import { lowerOwnPriority } from "../../../tools/shared/low-priority.mjs";

lowerOwnPriority();
