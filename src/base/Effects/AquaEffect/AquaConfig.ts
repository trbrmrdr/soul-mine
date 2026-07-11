export type AquaConfig = {
    enabled: boolean;
    resolutionScale: number;
    sampleCount: number;
    pigment: number;
    contrast: number;
    edgeStrength: number;
    paperStrength: number;
};

const clamp = (value: unknown, fallback: number, min: number, max: number) => {
    const parsed = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(parsed) ? parsed : fallback));
};

export function createAquaConfigDefaults(): AquaConfig {
    return {
        enabled: false,
        resolutionScale: 1,
        sampleCount: 2,
        pigment: 1.3,
        contrast: 1.12,
        edgeStrength: 1.1,
        paperStrength: 0.12,
    };
}

export function normalizeAquaConfig(input: Partial<AquaConfig> | null | undefined): AquaConfig {
    const defaults = createAquaConfigDefaults();
    return {
        enabled: input?.enabled === true,
        resolutionScale: clamp(input?.resolutionScale, defaults.resolutionScale, 0.15, 1),
        sampleCount: Math.round(clamp(input?.sampleCount, defaults.sampleCount, 1, 30)),
        pigment: clamp(input?.pigment, defaults.pigment, 0, 2.5),
        contrast: clamp(input?.contrast, defaults.contrast, 0.5, 2),
        edgeStrength: clamp(input?.edgeStrength, defaults.edgeStrength, 0, 2.5),
        paperStrength: clamp(input?.paperStrength, defaults.paperStrength, 0, 1),
    };
}

export function normalizeAquaConfigInPlace(target: AquaConfig) {
    Object.assign(target, normalizeAquaConfig(target));
    return target;
}
