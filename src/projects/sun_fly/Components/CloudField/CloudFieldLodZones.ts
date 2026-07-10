export type CloudFieldLodZoneId = "near" | "mid" | "far";

// Один источник цветов для shader debug, Tweakpane legend и будущей debug-map.
export const CLOUD_FIELD_LOD_ZONE_COLORS: Readonly<Record<CloudFieldLodZoneId, string>> = Object.freeze({
    near: "#35d05b",
    mid: "#ffd43b",
    far: "#ff4d4f",
});

export type CloudFieldLodZonesConfig = {
    enabled: boolean;
    debug_enabled: boolean;
    near_chunks: number;
    mid_chunks: number;
    mid_step_scale: number;
    far_step_scale: number;
    mid_shadow_scale: number;
    far_shadow_scale: number;
};

export type CloudFieldResolvedLodZone = {
    id: CloudFieldLodZoneId;
    label: "Near" | "Mid" | "Far";
    color: string;
    start_chunks: number;
    end_chunks: number;
    start_distance: number;
    end_distance: number;
    step_scale: number;
    shadow_scale: number;
};

export type CloudFieldResolvedLodZones = {
    chunk_size: number;
    far_chunks: number;
    far_distance: number;
    zones: readonly CloudFieldResolvedLodZone[];
};

export function createCloudFieldLodZonesConfig(): CloudFieldLodZonesConfig {
    return {
        enabled: false,
        debug_enabled: false,
        near_chunks: 8,
        mid_chunks: 16,
        mid_step_scale: 1.35,
        far_step_scale: 1.9,
        mid_shadow_scale: 0.45,
        far_shadow_scale: 0,
    };
}

function readNumber(value: unknown, fallback: number) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}

export function normalizeCloudFieldLodZonesConfig(
    source: Partial<CloudFieldLodZonesConfig> | null | undefined,
    farChunks: number,
): CloudFieldLodZonesConfig {
    const defaults = createCloudFieldLodZonesConfig();
    const raw = source ?? {};
    const safeFar = Math.max(0.75, readNumber(farChunks, 24));
    const nearMax = Math.max(0.25, safeFar - 0.5);
    const nearChunks = clamp(readNumber(raw.near_chunks, defaults.near_chunks), 0.25, nearMax);
    const midMin = Math.min(safeFar - 0.25, nearChunks + 0.25);
    const midMax = Math.max(midMin, safeFar - 0.25);
    const midChunks = clamp(readNumber(raw.mid_chunks, defaults.mid_chunks), midMin, midMax);
    const midStepScale = clamp(readNumber(raw.mid_step_scale, defaults.mid_step_scale), 1, 3);
    const farStepScale = clamp(readNumber(raw.far_step_scale, defaults.far_step_scale), midStepScale, 5);
    const midShadowScale = clamp(readNumber(raw.mid_shadow_scale, defaults.mid_shadow_scale), 0, 1);
    const farShadowScale = clamp(readNumber(raw.far_shadow_scale, defaults.far_shadow_scale), 0, midShadowScale);

    return {
        enabled: raw.enabled === true,
        debug_enabled: raw.debug_enabled === true,
        near_chunks: nearChunks,
        mid_chunks: midChunks,
        mid_step_scale: midStepScale,
        far_step_scale: farStepScale,
        mid_shadow_scale: midShadowScale,
        far_shadow_scale: farShadowScale,
    };
}

export function resolveCloudFieldLodZones(
    config: CloudFieldLodZonesConfig,
    chunkSize: number,
    farChunks: number,
): CloudFieldResolvedLodZones {
    const safeChunkSize = Math.max(0.25, Number(chunkSize) || 1);
    const safeFarChunks = Math.max(config.mid_chunks + 0.25, Number(farChunks) || config.mid_chunks + 0.25);
    const nearEnd = config.near_chunks * safeChunkSize;
    const midEnd = config.mid_chunks * safeChunkSize;
    const farEnd = safeFarChunks * safeChunkSize;

    return {
        chunk_size: safeChunkSize,
        far_chunks: safeFarChunks,
        far_distance: farEnd,
        zones: [
            {
                id: "near",
                label: "Near",
                color: CLOUD_FIELD_LOD_ZONE_COLORS.near,
                start_chunks: 0,
                end_chunks: config.near_chunks,
                start_distance: 0,
                end_distance: nearEnd,
                step_scale: 1,
                shadow_scale: 1,
            },
            {
                id: "mid",
                label: "Mid",
                color: CLOUD_FIELD_LOD_ZONE_COLORS.mid,
                start_chunks: config.near_chunks,
                end_chunks: config.mid_chunks,
                start_distance: nearEnd,
                end_distance: midEnd,
                step_scale: config.mid_step_scale,
                shadow_scale: config.mid_shadow_scale,
            },
            {
                id: "far",
                label: "Far",
                color: CLOUD_FIELD_LOD_ZONE_COLORS.far,
                start_chunks: config.mid_chunks,
                end_chunks: safeFarChunks,
                start_distance: midEnd,
                end_distance: farEnd,
                step_scale: config.far_step_scale,
                shadow_scale: config.far_shadow_scale,
            },
        ],
    };
}
