export type WindDissolveMode = "out" | "old-to-new" | "in";

export type WindDissolveConfig = {
    lifetimeMs: number;
    speed: number;
    directionDeg: number;
    noiseScale: number;
    turbulence: number;
    smear: number;
    edgeSoftness: number;
    color: string;
};

export type WindDissolveTimeline = {
    progress: number;
    oldDissolve: number;
    newReveal: number;
};

export const WIND_DISSOLVE_DEFAULTS: Readonly<WindDissolveConfig> = Object.freeze({
    lifetimeMs: 1400,
    speed: 1,
    directionDeg: 12,
    noiseScale: 3.2,
    turbulence: 0.72,
    smear: 0.18,
    edgeSoftness: 0.12,
    color: "#dff9ff",
});

const finiteInRange = (value: unknown, fallback: number, min: number, max: number) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.max(min, Math.min(max, numeric)) : fallback;
};

export const clampWindDissolveProgress = (value: unknown) => finiteInRange(value, 0, 0, 1);

export const smootherstepWindDissolve = (value: unknown) => {
    const progress = clampWindDissolveProgress(value);
    return progress * progress * progress * (progress * (progress * 6 - 15) + 10);
};

export const normalizeWindDissolveDirection = (value: unknown) => {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return WIND_DISSOLVE_DEFAULTS.directionDeg;
    return ((numeric % 360) + 360) % 360;
};

const normalizeColor = (value: unknown) => {
    const color = String(value ?? "").trim();
    return /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : WIND_DISSOLVE_DEFAULTS.color;
};

export function normalizeWindDissolveConfig(
    raw: Partial<WindDissolveConfig> | null | undefined = null,
): WindDissolveConfig {
    const source = raw ?? {};
    return {
        lifetimeMs: finiteInRange(
            source.lifetimeMs,
            WIND_DISSOLVE_DEFAULTS.lifetimeMs,
            16,
            30000,
        ),
        speed: finiteInRange(source.speed, WIND_DISSOLVE_DEFAULTS.speed, 0.01, 20),
        directionDeg: normalizeWindDissolveDirection(source.directionDeg),
        noiseScale: finiteInRange(source.noiseScale, WIND_DISSOLVE_DEFAULTS.noiseScale, 0.25, 30),
        turbulence: finiteInRange(source.turbulence, WIND_DISSOLVE_DEFAULTS.turbulence, 0, 1),
        smear: finiteInRange(source.smear, WIND_DISSOLVE_DEFAULTS.smear, 0, 0.45),
        edgeSoftness: finiteInRange(
            source.edgeSoftness,
            WIND_DISSOLVE_DEFAULTS.edgeSoftness,
            0.001,
            0.25,
        ),
        color: normalizeColor(source.color),
    };
}

export function windDissolveDirectionVector(directionDeg: unknown): readonly [number, number] {
    const radians = normalizeWindDissolveDirection(directionDeg) * Math.PI / 180;
    return [Math.cos(radians), Math.sin(radians)];
}

/**
 * В двухкадровом режиме обе маски идут по одному порогу: старая краска исчезает
 * ровно там, где появляется новая. Это исключает пустой/белый кадр между ними.
 * Однокадровый режим использует ту же кривую только для выхода в прозрачность.
 */
export function resolveWindDissolveTimeline(
    rawProgress: unknown,
    mode: WindDissolveMode,
): WindDissolveTimeline {
    const progress = clampWindDissolveProgress(rawProgress);
    if (mode === "out") {
        return {
            progress,
            oldDissolve: smootherstepWindDissolve(progress),
            newReveal: 0,
        };
    }

    const paintProgress = smootherstepWindDissolve(progress);
    if (mode === "in") {
        return {
            progress,
            oldDissolve: 1,
            newReveal: paintProgress,
        };
    }

    return {
        progress,
        oldDissolve: paintProgress,
        newReveal: paintProgress,
    };
}

export function windDissolveProgressAt(elapsedMs: unknown, lifetimeMs: unknown) {
    const elapsed = Math.max(0, Number(elapsedMs) || 0);
    const duration = finiteInRange(lifetimeMs, WIND_DISSOLVE_DEFAULTS.lifetimeMs, 16, 30000);
    return clampWindDissolveProgress(elapsed / duration);
}
