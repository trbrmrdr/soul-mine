export type PencilConfig = {
    enabled: boolean;
    resolutionScale: number;
    lineColor: string;
    lineOpacity: number;
    edgeLow: number;
    edgeHigh: number;
    diffuseWeight: number;
    normalWeight: number;
    noiseStrength: number;
};

const clamp = (value: unknown, fallback: number, min: number, max: number) => {
    const parsed = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(parsed) ? parsed : fallback));
};

export function createPencilConfigDefaults(): PencilConfig {
    return {
        enabled: false,
        resolutionScale: 1,
        lineColor: "#521f33",
        lineOpacity: 0.5,
        edgeLow: 0.01,
        edgeHigh: 0.03,
        diffuseWeight: 0.6,
        normalWeight: 0.3,
        noiseStrength: 10,
    };
}

export function normalizePencilConfig(input: Partial<PencilConfig> | null | undefined): PencilConfig {
    const defaults = createPencilConfigDefaults();
    const low = clamp(input?.edgeLow, defaults.edgeLow, 0, 1);
    return {
        enabled: input?.enabled === true,
        resolutionScale: clamp(input?.resolutionScale, defaults.resolutionScale, 0.15, 1),
        lineColor: typeof input?.lineColor === "string" ? input.lineColor : defaults.lineColor,
        lineOpacity: clamp(input?.lineOpacity, defaults.lineOpacity, 0, 1),
        edgeLow: low,
        edgeHigh: clamp(input?.edgeHigh, defaults.edgeHigh, low + 0.0001, 1),
        diffuseWeight: clamp(input?.diffuseWeight, defaults.diffuseWeight, 0, 2),
        normalWeight: clamp(input?.normalWeight, defaults.normalWeight, 0, 2),
        noiseStrength: clamp(input?.noiseStrength, defaults.noiseStrength, 0, 40),
    };
}

export function normalizePencilConfigInPlace(target: PencilConfig) {
    Object.assign(target, normalizePencilConfig(target));
    return target;
}
