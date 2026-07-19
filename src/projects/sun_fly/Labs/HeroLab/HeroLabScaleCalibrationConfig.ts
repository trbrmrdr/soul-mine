export type HeroLabScaleDimension = "height" | "width" | "depth";

export type HeroLabScaleCalibrationConfig = {
    meters_per_unit: number;
    reference_enabled: boolean;
    reference_size_m: number;
    principal_dimension: HeroLabScaleDimension;
    target_size_m: number;
};

const clampFinite = (value: unknown, fallback: number, min: number, max: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
};

export function createHeroLabScaleCalibrationDefaults(): HeroLabScaleCalibrationConfig {
    return {
        meters_per_unit: 0.1,
        reference_enabled: true,
        reference_size_m: 0.1,
        principal_dimension: "height",
        target_size_m: 0.1,
    };
}

export function normalizeHeroLabScaleCalibrationConfig(
    source: Partial<HeroLabScaleCalibrationConfig> | null | undefined,
): HeroLabScaleCalibrationConfig {
    const defaults = createHeroLabScaleCalibrationDefaults();
    const config = source && typeof source === "object"
        ? source as HeroLabScaleCalibrationConfig
        : defaults;

    config.meters_per_unit = clampFinite(config.meters_per_unit, defaults.meters_per_unit, 0.001, 100);
    config.reference_enabled = config.reference_enabled !== false;
    config.reference_size_m = clampFinite(config.reference_size_m, defaults.reference_size_m, 0.001, 1000);
    config.principal_dimension = config.principal_dimension === "width" || config.principal_dimension === "depth"
        ? config.principal_dimension
        : "height";
    config.target_size_m = clampFinite(config.target_size_m, defaults.target_size_m, 0.001, 1000);
    return config;
}
