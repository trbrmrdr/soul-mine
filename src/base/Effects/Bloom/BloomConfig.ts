export type BloomConfig = {
    enabled: boolean;
    strength: number;
    radius: number;
    threshold: number;
    resolutionScale: number;
};

const clamp = (value: unknown, fallback: number, min: number, max: number) => {
    const parsed = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(parsed) ? parsed : fallback));
};

export function createBloomConfigDefaults(): BloomConfig {
    return {
        enabled: false,
        strength: 0.5,
        radius: 0,
        threshold: 0,
        resolutionScale: 0.5,
    };
}

export function normalizeBloomConfig(input: Partial<BloomConfig> | null | undefined): BloomConfig {
    const defaults = createBloomConfigDefaults();
    return {
        enabled: input?.enabled === true,
        strength: clamp(input?.strength, defaults.strength, 0, 4),
        radius: clamp(input?.radius, defaults.radius, 0, 2),
        threshold: clamp(input?.threshold, defaults.threshold, 0, 5),
        resolutionScale: clamp(input?.resolutionScale, defaults.resolutionScale, 0.15, 1),
    };
}

export function normalizeBloomConfigInPlace(target: BloomConfig) {
    Object.assign(target, normalizeBloomConfig(target));
    return target;
}
