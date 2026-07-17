export type WorldFlowMovementLabWorldConfig = {
    seed: number;
    planetCount: number;
    bounds: {
        x: number;
        y: number;
        z: number;
    };
    chunkSize: number;
};

export type WorldFlowMovementLabMotionConfig = {
    surfaceSpeed: number;
    transferSpeed: number;
    spaceSpeed: number;
    steerResponse: number;
};

export type WorldFlowMovementLabBoostConfig = {
    charge: number;
    aimBend: number;
    asteroidOrbitTurns: number;
    release: number;
};

export type WorldFlowMovementLabRouteConfig = {
    lookAhead: number;
    protectedDistance: number;
    curvature: number;
};

export type WorldFlowMovementLabCameraConfig = {
    distance: number;
    height: number;
    lookAhead: number;
    maxHeroRadius: number;
    response: number;
};

export type WorldFlowMovementLabDebugConfig = {
    worldGraph: boolean;
    chunks: boolean;
    activeRoute: boolean;
    candidateRoute: boolean;
    frames: boolean;
    camera: boolean;
};

export type WorldFlowMovementLabConfig = {
    world: WorldFlowMovementLabWorldConfig;
    motion: WorldFlowMovementLabMotionConfig;
    boost: WorldFlowMovementLabBoostConfig;
    route: WorldFlowMovementLabRouteConfig;
    camera: WorldFlowMovementLabCameraConfig;
    debug: WorldFlowMovementLabDebugConfig;
};

export type WorldFlowMovementLabConfigGroup = keyof WorldFlowMovementLabConfig;

export type DeepPartial<T> = {
    [K in keyof T]?: T[K] extends Record<string, unknown>
        ? DeepPartial<T[K]>
        : T[K];
};

export type WorldFlowMovementLabConfigPatch = DeepPartial<WorldFlowMovementLabConfig>;

export const WORLD_FLOW_MOVEMENT_LAB_CONFIG_KEY = "world_flow_movement_lab_config_v1";

const LEGACY_CAMERA_DEFAULTS: Readonly<WorldFlowMovementLabCameraConfig> = Object.freeze({
    distance: 720,
    height: 240,
    lookAhead: 300,
    maxHeroRadius: 1200,
    response: 5.5,
});

export function createWorldFlowMovementLabDefaults(): WorldFlowMovementLabConfig {
    return {
        world: {
            seed: 314159,
            planetCount: 8,
            bounds: {
                x: 5200,
                y: 2200,
                z: 7200,
            },
            chunkSize: 800,
        },
        motion: {
            surfaceSpeed: 180,
            transferSpeed: 520,
            spaceSpeed: 560,
            steerResponse: 6.4,
        },
        boost: {
            charge: 0.85,
            aimBend: 0.72,
            asteroidOrbitTurns: 0.75,
            release: 1,
        },
        route: {
            lookAhead: 2600,
            protectedDistance: 460,
            curvature: 0.42,
        },
        camera: {
            distance: 600,
            height: 210,
            lookAhead: 220,
            maxHeroRadius: 950,
            response: 7,
        },
        debug: {
            worldGraph: true,
            chunks: true,
            activeRoute: true,
            candidateRoute: true,
            frames: false,
            camera: true,
        },
    };
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
    value !== null && typeof value === "object" && !Array.isArray(value)
);

const finite = (value: unknown, fallback: number, min: number, max: number) => {
    const number = Number(value);
    return Number.isFinite(number)
        ? Math.min(max, Math.max(min, number))
        : fallback;
};

const integer = (value: unknown, fallback: number, min: number, max: number) => (
    Math.round(finite(value, fallback, min, max))
);

const ensureRecord = (
    owner: Record<string, unknown>,
    key: string,
    defaults: Record<string, unknown>,
) => {
    const current = owner[key];
    if (isRecord(current)) return current;
    const next = copyRecord(defaults);
    owner[key] = next;
    return next;
};

const copyRecord = (source: Record<string, unknown>): Record<string, unknown> => {
    const result: Record<string, unknown> = {};
    Object.keys(source).forEach((key) => {
        const value = source[key];
        result[key] = isRecord(value) ? copyRecord(value) : value;
    });
    return result;
};

const mergeRecordInPlace = (
    target: Record<string, unknown>,
    source: Record<string, unknown>,
) => {
    Object.keys(source).forEach((key) => {
        const next = source[key];
        if (next === undefined) return;
        const current = target[key];
        if (isRecord(next) && isRecord(current)) {
            mergeRecordInPlace(current, next);
            return;
        }
        target[key] = isRecord(next) ? copyRecord(next) : next;
    });
};

/**
 * Нормализует загруженный config на существующих ссылках групп и bounds.
 * Новая ссылка создаётся только для отсутствующей или повреждённой группы.
 */
export function normalizeWorldFlowMovementLabConfigInPlace(source: unknown): WorldFlowMovementLabConfig {
    const defaults = createWorldFlowMovementLabDefaults();
    const root = isRecord(source)
        ? source
        : copyRecord(defaults as unknown as Record<string, unknown>);

    const world = ensureRecord(root, "world", defaults.world as unknown as Record<string, unknown>);
    world.seed = integer(world.seed, defaults.world.seed, 1, 2147483647);
    world.planetCount = integer(world.planetCount, defaults.world.planetCount, 6, 12);
    world.chunkSize = finite(world.chunkSize, defaults.world.chunkSize, 200, 4000);
    const bounds = ensureRecord(world, "bounds", defaults.world.bounds as unknown as Record<string, unknown>);
    bounds.x = finite(bounds.x, defaults.world.bounds.x, 1000, 50000);
    bounds.y = finite(bounds.y, defaults.world.bounds.y, 500, 20000);
    bounds.z = finite(bounds.z, defaults.world.bounds.z, 1000, 50000);

    const motion = ensureRecord(root, "motion", defaults.motion as unknown as Record<string, unknown>);
    motion.surfaceSpeed = finite(motion.surfaceSpeed, defaults.motion.surfaceSpeed, 20, 1200);
    motion.transferSpeed = finite(motion.transferSpeed, defaults.motion.transferSpeed, 40, 3000);
    motion.spaceSpeed = finite(motion.spaceSpeed, defaults.motion.spaceSpeed, 40, 3000);
    motion.steerResponse = finite(motion.steerResponse, defaults.motion.steerResponse, 0.1, 30);

    const boost = ensureRecord(root, "boost", defaults.boost as unknown as Record<string, unknown>);
    boost.charge = finite(boost.charge, defaults.boost.charge, 0.1, 4);
    boost.aimBend = finite(boost.aimBend, defaults.boost.aimBend, 0, 2);
    boost.asteroidOrbitTurns = finite(
        boost.asteroidOrbitTurns,
        defaults.boost.asteroidOrbitTurns,
        0,
        3,
    );
    boost.release = finite(boost.release, defaults.boost.release, 1, 3);

    const route = ensureRecord(root, "route", defaults.route as unknown as Record<string, unknown>);
    route.lookAhead = finite(route.lookAhead, defaults.route.lookAhead, 400, 12000);
    route.protectedDistance = finite(route.protectedDistance, defaults.route.protectedDistance, 0, 4000);
    route.curvature = finite(route.curvature, defaults.route.curvature, 0, 1.5);

    const camera = ensureRecord(root, "camera", defaults.camera as unknown as Record<string, unknown>);
    camera.distance = finite(camera.distance, defaults.camera.distance, 100, 5000);
    camera.height = finite(camera.height, defaults.camera.height, -1000, 3000);
    camera.lookAhead = finite(camera.lookAhead, defaults.camera.lookAhead, -500, 3000);
    camera.maxHeroRadius = finite(camera.maxHeroRadius, defaults.camera.maxHeroRadius, 200, 6000);
    camera.response = finite(camera.response, defaults.camera.response, 0.1, 30);

    const debug = ensureRecord(root, "debug", defaults.debug as unknown as Record<string, unknown>);
    (Object.keys(defaults.debug) as Array<keyof WorldFlowMovementLabDebugConfig>).forEach((key) => {
        debug[key] = debug[key] === true;
    });

    return root as unknown as WorldFlowMovementLabConfig;
}

export function applyWorldFlowMovementLabConfigPatchInPlace(
    config: WorldFlowMovementLabConfig,
    patch: WorldFlowMovementLabConfigPatch,
) {
    mergeRecordInPlace(
        config as unknown as Record<string, unknown>,
        patch as unknown as Record<string, unknown>,
    );
    return normalizeWorldFlowMovementLabConfigInPlace(config);
}

/** Moves only the untouched v1 camera tuple; user-tuned values are preserved. */
export function migrateWorldFlowMovementLabLegacyDefaultsInPlace(
    config: WorldFlowMovementLabConfig,
) {
    const camera = config.camera;
    const untouched = (Object.keys(LEGACY_CAMERA_DEFAULTS) as Array<keyof WorldFlowMovementLabCameraConfig>)
        .every((key) => camera[key] === LEGACY_CAMERA_DEFAULTS[key]);
    if (untouched) Object.assign(camera, createWorldFlowMovementLabDefaults().camera);
    return config;
}

export function resetWorldFlowMovementLabConfigGroupInPlace(
    config: WorldFlowMovementLabConfig,
    key: WorldFlowMovementLabConfigGroup,
) {
    const defaults = createWorldFlowMovementLabDefaults();
    mergeRecordInPlace(
        config[key] as unknown as Record<string, unknown>,
        defaults[key] as unknown as Record<string, unknown>,
    );
    return normalizeWorldFlowMovementLabConfigInPlace(config);
}
