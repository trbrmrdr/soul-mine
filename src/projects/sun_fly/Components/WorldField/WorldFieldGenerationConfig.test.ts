import {
    createWorldFieldGenerationDefaults,
    ensureWorldFieldGenerationConfig,
    normalizeWorldFieldGenerationConfig,
    normalizeWorldFieldGenerationConfigInPlace,
    WORLD_FIELD_GENERATION_LIMITS,
} from "./WorldFieldGenerationConfig";

const assert = (condition: unknown, message: string) => {
    if (!condition) throw new Error(message);
};

const defaults = createWorldFieldGenerationDefaults();
assert(defaults.frame_budget_ms > 0, "default scheduler budget must advance");
assert(defaults.sample_batch_size > 0, "default sample batch must advance");
assert(defaults.max_completed_chunks_per_frame > 0, "default completion cap must advance");
assert(defaults.lru_capacity > 0, "default LRU must be enabled");
assert(defaults.lru_capacity_bytes === 0, "default optional byte cap must be disabled");

const legacyHost: { generation?: Record<string, number> } = {};
const migrated = ensureWorldFieldGenerationConfig(legacyHost);
assert(legacyHost.generation === migrated, "legacy host must receive the canonical nested object");
assert(migrated.frame_budget_ms === defaults.frame_budget_ms, "legacy host must receive defaults");

const target = {
    frame_budget_ms: -4,
    sample_batch_size: 17.6,
    max_completed_chunks_per_frame: 1000,
    lru_capacity: -1,
    lru_capacity_bytes: Number.POSITIVE_INFINITY,
};
const identity = normalizeWorldFieldGenerationConfigInPlace(target);
assert(identity === target, "in-place normalization must preserve config identity");
assert(target.frame_budget_ms === WORLD_FIELD_GENERATION_LIMITS.frame_budget_ms.min,
    "frame budget must clamp to its minimum");
assert(target.sample_batch_size === 18, "sample batch must normalize to an integer");
assert(target.max_completed_chunks_per_frame
    === WORLD_FIELD_GENERATION_LIMITS.max_completed_chunks_per_frame.max,
    "completion cap must clamp to its maximum");
assert(target.lru_capacity === 0, "zero LRU capacity must remain a supported explicit disable");
assert(target.lru_capacity_bytes === defaults.lru_capacity_bytes,
    "invalid optional byte cap must fall back to its default");

const partial = normalizeWorldFieldGenerationConfig({
    frame_budget_ms: 3.5,
    lru_capacity: 48,
});
assert(partial.frame_budget_ms === 3.5, "valid frame budget must be retained");
assert(partial.lru_capacity === 48, "valid LRU capacity must be retained");
assert(partial.sample_batch_size === defaults.sample_batch_size,
    "missing fields must be filled from defaults");

console.log("WorldField generation config tests passed");
