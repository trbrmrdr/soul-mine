import { normalizeChSize } from "../../config";
import type { GrassNumericInterval } from "./GrassInteractionMath";
export type { GrassNumericInterval } from "./GrassInteractionMath";

export type GrassTrailPreviewConfig = {
    enabled: boolean;
    contact_enabled: boolean;
    /** Градиентная заливка Contact Footprint (диск фактического stamp). */
    contact_fill: boolean;
    height: number;
    opacity: number;
    mode: GrassTrailPreviewMode;
};

export type GrassTrailApplicationConfig = {
    mix_override_enabled: boolean;
    mix_override: number;
    trail_only: boolean;
};

export type GrassInteractionIslandSpreadConfig = {
    enabled: boolean;
    color: string;
    radius: number;
    speed: number;
    life: number;
    fade_in_time: number;
    end_falloff_width: number;
    release_time: number;
    connect: number;
    mix: number;
    // Плотность клеток карты волны на один чанк окна; 0 = авто из
    // Density Map samples_per_chunk. Само окно всегда наследует Interaction.
    cells_per_chunk: number;
    debug_map_enabled: boolean;
    debug_channels: GrassInteractionIslandDebugChannels;
};

export type GrassInteractionPulseDebugChannels = {
    trail: boolean;
    pressure: boolean;
    fresh: boolean;
    output: boolean;
};

export type GrassInteractionIslandDebugChannels = {
    passable: boolean;
    reachable: boolean;
    seed: boolean;
    frontier: boolean;
    active: boolean;
};

/**
 * Два механизма закраски: `impulse` — разовый конверт по касанию
 * (travel/fade), `press` — состояние «насколько трава прижата сейчас»
 * (следует применённому изгибу, гейт по фактическому контакту).
 */
export type GrassInteractionPulseMode = "impulse" | "press";

export type GrassInteractionPulseConfig = {
    enabled: boolean;
    mode: GrassInteractionPulseMode;
    color: string;
    mix: number;
    travel_time: number;
    /** Связь travel_time ↔ Timing/open: заливка входит вместе с изгибом. */
    travel_link_open: boolean;
    fade_time: number;
    /** Связь fade_time ↔ Timing/close: заливка гаснет вместе с изгибом. */
    fade_link_close: boolean;
    softness: number;
    pressure_range: GrassNumericInterval;
    debug_map_enabled: boolean;
    debug_channels: GrassInteractionPulseDebugChannels;
    island: GrassInteractionIslandSpreadConfig;
};

export type GrassTrailAtlasUpdateMode = "full_atlas" | "dirty_chunks";

export type GrassTrailPreviewMode =
    | "applied"
    | "direction"
    | "stored"
    | "peak"
    | "age"
    | "time_left"
    | "raw";

export type GrassTrailConfig = {
    enabled: boolean;
    atlas_update_mode: GrassTrailAtlasUpdateMode;
    ch_size: number;
    resolution: number;
    radius: number;
    softness: number;
    front_fade: number;
    scatter: number;
    actor_radius_scale: number;
    actor_height_scale: number;
    actor_pressure_gain: number;
    actor_softness_scale: number;
    center_back: number;
    spread: number;
    thinness: number;
    react_height: number;
    pressure: number;
    tilt: number;
    open: number;
    turn: number;
    close: number;
    speed_range: GrassNumericInterval;
    pulse: GrassInteractionPulseConfig;
    application: GrassTrailApplicationConfig;
    preview: GrassTrailPreviewConfig;
};

export const GRASS_TRAIL_LIMITS = {
    ch_size: { min: 1, max: 31, step: 2 },
    resolution: { min: 32, max: 1024, step: 1 },
    radius: { min: 0.01, max: 2.0, step: 0.005 },
    softness: { min: 0.005, max: 1.5, step: 0.005 },
    front_fade: { min: 0.0, max: 0.6, step: 0.01 },
    scatter: { min: 0.0, max: 0.5, step: 0.005 },
    actorScale: { min: 0.01, max: 10.0, step: 0.001 },
    actorPressure: { min: 0.0, max: 10.0, step: 0.001 },
    center_back: { min: 0.0, max: 0.95, step: 0.01 },
    spread: { min: 0.0, max: 1.0, step: 0.01 },
    thinness: { min: 0.0, max: 1.0, step: 0.01 },
    react_height: { min: 0.0, max: 3.0, step: 0.02 },
    pressure: { min: 0.0, max: 2.0, step: 0.01 },
    tilt: { min: 0.0, max: 3.0, step: 0.01 },
    open: { min: 0.0, max: 2.0, step: 0.01 },
    turn: { min: 0.0, max: 3.0, step: 0.01 },
    close: { min: 0.0, max: 60.0, step: 0.1 },
    speed: { min: 0.0, max: 6.0, step: 0.01 },
    pulseMix: { min: 0.0, max: 1.0, step: 0.001 },
    pulseTravel: { min: 0.05, max: 4.0, step: 0.01 },
    pulseFade: { min: 0.0, max: 6.0, step: 0.01 },
    pulseSoftness: { min: 0.005, max: 0.5, step: 0.005 },
    pulsePressure: { min: 0.0, max: 1.0, step: 0.005 },
    islandRadius: { min: 0.25, max: 40.0, step: 0.05 },
    islandSpeed: { min: 0.1, max: 20.0, step: 0.05 },
    islandLife: { min: 0.1, max: 12.0, step: 0.05 },
    islandFadeIn: { min: 0.0, max: 4.0, step: 0.01 },
    islandEndFalloff: { min: 0.0, max: 40.0, step: 0.05 },
    islandRelease: { min: 0.0, max: 12.0, step: 0.01 },
    islandConnect: { min: 0.0, max: 1.0, step: 0.005 },
    islandMix: { min: 0.0, max: 1.0, step: 0.001 },
    islandCellsPerChunk: { min: 0, max: 16, step: 1 },
    applicationMix: { min: 0.0, max: 1.0, step: 0.001 },
    previewHeight: { min: 0.1, max: 10.0, step: 0.05 },
    previewOpacity: { min: 0.05, max: 1.0, step: 0.01 },
} as const;

// Дефолты выровнены по эталонному Project JSON пользователя (2026-07-21).
export const GRASS_TRAIL_DEFAULTS: GrassTrailConfig = {
    enabled: true,
    atlas_update_mode: "dirty_chunks",
    ch_size: 31,
    resolution: 660,
    radius: 0.34,
    softness: 0.29,
    front_fade: 0.15,
    scatter: 0.45,
    actor_radius_scale: 0.012,
    actor_height_scale: 0.725,
    actor_pressure_gain: 1.608,
    actor_softness_scale: 4.916,
    center_back: 0.026,
    spread: 0.56,
    thinness: 0.66,
    react_height: 1.14,
    pressure: 1.21,
    tilt: 3,
    open: 0.42,
    turn: 1.03,
    close: 7.2,
    speed_range: { min: 0.2, max: 1.2 },
    pulse: {
        enabled: true,
        mode: "press",
        color: "#b32dfb",
        mix: 0.607,
        // Эталонный экспорт 2026-07-21: тайминги пульса отвязаны от open/close
        // (1.35 ≠ 0.42, 3.27 ≠ 7.2), поэтому связки по умолчанию выключены —
        // иначе syncFromSource затёр бы значения при первом построении GUI.
        travel_time: 1.35,
        travel_link_open: false,
        fade_time: 3.27,
        fade_link_close: false,
        softness: 0.345,
        pressure_range: { min: 0.08, max: 0.2 },
        debug_map_enabled: false,
        debug_channels: {
            trail: true,
            pressure: true,
            fresh: true,
            output: true,
        },
        island: {
            enabled: true,
            color: "#7d5cff",
            radius: 12.849557385582322,
            speed: 2.6000665579097295,
            life: 5.099850873868975,
            fade_in_time: 0.25,
            end_falloff_width: 3.6,
            release_time: 2.79,
            connect: 0.145,
            mix: 0.8,
            cells_per_chunk: 0,
            debug_map_enabled: false,
            debug_channels: {
                passable: true,
                reachable: true,
                seed: true,
                frontier: true,
                active: true,
            },
        },
    },
    application: {
        // Эталонный экспорт 2026-07-21: override заливки включён по умолчанию.
        mix_override_enabled: true,
        mix_override: 1.0,
        trail_only: false,
    },
    preview: {
        enabled: false,
        contact_enabled: false,
        contact_fill: true,
        height: 0.35,
        opacity: 1,
        mode: "time_left",
    },
};

const clampNumber = (value: unknown, fallback: number, min: number, max: number) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

const asRecord = (value: unknown): Record<string, unknown> => {
    if (!value || typeof value !== "object") {
        return {};
    }
    return value as Record<string, unknown>;
};

const readInterval = (
    value: unknown,
    fallback: GrassNumericInterval,
    minLimit: number,
    maxLimit: number,
    legacyMin?: unknown,
    legacyMax?: unknown,
): GrassNumericInterval => {
    const raw = asRecord(value);
    const min = clampNumber(raw.min ?? legacyMin, fallback.min, minLimit, maxLimit);
    const max = clampNumber(raw.max ?? legacyMax, fallback.max, minLimit, maxLimit);
    return min <= max ? { min, max } : { min: max, max: min };
};

const PREVIEW_MODES: GrassTrailPreviewMode[] = [
    "applied",
    "direction",
    "stored",
    "peak",
    "age",
    "time_left",
    "raw",
];

const readPreviewMode = (value: unknown, fallback: GrassTrailPreviewMode): GrassTrailPreviewMode => {
    return typeof value === "string" && PREVIEW_MODES.includes(value as GrassTrailPreviewMode)
        ? value as GrassTrailPreviewMode
        : fallback;
};

export class GrassTrailConfigModel {
    static createDefaults(): GrassTrailConfig {
        return {
            ...GRASS_TRAIL_DEFAULTS,
            speed_range: {
                ...GRASS_TRAIL_DEFAULTS.speed_range,
            },
            pulse: {
                ...GRASS_TRAIL_DEFAULTS.pulse,
                pressure_range: {
                    ...GRASS_TRAIL_DEFAULTS.pulse.pressure_range,
                },
                debug_channels: {
                    ...GRASS_TRAIL_DEFAULTS.pulse.debug_channels,
                },
                island: {
                    ...GRASS_TRAIL_DEFAULTS.pulse.island,
                    debug_channels: {
                        ...GRASS_TRAIL_DEFAULTS.pulse.island.debug_channels,
                    },
                },
            },
            application: {
                ...GRASS_TRAIL_DEFAULTS.application,
            },
            preview: {
                ...GRASS_TRAIL_DEFAULTS.preview,
            },
        };
    }

    static normalize(value: unknown, minChunkSize: number): GrassTrailConfig {
        const defaults = GrassTrailConfigModel.createDefaults();
        const raw = asRecord(value);
        const pulseRaw = asRecord(raw.pulse);
        const pulseDebugRaw = asRecord(pulseRaw.debug_channels);
        const islandRaw = asRecord(pulseRaw.island);
        const islandDebugRaw = asRecord(islandRaw.debug_channels);
        const applicationRaw = asRecord(raw.application);
        const previewRaw = asRecord(raw.preview);
        const legacyPulseThreshold = clampNumber(
            pulseRaw.threshold,
            defaults.pulse.pressure_range.min,
            GRASS_TRAIL_LIMITS.pulsePressure.min,
            GRASS_TRAIL_LIMITS.pulsePressure.max,
        );
        const islandSpeed = clampNumber(
            islandRaw.speed,
            defaults.pulse.island.speed,
            GRASS_TRAIL_LIMITS.islandSpeed.min,
            GRASS_TRAIL_LIMITS.islandSpeed.max,
        );
        const legacyIslandFade = clampNumber(
            islandRaw.fade,
            defaults.pulse.island.release_time,
            0,
            6,
        );
        const legacyTailWidthRaw = islandRaw.tail_width ?? islandRaw.tailWidth;
        const legacyTailWidth = clampNumber(
            legacyTailWidthRaw,
            defaults.pulse.island.end_falloff_width,
            GRASS_TRAIL_LIMITS.islandEndFalloff.min,
            GRASS_TRAIL_LIMITS.islandEndFalloff.max,
        );
        const migratedEndFalloff = legacyTailWidthRaw != null
            ? legacyTailWidth
            : islandRaw.fade != null
                ? legacyIslandFade * islandSpeed
                : defaults.pulse.island.end_falloff_width;
        const migratedReleaseTime = islandRaw.fade != null
            ? legacyIslandFade
            : legacyTailWidthRaw != null
                ? legacyTailWidth / islandSpeed
                : defaults.pulse.island.release_time;

        return {
            enabled: raw.enabled !== false,
            // Приёмка A/B пройдена (2026-07-21): Dirty Chunks — единственный
            // production-путь (тот же RGBA, меньше CPU на всех платформах).
            // Ключ остаётся только совместимостью сейвов; Full Atlas — внутренний
            // эталон для тестов без GUI-переключателя.
            atlas_update_mode: "dirty_chunks",
            ch_size: Math.max(
                minChunkSize,
                normalizeChSize(raw.ch_size ?? defaults.ch_size, minChunkSize)
            ),
            resolution: Math.round(clampNumber(raw.resolution, defaults.resolution, GRASS_TRAIL_LIMITS.resolution.min, GRASS_TRAIL_LIMITS.resolution.max)),
            radius: clampNumber(raw.radius, defaults.radius, GRASS_TRAIL_LIMITS.radius.min, GRASS_TRAIL_LIMITS.radius.max),
            softness: clampNumber(raw.softness, defaults.softness, GRASS_TRAIL_LIMITS.softness.min, GRASS_TRAIL_LIMITS.softness.max),
            front_fade: clampNumber(raw.front_fade, defaults.front_fade, GRASS_TRAIL_LIMITS.front_fade.min, GRASS_TRAIL_LIMITS.front_fade.max),
            scatter: clampNumber(raw.scatter, defaults.scatter, GRASS_TRAIL_LIMITS.scatter.min, GRASS_TRAIL_LIMITS.scatter.max),
            actor_radius_scale: clampNumber(raw.actor_radius_scale ?? raw.actorRadiusScale, defaults.actor_radius_scale, GRASS_TRAIL_LIMITS.actorScale.min, GRASS_TRAIL_LIMITS.actorScale.max),
            actor_height_scale: clampNumber(raw.actor_height_scale ?? raw.actorHeightScale, defaults.actor_height_scale, GRASS_TRAIL_LIMITS.actorScale.min, GRASS_TRAIL_LIMITS.actorScale.max),
            actor_pressure_gain: clampNumber(raw.actor_pressure_gain ?? raw.actorPressureGain, defaults.actor_pressure_gain, GRASS_TRAIL_LIMITS.actorPressure.min, GRASS_TRAIL_LIMITS.actorPressure.max),
            actor_softness_scale: clampNumber(raw.actor_softness_scale ?? raw.actorSoftnessScale, defaults.actor_softness_scale, GRASS_TRAIL_LIMITS.actorScale.min, GRASS_TRAIL_LIMITS.actorScale.max),
            center_back: clampNumber(raw.center_back, defaults.center_back, GRASS_TRAIL_LIMITS.center_back.min, GRASS_TRAIL_LIMITS.center_back.max),
            spread: clampNumber(raw.spread ?? raw.split, defaults.spread, GRASS_TRAIL_LIMITS.spread.min, GRASS_TRAIL_LIMITS.spread.max),
            thinness: clampNumber(raw.thinness ?? raw.split_thin ?? raw.splitThin, defaults.thinness, GRASS_TRAIL_LIMITS.thinness.min, GRASS_TRAIL_LIMITS.thinness.max),
            react_height: clampNumber(raw.react_height ?? raw.height_react ?? raw.reactHeight, defaults.react_height, GRASS_TRAIL_LIMITS.react_height.min, GRASS_TRAIL_LIMITS.react_height.max),
            pressure: clampNumber(raw.pressure ?? raw.force, defaults.pressure, GRASS_TRAIL_LIMITS.pressure.min, GRASS_TRAIL_LIMITS.pressure.max),
            tilt: clampNumber(raw.tilt ?? raw.maxTilt, defaults.tilt, GRASS_TRAIL_LIMITS.tilt.min, GRASS_TRAIL_LIMITS.tilt.max),
            open: clampNumber(raw.open, defaults.open, GRASS_TRAIL_LIMITS.open.min, GRASS_TRAIL_LIMITS.open.max),
            turn: clampNumber(raw.turn ?? raw.turnTime, defaults.turn, GRASS_TRAIL_LIMITS.turn.min, GRASS_TRAIL_LIMITS.turn.max),
            close: clampNumber(raw.close, defaults.close, GRASS_TRAIL_LIMITS.close.min, GRASS_TRAIL_LIMITS.close.max),
            speed_range: readInterval(
                raw.speed_range,
                defaults.speed_range,
                GRASS_TRAIL_LIMITS.speed.min,
                GRASS_TRAIL_LIMITS.speed.max,
                raw.speed_start ?? raw.speedStart,
                raw.speed_end ?? raw.speedEnd,
            ),
            pulse: {
                enabled: pulseRaw.enabled === true,
                mode: pulseRaw.mode === "impulse" ? "impulse" : "press",
                color: typeof pulseRaw.color === "string" ? pulseRaw.color : defaults.pulse.color,
                mix: clampNumber(pulseRaw.mix, defaults.pulse.mix, GRASS_TRAIL_LIMITS.pulseMix.min, GRASS_TRAIL_LIMITS.pulseMix.max),
                travel_time: clampNumber(pulseRaw.travel_time, defaults.pulse.travel_time, GRASS_TRAIL_LIMITS.pulseTravel.min, GRASS_TRAIL_LIMITS.pulseTravel.max),
                travel_link_open: typeof pulseRaw.travel_link_open === "boolean"
                    ? pulseRaw.travel_link_open
                    : defaults.pulse.travel_link_open,
                fade_time: clampNumber(pulseRaw.fade_time, defaults.pulse.fade_time, GRASS_TRAIL_LIMITS.pulseFade.min, GRASS_TRAIL_LIMITS.pulseFade.max),
                fade_link_close: typeof pulseRaw.fade_link_close === "boolean"
                    ? pulseRaw.fade_link_close
                    : defaults.pulse.fade_link_close,
                softness: clampNumber(pulseRaw.softness, defaults.pulse.softness, GRASS_TRAIL_LIMITS.pulseSoftness.min, GRASS_TRAIL_LIMITS.pulseSoftness.max),
                pressure_range: readInterval(
                    pulseRaw.pressure_range,
                    defaults.pulse.pressure_range,
                    GRASS_TRAIL_LIMITS.pulsePressure.min,
                    GRASS_TRAIL_LIMITS.pulsePressure.max,
                    legacyPulseThreshold,
                    Math.min(1, legacyPulseThreshold + 0.12),
                ),
                debug_map_enabled: pulseRaw.debug_map_enabled === true,
                debug_channels: {
                    trail: pulseDebugRaw.trail !== false,
                    pressure: pulseDebugRaw.pressure !== false,
                    fresh: pulseDebugRaw.fresh !== false,
                    output: pulseDebugRaw.output !== false,
                },
                island: {
                    enabled: islandRaw.enabled !== false,
                    color: typeof islandRaw.color === "string"
                        ? islandRaw.color
                        : defaults.pulse.island.color,
                    radius: clampNumber(islandRaw.radius, defaults.pulse.island.radius, GRASS_TRAIL_LIMITS.islandRadius.min, GRASS_TRAIL_LIMITS.islandRadius.max),
                    speed: islandSpeed,
                    life: clampNumber(islandRaw.life, defaults.pulse.island.life, GRASS_TRAIL_LIMITS.islandLife.min, GRASS_TRAIL_LIMITS.islandLife.max),
                    fade_in_time: clampNumber(
                        islandRaw.fade_in_time ?? islandRaw.fadeInTime,
                        defaults.pulse.island.fade_in_time,
                        GRASS_TRAIL_LIMITS.islandFadeIn.min,
                        GRASS_TRAIL_LIMITS.islandFadeIn.max,
                    ),
                    end_falloff_width: clampNumber(
                        islandRaw.end_falloff_width ?? islandRaw.endFalloffWidth,
                        migratedEndFalloff,
                        GRASS_TRAIL_LIMITS.islandEndFalloff.min,
                        GRASS_TRAIL_LIMITS.islandEndFalloff.max,
                    ),
                    release_time: clampNumber(
                        islandRaw.release_time ?? islandRaw.releaseTime,
                        migratedReleaseTime,
                        GRASS_TRAIL_LIMITS.islandRelease.min,
                        GRASS_TRAIL_LIMITS.islandRelease.max,
                    ),
                    connect: clampNumber(islandRaw.connect, defaults.pulse.island.connect, GRASS_TRAIL_LIMITS.islandConnect.min, GRASS_TRAIL_LIMITS.islandConnect.max),
                    mix: clampNumber(islandRaw.mix, defaults.pulse.island.mix, GRASS_TRAIL_LIMITS.islandMix.min, GRASS_TRAIL_LIMITS.islandMix.max),
                    cells_per_chunk: Math.round(clampNumber(
                        islandRaw.cells_per_chunk,
                        defaults.pulse.island.cells_per_chunk,
                        GRASS_TRAIL_LIMITS.islandCellsPerChunk.min,
                        GRASS_TRAIL_LIMITS.islandCellsPerChunk.max,
                    )),
                    debug_map_enabled: islandRaw.debug_map_enabled === true,
                    debug_channels: {
                        passable: islandDebugRaw.passable !== false,
                        reachable: islandDebugRaw.reachable !== false,
                        seed: islandDebugRaw.seed !== false,
                        frontier: islandDebugRaw.frontier !== false,
                        active: islandDebugRaw.active !== false,
                    },
                },
            },
            application: {
                mix_override_enabled: typeof applicationRaw.mix_override_enabled === "boolean"
                    ? applicationRaw.mix_override_enabled
                    : typeof raw.mixOverrideEnabled === "boolean"
                        ? raw.mixOverrideEnabled
                        : defaults.application.mix_override_enabled,
                mix_override: clampNumber(applicationRaw.mix_override ?? raw.mixOverride, defaults.application.mix_override, GRASS_TRAIL_LIMITS.applicationMix.min, GRASS_TRAIL_LIMITS.applicationMix.max),
                trail_only: applicationRaw.trail_only === true || raw.trailOnly === true,
            },
            preview: {
                enabled: previewRaw.enabled === true || raw.preview === true,
                contact_enabled: previewRaw.contact_enabled === true,
                contact_fill: previewRaw.contact_fill !== false,
                height: clampNumber(previewRaw.height ?? raw.previewHeight, defaults.preview.height, GRASS_TRAIL_LIMITS.previewHeight.min, GRASS_TRAIL_LIMITS.previewHeight.max),
                opacity: clampNumber(previewRaw.opacity ?? raw.previewOpacity, defaults.preview.opacity, GRASS_TRAIL_LIMITS.previewOpacity.min, GRASS_TRAIL_LIMITS.previewOpacity.max),
                mode: readPreviewMode(previewRaw.mode ?? raw.previewMode, defaults.preview.mode),
            },
        };
    }
}
