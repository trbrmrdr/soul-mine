export type GlitchConfig = {
    enabled: boolean;
    block: number;
    drift: number;
    jitter: number;
    jump: number;
    shake: number;
};

const clamp01 = (value: unknown, fallback: number) => {
    const parsed = Number(value);
    return Math.max(0, Math.min(1, Number.isFinite(parsed) ? parsed : fallback));
};

export function createGlitchConfigDefaults(): GlitchConfig {
    return {
        enabled: false,
        block: 0.15,
        drift: 0.2,
        jitter: 0.12,
        jump: 0.05,
        shake: 0.04,
    };
}

export function normalizeGlitchConfig(input: Partial<GlitchConfig> | null | undefined): GlitchConfig {
    const defaults = createGlitchConfigDefaults();
    return {
        enabled: input?.enabled === true,
        block: clamp01(input?.block, defaults.block),
        drift: clamp01(input?.drift, defaults.drift),
        jitter: clamp01(input?.jitter, defaults.jitter),
        jump: clamp01(input?.jump, defaults.jump),
        shake: clamp01(input?.shake, defaults.shake),
    };
}

export function normalizeGlitchConfigInPlace(target: GlitchConfig) {
    Object.assign(target, normalizeGlitchConfig(target));
    return target;
}
