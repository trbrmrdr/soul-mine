export type HeroSpiritAmount = "4k" | "8k" | "16k" | "32k" | "65k" | "131k" | "252k" | "524k" | "1m" | "2m" | "4m";
export type HeroSpiritMotionQuality = "best" | "high" | "medium" | "low";

export type HeroSpiritAmountInfo = {
    width: number;
    height: number;
    radius: number;
};

export const HERO_SPIRIT_AMOUNT_MAP: Record<HeroSpiritAmount, HeroSpiritAmountInfo> = {
    "4k": { width: 64, height: 64, radius: 0.29 },
    "8k": { width: 128, height: 64, radius: 0.42 },
    "16k": { width: 128, height: 128, radius: 0.48 },
    "32k": { width: 256, height: 128, radius: 0.55 },
    "65k": { width: 256, height: 256, radius: 0.6 },
    "131k": { width: 512, height: 256, radius: 0.85 },
    "252k": { width: 512, height: 512, radius: 1.2 },
    "524k": { width: 1024, height: 512, radius: 1.4 },
    "1m": { width: 1024, height: 1024, radius: 1.6 },
    "2m": { width: 2048, height: 1024, radius: 2 },
    "4m": { width: 2048, height: 2048, radius: 2.5 },
};

export const HERO_SPIRIT_MOTION_QUALITY_SCALE: Record<HeroSpiritMotionQuality, number> = {
    best: 1,
    high: 0.5,
    medium: 1 / 3,
    low: 0.25,
};

export type HeroSpiritConfig = {
    enabled: boolean;
    flight_only: boolean;
    emitter: {
        follow: boolean;
        debug: boolean;
        offset_right: number;
        offset_up: number;
        offset_back: number;
        scale: number;
        reset_distance: number;
    };
    simulator: {
        amount: HeroSpiritAmount;
        speed: number;
        dieSpeed: number;
        radius: number;
        curlSize: number;
        attraction: number;
    };
    rendering: {
        shadowDarkness: number;
        useTriangleParticles: boolean;
        color1: string;
        color2: string;
        bgColor: string;
    };
    postprocessing: {
        fxaa: boolean;
        motionBlur: boolean;
        motionBlurPause: boolean;
        motionBlurQuality: HeroSpiritMotionQuality;
        motionMaxDistance: number;
        motionMultiplier: number;
        bloom: boolean;
        bloomRadius: number;
        bloomAmount: number;
    };
};

const clampNumber = (value: unknown, fallback: number, min: number, max: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
};

const asRecord = (value: unknown): Record<string, any> => {
    return value && typeof value === "object" ? value as Record<string, any> : {};
};

const asColor = (value: unknown, fallback: string) => {
    return typeof value === "string" && value.length > 0 ? value : fallback;
};

export function createHeroSpiritConfig(): HeroSpiritConfig {
    return {
        enabled: true,
        flight_only: true,
        emitter: {
            follow: true,
            debug: false,
            offset_right: 0,
            offset_up: 0,
            offset_back: 0.02,
            scale: 1,
            reset_distance: 3,
        },
        simulator: {
            amount: "65k",
            speed: 1,
            dieSpeed: 0.015,
            radius: HERO_SPIRIT_AMOUNT_MAP["65k"].radius,
            curlSize: 0.02,
            attraction: 1,
        },
        rendering: {
            shadowDarkness: 0.45,
            useTriangleParticles: true,
            color1: "#ffffff",
            color2: "#ffffff",
            bgColor: "#343434",
        },
        postprocessing: {
            fxaa: false,
            motionBlur: true,
            motionBlurPause: false,
            motionBlurQuality: "medium",
            motionMaxDistance: 120,
            motionMultiplier: 7,
            bloom: true,
            bloomRadius: 1.3,
            bloomAmount: 0.3,
        },
    };
}

export function normalizeHeroSpiritConfig(input: unknown): HeroSpiritConfig {
    const defaults = createHeroSpiritConfig();
    const source = asRecord(input);
    const emitter = asRecord(source.emitter);
    const simulator = asRecord(source.simulator);
    const rendering = asRecord(source.rendering);
    const postprocessing = asRecord(source.postprocessing);
    const amount = typeof simulator.amount === "string" && simulator.amount in HERO_SPIRIT_AMOUNT_MAP
        ? simulator.amount as HeroSpiritAmount
        : defaults.simulator.amount;
    const motionQuality = typeof postprocessing.motionBlurQuality === "string"
        && postprocessing.motionBlurQuality in HERO_SPIRIT_MOTION_QUALITY_SCALE
        ? postprocessing.motionBlurQuality as HeroSpiritMotionQuality
        : defaults.postprocessing.motionBlurQuality;

    return {
        enabled: source.enabled !== false,
        flight_only: source.flight_only !== false,
        emitter: {
            follow: emitter.follow !== false,
            debug: emitter.debug === true,
            offset_right: clampNumber(emitter.offset_right, defaults.emitter.offset_right, -5, 5),
            offset_up: clampNumber(emitter.offset_up, defaults.emitter.offset_up, -5, 5),
            offset_back: clampNumber(emitter.offset_back, defaults.emitter.offset_back, -5, 5),
            scale: clampNumber(emitter.scale, defaults.emitter.scale, 0.05, 20),
            reset_distance: clampNumber(emitter.reset_distance, defaults.emitter.reset_distance, 0.1, 100),
        },
        simulator: {
            amount,
            speed: clampNumber(simulator.speed, defaults.simulator.speed, 0, 3),
            dieSpeed: clampNumber(simulator.dieSpeed, defaults.simulator.dieSpeed, 0.0005, 0.05),
            radius: clampNumber(simulator.radius, HERO_SPIRIT_AMOUNT_MAP[amount].radius, 0.2, 3),
            curlSize: clampNumber(simulator.curlSize, defaults.simulator.curlSize, 0.001, 0.05),
            attraction: clampNumber(simulator.attraction, defaults.simulator.attraction, -2, 2),
        },
        rendering: {
            shadowDarkness: clampNumber(rendering.shadowDarkness, defaults.rendering.shadowDarkness, 0, 1),
            useTriangleParticles: rendering.useTriangleParticles !== false,
            color1: asColor(rendering.color1, defaults.rendering.color1),
            color2: asColor(rendering.color2, defaults.rendering.color2),
            bgColor: asColor(rendering.bgColor, defaults.rendering.bgColor),
        },
        postprocessing: {
            fxaa: postprocessing.fxaa === true,
            motionBlur: postprocessing.motionBlur !== false,
            motionBlurPause: postprocessing.motionBlurPause === true,
            motionBlurQuality: motionQuality,
            motionMaxDistance: clampNumber(postprocessing.motionMaxDistance, defaults.postprocessing.motionMaxDistance, 1, 300),
            motionMultiplier: clampNumber(postprocessing.motionMultiplier, defaults.postprocessing.motionMultiplier, 0.1, 15),
            bloom: postprocessing.bloom !== false,
            bloomRadius: clampNumber(postprocessing.bloomRadius, defaults.postprocessing.bloomRadius, 0, 3),
            bloomAmount: clampNumber(postprocessing.bloomAmount, defaults.postprocessing.bloomAmount, 0, 3),
        },
    };
}
