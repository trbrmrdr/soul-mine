import options from "./SkyBoxLabOptions";

export interface MorphMeshSurfaceConfig {
    ch_size: number;
    ch_size_c: number;
    centerResolution: number;
    outerResolution: number;
}

interface ConfMany {
    width_plane?: number | null;
    RESOLUTION?: number | null;
    CNT_PARTICLES_t?: number | null;
    CNT_PARTICLES_b?: number | null;
    CNT_PARTICLES_GRASS?: number | null;
    CNT_PARTICLES_GRASS_OUT?: number | null;
    px?: number | null;
    DR?: number | null;
    width_plane_half?: number | null;
}

const MORPH_RES_LIMITS = {
    centerMin: 2,
    outerMin: 2,
    max: 4096,
};

const CH_SIZE_LIMITS = {
    min: 1,
    max: 31,
    fallback: 1,
};

export const WORLD_DATA_WINDOW_LIMITS = {
    min: 1,
    max: 97,
    fallback: 3,
} as const;

export let conf_many: ConfMany = {
    width_plane: 80,
    RESOLUTION: 140,
    CNT_PARTICLES_t: 2500,
    CNT_PARTICLES_b: 1500,
    CNT_PARTICLES_GRASS: 0,
    CNT_PARTICLES_GRASS_OUT: 0,
    DR: 200,
    width_plane_half: 40,
};

export const material = {};
export const textures_old = {};

const normalizeInt = (value: unknown, fallback: number, min = 1, max = Number.POSITIVE_INFINITY) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.floor(n)));
};

export const normalizeChSize = (value: unknown, fallback: number = CH_SIZE_LIMITS.fallback): number => {
    const parsed = Number(value);
    let next = Number.isFinite(parsed) ? Math.floor(parsed) : fallback;
    next = Math.max(CH_SIZE_LIMITS.min, Math.min(CH_SIZE_LIMITS.max, next));
    if (next % 2 === 0) {
        next = Math.min(CH_SIZE_LIMITS.max, next + 1);
        if (next % 2 === 0) next = Math.max(CH_SIZE_LIMITS.min, next - 1);
    }
    return next;
};

export const normalizeWorldDataWindowSize = (
    value: unknown,
    fallback: number = WORLD_DATA_WINDOW_LIMITS.fallback,
): number => {
    const parsed = Number(value);
    let next = Number.isFinite(parsed) ? Math.floor(parsed) : fallback;
    next = Math.max(WORLD_DATA_WINDOW_LIMITS.min, Math.min(WORLD_DATA_WINDOW_LIMITS.max, next));
    if (next % 2 === 0) {
        next = Math.min(WORLD_DATA_WINDOW_LIMITS.max, next + 1);
        if (next % 2 === 0) next = Math.max(WORLD_DATA_WINDOW_LIMITS.min, next - 1);
    }
    return next;
};

export const normalizeWindowMode = (mode: unknown, fallback: number = CH_SIZE_LIMITS.fallback): number => {
    return normalizeChSize(mode, fallback);
};

export const windowModeToSize = (mode: unknown) => normalizeChSize(mode);

export const getLegacyChunkSize = (fallback = 80) => {
    return normalizeInt(conf_many.width_plane, fallback, 1, 100000);
};

export const getLegacyMorphResolution = (fallback = 140) => {
    return normalizeInt(conf_many.RESOLUTION, fallback, MORPH_RES_LIMITS.centerMin, MORPH_RES_LIMITS.max);
};

export const normalizeMorphMeshSurfaceConfig = (input: Partial<MorphMeshSurfaceConfig> | null | undefined): MorphMeshSurfaceConfig => {
    const centerResolution = normalizeInt(
        input?.centerResolution,
        getLegacyMorphResolution(),
        MORPH_RES_LIMITS.centerMin,
        MORPH_RES_LIMITS.max,
    );
    const outerResolution = normalizeInt(
        input?.outerResolution,
        Math.max(MORPH_RES_LIMITS.outerMin, Math.round(centerResolution * 0.35)),
        MORPH_RES_LIMITS.outerMin,
        centerResolution,
    );

    return {
        ch_size: normalizeChSize(input?.ch_size, CH_SIZE_LIMITS.fallback),
        ch_size_c: normalizeChSize(input?.ch_size_c, 1),
        centerResolution,
        outerResolution,
    };
};

const getStoredWorldChunkConfig = () => {
    return (options.Get("-world_chunk_config", {}) ?? {}) as Record<string, any>;
};

const getStoredMorphMeshConfig = () => {
    return (options.Get("morphMesh_config", {}) ?? {}) as Record<string, any>;
};

export const getChunkMainSize = (fallback = getLegacyChunkSize()) => {
    const chunkConfig = getStoredWorldChunkConfig();
    return normalizeInt(chunkConfig.chunkSize, fallback, 1, 100000);
};

export const getMorphSurfaceConfigFromStore = (): MorphMeshSurfaceConfig => {
    const morphConfig = getStoredMorphMeshConfig();
    const normalized = normalizeMorphMeshSurfaceConfig(morphConfig.surface);
    morphConfig.surface = normalized;
    options.Set("morphMesh_config", morphConfig);
    return normalized;
};

export const applyLowMemoryWorldFallback = () => {
    return {
        changed: false,
        reason: "skybox lab uses fixed compact defaults",
        surface: getMorphSurfaceConfigFromStore(),
        chunkResolution: normalizeInt(getStoredWorldChunkConfig().chunkResolution, 96, 8, 4096),
        chunkWindow: normalizeWorldDataWindowSize(getStoredWorldChunkConfig().ch_size),
    };
};

export function setSizeMany(conf: ConfMany = null) {
    if (conf?.width_plane != null) conf_many.width_plane = normalizeInt(conf.width_plane, getLegacyChunkSize(), 1, 100000);
    if (conf?.RESOLUTION != null) conf_many.RESOLUTION = normalizeInt(conf.RESOLUTION, getLegacyMorphResolution(), MORPH_RES_LIMITS.centerMin, MORPH_RES_LIMITS.max);
    if (conf?.CNT_PARTICLES_t != null) conf_many.CNT_PARTICLES_t = normalizeInt(conf.CNT_PARTICLES_t, conf_many.CNT_PARTICLES_t ?? 2500, 1, 100000000);
    if (conf?.CNT_PARTICLES_b != null) conf_many.CNT_PARTICLES_b = normalizeInt(conf.CNT_PARTICLES_b, conf_many.CNT_PARTICLES_b ?? 1500, 1, 100000000);
    if (conf?.CNT_PARTICLES_GRASS != null) conf_many.CNT_PARTICLES_GRASS = normalizeInt(conf.CNT_PARTICLES_GRASS, conf_many.CNT_PARTICLES_GRASS ?? 0, 0, 100000000);
    if (conf?.CNT_PARTICLES_GRASS_OUT != null) conf_many.CNT_PARTICLES_GRASS_OUT = normalizeInt(conf.CNT_PARTICLES_GRASS_OUT, conf_many.CNT_PARTICLES_GRASS_OUT ?? 0, 0, 100000000);
    if (conf?.DR != null) conf_many.DR = normalizeInt(conf.DR, conf_many.DR ?? 200, 1, 100000000);
    conf_many.width_plane_half = (conf_many.width_plane ?? getLegacyChunkSize()) * 0.5;
    return conf_many;
}
