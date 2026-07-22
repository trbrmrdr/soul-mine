import type { FolderApi, TabApi, TabPageApi } from "tweakpane";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableBinding,
    addConfigResetButton,
    addLabeledSectionBlade,
    decorateTweakpaneFolder,
    syncConfigDebugToggles,
} from "../../../../base/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "../../../../base/tweakpane/TweakpaneSectionTools";
import type { ChunkLayerControl } from "../WorldField/ChunkLayerControl";
import {
    createWorldWindConfig,
    WORLD_WIND_CONSUMER_IDS,
    WORLD_WIND_REGION_IDS,
    type WorldWindConfig,
    type WorldWindConsumerId,
    type WorldWindRegionId,
} from "./WorldWindConfig";
import {
    createWorldWindRegionGridLegend,
    createWorldWindMapVectorLegend,
    createWorldWindSceneDebugLegend,
    WORLD_WIND_BASE_INFO,
    WORLD_WIND_BRANCH_COLORS,
    WORLD_WIND_BRANCH_TABS,
    WORLD_WIND_CONSUMER_MODE_OPTIONS,
    WORLD_WIND_CONSUMERS_INFO,
    WORLD_WIND_CONTROL_LIMITS,
    WORLD_WIND_DEBUG_COLORS,
    WORLD_WIND_DEBUG_INFO,
    WORLD_WIND_DEBUG_SLICE_OPTIONS,
    WORLD_WIND_DEBUG_SOURCE_OPTIONS,
    WORLD_WIND_DENSITY_INFO,
    WORLD_WIND_DENSITY_MODE_OPTIONS,
    WORLD_WIND_GUI,
    WORLD_WIND_GUST_INFO,
    WORLD_WIND_MAP_DENSITY_INFO,
    WORLD_WIND_MAP_DENSITY_LEGEND,
    WORLD_WIND_MAP_VECTORS_INFO,
    WORLD_WIND_NOISE_INFO,
    WORLD_WIND_ROOT_INFO,
    WORLD_WIND_RUNTIME_MONITORS,
    WORLD_WIND_PARTICLE_ANCHOR_OPTIONS,
    WORLD_WIND_PARTICLE_APPEARANCE_BUDGET_INFO,
    WORLD_WIND_PARTICLE_LIFECYCLE_INFO,
    WORLD_WIND_PARTICLE_INDICATOR_INFO,
    WORLD_WIND_PARTICLE_PRESENTATION_OPTIONS,
    WORLD_WIND_PARTICLE_RENDER_STYLE_OPTIONS,
    WORLD_WIND_PARTICLE_RENDERING_INFO,
    WORLD_WIND_PARTICLE_RESPONSE_INFO,
    WORLD_WIND_PARTICLE_ROOT_INFO,
    WORLD_WIND_PARTICLE_SHAPE_OPTIONS,
    WORLD_WIND_PARTICLE_SIZE_SPACE_OPTIONS,
    WORLD_WIND_PARTICLE_SPATIAL_INFO,
    WORLD_WIND_HEIGHT_REFERENCE_OPTIONS,
    WORLD_WIND_LAYOUT_MODE_OPTIONS,
    WORLD_WIND_REGION_COLOR_BY_OPTIONS,
    WORLD_WIND_REGION_COLORS,
    WORLD_WIND_REGION_COVERAGE_OPTIONS,
    WORLD_WIND_REGION_DEPTH_MODE_OPTIONS,
    WORLD_WIND_REGION_DEBUG_INFO,
    WORLD_WIND_REGION_GRID_INFO,
    WORLD_WIND_REGION_INFO,
    WORLD_WIND_REGION_OPTIONS,
    WORLD_WIND_REGION_PROFILE_OPTIONS,
    WORLD_WIND_REGION_RUNTIME_MONITORS,
    WORLD_WIND_REGION_RESIDENCY_INFO,
    WORLD_WIND_REGION_SAMPLE_COLOR_BY_OPTIONS,
    WORLD_WIND_WORLD_GRID_INFO,
    WORLD_WIND_SAMPLE_DOMAIN_INFO,
    WORLD_WIND_SCENE_DEPTH_MODE_OPTIONS,
    WORLD_WIND_SCENE_DEBUG_INFO,
    WORLD_WIND_SCENE_SCOPE_OPTIONS,
    WORLD_WIND_VISUALIZATION_MODE_OPTIONS,
    WORLD_WIND_VISUALIZATION_QUALITY_OPTIONS,
    WORLD_WIND_VERTICAL_PROFILE_INFO,
    WORLD_WIND_VERTICAL_PROFILES_INFO,
} from "./WorldWindGuiMeta";

/** Stable canonical navigation targets shared by TwinPeek and compact projections. */
export const WORLD_WIND_GUI_TARGETS = {
    root: "sunfly.wind.root",
    enabled: "sunfly.wind.enabled",
    base: "sunfly.wind.base",
    cloud: "sunfly.wind.cloud",
    grass: "sunfly.wind.grass",
    surface: "sunfly.wind.surface",
    spirit: "sunfly.wind.spirit",
    trees: "sunfly.wind.trees",
    particles: "sunfly.wind.particles",
    direction: "sunfly.wind.base.direction",
    speed: "sunfly.wind.base.speed",
    gustAmount: "sunfly.wind.gust.amount",
    verticalProfiles: "sunfly.wind.vertical_profiles",
    verticalProfilesEnabled: "sunfly.wind.vertical_profiles.enabled",
    verticalSurfaceSpeed: "sunfly.wind.vertical_profiles.surface.speed",
    verticalAirSpeed: "sunfly.wind.vertical_profiles.air.speed",
    verticalCloudSpeed: "sunfly.wind.vertical_profiles.cloud.speed",
    visualizationEnabled: "sunfly.wind.visualization.enabled",
    visualizationLayoutMode: "sunfly.wind.visualization.layout_mode",
    visualizationMode: "sunfly.wind.visualization.mode",
    visualizationPresentation: "sunfly.wind.visualization.presentation",
    visualizationRenderStyle: "sunfly.wind.visualization.render_style",
    visualizationShape: "sunfly.wind.visualization.shape",
    visualizationQuality: "sunfly.wind.visualization.quality",
    visualizationCount: "sunfly.wind.visualization.count",
    visualizationParticlesPerChunk: "sunfly.wind.visualization.particles_per_chunk",
    visualizationVerticalCells: "sunfly.wind.visualization.vertical_cells",
    visualizationSizeSpace: "sunfly.wind.visualization.size_space",
    visualizationSize: "sunfly.wind.visualization.size",
    visualizationWorldSize: "sunfly.wind.visualization.world_size",
    visualizationSizeVariation: "sunfly.wind.visualization.size_variation",
    visualizationOpacity: "sunfly.wind.visualization.opacity",
    visualizationColorLow: "sunfly.wind.visualization.color_low",
    visualizationColorHigh: "sunfly.wind.visualization.color_high",
    visualizationLength: "sunfly.wind.visualization.length",
    visualizationLifetimeMin: "sunfly.wind.visualization.lifetime_min",
    visualizationLifetimeMax: "sunfly.wind.visualization.lifetime_max",
    visualizationSpawnSpread: "sunfly.wind.visualization.spawn_spread",
    visualizationMotionScale: "sunfly.wind.visualization.motion_scale",
    visualizationEdgeFade: "sunfly.wind.visualization.edge_fade",
    visualizationHeightReference: "sunfly.wind.visualization.height_reference",
    visualizationAnchor: "sunfly.wind.visualization.anchor",
    visualizationWindow: "sunfly.wind.visualization.window",
    visualizationMinHeight: "sunfly.wind.visualization.min_height",
    visualizationMaxHeight: "sunfly.wind.visualization.max_height",
    visualizationDensity: "sunfly.wind.visualization.density",
    visualizationIndicatorShare: "sunfly.wind.visualization.indicator_share",
    visualizationIndicatorThreshold: "sunfly.wind.visualization.indicator_threshold",
    visualizationLayerColorMix: "sunfly.wind.visualization.layer_color_mix",
    visualizationOrbLight: "sunfly.wind.visualization.orb_light",
    visualizationOrbRim: "sunfly.wind.visualization.orb_rim",
    visualizationOrbEmission: "sunfly.wind.visualization.orb_emission",
    regionGrid: "sunfly.wind.region_grid",
    regionResidency: "sunfly.wind.region_grid.residency",
    regionResidencyNear: "sunfly.wind.region_grid.residency.near_window",
    regionResidencyMid: "sunfly.wind.region_grid.residency.mid_window",
    regionResidencyFar: "sunfly.wind.region_grid.residency.far_window",
    regionResidencyPreload: "sunfly.wind.region_grid.residency.preload_window",
    regionResidencyHysteresis: "sunfly.wind.region_grid.residency.hysteresis_cells",
    regionResidencySweptPreload: "sunfly.wind.region_grid.residency.swept_preload_max_cells",
    regionDebug: "sunfly.wind.region_grid.debug",
    regionDebugEnabled: "sunfly.wind.visualization.chunk_debug_enabled",
    regionDebugSelected: "sunfly.wind.region_grid.debug.selected_region",
    regionDebugShowAll: "sunfly.wind.region_grid.debug.show_all_regions",
    regionDebugShowPlanned: "sunfly.wind.region_grid.debug.show_planned",
    regionDebugShowFocusCell: "sunfly.wind.region_grid.debug.show_focus_cell",
    regionDebugShowResidencyCells: "sunfly.wind.region_grid.debug.show_residency_cells",
    /** Compatibility-target для старых Quick-проекций. */
    regionDebugShowResidency: "sunfly.wind.region_grid.debug.show_residency",
    regionDebugShowOrigin: "sunfly.wind.region_grid.debug.show_origin",
    regionDebugColorBy: "sunfly.wind.region_grid.debug.color_by",
    regionDebugSampleColorBy: "sunfly.wind.region_grid.debug.sample_color_by",
    regionDebugDepthMode: "sunfly.wind.region_grid.debug.depth_mode",
    regionGround: "sunfly.wind.region_grid.regions.ground",
    regionGroundEnabled: "sunfly.wind.region_grid.regions.ground.enabled",
    regionGroundProfile: "sunfly.wind.region_grid.regions.ground.profile",
    regionGroundCoverage: "sunfly.wind.region_grid.regions.ground.coverage",
    regionGroundCenterX: "sunfly.wind.region_grid.regions.ground.center_cell_x",
    regionGroundCenterZ: "sunfly.wind.region_grid.regions.ground.center_cell_z",
    regionGroundSizeX: "sunfly.wind.region_grid.regions.ground.size_cells_x",
    regionGroundSizeZ: "sunfly.wind.region_grid.regions.ground.size_cells_z",
    regionGroundBaseY: "sunfly.wind.region_grid.regions.ground.base_cell_y",
    regionGroundHeight: "sunfly.wind.region_grid.regions.ground.height_cells",
    regionGroundEdgeFade: "sunfly.wind.region_grid.regions.ground.edge_fade_cells",
    regionGroundPriority: "sunfly.wind.region_grid.regions.ground.priority",
    regionMid: "sunfly.wind.region_grid.regions.mid",
    regionMidEnabled: "sunfly.wind.region_grid.regions.mid.enabled",
    regionMidProfile: "sunfly.wind.region_grid.regions.mid.profile",
    regionMidCoverage: "sunfly.wind.region_grid.regions.mid.coverage",
    regionMidCenterX: "sunfly.wind.region_grid.regions.mid.center_cell_x",
    regionMidCenterZ: "sunfly.wind.region_grid.regions.mid.center_cell_z",
    regionMidSizeX: "sunfly.wind.region_grid.regions.mid.size_cells_x",
    regionMidSizeZ: "sunfly.wind.region_grid.regions.mid.size_cells_z",
    regionMidBaseY: "sunfly.wind.region_grid.regions.mid.base_cell_y",
    regionMidHeight: "sunfly.wind.region_grid.regions.mid.height_cells",
    regionMidEdgeFade: "sunfly.wind.region_grid.regions.mid.edge_fade_cells",
    regionMidPriority: "sunfly.wind.region_grid.regions.mid.priority",
    regionSky: "sunfly.wind.region_grid.regions.sky",
    regionSkyEnabled: "sunfly.wind.region_grid.regions.sky.enabled",
    regionSkyProfile: "sunfly.wind.region_grid.regions.sky.profile",
    regionSkyCoverage: "sunfly.wind.region_grid.regions.sky.coverage",
    regionSkyCenterX: "sunfly.wind.region_grid.regions.sky.center_cell_x",
    regionSkyCenterZ: "sunfly.wind.region_grid.regions.sky.center_cell_z",
    regionSkySizeX: "sunfly.wind.region_grid.regions.sky.size_cells_x",
    regionSkySizeZ: "sunfly.wind.region_grid.regions.sky.size_cells_z",
    regionSkyBaseY: "sunfly.wind.region_grid.regions.sky.base_cell_y",
    regionSkyHeight: "sunfly.wind.region_grid.regions.sky.height_cells",
    regionSkyEdgeFade: "sunfly.wind.region_grid.regions.sky.edge_fade_cells",
    regionSkyPriority: "sunfly.wind.region_grid.regions.sky.priority",
    debugScene: "sunfly.wind.debug.scene",
    debugSceneGridXZ: "sunfly.wind.debug.scene.grid_xz",
    debugSceneGridY: "sunfly.wind.debug.scene.grid_y",
    debugSceneScope: "sunfly.wind.debug.scene.scope",
    debugSceneDepthMode: "sunfly.wind.debug.scene.depth_mode",
    debugSceneWindow: "sunfly.wind.debug.scene.window",
    debugSceneMinHeight: "sunfly.wind.debug.scene.min_height",
    debugSceneMaxHeight: "sunfly.wind.debug.scene.max_height",
    debugMapDensity: "sunfly.wind.debug.map_density",
    debugMapVectors: "sunfly.wind.debug.map_vectors",
    debugMapFlowEnabled: "sunfly.wind.debug.map_vectors.flow_enabled",
    debugMapFlowSpeed: "sunfly.wind.debug.map_vectors.flow_speed",
    debugMapSurface: "sunfly.wind.debug.map_surface",
    debugMapGrass: "sunfly.wind.debug.map_grass",
    debugMapCloud: "sunfly.wind.debug.map_cloud",
    debugMapTrees: "sunfly.wind.debug.map_trees",
    debugMapGridXZ: "sunfly.wind.debug.map.grid_xz",
    debugMapDensityPoints: "sunfly.wind.debug.map_density.points",
    debugMapDensitySize: "sunfly.wind.debug.map_density.size",
    debugMapDensityOpacity: "sunfly.wind.debug.map_density.opacity",
} as const;

/** Compatibility alias for existing Quick code; new code should use GUI_TARGETS. */
export const WORLD_WIND_QUICK_TARGET_IDS = WORLD_WIND_GUI_TARGETS;

export type WorldWindQuickTargetId = typeof WORLD_WIND_GUI_TARGETS[keyof typeof WORLD_WIND_GUI_TARGETS];

export type WorldWindGuiTarget = {
    root: FolderApi;
    ancestors: FolderApi[];
    pages?: TabPageApi[];
    target: { element: HTMLElement };
};

export type WorldWindGuiRegisterTarget = (
    id: WorldWindQuickTargetId,
    registration: WorldWindGuiTarget,
) => void | (() => void);

export type WorldWindGuiChange = {
    source: string;
    commit: boolean;
};

export type WorldWindGuiReset = {
    scope: "root" | "base" | "gust" | "noise" | "density" | "vertical_profiles" | "consumers" | "consumer" | "visualization" | "region_grid" | "region" | "debug";
    consumer?: WorldWindConsumerId;
    region?: WorldWindRegionId;
};

export type InitWorldWindGuiArgs = {
    /** Если передан parent, builder сам создаёт canonical Folder `World Wind`. */
    parent?: FolderApi;
    /** Готовая canonical Folder для встраивания без дополнительного уровня. */
    folder?: FolderApi;
    navigationRoot?: FolderApi;
    parentAncestors?: readonly FolderApi[];
    config: WorldWindConfig;
    getDefaults?: () => WorldWindConfig;
    runtimeModel?: Record<string, any>;
    regionRuntimeModel?: Record<string, any>;
    onChange: (change: WorldWindGuiChange) => void;
    onCommit?: (change: WorldWindGuiChange) => void;
    onReset?: (reset: WorldWindGuiReset) => void;
    registerTarget?: WorldWindGuiRegisterTarget;
    /** Owner-provided canonical chunk builder; never creates a second runtime/config. */
    buildParticleChunkFolder?: (folder: FolderApi) => ChunkLayerControl | null;
};

export type WorldWindGuiHandle = {
    folder: FolderApi;
    baseFolder: FolderApi;
    consumersFolder: FolderApi;
    particlesFolder: FolderApi;
    particleChunkFolder: FolderApi;
    regionGridFolder: FolderApi;
    debugViewsFolder: FolderApi;
    tabs: TabApi;
    pages: Record<(typeof WORLD_WIND_BRANCH_TABS)[number]["id"], TabPageApi>;
    consumerFolders: Record<WorldWindConsumerId, FolderApi>;
    refresh: () => void;
    /** Снимает только внешние Quick-target registrations; Pane остаётся владельцем Folder. */
    dispose: () => void;
};

type BindingHandle = {
    element: HTMLElement;
    disabled: boolean;
    hidden: boolean;
    refresh: () => void;
};

type ConsumerGuiHandles = {
    mix: BindingHandle;
    worldResponses: BindingHandle[];
};

const CONSUMER_TITLES: Record<WorldWindConsumerId, string> = {
    cloud: "Cloud Wind",
    grass: "Grass Wind",
    surface: "Surface Wind",
    spirit: "Spirit Wind",
    trees: "Tree Wind",
    particles: "Particle Wind",
};

const CONSUMER_TARGETS: Record<WorldWindConsumerId, WorldWindQuickTargetId> = {
    cloud: WORLD_WIND_QUICK_TARGET_IDS.cloud,
    grass: WORLD_WIND_QUICK_TARGET_IDS.grass,
    surface: WORLD_WIND_QUICK_TARGET_IDS.surface,
    spirit: WORLD_WIND_QUICK_TARGET_IDS.spirit,
    trees: WORLD_WIND_QUICK_TARGET_IDS.trees,
    particles: WORLD_WIND_QUICK_TARGET_IDS.particles,
};

type WorldWindRegionTargetSet = {
    folder: WorldWindQuickTargetId;
    enabled: WorldWindQuickTargetId;
    profile: WorldWindQuickTargetId;
    coverage: WorldWindQuickTargetId;
    centerX: WorldWindQuickTargetId;
    centerZ: WorldWindQuickTargetId;
    sizeX: WorldWindQuickTargetId;
    sizeZ: WorldWindQuickTargetId;
    baseY: WorldWindQuickTargetId;
    height: WorldWindQuickTargetId;
    edgeFade: WorldWindQuickTargetId;
    priority: WorldWindQuickTargetId;
};

const REGION_TARGETS: Record<WorldWindRegionId, WorldWindRegionTargetSet> = {
    ground: {
        folder: WORLD_WIND_GUI_TARGETS.regionGround,
        enabled: WORLD_WIND_GUI_TARGETS.regionGroundEnabled,
        profile: WORLD_WIND_GUI_TARGETS.regionGroundProfile,
        coverage: WORLD_WIND_GUI_TARGETS.regionGroundCoverage,
        centerX: WORLD_WIND_GUI_TARGETS.regionGroundCenterX,
        centerZ: WORLD_WIND_GUI_TARGETS.regionGroundCenterZ,
        sizeX: WORLD_WIND_GUI_TARGETS.regionGroundSizeX,
        sizeZ: WORLD_WIND_GUI_TARGETS.regionGroundSizeZ,
        baseY: WORLD_WIND_GUI_TARGETS.regionGroundBaseY,
        height: WORLD_WIND_GUI_TARGETS.regionGroundHeight,
        edgeFade: WORLD_WIND_GUI_TARGETS.regionGroundEdgeFade,
        priority: WORLD_WIND_GUI_TARGETS.regionGroundPriority,
    },
    mid: {
        folder: WORLD_WIND_GUI_TARGETS.regionMid,
        enabled: WORLD_WIND_GUI_TARGETS.regionMidEnabled,
        profile: WORLD_WIND_GUI_TARGETS.regionMidProfile,
        coverage: WORLD_WIND_GUI_TARGETS.regionMidCoverage,
        centerX: WORLD_WIND_GUI_TARGETS.regionMidCenterX,
        centerZ: WORLD_WIND_GUI_TARGETS.regionMidCenterZ,
        sizeX: WORLD_WIND_GUI_TARGETS.regionMidSizeX,
        sizeZ: WORLD_WIND_GUI_TARGETS.regionMidSizeZ,
        baseY: WORLD_WIND_GUI_TARGETS.regionMidBaseY,
        height: WORLD_WIND_GUI_TARGETS.regionMidHeight,
        edgeFade: WORLD_WIND_GUI_TARGETS.regionMidEdgeFade,
        priority: WORLD_WIND_GUI_TARGETS.regionMidPriority,
    },
    sky: {
        folder: WORLD_WIND_GUI_TARGETS.regionSky,
        enabled: WORLD_WIND_GUI_TARGETS.regionSkyEnabled,
        profile: WORLD_WIND_GUI_TARGETS.regionSkyProfile,
        coverage: WORLD_WIND_GUI_TARGETS.regionSkyCoverage,
        centerX: WORLD_WIND_GUI_TARGETS.regionSkyCenterX,
        centerZ: WORLD_WIND_GUI_TARGETS.regionSkyCenterZ,
        sizeX: WORLD_WIND_GUI_TARGETS.regionSkySizeX,
        sizeZ: WORLD_WIND_GUI_TARGETS.regionSkySizeZ,
        baseY: WORLD_WIND_GUI_TARGETS.regionSkyBaseY,
        height: WORLD_WIND_GUI_TARGETS.regionSkyHeight,
        edgeFade: WORLD_WIND_GUI_TARGETS.regionSkyEdgeFade,
        priority: WORLD_WIND_GUI_TARGETS.regionSkyPriority,
    },
};

const REGION_TITLES: Record<WorldWindRegionId, string> = {
    ground: WORLD_WIND_GUI.regionGround,
    mid: WORLD_WIND_GUI.regionMid,
    sky: WORLD_WIND_GUI.regionSky,
};

const REGION_ACCENTS: Record<WorldWindRegionId, string> = {
    ground: WORLD_WIND_REGION_COLORS.ground,
    mid: WORLD_WIND_REGION_COLORS.mid,
    sky: WORLD_WIND_REGION_COLORS.sky,
};

const PARTICLE_CONSUMER_MODE_OPTIONS = {
    Off: "off",
    World: "world",
    Blend: "blend",
} as const;

function decorateBranchTabs(tabs: TabApi) {
    if (typeof document === "undefined") return;
    const buttons = Array.from(tabs.element.querySelectorAll<HTMLButtonElement>(".tp-tbiv_b"));
    WORLD_WIND_BRANCH_TABS.forEach((meta, index) => {
        const button = buttons[index];
        if (!button) return;
        button.style.borderTop = `2px solid ${meta.color}`;
        button.style.boxSizing = "border-box";
        button.title = `${meta.title}: ${meta.description}`;
    });
}

/**
 * Flat tab sections still need a stable navigation target for the existing
 * cross-owner `addTweakpaneFolderLink` contract. The adapter exposes only the
 * public element/title surface used by that helper; it does not create another
 * visible Folder or duplicate config.
 */
function createSectionNavigationTarget(sectionApi: { element?: HTMLElement }): FolderApi {
    const element = sectionApi.element;
    const titleElement = element?.querySelector<HTMLElement>(".tp-section-blade-title") ?? null;
    return {
        element,
        expanded: true,
        controller_: { view: { titleElement } },
    } as unknown as FolderApi;
}

export function initWorldWindGUI(args: InitWorldWindGuiArgs): WorldWindGuiHandle {
    if (!args.parent && !args.folder) {
        throw new Error("initWorldWindGUI requires parent or folder");
    }

    const config = args.config;
    const getDefaults = args.getDefaults ?? (() => createWorldWindConfig());
    const folder = args.folder ?? args.parent!.addFolder({
        title: WORLD_WIND_GUI.folder,
        expanded: false,
    });
    const navigationRoot = args.navigationRoot ?? args.parent ?? folder;
    const folderAncestors = [...(args.parentAncestors ?? []), folder];
    const allBindings: BindingHandle[] = [];
    const targetDisposers: Array<() => void> = [];
    const consumerHandles = {} as Record<WorldWindConsumerId, ConsumerGuiHandles>;
    const consumerFolders = {} as Record<WorldWindConsumerId, FolderApi>;
    let syncState = () => undefined;
    let refresh = () => undefined;

    const notifyChange = (source: string, event?: { last?: boolean }) => {
        const change: WorldWindGuiChange = {
            source,
            commit: event?.last !== false,
        };
        args.onChange(change);
        if (change.commit) args.onCommit?.(change);
        syncState();
        syncConfigDebugToggles();
    };

    const notifyReset = (reset: WorldWindGuiReset) => {
        if (args.onReset) {
            args.onReset(reset);
        } else {
            const change = { source: `reset.${reset.scope}`, commit: true };
            args.onChange(change);
            args.onCommit?.(change);
        }
        refresh();
    };

    const addBinding = (
        host: FolderApi | TabPageApi,
        model: Record<string, any>,
        key: string,
        params: Record<string, any>,
        source = key,
        beforeNotify?: () => void,
    ) => {
        const binding = host.addInput(model, key, params as any) as unknown as BindingHandle & {
            on: (event: "change", cb: (change: { last?: boolean }) => void) => BindingHandle;
        };
        binding.on("change", (event) => {
            beforeNotify?.();
            notifyChange(source, event);
        });
        allBindings.push(binding);
        return binding;
    };

    const registerTarget = (
        id: WorldWindQuickTargetId,
        target: { element: HTMLElement },
        ancestors: FolderApi[],
        pages?: TabPageApi[],
    ) => {
        const disposer = args.registerTarget?.(id, {
            root: navigationRoot,
            ancestors,
            pages,
            target,
        });
        if (typeof disposer === "function") targetDisposers.push(disposer);
    };

    decorateTweakpaneFolder(folder, WORLD_WIND_GUI.accent);
    const enabledBinding = addBinding(
        folder,
        config as unknown as Record<string, any>,
        "enabled",
        { label: "enabled" },
        "enabled",
    );
    addConfigEnableBinding({
        folder,
        model: config as unknown as Record<string, any>,
        key: "enabled",
        tooltip: "Включает общий runtime World Wind и его потребителей",
        onChange: () => notifyChange("enabled.header"),
        sourceBinding: enabledBinding,
    });
    addConfigResetButton({
        folder,
        target: config as unknown as Record<string, any>,
        getDefaults: () => getDefaults() as unknown as Record<string, any>,
        tooltip: "Reset World Wind",
        onReset: () => notifyReset({ scope: "root" }),
    });
    addConfigDescriptionList({
        folder,
        expanded: false,
        items: [...WORLD_WIND_ROOT_INFO],
        model: args.runtimeModel,
        monitors: args.runtimeModel ? [...WORLD_WIND_RUNTIME_MONITORS] : undefined,
        lazyMonitors: true,
    });
    const baseFolder = folder.addFolder({ title: WORLD_WIND_GUI.base, expanded: true });
    decorateTweakpaneFolder(baseFolder, WORLD_WIND_GUI.accent);
    addConfigDescriptionList({ folder: baseFolder, expanded: false, items: [...WORLD_WIND_BASE_INFO] });
    addConfigResetButton({
        folder: baseFolder,
        target: config.base as unknown as Record<string, any>,
        getDefaults: () => getDefaults().base as unknown as Record<string, any>,
        tooltip: "Reset Base Air",
        onReset: () => notifyReset({ scope: "base" }),
    });
    const directionBinding = addBinding(
        baseFolder,
        config.base,
        "direction_to_deg",
        WORLD_WIND_CONTROL_LIMITS.base.direction_to_deg,
        "base.direction_to_deg",
    );
    const speedBinding = addBinding(
        baseFolder,
        config.base,
        "speed",
        WORLD_WIND_CONTROL_LIMITS.base.speed,
        "base.speed",
    );
    addBinding(
        baseFolder,
        config.base,
        "vertical_speed",
        WORLD_WIND_CONTROL_LIMITS.base.vertical_speed,
        "base.vertical_speed",
    );

    const gustFolder = folder.addFolder({ title: WORLD_WIND_GUI.gust, expanded: false });
    decorateTweakpaneFolder(gustFolder, "#ffd166");
    const gustEnabledBinding = addBinding(gustFolder, config.gust, "enabled", { label: "enabled" }, "gust.enabled");
    addConfigEnableBinding({
        folder: gustFolder,
        model: config.gust,
        key: "enabled",
        tooltip: "Включает импульсные порывы общего ветра",
        onChange: () => notifyChange("gust.enabled.header"),
        sourceBinding: gustEnabledBinding,
    });
    addConfigDescriptionList({ folder: gustFolder, expanded: false, items: [...WORLD_WIND_GUST_INFO] });
    addConfigResetButton({
        folder: gustFolder,
        target: config.gust,
        getDefaults: () => getDefaults().gust,
        tooltip: "Reset Gusts",
        onReset: () => notifyReset({ scope: "gust" }),
    });
    const gustStrengthBinding = addBinding(gustFolder, config.gust, "strength", WORLD_WIND_CONTROL_LIMITS.gust.strength, "gust.strength");
    addBinding(gustFolder, config.gust, "seed", WORLD_WIND_CONTROL_LIMITS.gust.seed, "gust.seed");
    addBinding(gustFolder, config.gust, "scale", WORLD_WIND_CONTROL_LIMITS.gust.scale, "gust.scale");
    addBinding(gustFolder, config.gust, "vertical_scale", WORLD_WIND_CONTROL_LIMITS.gust.vertical_scale, "gust.vertical_scale");
    addBinding(gustFolder, config.gust, "speed", WORLD_WIND_CONTROL_LIMITS.gust.speed, "gust.speed");
    addBinding(gustFolder, config.gust, "sharpness", WORLD_WIND_CONTROL_LIMITS.gust.sharpness, "gust.sharpness");

    const noiseFolder = folder.addFolder({ title: WORLD_WIND_GUI.noise, expanded: false });
    decorateTweakpaneFolder(noiseFolder, "#c792ff");
    const noiseEnabledBinding = addBinding(noiseFolder, config.noise, "enabled", { label: "enabled" }, "noise.enabled");
    addConfigEnableBinding({
        folder: noiseFolder,
        model: config.noise,
        key: "enabled",
        tooltip: "Включает объёмный шум скорости World Wind",
        onChange: () => notifyChange("noise.enabled.header"),
        sourceBinding: noiseEnabledBinding,
    });
    addConfigDescriptionList({ folder: noiseFolder, expanded: false, items: [...WORLD_WIND_NOISE_INFO] });
    addConfigResetButton({
        folder: noiseFolder,
        target: config.noise,
        getDefaults: () => getDefaults().noise,
        tooltip: "Reset Volume Noise",
        onReset: () => notifyReset({ scope: "noise" }),
    });
    addBinding(noiseFolder, config.noise, "strength", WORLD_WIND_CONTROL_LIMITS.noise.strength, "noise.strength");
    addBinding(noiseFolder, config.noise, "vertical_strength", WORLD_WIND_CONTROL_LIMITS.noise.vertical_strength, "noise.vertical_strength");
    addBinding(noiseFolder, config.noise, "seed", WORLD_WIND_CONTROL_LIMITS.noise.seed, "noise.seed");
    addBinding(noiseFolder, config.noise, "scale", WORLD_WIND_CONTROL_LIMITS.noise.scale, "noise.scale");
    addBinding(noiseFolder, config.noise, "vertical_scale", WORLD_WIND_CONTROL_LIMITS.noise.vertical_scale, "noise.vertical_scale");
    addBinding(noiseFolder, config.noise, "speed", WORLD_WIND_CONTROL_LIMITS.noise.speed, "noise.speed");
    addBinding(noiseFolder, config.noise, "octaves", WORLD_WIND_CONTROL_LIMITS.noise.octaves, "noise.octaves");
    addBinding(noiseFolder, config.noise, "advection", WORLD_WIND_CONTROL_LIMITS.noise.advection, "noise.advection");

    const densityFolder = folder.addFolder({ title: WORLD_WIND_GUI.density, expanded: false });
    decorateTweakpaneFolder(densityFolder, "#70e39a");
    const densityEnabledBinding = addBinding(densityFolder, config.density, "enabled", { label: "enabled" }, "density.enabled");
    addConfigEnableBinding({
        folder: densityFolder,
        model: config.density,
        key: "enabled",
        tooltip: "Включает пространственное поле плотности ветра",
        onChange: () => notifyChange("density.enabled.header"),
        sourceBinding: densityEnabledBinding,
    });
    addConfigDescriptionList({ folder: densityFolder, expanded: false, items: [...WORLD_WIND_DENSITY_INFO] });
    addConfigResetButton({
        folder: densityFolder,
        target: config.density,
        getDefaults: () => getDefaults().density,
        tooltip: "Reset Wind Density",
        onReset: () => notifyReset({ scope: "density" }),
    });
    addBinding(densityFolder, config.density, "seed", WORLD_WIND_CONTROL_LIMITS.density.seed, "density.seed");
    addBinding(densityFolder, config.density, "scale", WORLD_WIND_CONTROL_LIMITS.density.scale, "density.scale");
    addBinding(densityFolder, config.density, "vertical_scale", WORLD_WIND_CONTROL_LIMITS.density.vertical_scale, "density.vertical_scale");
    addBinding(densityFolder, config.density, "speed", WORLD_WIND_CONTROL_LIMITS.density.speed, "density.speed");
    addBinding(densityFolder, config.density, "octaves", WORLD_WIND_CONTROL_LIMITS.density.octaves, "density.octaves");
    addBinding(densityFolder, config.density, "coverage", WORLD_WIND_CONTROL_LIMITS.density.coverage, "density.coverage");
    addBinding(densityFolder, config.density, "softness", WORLD_WIND_CONTROL_LIMITS.density.softness, "density.softness");
    addBinding(densityFolder, config.density, "influence", WORLD_WIND_CONTROL_LIMITS.density.influence, "density.influence");
    addBinding(densityFolder, config.density, "floor", WORLD_WIND_CONTROL_LIMITS.density.floor, "density.floor");
    const externalModeBinding = addBinding(
        densityFolder,
        config.density,
        "external_mode",
        { options: WORLD_WIND_DENSITY_MODE_OPTIONS },
        "density.external_mode",
    );
    const externalMixBinding = addBinding(
        densityFolder,
        config.density,
        "external_mix",
        WORLD_WIND_CONTROL_LIMITS.density.external_mix,
        "density.external_mix",
    );
    const externalSurfaceFullHeightBinding = addBinding(
        densityFolder,
        config.density,
        "external_surface_full_height",
        WORLD_WIND_CONTROL_LIMITS.density.external_surface_full_height,
        "density.external_surface_full_height",
    );
    const externalSurfaceFadeHeightBinding = addBinding(
        densityFolder,
        config.density,
        "external_surface_fade_height",
        WORLD_WIND_CONTROL_LIMITS.density.external_surface_fade_height,
        "density.external_surface_fade_height",
    );

    const verticalProfilesFolder = folder.addFolder({
        title: WORLD_WIND_GUI.verticalProfiles,
        expanded: false,
    });
    decorateTweakpaneFolder(verticalProfilesFolder, "#7dd3fc");
    const verticalProfilesEnabledBinding = addBinding(
        verticalProfilesFolder,
        config.vertical_profiles,
        "enabled",
        { label: "enabled" },
        "vertical_profiles.enabled",
    );
    addConfigEnableBinding({
        folder: verticalProfilesFolder,
        model: config.vertical_profiles,
        key: "enabled",
        tooltip: "Включает вертикальные профили ветра для земли, воздуха и облаков",
        onChange: () => notifyChange("vertical_profiles.enabled.header"),
        sourceBinding: verticalProfilesEnabledBinding,
    });
    addConfigDescriptionList({
        folder: verticalProfilesFolder,
        expanded: false,
        items: [...WORLD_WIND_VERTICAL_PROFILES_INFO],
    });
    addConfigResetButton({
        folder: verticalProfilesFolder,
        target: config.vertical_profiles as unknown as Record<string, any>,
        getDefaults: () => getDefaults().vertical_profiles as unknown as Record<string, any>,
        tooltip: "Reset Ground / Air / Cloud profiles",
        onReset: () => notifyReset({ scope: "vertical_profiles" }),
    });
    const verticalProfileBindings: BindingHandle[] = [];
    verticalProfileBindings.push(
        addBinding(
            verticalProfilesFolder,
            config.vertical_profiles,
            "surface_full_height",
            WORLD_WIND_CONTROL_LIMITS.vertical_profiles.surface_full_height,
            "vertical_profiles.surface_full_height",
        ),
        addBinding(
            verticalProfilesFolder,
            config.vertical_profiles,
            "surface_fade_height",
            WORLD_WIND_CONTROL_LIMITS.vertical_profiles.surface_fade_height,
            "vertical_profiles.surface_fade_height",
        ),
        addBinding(
            verticalProfilesFolder,
            config.vertical_profiles,
            "cloud_fade_height",
            WORLD_WIND_CONTROL_LIMITS.vertical_profiles.cloud_fade_height,
            "vertical_profiles.cloud_fade_height",
        ),
    );

    const addVerticalProfile = (
        id: "surface" | "air" | "cloud",
        title: string,
        accent: string,
    ) => {
        const profileFolder = verticalProfilesFolder.addFolder({ title, expanded: false });
        decorateTweakpaneFolder(profileFolder, accent);
        const profile = config.vertical_profiles[id] as unknown as Record<string, any>;
        addConfigDescriptionList({
            folder: profileFolder,
            expanded: false,
            items: [...WORLD_WIND_VERTICAL_PROFILE_INFO],
        });
        addConfigResetButton({
            folder: profileFolder,
            target: profile,
            getDefaults: () => getDefaults().vertical_profiles[id] as unknown as Record<string, any>,
            tooltip: `Reset ${title} wind profile`,
            onReset: () => notifyReset({ scope: "vertical_profiles" }),
        });
        const speed = addBinding(
            profileFolder,
            profile,
            "speed_multiplier",
            WORLD_WIND_CONTROL_LIMITS.vertical_profiles.speed_multiplier,
            `vertical_profiles.${id}.speed_multiplier`,
        );
        verticalProfileBindings.push(
            speed,
            addBinding(
                profileFolder,
                profile,
                "direction_offset_deg",
                WORLD_WIND_CONTROL_LIMITS.vertical_profiles.direction_offset_deg,
                `vertical_profiles.${id}.direction_offset_deg`,
            ),
            addBinding(
                profileFolder,
                profile,
                "variation_multiplier",
                WORLD_WIND_CONTROL_LIMITS.vertical_profiles.variation_multiplier,
                `vertical_profiles.${id}.variation_multiplier`,
            ),
            addBinding(
                profileFolder,
                profile,
                "vertical_multiplier",
                WORLD_WIND_CONTROL_LIMITS.vertical_profiles.vertical_multiplier,
                `vertical_profiles.${id}.vertical_multiplier`,
            ),
            addBinding(
                profileFolder,
                profile,
                "density_multiplier",
                WORLD_WIND_CONTROL_LIMITS.vertical_profiles.density_multiplier,
                `vertical_profiles.${id}.density_multiplier`,
            ),
        );
        return { folder: profileFolder, speed };
    };
    const surfaceProfileGui = addVerticalProfile(
        "surface",
        WORLD_WIND_GUI.surfaceProfile,
        WORLD_WIND_BRANCH_COLORS.ground,
    );
    const airProfileGui = addVerticalProfile(
        "air",
        WORLD_WIND_GUI.airProfile,
        WORLD_WIND_GUI.accent,
    );
    const cloudProfileGui = addVerticalProfile(
        "cloud",
        WORLD_WIND_GUI.cloudProfile,
        WORLD_WIND_BRANCH_COLORS.sky,
    );

    const consumersFolder = folder.addFolder({ title: WORLD_WIND_GUI.consumers, expanded: true });
    decorateTweakpaneFolder(consumersFolder, WORLD_WIND_GUI.accent);
    addConfigDescriptionList({ folder: consumersFolder, expanded: false, items: [...WORLD_WIND_CONSUMERS_INFO] });
    addConfigResetButton({
        folder: consumersFolder,
        target: config.consumers as unknown as Record<string, any>,
        getDefaults: () => getDefaults().consumers as unknown as Record<string, any>,
        tooltip: "Reset scene wind consumers",
        onReset: () => notifyReset({ scope: "consumers" }),
    });
    const tabs = consumersFolder.addTab({
        pages: WORLD_WIND_BRANCH_TABS.map((branch) => ({ title: branch.title })),
    });
    const pages = {} as WorldWindGuiHandle["pages"];
    WORLD_WIND_BRANCH_TABS.forEach((branch, index) => {
        pages[branch.id] = tabs.pages[index];
    });
    decorateBranchTabs(tabs);

    const addConsumerBindings = (
        host: FolderApi | TabPageApi,
        id: WorldWindConsumerId,
    ) => {
        const consumer = config.consumers[id];
        const mode = addBinding(
            host,
            consumer as unknown as Record<string, any>,
            "mode",
            { options: id === "particles" ? PARTICLE_CONSUMER_MODE_OPTIONS : WORLD_WIND_CONSUMER_MODE_OPTIONS },
            `consumers.${id}.mode`,
        );
        const mix = addBinding(host, consumer as unknown as Record<string, any>, "mix", WORLD_WIND_CONTROL_LIMITS.consumer.mix, `consumers.${id}.mix`);
        const response = addBinding(host, consumer as unknown as Record<string, any>, "response", WORLD_WIND_CONTROL_LIMITS.consumer.response, `consumers.${id}.response`);
        const gustResponse = addBinding(host, consumer as unknown as Record<string, any>, "gust_response", WORLD_WIND_CONTROL_LIMITS.consumer.gust_response, `consumers.${id}.gust_response`);
        const noiseResponse = addBinding(host, consumer as unknown as Record<string, any>, "noise_response", WORLD_WIND_CONTROL_LIMITS.consumer.noise_response, `consumers.${id}.noise_response`);
        const densityResponse = addBinding(host, consumer as unknown as Record<string, any>, "density_response", WORLD_WIND_CONTROL_LIMITS.consumer.density_response, `consumers.${id}.density_response`);
        const verticalResponse = addBinding(host, consumer as unknown as Record<string, any>, "vertical_response", WORLD_WIND_CONTROL_LIMITS.consumer.vertical_response, `consumers.${id}.vertical_response`);
        consumerHandles[id] = {
            mix,
            worldResponses: [response, gustResponse, noiseResponse, densityResponse, verticalResponse],
        };
        if (id === "trees") {
            mode.disabled = true;
            mix.disabled = true;
            consumerHandles[id].worldResponses.forEach((binding) => { binding.disabled = true; });
        }
        return mode;
    };

    const createFlatConsumerSection = (
        id: WorldWindConsumerId,
        page: TabPageApi,
        accent: string,
    ) => {
        const consumer = config.consumers[id];
        const section = addConfigSectionBlade({
            folder: page as unknown as FolderApi,
            title: CONSUMER_TITLES[id],
            accent,
            tooltip: id === "trees" ? "Reserved: tree runtime adapter is not connected yet" : undefined,
            info: { items: [...WORLD_WIND_CONSUMERS_INFO], expanded: false },
            reset: {
                target: consumer as unknown as Record<string, any>,
                getDefaults: () => getDefaults().consumers[id] as unknown as Record<string, any>,
                tooltip: `Reset ${CONSUMER_TITLES[id]}`,
                onReset: () => notifyReset({ scope: "consumer", consumer: id }),
            },
        });
        consumerFolders[id] = createSectionNavigationTarget(section.api as { element?: HTMLElement });
        const mode = addConsumerBindings(page, id);
        registerTarget(CONSUMER_TARGETS[id], mode, [...folderAncestors, consumersFolder], [page]);
    };

    const createGroundConsumerFolder = (
        id: WorldWindConsumerId,
        page: TabPageApi,
        accent: string,
    ) => {
        const consumer = config.consumers[id];
        const consumerFolder = page.addFolder({ title: CONSUMER_TITLES[id], expanded: true });
        consumerFolders[id] = consumerFolder;
        decorateTweakpaneFolder(consumerFolder, accent);
        addConfigDescriptionList({ folder: consumerFolder, expanded: false, items: [...WORLD_WIND_CONSUMERS_INFO] });
        addConfigResetButton({
            folder: consumerFolder,
            target: consumer as unknown as Record<string, any>,
            getDefaults: () => getDefaults().consumers[id] as unknown as Record<string, any>,
            tooltip: `Reset ${CONSUMER_TITLES[id]}`,
            onReset: () => notifyReset({ scope: "consumer", consumer: id }),
        });
        const mode = addConsumerBindings(consumerFolder, id);
        registerTarget(
            CONSUMER_TARGETS[id],
            mode,
            [...folderAncestors, consumersFolder, consumerFolder],
            [page],
        );
    };

    WORLD_WIND_BRANCH_TABS.forEach((branch) => {
        const page = pages[branch.id];
        branch.consumers.forEach((id) => {
            if (branch.id === "ground") createGroundConsumerFolder(id, page, branch.color);
            else createFlatConsumerSection(id, page, branch.color);
        });
    });

    const visualizationFolder = folder.addFolder({ title: WORLD_WIND_GUI.visualization, expanded: true });
    decorateTweakpaneFolder(visualizationFolder, WORLD_WIND_BRANCH_COLORS.particles);
    const visualizationEnabledBinding = addBinding(
        visualizationFolder,
        config.visualization,
        "enabled",
        { label: "enabled" },
        "visualization.enabled",
    );
    addConfigEnableBinding({
        folder: visualizationFolder,
        model: config.visualization,
        key: "enabled",
        tooltip: "Создаёт или освобождает частицы визуализации World Wind",
        onChange: () => notifyChange("visualization.enabled.header"),
        sourceBinding: visualizationEnabledBinding,
    });
    addConfigDescriptionList({ folder: visualizationFolder, expanded: false, items: [...WORLD_WIND_PARTICLE_ROOT_INFO] });
    addConfigResetButton({
        folder: visualizationFolder,
        target: config.visualization,
        getDefaults: () => getDefaults().visualization,
        tooltip: "Reset Wind Particles",
        onReset: () => notifyReset({ scope: "visualization" }),
    });
    const particleChunkFolder = visualizationFolder.addFolder({
        title: "Chunks · Wind",
        expanded: false,
    });
    decorateTweakpaneFolder(particleChunkFolder, WORLD_WIND_BRANCH_COLORS.particles);
    const particleChunkControl = args.buildParticleChunkFolder?.(particleChunkFolder) ?? null;
    const visualizationAnchorBinding = addBinding(
        visualizationFolder,
        config.visualization,
        "anchor",
        { options: WORLD_WIND_PARTICLE_ANCHOR_OPTIONS },
        "visualization.anchor",
    );

    // Kept bound for old saves and stable Quick target IDs, but vectors now live
    // under Debug Views and the legacy selector is not part of the canonical UI.
    const visualizationModeBinding = addBinding(
        visualizationFolder,
        config.visualization,
        "mode",
        { options: WORLD_WIND_VISUALIZATION_MODE_OPTIONS },
        "visualization.mode",
    );
    visualizationModeBinding.hidden = true;
    addConfigSectionBlade({
        folder: visualizationFolder,
        title: WORLD_WIND_GUI.particleRendering,
        accent: WORLD_WIND_BRANCH_COLORS.particles,
        info: { items: [...WORLD_WIND_PARTICLE_RENDERING_INFO], expanded: false },
        reset: {
            target: config.visualization,
            getDefaults: () => {
                const defaults = getDefaults().visualization;
                return {
                    presentation: defaults.presentation,
                    render_style: defaults.render_style,
                    shape: defaults.shape,
                    streak_length: defaults.streak_length,
                };
            },
            tooltip: "Reset Particle Rendering",
            onReset: () => notifyReset({ scope: "visualization" }),
        },
    });
    const visualizationPresentationBinding = addBinding(
        visualizationFolder,
        config.visualization,
        "presentation",
        { options: WORLD_WIND_PARTICLE_PRESENTATION_OPTIONS },
        "visualization.presentation",
    );
    const visualizationRenderStyleBinding = addBinding(
        visualizationFolder,
        config.visualization,
        "render_style",
        { options: WORLD_WIND_PARTICLE_RENDER_STYLE_OPTIONS },
        "visualization.render_style",
    );
    const visualizationShapeBinding = addBinding(visualizationFolder, config.visualization, "shape", { options: WORLD_WIND_PARTICLE_SHAPE_OPTIONS }, "visualization.shape");
    const visualizationLengthBinding = addBinding(visualizationFolder, config.visualization, "streak_length", WORLD_WIND_CONTROL_LIMITS.visualization.streak_length, "visualization.streak_length");

    const particleResponseFolder = visualizationFolder.addFolder({ title: WORLD_WIND_GUI.particleFieldResponse, expanded: false });
    consumerFolders.particles = particleResponseFolder;
    decorateTweakpaneFolder(particleResponseFolder, WORLD_WIND_BRANCH_COLORS.particles);
    addConfigDescriptionList({ folder: particleResponseFolder, expanded: false, items: [...WORLD_WIND_PARTICLE_RESPONSE_INFO] });
    addConfigResetButton({
        folder: particleResponseFolder,
        target: config.consumers.particles as unknown as Record<string, any>,
        getDefaults: () => getDefaults().consumers.particles as unknown as Record<string, any>,
        tooltip: "Reset Particle Field Response",
        onReset: () => notifyReset({ scope: "consumer", consumer: "particles" }),
    });
    const particleModeBinding = addConsumerBindings(particleResponseFolder, "particles");
    registerTarget(
        CONSUMER_TARGETS.particles,
        particleModeBinding,
        [...folderAncestors, visualizationFolder, particleResponseFolder],
    );

    const indicatorFolder = visualizationFolder.addFolder({
        title: WORLD_WIND_GUI.particleIndicators,
        expanded: false,
    });
    decorateTweakpaneFolder(indicatorFolder, "#ffd166");
    addConfigDescriptionList({
        folder: indicatorFolder,
        expanded: false,
        items: [...WORLD_WIND_PARTICLE_INDICATOR_INFO],
    });
    addConfigResetButton({
        folder: indicatorFolder,
        target: config.visualization,
        getDefaults: () => {
            const defaults = getDefaults().visualization;
            return {
                indicator_share: defaults.indicator_share,
                indicator_threshold: defaults.indicator_threshold,
            };
        },
        tooltip: "Reset Hybrid flow indicators",
        onReset: () => notifyReset({ scope: "visualization" }),
    });
    const visualizationIndicatorShareBinding = addBinding(
        indicatorFolder,
        config.visualization,
        "indicator_share",
        WORLD_WIND_CONTROL_LIMITS.visualization.indicator_share,
        "visualization.indicator_share",
    );
    const visualizationIndicatorThresholdBinding = addBinding(
        indicatorFolder,
        config.visualization,
        "indicator_threshold",
        WORLD_WIND_CONTROL_LIMITS.visualization.indicator_threshold,
        "visualization.indicator_threshold",
    );

    const lifecycleFolder = visualizationFolder.addFolder({ title: WORLD_WIND_GUI.particleLifecycle, expanded: false });
    decorateTweakpaneFolder(lifecycleFolder, WORLD_WIND_BRANCH_COLORS.particles);
    addConfigDescriptionList({ folder: lifecycleFolder, expanded: false, items: [...WORLD_WIND_PARTICLE_LIFECYCLE_INFO] });
    addConfigResetButton({
        folder: lifecycleFolder,
        target: config.visualization,
        getDefaults: () => {
            const defaults = getDefaults().visualization;
            return {
                lifetime_min: defaults.lifetime_min,
                lifetime_max: defaults.lifetime_max,
                spawn_spread: defaults.spawn_spread,
                motion_scale: defaults.motion_scale,
            };
        },
        tooltip: "Reset Particle Lifecycle",
        onReset: () => notifyReset({ scope: "visualization" }),
    });
    const visualizationLifetimeMinBinding = addBinding(lifecycleFolder, config.visualization, "lifetime_min", WORLD_WIND_CONTROL_LIMITS.visualization.lifetime_min, "visualization.lifetime_min");
    const visualizationLifetimeMaxBinding = addBinding(lifecycleFolder, config.visualization, "lifetime_max", WORLD_WIND_CONTROL_LIMITS.visualization.lifetime_max, "visualization.lifetime_max");
    const visualizationSpawnSpreadBinding = addBinding(lifecycleFolder, config.visualization, "spawn_spread", WORLD_WIND_CONTROL_LIMITS.visualization.spawn_spread, "visualization.spawn_spread");
    const visualizationMotionScaleBinding = addBinding(lifecycleFolder, config.visualization, "motion_scale", WORLD_WIND_CONTROL_LIMITS.visualization.motion_scale, "visualization.motion_scale");

    const spatialFolder = visualizationFolder.addFolder({ title: WORLD_WIND_GUI.particleSpatial, expanded: false });
    decorateTweakpaneFolder(spatialFolder, WORLD_WIND_BRANCH_COLORS.particles);
    addConfigDescriptionList({ folder: spatialFolder, expanded: false, items: [...WORLD_WIND_PARTICLE_SPATIAL_INFO] });
    const visualizationLayoutModeBinding = addBinding(
        spatialFolder,
        config.visualization,
        "layout_mode",
        { options: WORLD_WIND_LAYOUT_MODE_OPTIONS },
        "visualization.layout_mode",
    );
    addConfigResetButton({
        folder: spatialFolder,
        target: config.visualization,
        getDefaults: () => {
            const defaults = getDefaults().visualization;
            return {
                height_reference: defaults.height_reference,
                window_chunks: defaults.window_chunks,
                vertical_cells: defaults.vertical_cells,
                min_height: defaults.min_height,
                max_height: defaults.max_height,
                edge_fade: defaults.edge_fade,
            };
        },
        tooltip: "Reset Particle Spatial Window",
        onReset: () => notifyReset({ scope: "visualization" }),
    });
    const visualizationHeightReferenceBinding = addBinding(spatialFolder, config.visualization, "height_reference", { options: WORLD_WIND_HEIGHT_REFERENCE_OPTIONS }, "visualization.height_reference");
    const visualizationWindowBinding = addBinding(spatialFolder, config.visualization, "window_chunks", WORLD_WIND_CONTROL_LIMITS.visualization.window_chunks, "visualization.window_chunks");
    const visualizationVerticalCellsBinding = addBinding(
        spatialFolder,
        config.visualization,
        "vertical_cells",
        { ...WORLD_WIND_CONTROL_LIMITS.visualization.vertical_cells, label: "Y Window, cells" },
        "visualization.vertical_cells",
    );
    const visualizationMinHeightBinding = addBinding(spatialFolder, config.visualization, "min_height", WORLD_WIND_CONTROL_LIMITS.visualization.min_height, "visualization.min_height");
    const visualizationMaxHeightBinding = addBinding(spatialFolder, config.visualization, "max_height", WORLD_WIND_CONTROL_LIMITS.visualization.max_height, "visualization.max_height");
    const visualizationEdgeFadeBinding = addBinding(spatialFolder, config.visualization, "edge_fade", WORLD_WIND_CONTROL_LIMITS.visualization.edge_fade, "visualization.edge_fade");
    const legacySpatialBindings = [
        visualizationHeightReferenceBinding,
        visualizationWindowBinding,
        visualizationVerticalCellsBinding,
        visualizationMinHeightBinding,
        visualizationMaxHeightBinding,
        visualizationEdgeFadeBinding,
    ];

    const appearanceBudgetFolder = visualizationFolder.addFolder({ title: WORLD_WIND_GUI.particleAppearanceBudget, expanded: false });
    decorateTweakpaneFolder(appearanceBudgetFolder, WORLD_WIND_BRANCH_COLORS.particles);
    addConfigDescriptionList({ folder: appearanceBudgetFolder, expanded: false, items: [...WORLD_WIND_PARTICLE_APPEARANCE_BUDGET_INFO] });
    addConfigResetButton({
        folder: appearanceBudgetFolder,
        target: config.visualization,
        getDefaults: () => {
            const defaults = getDefaults().visualization;
            return {
                quality: defaults.quality,
                count: defaults.count,
                particles_per_chunk: defaults.particles_per_chunk,
                size_space: defaults.size_space,
                size: defaults.size,
                world_size: defaults.world_size,
                size_variation: defaults.size_variation,
                opacity: defaults.opacity,
                layer_color_mix: defaults.layer_color_mix,
                orb_light: defaults.orb_light,
                orb_rim: defaults.orb_rim,
                orb_emission: defaults.orb_emission,
                density_response: defaults.density_response,
                speed_response: defaults.speed_response,
                color_low: defaults.color_low,
                color_high: defaults.color_high,
            };
        },
        tooltip: "Reset Particle Appearance and Budget",
        onReset: () => notifyReset({ scope: "visualization" }),
    });
    addLabeledSectionBlade({ folder: appearanceBudgetFolder, title: "Budget", accent: WORLD_WIND_BRANCH_COLORS.particles });
    const visualizationQualityBinding = addBinding(appearanceBudgetFolder, config.visualization, "quality", { options: WORLD_WIND_VISUALIZATION_QUALITY_OPTIONS }, "visualization.quality");
    const countBinding = addBinding(appearanceBudgetFolder, config.visualization, "count", WORLD_WIND_CONTROL_LIMITS.visualization.count, "visualization.count");
    const visualizationParticlesPerChunkBinding = addBinding(appearanceBudgetFolder, config.visualization, "particles_per_chunk", WORLD_WIND_CONTROL_LIMITS.visualization.particles_per_chunk, "visualization.particles_per_chunk");
    addLabeledSectionBlade({ folder: appearanceBudgetFolder, title: "Appearance", accent: WORLD_WIND_BRANCH_COLORS.particles });
    const visualizationSizeSpaceBinding = addBinding(appearanceBudgetFolder, config.visualization, "size_space", { options: WORLD_WIND_PARTICLE_SIZE_SPACE_OPTIONS }, "visualization.size_space");
    const visualizationSizeBinding = addBinding(appearanceBudgetFolder, config.visualization, "size", WORLD_WIND_CONTROL_LIMITS.visualization.size, "visualization.size");
    const visualizationWorldSizeBinding = addBinding(appearanceBudgetFolder, config.visualization, "world_size", WORLD_WIND_CONTROL_LIMITS.visualization.world_size, "visualization.world_size");
    const visualizationSizeVariationBinding = addBinding(appearanceBudgetFolder, config.visualization, "size_variation", WORLD_WIND_CONTROL_LIMITS.visualization.size_variation, "visualization.size_variation");
    const visualizationOpacityBinding = addBinding(appearanceBudgetFolder, config.visualization, "opacity", WORLD_WIND_CONTROL_LIMITS.visualization.opacity, "visualization.opacity");
    const visualizationLayerColorMixBinding = addBinding(appearanceBudgetFolder, config.visualization, "layer_color_mix", WORLD_WIND_CONTROL_LIMITS.visualization.layer_color_mix, "visualization.layer_color_mix");
    const visualizationOrbLightBinding = addBinding(appearanceBudgetFolder, config.visualization, "orb_light", WORLD_WIND_CONTROL_LIMITS.visualization.orb_light, "visualization.orb_light");
    const visualizationOrbRimBinding = addBinding(appearanceBudgetFolder, config.visualization, "orb_rim", WORLD_WIND_CONTROL_LIMITS.visualization.orb_rim, "visualization.orb_rim");
    const visualizationOrbEmissionBinding = addBinding(appearanceBudgetFolder, config.visualization, "orb_emission", WORLD_WIND_CONTROL_LIMITS.visualization.orb_emission, "visualization.orb_emission");
    const visualizationColorLowBinding = addBinding(appearanceBudgetFolder, config.visualization, "color_low", { view: "color" }, "visualization.color_low");
    const visualizationColorHighBinding = addBinding(appearanceBudgetFolder, config.visualization, "color_high", { view: "color" }, "visualization.color_high");
    addLabeledSectionBlade({ folder: appearanceBudgetFolder, title: "Field Visibility", accent: WORLD_WIND_BRANCH_COLORS.particles });
    const visualizationDensityBinding = addBinding(appearanceBudgetFolder, config.visualization, "density_response", WORLD_WIND_CONTROL_LIMITS.visualization.density_response, "visualization.density_response");
    addBinding(appearanceBudgetFolder, config.visualization, "speed_response", WORLD_WIND_CONTROL_LIMITS.visualization.speed_response, "visualization.speed_response");

    const regionGridFolder = folder.addFolder({ title: WORLD_WIND_GUI.regionGrid, expanded: true });
    decorateTweakpaneFolder(regionGridFolder, WORLD_WIND_GUI.accent);
    // The owner builder above is the visible canonical projection. This legacy
    // construction stays only as a no-builder fallback for standalone callers;
    // normal WorldWind keeps its old binding identities hidden for compatibility.
    regionGridFolder.hidden = particleChunkControl != null;
    addConfigDescriptionList({
        folder: regionGridFolder,
        expanded: false,
        items: [...WORLD_WIND_REGION_GRID_INFO],
        model: args.regionRuntimeModel,
        monitors: args.regionRuntimeModel ? [...WORLD_WIND_REGION_RUNTIME_MONITORS] : undefined,
        lazyMonitors: true,
    });
    addConfigResetButton({
        folder: regionGridFolder,
        target: config.region_grid as unknown as Record<string, any>,
        getDefaults: () => getDefaults().region_grid as unknown as Record<string, any>,
        tooltip: "Reset Region Grid",
        onReset: () => notifyReset({ scope: "region_grid" }),
    });
    addConfigSectionBlade({
        folder: regionGridFolder,
        title: WORLD_WIND_GUI.regionWorldGrid,
        accent: WORLD_WIND_GUI.accent,
        info: { items: [...WORLD_WIND_WORLD_GRID_INFO], expanded: false },
    });

    const regionFolders = {} as Record<WorldWindRegionId, FolderApi>;
    const regionBoundedBindings = {} as Record<WorldWindRegionId, BindingHandle[]>;
    const regionBindingTargets = {} as Record<WorldWindRegionId, {
        enabled: BindingHandle;
        profile: BindingHandle;
        coverage: BindingHandle;
        centerX: BindingHandle;
        centerZ: BindingHandle;
        sizeX: BindingHandle;
        sizeZ: BindingHandle;
        baseY: BindingHandle;
        height: BindingHandle;
        edgeFade: BindingHandle;
        priority: BindingHandle;
    }>;

    WORLD_WIND_REGION_IDS.forEach((id) => {
        const region = config.region_grid.regions[id];
        const regionFolder = regionGridFolder.addFolder({
            title: REGION_TITLES[id],
            expanded: id === "ground",
        });
        regionFolders[id] = regionFolder;
        decorateTweakpaneFolder(regionFolder, REGION_ACCENTS[id]);
        const enabled = addBinding(
            regionFolder,
            region as unknown as Record<string, any>,
            "enabled",
            { label: "enabled" },
            `region_grid.regions.${id}.enabled`,
        );
        addConfigEnableBinding({
            folder: regionFolder,
            model: region as unknown as Record<string, any>,
            key: "enabled",
            tooltip: `Включает регион ветра «${REGION_TITLES[id]}»`,
            onChange: () => notifyChange(`region_grid.regions.${id}.enabled.header`),
            sourceBinding: enabled,
        });
        addConfigDescriptionList({
            folder: regionFolder,
            expanded: false,
            items: [...WORLD_WIND_REGION_INFO],
        });
        addConfigResetButton({
            folder: regionFolder,
            target: region as unknown as Record<string, any>,
            getDefaults: () => getDefaults().region_grid.regions[id] as unknown as Record<string, any>,
            tooltip: `Reset ${REGION_TITLES[id]}`,
            onReset: () => notifyReset({ scope: "region", region: id }),
        });
        const profile = addBinding(
            regionFolder,
            region as unknown as Record<string, any>,
            "profile",
            { options: WORLD_WIND_REGION_PROFILE_OPTIONS },
            `region_grid.regions.${id}.profile`,
        );
        const coverage = addBinding(
            regionFolder,
            region as unknown as Record<string, any>,
            "coverage",
            { options: WORLD_WIND_REGION_COVERAGE_OPTIONS },
            `region_grid.regions.${id}.coverage`,
        );
        addLabeledSectionBlade({
            folder: regionFolder,
            title: "XZ Placement",
            accent: REGION_ACCENTS[id],
        });
        const centerX = addBinding(
            regionFolder,
            region as unknown as Record<string, any>,
            "center_cell_x",
            WORLD_WIND_CONTROL_LIMITS.region_grid.region.center_cell_x,
            `region_grid.regions.${id}.center_cell_x`,
        );
        const centerZ = addBinding(
            regionFolder,
            region as unknown as Record<string, any>,
            "center_cell_z",
            WORLD_WIND_CONTROL_LIMITS.region_grid.region.center_cell_z,
            `region_grid.regions.${id}.center_cell_z`,
        );
        const sizeX = addBinding(
            regionFolder,
            region as unknown as Record<string, any>,
            "size_cells_x",
            WORLD_WIND_CONTROL_LIMITS.region_grid.region.size_cells_x,
            `region_grid.regions.${id}.size_cells_x`,
        );
        const sizeZ = addBinding(
            regionFolder,
            region as unknown as Record<string, any>,
            "size_cells_z",
            WORLD_WIND_CONTROL_LIMITS.region_grid.region.size_cells_z,
            `region_grid.regions.${id}.size_cells_z`,
        );
        addLabeledSectionBlade({
            folder: regionFolder,
            title: "Vertical Cells & Blend",
            accent: REGION_ACCENTS[id],
        });
        const baseY = addBinding(
            regionFolder,
            region as unknown as Record<string, any>,
            "base_cell_y",
            { ...WORLD_WIND_CONTROL_LIMITS.region_grid.region.base_cell_y, label: "Base Y, cells" },
            `region_grid.regions.${id}.base_cell_y`,
        );
        const height = addBinding(
            regionFolder,
            region as unknown as Record<string, any>,
            "height_cells",
            { ...WORLD_WIND_CONTROL_LIMITS.region_grid.region.height_cells, label: "Height, cells" },
            `region_grid.regions.${id}.height_cells`,
        );
        const edgeFade = addBinding(
            regionFolder,
            region as unknown as Record<string, any>,
            "edge_fade_cells",
            WORLD_WIND_CONTROL_LIMITS.region_grid.region.edge_fade_cells,
            `region_grid.regions.${id}.edge_fade_cells`,
        );
        const priority = addBinding(
            regionFolder,
            region as unknown as Record<string, any>,
            "priority",
            WORLD_WIND_CONTROL_LIMITS.region_grid.region.priority,
            `region_grid.regions.${id}.priority`,
        );
        regionBoundedBindings[id] = [centerX, centerZ, sizeX, sizeZ];
        regionBindingTargets[id] = {
            enabled,
            profile,
            coverage,
            centerX,
            centerZ,
            sizeX,
            sizeZ,
            baseY,
            height,
            edgeFade,
            priority,
        };
    });

    const regionResidencyFolder = regionGridFolder.addFolder({
        title: WORLD_WIND_GUI.regionResidency,
        expanded: true,
    });
    decorateTweakpaneFolder(regionResidencyFolder, WORLD_WIND_REGION_COLORS.midResidency);
    addConfigDescriptionList({
        folder: regionResidencyFolder,
        expanded: false,
        items: [...WORLD_WIND_REGION_RESIDENCY_INFO],
    });
    addConfigResetButton({
        folder: regionResidencyFolder,
        target: config.region_grid.residency as unknown as Record<string, any>,
        getDefaults: () => getDefaults().region_grid.residency as unknown as Record<string, any>,
        tooltip: "Reset Region Grid Residency",
        onReset: () => notifyReset({ scope: "region_grid" }),
    });
    const regionNearBinding = addBinding(
        regionResidencyFolder,
        config.region_grid.residency,
        "near_window",
        WORLD_WIND_CONTROL_LIMITS.region_grid.residency.near_window,
        "region_grid.residency.near_window",
    );
    const regionMidBinding = addBinding(
        regionResidencyFolder,
        config.region_grid.residency,
        "mid_window",
        WORLD_WIND_CONTROL_LIMITS.region_grid.residency.mid_window,
        "region_grid.residency.mid_window",
    );
    const regionFarBinding = addBinding(
        regionResidencyFolder,
        config.region_grid.residency,
        "far_window",
        WORLD_WIND_CONTROL_LIMITS.region_grid.residency.far_window,
        "region_grid.residency.far_window",
    );
    const regionPreloadBinding = addBinding(
        regionResidencyFolder,
        config.region_grid.residency,
        "preload_window",
        WORLD_WIND_CONTROL_LIMITS.region_grid.residency.preload_window,
        "region_grid.residency.preload_window",
    );
    addLabeledSectionBlade({
        folder: regionResidencyFolder,
        title: "Boundary Transitions",
        accent: WORLD_WIND_REGION_COLORS.preload,
    });
    const regionHysteresisBinding = addBinding(
        regionResidencyFolder,
        config.region_grid.residency,
        "hysteresis_cells",
        WORLD_WIND_CONTROL_LIMITS.region_grid.residency.hysteresis_cells,
        "region_grid.residency.hysteresis_cells",
    );
    const regionSweptPreloadBinding = addBinding(
        regionResidencyFolder,
        config.region_grid.residency,
        "swept_preload_max_cells",
        WORLD_WIND_CONTROL_LIMITS.region_grid.residency.swept_preload_max_cells,
        "region_grid.residency.swept_preload_max_cells",
    );

    const regionDebugFolder = regionGridFolder.addFolder({
        title: WORLD_WIND_GUI.regionDebug,
        expanded: true,
    });
    decorateTweakpaneFolder(regionDebugFolder, "#ff7b72");
    addConfigDebugToggle({
        folder: regionDebugFolder,
        model: config.visualization as unknown as Record<string, any>,
        key: "chunk_debug_enabled",
        tooltip: "Region Grid world trace",
        legend: createWorldWindRegionGridLegend(
            config,
            () => notifyChange("region_grid.debug.channel"),
        ),
        onChange: () => notifyChange("visualization.chunk_debug_enabled"),
    });
    addConfigDescriptionList({
        folder: regionDebugFolder,
        expanded: false,
        items: [...WORLD_WIND_REGION_DEBUG_INFO],
    });
    addConfigResetButton({
        folder: regionDebugFolder,
        target: config.region_grid.debug as unknown as Record<string, any>,
        getDefaults: () => getDefaults().region_grid.debug as unknown as Record<string, any>,
        tooltip: "Reset Region Grid Debug Display",
        onReset: () => {
            config.visualization.chunk_debug_enabled = getDefaults()
                .visualization.chunk_debug_enabled;
            notifyReset({ scope: "region_grid" });
        },
    });
    const regionSelectedBinding = addBinding(
        regionDebugFolder,
        config.region_grid.debug,
        "selected_region",
        { options: WORLD_WIND_REGION_OPTIONS },
        "region_grid.debug.selected_region",
    );
    const regionShowAllBinding = addBinding(
        regionDebugFolder,
        config.region_grid.debug,
        "show_all_regions",
        {},
        "region_grid.debug.show_all_regions",
    );
    const regionShowPlannedBinding = addBinding(
        regionDebugFolder,
        config.region_grid.debug,
        "show_planned",
        {},
        "region_grid.debug.show_planned",
    );
    const regionShowFocusCellBinding = addBinding(
        regionDebugFolder,
        config.region_grid.debug,
        "show_focus_cell",
        {},
        "region_grid.debug.show_focus_cell",
    );
    const regionShowResidencyCellsBinding = addBinding(
        regionDebugFolder,
        config.region_grid.debug,
        "show_residency_cells",
        {},
        "region_grid.debug.show_residency_cells",
        () => {
            config.region_grid.debug.show_residency = config.region_grid.debug.show_residency_cells;
        },
    );
    const regionShowOriginBinding = addBinding(
        regionDebugFolder,
        config.region_grid.debug,
        "show_origin",
        {},
        "region_grid.debug.show_origin",
    );
    const regionColorByBinding = addBinding(
        regionDebugFolder,
        config.region_grid.debug,
        "color_by",
        { options: WORLD_WIND_REGION_COLOR_BY_OPTIONS },
        "region_grid.debug.color_by",
    );
    const regionSampleColorByBinding = addBinding(
        regionDebugFolder,
        config.region_grid.debug,
        "sample_color_by",
        { options: WORLD_WIND_REGION_SAMPLE_COLOR_BY_OPTIONS },
        "region_grid.debug.sample_color_by",
    );
    const regionDepthModeBinding = addBinding(
        regionDebugFolder,
        config.region_grid.debug,
        "depth_mode",
        { options: WORLD_WIND_REGION_DEPTH_MODE_OPTIONS },
        "region_grid.debug.depth_mode",
    );

    const debugFolder = folder.addFolder({ title: WORLD_WIND_GUI.debug, expanded: false });
    decorateTweakpaneFolder(debugFolder, "#ff7b72");
    addConfigDescriptionList({ folder: debugFolder, expanded: false, items: [...WORLD_WIND_DEBUG_INFO] });
    addConfigResetButton({
        folder: debugFolder,
        target: config.debug as unknown as Record<string, any>,
        getDefaults: () => getDefaults().debug as unknown as Record<string, any>,
        tooltip: "Reset Debug Views",
        onReset: () => notifyReset({ scope: "debug" }),
    });

    const sampleDomainFolder = debugFolder.addFolder({ title: WORLD_WIND_GUI.debugSampleDomain, expanded: true });
    decorateTweakpaneFolder(sampleDomainFolder, "#ff7b72");
    addConfigDescriptionList({ folder: sampleDomainFolder, expanded: false, items: [...WORLD_WIND_SAMPLE_DOMAIN_INFO] });
    addConfigResetButton({
        folder: sampleDomainFolder,
        target: config.debug as unknown as Record<string, any>,
        getDefaults: () => {
            const defaults = getDefaults().debug;
            return {
                source: defaults.source,
                slice: defaults.slice,
                slice_height: defaults.slice_height,
                map_grid_xz: defaults.map_grid_xz,
            };
        },
        tooltip: "Reset Debug Sample Domain",
        onReset: () => notifyReset({ scope: "debug" }),
    });
    addBinding(sampleDomainFolder, config.debug, "source", { options: WORLD_WIND_DEBUG_SOURCE_OPTIONS }, "debug.source");
    addBinding(sampleDomainFolder, config.debug, "slice", { options: WORLD_WIND_DEBUG_SLICE_OPTIONS }, "debug.slice");
    const debugSliceHeightBinding = addBinding(sampleDomainFolder, config.debug, "slice_height", WORLD_WIND_CONTROL_LIMITS.debug.slice_height, "debug.slice_height");
    const debugMapGridBinding = addBinding(sampleDomainFolder, config.debug, "map_grid_xz", WORLD_WIND_CONTROL_LIMITS.debug.map_grid_xz, "debug.map_grid_xz");

    const sceneDebugFolder = debugFolder.addFolder({ title: WORLD_WIND_GUI.sceneVectors, expanded: false });
    decorateTweakpaneFolder(sceneDebugFolder, "#ff7b72");
    addConfigDebugToggle({
        folder: sceneDebugFolder,
        model: config.debug as unknown as Record<string, any>,
        key: "enabled",
        tooltip: WORLD_WIND_GUI.sceneVectors,
        legend: createWorldWindSceneDebugLegend(config),
        onChange: () => notifyChange("debug.enabled"),
    });
    addConfigDescriptionList({ folder: sceneDebugFolder, expanded: false, items: [...WORLD_WIND_SCENE_DEBUG_INFO] });
    addConfigResetButton({
        folder: sceneDebugFolder,
        target: config.debug as unknown as Record<string, any>,
        getDefaults: () => {
            const defaults = getDefaults().debug;
            return {
                enabled: defaults.enabled,
                scene_scope: defaults.scene_scope,
                scene_grid_xz: defaults.scene_grid_xz,
                scene_grid_y: defaults.scene_grid_y,
                scene_depth_mode: defaults.scene_depth_mode,
                scene_window_chunks: defaults.scene_window_chunks,
                scene_min_height: defaults.scene_min_height,
                scene_max_height: defaults.scene_max_height,
                vector_scale: defaults.vector_scale,
            };
        },
        tooltip: "Reset Scene Vectors",
        onReset: () => notifyReset({ scope: "debug" }),
    });
    const debugSceneScopeBinding = addBinding(sceneDebugFolder, config.debug, "scene_scope", { options: WORLD_WIND_SCENE_SCOPE_OPTIONS }, "debug.scene_scope");
    const debugSceneGridXZBinding = addBinding(sceneDebugFolder, config.debug, "scene_grid_xz", WORLD_WIND_CONTROL_LIMITS.debug.scene_grid_xz, "debug.scene_grid_xz");
    const debugSceneGridYBinding = addBinding(sceneDebugFolder, config.debug, "scene_grid_y", WORLD_WIND_CONTROL_LIMITS.debug.scene_grid_y, "debug.scene_grid_y");
    const debugSceneDepthModeBinding = addBinding(sceneDebugFolder, config.debug, "scene_depth_mode", { options: WORLD_WIND_SCENE_DEPTH_MODE_OPTIONS }, "debug.scene_depth_mode");
    const debugSceneWindowBinding = addBinding(sceneDebugFolder, config.debug, "scene_window_chunks", WORLD_WIND_CONTROL_LIMITS.debug.scene_window_chunks, "debug.scene_window_chunks");
    const debugSceneMinHeightBinding = addBinding(sceneDebugFolder, config.debug, "scene_min_height", WORLD_WIND_CONTROL_LIMITS.debug.scene_min_height, "debug.scene_min_height");
    const debugSceneMaxHeightBinding = addBinding(sceneDebugFolder, config.debug, "scene_max_height", WORLD_WIND_CONTROL_LIMITS.debug.scene_max_height, "debug.scene_max_height");
    const sceneSliceLayoutBindings = [
        debugSceneWindowBinding,
        debugSceneMinHeightBinding,
        debugSceneMaxHeightBinding,
    ];
    addBinding(sceneDebugFolder, config.debug, "vector_scale", WORLD_WIND_CONTROL_LIMITS.debug.vector_scale, "debug.vector_scale");

    const mapDensityFolder = debugFolder.addFolder({ title: WORLD_WIND_GUI.mapDensity, expanded: true });
    decorateTweakpaneFolder(mapDensityFolder, WORLD_WIND_DEBUG_COLORS.density);
    addConfigDebugToggle({
        folder: mapDensityFolder,
        model: config.debug as unknown as Record<string, any>,
        key: "map_density_enabled",
        tooltip: WORLD_WIND_GUI.mapDensity,
        legend: WORLD_WIND_MAP_DENSITY_LEGEND,
        onChange: () => notifyChange("debug.map_density_enabled"),
    });
    addConfigDescriptionList({ folder: mapDensityFolder, expanded: false, items: [...WORLD_WIND_MAP_DENSITY_INFO] });
    addConfigResetButton({
        folder: mapDensityFolder,
        target: config.debug as unknown as Record<string, any>,
        getDefaults: () => {
            const defaults = getDefaults().debug;
            return {
                map_density_enabled: defaults.map_density_enabled,
                density_points: defaults.density_points,
                density_size: defaults.density_size,
                density_opacity: defaults.density_opacity,
                density_jitter: defaults.density_jitter,
            };
        },
        tooltip: "Reset Wind Density Map",
        onReset: () => notifyReset({ scope: "debug" }),
    });
    const densityPointsBinding = addBinding(mapDensityFolder, config.debug, "density_points", WORLD_WIND_CONTROL_LIMITS.debug.density_points, "debug.density_points");
    const densitySizeBinding = addBinding(mapDensityFolder, config.debug, "density_size", WORLD_WIND_CONTROL_LIMITS.debug.density_size, "debug.density_size");
    const densityOpacityBinding = addBinding(mapDensityFolder, config.debug, "density_opacity", WORLD_WIND_CONTROL_LIMITS.debug.density_opacity, "debug.density_opacity");
    addBinding(mapDensityFolder, config.debug, "density_jitter", WORLD_WIND_CONTROL_LIMITS.debug.density_jitter, "debug.density_jitter");

    const mapVectorsFolder = debugFolder.addFolder({ title: WORLD_WIND_GUI.mapVectors, expanded: false });
    decorateTweakpaneFolder(mapVectorsFolder, WORLD_WIND_DEBUG_COLORS.resolved);
    addConfigDebugToggle({
        folder: mapVectorsFolder,
        model: config.debug as unknown as Record<string, any>,
        key: "map_vectors_enabled",
        tooltip: WORLD_WIND_GUI.mapVectors,
        legend: createWorldWindMapVectorLegend(config.debug),
        onChange: () => notifyChange("debug.map_vectors_enabled"),
    });
    addConfigDescriptionList({ folder: mapVectorsFolder, expanded: false, items: [...WORLD_WIND_MAP_VECTORS_INFO] });
    addConfigResetButton({
        folder: mapVectorsFolder,
        target: config.debug as unknown as Record<string, any>,
        getDefaults: () => {
            const defaults = getDefaults().debug;
            return {
                map_vectors_enabled: defaults.map_vectors_enabled,
                map_vector_scale: defaults.map_vector_scale,
                map_flow_enabled: defaults.map_flow_enabled,
                map_flow_speed: defaults.map_flow_speed,
            };
        },
        tooltip: "Reset Wind Vectors Map",
        onReset: () => notifyReset({ scope: "debug" }),
    });
    addBinding(mapVectorsFolder, config.debug, "map_vector_scale", WORLD_WIND_CONTROL_LIMITS.debug.map_vector_scale, "debug.map_vector_scale");
    const mapFlowEnabledBinding = addBinding(mapVectorsFolder, config.debug, "map_flow_enabled", {}, "debug.map_flow_enabled");
    const mapFlowSpeedBinding = addBinding(mapVectorsFolder, config.debug, "map_flow_speed", WORLD_WIND_CONTROL_LIMITS.debug.map_flow_speed, "debug.map_flow_speed");

    const consumerMapsFolder = debugFolder.addFolder({ title: "Resolved Consumer Maps", expanded: false });
    decorateTweakpaneFolder(consumerMapsFolder, "#8dd7a6");
    addConfigDescriptionList({
        folder: consumerMapsFolder,
        expanded: false,
        items: [{
            name: "consumer maps",
            label: "Resolved consumer wind",
            desc: "Показывает итоговый ветер владельца после Local / World / Blend. Trees недоступен, пока renderer не подключит consumer contract.",
        }],
    });
    const mapSurfaceBinding = consumerMapsFolder.addInput(config.debug, "map_surface_enabled", { label: "Surface map" })
        .on("change", () => notifyChange("debug.map_surface_enabled"));
    const mapGrassBinding = consumerMapsFolder.addInput(config.debug, "map_grass_enabled", { label: "Grass map" })
        .on("change", () => notifyChange("debug.map_grass_enabled"));
    const mapCloudBinding = consumerMapsFolder.addInput(config.debug, "map_cloud_enabled", { label: "Cloud map" })
        .on("change", () => notifyChange("debug.map_cloud_enabled"));
    const mapTreesBinding = consumerMapsFolder.addInput(config.debug, "map_trees_enabled", { label: "Trees map" })
        .on("change", () => notifyChange("debug.map_trees_enabled"));
    mapTreesBinding.disabled = true;
    allBindings.push(mapSurfaceBinding, mapGrassBinding, mapCloudBinding, mapTreesBinding);

    syncState = () => {
        const regionLayout = config.visualization.layout_mode === "world_regions_v1";
        spatialFolder.hidden = false;
        legacySpatialBindings.forEach((binding) => {
            binding.hidden = regionLayout;
            binding.disabled = regionLayout;
            binding.element.title = regionLayout
                ? "Migration-only Legacy Slab field. Select Legacy Slab explicitly to inspect or migrate it."
                : "Legacy Slab migration field; it is not part of Region Grid.";
        });
        regionGridFolder.hidden = particleChunkControl != null || !regionLayout;
        WORLD_WIND_REGION_IDS.forEach((id) => {
            const bounded = config.region_grid.regions[id].coverage === "bounded";
            regionBoundedBindings[id].forEach((binding) => {
                binding.disabled = !bounded;
                binding.element.title = bounded
                    ? ""
                    : "Available only when Coverage is Bounded; World Stratum uses the active XZ residency window.";
            });
        });
        externalModeBinding.disabled = false;
        externalMixBinding.disabled = config.density.external_mode === "ignore";
        externalSurfaceFullHeightBinding.disabled = config.density.external_mode === "ignore";
        externalSurfaceFadeHeightBinding.disabled = config.density.external_mode === "ignore";
        countBinding.disabled = config.visualization.quality !== "custom";
        const tracers = config.visualization.presentation === "tracers";
        const hybrid = config.visualization.presentation === "hybrid";
        const litOrbs = config.visualization.render_style === "lit_orbs";
        const screenSize = config.visualization.size_space === "screen";
        visualizationShapeBinding.hidden = !tracers || litOrbs;
        visualizationSizeBinding.hidden = !screenSize;
        visualizationWorldSizeBinding.hidden = screenSize;
        visualizationSizeVariationBinding.hidden = !tracers;
        visualizationLengthBinding.disabled = !hybrid
            && !(tracers && !litOrbs && config.visualization.shape === "streaks");
        visualizationOrbLightBinding.hidden = !litOrbs;
        visualizationOrbRimBinding.hidden = !litOrbs;
        visualizationOrbEmissionBinding.hidden = !litOrbs;
        lifecycleFolder.hidden = !tracers;
        indicatorFolder.hidden = !hybrid;
        mapFlowSpeedBinding.disabled = !config.debug.map_flow_enabled;
        debugSceneScopeBinding.disabled = !regionLayout;
        debugSceneScopeBinding.element.title = regionLayout
            ? ""
            : "Legacy Slab has no Region registry; Scene Vectors use Slice until Region Grid is enabled.";
        const sceneUsesSlice = !regionLayout || config.debug.scene_scope === "slice";
        sceneSliceLayoutBindings.forEach((binding) => {
            binding.disabled = !sceneUsesSlice;
            binding.element.title = sceneUsesSlice
                ? (regionLayout
                    ? ""
                    : "Legacy Slab uses the local Slice window.")
                : "Scene Scope uses canonical Region Grid cells; the local Slice window and height interval are not sampled.";
        });
        verticalProfileBindings.forEach((binding) => {
            binding.disabled = !config.vertical_profiles.enabled;
        });
        debugSliceHeightBinding.disabled = config.debug.slice !== "custom";
        WORLD_WIND_CONSUMER_IDS.forEach((id) => {
            const consumer = config.consumers[id];
            const handles = consumerHandles[id];
            if (id === "trees") return;
            handles.mix.disabled = consumer.mode !== "blend";
            const worldUnavailable = consumer.mode === "off" || consumer.mode === "local";
            handles.worldResponses.forEach((binding) => { binding.disabled = worldUnavailable; });
        });
    };
    refresh = () => {
        allBindings.forEach((binding) => binding.refresh());
        syncState();
        syncConfigDebugToggles();
    };

    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.root, folder, folderAncestors);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.enabled, enabledBinding, folderAncestors);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.base, baseFolder, [...folderAncestors, baseFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.direction, directionBinding, [...folderAncestors, baseFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.speed, speedBinding, [...folderAncestors, baseFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.gustAmount, gustStrengthBinding, [...folderAncestors, gustFolder]);
    registerTarget(
        WORLD_WIND_QUICK_TARGET_IDS.verticalProfiles,
        verticalProfilesFolder,
        [...folderAncestors, verticalProfilesFolder],
    );
    registerTarget(
        WORLD_WIND_QUICK_TARGET_IDS.verticalProfilesEnabled,
        verticalProfilesEnabledBinding,
        [...folderAncestors, verticalProfilesFolder],
    );
    registerTarget(
        WORLD_WIND_QUICK_TARGET_IDS.verticalSurfaceSpeed,
        surfaceProfileGui.speed,
        [...folderAncestors, verticalProfilesFolder, surfaceProfileGui.folder],
    );
    registerTarget(
        WORLD_WIND_QUICK_TARGET_IDS.verticalAirSpeed,
        airProfileGui.speed,
        [...folderAncestors, verticalProfilesFolder, airProfileGui.folder],
    );
    registerTarget(
        WORLD_WIND_QUICK_TARGET_IDS.verticalCloudSpeed,
        cloudProfileGui.speed,
        [...folderAncestors, verticalProfilesFolder, cloudProfileGui.folder],
    );
    registerTarget(
        WORLD_WIND_QUICK_TARGET_IDS.visualizationEnabled,
        visualizationEnabledBinding,
        [...folderAncestors, visualizationFolder],
    );
    registerTarget(
        WORLD_WIND_GUI_TARGETS.visualizationLayoutMode,
        visualizationLayoutModeBinding,
        [...folderAncestors, visualizationFolder, spatialFolder],
    );
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationMode, visualizationModeBinding, [...folderAncestors, visualizationFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationPresentation, visualizationPresentationBinding, [...folderAncestors, visualizationFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationRenderStyle, visualizationRenderStyleBinding, [...folderAncestors, visualizationFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationShape, visualizationShapeBinding, [...folderAncestors, visualizationFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationQuality, visualizationQualityBinding, [...folderAncestors, visualizationFolder, appearanceBudgetFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationCount, countBinding, [...folderAncestors, visualizationFolder, appearanceBudgetFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationParticlesPerChunk, visualizationParticlesPerChunkBinding, [...folderAncestors, visualizationFolder, appearanceBudgetFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationVerticalCells, visualizationVerticalCellsBinding, [...folderAncestors, visualizationFolder, spatialFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationSizeSpace, visualizationSizeSpaceBinding, [...folderAncestors, visualizationFolder, appearanceBudgetFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationSize, visualizationSizeBinding, [...folderAncestors, visualizationFolder, appearanceBudgetFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationWorldSize, visualizationWorldSizeBinding, [...folderAncestors, visualizationFolder, appearanceBudgetFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationSizeVariation, visualizationSizeVariationBinding, [...folderAncestors, visualizationFolder, appearanceBudgetFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationOpacity, visualizationOpacityBinding, [...folderAncestors, visualizationFolder, appearanceBudgetFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationLayerColorMix, visualizationLayerColorMixBinding, [...folderAncestors, visualizationFolder, appearanceBudgetFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationOrbLight, visualizationOrbLightBinding, [...folderAncestors, visualizationFolder, appearanceBudgetFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationOrbRim, visualizationOrbRimBinding, [...folderAncestors, visualizationFolder, appearanceBudgetFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationOrbEmission, visualizationOrbEmissionBinding, [...folderAncestors, visualizationFolder, appearanceBudgetFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationColorLow, visualizationColorLowBinding, [...folderAncestors, visualizationFolder, appearanceBudgetFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationColorHigh, visualizationColorHighBinding, [...folderAncestors, visualizationFolder, appearanceBudgetFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationLength, visualizationLengthBinding, [...folderAncestors, visualizationFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationLifetimeMin, visualizationLifetimeMinBinding, [...folderAncestors, visualizationFolder, lifecycleFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationLifetimeMax, visualizationLifetimeMaxBinding, [...folderAncestors, visualizationFolder, lifecycleFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationSpawnSpread, visualizationSpawnSpreadBinding, [...folderAncestors, visualizationFolder, lifecycleFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationMotionScale, visualizationMotionScaleBinding, [...folderAncestors, visualizationFolder, lifecycleFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationAnchor, visualizationAnchorBinding, [...folderAncestors, visualizationFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationHeightReference, visualizationHeightReferenceBinding, [...folderAncestors, visualizationFolder, spatialFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationWindow, visualizationWindowBinding, [...folderAncestors, visualizationFolder, spatialFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationMinHeight, visualizationMinHeightBinding, [...folderAncestors, visualizationFolder, spatialFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationMaxHeight, visualizationMaxHeightBinding, [...folderAncestors, visualizationFolder, spatialFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.visualizationEdgeFade, visualizationEdgeFadeBinding, [...folderAncestors, visualizationFolder, spatialFolder]);
    registerTarget(
        WORLD_WIND_QUICK_TARGET_IDS.visualizationDensity,
        visualizationDensityBinding,
        [...folderAncestors, visualizationFolder, appearanceBudgetFolder],
    );
    registerTarget(
        WORLD_WIND_QUICK_TARGET_IDS.visualizationIndicatorShare,
        visualizationIndicatorShareBinding,
        [...folderAncestors, visualizationFolder, indicatorFolder],
    );
    registerTarget(
        WORLD_WIND_QUICK_TARGET_IDS.visualizationIndicatorThreshold,
        visualizationIndicatorThresholdBinding,
        [...folderAncestors, visualizationFolder, indicatorFolder],
    );
    const particleChunkAncestors = [...folderAncestors, visualizationFolder, particleChunkFolder];
    const registerParticleChunkField = (
        targetId: WorldWindQuickTargetId,
        fieldId: string,
        fallbackTarget: { element: HTMLElement },
        fallbackAncestors: FolderApi[],
    ) => {
        const mounted = particleChunkControl?.getMountedFieldTarget(fieldId, particleChunkFolder);
        if (mounted) {
            registerTarget(
                targetId,
                mounted.binding,
                [...particleChunkAncestors, ...mounted.ancestors],
            );
            return;
        }
        registerTarget(targetId, fallbackTarget, fallbackAncestors);
    };
    const legacyRegionGridAncestors = [...folderAncestors, regionGridFolder];
    const legacyResidencyAncestors = [...legacyRegionGridAncestors, regionResidencyFolder];
    const legacyDebugAncestors = [...legacyRegionGridAncestors, regionDebugFolder];
    registerTarget(
        WORLD_WIND_GUI_TARGETS.regionGrid,
        particleChunkControl ? particleChunkFolder : regionGridFolder,
        particleChunkControl ? particleChunkAncestors : legacyRegionGridAncestors,
    );
    registerTarget(
        WORLD_WIND_GUI_TARGETS.regionResidency,
        particleChunkControl ? particleChunkFolder : regionResidencyFolder,
        particleChunkControl ? particleChunkAncestors : legacyResidencyAncestors,
    );
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionResidencyNear, "window:near", regionNearBinding, legacyResidencyAncestors);
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionResidencyMid, "window:mid", regionMidBinding, legacyResidencyAncestors);
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionResidencyFar, "window:far", regionFarBinding, legacyResidencyAncestors);
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionResidencyPreload, "window:preload", regionPreloadBinding, legacyResidencyAncestors);
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionResidencyHysteresis, "hysteresis_cells", regionHysteresisBinding, legacyResidencyAncestors);
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionResidencySweptPreload, "swept_preload_max_cells", regionSweptPreloadBinding, legacyResidencyAncestors);
    registerTarget(
        WORLD_WIND_GUI_TARGETS.regionDebug,
        particleChunkControl ? particleChunkFolder : regionDebugFolder,
        particleChunkControl ? particleChunkAncestors : legacyDebugAncestors,
    );
    registerTarget(
        WORLD_WIND_GUI_TARGETS.regionDebugEnabled,
        particleChunkControl ? particleChunkFolder : regionDebugFolder,
        particleChunkControl ? particleChunkAncestors : legacyDebugAncestors,
    );
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionDebugSelected, "selected_region", regionSelectedBinding, legacyDebugAncestors);
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionDebugShowAll, "show_all_regions", regionShowAllBinding, legacyDebugAncestors);
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionDebugShowPlanned, "show_planned", regionShowPlannedBinding, legacyDebugAncestors);
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionDebugShowFocusCell, "show_focus_cell", regionShowFocusCellBinding, legacyDebugAncestors);
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionDebugShowResidencyCells, "show_residency_cells", regionShowResidencyCellsBinding, legacyDebugAncestors);
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionDebugShowResidency, "show_residency_cells", regionShowResidencyCellsBinding, legacyDebugAncestors);
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionDebugShowOrigin, "show_origin", regionShowOriginBinding, legacyDebugAncestors);
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionDebugColorBy, "color_by", regionColorByBinding, legacyDebugAncestors);
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionDebugSampleColorBy, "sample_color_by", regionSampleColorByBinding, legacyDebugAncestors);
    registerParticleChunkField(WORLD_WIND_GUI_TARGETS.regionDebugDepthMode, "depth_mode", regionDepthModeBinding, legacyDebugAncestors);
    WORLD_WIND_REGION_IDS.forEach((id) => {
        const targets = REGION_TARGETS[id];
        const bindings = regionBindingTargets[id];
        const regionFolder = regionFolders[id];
        const ancestors = [...folderAncestors, regionGridFolder, regionFolder];
        const prefix = id;
        const folderTarget = particleChunkControl?.getMountedFieldTarget(`${prefix}_enabled`, particleChunkFolder);
        registerTarget(
            targets.folder,
            folderTarget?.binding ?? regionFolder,
            folderTarget ? [...particleChunkAncestors, ...folderTarget.ancestors] : ancestors,
        );
        registerParticleChunkField(targets.enabled, `${prefix}_enabled`, bindings.enabled, ancestors);
        registerParticleChunkField(targets.profile, `${prefix}_profile`, bindings.profile, ancestors);
        registerParticleChunkField(targets.coverage, `${prefix}_coverage`, bindings.coverage, ancestors);
        registerParticleChunkField(targets.centerX, `${prefix}_center_x`, bindings.centerX, ancestors);
        registerParticleChunkField(targets.centerZ, `${prefix}_center_z`, bindings.centerZ, ancestors);
        registerParticleChunkField(targets.sizeX, `${prefix}_size_x`, bindings.sizeX, ancestors);
        registerParticleChunkField(targets.sizeZ, `${prefix}_size_z`, bindings.sizeZ, ancestors);
        registerParticleChunkField(targets.baseY, `${prefix}_base_y`, bindings.baseY, ancestors);
        registerParticleChunkField(targets.height, `${prefix}_height`, bindings.height, ancestors);
        registerParticleChunkField(targets.edgeFade, `${prefix}_edge_fade`, bindings.edgeFade, ancestors);
        registerParticleChunkField(targets.priority, `${prefix}_priority`, bindings.priority, ancestors);
    });
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugScene, sceneDebugFolder, [...folderAncestors, debugFolder, sceneDebugFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugSceneGridXZ, debugSceneGridXZBinding, [...folderAncestors, debugFolder, sceneDebugFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugSceneGridY, debugSceneGridYBinding, [...folderAncestors, debugFolder, sceneDebugFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugSceneScope, debugSceneScopeBinding, [...folderAncestors, debugFolder, sceneDebugFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugSceneDepthMode, debugSceneDepthModeBinding, [...folderAncestors, debugFolder, sceneDebugFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugSceneWindow, debugSceneWindowBinding, [...folderAncestors, debugFolder, sceneDebugFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugSceneMinHeight, debugSceneMinHeightBinding, [...folderAncestors, debugFolder, sceneDebugFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugSceneMaxHeight, debugSceneMaxHeightBinding, [...folderAncestors, debugFolder, sceneDebugFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugMapGridXZ, debugMapGridBinding, [...folderAncestors, debugFolder, sampleDomainFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugMapDensity, mapDensityFolder, [...folderAncestors, debugFolder, mapDensityFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugMapVectors, mapVectorsFolder, [...folderAncestors, debugFolder, mapVectorsFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugMapFlowEnabled, mapFlowEnabledBinding, [...folderAncestors, debugFolder, mapVectorsFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugMapFlowSpeed, mapFlowSpeedBinding, [...folderAncestors, debugFolder, mapVectorsFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugMapSurface, mapSurfaceBinding, [...folderAncestors, debugFolder, consumerMapsFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugMapGrass, mapGrassBinding, [...folderAncestors, debugFolder, consumerMapsFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugMapCloud, mapCloudBinding, [...folderAncestors, debugFolder, consumerMapsFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugMapTrees, mapTreesBinding, [...folderAncestors, debugFolder, consumerMapsFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugMapDensityPoints, densityPointsBinding, [...folderAncestors, debugFolder, mapDensityFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugMapDensitySize, densitySizeBinding, [...folderAncestors, debugFolder, mapDensityFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.debugMapDensityOpacity, densityOpacityBinding, [...folderAncestors, debugFolder, mapDensityFolder]);
    refresh();

    return {
        folder,
        baseFolder,
        consumersFolder,
        particlesFolder: visualizationFolder,
        particleChunkFolder,
        regionGridFolder,
        debugViewsFolder: debugFolder,
        tabs,
        pages,
        consumerFolders,
        refresh,
        dispose: () => {
            targetDisposers.splice(0).forEach((dispose) => dispose());
        },
    };
}
