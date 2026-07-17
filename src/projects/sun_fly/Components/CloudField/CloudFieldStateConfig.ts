export type CloudFieldStateDebugView = "final" | "coverage" | "cloud_type" | "obstacles";

export type CloudFieldStateConfig = {
    enabled: boolean;
    resolution: number;
    update_hz: number;
    refill_speed: number;
    island_obstacles_enabled: boolean;
    island_obstacle_limit: number;
    island_obstacle_padding: number;
    island_obstacle_strength: number;
    debug_view: CloudFieldStateDebugView;
    debug_map_enabled: boolean;
    debug_map_size: number;
};

export function createCloudFieldStateConfig(): CloudFieldStateConfig {
    return {
        enabled: false,
        resolution: 256,
        update_hz: 20,
        refill_speed: 0.045,
        island_obstacles_enabled: false,
        island_obstacle_limit: 8,
        island_obstacle_padding: 0.35,
        island_obstacle_strength: 1,
        debug_view: "final",
        debug_map_enabled: false,
        debug_map_size: 184,
    };
}

function readNumber(value: unknown, fallback: number) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}

function normalizeResolution(value: unknown) {
    const requested = readNumber(value, 256);
    if (requested >= 384) return 512;
    if (requested >= 192) return 256;
    return 128;
}

export function normalizeCloudFieldStateConfig(
    source: Partial<CloudFieldStateConfig> | null | undefined,
): CloudFieldStateConfig {
    const defaults = createCloudFieldStateConfig();
    const raw = source ?? {};
    const debugView = String(raw.debug_view ?? defaults.debug_view);
    return {
        enabled: raw.enabled === true,
        resolution: normalizeResolution(raw.resolution),
        update_hz: clamp(readNumber(raw.update_hz, defaults.update_hz), 5, 60),
        refill_speed: clamp(readNumber(raw.refill_speed, defaults.refill_speed), 0, 1),
        island_obstacles_enabled: raw.island_obstacles_enabled === true,
        island_obstacle_limit: clamp(
            Math.round(readNumber(raw.island_obstacle_limit, defaults.island_obstacle_limit)),
            1,
            8,
        ),
        island_obstacle_padding: clamp(
            readNumber(raw.island_obstacle_padding, defaults.island_obstacle_padding),
            0.05,
            1.5,
        ),
        island_obstacle_strength: clamp(
            readNumber(raw.island_obstacle_strength, defaults.island_obstacle_strength),
            0,
            1,
        ),
        debug_view: debugView === "coverage" || debugView === "cloud_type" || debugView === "obstacles"
            ? debugView
            : "final",
        debug_map_enabled: raw.debug_map_enabled === true,
        debug_map_size: clamp(Math.round(readNumber(raw.debug_map_size, defaults.debug_map_size)), 112, 320),
    };
}
