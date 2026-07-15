import {
    BufferGeometry,
    Color,
    CylinderGeometry,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    InstancedMesh,
    MathUtils,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    Quaternion,
    ShaderMaterial,
    SphereGeometry,
    Vector2,
    Vector3,
} from "three";
import { FolderApi } from "tweakpane";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableBinding,
    addConfigEnableToggle,
    addConfigResetButton,
    addLabeledSectionBlade,
} from "../../../../base/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "../../../../base/tweakpane/TweakpaneSectionTools";
import options from "../../options";
import type { MorphMeshEnvironmentConfig } from "../MorphMesh/MorphMeshEnvironmentConfig";
import { WorldField } from "../WorldField/WorldField";
import {
    CLOUD_FIELD_SCREEN_FAR_CHUNKS_MAX,
    CLOUD_FIELD_SCREEN_WINDOW_MAX,
    CLOUD_FIELD_SCREEN_QUALITY_STEPS,
    applyCloudFieldVolumeProfile,
    captureCloudFieldVolumeProfile,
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
    type CloudFieldVolumeProfileId,
    type CloudFieldVerticalBounds,
} from "./CloudFieldConfig";
import { createCloudFieldStateConfig } from "./CloudFieldStateConfig";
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
    CLOUD_FIELD_ISLAND_CLOUDS_INFO,
    CLOUD_FIELD_ISLAND_MONITORS,
    CLOUD_FIELD_GUI,
    CLOUD_FIELD_LIGHT_INFO,
    CLOUD_FIELD_PRESET_INFO,
    CLOUD_FIELD_PROFILE_GEOMETRY_CONTROLS,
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
    CLOUD_FIELD_STATE_MONITORS,
    CLOUD_FIELD_STATE_PRESET_INFO,
    CLOUD_FIELD_VOLUME_APPEARANCE_CONTROLS,
    CLOUD_FIELD_VOLUME_APPEARANCE_INFO,
    CLOUD_FIELD_VOLUME_DAY_PALETTE_INFO,
    CLOUD_FIELD_VOLUME_NIGHT_PALETTE_INFO,
    CLOUD_FIELD_VOLUME_PROFILE_OPTIONS,
    CLOUD_FIELD_VOLUME_UNDERSIDE_INFO,
} from "./CloudFieldGuiMeta";
import {
    CLOUD_FIELD_SOLAR_PATH_DEBUG_LEGEND,
    CloudFieldSolarPathDebug,
} from "./CloudFieldSolarPathDebug";
import { CloudFieldMap, CloudFieldMapState, sampleCloudField2D } from "./CloudFieldMap";
import {
    registerSunFlyQuickControlTarget,
    SUNFLY_QUICK_CONTROL_TARGETS,
} from "../QuickControls/SunFlyQuickControlNavigation";

const CONFIG_KEY = "cloud_field_config_v2";
const _identityQuaternion = new Quaternion();
const PI2 = Math.PI * 2;
const CLOUD_SCREEN_MAIN_RESET_KEYS: (keyof CloudFieldConfig)[] = [
    "enabled",
    "screen_enabled",
    "screen_clouds_enabled",
    "screen_mode",
    "screen_quality",
    "screen_steps",
    "screen_scale",
    "screen_far",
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
    "preview_enabled",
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
    "screen_bounds_debug",
    "chunk_window",
    "edge_fade_chunks",
    "preview_enabled",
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
    Omit<CloudFieldVolumeAppearanceConfig, "profiles" | "stable">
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

function clamp01(value: number) {
    return Math.min(1, Math.max(0, value));
}

function smoothstep(edge0: number, edge1: number, value: number) {
    if (edge1 <= edge0) return value >= edge1 ? 1 : 0;
    const t = clamp01((value - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
}

function hash01(x: number, z: number, salt: number) {
    const v = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453123;
    return v - Math.floor(v);
}

function normalizeOddWindow(value: number) {
    const n = Math.max(1, Math.floor(value));
    return n % 2 === 0 ? n + 1 : n;
}

// Мягкий облачный слой: стопка квадов над density-map.
// Макро-форма берётся из той же field-space карты (uMap), деталь — собственный value-noise FBM
// с domain warp; edge fade считается от непрерывной позиции героя, а не от snapped chunk-center.
const CLOUD_SOFT_VERTEX = `
    uniform vec2 uFieldCenter;
    uniform float uHeight;
    attribute float aLayer;
    varying vec2 vFieldPos;
    varying float vLayer;
    void main() {
        vLayer = aLayer;
        vFieldPos = position.xz + uFieldCenter;
        vec3 p = position;
        p.y += (aLayer - 0.5) * uHeight;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }
`;

const CLOUD_SOFT_FRAGMENT = `
    uniform sampler2D uMap;
    uniform vec2 uMapMin;
    uniform float uMapSize;
    uniform vec2 uFadeCenter;
    uniform float uFadeInner;
    uniform float uFadeOuter;
    uniform float uTime;
    uniform float uOpacity;
    uniform float uDetail;
    uniform float uWarp;
    uniform float uDrift;
    uniform float uDetailScale;
    uniform float uSoftness;
    uniform float uLight;
    uniform vec3 uColorLow;
    uniform vec3 uColorMid;
    uniform vec3 uColorHigh;
    varying vec2 vFieldPos;
    varying float vLayer;

    float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
    }

    float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash12(i);
        float b = hash12(i + vec2(1.0, 0.0));
        float c = hash12(i + vec2(0.0, 1.0));
        float d = hash12(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    float fbm4(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
            v += amp * valueNoise(p);
            p = p * 2.03 + 11.7;
            amp *= 0.5;
        }
        return v;
    }

    void main() {
        float fadeDist = max(abs(vFieldPos.x - uFadeCenter.x), abs(vFieldPos.y - uFadeCenter.y));
        float windowFade = 1.0 - smoothstep(uFadeInner, uFadeOuter, fadeDist);
        if (windowFade <= 0.004) discard;

        vec2 uv = (vFieldPos - uMapMin) / max(0.0001, uMapSize);
        float macro = texture2D(uMap, uv).g;
        if (macro <= 0.01) discard;

        vec2 wind = uTime * uDrift * vec2(0.9, -0.6);
        vec2 p = vFieldPos * uDetailScale;
        vec2 warp = vec2(fbm4(p * 0.5 + wind), fbm4(p * 0.5 + 7.31 - wind)) - 0.5;
        float detail = fbm4(p + warp * uWarp * 2.0 + wind * 1.6);

        float vertical = 1.0 - abs(vLayer * 2.0 - 1.0);
        float body = macro * (0.62 + (detail - 0.5) * uDetail);
        body *= smoothstep(0.05, 0.6, vertical + (detail - 0.5) * 0.5);
        float alpha = smoothstep(0.12, 0.12 + max(0.02, uSoftness), body);
        alpha *= windowFade * uOpacity * (0.4 + vertical * 0.35);
        if (alpha <= 0.008) discard;

        float lit = texture2D(uMap, uv + vec2(-1.5, 1.5) / max(0.0001, uMapSize)).g;
        float lightK = clamp(0.55 + (macro - lit) * 2.4 * uLight + (vLayer - 0.5) * 0.5, 0.0, 1.0);
        vec3 col = mix(uColorLow, uColorMid, lightK);
        col = mix(col, uColorHigh, smoothstep(0.72, 1.0, lightK) * 0.6);

        gl_FragColor = vec4(col, alpha);
    }
`;

type CloudCluster = {
    center_x: number;
    center_z: number;
    min_x: number;
    max_x: number;
    min_z: number;
    max_z: number;
    weight: number;
    variation: number;
    cells: number;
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
    islandRequested?: boolean;
    islandMaskAvailable?: boolean;
    islandDepthCapSafe?: boolean;
    islandAvailable?: boolean;
    islandActive?: boolean;
};

export class CloudField extends Group {
    private readonly _disposeQuickControlTargets: Array<() => void> = [];
    private readonly _configListeners = new Set<() => void>();
    static guiFolder: FolderApi | null = null;

    readonly worldField: WorldField;
    readonly map = new CloudFieldMap();
    config: CloudFieldConfig;

    private _mesh: InstancedMesh | null = null;
    private _material: MeshBasicMaterial | null = null;
    private _geometry: SphereGeometry | null = null;
    private _softMesh: Mesh | null = null;
    private _softMaterial: ShaderMaterial | null = null;
    private _softGeometry: BufferGeometry | null = null;
    private _softLayoutKey = "";
    private _visualTime = 0;
    private _blobCount = 0;
    // Fade blobs считается в shader от непрерывной field-позиции героя (uniforms общие на материал).
    private readonly _blobFadeUniforms = {
        uFadeCenter: { value: new Vector2() },
        uFadeInner: { value: 0 },
        uFadeOuter: { value: 1 },
    };
    private _clusterMesh: Mesh | null = null;
    private _clusterMaterial: MeshBasicMaterial | null = null;
    private _clusterGeometry: BufferGeometry | null = null;
    private _clusterStateKey = "";
    private _meshCapacity = 0;
    private _meshStateKey = "";
    private readonly _matrix = new Matrix4();
    private readonly _position = new Vector3();
    private readonly _scale = new Vector3();
    private readonly _rootShift = new Vector3();
    private readonly _heroField = new Vector2();
    private readonly _colorLow = new Color();
    private readonly _colorMid = new Color();
    private readonly _colorHigh = new Color();
    private readonly _tmpColor = new Color();
    private _previewCanvas: HTMLCanvasElement | null = null;
    private _previewCtx: CanvasRenderingContext2D | null = null;
    private _previewParent: HTMLElement | null = null;
    private _previewImage: ImageData | null = null;
    private _previewSourceCanvas: HTMLCanvasElement | null = null;
    private _previewSourceCtx: CanvasRenderingContext2D | null = null;
    private _previewSourceKey = "";
    private _previewDrawCooldown = 0;
    private _lastPreviewMarkerX = Number.NaN;
    private _lastPreviewMarkerY = Number.NaN;
    private _lastPreviewCropX = Number.NaN;
    private _lastPreviewCropY = Number.NaN;
    private _folder: FolderApi | null = null;
    private _skyTimeGuiFolder: FolderApi | null = null;
    private _skyGuiFolder: FolderApi | null = null;
    private _nightSkyGuiFolder: FolderApi | null = null;
    private _volumeWorldAltitudeInput: any = null;
    private _volumeWorldHeightInput: any = null;
    private _volumeIslandGapInput: any = null;
    private _volumeIslandDepthInput: any = null;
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
    private _solarPathDebug: CloudFieldSolarPathDebug | null = null;
    private readonly _solarPathDebugCenter = new Vector3();
    private readonly _solarPathDebugDirection = new Vector3();
    private _volumeExperimentRuntimeEnabled = false;
    private _volumeAppliedProfile: CloudFieldVolumeProfileId = "both";

    private readonly _runtime = {
        visible_n: 0,
        map_size: 0,
        map_res: 0,
        center_x: 0,
        center_z: 0,
        map_builds: 0,
        map_build_ms: 0,
        mesh_builds: 0,
        soft_builds: 0,
        screen_pass_enabled: false,
        screen_mode: "source_world",
        screen_scale: 0.5,
        screen_steps: 72,
        screen_render_w: 0,
        screen_render_h: 0,
        screen_depth_ok: false,
        screen_cloud_ms: 0,
        capacity_n: 0,
        cluster_n: 0,
        cluster_vertices: 0,
        preview_builds: 0,
        preview_draws: 0,
        state_enabled: false,
        state_resolution: 0,
        state_world_size: 0,
        state_updates: 0,
        state_update_ms: 0,
        state_memory_kib: 0,
        island_requested: false,
        island_mask_ready: false,
        island_depth_safe: false,
        island_available: false,
        island_active: false,
    };

    constructor(worldField: WorldField) {
        super();
        this.name = "CloudField";
        this.worldField = worldField;
        this.config = normalizeCloudFieldConfig(options.Read(CONFIG_KEY, createCloudFieldConfig(), true));
        this._volumeExperimentRuntimeEnabled = this.config.volume_appearance.experimental_enabled;
        this._volumeAppliedProfile = this.config.volume_appearance.profile;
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
            this.config.screen_wind = environment.wind.speed * environment.wind.cloud_speed_scale;
            this.config.screen_wind_dir = environment.wind.direction;
        } else if (this._morphWindBackup) {
            this.config.screen_wind = this._morphWindBackup.speed;
            this.config.screen_wind_dir = this._morphWindBackup.direction;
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

    getSunRuntime(out: Vector3 = new Vector3()) {
        const runtime = this._skyTimeState.runtime;
        out.set(runtime.sun_x, runtime.sun_y, runtime.sun_z).normalize();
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
        return {
            direction: out,
            color: this._sunRuntimeColor,
            intensity: this.config.sky.sun_enabled
                ? this.config.sky.sun_intensity * dayFactor
                : 0,
            hour: runtime.hour,
            dayFactor,
            elevation: runtime.sun_elevation,
            azimuth: runtime.sun_azimuth,
        };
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

    attachPreview(parent: HTMLElement | null | undefined) {
        if (!parent || this._previewParent === parent) return;
        this.detachPreview();

        this._previewParent = parent;
        if (!parent.style.position) {
            parent.style.position = "relative";
        }

        const canvas = document.createElement("canvas");
        canvas.className = "sun-fly-cloud-field-preview";
        canvas.style.position = "absolute";
        canvas.style.left = "12px";
        canvas.style.bottom = "12px";
        canvas.style.zIndex = "8";
        canvas.style.pointerEvents = "none";
        canvas.style.display = "none";
        canvas.style.border = "1px solid rgba(255,255,255,0.32)";
        canvas.style.background = "rgba(4,8,16,0.42)";
        canvas.style.imageRendering = "pixelated";
        canvas.style.boxShadow = "0 8px 24px rgba(0,0,0,0.28)";
        parent.appendChild(canvas);

        this._previewCanvas = canvas;
        this._previewCtx = canvas.getContext("2d");
    }

    detachPreview() {
        this._previewCanvas?.remove();
        this._previewCanvas = null;
        this._previewCtx = null;
        this._previewParent = null;
        this._previewImage = null;
        this._previewSourceCanvas = null;
        this._previewSourceCtx = null;
        this._previewSourceKey = "";
        this._previewDrawCooldown = 0;
        this._lastPreviewMarkerX = Number.NaN;
        this._lastPreviewMarkerY = Number.NaN;
        this._lastPreviewCropX = Number.NaN;
        this._lastPreviewCropY = Number.NaN;
    }

    applyGuiConfig() {
        this._applyConfig(true, true);
    }

    subscribeConfig(listener: () => void) {
        this._configListeners.add(listener);
        return () => this._configListeners.delete(listener);
    }

    applyQuickAppearancePatch(
        patch: Partial<Pick<CloudFieldConfig, "screen_open_sky" | "coverage" | "height" | "altitude" | "screen_fog">>,
        commit = true,
    ) {
        Object.assign(this.config, patch);
        this._syncCurrentVolumeProfileFromRoot();
        this._applyConfig(commit, commit);
    }

    applyQuickVolumeAppearancePatch(
        patch: CloudFieldVolumeAppearanceQuickPatch,
        commit = true,
    ) {
        const { experimental_enabled, profile, render_sides, ...rootPatch } = patch;
        if (typeof experimental_enabled === "boolean") {
            this._setVolumeExperimentEnabled(experimental_enabled);
        }
        const requestedProfile = profile
            ?? (render_sides === "above" || render_sides === "below" || render_sides === "both"
                ? render_sides
                : undefined);
        if (requestedProfile) this._setVolumeProfile(requestedProfile);
        Object.assign(this.config.volume_appearance, rootPatch);
        this._syncCurrentVolumeProfileFromRoot();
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

    private _syncCurrentVolumeProfileFromRoot() {
        const volume = this.config.volume_appearance;
        captureCloudFieldVolumeProfile(
            volume.experimental_enabled ? volume.profiles[volume.profile] : volume.stable,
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
            captureCloudFieldVolumeProfile(volume.stable, this.config);
            volume.experimental_enabled = true;
            applyCloudFieldVolumeProfile(this.config, volume.profiles[volume.profile]);
            if (volume.profile === "island") {
                this.config.island_clouds.experimental_enabled = true;
                this.config.island_clouds.mode = "island_only";
            }
        } else {
            captureCloudFieldVolumeProfile(volume.profiles[volume.profile], this.config);
            volume.experimental_enabled = false;
            applyCloudFieldVolumeProfile(this.config, volume.stable);
        }
        this._volumeExperimentRuntimeEnabled = enabled;
    }

    private _setVolumeProfile(profile: CloudFieldVolumeProfileId) {
        const volume = this.config.volume_appearance;
        const previous = this._volumeAppliedProfile;
        if (profile === previous) {
            volume.profile = profile;
            return;
        }
        if (volume.experimental_enabled) {
            captureCloudFieldVolumeProfile(volume.profiles[previous], this.config);
        }
        volume.profile = profile;
        volume.render_sides = profile === "above" || profile === "below" ? profile : "both";
        if (profile === "island") {
            this.config.island_clouds.experimental_enabled = true;
            this.config.island_clouds.mode = "island_only";
        } else if (previous === "island" && this.config.island_clouds.mode === "island_only") {
            this.config.island_clouds.mode = "upper_only";
        }
        if (volume.experimental_enabled) {
            applyCloudFieldVolumeProfile(this.config, volume.profiles[profile]);
        }
        this._volumeAppliedProfile = profile;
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
        this._syncVolumeProfileBindingLabels();
        if (commit) {
            options.Set(CONFIG_KEY, this.config);
            this._configListeners.forEach((listener) => listener());
        }
        this._meshStateKey = "";
        this._clusterStateKey = "";
        if (!this.config.enabled) {
            this.releaseHeavyResources();
        }
        if (refreshGui) (options.gui as any)?.refresh?.();
    }

    private _syncVolumeProfileBindingLabels() {
        const islandProfile = this.config.volume_appearance.experimental_enabled
            && this.config.volume_appearance.profile === "island";
        if (this._volumeWorldAltitudeInput) this._volumeWorldAltitudeInput.hidden = islandProfile;
        if (this._volumeWorldHeightInput) this._volumeWorldHeightInput.hidden = islandProfile;
        if (this._volumeIslandGapInput) this._volumeIslandGapInput.hidden = !islandProfile;
        if (this._volumeIslandDepthInput) this._volumeIslandDepthInput.hidden = !islandProfile;
    }

    private _trackWorldGuiItem(api: any) {
        this._worldGuiItems.push(api);
        api.disabled = this.config.screen_mode === "source_reference";
        return api;
    }

    private _addRenderBudgetGui(folder: FolderApi) {
        const onChange = () => this.applyGuiConfig();
        addConfigEnableToggle({
            folder,
            getEnabled: () => this.config.enabled === true,
            setEnabled: (enabled) => {
                this.config.enabled = enabled;
                onChange();
            },
            tooltip: "CloudField",
        });
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: CLOUD_FIELD_RENDER_BUDGET_INFO,
            model: this._runtime,
            monitors: CLOUD_FIELD_SCREEN_MONITORS,
        });
        addConfigDebugToggle({
            folder,
            model: this.config as unknown as Record<string, any>,
            key: "screen_bounds_debug",
            tooltip: "CloudField Far and Shadow / LOD world bounds",
            legend: CLOUD_FIELD_BOUNDS_DEBUG_LEGEND,
            onChange: () => this.applyGuiConfig(),
        });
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
        this._trackWorldGuiItem(folder.addInput(this.config, "preview_enabled", { label: CLOUD_FIELD_GUI.mapPreview }).on("change", onChange));
        return folder;
    }

    initGUI(parentFolder: FolderApi = options.gui as unknown as FolderApi, parentAncestors: FolderApi[] = []) {
        if (this._folder) return this._folder;
        const folder = this._folder = CloudField.guiFolder = parentFolder.addFolder({
            title: CLOUD_FIELD_GUI.folder,
            expanded: false,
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
        addConfigSectionBlade({
            folder,
            title: "Runtime / mode",
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_ROOT_INFO },
            reset: {
                target: this.config as unknown as Record<string, any>,
                getDefaults: () => pickCloudFieldDefaults(["enabled", "screen_enabled", "screen_clouds_enabled", "screen_mode"]),
                tooltip: "Reset CloudField runtime mode",
                onReset: () => {
                    onChange();
                    syncModeGui();
                },
            },
        });
        cloudFolder.addInput(this.config, "enabled", { label: CLOUD_FIELD_GUI.enabled }).on("change", onChange);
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
            this._syncCurrentVolumeProfileFromRoot();
            (cloudFolder as any).refresh?.();
            onChange();
            syncModeGui();
            (options.gui as any)?.refresh?.();
        };
        const stateGuiItems: any[] = [];
        const skyGuiItems: any[] = [];
        const volumeAppearanceGuiItems: any[] = [];
        const cloudAppearanceGuiItems: any[] = [];
        const skyExperimentalFolders: any[] = [];
        const skyManualMixInputs: any[] = [];
        const syncStateGui = () => {
            const disabled = !this.config.state_field.enabled
                || this.config.screen_mode === "source_reference";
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
            cloudAppearanceGuiItems.forEach((api) => {
                api.disabled = this.config.screen_mode === "source_reference";
            });
        };
        const onStateChange = () => {
            onChange();
            syncStateGui();
            (cloudFolder as any).refresh?.();
        };
        const applyScreenPreset = (patch: Partial<CloudFieldConfig>) => {
            Object.assign(this.config, patch);
            this._syncCurrentVolumeProfileFromRoot();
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
            preview_enabled: true,
        }));
        presetFolder.addButton({ title: "world current" }).on("click", () => applyScreenPreset({
            screen_mode: "source_world",
            screen_quality: "high",
            // Phase 5a: игровой пресет не должен включать full-res march.
            screen_scale: 0.75,
            screen_far: 140,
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
            preview_enabled: false,
        }));
        presetFolder.addButton({ title: "signed LOD test" }).on("click", () => applyScreenPreset({
            screen_mode: "source_world",
            screen_quality: "high",
            screen_scale: 0.75,
            screen_far: 140,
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
            preview_enabled: false,
        }));
        presetFolder.addButton({ title: "world mobile" }).on("click", () => applyScreenPreset({
            screen_mode: "source_world",
            screen_quality: "low",
            screen_scale: 0.5,
            screen_far: 95,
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
            preview_enabled: false,
        }));
        const appearanceFolder = cloudFolder.addFolder({
            title: "World / appearance",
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
                    const profile = defaults.volume_appearance.profiles[
                        this.config.volume_appearance.profile
                    ];
                    patch.altitude = profile.altitude;
                    patch.height = profile.height;
                    patch.screen_fog = profile.haze;
                }
                return patch;
            },
            tooltip: "Reset CloudField world appearance",
            onReset: () => {
                this._syncCurrentVolumeProfileFromRoot();
                refreshScreenGui();
            },
        });
        const onWorldAppearanceChange = () => {
            this._syncCurrentVolumeProfileFromRoot();
            onChange();
        };
        const altitudeInput = addWorldInput(appearanceFolder.addInput(this.config, "altitude", {
            label: "altitude",
            ...CLOUD_FIELD_PROFILE_GEOMETRY_CONTROLS.world.altitude,
        }).on("change", onWorldAppearanceChange));
        const heightInput = addWorldInput(appearanceFolder.addInput(this.config, "height", {
            label: "height",
            ...CLOUD_FIELD_PROFILE_GEOMETRY_CONTROLS.world.height,
        }).on("change", onWorldAppearanceChange));
        const islandGapInput = addWorldInput(appearanceFolder.addInput(this.config, "altitude", {
            label: "surface gap",
            ...CLOUD_FIELD_PROFILE_GEOMETRY_CONTROLS.island.altitude,
        }).on("change", onWorldAppearanceChange));
        const islandDepthInput = addWorldInput(appearanceFolder.addInput(this.config, "height", {
            label: "island depth",
            ...CLOUD_FIELD_PROFILE_GEOMETRY_CONTROLS.island.height,
        }).on("change", onWorldAppearanceChange));
        const hazeInput = addWorldInput(appearanceFolder.addInput(this.config, "screen_fog", {
            label: "haze",
            ...CLOUD_FIELD_PROFILE_GEOMETRY_CONTROLS.haze,
        }).on("change", onWorldAppearanceChange));
        this._volumeWorldAltitudeInput = altitudeInput;
        this._volumeWorldHeightInput = heightInput;
        this._volumeIslandGapInput = islandGapInput;
        this._volumeIslandDepthInput = islandDepthInput;
        this._syncVolumeProfileBindingLabels();
        addWorldInput(appearanceFolder.addInput(this.config, "screen_ground_clearance", { label: "terrain clearance", min: 0, max: 50, step: 0.01 }).on("change", onChange));
        const coverageInput = addWorldInput(appearanceFolder.addInput(this.config, "coverage", { label: "coverage", min: 0, max: 1, step: 0.001 }).on("change", onChange));
        const openSkyInput = addWorldInput(appearanceFolder.addInput(this.config, "screen_open_sky", { label: "open_sky", min: 0, max: 1, step: 0.001 }).on("change", onChange));
        addWorldInput(appearanceFolder.addInput(this.config, "screen_opacity", { label: "opacity", min: 0, max: 3, step: 0.001 }).on("change", onChange));
        addWorldInput(appearanceFolder.addInput(this.config, "screen_wind", { label: "wind", min: 0, max: 3, step: 0.001 }).on("change", onChange));
        addWorldInput(appearanceFolder.addInput(this.config, "screen_wind_dir", { label: "wind_dir", min: -180, max: 180, step: 1 }).on("change", onChange));
        addWorldInput(appearanceFolder.addInput(this.config, "screen_exposure", { label: "exposure", min: 0.1, max: 3, step: 0.01 }).on("change", onChange));
        const appearanceTargets = [
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudOpenSky, openSkyInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudCoverage, coverageInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudHeight, appearanceFolder],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudAltitude, appearanceFolder],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudHaze, hazeInput],
        ] as const;
        appearanceTargets.forEach(([id, target]) => {
            this._disposeQuickControlTargets.push(registerSunFlyQuickControlTarget(id, {
                root: options.gui as unknown as FolderApi,
                ancestors: [...parentAncestors, folder, appearanceFolder],
                target,
            }));
        });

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
            (appearanceFolder as any).refresh?.();
        };
        const onVolumeProfileChange = (event?: { last?: boolean }) => {
            const requested = this.config.volume_appearance.profile;
            this._setVolumeProfile(requested);
            onVolumeAppearanceChange(event);
            (appearanceFolder as any).refresh?.();
        };
        addConfigResetButton({
            folder: volumeAppearanceFolder,
            target: this.config.volume_appearance as unknown as Record<string, any>,
            getDefaults: () => createCloudFieldVolumeAppearanceConfig(),
            tooltip: "Reset experimental CloudField volume model",
            onReset: () => {
                this._volumeExperimentRuntimeEnabled = this.config.volume_appearance.experimental_enabled;
                this._volumeAppliedProfile = this.config.volume_appearance.profile;
                applyCloudFieldVolumeProfile(this.config, this.config.volume_appearance.stable);
                onVolumeAppearanceChange();
                (appearanceFolder as any).refresh?.();
            },
        });
        addConfigEnableBinding({
            folder: volumeAppearanceFolder,
            model: this.config.volume_appearance as unknown as Record<string, any>,
            key: "experimental_enabled",
            onChange: () => onVolumeEnabledChange(),
            tooltip: "Experimental CloudField volume model",
        });
        const volumeEnabledInput = volumeAppearanceFolder;
        const trackVolumeAppearanceInput = (api: any) => {
            const tracked = addWorldInput(api);
            volumeAppearanceGuiItems.push(tracked);
            return tracked;
        };
        const volumeProfileInput = addWorldInput(volumeAppearanceFolder.addInput(
            this.config.volume_appearance,
            "profile",
            {
                label: "profile",
                options: CLOUD_FIELD_VOLUME_PROFILE_OPTIONS,
            },
        ).on("change", onVolumeProfileChange));
        volumeAppearanceGuiItems.push(volumeProfileInput);

        addConfigSectionBlade({
            folder: volumeAppearanceFolder,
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
        const undersideLiftInput = trackVolumeAppearanceInput(volumeAppearanceFolder.addInput(
            this.config.volume_appearance,
            "underside_lift",
            {
                label: "underside light",
                ...CLOUD_FIELD_VOLUME_APPEARANCE_CONTROLS.undersideLift,
            },
        ).on("change", onVolumeAppearanceChange));
        const undersideDensityInput = trackVolumeAppearanceInput(volumeAppearanceFolder.addInput(
            this.config.volume_appearance,
            "underside_density",
            {
                label: "underside density",
                ...CLOUD_FIELD_VOLUME_APPEARANCE_CONTROLS.undersideDensity,
            },
        ).on("change", onVolumeAppearanceChange));
        const volumeAppearanceTargets = [
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeAppearance, volumeEnabledInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeRenderSides, volumeProfileInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeUndersideLift, undersideLiftInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeUndersideDensity, undersideDensityInput],
        ] as const;
        volumeAppearanceTargets.forEach(([id, target]) => {
            this._disposeQuickControlTargets.push(registerSunFlyQuickControlTarget(id, {
                root: options.gui as unknown as FolderApi,
                ancestors: [...parentAncestors, folder, volumeAppearanceFolder],
                target,
            }));
        });

        const islandFolder = volumeAppearanceFolder.addFolder({
            title: "Island clouds (experimental)",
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
            onChange: () => onVolumeAppearanceChange(),
            tooltip: "Island cloud shader safety gate",
        });
        islandFolder.addInput(this.config.island_clouds, "mode", {
            label: "mode",
            options: { "Upper only": "upper_only", "Upper + Island": "upper_island", "Island only": "island_only" },
        }).on("change", onVolumeAppearanceChange);
        islandFolder.addInput(this.config.island_clouds, "render_sides", {
            label: "render sides",
            options: { Both: "both", "From below": "below" },
        }).on("change", onVolumeAppearanceChange);
        islandFolder.addInput(this.config.island_clouds, "depth", { label: "depth", min: 0.1, max: 80, step: 0.05 }).on("change", onVolumeAppearanceChange);
        islandFolder.addInput(this.config.island_clouds, "surface_gap", { label: "surface gap", min: 0, max: 20, step: 0.01 }).on("change", onVolumeAppearanceChange);
        islandFolder.addInput(this.config.island_clouds, "density", { label: "density", min: 0, max: 2, step: 0.01 }).on("change", onVolumeAppearanceChange);
        islandFolder.addInput(this.config.island_clouds, "edge_softness", { label: "edge softness", min: 0.001, max: 1, step: 0.001 }).on("change", onVolumeAppearanceChange);
        islandFolder.addInput(this.config.island_clouds, "detail", { label: "detail", min: 0, max: 2, step: 0.01 }).on("change", onVolumeAppearanceChange);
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

        addConfigSectionBlade({
            folder: colorAppearanceFolder,
            title: CLOUD_FIELD_GUI.volumeDayPalette,
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_VOLUME_DAY_PALETTE_INFO },
            reset: {
                target: this.config.appearance.day as unknown as Record<string, any>,
                getDefaults: () => ({ ...createCloudFieldAppearanceConfig().day }),
                tooltip: "Reset day cloud palette",
                onReset: () => onColorAppearanceChange(),
            },
        });
        const dayShadowInput = trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.appearance.day, "shadow", { label: "shadow" }).on("change", onColorAppearanceChange));
        const dayBodyInput = trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.appearance.day, "body", { label: "body" }).on("change", onColorAppearanceChange));
        const dayLightInput = trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.appearance.day, "light", { label: "light" }).on("change", onColorAppearanceChange));

        addConfigSectionBlade({
            folder: colorAppearanceFolder,
            title: CLOUD_FIELD_GUI.volumeNightPalette,
            accent: CLOUD_FIELD_GUI.accent,
            info: { items: CLOUD_FIELD_VOLUME_NIGHT_PALETTE_INFO },
            reset: {
                target: this.config.appearance.night as unknown as Record<string, any>,
                getDefaults: () => ({ ...createCloudFieldAppearanceConfig().night }),
                tooltip: "Reset night cloud palette",
                onReset: () => onColorAppearanceChange(),
            },
        });
        const nightShadowInput = trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.appearance.night, "shadow", { label: "shadow" }).on("change", onColorAppearanceChange));
        const nightBodyInput = trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.appearance.night, "body", { label: "body" }).on("change", onColorAppearanceChange));
        const nightLightInput = trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.appearance.night, "light", { label: "light" }).on("change", onColorAppearanceChange));

        addConfigSectionBlade({
            folder: colorAppearanceFolder,
            title: "Background day / sunset",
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
        trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.sky, "day_zenith", { label: "day zenith" }).on("change", onColorAppearanceChange));
        trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.sky, "day_horizon", { label: "day horizon" }).on("change", onColorAppearanceChange));
        trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.sky, "sunset_color", { label: "sunset" }).on("change", onColorAppearanceChange));

        addConfigSectionBlade({
            folder: colorAppearanceFolder,
            title: "Background night",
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
        trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.sky, "night_zenith", { label: "night zenith" }).on("change", onColorAppearanceChange));
        trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.sky, "night_horizon", { label: "night horizon" }).on("change", onColorAppearanceChange));

        addConfigSectionBlade({
            folder: colorAppearanceFolder,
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
        trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.appearance, "sun_day_color", { label: "sun day" }).on("change", onColorAppearanceChange));
        trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.appearance, "sun_twilight_color", { label: "sun twilight" }).on("change", onColorAppearanceChange));

        addConfigSectionBlade({
            folder: colorAppearanceFolder,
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
        trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.sky, "aurora_color_a", { label: "color A" }).on("change", onColorAppearanceChange));
        trackCloudAppearanceInput(colorAppearanceFolder.addInput(this.config.sky, "aurora_color_b", { label: "color B" }).on("change", onColorAppearanceChange));

        const cloudPaletteTargets = [
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudColorResponse, colorResponseInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeDayShadow, dayShadowInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeDayBody, dayBodyInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeDayLight, dayLightInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeNightShadow, nightShadowInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeNightBody, nightBodyInput],
            [SUNFLY_QUICK_CONTROL_TARGETS.cloudVolumeNightLight, nightLightInput],
        ] as const;
        cloudPaletteTargets.forEach(([id, target]) => {
            this._disposeQuickControlTargets.push(registerSunFlyQuickControlTarget(id, {
                root: options.gui as unknown as FolderApi,
                ancestors: [...parentAncestors, folder, colorAppearanceFolder],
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
            tooltip: "Experimental sky timeline",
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
            label: "timeline enabled",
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
        }).on("change", onSkyChange));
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
            tooltip: "CloudField sky",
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
            tooltip: "Aurora behind clouds",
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
                preview_enabled: false,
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
            tooltip: "Cloud State Field",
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
        stateGuiItems.push(stateFolder.addInput(this.config.state_field, "debug_map_size", {
            label: "map size",
            min: 112,
            max: 320,
            step: 1,
        }).on("change", onStateChange));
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
        this._runtime.island_requested = state.islandRequested === true;
        this._runtime.island_mask_ready = state.islandMaskAvailable === true;
        this._runtime.island_depth_safe = state.islandDepthCapSafe === true;
        this._runtime.island_available = state.islandAvailable === true;
        this._runtime.island_active = state.islandActive === true;
    }

    getStateMapWorldSize() {
        return Math.max(0, Number(this._runtime.state_world_size) || 0);
    }

    releaseHeavyResources() {
        this.map.dispose();
        this._disposeMesh();
        this._disposeSoftMesh();
        this._disposeClusterMesh();
        this._disposeBoundsDebug();
        this._blobCount = 0;
        this._runtime.visible_n = 0;
        this._runtime.map_size = 0;
        this._runtime.map_res = 0;
        this._runtime.cluster_n = 0;
        this._runtime.cluster_vertices = 0;
        this._runtime.screen_pass_enabled = false;
        this._syncPreviewVisibility(false);
        this._previewImage = null;
        this._previewSourceKey = "";
    }

    update(_delta: number, heroWorldPos: Vector3 | null | undefined = null) {
        this._skyTimeState.update(
            Math.max(0, _delta),
            this.config.sky_time,
            this.config.screen_sun_elevation,
            this.config.screen_sun_azimuth,
        );
        this._normalizeConfigInPlace();
        this.visible = this.config.enabled;
        if (!this.config.enabled) {
            if (this._solarPathDebug) this._solarPathDebug.visible = false;
            this.releaseHeavyResources();
            return;
        }

        this._updateRootTransform();
        this._updateSolarPathDebug(heroWorldPos);
        this._updateBoundsDebug();
        this._visualTime += Math.max(0, _delta);

        const usesGpuStateMap = this.config.state_field.enabled && this.config.state_field.debug_map_enabled;
        const hasPreviewTarget = this.config.preview_enabled
            && !usesGpuStateMap
            && !!this._previewCanvas
            && !!this._previewCtx;
        const needsCarrierMap = this.config.mesh_enabled
            || this.config.soft_enabled
            || this.config.cluster_enabled
            || hasPreviewTarget;
        if (!needsCarrierMap) {
            this.map.dispose();
            this._disposeMesh();
            this._disposeSoftMesh();
            this._disposeClusterMesh();
            this._runtime.visible_n = 0;
            this._runtime.map_size = 0;
            this._runtime.map_res = 0;
            this._runtime.cluster_n = 0;
            this._runtime.cluster_vertices = 0;
            this._syncPreviewVisibility(false);
            return;
        }

        const previewOnly = hasPreviewTarget
            && !this.config.mesh_enabled
            && !this.config.soft_enabled
            && !this.config.cluster_enabled;
        const mapState = this.map.update(this.worldField, this.config, {
            includeTerrain: !previewOnly,
            maxResolution: previewOnly ? 96 : undefined,
        });
        this._runtime.map_size = mapState.view_size;
        this._runtime.map_res = mapState.width;
        this._runtime.center_x = mapState.center_field.x;
        this._runtime.center_z = mapState.center_field.y;
        this._runtime.map_builds = mapState.build_count;
        this._runtime.map_build_ms = mapState.build_ms;

        // Непрерывная field-позиция героя: общий центр edge fade для optional carrier/soft.
        const heroPos = heroWorldPos ?? this.worldField.origin;
        this.worldField.worldToFieldPosition(heroPos, this._heroField);
        this._updateFadeUniforms();

        if (this.config.soft_enabled) {
            this._updateSoftLayer(mapState);
        } else {
            this._disposeSoftMesh();
        }

        if (this.config.mesh_enabled) {
            this._updateMesh(mapState.state_key);
        } else {
            this._disposeMesh();
            this._blobCount = 0;
        }
        this._runtime.visible_n = this.config.mesh_enabled ? this._blobCount : 0;

        if (this.config.cluster_enabled) {
            this._updateClusterMesh(mapState);
        } else {
            this._disposeClusterMesh();
            this._runtime.cluster_n = 0;
            this._runtime.cluster_vertices = 0;
        }

        this._updatePreview(
            _delta,
            heroWorldPos,
            mapState.data,
            mapState.width,
            mapState.size,
            mapState.view_size,
            mapState.center_field,
            mapState.state_key,
        );
    }

    dispose() {
        this._disposeQuickControlTargets.splice(0).forEach((dispose) => dispose());
        this._configListeners.clear();
        this.detachPreview();
        this.map.dispose();
        this._disposeMesh();
        this._disposeSoftMesh();
        this._disposeClusterMesh();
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
        this._volumeWorldAltitudeInput = null;
        this._volumeWorldHeightInput = null;
        this._volumeIslandGapInput = null;
        this._volumeIslandDepthInput = null;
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
        this._solarPathDebug.update(
            this._solarPathDebugCenter,
            debugConfig,
            this.config.sky_time,
            this.config.screen_sun_elevation,
            this.config.screen_sun_azimuth,
            { direction: sun.direction, hour: sun.hour },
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

    // Контент гарантирован только до viewHalf - 0.5 chunk от героя (окно snap-ится по чанкам),
    // поэтому fade обязан дойти до нуля раньше этой границы — иначе новые ряды входят с fade > 0.
    private _getFadeParams() {
        const chunkSize = Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1);
        const chunkWindow = normalizeOddWindow(this.config.chunk_window);
        const viewHalf = chunkSize * chunkWindow * 0.5;
        const fadeOuter = Math.max(chunkSize * 0.25, viewHalf - chunkSize * 0.5);
        const fadeWidth = Math.min(fadeOuter, Math.max(0.0001, this.config.edge_fade_chunks * chunkSize));
        return {
            fadeOuter,
            fadeInner: fadeOuter - fadeWidth,
        };
    }

    private _updateFadeUniforms() {
        const fade = this._getFadeParams();
        this._blobFadeUniforms.uFadeCenter.value.copy(this._heroField);
        this._blobFadeUniforms.uFadeInner.value = fade.fadeInner;
        this._blobFadeUniforms.uFadeOuter.value = fade.fadeOuter;
    }

    private _updateSoftLayer(mapState: CloudFieldMapState) {
        const chunkSize = Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1);
        const chunkWindow = normalizeOddWindow(this.config.chunk_window);
        const planeHalf = chunkSize * chunkWindow * 0.5;
        const layers = Math.max(1, Math.floor(this.config.soft_layers));
        const layoutKey = [layers, planeHalf.toFixed(6)].join("|");

        if (!this._softMesh || this._softLayoutKey !== layoutKey) {
            this._rebuildSoftMesh(layers, planeHalf);
            this._softLayoutKey = layoutKey;
        }
        if (!this._softMesh || !this._softMaterial) return;

        this._softMesh.visible = true;
        this._softMesh.position.set(mapState.center_field.x, this.config.altitude, mapState.center_field.y);

        const fade = this._getFadeParams();
        const uniforms = this._softMaterial.uniforms;
        uniforms.uMap.value = mapState.texture;
        (uniforms.uFieldCenter.value as Vector2).copy(mapState.center_field);
        (uniforms.uMapMin.value as Vector2).set(
            mapState.center_field.x - mapState.size * 0.5,
            mapState.center_field.y - mapState.size * 0.5,
        );
        uniforms.uMapSize.value = mapState.size;
        (uniforms.uFadeCenter.value as Vector2).copy(this._heroField);
        uniforms.uFadeInner.value = fade.fadeInner;
        uniforms.uFadeOuter.value = fade.fadeOuter;
        uniforms.uTime.value = this._visualTime;
        uniforms.uHeight.value = Math.max(0.01, this.config.height);
        uniforms.uOpacity.value = this.config.soft_opacity;
        uniforms.uDetail.value = this.config.soft_detail;
        uniforms.uWarp.value = this.config.soft_warp;
        uniforms.uDrift.value = this.config.soft_drift;
        uniforms.uDetailScale.value = Math.max(0.0005, this.config.frequency * 6);
        uniforms.uSoftness.value = this.config.softness;
        uniforms.uLight.value = this.config.soft_light;
        (uniforms.uColorLow.value as Color).set(this.config.appearance.day.shadow);
        (uniforms.uColorMid.value as Color).set(this.config.appearance.day.body);
        (uniforms.uColorHigh.value as Color).set(this.config.appearance.day.light);
    }

    private _rebuildSoftMesh(layers: number, planeHalf: number) {
        const positions: number[] = [];
        const layerValues: number[] = [];
        const indices: number[] = [];
        for (let layer = 0; layer < layers; layer++) {
            const aLayer = layers > 1 ? layer / (layers - 1) : 0.5;
            const base = positions.length / 3;
            positions.push(
                -planeHalf, 0, -planeHalf,
                planeHalf, 0, -planeHalf,
                -planeHalf, 0, planeHalf,
                planeHalf, 0, planeHalf,
            );
            layerValues.push(aLayer, aLayer, aLayer, aLayer);
            indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        }

        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        geometry.setAttribute("aLayer", new Float32BufferAttribute(layerValues, 1));
        geometry.setIndex(indices);

        if (!this._softMaterial) {
            this._softMaterial = new ShaderMaterial({
                transparent: true,
                depthWrite: false,
                side: DoubleSide,
                uniforms: {
                    uMap: { value: null },
                    uFieldCenter: { value: new Vector2() },
                    uMapMin: { value: new Vector2() },
                    uMapSize: { value: 1 },
                    uFadeCenter: { value: new Vector2() },
                    uFadeInner: { value: 0 },
                    uFadeOuter: { value: 1 },
                    uTime: { value: 0 },
                    uHeight: { value: 1 },
                    uOpacity: { value: 1 },
                    uDetail: { value: 0.5 },
                    uWarp: { value: 0.5 },
                    uDrift: { value: 0.1 },
                    uDetailScale: { value: 0.1 },
                    uSoftness: { value: 0.2 },
                    uLight: { value: 0.8 },
                    uColorLow: { value: new Color() },
                    uColorMid: { value: new Color() },
                    uColorHigh: { value: new Color() },
                },
                vertexShader: CLOUD_SOFT_VERTEX,
                fragmentShader: CLOUD_SOFT_FRAGMENT,
            });
        }

        if (!this._softMesh) {
            this._softMesh = new Mesh(geometry, this._softMaterial);
            this._softMesh.name = "CloudFieldSoftLayer";
            this._softMesh.frustumCulled = false;
            // Optional pass остаётся позади screen-space неба и не должен перекрывать gameplay-слои.
            this._softMesh.renderOrder = -118;
            this.add(this._softMesh);
        } else {
            this._softMesh.geometry = geometry;
        }
        this._softGeometry?.dispose();
        this._softGeometry = geometry;
        this._runtime.soft_builds++;
    }

    private _disposeSoftMesh() {
        if (this._softMesh) {
            this.remove(this._softMesh);
        }
        this._softGeometry?.dispose();
        this._softMaterial?.dispose();
        this._softMesh = null;
        this._softGeometry = null;
        this._softMaterial = null;
        this._softLayoutKey = "";
    }

    private _updateMesh(mapStateKey: string) {
        const chunkSize = Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1);
        const chunkWindow = normalizeOddWindow(this.config.chunk_window);
        const centerChunkWindow = Math.min(chunkWindow, normalizeOddWindow(this.config.center_chunk_window));
        const outerResolution = Math.max(1, Math.floor(this.config.chunk_resolution));
        const centerResolution = Math.max(1, Math.floor(this.config.center_chunk_resolution));
        const lobesPerCell = Math.max(1, Math.floor(this.config.lobes_per_cell));
        const capacity = this._computeMeshCapacity(chunkWindow, outerResolution, centerChunkWindow, centerResolution, lobesPerCell);
        const centerFieldX = this.worldField.chunkDebug.centerChunkX * chunkSize;
        const centerFieldZ = this.worldField.chunkDebug.centerChunkZ * chunkSize;
        const meshKey = [
            mapStateKey,
            chunkSize.toFixed(6),
            chunkWindow,
            outerResolution,
            centerChunkWindow,
            centerResolution,
            lobesPerCell,
            this.config.altitude.toFixed(6),
            this.config.height.toFixed(6),
            this.config.surface_follow.toFixed(6),
            this.config.radius_min.toFixed(6),
            this.config.radius_max.toFixed(6),
            this.config.lobe_spread.toFixed(6),
            this.config.lobe_scale_jitter.toFixed(6),
            this.config.vertical_scale.toFixed(6),
            this.config.appearance.day.shadow,
            this.config.appearance.day.body,
            this.config.appearance.day.light,
        ].join("|");

        if (capacity !== this._meshCapacity) {
            this._recreateMesh(capacity);
        }

        if (!this._mesh || !this._material) return;
        this._mesh.visible = true;
        this._material.opacity = this.config.opacity;
        if (this._material.wireframe !== this.config.wireframe) {
            this._material.wireframe = this.config.wireframe;
            this._material.needsUpdate = true;
        }
        this._runtime.capacity_n = capacity;

        if (this._meshStateKey === meshKey) return;
        this._meshStateKey = meshKey;
        this._colorLow.set(this.config.appearance.day.shadow);
        this._colorMid.set(this.config.appearance.day.body);
        this._colorHigh.set(this.config.appearance.day.light);

        const chunkRadius = Math.floor(chunkWindow * 0.5);
        const centerRadius = Math.floor(centerChunkWindow * 0.5);
        const hashCell = chunkSize / Math.max(1, Math.max(outerResolution, centerResolution));
        let count = 0;

        for (let chunkZ = -chunkRadius; chunkZ <= chunkRadius; chunkZ++) {
            for (let chunkX = -chunkRadius; chunkX <= chunkRadius; chunkX++) {
                const isCenterChunk = Math.abs(chunkX) <= centerRadius && Math.abs(chunkZ) <= centerRadius;
                const resolution = isCenterChunk ? centerResolution : outerResolution;
                const cell = chunkSize / Math.max(1, resolution);
                const minFieldX = centerFieldX + chunkX * chunkSize - chunkSize * 0.5;
                const minFieldZ = centerFieldZ + chunkZ * chunkSize - chunkSize * 0.5;

                for (let iz = 0; iz < resolution; iz++) {
                    const fieldZ = minFieldZ + (iz + 0.5) * cell;
                    for (let ix = 0; ix < resolution; ix++) {
                        const fieldX = minFieldX + (ix + 0.5) * cell;
                        const sample = sampleCloudField2D(fieldX, fieldZ, this.config);
                        if (sample.density <= 0.02) continue;

                        const fieldCellX = Math.floor(fieldX / hashCell);
                        const fieldCellZ = Math.floor(fieldZ / hashCell);
                        // Edge fade больше не запекается: он считается в shader от позиции героя,
                        // поэтому blobs стабильны в field-space и не мигают при смене chunk-center.
                        const densityW = sample.density;

                        const jitterX = (hash01(fieldCellX, fieldCellZ, this.config.seed + 1) - 0.5) * cell * 0.62;
                        const jitterZ = (hash01(fieldCellX, fieldCellZ, this.config.seed + 2) - 0.5) * cell * 0.62;
                        const radiusT = clamp01(densityW * 0.7 + sample.variation * 0.3);
                        const baseRadius = this.config.radius_min + (this.config.radius_max - this.config.radius_min) * radiusT;
                        if (baseRadius <= 0.001) continue;
                        const surfaceY = this.worldField.sampleHeightField(fieldX, fieldZ) * this.config.surface_follow;
                        const yJitter = (sample.variation - 0.5) * this.config.height;

                        for (let lobe = 0; lobe < lobesPerCell; lobe++) {
                            if (count >= capacity) break;
                            if (lobe > 0 && hash01(fieldCellX, fieldCellZ, this.config.seed + 20 + lobe) > densityW) continue;

                            const lobeAngle = hash01(fieldCellX, fieldCellZ, this.config.seed + 31 + lobe * 3) * PI2;
                            const lobeRadiusT = lobe === 0 ? 0.08 : 0.35 + hash01(fieldCellX, fieldCellZ, this.config.seed + 32 + lobe * 3) * 0.65;
                            const lobeOffset = baseRadius * this.config.lobe_spread * lobeRadiusT;
                            const lobeScaleJitter = 1 - this.config.lobe_scale_jitter * 0.5
                                + hash01(fieldCellX, fieldCellZ, this.config.seed + 33 + lobe * 3) * this.config.lobe_scale_jitter;
                            const lobeRadius = baseRadius * (lobe === 0 ? 1 : 0.55 + lobeRadiusT * 0.55) * lobeScaleJitter;
                            const lobeY = (hash01(fieldCellX, fieldCellZ, this.config.seed + 34 + lobe * 3) - 0.5)
                                * lobeRadius
                                * Math.max(0.2, this.config.vertical_scale);

                            this._position.set(
                                fieldX + jitterX + Math.cos(lobeAngle) * lobeOffset,
                                this.config.altitude + surfaceY + yJitter + lobeY,
                                fieldZ + jitterZ + Math.sin(lobeAngle) * lobeOffset,
                            );
                            this._scale.set(
                                lobeRadius * (0.75 + hash01(fieldCellX, fieldCellZ, this.config.seed + 3 + lobe) * 0.8),
                                Math.max(0.01, lobeRadius * this.config.vertical_scale * (0.75 + densityW * 0.5)),
                                lobeRadius * (0.75 + hash01(fieldCellX, fieldCellZ, this.config.seed + 4 + lobe) * 0.8),
                            );
                            this._matrix.compose(this._position, _identityQuaternion, this._scale);
                            this._mesh.setMatrixAt(count, this._matrix);

                            if (densityW < 0.5) {
                                this._tmpColor.copy(this._colorLow).lerp(this._colorMid, densityW * 2);
                            } else {
                                this._tmpColor.copy(this._colorMid).lerp(this._colorHigh, (densityW - 0.5) * 2);
                            }
                            this._mesh.setColorAt(count, this._tmpColor);
                            count++;
                        }
                    }
                }
            }
        }

        this._mesh.count = count;
        this._mesh.instanceMatrix.needsUpdate = true;
        if (this._mesh.instanceColor) {
            this._mesh.instanceColor.needsUpdate = true;
        }
        this._blobCount = count;
        this._runtime.mesh_builds++;
    }

    private _updateClusterMesh(mapState: CloudFieldMapState) {
        this._ensureClusterMesh();
        if (!this._clusterMesh || !this._clusterMaterial) return;

        this._clusterMesh.visible = true;
        this._clusterMaterial.opacity = this.config.opacity;
        if (this._clusterMaterial.wireframe !== this.config.cluster_wireframe) {
            this._clusterMaterial.wireframe = this.config.cluster_wireframe;
            this._clusterMaterial.needsUpdate = true;
        }

        const clusterKey = [
            mapState.state_key,
            mapState.view_size.toFixed(6),
            this.config.cluster_resolution,
            this.config.cluster_threshold.toFixed(6),
            this.config.cluster_min_cells,
            this.config.cluster_max_count,
            this.config.cluster_segments,
            this.config.cluster_padding.toFixed(6),
            this.config.cluster_vertical_scale.toFixed(6),
            this.config.edge_fade_chunks.toFixed(6),
            this.config.altitude.toFixed(6),
            this.config.height.toFixed(6),
            this.config.surface_follow.toFixed(6),
            this.config.radius_min.toFixed(6),
            this.config.radius_max.toFixed(6),
            this.config.vertical_scale.toFixed(6),
            this.config.opacity.toFixed(6),
            this.config.cluster_wireframe ? 1 : 0,
            this.config.appearance.day.shadow,
            this.config.appearance.day.body,
            this.config.appearance.day.light,
        ].join("|");

        if (this._clusterStateKey === clusterKey) return;
        this._clusterStateKey = clusterKey;

        const clusters = this._findCloudClusters(mapState);
        const positions: number[] = [];
        const colors: number[] = [];
        const indices: number[] = [];
        clusters.forEach((cluster, index) => {
            this._appendClusterGeometry(cluster, index, positions, colors, indices);
        });

        const geometry = new BufferGeometry();
        geometry.setIndex(indices);
        geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
        if (positions.length > 0) {
            geometry.computeVertexNormals();
            geometry.computeBoundingSphere();
        }

        this._clusterGeometry?.dispose();
        this._clusterGeometry = geometry;
        this._clusterMesh.geometry = geometry;
        this._runtime.cluster_n = clusters.length;
        this._runtime.cluster_vertices = Math.floor(positions.length / 3);
    }

    private _findCloudClusters(mapState: CloudFieldMapState): CloudCluster[] {
        const grid = Math.max(8, Math.floor(this.config.cluster_resolution));
        const cell = mapState.view_size / Math.max(1, grid);
        const half = mapState.view_size * 0.5;
        const fadeWidth = Math.min(half, Math.max(0, this.config.edge_fade_chunks) * Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1));
        const minFieldX = mapState.center_field.x - half;
        const minFieldZ = mapState.center_field.y - half;
        const weights = new Float32Array(grid * grid);
        const visited = new Uint8Array(grid * grid);

        for (let iz = 0; iz < grid; iz++) {
            const fieldZ = minFieldZ + (iz + 0.5) * cell;
            for (let ix = 0; ix < grid; ix++) {
                const fieldX = minFieldX + (ix + 0.5) * cell;
                const edgeDistance = half - Math.max(
                    Math.abs(fieldX - mapState.center_field.x),
                    Math.abs(fieldZ - mapState.center_field.y),
                );
                const edgeFade = fadeWidth > 0 ? smoothstep(0, fadeWidth, edgeDistance) : 1;
                const density = this._sampleMapDensity(mapState, fieldX, fieldZ) * edgeFade;
                weights[iz * grid + ix] = density >= this.config.cluster_threshold ? density : 0;
            }
        }

        const clusters: CloudCluster[] = [];
        const queue: number[] = [];
        for (let start = 0; start < weights.length; start++) {
            if (visited[start] || weights[start] <= 0) continue;

            let cells = 0;
            let sumW = 0;
            let sumX = 0;
            let sumZ = 0;
            let minX = Number.POSITIVE_INFINITY;
            let maxX = Number.NEGATIVE_INFINITY;
            let minZ = Number.POSITIVE_INFINITY;
            let maxZ = Number.NEGATIVE_INFINITY;
            queue.length = 0;
            queue.push(start);
            visited[start] = 1;

            while (queue.length) {
                const idx = queue.pop()!;
                const w = weights[idx];
                const ix = idx % grid;
                const iz = Math.floor(idx / grid);
                const fieldX = minFieldX + (ix + 0.5) * cell;
                const fieldZ = minFieldZ + (iz + 0.5) * cell;
                cells++;
                sumW += w;
                sumX += fieldX * w;
                sumZ += fieldZ * w;
                minX = Math.min(minX, fieldX - cell * 0.5);
                maxX = Math.max(maxX, fieldX + cell * 0.5);
                minZ = Math.min(minZ, fieldZ - cell * 0.5);
                maxZ = Math.max(maxZ, fieldZ + cell * 0.5);

                this._pushClusterNeighbor(ix - 1, iz, grid, weights, visited, queue);
                this._pushClusterNeighbor(ix + 1, iz, grid, weights, visited, queue);
                this._pushClusterNeighbor(ix, iz - 1, grid, weights, visited, queue);
                this._pushClusterNeighbor(ix, iz + 1, grid, weights, visited, queue);
            }

            if (cells < this.config.cluster_min_cells || sumW <= 0) continue;
            const centerX = sumX / sumW;
            const centerZ = sumZ / sumW;
            const sample = sampleCloudField2D(centerX, centerZ, this.config);
            clusters.push({
                center_x: centerX,
                center_z: centerZ,
                min_x: minX,
                max_x: maxX,
                min_z: minZ,
                max_z: maxZ,
                weight: sumW / cells,
                variation: sample.variation,
                cells,
            });
        }

        clusters.sort((a, b) => (b.weight * b.cells) - (a.weight * a.cells));
        return clusters.slice(0, Math.max(1, Math.floor(this.config.cluster_max_count)));
    }

    private _pushClusterNeighbor(
        ix: number,
        iz: number,
        grid: number,
        weights: Float32Array,
        visited: Uint8Array,
        queue: number[],
    ) {
        if (ix < 0 || iz < 0 || ix >= grid || iz >= grid) return;
        const idx = iz * grid + ix;
        if (visited[idx] || weights[idx] <= 0) return;
        visited[idx] = 1;
        queue.push(idx);
    }

    private _sampleMapDensity(mapState: CloudFieldMapState, fieldX: number, fieldZ: number) {
        const sourceMinX = mapState.center_field.x - mapState.size * 0.5;
        const sourceMinZ = mapState.center_field.y - mapState.size * 0.5;
        const u = clamp01((fieldX - sourceMinX) / Math.max(0.0001, mapState.size));
        const v = clamp01((fieldZ - sourceMinZ) / Math.max(0.0001, mapState.size));
        const ix = Math.min(mapState.width - 1, Math.max(0, Math.round(u * (mapState.width - 1))));
        const iz = Math.min(mapState.width - 1, Math.max(0, Math.round(v * (mapState.width - 1))));
        return (mapState.data[(iz * mapState.width + ix) * 4 + 1] ?? 0) / 255;
    }

    private _appendClusterGeometry(
        cluster: CloudCluster,
        clusterIndex: number,
        positions: number[],
        colors: number[],
        indices: number[],
    ) {
        const segments = Math.max(4, Math.floor(this.config.cluster_segments));
        const rings = Math.max(3, Math.floor(segments * 0.5));
        const row = segments + 1;
        const baseIndex = positions.length / 3;
        const extentX = Math.max(this.config.radius_min, (cluster.max_x - cluster.min_x) * 0.5);
        const extentZ = Math.max(this.config.radius_min, (cluster.max_z - cluster.min_z) * 0.5);
        const radiusX = Math.max(this.config.radius_min, extentX * this.config.cluster_padding + this.config.radius_max * 0.18);
        const radiusZ = Math.max(this.config.radius_min, extentZ * this.config.cluster_padding + this.config.radius_max * 0.18);
        const radiusY = Math.max(
            this.config.radius_min * 0.4,
            Math.max(radiusX, radiusZ) * this.config.vertical_scale * this.config.cluster_vertical_scale * (0.55 + cluster.weight),
        );
        const centerY = this.config.altitude
            + this.worldField.sampleHeightField(cluster.center_x, cluster.center_z) * this.config.surface_follow
            + (cluster.variation - 0.5) * this.config.height;

        this._writeCloudColor(cluster.weight);
        const baseR = this._tmpColor.r;
        const baseG = this._tmpColor.g;
        const baseB = this._tmpColor.b;

        for (let ring = 0; ring <= rings; ring++) {
            const v = ring / rings;
            const phi = -Math.PI * 0.5 + v * Math.PI;
            const cosPhi = Math.cos(phi);
            const ny = Math.sin(phi);
            for (let seg = 0; seg <= segments; seg++) {
                const u = seg / segments;
                const angle = u * PI2;
                const nx = Math.cos(angle) * cosPhi;
                const nz = Math.sin(angle) * cosPhi;
                const density = sampleCloudField2D(
                    cluster.center_x + nx * radiusX * 0.55,
                    cluster.center_z + nz * radiusZ * 0.55,
                    this.config,
                ).density;
                const jitter = hash01(clusterIndex * 31 + seg, ring, this.config.seed + 211) - 0.5;
                const wobble = 0.82 + density * 0.26 + jitter * 0.16;
                positions.push(
                    cluster.center_x + nx * radiusX * wobble,
                    centerY + ny * radiusY * (0.9 + density * 0.15),
                    cluster.center_z + nz * radiusZ * wobble,
                );
                const light = 0.82 + Math.max(0, ny) * 0.18 + density * 0.08;
                colors.push(
                    Math.min(1, baseR * light),
                    Math.min(1, baseG * light),
                    Math.min(1, baseB * light),
                );
            }
        }

        for (let ring = 0; ring < rings; ring++) {
            for (let seg = 0; seg < segments; seg++) {
                const a = baseIndex + ring * row + seg;
                const b = baseIndex + (ring + 1) * row + seg;
                const c = baseIndex + (ring + 1) * row + seg + 1;
                const d = baseIndex + ring * row + seg + 1;
                indices.push(a, b, d);
                indices.push(b, c, d);
            }
        }
    }

    private _writeCloudColor(density: number) {
        this._colorLow.set(this.config.appearance.day.shadow);
        this._colorMid.set(this.config.appearance.day.body);
        this._colorHigh.set(this.config.appearance.day.light);
        if (density < 0.5) {
            this._tmpColor.copy(this._colorLow).lerp(this._colorMid, density * 2);
        } else {
            this._tmpColor.copy(this._colorMid).lerp(this._colorHigh, (density - 0.5) * 2);
        }
    }

    private _ensureClusterMesh() {
        if (this._clusterMesh && this._clusterMaterial) return;
        this._clusterGeometry = new BufferGeometry();
        this._clusterMaterial = new MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: this.config.opacity,
            depthWrite: false,
            side: DoubleSide,
            vertexColors: true,
            wireframe: this.config.cluster_wireframe,
        });
        this._clusterMesh = new Mesh(this._clusterGeometry, this._clusterMaterial);
        this._clusterMesh.name = "CloudFieldClusterMesh";
        this._clusterMesh.frustumCulled = false;
        this._clusterMesh.renderOrder = -118;
        this.add(this._clusterMesh);
        this._clusterStateKey = "";
    }

    private _computeMeshCapacity(
        chunkWindow: number,
        outerResolution: number,
        centerChunkWindow: number,
        centerResolution: number,
        lobesPerCell: number,
    ) {
        const chunkRadius = Math.floor(chunkWindow * 0.5);
        const centerRadius = Math.floor(centerChunkWindow * 0.5);
        let cells = 0;
        for (let chunkZ = -chunkRadius; chunkZ <= chunkRadius; chunkZ++) {
            for (let chunkX = -chunkRadius; chunkX <= chunkRadius; chunkX++) {
                const isCenterChunk = Math.abs(chunkX) <= centerRadius && Math.abs(chunkZ) <= centerRadius;
                const resolution = isCenterChunk ? centerResolution : outerResolution;
                cells += resolution * resolution;
            }
        }
        return Math.max(1, cells * lobesPerCell);
    }

    private _recreateMesh(capacity: number) {
        this._disposeMesh();
        this._meshCapacity = Math.max(1, capacity);
        this._geometry = new SphereGeometry(1, 16, 10);
        this._material = new MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: this.config.opacity,
            depthWrite: false,
            wireframe: this.config.wireframe,
        });
        // Blob уходит в 0 по scale у границы окна: fade считается от непрерывной позиции героя,
        // а не запекается на rebuild — иначе полоса fade скачет при смене chunk-center.
        this._material.onBeforeCompile = (shader) => {
            shader.uniforms.uFadeCenter = this._blobFadeUniforms.uFadeCenter;
            shader.uniforms.uFadeInner = this._blobFadeUniforms.uFadeInner;
            shader.uniforms.uFadeOuter = this._blobFadeUniforms.uFadeOuter;
            shader.vertexShader = shader.vertexShader
                .replace(
                    "#include <common>",
                    "#include <common>\nuniform vec2 uFadeCenter;\nuniform float uFadeInner;\nuniform float uFadeOuter;",
                )
                .replace(
                    "#include <begin_vertex>",
                    `#include <begin_vertex>
#ifdef USE_INSTANCING
    vec2 cfBlobCenter = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
    float cfFadeDist = max(abs(cfBlobCenter.x - uFadeCenter.x), abs(cfBlobCenter.y - uFadeCenter.y));
    transformed *= 1.0 - smoothstep(uFadeInner, uFadeOuter, cfFadeDist);
#endif`,
                );
        };
        this._mesh = new InstancedMesh(this._geometry, this._material, this._meshCapacity);
        this._mesh.name = "CloudFieldBlobs";
        this._mesh.frustumCulled = false;
        this._mesh.renderOrder = -120;
        this.add(this._mesh);
        this._meshStateKey = "";
    }

    private _disposeMesh() {
        if (this._mesh) {
            this.remove(this._mesh);
            this._mesh.dispose();
        }
        this._geometry?.dispose();
        this._material?.dispose();
        this._mesh = null;
        this._geometry = null;
        this._material = null;
        this._meshCapacity = 0;
        this._meshStateKey = "";
    }

    private _disposeClusterMesh() {
        if (this._clusterMesh) {
            this.remove(this._clusterMesh);
        }
        this._clusterGeometry?.dispose();
        this._clusterMaterial?.dispose();
        this._clusterMesh = null;
        this._clusterGeometry = null;
        this._clusterMaterial = null;
        this._clusterStateKey = "";
    }

    private _updatePreview(
        delta: number,
        heroWorldPos: Vector3 | null | undefined,
        source: Uint8Array,
        width: number,
        sourceSize: number,
        viewSize: number,
        centerField: Vector2,
        stateKey: string,
    ) {
        const enabled = this.config.enabled
            && this.config.preview_enabled
            && !(this.config.state_field.enabled && this.config.state_field.debug_map_enabled);
        this._syncPreviewVisibility(enabled);
        if (!enabled || !this._previewCanvas || !this._previewCtx) return;

        if (this._previewCanvas.width !== width || this._previewCanvas.height !== width) {
            this._previewCanvas.width = width;
            this._previewCanvas.height = width;
            this._previewImage = null;
        }
        const previewSize = Math.max(1, Math.floor(this.config.preview_size));
        this._previewCanvas.style.width = `${previewSize}px`;
        this._previewCanvas.style.height = `${previewSize}px`;

        const heroPos = heroWorldPos ?? this.worldField.origin;
        this.worldField.worldToFieldPosition(heroPos, this._heroField);
        const sourceChanged = this._syncPreviewSource(source, width, stateKey);
        const safeSourceSize = Math.max(0.0001, sourceSize);
        const safeViewSize = Math.min(safeSourceSize, Math.max(0.0001, viewSize));
        const cropSize = Math.max(1, Math.min(width, width * safeViewSize / safeSourceSize));
        const sourceMinX = centerField.x - safeSourceSize * 0.5;
        const sourceMaxZ = centerField.y + safeSourceSize * 0.5;
        const heroSourceX = ((this._heroField.x - sourceMinX) / safeSourceSize) * width;
        const heroSourceY = ((sourceMaxZ - this._heroField.y) / safeSourceSize) * width;
        const cropMax = Math.max(0, width - cropSize);
        const cropX = Math.min(cropMax, Math.max(0, heroSourceX - cropSize * 0.5));
        const cropY = Math.min(cropMax, Math.max(0, heroSourceY - cropSize * 0.5));
        const markerX = width * 0.5;
        const markerY = width * 0.5;

        this._previewDrawCooldown = Math.max(0, this._previewDrawCooldown - Math.max(0, delta));
        const cropMoved =
            Math.abs(cropX - this._lastPreviewCropX) >= 0.5 ||
            Math.abs(cropY - this._lastPreviewCropY) >= 0.5;
        if (!sourceChanged) {
            if (!cropMoved) return;
            if (this._previewDrawCooldown > 0) return;
        }

        this._previewDrawCooldown = 1 / 20;
        this._previewCtx.clearRect(0, 0, width, width);
        if (this._previewSourceCanvas) {
            this._previewCtx.drawImage(
                this._previewSourceCanvas,
                cropX,
                cropY,
                cropSize,
                cropSize,
                0,
                0,
                width,
                width,
            );
        }
        this._drawPreviewMarker(markerX, markerY, width);
        this._lastPreviewMarkerX = markerX;
        this._lastPreviewMarkerY = markerY;
        this._lastPreviewCropX = cropX;
        this._lastPreviewCropY = cropY;
        this._runtime.preview_draws++;
    }

    private _syncPreviewSource(source: Uint8Array, width: number, stateKey: string) {
        const previewKey = `${stateKey}|${width}`;
        if (this._previewSourceCanvas && this._previewSourceCtx && this._previewSourceKey === previewKey) {
            return false;
        }

        if (!this._previewSourceCanvas) {
            this._previewSourceCanvas = document.createElement("canvas");
            this._previewSourceCtx = this._previewSourceCanvas.getContext("2d");
        }
        if (!this._previewSourceCtx || !this._previewSourceCanvas) return false;

        if (this._previewSourceCanvas.width !== width || this._previewSourceCanvas.height !== width) {
            this._previewSourceCanvas.width = width;
            this._previewSourceCanvas.height = width;
            this._previewImage = null;
        }

        if (!this._previewImage || this._previewImage.width !== width) {
            this._previewImage = this._previewSourceCtx.createImageData(width, width);
        }
        const dst = this._previewImage.data;
        for (let iz = 0; iz < width; iz++) {
            for (let ix = 0; ix < width; ix++) {
                const srcStride = (iz * width + ix) * 4;
                const dstStride = ((width - 1 - iz) * width + ix) * 4;
                const terrain = source[srcStride] ?? 0;
                const density = (source[srcStride + 1] ?? 0) / 255;
                const edge = (source[srcStride + 2] ?? 0) / 255;
                const cloudR = 92 + density * 150 + edge * 30;
                const cloudG = 142 + density * 105 + edge * 24;
                const cloudB = 230 + density * 20;
                dst[dstStride] = Math.round(terrain * (1 - density * 0.72) + cloudR * density * 0.72);
                dst[dstStride + 1] = Math.round(terrain * (1 - density * 0.72) + cloudG * density * 0.72);
                dst[dstStride + 2] = Math.round(terrain * (1 - density * 0.72) + cloudB * density * 0.72);
                dst[dstStride + 3] = 255;
            }
        }
        this._previewSourceCtx.putImageData(this._previewImage, 0, 0);
        this._previewSourceKey = previewKey;
        this._runtime.preview_builds++;
        return true;
    }

    private _drawPreviewMarker(x: number, y: number, width: number) {
        if (!this._previewCtx) return;
        const ctx = this._previewCtx;
        const r = Math.max(2, width * 0.025);
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,0.95)";
        ctx.fillStyle = "rgba(255,75,75,0.95)";
        ctx.lineWidth = Math.max(1, width * 0.006);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - r * 2.2, y);
        ctx.lineTo(x + r * 2.2, y);
        ctx.moveTo(x, y - r * 2.2);
        ctx.lineTo(x, y + r * 2.2);
        ctx.stroke();
        ctx.restore();
    }

    private _syncPreviewVisibility(enabled: boolean) {
        if (!this._previewCanvas) return;
        this._previewCanvas.style.display = enabled ? "block" : "none";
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
