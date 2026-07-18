import { Vector3 } from "three";

import { objV3Get } from "../../../../helper/ThreeHelper";

export type HeroActorBoundsConfig = {
    measured: boolean;
    height: number;
    width: number;
    depth: number;
    radius: number;
    sphereRadius: number;
    center: Vector3;
    updatedAt: number;
};

export type HeroActorInteractionConfig = {
    auto: boolean;
    contactOffset: Vector3;
    radiusScale: number;
    heightScale: number;
    pressureScale: number;
    softnessScale: number;
};

export type HeroActorDebugConfig = {
    enabled: boolean;
    bounds: boolean;
    interaction: boolean;
};

export type HeroActorProfileConfig = {
    bounds: HeroActorBoundsConfig;
    interaction: HeroActorInteractionConfig;
    debug: HeroActorDebugConfig;
};

export type HeroActorMeasuredBounds = {
    height: number;
    width: number;
    depth: number;
    radius: number;
    sphereRadius: number;
    center: Vector3;
};

const clampNumber = (value: unknown, fallback: number, min: number, max: number) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

const asRecord = (value: unknown): Record<string, any> => {
    if (!value || typeof value !== "object") return {};
    return value as Record<string, any>;
};

export function createHeroActorProfileDefaults(): HeroActorProfileConfig {
    return {
        bounds: {
            measured: false,
            height: 0.35,
            width: 0.24,
            depth: 0.32,
            radius: 0.16,
            sphereRadius: 0.22,
            center: new Vector3(0, 0.18, 0),
            updatedAt: 0,
        },
        interaction: {
            auto: false,
            // Совпадает с Legacy contact offset (conf.interaction.dpos): включение auto
            // не должно сдвигать точку контакта травы относительно legacy-пути.
            contactOffset: new Vector3(0, -0.02, 0.16),
            radiusScale: 0.55,
            heightScale: 1.0,
            pressureScale: 1.0,
            softnessScale: 0.35,
        },
        debug: {
            enabled: false,
            bounds: true,
            interaction: true,
        },
    };
}

export function normalizeHeroActorProfileConfig(input: unknown): HeroActorProfileConfig {
    const defaults = createHeroActorProfileDefaults();
    const raw = asRecord(input);
    const boundsRaw = asRecord(raw.bounds);
    const interactionRaw = asRecord(raw.interaction);
    const debugRaw = asRecord(raw.debug);

    const width = clampNumber(boundsRaw.width, defaults.bounds.width, 0.001, 100);
    const height = clampNumber(boundsRaw.height, defaults.bounds.height, 0.001, 100);
    const depth = clampNumber(boundsRaw.depth, defaults.bounds.depth, 0.001, 100);
    const radiusFallback = Math.max(width, depth) * 0.5;

    return {
        bounds: {
            measured: boundsRaw.measured === true,
            width,
            height,
            depth,
            radius: clampNumber(boundsRaw.radius, radiusFallback, 0.001, 100),
            sphereRadius: clampNumber(boundsRaw.sphereRadius, Math.max(radiusFallback, height * 0.5), 0.001, 100),
            center: objV3Get(boundsRaw.center ?? defaults.bounds.center),
            updatedAt: Math.max(0, Number(boundsRaw.updatedAt) || 0),
        },
        interaction: {
            auto: interactionRaw.auto === true,
            contactOffset: objV3Get(interactionRaw.contactOffset ?? defaults.interaction.contactOffset),
            radiusScale: clampNumber(interactionRaw.radiusScale, defaults.interaction.radiusScale, 0.01, 10),
            heightScale: clampNumber(interactionRaw.heightScale, defaults.interaction.heightScale, 0.01, 10),
            pressureScale: clampNumber(interactionRaw.pressureScale, defaults.interaction.pressureScale, 0, 10),
            softnessScale: clampNumber(interactionRaw.softnessScale, defaults.interaction.softnessScale, 0, 10),
        },
        debug: {
            enabled: debugRaw.enabled === true,
            bounds: debugRaw.bounds !== false,
            interaction: debugRaw.interaction !== false,
        },
    };
}

export function applyHeroActorProfileConfig(
    target: HeroActorProfileConfig,
    input: unknown,
) {
    const source = normalizeHeroActorProfileConfig(input);
    target.bounds.measured = source.bounds.measured;
    target.bounds.height = source.bounds.height;
    target.bounds.width = source.bounds.width;
    target.bounds.depth = source.bounds.depth;
    target.bounds.radius = source.bounds.radius;
    target.bounds.sphereRadius = source.bounds.sphereRadius;
    target.bounds.center.copy(source.bounds.center);
    target.bounds.updatedAt = source.bounds.updatedAt;

    target.interaction.auto = source.interaction.auto;
    target.interaction.contactOffset.copy(source.interaction.contactOffset);
    target.interaction.radiusScale = source.interaction.radiusScale;
    target.interaction.heightScale = source.interaction.heightScale;
    target.interaction.pressureScale = source.interaction.pressureScale;
    target.interaction.softnessScale = source.interaction.softnessScale;

    target.debug.enabled = source.debug.enabled;
    target.debug.bounds = source.debug.bounds;
    target.debug.interaction = source.debug.interaction;
    return target;
}

export function applyMeasuredBoundsToHeroActorProfile(
    profile: HeroActorProfileConfig,
    measured: HeroActorMeasuredBounds,
) {
    profile.bounds.measured = true;
    profile.bounds.height = clampNumber(measured.height, profile.bounds.height, 0.001, 100);
    profile.bounds.width = clampNumber(measured.width, profile.bounds.width, 0.001, 100);
    profile.bounds.depth = clampNumber(measured.depth, profile.bounds.depth, 0.001, 100);
    profile.bounds.radius = clampNumber(measured.radius, profile.bounds.radius, 0.001, 100);
    profile.bounds.sphereRadius = clampNumber(measured.sphereRadius, profile.bounds.sphereRadius, 0.001, 100);
    profile.bounds.center.copy(objV3Get(measured.center));
    profile.bounds.updatedAt = Date.now();
}
