export type RecolorEdgeSource = "color" | "depth" | "normal";
export type RecolorGradientMode = "blend" | "fixed";
export type RecolorDitherType = "2x2" | "3x3" | "4x4" | "8x8";

export type RecolorGradientKey = {
    color: string;
    position: number;
};

export type RecolorConfig = {
    enabled: boolean;
    fill: {
        opacity: number;
    };
    gradient: {
        mode: RecolorGradientMode;
        count: 4 | 8;
        keys: RecolorGradientKey[];
    };
    edge: {
        source: RecolorEdgeSource;
        color: string;
        opacity: number;
        threshold: number;
        contrast: number;
    };
    dither: {
        type: RecolorDitherType;
        strength: number;
    };
};

const clamp = (value: unknown, fallback: number, min = 0, max = 1) => {
    const parsed = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(parsed) ? parsed : fallback));
};

const color = (value: unknown, fallback: string) =>
    typeof value === "string" && value.trim().length > 0 ? value : fallback;

export function createRecolorConfigDefaults(): RecolorConfig {
    return {
        enabled: false,
        fill: { opacity: 0.8 },
        gradient: {
            mode: "blend",
            count: 4,
            keys: [
                { color: "#070516", position: 0 },
                { color: "#24104f", position: 0.14 },
                { color: "#55318f", position: 0.29 },
                { color: "#9b4d9f", position: 0.45 },
                { color: "#dc6f8f", position: 0.61 },
                { color: "#f4a875", position: 0.75 },
                { color: "#f5d68d", position: 0.89 },
                { color: "#edfff7", position: 1 },
            ],
        },
        edge: {
            source: "color",
            color: "#07030f",
            opacity: 0.35,
            threshold: 0.18,
            contrast: 0.72,
        },
        dither: {
            type: "4x4",
            strength: 0.035,
        },
    };
}

export function normalizeRecolorConfig(input: Partial<RecolorConfig> | null | undefined): RecolorConfig {
    const defaults = createRecolorConfigDefaults();
    const source = input ?? {};
    const sourceGradient = source.gradient ?? defaults.gradient;
    const inputKeys = Array.isArray(sourceGradient.keys) ? sourceGradient.keys : [];
    const keys = defaults.gradient.keys.map((fallback, index) => {
        const key = inputKeys[index] ?? fallback;
        return {
            color: color(key?.color, fallback.color),
            position: clamp(key?.position, fallback.position),
        };
    });
    keys.sort((a, b) => a.position - b.position);

    const edgeSource = source.edge?.source;
    const gradientMode = sourceGradient.mode;
    const ditherType = source.dither?.type;

    return {
        enabled: source.enabled === true,
        fill: {
            opacity: clamp(source.fill?.opacity, defaults.fill.opacity),
        },
        gradient: {
            mode: gradientMode === "fixed" ? "fixed" : "blend",
            count: Number(sourceGradient.count) === 8 ? 8 : 4,
            keys,
        },
        edge: {
            source: edgeSource === "depth" || edgeSource === "normal" ? edgeSource : "color",
            color: color(source.edge?.color, defaults.edge.color),
            opacity: clamp(source.edge?.opacity, defaults.edge.opacity),
            threshold: clamp(source.edge?.threshold, defaults.edge.threshold),
            contrast: clamp(source.edge?.contrast, defaults.edge.contrast),
        },
        dither: {
            type: ditherType === "2x2" || ditherType === "3x3" || ditherType === "8x8"
                ? ditherType
                : "4x4",
            strength: clamp(source.dither?.strength, defaults.dither.strength, 0, 0.5),
        },
    };
}

export function normalizeRecolorConfigInPlace(target: RecolorConfig) {
    const normalized = normalizeRecolorConfig(target);
    target.enabled = normalized.enabled;
    Object.assign(target.fill, normalized.fill);
    Object.assign(target.edge, normalized.edge);
    Object.assign(target.dither, normalized.dither);
    target.gradient.mode = normalized.gradient.mode;
    target.gradient.count = normalized.gradient.count;
    normalized.gradient.keys.forEach((key, index) => {
        if (!target.gradient.keys[index]) target.gradient.keys[index] = { ...key };
        else Object.assign(target.gradient.keys[index], key);
    });
    target.gradient.keys.length = normalized.gradient.keys.length;
    return target;
}
