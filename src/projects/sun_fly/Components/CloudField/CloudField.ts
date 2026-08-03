import {
    Color,
    CylinderGeometry,
    DoubleSide,
    Group,
    MathUtils,
    Mesh,
    MeshBasicMaterial,
    Vector3,
} from "three";
import { FolderApi } from "tweakpane";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableBinding,
    addConfigResetButton,
    addLabeledSectionBlade,
    addTweakpaneCanonicalFolderToggle,
    addTweakpaneTextRow,
    decorateTweakpaneFolder,
    registerTweakpaneProjectSaveOwner,
    type TweakpaneTextRowControl,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "@soulmine/tp-menu/tweakpane/TweakpaneSectionTools";
import options from "../../options";
import type { MorphMeshEnvironmentConfig } from "../MorphMesh/MorphMeshEnvironmentConfig";
import { shouldRenderCloudFieldUpperLayer } from "./CloudFieldCameraDemand";
import {
    CloudFieldChunkRepresentationAdapter,
    type CloudFieldChunkRepresentationSnapshot,
} from "./CloudFieldChunkRepresentation";
import { SUN_FLY_STORAGE_KEYS } from "../../RuntimeConfig/SunFlyStorageKeys";
import {
    resolveCloudFieldWorldContext,
    type CloudFieldWorldContext,
    type CloudFieldWorldInput,
} from "./CloudFieldWorldContext";
import {
    CLOUD_FIELD_SCREEN_FAR_CHUNKS_MAX,
    CLOUD_FIELD_SCREEN_WINDOW_MAX,
    CLOUD_FIELD_SCREEN_QUALITY_STEPS,
    applyCloudFieldVolumeGeometry,
    captureCloudFieldVolumeGeometry,
    CloudFieldConfig,
    createCloudFieldAppearanceConfig,
    createCloudFieldConfig,
    createCloudFieldIslandCloudsConfig,
    createCloudFieldSkyPathDebugConfig,
    createCloudFieldVolumeAppearanceConfig,
    normalizeCloudFieldAppearanceConfigInPlace,
    normalizeCloudFieldConfig,
    normalizeCloudFieldVolumeAppearanceConfigInPlace,
    resolveCloudFieldVerticalBounds,
    type CloudFieldAppearanceConfig,
    type CloudFieldVolumeAppearanceConfig,
    type CloudFieldVerticalBounds,
} from "./CloudFieldConfig";
import { createCloudFieldStateConfig } from "./CloudFieldStateConfig";
import type { WorldLayerSnapshotProvider } from "../WorldField/WorldLayerSnapshot";
import { CloudFieldWorldLayerAdapter } from "./CloudFieldWorldLayerAdapter";
import {
    CloudFieldSkyConfig,
    CloudFieldSkyTimeState,
    createCloudFieldSkyConfig,
    createCloudFieldSkyTimeConfig,
} from "./CloudFieldSkyTimeState";
import {
    CLOUD_FIELD_BOUNDS_DEBUG_COLORS,
    CLOUD_FIELD_BOUNDS_DEBUG_LEGEND,
    CLOUD_FIELD_APPEARANCE_ROOT_INFO,
    CLOUD_FIELD_APPEARANCE_INFO,
    CLOUD_FIELD_DAY_SKY_COLORS_INFO,
    CLOUD_FIELD_ISLAND_CLOUDS_INFO,
    CLOUD_FIELD_ISLAND_DISTRIBUTION_INFO,
    CLOUD_FIELD_ISLAND_SHAPE_INFO,
    CLOUD_FIELD_ISLAND_MONITORS,
    CLOUD_FIELD_INTERVALS_INFO,
    CLOUD_FIELD_REPRESENTATION_INFO,
    CLOUD_FIELD_GUI,
    CLOUD_FIELD_LIGHT_INFO,
    CLOUD_FIELD_NIGHT_SKY_COLORS_INFO,
    CLOUD_FIELD_PRESET_INFO,
    CLOUD_FIELD_VOLUME_GEOMETRY_CONTROLS,
    CLOUD_FIELD_RENDER_BUDGET_INFO,
    CLOUD_FIELD_ROOT_INFO,
    CLOUD_FIELD_SCREEN_MONITORS,
    CLOUD_FIELD_SHAPE_INFO,
    CLOUD_FIELD_SKY_DAY_INFO,
    CLOUD_FIELD_SKY_NIGHT_INFO,
    CLOUD_FIELD_SKY_SUN_INFO,
    CLOUD_FIELD_SKY_TRANSITION_INFO,
    CLOUD_FIELD_SKY_PATH_INFO,
    CLOUD_FIELD_SKY_PATH_DEBUG_INFO,
    CLOUD_FIELD_SKY_TIME_INFO,
    CLOUD_FIELD_SKY_TIME_MONITORS,
    CLOUD_FIELD_SUN_COLORS_INFO,
    CLOUD_FIELD_AURORA_INFO,
    CLOUD_FIELD_STATE_INFO,
    CLOUD_FIELD_STATE_ISLAND_FLOW_INFO,
    CLOUD_FIELD_STATE_ISLAND_FLOW_MONITORS,
    CLOUD_FIELD_STATE_MONITORS,
    CLOUD_FIELD_STATE_PRESET_INFO,
    CLOUD_FIELD_VOLUME_APPEARANCE_CONTROLS,
    CLOUD_FIELD_VOLUME_APPEARANCE_INFO,
    CLOUD_FIELD_VOLUME_DAY_PALETTE_INFO,
    CLOUD_FIELD_VOLUME_NIGHT_PALETTE_INFO,
    CLOUD_FIELD_VOLUME_UNDERSIDE_INFO,
} from "./CloudFieldGuiMeta";
import {
    CLOUD_FIELD_SOLAR_PATH_DEBUG_LEGEND,
    CloudFieldSolarPathDebug,
} from "./CloudFieldSolarPathDebug";
import {
    registerSunFlyQuickControlTarget,
    SUNFLY_QUICK_CONTROL_TARGETS,
} from "../QuickControls/SunFlyQuickControlNavigation";

export const CLOUD_FIELD_CONFIG_KEY = SUN_FLY_STORAGE_KEYS.cloudField;
const CONFIG_KEY = CLOUD_FIELD_CONFIG_KEY;
const CLOUD_SCREEN_MAIN_RESET_KEYS: (keyof CloudFieldConfig)[] = [
    "enabled",
    "screen_enabled",
    "screen_clouds_enabled",
    "screen_mode",
    "screen_quality",
    "screen_steps",
    "screen_scale",
    "screen_far_chunks",
    "altitude",
    "height",
    "screen_ground_clearance",
    "chunk_window",
    "center_chunk_window",
    "coverage",
    "screen_open_sky",
    "screen_opacity",
    "screen_wind",
    "screen_wind_dir",
    "screen_exposure",
];
const CLOUD_SCREEN_SHAPE_RESET_KEYS: (keyof CloudFieldConfig)[] = [
    "screen_height_softness",
    "frequency",
    "screen_detail",
    "screen_density_model",
];
const CLOUD_SCREEN_APPEARANCE_RESET_KEYS: (keyof CloudFieldConfig)[] = [
    "altitude",
    "height",
    "coverage",
    "screen_open_sky",
    "screen_opacity",
    "screen_wind",
    "screen_wind_dir",
    "screen_exposure",
    "screen_fog",
];
const CLOUD_RENDER_BUDGET_RESET_KEYS: (keyof CloudFieldConfig)[] = [
    "screen_quality",
    "screen_steps",
    "screen_scale",
    "center_chunk_window",
    "screen_lod_chunks",
    "screen_far_chunks",
    "chunk_window",
    "edge_fade_chunks",
];
const CLOUD_INTERVAL_SPATIAL_RESET_KEYS: (keyof CloudFieldConfig)[] = [
    "center_chunk_window",
    "screen_lod_chunks",
    "screen_far_chunks",
    "chunk_window",
    "edge_fade_chunks",
];
const CLOUD_SCREEN_LIGHT_RESET_KEYS: (keyof CloudFieldConfig)[] = [
    "screen_mood",
    "screen_light",
    "screen_shadow",
    "screen_depth_bias",
    "screen_dither_strength",
    "screen_sun_glow",
    "screen_sun_flare",
];

export type CloudFieldVolumeAppearanceQuickPatch = Partial<
    Omit<CloudFieldVolumeAppearanceConfig, "experimental" | "stable">
>;

export type CloudFieldAppearanceQuickPatch = Partial<
    Omit<CloudFieldAppearanceConfig, "day" | "night">
> & {
    day?: Partial<CloudFieldAppearanceConfig["day"]>;
    night?: Partial<CloudFieldAppearanceConfig["night"]>;
};

function pickCloudFieldDefaults(keys: (keyof CloudFieldConfig)[]) {
    const defaults = createCloudFieldConfig();
    const out: Partial<CloudFieldConfig> = {};
    keys.forEach((key) => {
        (out as any)[key] = defaults[key];
    });
    return out as Record<string, any>;
}

/** Read-only срез screen-pass runtime для snapshot-адаптера карты/чанков. */
export type CloudFieldScreenRuntimeSnapshot = {
    readonly screen_pass_enabled: boolean;
    readonly island_requested: boolean;
    readonly island_mask_ready: boolean;
    readonly island_available: boolean;
    readonly island_active: boolean;
    readonly upper_camera_visible: boolean;
    readonly island_camera_visible: boolean;
    readonly cloud_march_culled: boolean;
};

type CloudScreenRuntimeState = {
    enabled: boolean;
    mode: string;
    scale: number;
    steps: number;
    renderWidth: number;
    renderHeight: number;
    depthOk: boolean;
    cloudMs: number;
    stateEnabled?: boolean;
    stateResolution?: number;
    stateWorldSize?: number;
    stateUpdates?: number;
    stateUpdateMs?: number;
    stateMemoryKiB?: number;
    stateObstacleCount?: number;
    islandRequested?: boolean;
    islandMaskAvailable?: boolean;
    islandDepthCapSafe?: boolean;
    islandAvailable?: boolean;
    islandActive?: boolean;
    upperCameraVisible?: boolean;
    islandCameraVisible?: boolean;
    cloudMarchCulled?: boolean;
};

export type CloudFieldSkyTimeHourDraftHandler = (draftHour: number) => boolean;

export class CloudField extends Group {
    private readonly _disposeQuickControlTargets: Array<() => void> = [];
    private readonly _configListeners = new Set<() => void>();
    static guiFolder: FolderApi | null = null;

    readonly worldField: CloudFieldWorldContext;
    config: CloudFieldConfig;

    private readonly _rootShift = new Vector3();
    private _folder: FolderApi | null = null;
    private _skyTimeGuiFolder: FolderApi | null = null;
    private _skyGuiFolder: FolderApi | null = null;
    private _nightSkyGuiFolder: FolderApi | null = null;
    private _intervalRepresentationFolder: FolderApi | null = null;
    private readonly _intervalPanelTextRows: TweakpaneTextRowControl[] = [];
    private _intervalRepresentationSnapshot: Readonly<CloudFieldChunkRepresentationSnapshot> | null = null;
    private _skyTimeHourDraftHandler: CloudFieldSkyTimeHourDraftHandler | null = null;
    private readonly _worldGuiItems: any[] = [];
    private readonly _legacyStarGuiItems: any[] = [];
    private _externalStarsActive = false;
    private _boundsDebugRoot: Group | null = null;
    private _boundsDebugGeometry: CylinderGeometry | null = null;
    private _farBoundsDebug: Group | null = null;
    private _lodBoundsDebug: Group | null = null;
    private readonly _debugCameraWorld = new Vector3();
    private readonly _debugVerticalBounds: CloudFieldVerticalBounds = {
        bottom: 0,
        top: 0,
        center: 0,
        halfHeight: 0,
    };
    private readonly _skyTimeState = new CloudFieldSkyTimeState();
    private _morphWindBackup: { speed: number; direction: number } | null = null;
    private readonly _sunRuntimeColor = new Color();
    private readonly _sunTwilightColor = new Color();
    private readonly _sunRuntimeDirection = new Vector3();
    private readonly _sunRuntime = {
        direction: this._sunRuntimeDirection,
        color: this._sunRuntimeColor,
        intensity: 0,
        hour: 12,
        dayFactor: 1,
        elevation: 16,
        azimuth: 122,
    };
    private _solarPathDebug: CloudFieldSolarPathDebug | null = null;
    private readonly _solarPathDebugCenter = new Vector3();
    private readonly _solarPathDebugDirection = new Vector3();
    private readonly _solarPathDebugRuntime = {
        direction: this._solarPathDebugDirection,
        hour: 12,
    };
    private _volumeExperimentRuntimeEnabled = false;
    private _stateObstacleApplyTimer: ReturnType<typeof setTimeout> | null = null;

    private readonly _runtime = {
        screen_pass_enabled: false,
        screen_mode: "source_world",
        screen_scale: 0.5,
        screen_steps: 72,
        screen_render_w: 0,
        screen_render_h: 0,
        screen_depth_ok: false,
        screen_cloud_ms: 0,
        state_enabled: false,
        state_resolution: 0,
        state_world_size: 0,
        state_updates: 0,
        state_update_ms: 0,
        state_memory_kib: 0,
        state_obstacles: 0,
        island_requested: false,
        island_mask_ready: false,
        island_depth_safe: false,
        island_available: false,
        island_active: false,
        upper_camera_visible: true,
        island_camera_visible: false,
        cloud_march_culled: false,
    };

    /** Read-only Representation-дескриптор (generic `WorldField/ChunkRepresentation`). */
    readonly chunkRepresentationProvider = new CloudFieldChunkRepresentationAdapter({
        isEnabled: () => this.config.enabled === true,
        isScreenEnabled: () => this.config.screen_enabled === true,
        isCloudMarchEnabled: () => this.config.screen_clouds_enabled === true,
        isPassPublished: () => this._runtime.screen_pass_enabled === true,
        isUpperPlanned: () => shouldRenderCloudFieldUpperLayer(
            this.config.volume_appearance.experimental_enabled === true
                && this.config.island_clouds.experimental_enabled === true,
            this.config.island_clouds.mode,
        ),
        isIslandRequested: () => this._runtime.island_requested === true,
        isIslandAvailable: () => this._runtime.island_available === true,
        getScreenScale: () => this.config.screen_scale,
        getScreenSteps: () => this.config.screen_steps,
        getTopologyRevision: () => `${this.config.screen_mode}|${this.config.island_clouds.mode}|${this.config.volume_appearance.experimental_enabled ? 1 : 0}`,
    });

    constructor(worldField: CloudFieldWorldInput = null) {
        super();
        this.name = "CloudField";
        // Без внешнего мира монтируется нулевая заглушка: небо и Upper-облака
        // работают, island-underside честно недоступен (нет height-источника).
        this.worldField = resolveCloudFieldWorldContext(worldField);
        // Read the saved object before defaults are merged. The normalizer owns
        // that merge and needs the original key presence to migrate legacy
        // volume profiles into the independent Upper / Island layer settings.
        const storedConfig = options.Get(CONFIG_KEY, null) as Partial<CloudFieldConfig> | null;
        this.config = normalizeCloudFieldConfig(storedConfig);
        this._volumeExperimentRuntimeEnabled = this.config.volume_appearance.experimental_enabled;
        // Миграция удаляет старые volume/wake параметры сразу, а не ждёт
        // следующего ручного изменения GUI.
        options.Set(CONFIG_KEY, this.config);
        this.visible = this.config.enabled;
        this._skyTimeState.update(0, this.config.sky_time, this.config.screen_sun_elevation, this.config.screen_sun_azimuth);
    }

    /** MorphMesh сохраняет только legacy wind bridge; солнечный путь принадлежит CloudField. */
    applyMorphEnvironment(
        environment: MorphMeshEnvironmentConfig | null | undefined,
        allowLegacyWindSync = true,
    ) {
        const syncWind = allowLegacyWindSync
            && environment?.enabled === true
            && environment.wind.enabled
            && environment.wind.sync_clouds;
        if (syncWind) {
            if (!this._morphWindBackup) {
                this._morphWindBackup = {
                    speed: this.config.screen_wind,
                    direction: this.config.screen_wind_dir,
                };
            }
            this.config.screen_wind = MathUtils.clamp(
                environment.wind.speed * environment.wind.cloud_speed_scale,
                0,
                3,
            );
            this.config.screen_wind_dir = MathUtils.clamp(environment.wind.direction, -180, 180);
        } else if (this._morphWindBackup) {
            this.config.screen_wind = MathUtils.clamp(this._morphWindBackup.speed, 0, 3);
            this.config.screen_wind_dir = MathUtils.clamp(this._morphWindBackup.direction, -180, 180);
            this._morphWindBackup = null;
        }
    }

    get skyTimeGuiFolder() {
        return this._skyTimeGuiFolder;
    }

    get guiFolder() {
        return this._folder;
    }

    get skyGuiFolder() {
        return this._skyGuiFolder;
    }

    get nightSkyGuiFolder() {
        return this._nightSkyGuiFolder;
    }

    getSunRuntime(out: Vector3 = this._sunRuntimeDirection) {
        const runtime = this._skyTimeState.runtime;
        const direction = this._sunRuntimeDirection
            .set(runtime.sun_x, runtime.sun_y, runtime.sun_z)
            .normalize();
        if (out !== direction) out.copy(direction);
        const manualTransition = this.config.sky.experimental_enabled
            && this.config.sky.transition_mode === "manual";
        const manualNight = MathUtils.clamp(this.config.sky.day_night_mix, 0, 1);
        const dayFactor = manualTransition
            ? 1 - manualNight
            : MathUtils.clamp(runtime.day_factor, 0, 1);
        const twilightFactor = manualTransition
            ? 1 - Math.abs(manualNight * 2 - 1)
            : MathUtils.clamp(runtime.twilight_factor, 0, 1);
        this._sunRuntimeColor
            .set(this.config.appearance.sun_day_color)
            .lerp(
                this._sunTwilightColor.set(this.config.appearance.sun_twilight_color),
                twilightFactor,
            );
        this._sunRuntime.intensity = this.config.sky.sun_enabled
            ? this.config.sky.sun_intensity * dayFactor
            : 0;
        this._sunRuntime.hour = runtime.hour;
        this._sunRuntime.dayFactor = dayFactor;
        this._sunRuntime.elevation = runtime.sun_elevation;
        this._sunRuntime.azimuth = runtime.sun_azimuth;
        return this._sunRuntime;
    }

    getSkyNightFactor() {
        if (!this.config.sky.experimental_enabled) return 1;
        return this.config.sky.transition_mode === "manual"
            ? MathUtils.clamp(this.config.sky.day_night_mix, 0, 1)
            : MathUtils.clamp(this._skyTimeState.runtime.night_factor, 0, 1);
    }

    setExternalStarsActive(active: boolean) {
        const next = active === true;
        if (next === this._externalStarsActive) return;
        this._externalStarsActive = next;
        this._legacyStarGuiItems.forEach((api) => {
            api.hidden = next;
            api.disabled = next;
        });
        (this._nightSkyGuiFolder as any)?.refresh?.();
    }

    applyGuiConfig() {
        this._applyConfig(true, true);
    }

    applyRuntimeConfig() {
        this._applyConfig(false, false);
    }

    subscribeConfig(listener: () => void) {
        this._configListeners.add(listener);
        return () => this._configListeners.delete(listener);
    }

    setSkyTimeHourDraftHandler(handler: CloudFieldSkyTimeHourDraftHandler | null) {
        this._skyTimeHourDraftHandler = handler;
    }

    applyQuickAppearancePatch(
        patch: Partial<Pick<CloudFieldConfig, "screen_open_sky" | "coverage" | "height" | "altitude" | "screen_fog">>,
        commit = true,
    ) {
        Object.assign(this.config, patch);
        this._syncCurrentVolumeGeometryFromRoot();
        this._applyConfig(commit, commit);
    }

    applyQuickVolumeAppearancePatch(
        patch: CloudFieldVolumeAppearanceQuickPatch,
        commit = true,
    ) {
        const { experimental_enabled, ...rootPatch } = patch;
        if (typeof experimental_enabled === "boolean") {
            this._setVolumeExperimentEnabled(experimental_enabled);
        }
        Object.assign(this.config.volume_appearance, rootPatch);
        this._syncCurrentVolumeGeometryFromRoot();
        this._applyConfig(commit, commit);
    }

    applyQuickCloudAppearancePatch(
        patch: CloudFieldAppearanceQuickPatch,
        commit = true,
    ) {
        const { day, night, ...rootPatch } = patch;
        Object.assign(this.config.appearance, rootPatch);
        if (day) Object.assign(this.config.appearance.day, day);
        if (night) Object.assign(this.config.appearance.night, night);
        this._applyConfig(commit, commit);
    }

    private _syncCurrentVolumeGeometryFromRoot() {
        const volume = this.config.volume_appearance;
        captureCloudFieldVolumeGeometry(
            volume.experimental_enabled ? volume.experimental : volume.stable,
            this.config,
        );
    }

    private _setVolumeExperimentEnabled(enabled: boolean) {
        const volume = this.config.volume_appearance;
        if (this._volumeExperimentRuntimeEnabled === enabled) {
            volume.experimental_enabled = enabled;
            return;
        }
        if (enabled) {
            captureCloudFieldVolumeGeometry(volume.stable, this.config);
            volume.experimental_enabled = true;
            applyCloudFieldVolumeGeometry(this.config, volume.experimental);
        } else {
            captureCloudFieldVolumeGeometry(volume.experimental, this.config);
            volume.experimental_enabled = false;
            applyCloudFieldVolumeGeometry(this.config, volume.stable);
        }
        this._volumeExperimentRuntimeEnabled = enabled;
    }

    setQuickSkyTimeMode(mode: "day" | "cycle" | "night") {
        Object.assign(this.config, {
            enabled: true,
            screen_enabled: true,
            screen_mode: "source_world",
        } as Partial<CloudFieldConfig>);
        Object.assign(this.config.sky, {
            experimental_enabled: true,
            enabled: true,
            transition_mode: mode === "cycle" ? "timeline" : "manual",
            day_night_mix: mode === "night" ? 1 : 0,
            sun_enabled: true,
        } as Partial<CloudFieldSkyConfig>);
        Object.assign(this.config.sky_time, {
            enabled: mode === "cycle",
            play: mode === "cycle",
        });
        if (mode === "night") this.config.sky.night_background_enabled = true;
        this._applyConfig(true, true);
    }

    setQuickSkyCycleSeconds(cycleSeconds: number, commit = true) {
        this.config.sky_time.cycle_seconds = cycleSeconds;
        this._applyConfig(commit, commit);
    }

    private _applyConfig(commit: boolean, refreshGui: boolean) {
        this._normalizeConfigInPlace();
        if (commit) {
            options.Set(CONFIG_KEY, this.config);
            this._configListeners.forEach((listener) => listener());
        }
        if (!this.config.enabled) {
            this.releaseHeavyResources();
        }
        if (refreshGui) {
            (options.gui as any)?.refresh?.();
            this._refreshIntervalPanelTextRows();
        }
    }

    private _trackWorldGuiItem(api: any) {
        this._worldGuiItems.push(api);
        api.disabled = this.config.screen_mode === "source_reference";
        return api;
    }

    private _addRenderBudgetGui(folder: FolderApi) {
        const onChange = () => this.applyGuiConfig();
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: CLOUD_FIELD_RENDER_BUDGET_INFO,
            model: this._runtime,
            monitors: CLOUD_FIELD_SCREEN_MONITORS,
        });
        this._trackWorldGuiItem(folder.addInput(this.config, "screen_debug_view", {
            label: "shader view",
            options: {
                Final: "final",
                "Cloud only": "cloud_only",
                Depth: "depth",
                Density: "density",
            },
        }).on("change", onChange));
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => pickCloudFieldDefaults(CLOUD_RENDER_BUDGET_RESET_KEYS),
            tooltip: "Reset CloudField render budget",
            onReset: onChange,
        });
        addLabeledSectionBlade({ folder, title: "Quality", accent: CLOUD_FIELD_GUI.accent });
        this._trackWorldGuiItem(folder.addInput(this.config, "screen_quality", {
            label: CLOUD_FIELD_GUI.quality,
            options: { low: "low", medium: "medium", high: "high" },
        }).on("change", () => {
            this.config.screen_steps = CLOUD_FIELD_SCREEN_QUALITY_STEPS[this.config.screen_quality];
            onChange();
        }));
        this._trackWorldGuiItem(folder.addInput(this.config, "screen_scale", {
            label: CLOUD_FIELD_GUI.renderScale,
            options: { "0.5": 0.5, "0.75": 0.75, "1.0": 1.0 },
        }).on("change", onChange));

        addLabeledSectionBlade({ folder, title: "Trace distance", accent: CLOUD_FIELD_GUI.accent });
        this._trackWorldGuiItem(folder.addInput(this.config, "screen_far_chunks", { label: CLOUD_FIELD_GUI.farDistance, min: 2, max: CLOUD_FIELD_SCREEN_FAR_CHUNKS_MAX, step: 1 }).on("change", onChange));
        this._trackWorldGuiItem(folder.addInput(this.config, "screen_lod_chunks", { label: "shadow / LOD distance", min: 2, max: CLOUD_FIELD_SCREEN_WINDOW_MAX, step: 1 }).on("change", onChange));
        return folder;
    }

    initGUI(parentFolder: FolderApi = options.gui as unknown as FolderApi, parentAncestors: FolderApi[] = []) {
        if (this._folder) return this._folder;
        const folder = this._folder = CloudField.guiFolder = parentFolder.addFolder({
            title: CLOUD_FIELD_GUI.folder,
            expanded: false,
        });
        registerTweakpaneProjectSaveOwner(folder, {
            storageKeys: CLOUD_FIELD_CONFIG_KEY,
        });
        const onChange = () => this.applyGuiConfig();
        const cloudFolder = folder;
        // Основные режимы: world_clouds - игровой (сцена видна, облака композитятся поверх),
        // reference_1_1 - locked эталон ShaderToy (fullscreen).
        // Legacy source_clouds/flow/fast убраны из GUI и мигрируют в source_world при normalize.
        // world-настройки гаснут в reference-режиме.
        this._worldGuiItems.length = 0;
        const worldGuiItems = this._worldGuiItems;
        const addWorldInput = (api: any) => {
            return this._trackWorldGuiItem(api);
        };
        let syncVolumeAppearanceGui = () => {};
        const syncModeGui = () => {
            const isReference = this.config.screen_mode === "source_reference";
            worldGuiItems.forEach((api) => {
                (api as any).disabled = isReference;
            });
            syncVolumeAppearanceGui();
            syncStateGui();
            syncSkyGui();
        };
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: CLOUD_FIELD_ROOT_INFO,
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => pickCloudFieldDefaults(["enabled", "screen_enabled", "screen_clouds_enabled", "screen_mode"]),
            tooltip: "Reset CloudField runtime mode",
            onReset: () => {
                onChange();
                syncModeGui();
            },
        });
        addLabeledSectionBlade({ folder, title: "Runtime / mode", accent: CLOUD_FIELD_GUI.accent });
        const cloudEnabledBinding = cloudFolder.addInput(this.config, "enabled", { label: CLOUD_FIELD_GUI.enabled }).on("change", onChange);
        addConfigEnableBinding({
            folder,
            model: this.config as unknown as Record<string, any>,
            key: "enabled",
            onChange,
            tooltip: "Создаёт или освобождает основной runtime CloudField",
            sourceBinding: cloudEnabledBinding,
        });
        // CloudField остаётся fullscreen_field: обычная вложенная Folder
        // показывает demand/visibility/quality без выдуманных Near/Mid/Far.
        const cloudIntervals = folder.addFolder({
            title: "Cloud Intervals",
            expanded: false,
        });
        this._buildIntervalsPanel(cloudIntervals);
        addTweakpaneCanonicalFolderToggle({
            folder,
            target: cloudIntervals,
            tooltip: "Показать или скрыть Cloud Intervals",
        });
        cloudFolder.addInput(this.config, "screen_enabled", { label: CLOUD_FIELD_GUI.screenPass }).on("change", onChange);
        cloudFolder.addInput(this.config, "screen_clouds_enabled", { label: "clouds" }).on("change", onChange);
        this._disposeQuickControlTargets.splice(0).forEach((dispose) => dispose());
        this._disposeQuickControlTargets.push(registerSunFlyQuickControlTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.cloudLayer,
            {
                root: options.gui as unknown as FolderApi,
                ancestors: [...parentAncestors, folder],
                target: cloudFolder,
            },
        ));
        cloudFolder.addInput(this.config, "screen_mode", {
            label: CLOUD_FIELD_GUI.mode,
            options: {
                world_clouds: "source_world",
                reference_1_1: "source_reference",
            },
        }).on("change", () => {
            onChange();
            syncModeGui();
        });
        const syncQualitySteps = () => {
            this.config.screen_steps = CLOUD_FIELD_SCREEN_QUALITY_STEPS[this.config.screen_quality];
        };
        syncQualitySteps();
        const renderBudgetFolder = cloudFolder.addFolder({
            title: CLOUD_FIELD_GUI.renderBudgetFolder,
            expanded: false,
        });
        this._addRenderBudgetGui(renderBudgetFolder);

        const refreshScreenGui = () => {
            syncQualitySteps();
            this._syncCurrentVolumeGeometryFromRoot();
            (cloudFolder as any).refresh?.();
            onChange();
            syncModeGui();
            (options.gui as any)?.refresh?.();
        };
        const stateGuiItems: any[] = [];
        const skyGuiItems: any[] = [];
        const volumeAppearanceGuiItems: any[] = [];
        const islandDistributionGuiItems: any[] = [];
        const islandLayerGuiItems: any[] = [];
        const islandV2ShapeGuiItems: any[] = [];
        const upperGeometryGuiItems: any[] = [];
        const cloudAppearanceGuiItems: any[] = [];
        const skyExperimentalFolders: any[] = [];
        const skyManualMixInputs: any[] = [];
        const syncStateGui = () => {
            // Header Off stops the runtime but deliberately keeps its parameters
            // editable, so an experimental profile can be prepared before it is
            // enabled. Reference mode is the only unavailable owner state.
            const disabled = this.config.screen_mode === "source_reference";
            stateGuiItems.forEach((api) => {
                api.disabled = disabled;
            });
        };
        const syncSkyGui = () => {
            const isReference = this.config.screen_mode === "source_reference";
            skyGuiItems.forEach((api) => {
                api.disabled = isReference;
            });
            const disabled = isReference || !this.config.sky.experimental_enabled;
            skyExperimentalFolders.forEach((api) => {
                api.disabled = disabled;
            });
            skyManualMixInputs.forEach((api) => {
                api.disabled = disabled || this.config.sky.transition_mode !== "manual";
            });
            this._legacyStarGuiItems.forEach((api) => {
                api.hidden = this._externalStarsActive;
                api.disabled = disabled || this._externalStarsActive;
            });
        };
        syncVolumeAppearanceGui = () => {
            const disabled = this.config.screen_mode === "source_reference"
                || !this.config.volume_appearance.experimental_enabled;
            volumeAppearanceGuiItems.forEach((api) => {
                api.disabled = disabled;
            });
            const hideCloudHeightMask = this.config.island_clouds.distribution_source !== "cloud_height";
            islandDistributionGuiItems.forEach((api) => {
                api.hidden = hideCloudHeightMask;
            });
            const islandLayerDisabled = disabled
                || !this.config.island_clouds.experimental_enabled
                || this.config.island_clouds.mode === "upper_only";
            islandLayerGuiItems.forEach((api) => {
                api.disabled = islandLayerDisabled;
            });
            islandV2ShapeGuiItems.forEach((api) => {
                api.hidden = this.config.island_clouds.shape_variant !== "tapered_v2";
            });
            const upperGeometryDisabled = this.config.screen_mode === "source_reference"
                || (
                    this.config.volume_appearance.experimental_enabled
                    && this.config.island_clouds.experimental_enabled
                    && this.config.island_clouds.mode === "island_only"
                );
            upperGeometryGuiItems.forEach((api) => {
                api.disabled = upperGeometryDisabled;
            });
            cloudAppearanceGuiItems.forEach((api) => {
                api.disabled = this.config.screen_mode === "source_reference";
            });
        };
        const onStateChange = () => {
            if (this._stateObstacleApplyTimer !== null) {
                clearTimeout(this._stateObstacleApplyTimer);
                this._stateObstacleApplyTimer = null;
            }
            onChange();
            syncStateGui();
            (cloudFolder as any).refresh?.();
        };
        const scheduleStateObstacleChange = (event?: { last?: boolean }) => {
            if (this._stateObstacleApplyTimer !== null) {
                clearTimeout(this._stateObstacleApplyTimer);
                this._stateObstacleApplyTimer = null;
            }
            if (event?.last !== false) {
                onStateChange();
                return;
            }
            // Runtime reads the already-mutated config for immediate uniform
            // preview; persistence/normalization is committed once after drag.
            this._stateObstacleApplyTimer = setTimeout(() => {
                this._stateObstacleApplyTimer = null;
                onStateChange();
            }, 220);
        };
        const applyScreenPreset = (patch: Partial<CloudFieldConfig>) => {
            Object.assign(this.config, patch);
            this._syncCurrentVolumeGeometryFromRoot();
            syncQualitySteps();
            (cloudFolder as any).refresh?.();
            onChange();
            syncModeGui();
            (options.gui as any)?.refresh?.();
        };
        const presetFolder = cloudFolder;
        addConfigSectionBlade({
            folder: presetFolder,
            title: "Presets",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_PRESET_INFO },
            reset: {
                target: this.config as unknown as Record<string, any>,
                getDefaults: () => pickCloudFieldDefaults([
                    ...CLOUD_SCREEN_MAIN_RESET_KEYS,
                    ...CLOUD_SCREEN_SHAPE_RESET_KEYS,
                    ...CLOUD_SCREEN_LIGHT_RESET_KEYS,
                ]),
                tooltip: "Reset Screen pass preset defaults",
                onReset: refreshScreenGui,
            },
        });
        presetFolder.addButton({ title: "reference 1:1" }).on("click", () => applyScreenPreset({
            screen_mode: "source_reference",
            screen_quality: "high",
            screen_steps: 150,
            screen_scale: 1,
            ref_mouse_x: 0,
            ref_mouse_y: 0.58,
            ref_time_scale: 1,
            ref_pause: false,
        }));
        presetFolder.addButton({ title: "world current" }).on("click", () => applyScreenPreset({
            screen_mode: "source_world",
            screen_quality: "high",
            // Phase 5a: игровой пресет не должен включать full-res march.
            screen_scale: 0.75,
            screen_far_chunks: 28,
            screen_density_model: "source",
            screen_lod_chunks: 24,
            altitude: 15,
            height: 16,
            coverage: 0.38,
            frequency: 0.032,
            screen_wind: 0.446,
            screen_wind_dir: -33,
            screen_opacity: 1.14,
            screen_light: 2.1,
            screen_shadow: 0.46,
            screen_mood: 0.58,
            screen_exposure: 1,
            screen_fog: 0.1,
            screen_dither_strength: 0.42,
            screen_open_sky: 0.58,
            screen_height_softness: 0.52,
            screen_detail: 0.86,
            // Stable fly-through volume: may overlap MorphMesh and Hero.
            screen_ground_clearance: 0,
            chunk_window: 63,
            center_chunk_window: 15,
            edge_fade_chunks: 5,
        }));
        presetFolder.addButton({ title: "signed LOD test" }).on("click", () => applyScreenPreset({
            screen_mode: "source_world",
            screen_quality: "high",
            screen_scale: 0.75,
            screen_far_chunks: 28,
            screen_density_model: "signed_lod",
            screen_lod_chunks: 24,
            altitude: 15,
            height: 16,
            coverage: 0.38,
            frequency: 0.032,
            screen_wind: 0.18,
            screen_wind_dir: -33,
            screen_opacity: 1.14,
            screen_light: 2.1,
            screen_shadow: 0.46,
            screen_mood: 0.58,
            screen_exposure: 1,
            screen_fog: 0.1,
            screen_dither_strength: 0.42,
            screen_open_sky: 0.58,
            screen_height_softness: 0.52,
            screen_detail: 0.86,
            // Alternative elevated layer retained for LOD/depth experiments.
            screen_ground_clearance: 2,
            chunk_window: 63,
            center_chunk_window: 15,
            edge_fade_chunks: 5,
        }));
        presetFolder.addButton({ title: "world mobile" }).on("click", () => applyScreenPreset({
            screen_mode: "source_world",
            screen_quality: "low",
            screen_scale: 0.5,
            screen_far_chunks: 19,
            screen_density_model: "source",
            screen_lod_chunks: 14,
            altitude: 15,
            height: 15,
            coverage: 0.36,
            frequency: 0.032,
            screen_wind: 0.14,
            screen_wind_dir: -33,
            screen_opacity: 1.02,
            screen_mood: 0.58,
            screen_exposure: 1,
            screen_fog: 0.1,
            screen_dither_strength: 0.52,
            screen_open_sky: 0.62,
            screen_height_softness: 0.48,
            screen_ground_clearance: 0,
            chunk_window: 43,
            center_chunk_window: 11,
            edge_fade_chunks: 4,
        }));
        const volumeAppearanceFolder = cloudFolder.addFolder({
            title: CLOUD_FIELD_GUI.volumeAppearanceFolder,
            expanded: false,
        });
        addConfigDescriptionList({
            folder: volumeAppearanceFolder,
            expanded: false,
            items: CLOUD_FIELD_VOLUME_APPEARANCE_INFO,
        });
        const onVolumeAppearanceChange = (event?: { last?: boolean }) => {
            const commit = event?.last !== false;
            this._applyConfig(commit, commit);
            syncVolumeAppearanceGui();
            if (commit) (volumeAppearanceFolder as any).refresh?.();
        };
        const onVolumeEnabledChange = (event?: { last?: boolean }) => {
            const requested = this.config.volume_appearance.experimental_enabled;
            this._setVolumeExperimentEnabled(requested);
            onVolumeAppearanceChange(event);
            (volumeAppearanceFolder as any).refresh?.();
        };
        addConfigResetButton({
            folder: volumeAppearanceFolder,
            target: this.config.volume_appearance as unknown as Record<string, any>,
            getDefaults: () => createCloudFieldVolumeAppearanceConfig(),
            tooltip: "Reset experimental CloudField volume model",
            onReset: () => {
                this._volumeExperimentRuntimeEnabled = this.config.volume_appearance.experimental_enabled;
                applyCloudFieldVolumeGeometry(this.config, this.config.volume_appearance.stable);
                onVolumeAppearanceChange();
                (volumeAppearanceFolder as any).refresh?.();
            },
        });
        addConfigEnableBinding({
            folder: volumeAppearanceFolder,
            model: this.config.volume_appearance as unknown as Record<string, any>,
            key: "experimental_enabled",
            onChange: () => onVolumeEnabledChange(),
            tooltip: "Включает экспериментальную объёмную модель облаков CloudField",
        });

        const appearanceFolder = volumeAppearanceFolder.addFolder({
            title: CLOUD_FIELD_GUI.upperSkyFolder,
            expanded: false,
        });
        addConfigDescriptionList({
            folder: appearanceFolder,
            expanded: false,
            items: CLOUD_FIELD_APPEARANCE_INFO,
        });
        addConfigResetButton({
            folder: appearanceFolder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createCloudFieldConfig();
                const patch = pickCloudFieldDefaults(CLOUD_SCREEN_APPEARANCE_RESET_KEYS);
                if (this.config.volume_appearance.experimental_enabled) {
                    const geometry = defaults.volume_appearance.experimental;
                    patch.altitude = geometry.altitude;
                    patch.height = geometry.height;
                    patch.screen_fog = geometry.haze;
                }
                return patch;
            },
            tooltip: "Reset CloudField world appearance",
            onReset: () => {
                this._syncCurrentVolumeGeometryFromRoot();
                refreshScreenGui();
            },
        });
        const onWorldAppearanceChange = () => {
            this._syncCurrentVolumeGeometryFromRoot();
            onChange();
        };
        addLabeledSectionBlade({
            folder: appearanceFolder,
            title: "Upper geometry",
            accent: CLOUD_FIELD_GUI.accent,
        });
        const altitudeInput = addWorldInput(appearanceFolder.addInput(this.config, "altitude", {
            label: "upper altitude",
            ...CLOUD_FIELD_VOLUME_GEOMETRY_CONTROLS.world.altitude,
        }).on("change", onWorldAppearanceChange));
        const heightInput = addWorldInput(appearanceFolder.addInput(this.config, "height", {
            label: "upper height",
            ...CLOUD_FIELD_VOLUME_GEOMETRY_CONTROLS.world.height,
        }).on("change", onWorldAppearanceChange));
        const hazeInput = addWorldInput(appearanceFolder.addInput(this.config, "screen_fog", {
            label: "upper haze",
            ...CLOUD_FIELD_VOLUME_GEOMETRY_CONTROLS.haze,
        }).on("change", onWorldAppearanceChange));
        upperGeometryGuiItems.push(altitudeInput, heightInput, hazeInput);
        addWorldInput(appearanceFolder.addInput(this.config, "screen_ground_clearance", { label: "terrain clearance", min: 0, max: 50, step: 0.01 }).on("change", onChange));
        addLabeledSectionBlade({
            folder: appearanceFolder,
            title: "Shared cloud field",
            accent: CLOUD_FIELD_GUI.accent,
        });
        const coverageInput = addWorldInput(appearanceFolder.addInput(this.config, "coverage", { label: "coverage", min: 0, max: 1, step: 0.001 }).on("change", onChange));
        const openSkyInput = addWorldInput(appearanceFolder.addInput(this.config, "screen_open_sky", { label: "open_sky", min: 0, max: 1, step: 0.001 }).on("change", onChange));
        addWorldInput(appearanceFolder.addInput(this.config, "screen_opacity", { label: "opacity", min: 0, max: 3, step: 0.001 }).on("change", onChange));
        addWorldInput(appearanceFolder.addInput(this.config, "screen_wind", { label: "wind", min: 0, max: 3, step: 0.001 }).on("change", onChange));
        addWorldInput(appearanceFolder.addInput(this.config, "screen_wind_dir", { label: "wind_dir", min: -180, max: 180, step: 1 }).on("change", onChange));
        addWorldInput(appearanceFolder.addInput(this.config, "screen_exposure", { label: "exposure", min: 0.1, max: 3, step: 0.01 }).on("change", onChange));
        const appearanceTargets = [
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudOpenSky, openSkyInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudCoverage, coverageInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudHeight, heightInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudAltitude, altitudeInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudHaze, hazeInput],
        ] as const;
        appearanceTargets.forEach(([id, target]) => {
            this._disposeQuickControlTargets.push(registerSunFlyQuickControlTarget(id, {
                root: options.gui as unknown as FolderApi,
                ancestors: [...parentAncestors, folder, volumeAppearanceFolder, appearanceFolder],
                target,
            }));
        });
        const volumeEnabledInput = volumeAppearanceFolder;
        const trackVolumeAppearanceInput = (api: any) => {
            const tracked = addWorldInput(api);
            volumeAppearanceGuiItems.push(tracked);
            return tracked;
        };
        addConfigSectionBlade({
            folder: appearanceFolder,
            title: CLOUD_FIELD_GUI.volumeUnderside,
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_VOLUME_UNDERSIDE_INFO },
            reset: {
                target: this.config.volume_appearance as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createCloudFieldVolumeAppearanceConfig();
                    return {
                        underside_lift: defaults.underside_lift,
                        underside_density: defaults.underside_density,
                    };
                },
                tooltip: "Reset CloudField underside appearance",
                onReset: () => onVolumeAppearanceChange(),
            },
        });
        const undersideLiftInput = trackVolumeAppearanceInput(appearanceFolder.addInput(
            this.config.volume_appearance,
            "underside_lift",
            {
                label: "underside light",
                ...CLOUD_FIELD_VOLUME_APPEARANCE_CONTROLS.undersideLift,
            },
        ).on("change", onVolumeAppearanceChange));
        const undersideDensityInput = trackVolumeAppearanceInput(appearanceFolder.addInput(
            this.config.volume_appearance,
            "underside_density",
            {
                label: "underside density",
                ...CLOUD_FIELD_VOLUME_APPEARANCE_CONTROLS.undersideDensity,
            },
        ).on("change", onVolumeAppearanceChange));
        this._disposeQuickControlTargets.push(registerSunFlyQuickControlTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeAppearance,
            {
                root: options.gui as unknown as FolderApi,
                ancestors: [...parentAncestors, folder, volumeAppearanceFolder],
                target: volumeEnabledInput,
            },
        ));
        const volumeUndersideTargets = [
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeUndersideLift, undersideLiftInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeUndersideDensity, undersideDensityInput],
        ] as const;
        volumeUndersideTargets.forEach(([id, target]) => {
            this._disposeQuickControlTargets.push(registerSunFlyQuickControlTarget(id, {
                root: options.gui as unknown as FolderApi,
                ancestors: [...parentAncestors, folder, volumeAppearanceFolder, appearanceFolder],
                target,
            }));
        });

        const islandFolder = volumeAppearanceFolder.addFolder({
            title: CLOUD_FIELD_GUI.islandsFolder,
            expanded: false,
        });
        volumeAppearanceGuiItems.push(islandFolder);
        addConfigDescriptionList({
            folder: islandFolder,
            expanded: false,
            items: CLOUD_FIELD_ISLAND_CLOUDS_INFO,
            model: this._runtime,
            monitors: CLOUD_FIELD_ISLAND_MONITORS,
        });
        addConfigResetButton({
            folder: islandFolder,
            target: this.config.island_clouds as unknown as Record<string, any>,
            getDefaults: () => createCloudFieldIslandCloudsConfig(),
            tooltip: "Reset island cloud volume",
            onReset: () => onVolumeAppearanceChange(),
        });
        addConfigEnableBinding({
            folder: islandFolder,
            model: this.config.island_clouds as unknown as Record<string, any>,
            key: "experimental_enabled",
            onChange: () => {
                onVolumeAppearanceChange();
                (appearanceFolder as any).refresh?.();
            },
            tooltip: "Разрешает экспериментальный объём облаков над островами",
        });
        islandFolder.addInput(this.config.island_clouds, "mode", {
            label: "mode",
            options: { "Upper only": "upper_only", "Upper + Island": "upper_island", "Island only": "island_only" },
        }).on("change", (event) => {
            onVolumeAppearanceChange(event);
            (appearanceFolder as any).refresh?.();
        });
        addLabeledSectionBlade({
            folder: islandFolder,
            title: "Island geometry",
            accent: CLOUD_FIELD_GUI.accent,
        });
        const islandAltitudeInput = islandFolder.addInput(this.config.island_clouds, "surface_gap", {
            label: "island altitude",
            min: 0,
            max: 20,
            step: 0.01,
        }).on("change", onVolumeAppearanceChange);
        const islandHeightInput = islandFolder.addInput(this.config.island_clouds, "depth", {
            label: "island height",
            min: 0.1,
            max: 80,
            step: 0.05,
        }).on("change", onVolumeAppearanceChange);
        const islandHazeInput = islandFolder.addInput(this.config.island_clouds, "haze", {
            label: "island haze",
            ...CLOUD_FIELD_VOLUME_GEOMETRY_CONTROLS.haze,
        }).on("change", onVolumeAppearanceChange);
        islandLayerGuiItems.push(islandAltitudeInput, islandHeightInput, islandHazeInput);
        addConfigSectionBlade({
            folder: islandFolder,
            title: "Distribution",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_ISLAND_DISTRIBUTION_INFO },
            reset: {
                target: this.config.island_clouds as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createCloudFieldIslandCloudsConfig();
                    return {
                        distribution_source: defaults.distribution_source,
                        height_min: defaults.height_min,
                        height_max: defaults.height_max,
                        height_invert: defaults.height_invert,
                        height_cutoff: defaults.height_cutoff,
                        height_softness: defaults.height_softness,
                    };
                },
                tooltip: "Reset Island distribution source",
                onReset: () => onVolumeAppearanceChange(),
            },
        });
        const islandDistributionSourceInput = islandFolder.addInput(this.config.island_clouds, "distribution_source", {
            label: "source",
            options: {
                "Cloud height mask": "cloud_height",
                "World height mask": "world_height_mask",
                "Full height surface": "full_surface",
            },
        }).on("change", onVolumeAppearanceChange);
        islandLayerGuiItems.push(islandDistributionSourceInput);
        const addIslandHeightMaskInput = (key: "height_min" | "height_max" | "height_cutoff" | "height_softness", params: Record<string, any>) => {
            const input = islandFolder.addInput(this.config.island_clouds, key, params)
                .on("change", onVolumeAppearanceChange);
            islandDistributionGuiItems.push(input);
            islandLayerGuiItems.push(input);
            return input;
        };
        addIslandHeightMaskInput("height_min", { label: "height min", min: -100, max: 100, step: 0.01 });
        addIslandHeightMaskInput("height_max", { label: "height max", min: -100, max: 100, step: 0.01 });
        const islandHeightInvert = islandFolder.addInput(this.config.island_clouds, "height_invert", { label: "invert" })
            .on("change", onVolumeAppearanceChange);
        islandDistributionGuiItems.push(islandHeightInvert);
        islandLayerGuiItems.push(islandHeightInvert);
        addIslandHeightMaskInput("height_cutoff", { label: "cutoff", min: 0, max: 1, step: 0.001 });
        addIslandHeightMaskInput("height_softness", { label: "softness", min: 0.001, max: 0.5, step: 0.001 });
        addConfigSectionBlade({
            folder: islandFolder,
            title: "Island shape",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_ISLAND_SHAPE_INFO },
            reset: {
                target: this.config.island_clouds as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createCloudFieldIslandCloudsConfig();
                    return {
                        shape_variant: defaults.shape_variant,
                        underside_taper: defaults.underside_taper,
                        density: defaults.density,
                        edge_softness: defaults.edge_softness,
                        detail: defaults.detail,
                    };
                },
                tooltip: "Reset Island body shape",
                onReset: () => onVolumeAppearanceChange(),
            },
        });
        const islandShapeVariantInput = islandFolder.addInput(this.config.island_clouds, "shape_variant", {
            label: "shape variant",
            options: {
                "Cloud body (V1)": "cloud_v1",
                "Tapered island (V2)": "tapered_v2",
            },
        }).on("change", (event) => {
            onVolumeAppearanceChange(event);
            (islandFolder as any).refresh?.();
        });
        const islandUndersideTaperInput = islandFolder.addInput(this.config.island_clouds, "underside_taper", {
            label: "underside taper",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onVolumeAppearanceChange);
        const islandDensityInput = islandFolder.addInput(this.config.island_clouds, "density", { label: "density", min: 0, max: 2, step: 0.01 }).on("change", onVolumeAppearanceChange);
        const islandEdgeInput = islandFolder.addInput(this.config.island_clouds, "edge_softness", { label: "edge softness", min: 0.001, max: 1, step: 0.001 }).on("change", onVolumeAppearanceChange);
        const islandDetailInput = islandFolder.addInput(this.config.island_clouds, "detail", { label: "detail", min: 0, max: 2, step: 0.01 }).on("change", onVolumeAppearanceChange);
        islandLayerGuiItems.push(
            islandShapeVariantInput,
            islandUndersideTaperInput,
            islandDensityInput,
            islandEdgeInput,
            islandDetailInput,
        );
        islandV2ShapeGuiItems.push(islandUndersideTaperInput);
        syncVolumeAppearanceGui();

        const colorAppearanceFolder = cloudFolder.addFolder({
            title: CLOUD_FIELD_GUI.appearanceFolder,
            expanded: false,
        });
        addConfigDescriptionList({
            folder: colorAppearanceFolder,
            expanded: false,
            items: CLOUD_FIELD_APPEARANCE_ROOT_INFO,
        });
        const onColorAppearanceChange = (event?: { last?: boolean }) => {
            const commit = event?.last !== false;
            this._applyConfig(commit, commit);
            syncVolumeAppearanceGui();
            syncSkyGui();
        };
        const trackCloudAppearanceInput = (api: any) => {
            const tracked = addWorldInput(api);
            cloudAppearanceGuiItems.push(tracked);
            return tracked;
        };
        addConfigResetButton({
            folder: colorAppearanceFolder,
            target: this.config.appearance as unknown as Record<string, any>,
            getDefaults: () => ({
                color_response: createCloudFieldAppearanceConfig().color_response,
            }),
            tooltip: "Reset shared cloud color response",
            onReset: () => onColorAppearanceChange(),
        });
        addConfigSectionBlade({
            folder: colorAppearanceFolder,
            title: "Color response",
            accent: CLOUD_FIELD_GUI.accent,
            reset: {
                target: this.config.appearance as unknown as Record<string, any>,
                getDefaults: () => ({
                    color_response: createCloudFieldAppearanceConfig().color_response,
                }),
                tooltip: "Reset cloud palette response",
                onReset: () => onColorAppearanceChange(),
            },
        });
        const colorResponseInput = trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.appearance, "color_response", {
            label: "color response",
            options: { "Legacy tint": "legacy_tint", "True palette": "true_palette" },
        }).on("change", onColorAppearanceChange));

        const daySkyColorsFolder = colorAppearanceFolder.addFolder({
            title: CLOUD_FIELD_GUI.daySkyFolder,
            expanded: false,
        });
        addConfigDescriptionList({
            folder: daySkyColorsFolder,
            expanded: false,
            items: CLOUD_FIELD_DAY_SKY_COLORS_INFO,
        });
        addConfigResetButton({
            folder: daySkyColorsFolder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => {
                const appearance = createCloudFieldAppearanceConfig();
                const sky = createCloudFieldSkyConfig();
                return {
                    appearance: {
                        day: { ...appearance.day },
                        sun_day_color: appearance.sun_day_color,
                        sun_twilight_color: appearance.sun_twilight_color,
                    },
                    sky: {
                        day_zenith: sky.day_zenith,
                        day_horizon: sky.day_horizon,
                        sunset_color: sky.sunset_color,
                    },
                };
            },
            tooltip: "Reset all day sky colors",
            onReset: () => onColorAppearanceChange(),
        });
        addConfigSectionBlade({
            folder: daySkyColorsFolder,
            title: CLOUD_FIELD_GUI.cloudPaletteSection,
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_VOLUME_DAY_PALETTE_INFO },
            reset: {
                target: this.config.appearance.day as unknown as Record<string, any>,
                getDefaults: () => ({ ...createCloudFieldAppearanceConfig().day }),
                tooltip: "Reset day cloud palette",
                onReset: () => onColorAppearanceChange(),
            },
        });
        const dayShadowInput = trackCloudAppearanceInput(daySkyColorsFolder.addInput(this.config.appearance.day, "shadow", { label: "shadow" }).on("change", onColorAppearanceChange));
        const dayBodyInput = trackCloudAppearanceInput(daySkyColorsFolder.addInput(this.config.appearance.day, "body", { label: "body" }).on("change", onColorAppearanceChange));
        const dayLightInput = trackCloudAppearanceInput(daySkyColorsFolder.addInput(this.config.appearance.day, "light", { label: "light" }).on("change", onColorAppearanceChange));

        addConfigSectionBlade({
            folder: daySkyColorsFolder,
            title: "Background / sunset",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_SKY_DAY_INFO },
            reset: {
                target: this.config.sky as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createCloudFieldSkyConfig();
                    return { day_zenith: defaults.day_zenith, day_horizon: defaults.day_horizon, sunset_color: defaults.sunset_color };
                },
                tooltip: "Reset day background colors",
                onReset: () => onColorAppearanceChange(),
            },
        });
        trackCloudAppearanceInput(daySkyColorsFolder.addInput(this.config.sky, "day_zenith", { label: "day zenith" }).on("change", onColorAppearanceChange));
        trackCloudAppearanceInput(daySkyColorsFolder.addInput(this.config.sky, "day_horizon", { label: "day horizon" }).on("change", onColorAppearanceChange));
        trackCloudAppearanceInput(daySkyColorsFolder.addInput(this.config.sky, "sunset_color", { label: "sunset" }).on("change", onColorAppearanceChange));

        addConfigSectionBlade({
            folder: daySkyColorsFolder,
            title: "Sun colors",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_SUN_COLORS_INFO },
            reset: {
                target: this.config.appearance as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createCloudFieldAppearanceConfig();
                    return { sun_day_color: defaults.sun_day_color, sun_twilight_color: defaults.sun_twilight_color };
                },
                tooltip: "Reset sun colors",
                onReset: () => onColorAppearanceChange(),
            },
        });
        trackCloudAppearanceInput(daySkyColorsFolder.addInput(this.config.appearance, "sun_day_color", { label: "sun day" }).on("change", onColorAppearanceChange));
        trackCloudAppearanceInput(daySkyColorsFolder.addInput(this.config.appearance, "sun_twilight_color", { label: "sun twilight" }).on("change", onColorAppearanceChange));

        const nightSkyColorsFolder = colorAppearanceFolder.addFolder({
            title: CLOUD_FIELD_GUI.nightSkyFolder,
            expanded: false,
        });
        addConfigDescriptionList({
            folder: nightSkyColorsFolder,
            expanded: false,
            items: CLOUD_FIELD_NIGHT_SKY_COLORS_INFO,
        });
        addConfigResetButton({
            folder: nightSkyColorsFolder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => {
                const appearance = createCloudFieldAppearanceConfig();
                const sky = createCloudFieldSkyConfig();
                return {
                    appearance: {
                        night: { ...appearance.night },
                    },
                    sky: {
                        night_zenith: sky.night_zenith,
                        night_horizon: sky.night_horizon,
                        aurora_color_a: sky.aurora_color_a,
                        aurora_color_b: sky.aurora_color_b,
                    },
                };
            },
            tooltip: "Reset all night sky colors",
            onReset: () => onColorAppearanceChange(),
        });
        addConfigSectionBlade({
            folder: nightSkyColorsFolder,
            title: CLOUD_FIELD_GUI.cloudPaletteSection,
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_VOLUME_NIGHT_PALETTE_INFO },
            reset: {
                target: this.config.appearance.night as unknown as Record<string, any>,
                getDefaults: () => ({ ...createCloudFieldAppearanceConfig().night }),
                tooltip: "Reset night cloud palette",
                onReset: () => onColorAppearanceChange(),
            },
        });
        const nightShadowInput = trackCloudAppearanceInput(nightSkyColorsFolder.addInput(this.config.appearance.night, "shadow", { label: "shadow" }).on("change", onColorAppearanceChange));
        const nightBodyInput = trackCloudAppearanceInput(nightSkyColorsFolder.addInput(this.config.appearance.night, "body", { label: "body" }).on("change", onColorAppearanceChange));
        const nightLightInput = trackCloudAppearanceInput(nightSkyColorsFolder.addInput(this.config.appearance.night, "light", { label: "light" }).on("change", onColorAppearanceChange));

        addConfigSectionBlade({
            folder: nightSkyColorsFolder,
            title: "Background",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_SKY_NIGHT_INFO },
            reset: {
                target: this.config.sky as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createCloudFieldSkyConfig();
                    return { night_zenith: defaults.night_zenith, night_horizon: defaults.night_horizon };
                },
                tooltip: "Reset night background colors",
                onReset: () => onColorAppearanceChange(),
            },
        });
        trackCloudAppearanceInput(nightSkyColorsFolder.addInput(this.config.sky, "night_zenith", { label: "night zenith" }).on("change", onColorAppearanceChange));
        trackCloudAppearanceInput(nightSkyColorsFolder.addInput(this.config.sky, "night_horizon", { label: "night horizon" }).on("change", onColorAppearanceChange));

        addConfigSectionBlade({
            folder: nightSkyColorsFolder,
            title: "Aurora colors",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_AURORA_INFO },
            reset: {
                target: this.config.sky as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createCloudFieldSkyConfig();
                    return { aurora_color_a: defaults.aurora_color_a, aurora_color_b: defaults.aurora_color_b };
                },
                tooltip: "Reset aurora colors",
                onReset: () => onColorAppearanceChange(),
            },
        });
        trackCloudAppearanceInput(nightSkyColorsFolder.addInput(this.config.sky, "aurora_color_a", { label: "color A" }).on("change", onColorAppearanceChange));
        trackCloudAppearanceInput(nightSkyColorsFolder.addInput(this.config.sky, "aurora_color_b", { label: "color B" }).on("change", onColorAppearanceChange));

        this._disposeQuickControlTargets.push(registerSunFlyQuickControlTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.cloudColorResponse,
            {
                root: options.gui as unknown as FolderApi,
                ancestors: [...parentAncestors, folder, colorAppearanceFolder],
                target: colorResponseInput,
            },
        ));
        const dayCloudPaletteTargets = [
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeDayShadow, dayShadowInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeDayBody, dayBodyInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeDayLight, dayLightInput],
        ] as const;
        dayCloudPaletteTargets.forEach(([id, target]) => {
            this._disposeQuickControlTargets.push(registerSunFlyQuickControlTarget(id, {
                root: options.gui as unknown as FolderApi,
                ancestors: [...parentAncestors, folder, colorAppearanceFolder, daySkyColorsFolder],
                target,
            }));
        });
        const nightCloudPaletteTargets = [
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeNightShadow, nightShadowInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeNightBody, nightBodyInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeNightLight, nightLightInput],
        ] as const;
        nightCloudPaletteTargets.forEach(([id, target]) => {
            this._disposeQuickControlTargets.push(registerSunFlyQuickControlTarget(id, {
                root: options.gui as unknown as FolderApi,
                ancestors: [...parentAncestors, folder, colorAppearanceFolder, nightSkyColorsFolder],
                target,
            }));
        });

        const skyTimeFolder = this._skyTimeGuiFolder = cloudFolder.addFolder({
            title: "SkyTimeState (experimental)",
            expanded: false,
        });
        this._disposeQuickControlTargets.push(registerSunFlyQuickControlTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.cloudSkyTimeMode,
            {
                root: options.gui as unknown as FolderApi,
                ancestors: [...parentAncestors, folder, skyTimeFolder],
                target: skyTimeFolder,
            },
        ));
        addConfigDescriptionList({
            folder: skyTimeFolder,
            expanded: false,
            items: CLOUD_FIELD_SKY_TIME_INFO,
            model: this._skyTimeState.runtime as unknown as Record<string, any>,
            monitors: CLOUD_FIELD_SKY_TIME_MONITORS,
        });
        const solarPathLegend = CLOUD_FIELD_SOLAR_PATH_DEBUG_LEGEND.map((item) => {
            const channelKey = item.id === "cloud_solar_debug_sphere"
                ? "show_sphere"
                : item.id === "cloud_solar_debug_marker"
                    ? "show_marker"
                    : "show_path";
            return {
                ...item,
                channel: {
                    isEnabled: () => this.config.sky_path_debug[channelKey] !== false,
                    setEnabled: (enabled: boolean) => {
                        this.config.sky_path_debug[channelKey] = enabled;
                        this.applyGuiConfig();
                        (skyTimeFolder as any).refresh?.();
                    },
                },
            };
        });
        addConfigDebugToggle({
            folder: skyTimeFolder,
            model: this.config.sky_path_debug as unknown as Record<string, any>,
            key: "enabled",
            tooltip: "CloudField solar path world debug",
            legend: solarPathLegend,
            onChange: () => this.applyGuiConfig(),
        });
        addConfigResetButton({
            folder: skyTimeFolder,
            target: this.config.sky_time as unknown as Record<string, any>,
            getDefaults: () => createCloudFieldSkyTimeConfig(),
            tooltip: "Reset CloudField sky timeline",
            onReset: () => {
                onChange();
                syncSkyGui();
                (skyTimeFolder as any).refresh?.();
            },
        });
        const onSkyChange = () => {
            onChange();
            syncSkyGui();
            (skyTimeFolder as any).refresh?.();
        };
        addConfigEnableBinding({
            folder: skyTimeFolder,
            model: this.config.sky as unknown as Record<string, any>,
            key: "experimental_enabled",
            onChange: onSkyChange,
            tooltip: "Разрешает экспериментальную систему неба, которой управляет SkyTimeState",
        });
        skyTimeFolder.addButton({ title: "test day" }).on("click", () => {
            Object.assign(this.config, {
                enabled: true,
                screen_enabled: true,
                screen_mode: "source_world",
            } as Partial<CloudFieldConfig>);
            Object.assign(this.config.sky, {
                experimental_enabled: true,
                enabled: true,
                transition_mode: "manual",
                day_night_mix: 0,
                sun_enabled: true,
            });
            Object.assign(this.config.sky_time, { enabled: false, play: false });
            onSkyChange();
            (cloudFolder as any).refresh?.();
        });
        skyTimeFolder.addButton({ title: "test transition" }).on("click", () => {
            Object.assign(this.config, {
                enabled: true,
                screen_enabled: true,
                screen_mode: "source_world",
            } as Partial<CloudFieldConfig>);
            Object.assign(this.config.sky, {
                experimental_enabled: true,
                enabled: true,
                transition_mode: "manual",
                day_night_mix: 0.5,
                sun_enabled: true,
            });
            Object.assign(this.config.sky_time, { enabled: false, play: false });
            onSkyChange();
            (cloudFolder as any).refresh?.();
        });
        skyTimeFolder.addButton({ title: "test night" }).on("click", () => {
            Object.assign(this.config, {
                enabled: true,
                screen_enabled: true,
                screen_mode: "source_world",
            } as Partial<CloudFieldConfig>);
            const nightPatch: Partial<CloudFieldSkyConfig> = {
                experimental_enabled: true,
                enabled: true,
                transition_mode: "manual",
                day_night_mix: 1,
                night_background_enabled: true,
                background_mix: 1,
                aurora_enabled: true,
                aurora_intensity: 1.1,
                aurora_scale: 0.22,
            };
            if (!this._externalStarsActive) {
                Object.assign(nightPatch, {
                    stars_enabled: true,
                    stars_intensity: 1.25,
                    stars_density: 0.7,
                    stars_scale: 0.65,
                });
            }
            Object.assign(this.config.sky, nightPatch);
            Object.assign(this.config.sky_time, { enabled: false, play: false });
            onSkyChange();
            (cloudFolder as any).refresh?.();
        });
        skyGuiItems.push(skyTimeFolder.addInput(this.config.sky_time, "enabled", {
            label: "timeline playback",
        }).on("change", onSkyChange));
        skyGuiItems.push(skyTimeFolder.addInput(this.config.sky_time, "play", {
            label: "play",
        }).on("change", () => {
            if (this.config.sky_time.play) {
                Object.assign(this.config, {
                    enabled: true,
                    screen_enabled: true,
                    screen_mode: "source_world",
                } as Partial<CloudFieldConfig>);
                Object.assign(this.config.sky, {
                    experimental_enabled: true,
                    enabled: true,
                    transition_mode: "timeline",
                } as Partial<CloudFieldSkyConfig>);
                this.config.sky_time.enabled = true;
            }
            onSkyChange();
            (cloudFolder as any).refresh?.();
        }));
        skyGuiItems.push(skyTimeFolder.addInput(this.config.sky_time, "hour", {
            label: "hour",
            min: 0,
            max: 24,
            step: 0.01,
        }).on("change", (event) => {
            if (this._skyTimeHourDraftHandler?.(Number(event.value)) === true) return;
            onSkyChange();
        }));
        const cycleSecondsInput = skyTimeFolder.addInput(this.config.sky_time, "cycle_seconds", {
            label: "cycle sec",
            min: 10,
            max: 1200,
            step: 1,
        }).on("change", onSkyChange);
        skyGuiItems.push(cycleSecondsInput);
        this._disposeQuickControlTargets.push(registerSunFlyQuickControlTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.cloudCycleSeconds,
            {
                root: options.gui as unknown as FolderApi,
                ancestors: [...parentAncestors, folder, skyTimeFolder],
                target: cycleSecondsInput,
            },
        ));
        addConfigSectionBlade({
            folder: skyTimeFolder,
            title: "Solar path",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_SKY_PATH_INFO },
            reset: {
                target: this.config.sky_time as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createCloudFieldSkyTimeConfig();
                    return {
                        sunrise_hour: defaults.sunrise_hour,
                        sunset_hour: defaults.sunset_hour,
                        sunrise_azimuth: defaults.sunrise_azimuth,
                        sunset_azimuth: defaults.sunset_azimuth,
                        twilight_degrees: defaults.twilight_degrees,
                    };
                },
                tooltip: "Reset solar path",
                onReset: () => {
                    const defaults = createCloudFieldConfig();
                    this.config.screen_sun_elevation = defaults.screen_sun_elevation;
                    this.config.screen_sun_azimuth = defaults.screen_sun_azimuth;
                    onSkyChange();
                },
            },
        });
        skyGuiItems.push(skyTimeFolder.addInput(this.config.sky_time, "sunrise_hour", {
            label: "sunrise hour",
            min: 0,
            max: 12,
            step: 0.05,
        }).on("change", onSkyChange));
        skyGuiItems.push(skyTimeFolder.addInput(this.config.sky_time, "sunset_hour", {
            label: "sunset hour",
            min: 12,
            max: 24,
            step: 0.05,
        }).on("change", onSkyChange));
        skyGuiItems.push(skyTimeFolder.addInput(this.config.sky_time, "sunrise_azimuth", {
            label: "sunrise azim",
            min: -180,
            max: 180,
            step: 0.1,
        }).on("change", onSkyChange));
        skyGuiItems.push(skyTimeFolder.addInput(this.config.sky_time, "sunset_azimuth", {
            label: "sunset azim",
            min: -180,
            max: 180,
            step: 0.1,
        }).on("change", onSkyChange));
        skyGuiItems.push(skyTimeFolder.addInput(this.config, "screen_sun_elevation", {
            label: "zenith max",
            min: 1,
            max: 85,
            step: 0.1,
        }).on("change", onSkyChange));
        skyGuiItems.push(skyTimeFolder.addInput(this.config, "screen_sun_azimuth", {
            label: "apex azimuth",
            min: -180,
            max: 180,
            step: 0.1,
        }).on("change", onSkyChange));
        skyGuiItems.push(skyTimeFolder.addInput(this.config.sky_time, "twilight_degrees", {
            label: "twilight width",
            min: 1,
            max: 24,
            step: 0.1,
        }).on("change", onSkyChange));
        addConfigSectionBlade({
            folder: skyTimeFolder,
            title: "Solar path debug",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_SKY_PATH_DEBUG_INFO },
            reset: {
                target: this.config.sky_path_debug as unknown as Record<string, any>,
                getDefaults: () => createCloudFieldSkyPathDebugConfig(),
                tooltip: "Reset solar path debug",
                onReset: onSkyChange,
            },
        });
        skyTimeFolder.addInput(this.config.sky_path_debug, "radius", { label: "radius", min: 2, max: 500, step: 0.5 }).on("change", onSkyChange);
        skyTimeFolder.addInput(this.config.sky_path_debug, "sphere_opacity", { label: "sphere opacity", min: 0, max: 0.5, step: 0.01 }).on("change", onSkyChange);
        skyTimeFolder.addInput(this.config.sky_path_debug, "path_width", { label: "path width", min: 0.02, max: 10, step: 0.02 }).on("change", onSkyChange);
        skyTimeFolder.addInput(this.config.sky_path_debug, "samples", { label: "samples", min: 12, max: 360, step: 1 }).on("change", onSkyChange);
        skyTimeFolder.addInput(this.config.sky_path_debug, "show_sphere", { label: "show sphere" }).on("change", onSkyChange);
        skyTimeFolder.addInput(this.config.sky_path_debug, "show_path", { label: "show path" }).on("change", onSkyChange);
        skyTimeFolder.addInput(this.config.sky_path_debug, "show_marker", { label: "show marker" }).on("change", onSkyChange);
        const skyFolder = this._skyGuiFolder = cloudFolder.addFolder({
            title: "Day / night sky (experimental)",
            expanded: false,
        });
        skyExperimentalFolders.push(skyFolder);
        addConfigResetButton({
            folder: skyFolder,
            target: this.config.sky as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createCloudFieldSkyConfig();
                return {
                    enabled: defaults.enabled,
                    transition_mode: defaults.transition_mode,
                    day_night_mix: defaults.day_night_mix,
                    night_background_enabled: defaults.night_background_enabled,
                    background_mix: defaults.background_mix,
                    sunset_strength: defaults.sunset_strength,
                    stars_enabled: defaults.stars_enabled,
                    stars_intensity: defaults.stars_intensity,
                    stars_density: defaults.stars_density,
                    stars_twinkle: defaults.stars_twinkle,
                    stars_scale: defaults.stars_scale,
                    sun_enabled: defaults.sun_enabled,
                    sun_intensity: defaults.sun_intensity,
                    sun_size: defaults.sun_size,
                    sun_glow: defaults.sun_glow,
                };
            },
            tooltip: "Reset CloudField day/night sky",
            onReset: onSkyChange,
        });
        addConfigSectionBlade({
            folder: skyFolder,
            title: "Transition",
            accent: CLOUD_FIELD_GUI.accent,
            info: {
                items: CLOUD_FIELD_SKY_TRANSITION_INFO,
                model: this.config.sky as unknown as Record<string, any>,
                monitors: [
                    { key: "day_night_mix", label: "manual mix", format: (value: number) => Number(value).toFixed(3) },
                    { key: "day_night_mix", label: "manual mix graph", view: "graph", min: 0, max: 1 },
                ],
            },
            reset: {
                target: this.config.sky as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createCloudFieldSkyConfig();
                    return {
                        enabled: defaults.enabled,
                        transition_mode: defaults.transition_mode,
                        day_night_mix: defaults.day_night_mix,
                        night_background_enabled: defaults.night_background_enabled,
                        background_mix: defaults.background_mix,
                    };
                },
                tooltip: "Reset sky transition",
                onReset: onSkyChange,
            },
        });
        addConfigEnableBinding({
            folder: skyFolder,
            model: this.config.sky as unknown as Record<string, any>,
            key: "enabled",
            onChange: onSkyChange,
            tooltip: "Включает переходы дневного и ночного неба внутри CloudField",
        });
        skyFolder.addInput(this.config.sky, "transition_mode", {
            label: "transition source",
            options: { manual: "manual", timeline: "timeline" },
        }).on("change", onSkyChange);
        skyManualMixInputs.push(skyFolder.addInput(this.config.sky, "day_night_mix", {
            label: "day → night mix",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", onSkyChange));
        skyFolder.addInput(this.config.sky, "night_background_enabled", { label: "night background" }).on("change", onSkyChange);
        skyFolder.addInput(this.config.sky, "background_mix", { label: "background mix", min: 0, max: 1, step: 0.01 }).on("change", onSkyChange);

        addConfigSectionBlade({
            folder: skyFolder,
            title: "Sunset response",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_SKY_DAY_INFO },
            reset: {
                target: this.config.sky as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createCloudFieldSkyConfig();
                    return {
                        sunset_strength: defaults.sunset_strength,
                    };
                },
                tooltip: "Reset sunset response",
                onReset: onSkyChange,
            },
        });
        skyFolder.addInput(this.config.sky, "sunset_strength", { label: "sunset strength", min: 0, max: 1, step: 0.01 }).on("change", onSkyChange);

        const nightSkyFolder = this._nightSkyGuiFolder = skyFolder.addFolder({
            title: "Night / stars",
            expanded: false,
        });
        addConfigSectionBlade({
            folder: nightSkyFolder,
            title: "Night appearance",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_SKY_NIGHT_INFO },
            reset: {
                target: this.config.sky as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createCloudFieldSkyConfig();
                    return {
                        stars_enabled: defaults.stars_enabled,
                        stars_intensity: defaults.stars_intensity,
                        stars_density: defaults.stars_density,
                        stars_twinkle: defaults.stars_twinkle,
                        stars_scale: defaults.stars_scale,
                    };
                },
                tooltip: "Reset night sky and stars",
                onReset: onSkyChange,
            },
        });
        this._legacyStarGuiItems.push(
            nightSkyFolder.addInput(this.config.sky, "stars_enabled", { label: "Cloud stars (legacy)" }).on("change", onSkyChange),
            nightSkyFolder.addInput(this.config.sky, "stars_intensity", { label: "star intensity", min: 0, max: 4, step: 0.01 }).on("change", onSkyChange),
            nightSkyFolder.addInput(this.config.sky, "stars_density", { label: "star density", min: 0, max: 1, step: 0.01 }).on("change", onSkyChange),
            nightSkyFolder.addInput(this.config.sky, "stars_twinkle", { label: "twinkle", min: 0, max: 1, step: 0.01 }).on("change", onSkyChange),
            nightSkyFolder.addInput(this.config.sky, "stars_scale", { label: "star scale", min: 0.2, max: 3, step: 0.01 }).on("change", onSkyChange),
        );

        addConfigSectionBlade({
            folder: skyFolder,
            title: "Sun",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_SKY_SUN_INFO },
            reset: {
                target: this.config.sky as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createCloudFieldSkyConfig();
                    return {
                        sun_enabled: defaults.sun_enabled,
                        sun_intensity: defaults.sun_intensity,
                        sun_size: defaults.sun_size,
                        sun_glow: defaults.sun_glow,
                    };
                },
                tooltip: "Reset sun rendering",
                onReset: onSkyChange,
            },
        });
        skyFolder.addInput(this.config.sky, "sun_enabled", { label: "sun" }).on("change", onSkyChange);
        skyFolder.addInput(this.config.sky, "sun_intensity", { label: "sun intensity", min: 0, max: 4, step: 0.01 }).on("change", onSkyChange);
        skyFolder.addInput(this.config.sky, "sun_size", { label: "sun size", min: 0.25, max: 4, step: 0.01 }).on("change", onSkyChange);
        skyFolder.addInput(this.config.sky, "sun_glow", { label: "sun glow", min: 0, max: 2, step: 0.01 }).on("change", onSkyChange);

        const auroraFolder = cloudFolder.addFolder({
            title: "Aurora behind clouds (experimental)",
            expanded: false,
        });
        skyExperimentalFolders.push(auroraFolder);
        addConfigDescriptionList({ folder: auroraFolder, expanded: false, items: CLOUD_FIELD_AURORA_INFO });
        addConfigResetButton({
            folder: auroraFolder,
            target: this.config.sky as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createCloudFieldSkyConfig();
                return {
                    aurora_enabled: defaults.aurora_enabled,
                    aurora_intensity: defaults.aurora_intensity,
                    aurora_speed: defaults.aurora_speed,
                    aurora_scale: defaults.aurora_scale,
                    aurora_quality: defaults.aurora_quality,
                };
            },
            tooltip: "Reset CloudField aurora",
            onReset: onSkyChange,
        });
        addConfigEnableBinding({
            folder: auroraFolder,
            model: this.config.sky as unknown as Record<string, any>,
            key: "aurora_enabled",
            onChange: onSkyChange,
            tooltip: "Включает экспериментальное сияние позади облачного слоя",
        });
        auroraFolder.addInput(this.config.sky, "aurora_quality", {
            label: "quality",
            options: { low: "low", medium: "medium", high: "high" },
        }).on("change", onSkyChange);
        auroraFolder.addInput(this.config.sky, "aurora_intensity", { label: "intensity", min: 0, max: 4, step: 0.01 }).on("change", onSkyChange);
        auroraFolder.addInput(this.config.sky, "aurora_speed", { label: "speed", min: 0, max: 1, step: 0.001 }).on("change", onSkyChange);
        auroraFolder.addInput(this.config.sky, "aurora_scale", { label: "scale (lower = larger)", min: 0.05, max: 3, step: 0.01 }).on("change", onSkyChange);
        syncSkyGui();

        const stateFolder = cloudFolder.addFolder({
            title: CLOUD_FIELD_GUI.stateFieldFolder,
            expanded: false,
        });
        addConfigDescriptionList({
            folder: stateFolder,
            expanded: false,
            items: CLOUD_FIELD_STATE_INFO,
            model: this._runtime,
            monitors: CLOUD_FIELD_STATE_MONITORS,
        });
        addConfigResetButton({
            folder: stateFolder,
            target: this.config.state_field as unknown as Record<string, any>,
            getDefaults: () => createCloudFieldStateConfig(),
            tooltip: "Reset experimental Cloud State Field",
            onReset: () => {
                this._normalizeConfigInPlace();
                this.saveConfig();
                syncStateGui();
                (stateFolder as any).refresh?.();
            },
        });
        const statePresetFolder = stateFolder;
        addConfigSectionBlade({
            folder: statePresetFolder,
            title: "Presets",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_STATE_PRESET_INFO },
        });
        statePresetFolder.addButton({ title: "balanced v1" }).on("click", () => {
            Object.assign(this.config, {
                screen_mode: "source_world",
                screen_quality: "medium",
                screen_scale: 0.5,
            } as Partial<CloudFieldConfig>);
            Object.assign(this.config.state_field, createCloudFieldStateConfig(), {
                enabled: true,
                resolution: 256,
                update_hz: 20,
                debug_map_enabled: true,
            });
            refreshScreenGui();
            syncStateGui();
            (stateFolder as any).refresh?.();
        });
        addConfigSectionBlade({
            folder: stateFolder,
            title: "Симуляция поля",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_STATE_INFO },
        });
        addConfigEnableBinding({
            folder: stateFolder,
            model: this.config.state_field as unknown as Record<string, any>,
            key: "enabled",
            onChange: onStateChange,
            tooltip: "Включает симуляцию общего поля состояния облаков",
        });
        stateGuiItems.push(stateFolder.addInput(this.config.state_field, "resolution", {
            label: "resolution",
            options: { "128": 128, "256": 256, "512": 512 },
        }).on("change", onStateChange));
        stateGuiItems.push(stateFolder.addInput(this.config.state_field, "update_hz", {
            label: "update rate",
            min: 5,
            max: 60,
            step: 1,
        }).on("change", onStateChange));
        stateGuiItems.push(stateFolder.addInput(this.config.state_field, "refill_speed", {
            label: "refill",
            min: 0,
            max: 0.5,
            step: 0.001,
        }).on("change", onStateChange));
        const stateIslandFlowFolder = stateFolder.addFolder({
            title: "Island flow obstacles (Острова)",
            expanded: false,
        });
        stateGuiItems.push(stateIslandFlowFolder);
        addConfigDescriptionList({
            folder: stateIslandFlowFolder,
            expanded: false,
            items: CLOUD_FIELD_STATE_ISLAND_FLOW_INFO,
            model: this._runtime,
            monitors: CLOUD_FIELD_STATE_ISLAND_FLOW_MONITORS,
            lazyMonitors: true,
        });
        addConfigResetButton({
            folder: stateIslandFlowFolder,
            target: this.config.state_field as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createCloudFieldStateConfig();
                return {
                    island_obstacles_enabled: defaults.island_obstacles_enabled,
                    island_obstacle_limit: defaults.island_obstacle_limit,
                    island_obstacle_padding: defaults.island_obstacle_padding,
                    island_obstacle_strength: defaults.island_obstacle_strength,
                };
            },
            tooltip: "Reset Island flow obstacles",
            onReset: onStateChange,
        });
        addConfigEnableBinding({
            folder: stateIslandFlowFolder,
            model: this.config.state_field as unknown as Record<string, any>,
            key: "island_obstacles_enabled",
            onChange: onStateChange,
            tooltip: "Добавляет острова как 2.5D-препятствия в общее поле состояния",
        });
        stateIslandFlowFolder.addInput(this.config.state_field, "island_obstacle_limit", {
            label: "island cap",
            min: 1,
            max: 8,
            step: 1,
        }).on("change", scheduleStateObstacleChange);
        stateIslandFlowFolder.addInput(this.config.state_field, "island_obstacle_padding", {
            label: "flow padding",
            min: 0.05,
            max: 1.5,
            step: 0.01,
        }).on("change", scheduleStateObstacleChange);
        stateIslandFlowFolder.addInput(this.config.state_field, "island_obstacle_strength", {
            label: "flow strength",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", scheduleStateObstacleChange);
        addLabeledSectionBlade({
            folder: stateFolder,
            title: "Visual check",
            accent: CLOUD_FIELD_GUI.accent,
            tooltip: "Shader view of the active state channels",
        });
        stateGuiItems.push(stateFolder.addInput(this.config.state_field, "debug_view", {
            label: "debug view",
            options: {
                final: "final",
                coverage: "coverage",
                cloud_type: "cloud_type",
                obstacles: "obstacles",
            },
        }).on("change", onStateChange));
        addLabeledSectionBlade({
            folder: stateFolder,
            title: "GPU debug map",
            accent: CLOUD_FIELD_GUI.accent,
            tooltip: "State texture, camera frustum, hero motion and wind without CPU readback",
        });
        const stateMapBinding = stateFolder.addInput(this.config.state_field, "debug_map_enabled", {
            label: "debug map",
        }).on("change", onStateChange);
        stateGuiItems.push(stateMapBinding);
        this._disposeQuickControlTargets.push(registerSunFlyQuickControlTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.cloudStateMap,
            {
                root: options.gui as unknown as FolderApi,
                ancestors: [...parentAncestors, folder, stateFolder],
                target: stateMapBinding,
            },
        ));
        syncStateGui();

        const shapeFolder = appearanceFolder;
        addConfigSectionBlade({
            folder: shapeFolder,
            title: "Shape advanced",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_SHAPE_INFO },
            reset: {
                target: this.config as unknown as Record<string, any>,
                getDefaults: () => pickCloudFieldDefaults(CLOUD_SCREEN_SHAPE_RESET_KEYS),
                tooltip: "Reset Shape advanced defaults",
                onReset: refreshScreenGui,
            },
        });
        addWorldInput(shapeFolder.addInput(this.config, "screen_density_model", {
            label: "cloud_model",
            options: { source: "source", signed_lod: "signed_lod" },
        }).on("change", onChange));
        addWorldInput(shapeFolder.addInput(this.config, "screen_height_softness", { label: "height_soft", min: 0, max: 1, step: 0.001 }).on("change", onChange));
        addWorldInput(shapeFolder.addInput(this.config, "frequency", { label: "frequency", min: 0.001, max: 0.2, step: 0.001 }).on("change", onChange));
        addWorldInput(shapeFolder.addInput(this.config, "screen_detail", { label: "detail", min: 0, max: 2, step: 0.01 }).on("change", onChange));

        const lightFolder = cloudFolder.addFolder({ title: "Lighting advanced", expanded: false });
        addConfigDescriptionList({
            folder: lightFolder,
            expanded: false,
            items: CLOUD_FIELD_LIGHT_INFO,
        });
        addConfigResetButton({
            folder: lightFolder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => pickCloudFieldDefaults(CLOUD_SCREEN_LIGHT_RESET_KEYS),
            tooltip: "Reset lighting defaults",
            onReset: refreshScreenGui,
        });
        addWorldInput(lightFolder.addInput(this.config, "screen_mood", { label: "mood (mouse_y)", min: 0, max: 1, step: 0.001 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "screen_light", { label: "light", min: 0, max: 4, step: 0.01 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "screen_shadow", { label: "shadow", min: 0, max: 1, step: 0.01 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "screen_depth_bias", { label: "depth_bias", min: 0, max: 2, step: 0.001 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "screen_dither_strength", { label: "dither", min: 0, max: 1, step: 0.001 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "screen_sun_glow", { label: "sun_glow", min: 0, max: 3, step: 0.01 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "screen_sun_flare", { label: "sun_flare", min: 0, max: 3, step: 0.01 }).on("change", onChange));
        syncModeGui();

        return folder;
    }

    saveConfig() {
        this._normalizeConfigInPlace();
        options.Set(CONFIG_KEY, this.config);
    }

    syncScreenRuntime(state: CloudScreenRuntimeState) {
        this._runtime.screen_pass_enabled = state.enabled;
        this._runtime.screen_mode = state.mode;
        this._runtime.screen_scale = state.scale;
        this._runtime.screen_steps = state.steps;
        this._runtime.screen_render_w = state.renderWidth;
        this._runtime.screen_render_h = state.renderHeight;
        this._runtime.screen_depth_ok = state.depthOk;
        this._runtime.screen_cloud_ms = state.cloudMs;
        this._runtime.state_enabled = state.stateEnabled === true;
        this._runtime.state_resolution = state.stateResolution ?? 0;
        this._runtime.state_world_size = state.stateWorldSize ?? 0;
        this._runtime.state_updates = state.stateUpdates ?? 0;
        this._runtime.state_update_ms = state.stateUpdateMs ?? 0;
        this._runtime.state_memory_kib = state.stateMemoryKiB ?? 0;
        this._runtime.state_obstacles = state.stateObstacleCount ?? 0;
        this._runtime.island_requested = state.islandRequested === true;
        this._runtime.island_mask_ready = state.islandMaskAvailable === true;
        this._runtime.island_depth_safe = state.islandDepthCapSafe === true;
        this._runtime.island_available = state.islandAvailable === true;
        this._runtime.island_active = state.islandActive === true;
        this._runtime.upper_camera_visible = state.upperCameraVisible !== false;
        this._runtime.island_camera_visible = state.islandCameraVisible === true;
        this._runtime.cloud_march_culled = state.cloudMarchCulled === true;
        if (this._intervalRepresentationFolder?.expanded === true) {
            this._refreshIntervalPanelTextRows();
        }
    }

    getStateMapWorldSize() {
        return Math.max(0, Number(this._runtime.state_world_size) || 0);
    }

    /** Стабильная ссылка на runtime-срез; поля обновляются in-place per frame. */
    get screenRuntimeSnapshot(): CloudFieldScreenRuntimeSnapshot {
        return this._runtime;
    }

    private _worldLayerProviders: readonly WorldLayerSnapshotProvider[] | null = null;

    /** Read-only snapshot-провайдеры Upper/Island для общего registry; лениво. */
    get worldLayerSnapshotProviders(): readonly WorldLayerSnapshotProvider[] {
        if (!this._worldLayerProviders) {
            this._worldLayerProviders = [
                new CloudFieldWorldLayerAdapter(this, "upper"),
                new CloudFieldWorldLayerAdapter(this, "island"),
            ];
        }
        return this._worldLayerProviders;
    }

    releaseHeavyResources() {
        this._disposeBoundsDebug();
        this._runtime.screen_pass_enabled = false;
    }

    update(_delta: number, heroWorldPos: Vector3 | null | undefined = null) {
        this._skyTimeState.update(
            Math.max(0, _delta),
            this.config.sky_time,
            this.config.screen_sun_elevation,
            this.config.screen_sun_azimuth,
        );
        this.visible = this.config.enabled;
        if (!this.config.enabled) {
            if (this._solarPathDebug) this._solarPathDebug.visible = false;
            this.releaseHeavyResources();
            return;
        }

        this._updateRootTransform();
        this._updateSolarPathDebug(heroWorldPos);
        this._updateBoundsDebug();
    }

    /** Обычная fullscreen-field Folder: demand-интервалы и Representation. */
    private _buildIntervalsPanel(panel: FolderApi) {
        this._intervalPanelTextRows.splice(0).forEach((row) => row.dispose());
        decorateTweakpaneFolder(panel, CLOUD_FIELD_GUI.accent);
        addConfigDescriptionList({ folder: panel, expanded: false, items: CLOUD_FIELD_INTERVALS_INFO });
        addConfigDebugToggle({
            folder: panel,
            model: this.config as unknown as Record<string, any>,
            key: "screen_bounds_debug",
            tooltip: "CloudField Far and Shadow / LOD world bounds",
            legend: CLOUD_FIELD_BOUNDS_DEBUG_LEGEND,
            propagateToAncestors: true,
            onChange: () => this.applyGuiConfig(),
        });
        addConfigResetButton({
            folder: panel,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => pickCloudFieldDefaults(CLOUD_INTERVAL_SPATIAL_RESET_KEYS),
            tooltip: "Reset only CloudField demand and spatial intervals",
            onReset: () => this.applyGuiConfig(),
        });

        const representation = this.chunkRepresentationProvider;
        const intervalStatus = {
            get upperDemand() {
                const snapshot = representation.getCloudFieldChunkRepresentationSnapshot();
                return snapshot.upperPlanned ? "planned" : "off by mode / experiment";
            },
            get islandDemand() {
                const snapshot = representation.getCloudFieldChunkRepresentationSnapshot();
                if (!snapshot.islandRequested) return "not requested";
                return snapshot.islandAvailable ? "requested · source available" : "requested · source unavailable";
            },
            get quality() {
                const snapshot = representation.getCloudFieldChunkRepresentationSnapshot();
                return `${snapshot.screenScale} scale · ${snapshot.screenSteps} steps`;
            },
        };

        addLabeledSectionBlade({ folder: panel, title: "Upper / Island demand", accent: CLOUD_FIELD_GUI.accent });
        panel.addMonitor(intervalStatus as any, "upperDemand", { label: "Upper demand · read-only" });
        panel.addMonitor(intervalStatus as any, "islandDemand", { label: "Island demand · read-only" });
        panel.addMonitor(this._runtime, "screen_pass_enabled", { label: "screen pass · read-only" });
        panel.addMonitor(this._runtime, "island_active", { label: "island active · read-only" });

        addLabeledSectionBlade({ folder: panel, title: "Camera visibility", accent: CLOUD_FIELD_GUI.accent });
        panel.addMonitor(this._runtime, "upper_camera_visible", { label: "Upper visible · read-only" });
        panel.addMonitor(this._runtime, "island_camera_visible", { label: "Island visible · read-only" });
        panel.addMonitor(this._runtime, "cloud_march_culled", { label: "March culled · read-only" });

        addLabeledSectionBlade({ folder: panel, title: "Quality", accent: CLOUD_FIELD_GUI.accent });
        panel.addMonitor(intervalStatus as any, "quality", { label: "screen quality · read-only" });
        panel.addMonitor(this.config as any, "screen_far_chunks", { label: "far demand, cells · read-only" });
        panel.addMonitor(this.config as any, "screen_lod_chunks", { label: "LOD demand, cells · read-only" });

        const representationFolder = panel.addFolder({ title: "Representation", expanded: false });
        this._intervalRepresentationFolder = representationFolder;
        this._intervalRepresentationSnapshot = representation.getCloudFieldChunkRepresentationSnapshot();
        representationFolder.on("fold", () => {
            if (representationFolder.expanded) this._refreshIntervalPanelTextRows();
        });
        addConfigDescriptionList({ folder: representationFolder, expanded: false, items: CLOUD_FIELD_REPRESENTATION_INFO });
        const addRepresentationRow = (label: string, getValue: () => string) => {
            const row = addTweakpaneTextRow({
                folder: representationFolder,
                label,
                preserveRackOrder: true,
                getValue,
            });
            if (row) this._intervalPanelTextRows.push(row);
        };
        const readSnapshot = () => this._intervalRepresentationSnapshot
            ?? representation.getCloudFieldChunkRepresentationSnapshot();
        const reasonRu = (reason: string) => {
            const value = reason.trim();
            if (!value) return "Нет runtime-свидетельства";
            if (/[Ѐ-ӿ]/.test(value)) return value;
            if (value === "CloudField is disabled") return "CloudField выключен";
            if (value === "Schematic representation host is not attached") {
                return "Хост Schematic-представления не подключён";
            }
            const disabled = value.match(/^(.+) is disabled$/i);
            return disabled ? `${disabled[1]} выключен` : `Техническая причина владельца: ${value}`;
        };
        addRepresentationRow("Owner / Layer", () => {
            const snapshot = readSnapshot();
            return `${snapshot.ownerId} / ${snapshot.layerId}`;
        });
        addRepresentationRow("Spatial Type", () => readSnapshot().spatialType);
        addRepresentationRow("Maximum LOD", () => {
            const snapshot = readSnapshot();
            return `${snapshot.maximumSupportedLodCount} levels · max index ${snapshot.maximumSupportedLodIndex}`;
        });
        addRepresentationRow("Active LOD", () => {
            const snapshot = readSnapshot();
            return `${snapshot.activeLodCount} levels · active max index ${snapshot.activeMaximumLodIndex}`;
        });
        addRepresentationRow("Production", () => {
            const snapshot = readSnapshot();
            return snapshot.productionAvailable
                ? `Available · ${snapshot.stages.find(stage => stage.id === "production")?.evidence ?? "fullscreen pass"}`
                : `Unavailable · ${reasonRu(snapshot.productionUnavailableReason)}`;
        });
        addRepresentationRow("Simplified", () => {
            const snapshot = readSnapshot();
            if (!snapshot.productionAvailable) return `Unavailable · ${reasonRu(snapshot.productionUnavailableReason)}`;
            return `${snapshot.simplifiedActive ? "Available · Active" : "Available"} · ${snapshot.stages.find(stage => stage.id === "simplified")?.evidence ?? "the same reduced-quality pass"}`;
        });
        addRepresentationRow("Schematic", () => {
            const snapshot = readSnapshot();
            return snapshot.schematicAvailable
                ? `Available · ${snapshot.stages.find(stage => stage.id === "schematic")?.evidence ?? "vertical bounds"}`
                : `Unavailable · ${reasonRu(snapshot.schematicUnavailableReason)}`;
        });
        addRepresentationRow("Runtime Evidence", () => {
            const snapshot = readSnapshot();
            const effective = snapshot.effectiveAvailable
                ? snapshot.effectiveMode
                : `${snapshot.effectiveMode} unavailable: ${reasonRu(snapshot.effectiveUnavailableReason)}`;
            return `effective ${effective} · topology ${snapshot.topologyRevision}`;
        });
    }

    private _refreshIntervalPanelTextRows() {
        this._intervalRepresentationSnapshot = this.chunkRepresentationProvider
            .getCloudFieldChunkRepresentationSnapshot();
        this._intervalPanelTextRows.forEach((row) => row.refresh());
    }

    dispose() {
        if (this._stateObstacleApplyTimer !== null) {
            clearTimeout(this._stateObstacleApplyTimer);
            this._stateObstacleApplyTimer = null;
        }
        this._disposeQuickControlTargets.splice(0).forEach((dispose) => dispose());
        this._intervalPanelTextRows.splice(0).forEach((row) => row.dispose());
        this._intervalRepresentationFolder = null;
        this._intervalRepresentationSnapshot = null;
        this._configListeners.clear();
        this._disposeBoundsDebug();
        if (this._solarPathDebug) {
            this.remove(this._solarPathDebug);
            this._solarPathDebug.dispose();
            this._solarPathDebug = null;
        }
        this.removeFromParent();
        this._folder = null;
        this._skyTimeGuiFolder = null;
        this._skyGuiFolder = null;
        this._nightSkyGuiFolder = null;
        this._legacyStarGuiItems.length = 0;
    }

    private _updateRootTransform() {
        const shift = this.worldField.getFieldShiftWorld(1, this._rootShift);
        this.position.set(
            this.worldField.origin.x + shift.x,
            this.worldField.origin.y,
            this.worldField.origin.z + shift.z,
        );
    }

    private _updateSolarPathDebug(heroWorldPos: Vector3 | null | undefined) {
        const debugConfig = this.config.sky_path_debug;
        if (!debugConfig.enabled) {
            if (this._solarPathDebug) this._solarPathDebug.visible = false;
            return;
        }
        if (!this._solarPathDebug) {
            this._solarPathDebug = new CloudFieldSolarPathDebug();
            this.add(this._solarPathDebug);
        }
        // CloudField itself follows the virtual-world shift. The solar sphere is
        // player-centred, so convert the stable world-space Hero anchor to this
        // unrotated group's local coordinates without allocating a temporary.
        this._solarPathDebugCenter
            .copy(heroWorldPos ?? this.worldField.origin)
            .sub(this.position);
        const sun = this.getSunRuntime(this._solarPathDebugDirection);
        this._solarPathDebugRuntime.hour = sun.hour;
        this._solarPathDebug.update(
            this._solarPathDebugCenter,
            debugConfig,
            this.config.sky_time,
            this.config.screen_sun_elevation,
            this.config.screen_sun_azimuth,
            this._solarPathDebugRuntime,
        );
    }

    private _updateBoundsDebug() {
        const camera = (options as any).camera;
        const enabled = this.config.screen_bounds_debug
            && this.config.screen_enabled
            && this.config.screen_mode === "source_world"
            && camera
            && typeof camera.getWorldPosition === "function";
        if (!enabled) {
            this._disposeBoundsDebug();
            return;
        }

        this._ensureBoundsDebug();
        if (!this._boundsDebugRoot || !this._farBoundsDebug || !this._lodBoundsDebug) return;

        camera.updateMatrixWorld?.();
        camera.getWorldPosition(this._debugCameraWorld);
        const verticalBounds = resolveCloudFieldVerticalBounds(
            this.config,
            0,
            this.worldField.amplitude,
            this._debugVerticalBounds,
        );
        this._boundsDebugRoot.position.set(
            this._debugCameraWorld.x - this.position.x,
            verticalBounds.center,
            this._debugCameraWorld.z - this.position.z,
        );

        const chunkSize = Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1);
        const farRadius = Math.max(chunkSize * 2, this.config.screen_far_chunks * chunkSize);
        const lodRadius = Math.max(chunkSize, this.config.screen_lod_chunks * chunkSize);
        const slabHeight = Math.max(0.05, this.config.height);
        this._farBoundsDebug.scale.set(farRadius, slabHeight, farRadius);
        this._lodBoundsDebug.scale.set(lodRadius, slabHeight, lodRadius);
    }

    private _ensureBoundsDebug() {
        if (this._boundsDebugRoot) return;

        const root = new Group();
        root.name = "CloudFieldBoundsDebug";
        const far = new Group();
        far.name = "CloudFieldFarBoundsDebug";
        const lod = new Group();
        lod.name = "CloudFieldLodBoundsDebug";
        const geometry = new CylinderGeometry(1, 1, 1, 64, 1, false);

        const addShell = (
            target: Group,
            color: string,
            fillOpacity: number,
            wireOpacity: number,
            renderOrder: number,
        ) => {
            const fill = new Mesh(geometry, new MeshBasicMaterial({
                color,
                transparent: true,
                opacity: fillOpacity,
                depthTest: true,
                depthWrite: false,
                side: DoubleSide,
                toneMapped: false,
            }));
            fill.name = `${target.name}Fill`;
            fill.frustumCulled = false;
            fill.renderOrder = renderOrder;
            const wire = new Mesh(geometry, new MeshBasicMaterial({
                color,
                transparent: true,
                opacity: wireOpacity,
                depthTest: true,
                // Линия пишет depth только на своей геометрии: cloud pass не
                // перекрывает границу, но полупрозрачная заливка не режет тучи.
                depthWrite: true,
                side: DoubleSide,
                wireframe: true,
                toneMapped: false,
            }));
            wire.name = `${target.name}Wire`;
            wire.frustumCulled = false;
            wire.renderOrder = renderOrder + 1;
            target.add(fill, wire);
        };

        addShell(far, CLOUD_FIELD_BOUNDS_DEBUG_COLORS.far, 0.035, 0.46, 70);
        addShell(lod, CLOUD_FIELD_BOUNDS_DEBUG_COLORS.lod, 0.055, 0.58, 72);
        root.add(far, lod);
        this.add(root);
        this._boundsDebugRoot = root;
        this._boundsDebugGeometry = geometry;
        this._farBoundsDebug = far;
        this._lodBoundsDebug = lod;
    }

    private _disposeBoundsDebug() {
        if (!this._boundsDebugRoot) return;
        this._boundsDebugRoot.traverse((object: any) => {
            if (!object?.isMesh) return;
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            materials.forEach((material: any) => material?.dispose?.());
        });
        this._boundsDebugRoot.removeFromParent();
        this._boundsDebugGeometry?.dispose();
        this._boundsDebugRoot = null;
        this._boundsDebugGeometry = null;
        this._farBoundsDebug = null;
        this._lodBoundsDebug = null;
    }

    private _normalizeConfigInPlace() {
        // Tweakpane bindings nested state_field должны сохранять ссылку:
        // normalizeCloudFieldConfig возвращает новый объект, поэтому merge делаем in-place.
        const stateConfig = this.config.state_field;
        const skyTimeConfig = this.config.sky_time;
        const skyConfig = this.config.sky;
        const appearanceConfig = this.config.appearance;
        const volumeAppearanceConfig = this.config.volume_appearance;
        const islandCloudsConfig = this.config.island_clouds;
        const skyPathDebugConfig = this.config.sky_path_debug;
        const normalized = normalizeCloudFieldConfig(this.config);
        Object.assign(this.config, normalized);
        if (stateConfig) {
            Object.assign(stateConfig, normalized.state_field);
            this.config.state_field = stateConfig;
        }
        if (skyTimeConfig) {
            Object.assign(skyTimeConfig, normalized.sky_time);
            this.config.sky_time = skyTimeConfig;
        }
        if (skyConfig) {
            Object.assign(skyConfig, normalized.sky);
            this.config.sky = skyConfig;
        }
        if (appearanceConfig) {
            normalizeCloudFieldAppearanceConfigInPlace(appearanceConfig, normalized.appearance);
            this.config.appearance = appearanceConfig;
        }
        if (volumeAppearanceConfig) {
            normalizeCloudFieldVolumeAppearanceConfigInPlace(
                volumeAppearanceConfig,
                normalized.volume_appearance,
            );
            this.config.volume_appearance = volumeAppearanceConfig;
        }
        if (islandCloudsConfig) {
            Object.assign(islandCloudsConfig, normalized.island_clouds);
            this.config.island_clouds = islandCloudsConfig;
        }
        if (skyPathDebugConfig) {
            Object.assign(skyPathDebugConfig, normalized.sky_path_debug);
            this.config.sky_path_debug = skyPathDebugConfig;
        }
    }
}
