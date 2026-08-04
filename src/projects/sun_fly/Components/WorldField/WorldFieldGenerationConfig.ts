/**
 * Runtime-only tuning for the Stage 4.1 main-thread generation scheduler.
 *
 * These values control when already deterministic WorldField data is produced
 * and retained. They are never part of the chunk content fingerprint: changing
 * a budget or cache capacity must not invalidate terrain data.
 */
export type WorldFieldGenerationConfig = {
    /** Maximum scheduler wall time spent during one render frame. */
    frame_budget_ms: number;
    /** Maximum height samples produced before the scheduler checks its budget. */
    sample_batch_size: number;
    /** Additional fairness cap for chunks completed during one frame. */
    max_completed_chunks_per_frame: number;
    /** Максимальный объём atlas-данных, отправляемый в GPU за один кадр. */
    surface_upload_budget_bytes_per_frame: number;
    /** Maximum completed chunks retained in memory; zero disables the LRU. */
    lru_capacity: number;
    /** Optional byte cap for an enabled LRU; zero disables only the byte limit. */
    lru_capacity_bytes: number;
};

export type WorldFieldGenerationConfigHost = {
    generation?: Partial<WorldFieldGenerationConfig> | null;
};

export const WORLD_FIELD_GENERATION_LIMITS = Object.freeze({
    frame_budget_ms: Object.freeze({ min: 0.1, max: 16 }),
    sample_batch_size: Object.freeze({ min: 16, max: 16384 }),
    max_completed_chunks_per_frame: Object.freeze({ min: 1, max: 32 }),
    surface_upload_budget_bytes_per_frame: Object.freeze({
        min: 4 * 1024,
        max: 4 * 1024 * 1024,
    }),
    lru_capacity: Object.freeze({ min: 0, max: 8192 }),
    lru_capacity_bytes: Object.freeze({ min: 0, max: 1024 * 1024 * 1024 }),
});

export const createWorldFieldGenerationDefaults = (): WorldFieldGenerationConfig => ({
    // With the exact v01 terrain sampler a 2 ms budget needs ~6-7 seconds of
    // 60 Hz frames even after removing the atlas gate. Four milliseconds keeps
    // first data publication near three seconds while remaining bounded.
    frame_budget_ms: 4,
    // v01 res=8 contains 81 samples per chunk. This value is only the upper
    // batch ceiling: an uncalibrated queue starts with eight samples and then
    // derives a smaller deadline-safe batch from measured ms/sample. Higher
    // resolutions therefore remain resumable and no chunk becomes an
    // unconditional 512-sample main-thread unit.
    sample_batch_size: 512,
    // Окно v01 61×61 не должно растягиваться на десятки секунд из-за fairness-cap.
    // Главным ограничителем кадра остаётся бюджет реального времени.
    max_completed_chunks_per_frame: 32,
    surface_upload_budget_bytes_per_frame: 128 * 1024,
    lru_capacity: 256,
    lru_capacity_bytes: 0,
});

const finiteOr = (value: unknown, fallback: number) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : fallback;
};

const clamp = (value: number, min: number, max: number) => (
    Math.max(min, Math.min(max, value))
);

const normalizeNumber = (
    value: unknown,
    fallback: number,
    limits: { readonly min: number; readonly max: number },
) => clamp(finiteOr(value, fallback), limits.min, limits.max);

const normalizeInteger = (
    value: unknown,
    fallback: number,
    limits: { readonly min: number; readonly max: number },
) => Math.round(normalizeNumber(value, fallback, limits));

/**
 * Normalizes a generation config without replacing its object identity.
 * Stable identity is required because the persisted config and TP bindings share
 * the same object. `raw` may be an older partial save.
 */
export function normalizeWorldFieldGenerationConfigInPlace(
    target: Partial<WorldFieldGenerationConfig>,
    raw: Partial<WorldFieldGenerationConfig> | null | undefined = target,
): WorldFieldGenerationConfig {
    const defaults = createWorldFieldGenerationDefaults();
    const source = raw ?? {};
    target.frame_budget_ms = normalizeNumber(
        source.frame_budget_ms,
        defaults.frame_budget_ms,
        WORLD_FIELD_GENERATION_LIMITS.frame_budget_ms,
    );
    target.sample_batch_size = normalizeInteger(
        source.sample_batch_size,
        defaults.sample_batch_size,
        WORLD_FIELD_GENERATION_LIMITS.sample_batch_size,
    );
    target.max_completed_chunks_per_frame = normalizeInteger(
        source.max_completed_chunks_per_frame,
        defaults.max_completed_chunks_per_frame,
        WORLD_FIELD_GENERATION_LIMITS.max_completed_chunks_per_frame,
    );
    target.surface_upload_budget_bytes_per_frame = normalizeInteger(
        source.surface_upload_budget_bytes_per_frame,
        defaults.surface_upload_budget_bytes_per_frame,
        WORLD_FIELD_GENERATION_LIMITS.surface_upload_budget_bytes_per_frame,
    );
    target.lru_capacity = normalizeInteger(
        source.lru_capacity,
        defaults.lru_capacity,
        WORLD_FIELD_GENERATION_LIMITS.lru_capacity,
    );
    target.lru_capacity_bytes = normalizeInteger(
        source.lru_capacity_bytes,
        defaults.lru_capacity_bytes,
        WORLD_FIELD_GENERATION_LIMITS.lru_capacity_bytes,
    );
    return target as WorldFieldGenerationConfig;
}

/** Returns a normalized detached config suitable for defaults and tests. */
export function normalizeWorldFieldGenerationConfig(
    raw: Partial<WorldFieldGenerationConfig> | null | undefined,
): WorldFieldGenerationConfig {
    return normalizeWorldFieldGenerationConfigInPlace({}, raw);
}

/**
 * Adds the nested generation block to legacy WorldField saves and normalizes it
 * in place. No new storage key or second config owner is created.
 */
export function ensureWorldFieldGenerationConfig(
    host: WorldFieldGenerationConfigHost,
): WorldFieldGenerationConfig {
    const current = host.generation;
    if (!current || typeof current !== "object" || Array.isArray(current)) {
        const created = createWorldFieldGenerationDefaults();
        host.generation = created;
        return created;
    }
    return normalizeWorldFieldGenerationConfigInPlace(current);
}
