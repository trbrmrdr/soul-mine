export type GroundHeightMaskMode = "masked" | "soft";

export type GroundHeightMaskConfig = {
    enabled: boolean;
    mode: GroundHeightMaskMode;
    heightMin: number;
    heightMax: number;
    invert: boolean;
    strength: number;
    cutoff: number;
    softness: number;
};

export const createDisabledGroundHeightMask = (): GroundHeightMaskConfig => ({
    enabled: false,
    mode: "soft",
    heightMin: -0.1,
    heightMax: 0.1,
    invert: false,
    strength: 1,
    cutoff: 0.5,
    softness: 0.08,
});

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

const smoothstep = (edge0: number, edge1: number, value: number) => {
    const t = clamp01((value - edge0) / Math.max(0.000001, edge1 - edge0));
    return t * t * (3 - 2 * t);
};

export function normalizeGroundHeightMaskConfig(
    raw: Partial<GroundHeightMaskConfig> | null | undefined,
): GroundHeightMaskConfig {
    const defaults = createDisabledGroundHeightMask();
    const heightMin = Number.isFinite(Number(raw?.heightMin)) ? Number(raw?.heightMin) : defaults.heightMin;
    const heightMax = Number.isFinite(Number(raw?.heightMax)) ? Number(raw?.heightMax) : defaults.heightMax;
    return {
        enabled: raw?.enabled === true,
        mode: raw?.mode === "masked" ? "masked" : "soft",
        heightMin,
        heightMax,
        invert: raw?.invert === true,
        strength: clamp01(Number.isFinite(Number(raw?.strength)) ? Number(raw?.strength) : defaults.strength),
        cutoff: clamp01(Number.isFinite(Number(raw?.cutoff)) ? Number(raw?.cutoff) : defaults.cutoff),
        softness: Math.max(0.001, Math.min(0.5, Number(raw?.softness) || defaults.softness)),
    };
}

export function groundHeightMaskConfigKey(config: GroundHeightMaskConfig) {
    if (!config.enabled) return "off";
    const numberKey = (value: number) => {
        const finite = Number.isFinite(value) ? value : 0;
        return Object.is(finite, -0) ? "0" : String(finite);
    };
    return [
        config.mode,
        numberKey(config.heightMin),
        numberKey(config.heightMax),
        config.invert ? "invert" : "normal",
        numberKey(config.strength),
        numberKey(config.cutoff),
        numberKey(config.softness),
    ].join("|");
}

// CPU-эквивалент terrainAlphaMask для Height source. Он используется только
// при создании/stream входящего чанка; в кадре карта не пересчитывается.
export function sampleGroundHeightMask(height: number, config: GroundHeightMaskConfig) {
    if (!config.enabled) return 1;
    const heightMax = Math.max(config.heightMin + 0.0001, config.heightMax);
    let source = smoothstep(config.heightMin, heightMax, height);
    if (config.invert) source = 1 - source;
    const shaped = smoothstep(
        config.cutoff - config.softness,
        config.cutoff + config.softness,
        source,
    );
    const mask = 1 + (shaped - 1) * config.strength;
    return config.mode === "masked" ? (mask >= 0.5 ? 1 : 0) : clamp01(mask);
}
