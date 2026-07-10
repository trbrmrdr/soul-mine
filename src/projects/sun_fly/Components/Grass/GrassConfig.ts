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

export type GrassWindGlowConfig = {
    enabled: boolean;
    down_color: string;
    up_color: string;
    mix: number;
    threshold: number;
    softness: number;
    echo: number;
    tip_start: number;
};

// Phase 3 (VisualChunkRuntime plan): прототип per-chunk травы за флагом.
// Legacy-путь (единый InstancedMesh с wrap) не трогается, пока enabled=false.
export type GrassPerChunkConfig = {
    enabled: boolean;
    // Плотность на чанк (Phase 4). При отсутствии в сейве выводится из
    // legacy prt_grass/prt_grass_out по числу чанков окна — итоговая густота
    // не меняется при загрузке старых конфигов.
    center_per_chunk: number;
    outer_per_chunk: number;
    // Дополнительная fade-полоса в чанках за пределами окна травы.
    fade_ch: number;
    // Множители плотности для LOD-колец (near всегда 1.0).
    lod_mid_density: number;
    lod_far_density: number;
    // Предохранитель на число одновременно живых chunk-мешей.
    max_chunks: number;
};

export type GrassTreeConfig = {
    enabled: boolean;
    ch_size: number;
    ch_size_c: number;
    prt_grass: number;
    prt_grass_out: number;
    per_chunk: GrassPerChunkConfig;
    border_blend: number;
    w: number;
    h: number;
    fill: boolean;
    color_b: string;
    color_t: string;
    outline: GrassOutlineConfig;
    animation: GrassAnimationConfig;
    wind_glow: GrassWindGlowConfig;
    interaction: GrassTrailConfig;
    flowMul: number;
    uTest_1: number;
    uTest_2: number;
    uTest_3: number;
    wind_wave_scale: number;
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

const DEFAULT_WIND_GLOW: GrassWindGlowConfig = {
    enabled: false,
    down_color: "#ff2f35",
    up_color: "#4aa7ff",
    mix: 0.48,
    threshold: 0.012,
    softness: 0.045,
    echo: 0.22,
    tip_start: 0.46,
};

const DEFAULT_PER_CHUNK: GrassPerChunkConfig = {
    enabled: false,
    // -1 = «вывести из legacy-тоталов при normalize» (см. derivePerChunkCounts).
    center_per_chunk: -1,
    outer_per_chunk: -1,
    fade_ch: 1,
    lod_mid_density: 0.7,
    lod_far_density: 0.35,
    max_chunks: 256,
};

const PER_CHUNK_COUNT_MAX = 50000;

// Вывод плотности per chunk из legacy-тоталов: total / число чанков зоны.
// Так включение per-chunk флага сохраняет настроенную густоту травы.
const derivePerChunkCounts = (tree: Record<string, any>) => {
    const chSize = normalizeChSize(tree.ch_size, 1);
    const chSizeC = Math.min(chSize, normalizeChSize(tree.ch_size_c, 1));
    const centerChunks = Math.max(1, chSizeC * chSizeC);
    const outerChunks = Math.max(1, chSize * chSize - centerChunks);
    const centerTotal = Math.max(0, Math.floor(Number(tree.prt_grass) || 0));
    const outerTotal = Math.max(0, Math.floor(Number(tree.prt_grass_out) || 0));
    return {
        center: Math.min(PER_CHUNK_COUNT_MAX, Math.round(centerTotal / centerChunks)),
        outer: Math.min(PER_CHUNK_COUNT_MAX, Math.round(outerTotal / outerChunks)),
    };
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
            per_chunk: { ...DEFAULT_PER_CHUNK },
            border_blend: 0.12,
            w: 0.005,
            h: 0.37,
            fill: true,
            color_b: "#290271",
            color_t: "#290271",
            outline: { ...DEFAULT_OUTLINE },
            animation: { ...DEFAULT_ANIMATION },
            wind_glow: { ...DEFAULT_WIND_GLOW },
            interaction: GrassTrailConfigModel.createDefaults(),
            flowMul: 1.0,
            uTest_1: 0.5,
            uTest_2: 1.2,
            uTest_3: 0.44,
            wind_wave_scale: 1.0,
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
    tree.border_blend = Number.isFinite(Number(tree.border_blend))
        ? Math.max(0.0, Math.min(0.5, Number(tree.border_blend)))
        : defaults.tree.border_blend;
    tree.wind_wave_scale = Number.isFinite(Number(tree.wind_wave_scale))
        ? Math.max(0.02, Math.min(8.0, Number(tree.wind_wave_scale)))
        : defaults.tree.wind_wave_scale;

    // Back-fill per_chunk для старых сейвов (legacy-ключи не трогаем).
    const perChunkRaw = asRecord(tree.per_chunk);
    const derivedCounts = derivePerChunkCounts(tree);
    const readPerChunkCount = (value: unknown, derived: number) => {
        const n = Number(value);
        if (!Number.isFinite(n) || n < 0) return derived;
        return Math.min(PER_CHUNK_COUNT_MAX, Math.floor(n));
    };
    tree.per_chunk = {
        ...DEFAULT_PER_CHUNK,
        ...perChunkRaw,
        enabled: perChunkRaw.enabled === true,
        center_per_chunk: readPerChunkCount(perChunkRaw.center_per_chunk, derivedCounts.center),
        outer_per_chunk: readPerChunkCount(perChunkRaw.outer_per_chunk, derivedCounts.outer),
        fade_ch: Number.isFinite(Number(perChunkRaw.fade_ch))
            ? Math.max(0, Math.min(8, Math.round(Number(perChunkRaw.fade_ch))))
            : DEFAULT_PER_CHUNK.fade_ch,
        lod_mid_density: Number.isFinite(Number(perChunkRaw.lod_mid_density))
            ? Math.max(0, Math.min(1, Number(perChunkRaw.lod_mid_density)))
            : DEFAULT_PER_CHUNK.lod_mid_density,
        lod_far_density: Number.isFinite(Number(perChunkRaw.lod_far_density))
            ? Math.max(0, Math.min(1, Number(perChunkRaw.lod_far_density)))
            : DEFAULT_PER_CHUNK.lod_far_density,
        max_chunks: Number.isFinite(Number(perChunkRaw.max_chunks))
            ? Math.max(9, Math.min(1024, Math.round(Number(perChunkRaw.max_chunks))))
            : DEFAULT_PER_CHUNK.max_chunks,
    } as GrassPerChunkConfig;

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

    const windGlowRaw = asRecord(tree.wind_glow);
    tree.wind_glow = {
        ...DEFAULT_WIND_GLOW,
        ...windGlowRaw,
        enabled: windGlowRaw.enabled === true,
        down_color: windGlowRaw.down_color ?? DEFAULT_WIND_GLOW.down_color,
        up_color: windGlowRaw.up_color ?? DEFAULT_WIND_GLOW.up_color,
        mix: Number.isFinite(Number(windGlowRaw.mix)) ? Math.max(0.0, Math.min(1.0, Number(windGlowRaw.mix))) : DEFAULT_WIND_GLOW.mix,
        threshold: Number.isFinite(Number(windGlowRaw.threshold)) ? Math.max(0.0, Math.min(0.25, Number(windGlowRaw.threshold))) : DEFAULT_WIND_GLOW.threshold,
        softness: Number.isFinite(Number(windGlowRaw.softness)) ? Math.max(0.001, Math.min(0.25, Number(windGlowRaw.softness))) : DEFAULT_WIND_GLOW.softness,
        echo: Number.isFinite(Number(windGlowRaw.echo)) ? Math.max(0.001, Math.min(2.0, Number(windGlowRaw.echo))) : DEFAULT_WIND_GLOW.echo,
        tip_start: Number.isFinite(Number(windGlowRaw.tip_start)) ? Math.max(0.0, Math.min(0.98, Number(windGlowRaw.tip_start))) : DEFAULT_WIND_GLOW.tip_start,
    } as GrassWindGlowConfig;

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
