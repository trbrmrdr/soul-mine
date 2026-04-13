import { normalizeChSize } from "../../config";

export type GrassTrailPreviewConfig = {
    enabled: boolean;
    height: number;
    opacity: number;
    mode: GrassTrailPreviewMode;
};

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
    ch_size: number;
    resolution: number;
    radius: number;
    softness: number;
    scatter: number;
    center_back: number;
    react_height: number;
    tilt: number;
    open: number;
    close: number;
    preview: GrassTrailPreviewConfig;
};

export const GRASS_TRAIL_LIMITS = {
    ch_size: { min: 1, max: 31, step: 2 },
    resolution: { min: 32, max: 1024, step: 1 },
    radius: { min: 0.01, max: 10.0, step: 0.001 },
    softness: { min: 0.001, max: 10.0, step: 0.001 },
    scatter: { min: 0.0, max: 1.0, step: 0.001 },
    center_back: { min: 0.0, max: 0.95, step: 0.001 },
    react_height: { min: 0.0, max: 10.0, step: 0.01 },
    tilt: { min: 0.0, max: 5.0, step: 0.001 },
    open: { min: 0.0, max: 10.0, step: 0.01 },
    close: { min: 0.0, max: 60.0, step: 0.01 },
    previewHeight: { min: 0.1, max: 10.0, step: 0.01 },
    previewOpacity: { min: 0.05, max: 1.0, step: 0.01 },
} as const;

export const GRASS_TRAIL_DEFAULTS: GrassTrailConfig = {
    enabled: true,
    ch_size: 3,
    resolution: 256,
    radius: 0.8,
    softness: 0.2,
    scatter: 0.12,
    center_back: 0.015,
    react_height: 0.35,
    tilt: 0.18,
    open: 0.18,
    close: 3.5,
    preview: {
        enabled: false,
        height: 1.25,
        opacity: 0.92,
        mode: "applied",
    },
};

const clampNumber = (value: unknown, fallback: number, min: number, max: number) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

const readNumber = (value: unknown, fallback: number) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
};

const asRecord = (value: unknown): Record<string, unknown> => {
    if (!value || typeof value !== "object") {
        return {};
    }
    return value as Record<string, unknown>;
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
            preview: {
                ...GRASS_TRAIL_DEFAULTS.preview,
            },
        };
    }

    static normalize(value: unknown, minChunkSize: number): GrassTrailConfig {
        const defaults = GrassTrailConfigModel.createDefaults();
        const raw = asRecord(value);
        const previewRaw = asRecord(raw.preview);

        return {
            enabled: raw.enabled !== false,
            ch_size: Math.max(
                minChunkSize,
                normalizeChSize(raw.ch_size ?? defaults.ch_size, minChunkSize)
            ),
            resolution: Math.round(clampNumber(raw.resolution, defaults.resolution, GRASS_TRAIL_LIMITS.resolution.min, GRASS_TRAIL_LIMITS.resolution.max)),
            radius: readNumber(raw.radius, defaults.radius),
            softness: readNumber(raw.softness, defaults.softness),
            scatter: readNumber(raw.scatter, defaults.scatter),
            center_back: readNumber(raw.center_back, defaults.center_back),
            react_height: readNumber(raw.react_height ?? raw.height_react ?? raw.reactHeight, defaults.react_height),
            tilt: readNumber(raw.tilt ?? raw.maxTilt, defaults.tilt),
            open: readNumber(raw.open, defaults.open),
            close: readNumber(raw.close, defaults.close),
            preview: {
                enabled: previewRaw.enabled === true || raw.preview === true,
                height: readNumber(previewRaw.height ?? raw.previewHeight, defaults.preview.height),
                opacity: readNumber(previewRaw.opacity ?? raw.previewOpacity, defaults.preview.opacity),
                mode: readPreviewMode(previewRaw.mode ?? raw.previewMode, defaults.preview.mode),
            },
        };
    }
}
