export type SkyLayersLabConfig = {
    scene: {
        background: string;
        exposure: number;
        showAxes: boolean;
        showGrid: boolean;
        gridSize: number;
        gridDivisions: number;
    };
    field: {
        animate: boolean;
        speedX: number;
        speedZ: number;
        amplitude: number;
        frequency: number;
    };
    camera: {
        autoRotate: boolean;
        autoRotateSpeed: number;
    };
    flight: {
        enabled: boolean;
        anchorMode: "fixed_world" | "follow_probe";
        followChunks: boolean;
        speed: number;
        verticalSpeed: number;
        boost: number;
    };
    debug: {
        freezeCloudTime: boolean;
        showStats: boolean;
    };
};

function clamp(value: unknown, fallback: number, min: number, max: number) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

function readBoolean(value: unknown, fallback: boolean) {
    return typeof value === "boolean" ? value : fallback;
}

function readAnchorMode(value: unknown, fallback: SkyLayersLabConfig["flight"]["anchorMode"]) {
    return value === "fixed_world" || value === "follow_probe" ? value : fallback;
}

function readColor(value: unknown, fallback: string) {
    if (typeof value !== "string") return fallback;
    const color = value.trim();
    return /^#[0-9a-f]{6}$/i.test(color) ? color : fallback;
}

function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value));
}

function ensureObject<T extends object>(value: unknown, fallback: T): T {
    const target = value && typeof value === "object" && !Array.isArray(value)
        ? value as Record<string, unknown>
        : {};
    const out = target as T;
    Object.keys(fallback).forEach((key) => {
        if ((out as any)[key] === undefined) {
            (out as any)[key] = clone((fallback as any)[key]);
        }
    });
    return out;
}

export function createSkyLayersLabDefaults(): SkyLayersLabConfig {
    return {
        scene: {
            background: "#081525",
            exposure: 1,
            showAxes: true,
            showGrid: true,
            gridSize: 120,
            gridDivisions: 24,
        },
        field: {
            animate: true,
            speedX: 2.4,
            speedZ: 0.85,
            amplitude: 0,
            frequency: 0.018,
        },
        camera: {
            autoRotate: false,
            autoRotateSpeed: 0.18,
        },
        flight: {
            enabled: true,
            anchorMode: "fixed_world",
            followChunks: true,
            speed: 18,
            verticalSpeed: 12,
            boost: 3,
        },
        debug: {
            freezeCloudTime: false,
            showStats: true,
        },
    };
}

export function normalizeSkyLayersLabConfigInPlace(config: SkyLayersLabConfig) {
    const defaults = createSkyLayersLabDefaults();

    config.scene = ensureObject(config.scene, defaults.scene);
    config.scene.background = readColor(config.scene.background, defaults.scene.background);
    config.scene.exposure = clamp(config.scene.exposure, defaults.scene.exposure, 0.1, 3);
    config.scene.showAxes = readBoolean(config.scene.showAxes, defaults.scene.showAxes);
    config.scene.showGrid = readBoolean(config.scene.showGrid, defaults.scene.showGrid);
    config.scene.gridSize = clamp(config.scene.gridSize, defaults.scene.gridSize, 20, 800);
    config.scene.gridDivisions = Math.floor(clamp(config.scene.gridDivisions, defaults.scene.gridDivisions, 4, 160));

    config.field = ensureObject(config.field, defaults.field);
    config.field.animate = readBoolean(config.field.animate, defaults.field.animate);
    config.field.speedX = clamp(config.field.speedX, defaults.field.speedX, -12, 12);
    config.field.speedZ = clamp(config.field.speedZ, defaults.field.speedZ, -12, 12);
    config.field.amplitude = clamp(config.field.amplitude, defaults.field.amplitude, 0, 80);
    config.field.frequency = clamp(config.field.frequency, defaults.field.frequency, 0.001, 0.2);

    config.camera = ensureObject(config.camera, defaults.camera);
    config.camera.autoRotate = readBoolean(config.camera.autoRotate, defaults.camera.autoRotate);
    config.camera.autoRotateSpeed = clamp(config.camera.autoRotateSpeed, defaults.camera.autoRotateSpeed, -2, 2);

    config.flight = ensureObject(config.flight, defaults.flight);
    config.flight.enabled = readBoolean(config.flight.enabled, defaults.flight.enabled);
    config.flight.anchorMode = readAnchorMode(config.flight.anchorMode, defaults.flight.anchorMode);
    config.flight.followChunks = readBoolean(config.flight.followChunks, defaults.flight.followChunks);
    config.flight.speed = clamp(config.flight.speed, defaults.flight.speed, 0.1, 120);
    config.flight.verticalSpeed = clamp(config.flight.verticalSpeed, defaults.flight.verticalSpeed, 0.1, 120);
    config.flight.boost = clamp(config.flight.boost, defaults.flight.boost, 1, 12);

    config.debug = ensureObject(config.debug, defaults.debug);
    config.debug.freezeCloudTime = readBoolean(config.debug.freezeCloudTime, defaults.debug.freezeCloudTime);
    config.debug.showStats = readBoolean(config.debug.showStats, defaults.debug.showStats);

    return config;
}

export function normalizeSkyLayersLabConfig(source: Partial<SkyLayersLabConfig> | null | undefined): SkyLayersLabConfig {
    const config = ensureObject(source, createSkyLayersLabDefaults()) as SkyLayersLabConfig;
    return normalizeSkyLayersLabConfigInPlace(config);
}
