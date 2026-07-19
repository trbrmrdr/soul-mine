export type SkyLayersLabConfig = {
    scene: {
        background: string;
        exposure: number;
    };
    field: {
        animate: boolean;
        speedX: number;
        speedZ: number;
        amplitude: number;
        frequency: number;
    };
    probe: {
        anchorMode: "fixed_world" | "follow_probe";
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

function readAnchorMode(value: unknown, fallback: SkyLayersLabConfig["probe"]["anchorMode"]) {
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
        },
        field: {
            animate: true,
            speedX: 2.4,
            speedZ: 0.85,
            amplitude: 0,
            frequency: 0.018,
        },
        probe: {
            anchorMode: "fixed_world",
        },
        debug: {
            freezeCloudTime: false,
            showStats: true,
        },
    };
}

export function normalizeSkyLayersLabConfigInPlace(config: SkyLayersLabConfig) {
    const defaults = createSkyLayersLabDefaults();
    const legacyFlight = (config as any).flight;

    config.scene = ensureObject(config.scene, defaults.scene);
    config.scene.background = readColor(config.scene.background, defaults.scene.background);
    config.scene.exposure = clamp(config.scene.exposure, defaults.scene.exposure, 0.1, 3);
    delete (config.scene as any).showAxes;
    delete (config.scene as any).showGrid;
    delete (config.scene as any).gridSize;
    delete (config.scene as any).gridDivisions;

    config.field = ensureObject(config.field, defaults.field);
    config.field.animate = readBoolean(config.field.animate, defaults.field.animate);
    config.field.speedX = clamp(config.field.speedX, defaults.field.speedX, -12, 12);
    config.field.speedZ = clamp(config.field.speedZ, defaults.field.speedZ, -12, 12);
    config.field.amplitude = clamp(config.field.amplitude, defaults.field.amplitude, 0, 80);
    config.field.frequency = clamp(config.field.frequency, defaults.field.frequency, 0.001, 0.2);

    config.probe = ensureObject(config.probe, defaults.probe);
    config.probe.anchorMode = readAnchorMode(
        config.probe.anchorMode ?? legacyFlight?.anchorMode,
        defaults.probe.anchorMode,
    );
    delete (config as any).camera;
    delete (config as any).flight;

    config.debug = ensureObject(config.debug, defaults.debug);
    config.debug.freezeCloudTime = readBoolean(config.debug.freezeCloudTime, defaults.debug.freezeCloudTime);
    config.debug.showStats = readBoolean(config.debug.showStats, defaults.debug.showStats);

    return config;
}

export function normalizeSkyLayersLabConfig(source: Partial<SkyLayersLabConfig> | null | undefined): SkyLayersLabConfig {
    const config = ensureObject(source, createSkyLayersLabDefaults()) as SkyLayersLabConfig;
    return normalizeSkyLayersLabConfigInPlace(config);
}
