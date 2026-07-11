export type StreakConfig = {
    enabled: boolean;
    threshold: number;
    stretch: number;
    intensity: number;
    tint: string;
    budget: {
        resolutionScale: number;
        maxLevels: number;
    };
};

const clamp = (value: unknown, fallback: number, min: number, max: number) => {
    const parsed = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(parsed) ? parsed : fallback));
};

export function createStreakConfigDefaults(): StreakConfig {
    return {
        enabled: false,
        threshold: 1,
        stretch: 0.75,
        intensity: 0.35,
        tint: "#8c8cff",
        budget: {
            resolutionScale: 0.5,
            maxLevels: 10,
        },
    };
}

export function normalizeStreakConfig(input: Partial<StreakConfig> | null | undefined): StreakConfig {
    const defaults = createStreakConfigDefaults();
    return {
        enabled: input?.enabled === true,
        threshold: clamp(input?.threshold, defaults.threshold, 0, 5),
        stretch: clamp(input?.stretch, defaults.stretch, 0, 1),
        intensity: clamp(input?.intensity, defaults.intensity, 0, 2),
        tint: typeof input?.tint === "string" ? input.tint : defaults.tint,
        budget: {
            resolutionScale: clamp(input?.budget?.resolutionScale, defaults.budget.resolutionScale, 0.25, 1),
            maxLevels: Math.round(clamp(input?.budget?.maxLevels, defaults.budget.maxLevels, 3, 16)),
        },
    };
}

export function normalizeStreakConfigInPlace(target: StreakConfig) {
    const normalized = normalizeStreakConfig(target);
    target.enabled = normalized.enabled;
    target.threshold = normalized.threshold;
    target.stretch = normalized.stretch;
    target.intensity = normalized.intensity;
    target.tint = normalized.tint;
    Object.assign(target.budget, normalized.budget);
    return target;
}
