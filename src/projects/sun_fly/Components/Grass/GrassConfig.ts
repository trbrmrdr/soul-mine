import { conf_many, normalizeChSize } from "../../config";
import { GrassTrailConfigModel, type GrassTrailConfig } from "./GrassTrailConfig";

export type GrassOutlineConfig = {
    enabled: boolean;
    width: number;
    color: string;
    glowColor: string;
};

export type GrassAnimationConfig = {
    enabled: boolean;
    color: string;
    mix: number;
    duration: number;
    pause: number;
    softness: number;
    scatter: number;
};

export type GrassTreeConfig = {
    enabled: boolean;
    ch_size: number;
    ch_size_c: number;
    prt_grass: number;
    prt_grass_out: number;
    w: number;
    h: number;
    fill: boolean;
    color_b: string;
    color_t: string;
    outline: GrassOutlineConfig;
    animation: GrassAnimationConfig;
    interaction: GrassTrailConfig;
    flowMul: number;
    uTest_1: number;
    uTest_2: number;
    uTest_3: number;
};

export type GrassConfigRoot = {
    tree: GrassTreeConfig;
};

const DEFAULT_OUTLINE: GrassOutlineConfig = {
    enabled: false,
    width: 0.18,
    color: "#a8f3ff",
    glowColor: "#37f5ff",
};

const DEFAULT_ANIMATION: GrassAnimationConfig = {
    enabled: false,
    color: "#b2fbff",
    mix: 0.55,
    duration: 2.6,
    pause: 1.1,
    softness: 0.08,
    scatter: 0.12,
};

const normalizeParticleCount = (value: unknown, fallback: number, min = 0) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return Math.max(min, Math.floor(fallback));
    return Math.max(min, Math.floor(n));
};

const asRecord = (value: unknown): Record<string, any> => {
    if (!value || typeof value !== "object") return {};
    return value as Record<string, any>;
};

export function createGrassConfigDefaults(): GrassConfigRoot {
    return {
        tree: {
            enabled: true,
            ch_size: 1,
            ch_size_c: 1,
            prt_grass: conf_many.CNT_PARTICLES_GRASS ?? 100 * 100 * 14,
            prt_grass_out: conf_many.CNT_PARTICLES_GRASS_OUT ?? 100 * 100 * 4,
            w: 0.005,
            h: 0.37,
            fill: true,
            color_b: "#290271",
            color_t: "#290271",
            outline: { ...DEFAULT_OUTLINE },
            animation: { ...DEFAULT_ANIMATION },
            interaction: GrassTrailConfigModel.createDefaults(),
            flowMul: 1.0,
            uTest_1: 0.5,
            uTest_2: 1.2,
            uTest_3: 0.44,
        },
    };
}

export function normalizeGrassConfig(input: unknown): GrassConfigRoot {
    const defaults = createGrassConfigDefaults();
    const rawRoot = asRecord(input);
    const treeRaw = asRecord(rawRoot.tree);
    const tree = {
        ...defaults.tree,
        ...treeRaw,
    } as any;

    tree.enabled = tree.enabled !== false;
    tree.ch_size = normalizeChSize(tree.ch_size, 1);
    tree.ch_size_c = normalizeChSize(tree.ch_size_c, 1);
    tree.fill = tree.fill !== false;

    if (tree.prt_grass == null) tree.prt_grass = conf_many.CNT_PARTICLES_GRASS ?? 100 * 100 * 14;
    if (tree.prt_grass_out == null) tree.prt_grass_out = conf_many.CNT_PARTICLES_GRASS_OUT ?? 100 * 100 * 4;
    tree.prt_grass = normalizeParticleCount(tree.prt_grass, conf_many.CNT_PARTICLES_GRASS ?? 1000, 0);
    tree.prt_grass_out = normalizeParticleCount(tree.prt_grass_out, conf_many.CNT_PARTICLES_GRASS_OUT ?? 0, 0);

    if (tree.color_b == null) tree.color_b = tree.color_1 ?? defaults.tree.color_b;
    if (tree.color_t == null) tree.color_t = tree.color_2 ?? defaults.tree.color_t;
    delete tree.color_1;
    delete tree.color_2;

    const outlineRaw = asRecord(tree.outline);
    tree.outline = {
        ...DEFAULT_OUTLINE,
        ...outlineRaw,
        enabled: outlineRaw.enabled === true,
        width: Number.isFinite(Number(outlineRaw.width))
            ? Math.max(0.01, Math.min(0.95, Number(outlineRaw.width)))
            : DEFAULT_OUTLINE.width,
        color: outlineRaw.color ?? DEFAULT_OUTLINE.color,
        glowColor: outlineRaw.glowColor ?? DEFAULT_OUTLINE.glowColor,
    } as GrassOutlineConfig;

    const animationRaw = asRecord(tree.animation);
    tree.animation = {
        ...DEFAULT_ANIMATION,
        ...animationRaw,
        enabled: animationRaw.enabled === true,
        color: animationRaw.color ?? DEFAULT_ANIMATION.color,
        mix: Number.isFinite(Number(animationRaw.mix)) ? Math.max(0.0, Math.min(1.0, Number(animationRaw.mix))) : DEFAULT_ANIMATION.mix,
        duration: Number.isFinite(Number(animationRaw.duration)) ? Math.max(0.1, Math.min(60, Number(animationRaw.duration))) : DEFAULT_ANIMATION.duration,
        pause: Number.isFinite(Number(animationRaw.pause)) ? Math.max(0.0, Math.min(60, Number(animationRaw.pause))) : DEFAULT_ANIMATION.pause,
        softness: Number.isFinite(Number(animationRaw.softness)) ? Math.max(0.001, Math.min(0.45, Number(animationRaw.softness))) : DEFAULT_ANIMATION.softness,
        scatter: Number.isFinite(Number(animationRaw.scatter)) ? Math.max(0.0, Math.min(1.0, Number(animationRaw.scatter))) : DEFAULT_ANIMATION.scatter,
    } as GrassAnimationConfig;

    const nextInteraction = GrassTrailConfigModel.normalize(tree.interaction, tree.ch_size);
    const interaction = (tree.interaction && typeof tree.interaction === "object"
        ? tree.interaction
        : GrassTrailConfigModel.createDefaults()) as GrassTrailConfig;
    const interactionApplication = (
        interaction.application && typeof interaction.application === "object"
            ? interaction.application
            : { ...nextInteraction.application }
    );
    const interactionPreview = (
        interaction.preview && typeof interaction.preview === "object"
            ? interaction.preview
            : { ...nextInteraction.preview }
    );
    Object.assign(interactionApplication, nextInteraction.application);
    Object.assign(interactionPreview, nextInteraction.preview);
    Object.assign(interaction, nextInteraction);
    interaction.application = interactionApplication;
    interaction.preview = interactionPreview;
    tree.interaction = interaction;

    return {
        tree: tree as GrassTreeConfig,
    };
}
