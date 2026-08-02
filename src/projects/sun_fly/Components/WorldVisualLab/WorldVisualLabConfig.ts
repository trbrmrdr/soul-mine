import { normalizeChSize } from "../../config";
import {
    createSurfaceVerticalLodConfig,
    normalizeSurfaceVerticalLodConfig,
    type SurfaceVerticalLodConfig,
} from "../WorldField/SurfaceVerticalLodPolicy";
import {
    DEFAULT_TREE_SPECIES_ID,
    getTreeSpeciesCatalogItem,
    TREE_SPECIES_CATALOG,
} from "./TreeSpeciesCatalog";

export type TreeSpeciesCalibration = {
    enabled: boolean;
    calibrated: boolean;
    target_height_m: number;
    individual_scale: number;
    generation_scale_min: number;
    generation_scale_max: number;
    root_offset_m: number;
};

export type TreeCalibrationLayout = "selected_neighbors" | "calibrated_grid" | "all_grid";
export type TreeFadeCurve = "linear" | "smoothstep" | "smootherstep";
export type TreeBiomeFilter = "auto" | "all" | "temperate" | "desert";

export type TreeProviderConfig = {
    soulmine: boolean;
    seedthree: boolean;
    biome_link_enabled: boolean;
    biome_filter: TreeBiomeFilter;
};

export type TreeIslandSurfaceConfig = {
    enabled: boolean;
    use_density_map: boolean;
    density_scale: number;
    edge_inset: number;
    max_instances: number;
};

export type TreeCalibrationConfig = {
    enabled: boolean;
    layout: TreeCalibrationLayout;
    selected_species: string;
    neighbor_count: number;
    meters_per_world_unit: number;
    reference_width_m: number;
    reference_height_m: number;
    reference_depth_m: number;
    cell_gap_m: number;
    columns: number;
    anchor: "morph" | "hero";
    offset_x_m: number;
    offset_y_m: number;
    offset_z_m: number;
    show_grid: boolean;
    show_reference_bounds: boolean;
    show_model_bounds: boolean;
    show_labels: boolean;
    animation: boolean;
    animation_speed: number;
};

export type WorldVisualLabConfig = {
    enabled: boolean;
    debug: boolean;
    space: {
        follow_flow: boolean;
    };
    clouds: {
        enabled: boolean;
        surface_enabled: boolean;
        ch_size: number;
        fade_ch_size: number;
        count: number;
        surface_resolution: number;
        min_height: number;
        max_height: number;
        spread: number;
        size: number;
        opacity: number;
        surface_opacity: number;
        noise_scale: number;
        speed: number;
        cover: number;
        softness: number;
        detail: number;
        warp: number;
        volume_steps: number;
        light: number;
        shadow: number;
        edge_softness: number;
    };
    dust: {
        enabled: boolean;
        ch_size: number;
        fade_ch_size: number;
        count: number;
        min_height: number;
        max_height: number;
        spread: number;
        size: number;
        opacity: number;
        drift: number;
        react_radius: number;
        react_strength: number;
        burst_strength: number;
        rise: number;
        color_mix: number;
        near_light: number;
        near_size: number;
        ion_size: number;
    };
    jellyfish: {
        enabled: boolean;
        ch_size: number;
        fade_ch_size: number;
        count: number;
        min_height: number;
        max_height: number;
        spread: number;
        min_scale: number;
        max_scale: number;
        speed: number;
        bob: number;
        flow_follow: number;
        opacity: number;
        alpha_test: number;
        depth_write: boolean;
        physical_glass: boolean;
        purple: boolean;
        moon: boolean;
    };
    trees: {
        enabled: boolean;
        island_surface: TreeIslandSurfaceConfig;
        providers: TreeProviderConfig;
        vertical_lod: SurfaceVerticalLodConfig;
        chunk_lod_enabled: boolean;
        near_chunks: number;
        mid_chunks: number;
        far_chunks: number;
        preload_chunks: number;
        clear_radius_ch: number;
        far_proxy_enabled: boolean;
        fade_in_s: number;
        fade_out_s: number;
        lod_crossfade_s: number;
        fade_curve: TreeFadeCurve;
        /** Пространственная кайма появления у внешнего края Far, в чанках; 0 = только временной fade. */
        fade_band_ch: number;
        density_enabled: boolean;
        ground_mask_mode: "off" | "replace" | "multiply";
        density_seed: number;
        density_scale_ch: number;
        density_coverage: number;
        density_softness: number;
        /** 2D retained-record map; independent from the 3D chunk trace. */
        lod_map_debug: boolean;
        lod_debug: boolean;
        /** Owner-owned дочерний Vertical `D`: XY/ZY сечения и tier-призмы v2 trace. */
        vertical_lod_debug: boolean;
        lod_debug_height_offset: number;
        /** Additive low-alpha copy of this owner's exact chunk topology at Hero. */
        lod_debug_hero_probe: boolean;
        /** Подсветка focus-клетки героя (общий debug-контракт, внутри D). */
        lod_debug_show_focus_cell: boolean;
        /** «Зонирование от героя»: красить полосы зонами от canonical Hero. */
        lod_debug_effective_zones: boolean;
        density_debug: boolean;
        ch_size: number;
        fade_ch_size: number;
        count: number;
        spread: number;
        scale: number;
        /** Прямой множитель группы Soulmine поверх общего scale (нативные юниты GLTF). */
        scale_soulmine: number;
        /** Прямой множитель группы SeedThree поверх общего scale (модели запечены в метрах). */
        scale_seedthree: number;
        root_offset: number;
        use_species_scale: boolean;
        species: Record<string, TreeSpeciesCalibration>;
        calibration: TreeCalibrationConfig;
    };
};

const clampNumber = (value: unknown, fallback: number, min: number, max: number) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
};

const clampInt = (value: unknown, fallback: number, min: number, max: number) => {
    return Math.floor(clampNumber(value, fallback, min, max));
};

const clampFadeChSize = (value: unknown, fallback: number) => clampInt(value, fallback, 0, 31);

function createTreeSpeciesCalibration(nativeHeight: number, enabled = true, rootOffsetM = 0): TreeSpeciesCalibration {
    return {
        enabled,
        calibrated: false,
        // Нативная высота нужна лаборатории и становится production-поправкой
        // только после явного включения use_species_scale.
        target_height_m: nativeHeight,
        individual_scale: 1,
        generation_scale_min: 0.9,
        generation_scale_max: 1.1,
        root_offset_m: rootOffsetM,
    };
}

function createTreeSpeciesConfig() {
    return Object.fromEntries(
        TREE_SPECIES_CATALOG.map((item) => [
            item.id,
            // Provider управляет demand ассетов. Вид остаётся доступен preview;
            // production читает enabled только в opt-in species-scale режиме.
            createTreeSpeciesCalibration(item.nativeHeight, true, item.defaultRootOffsetM ?? 0),
        ])
    ) as Record<string, TreeSpeciesCalibration>;
}

function createTreeVerticalLodConfig(): SurfaceVerticalLodConfig {
    return {
        ...createSurfaceVerticalLodConfig(),
        enabled: true,
        near_end_cells: 4,
        fit_end_cells: 8,
        far_end_cells: 16,
        hysteresis_cells: 1,
        smoothing_s: 0.9,
    };
}

export function createWorldVisualLabConfig(): WorldVisualLabConfig {
    return {
        enabled: false,
        debug: true,
        space: {
            follow_flow: true,
        },
        clouds: {
            // Legacy: игровое небо теперь рисует CloudField Screen pass.
            enabled: false,
            surface_enabled: true,
            ch_size: 3,
            fade_ch_size: 2,
            count: 96,
            surface_resolution: 28,
            min_height: 4,
            max_height: 16,
            spread: 0.92,
            size: 2.8,
            opacity: 0.42,
            surface_opacity: 0.18,
            noise_scale: 42,
            speed: 0.026,
            cover: 0.42,
            softness: 0.24,
            detail: 0.38,
            warp: 0.55,
            volume_steps: 5,
            light: 0.72,
            shadow: 0.42,
            edge_softness: 0.22,
        },
        dust: {
            enabled: true,
            ch_size: 3,
            fade_ch_size: 2,
            count: 1200,
            min_height: 1.2,
            max_height: 12,
            spread: 1,
            size: 0.34,
            opacity: 0.58,
            drift: 0.48,
            react_radius: 18,
            react_strength: 1.35,
            burst_strength: 1.6,
            rise: 1.2,
            color_mix: 1,
            near_light: 0.72,
            near_size: 0.35,
            ion_size: 2.8,
        },
        jellyfish: {
            enabled: false,
            ch_size: 3,
            fade_ch_size: 2,
            count: 8,
            min_height: 2.5,
            max_height: 18,
            spread: 0.9,
            min_scale: 1.6,
            max_scale: 3.0,
            speed: 0.16,
            bob: 0.65,
            flow_follow: 0.05,
            opacity: 0.72,
            alpha_test: 0.02,
            depth_write: false,
            physical_glass: false,
            purple: true,
            moon: true,
        },
        trees: {
            enabled: true,
            island_surface: {
                enabled: false,
                use_density_map: true,
                density_scale: 0.65,
                edge_inset: 0.18,
                max_instances: 32,
            },
            providers: {
                soulmine: true,
                seedthree: false,
                biome_link_enabled: true,
                biome_filter: "auto",
            },
            vertical_lod: createTreeVerticalLodConfig(),
            chunk_lod_enabled: true,
            near_chunks: 3,
            mid_chunks: 7,
            far_chunks: 10,
            preload_chunks: 1,
            clear_radius_ch: 0.35,
            far_proxy_enabled: false,
            fade_in_s: 1.2,
            fade_out_s: 0.8,
            lod_crossfade_s: 0.65,
            fade_curve: "smootherstep",
            fade_band_ch: 1.5,
            density_enabled: true,
            ground_mask_mode: "off",
            density_seed: 731,
            density_scale_ch: 4,
            density_coverage: 0.58,
            density_softness: 0.18,
            lod_map_debug: false,
            lod_debug: false,
            vertical_lod_debug: false,
            lod_debug_height_offset: 0,
            lod_debug_hero_probe: false,
            lod_debug_show_focus_cell: true,
            lod_debug_effective_zones: false,
            density_debug: false,
            ch_size: 3,
            fade_ch_size: 2,
            count: 180,
            spread: 1,
            scale: 1,
            scale_soulmine: 1,
            // SeedThree запечён в метрах и нативно в разы крупнее Soulmine-GLTF;
            // 0.3 приводит крупные виды к высоте крупных Soulmine-деревьев.
            scale_seedthree: 0.3,
            root_offset: 0,
            use_species_scale: false,
            species: createTreeSpeciesConfig(),
            calibration: {
                enabled: false,
                layout: "selected_neighbors",
                selected_species: DEFAULT_TREE_SPECIES_ID,
                neighbor_count: 1,
                meters_per_world_unit: 0.1,
                reference_width_m: 12,
                reference_height_m: 20,
                reference_depth_m: 12,
                cell_gap_m: 3,
                columns: 3,
                anchor: "morph",
                offset_x_m: 0,
                offset_y_m: 0,
                offset_z_m: 0,
                show_grid: true,
                show_reference_bounds: true,
                show_model_bounds: true,
                show_labels: true,
                animation: true,
                animation_speed: 1,
            },
        },
    };
}

export function normalizeWorldVisualLabConfig(input: Partial<WorldVisualLabConfig> | null | undefined): WorldVisualLabConfig {
    const defaults = createWorldVisualLabConfig();
    const source = (input ?? {}) as any;
    const space = (source.space ?? {}) as any;
    const clouds = (source.clouds ?? {}) as any;
    const dust = (source.dust ?? {}) as any;
    const jellyfish = (source.jellyfish ?? {}) as any;
    const trees = (source.trees ?? {}) as any;
    const treeProviders = (trees.providers ?? {}) as any;
    const treeIslandSurface = (trees.island_surface ?? {}) as any;
    const treeVerticalInput = trees.vertical_lod && typeof trees.vertical_lod === "object"
        ? trees.vertical_lod as Record<string, unknown>
        : {};
    const legacyTreeVerticalNearEnd = Number(treeVerticalInput.near_end_cells);
    // v01/v02 хранят 1.5, а предыдущий общий normalizer мог уже пересохранить 2.
    const migrateLegacyTreeVerticalLod = (legacyTreeVerticalNearEnd === 1.5
        || legacyTreeVerticalNearEnd === 2)
        && Number(treeVerticalInput.fit_end_cells) === 4
        && Number(treeVerticalInput.far_end_cells) === 12
        && Number(treeVerticalInput.hysteresis_cells) === 0.35;
    const treeVerticalLod = normalizeSurfaceVerticalLodConfig({
        // Общий normalizer считает boolean только из source, поэтому owner-default
        // накладывается здесь без изменения общей SurfaceVerticalLodPolicy.
        ...defaults.trees.vertical_lod,
        ...treeVerticalInput,
        ...(migrateLegacyTreeVerticalLod ? {
            near_end_cells: defaults.trees.vertical_lod.near_end_cells,
            fit_end_cells: defaults.trees.vertical_lod.fit_end_cells,
            far_end_cells: defaults.trees.vertical_lod.far_end_cells,
            hysteresis_cells: defaults.trees.vertical_lod.hysteresis_cells,
        } : {}),
    }, defaults.trees.vertical_lod);
    const treeCalibration = (trees.calibration ?? {}) as any;
    const migrateOldTreeDefaults = Number(trees.near_chunks) === 0
        && Number(trees.mid_chunks) === 1
        && Number(trees.far_chunks) === 2
        && Number(trees.preload_chunks) === 1;
    const migrateLegacyProductionTreeTuple = Number(trees.near_chunks) === 3
        && Number(trees.mid_chunks) === 7
        && Number(trees.far_chunks) === 13
        && Number(trees.count) === 30;
    const treeNearSource = migrateLegacyProductionTreeTuple
        ? defaults.trees.near_chunks
        : migrateOldTreeDefaults ? 1 : trees.near_chunks;
    const treeMidSource = migrateLegacyProductionTreeTuple
        ? defaults.trees.mid_chunks
        : migrateOldTreeDefaults ? 2 : trees.mid_chunks;
    const treeFarSource = migrateLegacyProductionTreeTuple
        ? defaults.trees.far_chunks
        : migrateOldTreeDefaults ? 3 : trees.far_chunks;
    const treeCountSource = migrateLegacyProductionTreeTuple ? defaults.trees.count : trees.count;
    const treeNearChunks = clampInt(treeNearSource, defaults.trees.near_chunks, 0, 40);
    const treeMidChunks = Math.max(treeNearChunks, clampInt(treeMidSource, Math.max(treeNearChunks, defaults.trees.mid_chunks), 0, 40));
    const treeFarChunks = Math.max(treeMidChunks, clampInt(
        treeFarSource,
        Math.max(treeMidChunks, defaults.trees.far_chunks),
        1,
        40,
    ));
    const legacyCloudMin = clouds.min_height ?? Math.max(0, Number(clouds.height ?? defaults.clouds.min_height) - Number(clouds.height_variation ?? 0));
    const legacyCloudMax = clouds.max_height ?? Number(clouds.height ?? defaults.clouds.max_height) + Number(clouds.height_variation ?? 0);
    const legacyDustMin = dust.min_height ?? Math.max(0, Number(dust.height ?? defaults.dust.min_height));
    const legacyDustMax = dust.max_height ?? Number(dust.height ?? defaults.dust.max_height) + Number(dust.height_variation ?? 0);
    const cloudMin = clampNumber(legacyCloudMin, defaults.clouds.min_height, 0, 300);
    const cloudMax = Math.max(cloudMin, clampNumber(legacyCloudMax, defaults.clouds.max_height, 0, 300));
    const dustMin = clampNumber(legacyDustMin, defaults.dust.min_height, 0, 300);
    const dustMax = Math.max(dustMin, clampNumber(legacyDustMax, defaults.dust.max_height, 0, 300));
    const legacyJellyfishScale = clampNumber(jellyfish.scale, defaults.jellyfish.max_scale, 0.001, 100);
    const jellyfishMinHeight = clampNumber(jellyfish.min_height, defaults.jellyfish.min_height, -300, 300);
    const jellyfishMinScale = clampNumber(
        jellyfish.min_scale,
        legacyJellyfishScale * 0.75,
        0.001,
        100
    );
    return {
        enabled: source.enabled === true,
        debug: source.debug !== false,
        space: {
            follow_flow: space.follow_flow !== false,
        },
        clouds: {
            // Legacy-слой: активное игровое небо — CloudField, поэтому default off.
            enabled: clouds.enabled === true,
            surface_enabled: clouds.surface_enabled !== false,
            ch_size: normalizeChSize(clouds.ch_size, defaults.clouds.ch_size),
            fade_ch_size: clampFadeChSize(clouds.fade_ch_size, defaults.clouds.fade_ch_size),
            count: clampInt(clouds.count, defaults.clouds.count, 1, 5000),
            surface_resolution: clampInt(clouds.surface_resolution, defaults.clouds.surface_resolution, 2, 160),
            min_height: cloudMin,
            max_height: cloudMax,
            spread: clampNumber(clouds.spread, defaults.clouds.spread, 0.05, 1),
            size: clampNumber(clouds.size, defaults.clouds.size, 0.01, 100),
            opacity: clampNumber(clouds.opacity, defaults.clouds.opacity, 0, 1),
            surface_opacity: clampNumber(clouds.surface_opacity, defaults.clouds.surface_opacity, 0, 1),
            noise_scale: clampNumber(clouds.noise_scale, defaults.clouds.noise_scale, 1, 500),
            speed: clampNumber(clouds.speed, defaults.clouds.speed, -3, 3),
            cover: clampNumber(clouds.cover, defaults.clouds.cover, 0, 1),
            softness: clampNumber(clouds.softness, defaults.clouds.softness, 0.001, 1),
            detail: clampNumber(clouds.detail, defaults.clouds.detail, 0, 2),
            warp: clampNumber(clouds.warp, defaults.clouds.warp, 0, 5),
            volume_steps: clampInt(clouds.volume_steps, defaults.clouds.volume_steps, 1, 7),
            light: clampNumber(clouds.light, defaults.clouds.light, 0, 3),
            shadow: clampNumber(clouds.shadow, defaults.clouds.shadow, 0, 2),
            edge_softness: clampNumber(clouds.edge_softness, defaults.clouds.edge_softness, 0.001, 1),
        },
        dust: {
            enabled: dust.enabled !== false,
            ch_size: normalizeChSize(dust.ch_size, defaults.dust.ch_size),
            fade_ch_size: clampFadeChSize(dust.fade_ch_size, defaults.dust.fade_ch_size),
            count: clampInt(dust.count, defaults.dust.count, 1, 20000),
            min_height: dustMin,
            max_height: dustMax,
            spread: clampNumber(dust.spread, defaults.dust.spread, 0.05, 1),
            size: clampNumber(dust.size, defaults.dust.size, 0.01, 20),
            opacity: clampNumber(dust.opacity, defaults.dust.opacity, 0, 1),
            drift: clampNumber(dust.drift, defaults.dust.drift, 0, 5),
            react_radius: clampNumber(dust.react_radius, defaults.dust.react_radius, 0, 200),
            react_strength: clampNumber(dust.react_strength, defaults.dust.react_strength, 0, 10),
            burst_strength: clampNumber(dust.burst_strength, defaults.dust.burst_strength, 0, 10),
            rise: clampNumber(dust.rise, defaults.dust.rise, 0, 10),
            color_mix: clampNumber(dust.color_mix, defaults.dust.color_mix, 0, 1),
            near_light: clampNumber(dust.near_light, defaults.dust.near_light, 0, 3),
            near_size: clampNumber(dust.near_size, defaults.dust.near_size, 0, 10),
            ion_size: clampNumber(dust.ion_size, defaults.dust.ion_size, 0, 10),
        },
        jellyfish: {
            enabled: jellyfish.enabled === true,
            ch_size: normalizeChSize(jellyfish.ch_size, defaults.jellyfish.ch_size),
            fade_ch_size: clampFadeChSize(jellyfish.fade_ch_size, defaults.jellyfish.fade_ch_size),
            count: clampInt(jellyfish.count, defaults.jellyfish.count, 0, 64),
            min_height: jellyfishMinHeight,
            max_height: Math.max(
                jellyfishMinHeight,
                clampNumber(jellyfish.max_height, defaults.jellyfish.max_height, -300, 300)
            ),
            spread: clampNumber(jellyfish.spread, defaults.jellyfish.spread, 0.05, 1),
            min_scale: jellyfishMinScale,
            max_scale: Math.max(
                jellyfishMinScale,
                clampNumber(jellyfish.max_scale, legacyJellyfishScale * 1.4, 0.001, 100)
            ),
            speed: clampNumber(jellyfish.speed, defaults.jellyfish.speed, 0, 10),
            bob: clampNumber(jellyfish.bob, defaults.jellyfish.bob, 0, 20),
            flow_follow: clampNumber(jellyfish.flow_follow, defaults.jellyfish.flow_follow, 0, 5),
            opacity: clampNumber(jellyfish.opacity, defaults.jellyfish.opacity, 0, 1),
            alpha_test: clampNumber(jellyfish.alpha_test, defaults.jellyfish.alpha_test, 0, 1),
            depth_write: jellyfish.depth_write === true,
            physical_glass: jellyfish.physical_glass === true,
            purple: jellyfish.purple !== false,
            moon: jellyfish.moon !== false,
        },
        trees: {
            enabled: trees.enabled !== false,
            island_surface: {
                enabled: treeIslandSurface.enabled === true,
                use_density_map: treeIslandSurface.use_density_map !== false,
                density_scale: clampNumber(
                    treeIslandSurface.density_scale,
                    defaults.trees.island_surface.density_scale,
                    0,
                    8,
                ),
                edge_inset: clampNumber(
                    treeIslandSurface.edge_inset,
                    defaults.trees.island_surface.edge_inset,
                    0,
                    0.45,
                ),
                max_instances: clampInt(
                    treeIslandSurface.max_instances,
                    defaults.trees.island_surface.max_instances,
                    0,
                    512,
                ),
            },
            providers: {
                soulmine: treeProviders.soulmine !== false,
                seedthree: treeProviders.seedthree === true,
                biome_link_enabled: treeProviders.biome_link_enabled !== false,
                biome_filter: ["auto", "all", "temperate", "desert"].includes(treeProviders.biome_filter)
                    ? treeProviders.biome_filter
                    : defaults.trees.providers.biome_filter,
            },
            // Имена trees.vertical_lod.* не меняются: старые Project Save проходят
            // через общий normalizer без миграции ключей или второго config.
            vertical_lod: treeVerticalLod,
            chunk_lod_enabled: true,
            near_chunks: treeNearChunks,
            mid_chunks: treeMidChunks,
            far_chunks: treeFarChunks,
            preload_chunks: clampInt(trees.preload_chunks, defaults.trees.preload_chunks, 0, 8),
            clear_radius_ch: clampNumber(trees.clear_radius_ch, defaults.trees.clear_radius_ch, 0, 8),
            far_proxy_enabled: trees.far_proxy_enabled === true,
            fade_in_s: clampNumber(trees.fade_in_s, defaults.trees.fade_in_s, 0.05, 10),
            fade_out_s: clampNumber(trees.fade_out_s, defaults.trees.fade_out_s, 0.05, 10),
            lod_crossfade_s: clampNumber(trees.lod_crossfade_s, defaults.trees.lod_crossfade_s, 0.05, 10),
            fade_curve: trees.fade_curve === "linear" || trees.fade_curve === "smoothstep"
                ? trees.fade_curve
                : "smootherstep",
            fade_band_ch: clampNumber(trees.fade_band_ch, defaults.trees.fade_band_ch, 0, 16),
            density_enabled: trees.density_enabled !== false,
            ground_mask_mode: trees.ground_mask_mode === "replace"
                || trees.ground_mask_mode === "multiply"
                ? trees.ground_mask_mode
                : "off",
            density_seed: clampInt(trees.density_seed, defaults.trees.density_seed, 0, 2147483647),
            density_scale_ch: clampNumber(trees.density_scale_ch, defaults.trees.density_scale_ch, 0.25, 64),
            density_coverage: clampNumber(trees.density_coverage, defaults.trees.density_coverage, 0, 1),
            density_softness: clampNumber(trees.density_softness, defaults.trees.density_softness, 0.001, 0.5),
            lod_map_debug: trees.lod_map_debug === true,
            lod_debug: trees.lod_debug === true,
            vertical_lod_debug: trees.vertical_lod_debug === true,
            lod_debug_height_offset: clampNumber(
                trees.lod_debug_height_offset,
                defaults.trees.lod_debug_height_offset,
                -20,
                20,
            ),
            lod_debug_hero_probe: trees.lod_debug_hero_probe === true
                || (
                    trees.lod_debug_hero_probe == null
                    && (trees as typeof trees & { lod_debug_grid_anchor?: unknown })
                        .lod_debug_grid_anchor === "hero"
                ),
            lod_debug_show_focus_cell: trees.lod_debug_show_focus_cell !== false,
            lod_debug_effective_zones: trees.lod_debug_effective_zones === true,
            density_debug: trees.density_debug === true,
            ch_size: normalizeChSize(trees.ch_size, defaults.trees.ch_size),
            fade_ch_size: clampFadeChSize(trees.fade_ch_size, defaults.trees.fade_ch_size),
            count: clampInt(treeCountSource, defaults.trees.count, 0, 1000),
            spread: clampNumber(trees.spread, defaults.trees.spread, 0.05, 1),
            scale: clampNumber(trees.scale, defaults.trees.scale, 0, 5),
            scale_soulmine: clampNumber(trees.scale_soulmine, defaults.trees.scale_soulmine, 0, 5),
            scale_seedthree: clampNumber(trees.scale_seedthree, defaults.trees.scale_seedthree, 0, 5),
            root_offset: clampNumber(trees.root_offset, defaults.trees.root_offset, -2, 2),
            use_species_scale: trees.use_species_scale === true,
            species: Object.fromEntries(TREE_SPECIES_CATALOG.map((item) => {
                const fallback = defaults.trees.species[item.id];
                const value = (trees.species?.[item.id] ?? {}) as any;
                const scaleMin = clampNumber(value.generation_scale_min, fallback.generation_scale_min, 0.01, 10);
                return [item.id, {
                    enabled: value.enabled == null ? fallback.enabled : value.enabled !== false,
                    calibrated: value.calibrated === true,
                    target_height_m: clampNumber(value.target_height_m, fallback.target_height_m, 0.05, 300),
                    individual_scale: clampNumber(value.individual_scale, fallback.individual_scale, 0.01, 20),
                    generation_scale_min: scaleMin,
                    generation_scale_max: Math.max(
                        scaleMin,
                        clampNumber(value.generation_scale_max, fallback.generation_scale_max, 0.01, 20)
                    ),
                    root_offset_m: clampNumber(value.root_offset_m, fallback.root_offset_m, -20, 20),
                }];
            })) as Record<string, TreeSpeciesCalibration>,
            calibration: {
                enabled: treeCalibration.enabled === true,
                layout: ["selected_neighbors", "calibrated_grid", "all_grid"].includes(treeCalibration.layout)
                    ? treeCalibration.layout
                    : defaults.trees.calibration.layout,
                selected_species: getTreeSpeciesCatalogItem(treeCalibration.selected_species).id,
                neighbor_count: clampInt(treeCalibration.neighbor_count, defaults.trees.calibration.neighbor_count, 0, 2),
                meters_per_world_unit: clampNumber(treeCalibration.meters_per_world_unit, defaults.trees.calibration.meters_per_world_unit, 0.001, 100),
                reference_width_m: clampNumber(treeCalibration.reference_width_m, defaults.trees.calibration.reference_width_m, 0.1, 300),
                reference_height_m: clampNumber(treeCalibration.reference_height_m, defaults.trees.calibration.reference_height_m, 0.1, 300),
                reference_depth_m: clampNumber(treeCalibration.reference_depth_m, defaults.trees.calibration.reference_depth_m, 0.1, 300),
                cell_gap_m: clampNumber(treeCalibration.cell_gap_m, defaults.trees.calibration.cell_gap_m, 0, 100),
                columns: clampInt(treeCalibration.columns, defaults.trees.calibration.columns, 1, 5),
                anchor: treeCalibration.anchor === "hero" ? "hero" : "morph",
                offset_x_m: clampNumber(treeCalibration.offset_x_m, defaults.trees.calibration.offset_x_m, -1000, 1000),
                offset_y_m: clampNumber(treeCalibration.offset_y_m, defaults.trees.calibration.offset_y_m, -1000, 1000),
                offset_z_m: clampNumber(treeCalibration.offset_z_m, defaults.trees.calibration.offset_z_m, -1000, 1000),
                show_grid: treeCalibration.show_grid !== false,
                show_reference_bounds: treeCalibration.show_reference_bounds !== false,
                show_model_bounds: treeCalibration.show_model_bounds !== false,
                show_labels: treeCalibration.show_labels !== false,
                animation: treeCalibration.animation !== false,
                animation_speed: clampNumber(treeCalibration.animation_speed, defaults.trees.calibration.animation_speed, 0, 5),
            },
        },
    };
}
