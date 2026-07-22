export type ToneMappingMode = "neutral" | "aces" | "agx" | "cineon" | "reinhard";

export const TONE_MAPPING_MODES: readonly ToneMappingMode[] = [
    "neutral",
    "aces",
    "agx",
    "cineon",
    "reinhard",
];

export type ToneMappingConfig = {
    enabled: boolean;
    mode: ToneMappingMode;
    exposure: number;
};

const clampExposure = (value: unknown, fallback: number) => {
    const parsed = Number(value);
    return Math.max(0, Math.min(4, Number.isFinite(parsed) ? parsed : fallback));
};

const normalizeMode = (value: unknown, fallback: ToneMappingMode): ToneMappingMode => {
    return TONE_MAPPING_MODES.includes(value as ToneMappingMode)
        ? (value as ToneMappingMode)
        : fallback;
};

export function createToneMappingConfigDefaults(): ToneMappingConfig {
    return {
        enabled: false,
        mode: "neutral",
        exposure: 1,
    };
}

export function normalizeToneMappingConfig(
    input: Partial<ToneMappingConfig> | null | undefined,
): ToneMappingConfig {
    const defaults = createToneMappingConfigDefaults();
    return {
        enabled: input?.enabled === true,
        mode: normalizeMode(input?.mode, defaults.mode),
        exposure: clampExposure(input?.exposure, defaults.exposure),
    };
}

export function normalizeToneMappingConfigInPlace(target: ToneMappingConfig) {
    Object.assign(target, normalizeToneMappingConfig(target));
    return target;
}

/** Целочисленный индекс режима для uniform шейдера. Порядок фиксирован контрактом. */
export function toneMappingModeIndex(mode: ToneMappingMode): number {
    switch (mode) {
        case "agx": return 1;
        case "aces": return 2;
        case "cineon": return 3;
        case "reinhard": return 4;
        case "neutral":
        default: return 0;
    }
}
