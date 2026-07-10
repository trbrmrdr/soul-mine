export type CloudFieldStateDebugView = "final" | "coverage" | "wake" | "turbulence";

export type CloudFieldStateConfig = {
    enabled: boolean;
    resolution: number;
    update_hz: number;
    refill_speed: number;
    wake_enabled: boolean;
    wake_radius: number;
    wake_strength: number;
    wake_lifetime: number;
    wake_turbulence: number;
    debug_view: CloudFieldStateDebugView;
};

export function createCloudFieldStateConfig(): CloudFieldStateConfig {
    return {
        enabled: false,
        resolution: 256,
        update_hz: 20,
        refill_speed: 0.045,
        wake_enabled: true,
        wake_radius: 3.5,
        wake_strength: 1,
        wake_lifetime: 12,
        wake_turbulence: 0.7,
        debug_view: "final",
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
        wake_enabled: raw.wake_enabled !== false,
        wake_radius: clamp(readNumber(raw.wake_radius, defaults.wake_radius), 0.25, 20),
        wake_strength: clamp(readNumber(raw.wake_strength, defaults.wake_strength), 0, 1),
        wake_lifetime: clamp(readNumber(raw.wake_lifetime, defaults.wake_lifetime), 0.25, 120),
        wake_turbulence: clamp(readNumber(raw.wake_turbulence, defaults.wake_turbulence), 0, 2),
        debug_view: debugView === "coverage" || debugView === "wake" || debugView === "turbulence"
            ? debugView
            : "final",
    };
}
