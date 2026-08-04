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
assert(defaults.frame_budget_ms === 4,
    "default scheduler budget must let the physical v01 window publish near three seconds");
assert(defaults.sample_batch_size === 512,
    "default batch must complete one v01 res=8 chunk without an artificial split");
assert(defaults.max_completed_chunks_per_frame === 32,
    "default completion cap must let the 61×61 v01 window converge promptly");
assert(
    Math.ceil((61 * 61) / defaults.max_completed_chunks_per_frame) / 60 <= 3,
    "v01 completion cap alone must not impose more than about three seconds at 60 FPS",
);
assert(defaults.surface_upload_budget_bytes_per_frame === 128 * 1024,
    "default surface upload budget must start at 128 KiB per frame");
assert(defaults.lru_capacity > 0, "default LRU must be enabled");
assert(defaults.lru_capacity_bytes === 0, "default optional byte cap must be disabled");

const legacyHost: { generation?: Record<string, number> } = {};
const migrated = ensureWorldFieldGenerationConfig(legacyHost);
assert(legacyHost.generation === migrated, "legacy host must receive the canonical nested object");
assert(migrated.frame_budget_ms === defaults.frame_budget_ms, "legacy host must receive defaults");
assert(migrated.surface_upload_budget_bytes_per_frame
    === defaults.surface_upload_budget_bytes_per_frame,
    "legacy host without generation settings must receive the surface upload budget");

const target = {
    frame_budget_ms: -4,
    sample_batch_size: 17.6,
    max_completed_chunks_per_frame: 1000,
    surface_upload_budget_bytes_per_frame: Number.NEGATIVE_INFINITY,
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
assert(target.surface_upload_budget_bytes_per_frame
    === defaults.surface_upload_budget_bytes_per_frame,
    "invalid surface upload budget must fall back to its default");
assert(target.lru_capacity === 0, "zero LRU capacity must remain a supported explicit disable");
assert(target.lru_capacity_bytes === defaults.lru_capacity_bytes,
    "invalid optional byte cap must fall back to its default");

const partial = normalizeWorldFieldGenerationConfig({
    frame_budget_ms: 3.5,
    surface_upload_budget_bytes_per_frame: 512 * 1024,
    lru_capacity: 48,
});
assert(partial.frame_budget_ms === 3.5, "valid frame budget must be retained");
assert(partial.surface_upload_budget_bytes_per_frame === 512 * 1024,
    "valid surface upload budget must be retained");
assert(partial.lru_capacity === 48, "valid LRU capacity must be retained");
assert(partial.sample_batch_size === defaults.sample_batch_size,
    "missing fields must be filled from defaults");

const lowUploadBudget = normalizeWorldFieldGenerationConfig({
    surface_upload_budget_bytes_per_frame: 1,
});
assert(lowUploadBudget.surface_upload_budget_bytes_per_frame
    === WORLD_FIELD_GENERATION_LIMITS.surface_upload_budget_bytes_per_frame.min,
    "surface upload budget must clamp to its minimum");

const highUploadBudget = normalizeWorldFieldGenerationConfig({
    surface_upload_budget_bytes_per_frame: Number.MAX_SAFE_INTEGER,
});
assert(highUploadBudget.surface_upload_budget_bytes_per_frame
    === WORLD_FIELD_GENERATION_LIMITS.surface_upload_budget_bytes_per_frame.max,
    "surface upload budget must clamp to its maximum");

const legacyGeneration = {
    frame_budget_ms: 2,
    sample_batch_size: 64,
    max_completed_chunks_per_frame: 2,
    lru_capacity: 256,
    lru_capacity_bytes: 0,
};
const legacyIdentity = ensureWorldFieldGenerationConfig({ generation: legacyGeneration });
assert(legacyIdentity === legacyGeneration,
    "legacy nested generation config must preserve object identity");
assert(legacyIdentity.max_completed_chunks_per_frame === 2,
    "an explicitly saved legacy completion cap must remain explicit");
assert(legacyIdentity.surface_upload_budget_bytes_per_frame
    === defaults.surface_upload_budget_bytes_per_frame,
    "legacy nested generation config must receive the new upload default");

console.log("WorldField generation config tests passed");
