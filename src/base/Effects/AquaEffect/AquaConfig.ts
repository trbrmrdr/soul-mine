export type AquaConfig = {
    enabled: boolean;
    resolutionScale: number;
    sampleCount: number;
};

const clamp = (value: unknown, fallback: number, min: number, max: number) => {
    const parsed = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(parsed) ? parsed : fallback));
};

export function createAquaConfigDefaults(): AquaConfig {
    return { enabled: false, resolutionScale: 1, sampleCount: 2 };
}

export function normalizeAquaConfig(input: Partial<AquaConfig> | null | undefined): AquaConfig {
    const defaults = createAquaConfigDefaults();
    return {
        enabled: input?.enabled === true,
        resolutionScale: clamp(input?.resolutionScale, defaults.resolutionScale, 0.15, 1),
        sampleCount: Math.round(clamp(input?.sampleCount, defaults.sampleCount, 1, 30)),
    };
}

export function normalizeAquaConfigInPlace(target: AquaConfig) {
    Object.assign(target, normalizeAquaConfig(target));
    return target;
}
