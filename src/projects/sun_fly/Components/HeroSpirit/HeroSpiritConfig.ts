import {
    cloneCurve,
    CURVE_PRESETS,
    curveFromUnknown,
    type Curve4,
    type CurvePresetName,
} from "../../../../base/tweakpane/MotionCurve";

export type HeroSpiritAmount = "4k" | "8k" | "16k" | "32k" | "65k" | "131k" | "252k" | "524k" | "1m" | "2m" | "4m";
export type HeroSpiritMotionQuality = "best" | "high" | "medium" | "low";
export type HeroSpiritEmitterMode = "point" | "surface";
export type HeroSpiritBirdMaterialMode = "unchanged" | "spirit_dither";
export type HeroSpiritVisualStyle = "custom" | "spirit" | "fire" | "ice";
export type HeroSpiritInterval = { min: number; max: number };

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
        mode: HeroSpiritEmitterMode;
        follow: boolean;
        debug: boolean;
        offset_right: number;
        offset_up: number;
        offset_back: number;
        scale: number;
        reset_distance: number;
        surface_anchors: number;
        surface_offset: number;
    };
    generator: {
        emission_rate: number;
        spawn_delay: HeroSpiritInterval;
        lifetime: HeroSpiritInterval;
        start_ramp: number;
    };
    surface_flow: {
        enabled: boolean;
        debug: boolean;
        duration: number;
        follow: number;
        tangent_wind: number;
        lift: number;
        curl_force: number;
        start_size: number;
        release_curve_preset: CurvePresetName;
        release_curve: Curve4;
    };
    simulator: {
        amount: HeroSpiritAmount;
        speed: number;
        radius: number;
        curlSize: number;
        attraction: number;
        attach_time: number;
        surface_follow: number;
        detach_speed: number;
        spread: number;
        velocity_inherit: number;
        air_drag: number;
        wind_influence: number;
        relative_wind: number;
        curl_force: number;
        guide_strength: number;
        trail_seconds: number;
    };
    rendering: {
        style: HeroSpiritVisualStyle;
        emissive_intensity: number;
        shadowDarkness: number;
        useTriangleParticles: boolean;
        color1: string;
        color2: string;
        bgColor: string;
        particle_size: number;
        opacity: number;
    };
    bird_material: {
        mode: HeroSpiritBirdMaterialMode;
        opacity: number;
        tint: string;
        tint_mix: number;
        glow: number;
        dither_scale: number;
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

export type HeroSpiritQuickPatch = {
    emission_rate?: number;
    spawn_delay?: HeroSpiritInterval;
    lifetime?: HeroSpiritInterval;
    relative_wind?: number;
    spread?: number;
    particle_size?: number;
    opacity?: number;
    color1?: string;
    color2?: string;
    surface_flow_enabled?: boolean;
    bird_material_mode?: HeroSpiritBirdMaterialMode;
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

const normalizeInterval = (
    value: unknown,
    fallback: HeroSpiritInterval,
    min: number,
    max: number,
): HeroSpiritInterval => {
    const source = asRecord(value);
    const left = clampNumber(source.min, fallback.min, min, max);
    const right = clampNumber(source.max, fallback.max, min, max);
    return { min: Math.min(left, right), max: Math.max(left, right) };
};

export function createHeroSpiritConfig(): HeroSpiritConfig {
    return {
        enabled: true,
        flight_only: true,
        emitter: {
            mode: "surface",
            follow: true,
            debug: false,
            offset_right: 0,
            offset_up: 0,
            offset_back: 0.02,
            scale: 1,
            reset_distance: 3,
            surface_anchors: 2048,
            surface_offset: 0.002,
        },
        generator: {
            emission_rate: 0.35,
            spawn_delay: { min: 0.02, max: 0.28 },
            lifetime: { min: 0.75, max: 1.6 },
            start_ramp: 1.2,
        },
        // Режим opt-in: сохранённый дальний шлейф не меняется, пока пользователь
        // явно не включит фазу движения частиц у поверхности.
        surface_flow: {
            enabled: false,
            debug: false,
            duration: 0.32,
            follow: 0.78,
            tangent_wind: 0.18,
            lift: 0.018,
            curl_force: 0.55,
            start_size: 0.22,
            release_curve_preset: "ease_in_out",
            release_curve: cloneCurve(CURVE_PRESETS.ease_in_out),
        },
        simulator: {
            amount: "65k",
            speed: 1,
            radius: HERO_SPIRIT_AMOUNT_MAP["65k"].radius,
            curlSize: 0.02,
            attraction: 0.18,
            attach_time: 0.04,
            surface_follow: 0.92,
            detach_speed: 0.08,
            spread: 0.045,
            velocity_inherit: 0.08,
            air_drag: 2.2,
            wind_influence: 1,
            relative_wind: 0.32,
            curl_force: 0.22,
            guide_strength: 0.1,
            trail_seconds: 0.9,
        },
        rendering: {
            style: "custom",
            emissive_intensity: 1,
            shadowDarkness: 0.45,
            useTriangleParticles: false,
            color1: "#e7fbff",
            color2: "#70b8dc",
            bgColor: "#343434",
            particle_size: 0.62,
            opacity: 0.48,
        },
        bird_material: {
            mode: "unchanged",
            opacity: 0.58,
            tint: "#bdefff",
            tint_mix: 0.34,
            glow: 0.12,
            dither_scale: 360,
        },
        postprocessing: {
            fxaa: false,
            motionBlur: false,
            motionBlurPause: false,
            motionBlurQuality: "medium",
            motionMaxDistance: 120,
            motionMultiplier: 7,
            bloom: true,
            bloomRadius: 1.3,
            bloomAmount: 0.08,
        },
    };
}

export function normalizeHeroSpiritConfig(input: unknown): HeroSpiritConfig {
    const defaults = createHeroSpiritConfig();
    const source = asRecord(input);
    const emitter = asRecord(source.emitter);
    const generator = asRecord(source.generator);
    const surfaceFlow = asRecord(source.surface_flow);
    const simulator = asRecord(source.simulator);
    const rendering = asRecord(source.rendering);
    const birdMaterial = asRecord(source.bird_material);
    const postprocessing = asRecord(source.postprocessing);
    const amount = typeof simulator.amount === "string" && simulator.amount in HERO_SPIRIT_AMOUNT_MAP
        ? simulator.amount as HeroSpiritAmount
        : defaults.simulator.amount;
    const motionQuality = typeof postprocessing.motionBlurQuality === "string"
        && postprocessing.motionBlurQuality in HERO_SPIRIT_MOTION_QUALITY_SCALE
        ? postprocessing.motionBlurQuality as HeroSpiritMotionQuality
        : defaults.postprocessing.motionBlurQuality;
    const emitterMode = emitter.mode === "point" || emitter.mode === "surface"
        ? emitter.mode as HeroSpiritEmitterMode
        : defaults.emitter.mode;
    const birdMaterialMode = birdMaterial.mode === "unchanged" || birdMaterial.mode === "spirit_dither"
        ? birdMaterial.mode as HeroSpiritBirdMaterialMode
        : defaults.bird_material.mode;
    const visualStyle = rendering.style === "spirit"
        || rendering.style === "fire"
        || rendering.style === "ice"
        || rendering.style === "custom"
        ? rendering.style as HeroSpiritVisualStyle
        : defaults.rendering.style;
    const releaseCurvePreset = typeof surfaceFlow.release_curve_preset === "string"
        && (surfaceFlow.release_curve_preset === "custom" || surfaceFlow.release_curve_preset in CURVE_PRESETS)
        ? surfaceFlow.release_curve_preset as CurvePresetName
        : defaults.surface_flow.release_curve_preset;

    return {
        enabled: source.enabled !== false,
        // Spirit — полётный эффект. Legacy false больше не возвращает частицы
        // на стоящую птицу, но поле сохраняется для совместимости storage.
        flight_only: true,
        emitter: {
            mode: emitterMode,
            follow: emitter.follow !== false,
            debug: emitter.debug === true,
            offset_right: clampNumber(emitter.offset_right, defaults.emitter.offset_right, -5, 5),
            offset_up: clampNumber(emitter.offset_up, defaults.emitter.offset_up, -5, 5),
            offset_back: clampNumber(emitter.offset_back, defaults.emitter.offset_back, -5, 5),
            scale: clampNumber(emitter.scale, defaults.emitter.scale, 0.05, 20),
            reset_distance: clampNumber(emitter.reset_distance, defaults.emitter.reset_distance, 0.1, 100),
            surface_anchors: Math.round(clampNumber(emitter.surface_anchors, defaults.emitter.surface_anchors, 256, 8192)),
            surface_offset: clampNumber(emitter.surface_offset, defaults.emitter.surface_offset, -0.05, 0.1),
        },
        generator: {
            emission_rate: clampNumber(generator.emission_rate, defaults.generator.emission_rate, 0.01, 3),
            spawn_delay: normalizeInterval(generator.spawn_delay, defaults.generator.spawn_delay, 0, 2),
            lifetime: normalizeInterval(generator.lifetime, defaults.generator.lifetime, 0.1, 5),
            start_ramp: clampNumber(generator.start_ramp, defaults.generator.start_ramp, 0.05, 5),
        },
        surface_flow: {
            enabled: surfaceFlow.enabled === true,
            debug: surfaceFlow.debug === true,
            duration: clampNumber(surfaceFlow.duration, defaults.surface_flow.duration, 0.02, 2),
            follow: clampNumber(surfaceFlow.follow, defaults.surface_flow.follow, 0, 1),
            tangent_wind: clampNumber(surfaceFlow.tangent_wind, defaults.surface_flow.tangent_wind, 0, 3),
            lift: clampNumber(surfaceFlow.lift, defaults.surface_flow.lift, 0, 1),
            curl_force: clampNumber(surfaceFlow.curl_force, defaults.surface_flow.curl_force, 0, 5),
            start_size: clampNumber(surfaceFlow.start_size, defaults.surface_flow.start_size, 0.02, 1),
            release_curve_preset: releaseCurvePreset,
            release_curve: curveFromUnknown(surfaceFlow.release_curve, defaults.surface_flow.release_curve),
        },
        simulator: {
            amount,
            speed: clampNumber(simulator.speed, defaults.simulator.speed, 0, 3),
            radius: clampNumber(simulator.radius, HERO_SPIRIT_AMOUNT_MAP[amount].radius, 0.2, 3),
            curlSize: clampNumber(simulator.curlSize, defaults.simulator.curlSize, 0.001, 0.05),
            attraction: clampNumber(simulator.attraction, defaults.simulator.attraction, -2, 2),
            attach_time: clampNumber(simulator.attach_time, defaults.simulator.attach_time, 0, 2),
            surface_follow: clampNumber(simulator.surface_follow, defaults.simulator.surface_follow, 0, 1),
            detach_speed: clampNumber(simulator.detach_speed, defaults.simulator.detach_speed, 0, 3),
            spread: clampNumber(simulator.spread, defaults.simulator.spread, 0, 3),
            velocity_inherit: clampNumber(simulator.velocity_inherit, defaults.simulator.velocity_inherit, 0, 2),
            air_drag: clampNumber(simulator.air_drag, defaults.simulator.air_drag, 0, 20),
            wind_influence: clampNumber(simulator.wind_influence, defaults.simulator.wind_influence, 0, 4),
            relative_wind: clampNumber(simulator.relative_wind, defaults.simulator.relative_wind, 0, 3),
            curl_force: clampNumber(simulator.curl_force, defaults.simulator.curl_force, 0, 5),
            guide_strength: clampNumber(simulator.guide_strength, defaults.simulator.guide_strength, 0, 5),
            trail_seconds: clampNumber(simulator.trail_seconds, defaults.simulator.trail_seconds, 0.1, 5),
        },
        rendering: {
            style: visualStyle,
            emissive_intensity: clampNumber(rendering.emissive_intensity, defaults.rendering.emissive_intensity, 0, 6),
            shadowDarkness: clampNumber(rendering.shadowDarkness, defaults.rendering.shadowDarkness, 0, 1),
            useTriangleParticles: rendering.useTriangleParticles === true,
            color1: asColor(rendering.color1, defaults.rendering.color1),
            color2: asColor(rendering.color2, defaults.rendering.color2),
            bgColor: asColor(rendering.bgColor, defaults.rendering.bgColor),
            particle_size: clampNumber(rendering.particle_size, defaults.rendering.particle_size, 0.05, 5),
            opacity: clampNumber(rendering.opacity, defaults.rendering.opacity, 0.01, 1),
        },
        bird_material: {
            mode: birdMaterialMode,
            opacity: clampNumber(birdMaterial.opacity, defaults.bird_material.opacity, 0.05, 1),
            tint: asColor(birdMaterial.tint, defaults.bird_material.tint),
            tint_mix: clampNumber(birdMaterial.tint_mix, defaults.bird_material.tint_mix, 0, 1),
            glow: clampNumber(birdMaterial.glow, defaults.bird_material.glow, 0, 2),
            dither_scale: clampNumber(birdMaterial.dither_scale, defaults.bird_material.dither_scale, 1, 1000),
        },
        postprocessing: {
            fxaa: postprocessing.fxaa === true,
            motionBlur: postprocessing.motionBlur === true,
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
