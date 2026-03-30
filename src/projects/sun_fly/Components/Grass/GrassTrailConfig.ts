import { normalizeChSize } from "../../config";

export type GrassTrailPreviewConfig = {
    enabled: boolean;
    height: number;
    opacity: number;
};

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

export class GrassTrailConfigModel {
    static createDefaults(): GrassTrailConfig {
        return {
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
            },
        };
    }

    static normalize(value: unknown, minChunkSize: number): GrassTrailConfig {
        const defaults = GrassTrailConfigModel.createDefaults();
        const raw = asRecord(value);
        const previewRaw = asRecord(raw.preview);

        const legacyOpenSpeed = Number(raw.openSpeed);
        const legacyCloseSpeed = Number(raw.closeSpeed);
        const legacyTrailLength = Number(raw.trailLength);
        const legacyEraseSpeed = Number(raw.eraseSpeed);

        let open = raw.open;
        if (open == null) {
            open = Number.isFinite(legacyOpenSpeed) && legacyOpenSpeed > 0
                ? 4.605170186 / legacyOpenSpeed
                : defaults.open;
        }

        let close = raw.close;
        if (close == null) {
            if (Number.isFinite(legacyTrailLength) && Number.isFinite(legacyEraseSpeed) && legacyEraseSpeed > 0) {
                close = legacyTrailLength / legacyEraseSpeed;
            } else if (Number.isFinite(legacyCloseSpeed) && legacyCloseSpeed > 0) {
                close = 4.605170186 / legacyCloseSpeed;
            } else {
                close = defaults.close;
            }
        }

        return {
            enabled: raw.enabled !== false,
            ch_size: Math.max(
                minChunkSize,
                normalizeChSize(raw.ch_size ?? defaults.ch_size, minChunkSize)
            ),
            resolution: Math.round(clampNumber(raw.resolution, defaults.resolution, 32, 1024)),
            radius: clampNumber(raw.radius, defaults.radius, 0.01, 10.0),
            softness: clampNumber(raw.softness, defaults.softness, 0.001, 10.0),
            scatter: clampNumber(raw.scatter, defaults.scatter, 0.0, 1.0),
            center_back: clampNumber(raw.center_back, defaults.center_back, 0.0, 0.95),
            react_height: clampNumber(raw.react_height ?? raw.height_react ?? raw.reactHeight, defaults.react_height, 0.0, 20.0),
            tilt: clampNumber(raw.tilt ?? raw.maxTilt, defaults.tilt, 0.0, 2.5),
            open: clampNumber(open, defaults.open, 0.0, 10.0),
            close: clampNumber(close, defaults.close, 0.0, 60.0),
            preview: {
                enabled: previewRaw.enabled === true || raw.preview === true,
                height: clampNumber(previewRaw.height ?? raw.previewHeight, defaults.preview.height, 0.1, 10.0),
                opacity: clampNumber(previewRaw.opacity ?? raw.previewOpacity, defaults.preview.opacity, 0.05, 1.0),
            },
        };
    }
}
