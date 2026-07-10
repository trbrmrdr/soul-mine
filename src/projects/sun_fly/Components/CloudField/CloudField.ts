import {
    BufferGeometry,
    Color,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    InstancedMesh,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    Quaternion,
    RingGeometry,
    ShaderMaterial,
    SphereGeometry,
    Vector2,
    Vector3,
} from "three";
import { FolderApi } from "tweakpane";

import { addConfigDebugToggle, addConfigDescriptionList, addConfigResetButton } from "../../../../base/tweakpane/TweakpaneTools";
import options from "../../options";
import { WorldField } from "../WorldField/WorldField";
import { perfMonitor } from "../PerfMonitor";
import { CloudWakeField, CloudWakeState } from "./CloudWakeField";
import {
    CLOUD_FIELD_SCREEN_FAR_CHUNKS_MAX,
    CLOUD_FIELD_SCREEN_WINDOW_MAX,
    CLOUD_FIELD_SCREEN_QUALITY_STEPS,
    CloudFieldConfig,
    createCloudFieldConfig,
    normalizeCloudFieldConfig
} from "./CloudFieldConfig";
import {
    CLOUD_FIELD_ROOT_INFO,
    CLOUD_FIELD_SCREEN_INFO,
    CLOUD_HERO_WAKE_INFO,
    CLOUD_HERO_WAKE_MONITORS,
} from "./CloudFieldGuiMeta";
import { CloudFieldMap, CloudFieldMapState, sampleCloudField2D } from "./CloudFieldMap";

const CONFIG_KEY = "cloud_field_config_v2";
const _identityQuaternion = new Quaternion();
const PI2 = Math.PI * 2;
const CLOUD_SCREEN_MAIN_RESET_KEYS: (keyof CloudFieldConfig)[] = [
    "screen_enabled",
    "screen_mode",
    "screen_quality",
    "screen_steps",
    "screen_scale",
    "screen_far",
    "screen_far_chunks",
    "altitude",
    "height",
    "chunk_window",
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
    "edge_fade_chunks",
    "frequency",
    "screen_detail",
    "screen_density_model",
    "screen_lod_chunks",
];
const CLOUD_SCREEN_LIGHT_RESET_KEYS: (keyof CloudFieldConfig)[] = [
    "screen_mood",
    "screen_light",
    "screen_shadow",
    "screen_fog",
    "screen_depth_bias",
    "screen_dither_strength",
    "screen_sun_elevation",
    "screen_sun_azimuth",
    "screen_sun_glow",
    "screen_sun_flare",
    "color_low",
    "color_mid",
    "color_high",
];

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
};

export class CloudField extends Group {
    static guiFolder: FolderApi | null = null;

    readonly worldField: WorldField;
    readonly map = new CloudFieldMap();
    readonly wake = new CloudWakeField();
    private readonly _wakeDrift = new Vector2();
    private _wakeDebugGroup: Group | null = null;
    private _wakePreviewPlane: Mesh | null = null;
    private _wakeHeroRing: Mesh | null = null;

    getWakeState(): CloudWakeState | null {
        if (!this.config.enabled || !this.config.screen_enabled || !this.config.hero_wake_enabled) return null;
        return this.wake.getState(this.config.hero_wake);
    }

    // Header-кнопка D (TWEAKPANE_INFO_RULES §6.1): world-preview wake-поля —
    // плоскость с текстурой следа над облачным слоем + кольцо радиуса героя.
    // Объекты создаются один раз; при выключенном D стоят только visible=false.
    private _updateWakeDebugPreview(heroWorldPos: Vector3 | null, heroRadius: number | null) {
        const active = this.config.screen_enabled
            && this.config.hero_wake_enabled === true
            && this.config.hero_wake_debug === true
            && this.config.hero_wake > 0.001;
        if (!active) {
            if (this._wakeDebugGroup) this._wakeDebugGroup.visible = false;
            return;
        }

        if (!this._wakeDebugGroup) {
            this._wakeDebugGroup = new Group();
            this._wakeDebugGroup.name = "CloudWakeDebug";

            const plane = new Mesh(
                new PlaneGeometry(1, 1),
                new MeshBasicMaterial({
                    map: this.wake.texture,
                    transparent: true,
                    opacity: 0.8,
                    side: DoubleSide,
                    depthTest: false,
                    depthWrite: false,
                }),
            );
            plane.rotateX(-Math.PI * 0.5);
            plane.renderOrder = 990;
            this._wakePreviewPlane = plane;

            const ring = new Mesh(
                new RingGeometry(0.9, 1, 40),
                new MeshBasicMaterial({
                    color: "#37f5ff",
                    transparent: true,
                    opacity: 0.9,
                    side: DoubleSide,
                    depthTest: false,
                    depthWrite: false,
                }),
            );
            ring.rotateX(-Math.PI * 0.5);
            ring.renderOrder = 991;
            this._wakeHeroRing = ring;

            this._wakeDebugGroup.add(plane, ring);
            this.add(this._wakeDebugGroup);
        }

        this._wakeDebugGroup.visible = true;

        // Дети CloudField живут в field-space (корень едет на origin + fieldShift).
        // Wake хранится в cloud-anchored координатах → назад в field: + windDrift.
        const previewY = this.config.altitude + Math.max(0.5, this.config.height * 0.5) + 0.4;
        if (this._wakePreviewPlane) {
            const size = Math.max(1, this.wake.sizeWorld);
            this._wakePreviewPlane.visible = this.wake.alive;
            this._wakePreviewPlane.scale.set(size, size, 1);
            this._wakePreviewPlane.position.set(
                this.wake.centerFieldX + this._wakeDrift.x,
                previewY,
                this.wake.centerFieldZ + this._wakeDrift.y,
            );
        }

        if (this._wakeHeroRing) {
            const radius = Math.max(0.05, Math.max(0, Number(heroRadius) || this.config.hero_radius) * this.config.hero_radius_k);
            this._wakeHeroRing.visible = !!heroWorldPos;
            if (heroWorldPos) {
                this._wakeHeroRing.scale.set(radius, radius, 1);
                // world → field-space локальные координаты корня CloudField.
                this._wakeHeroRing.position.set(
                    heroWorldPos.x - this.position.x,
                    heroWorldPos.y - this.position.y,
                    heroWorldPos.z - this.position.z,
                );
            }
        }
    }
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
    };

    constructor(worldField: WorldField) {
        super();
        this.name = "CloudField";
        this.worldField = worldField;
        this.config = normalizeCloudFieldConfig(options.Read(CONFIG_KEY, createCloudFieldConfig(), true));
        this.visible = this.config.enabled;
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

    initGUI() {
        if (this._folder) return this._folder;
        const folder = this._folder = CloudField.guiFolder = options.gui.addFolder({
            title: "Cloud field",
            expanded: false,
        });
        const onChange = () => {
            this._normalizeConfigInPlace();
            this.saveConfig();
            this._meshStateKey = "";
            this._clusterStateKey = "";
            if (!this.config.enabled) {
                this.releaseHeavyResources();
            }
        };

        folder.addInput(this.config, "enabled", { label: "enabled" }).on("change", onChange);
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: CLOUD_FIELD_ROOT_INFO,
            model: this._runtime,
            monitors: [
                { key: "visible_n", label: "visible_n" },
                { key: "map_size", label: "map_size", format: (v: number) => Number(v || 0).toFixed(2) },
            ],
        });

        const screenFolder = folder.addFolder({ title: "Screen pass (main)", expanded: true });
        let syncWakeGui = () => {};
        screenFolder.addInput(this.config, "screen_enabled", { label: "enabled" }).on("change", () => {
            onChange();
            syncWakeGui();
        });
        // Основные режимы: world_clouds - игровой (сцена видна, облака композитятся поверх),
        // reference_1_1 - locked эталон ShaderToy (fullscreen).
        // Legacy source_clouds/flow/fast убраны из GUI и мигрируют в source_world при normalize.
        // world-настройки гаснут в reference-режиме.
        const worldGuiItems: any[] = [];
        const addWorldInput = (api: any) => {
            worldGuiItems.push(api);
            return api;
        };
        const syncModeGui = () => {
            const isReference = this.config.screen_mode === "source_reference";
            worldGuiItems.forEach((api) => {
                (api as any).disabled = isReference;
            });
        };
        screenFolder.addInput(this.config, "screen_mode", {
            label: "mode",
            options: {
                world_clouds: "source_world",
                reference_1_1: "source_reference",
            },
        }).on("change", () => {
            onChange();
            syncModeGui();
            syncWakeGui();
        });
        const syncQualitySteps = () => {
            this.config.screen_steps = CLOUD_FIELD_SCREEN_QUALITY_STEPS[this.config.screen_quality];
        };
        syncQualitySteps();
        addWorldInput(screenFolder.addInput(this.config, "screen_quality", {
            label: "quality",
            options: { low: "low", medium: "medium", high: "high" },
        }).on("change", () => {
            syncQualitySteps();
            onChange();
        }));
        screenFolder.addInput(this.config, "screen_scale", {
            label: "scale",
            options: { "0.5": 0.5, "0.75": 0.75, "1.0": 1.0 },
        }).on("change", onChange);

        // Phase 5d: «тучи расходятся от героя» (wake-поле, cloud-anchored).
        const wakeFolder = screenFolder.addFolder({ title: "Hero wake", expanded: false });
        const wakeControls: any[] = [];
        const addWakeControl = (api: any) => {
            wakeControls.push(api);
            return api;
        };
        syncWakeGui = () => {
            const active = this.config.screen_enabled
                && this.config.screen_mode === "source_world"
                && this.config.hero_wake_enabled === true;
            wakeControls.forEach((api) => {
                api.disabled = !active;
            });
            (wakeFolder as any)?.refresh?.();
        };
        const onWakeChange = () => {
            onChange();
            syncWakeGui();
        };
        wakeFolder.addInput(this.config, "hero_wake_enabled", { label: "enabled" }).on("change", onWakeChange);
        addWakeControl(wakeFolder.addInput(this.config, "hero_wake", { label: "strength", min: 0, max: 3, step: 0.05 }).on("change", onWakeChange));
        addWakeControl(wakeFolder.addInput(this.config, "hero_radius", { label: "radius", min: 0, max: 20, step: 0.1 }).on("change", onWakeChange));
        addWakeControl(wakeFolder.addInput(this.config, "hero_radius_k", { label: "radius_k", min: 0.1, max: 10, step: 0.1 }).on("change", onWakeChange));
        addWakeControl(wakeFolder.addInput(this.config, "hero_wake_close", { label: "close", min: 1, max: 30, step: 0.5 }).on("change", onWakeChange));
        addWakeControl(wakeFolder.addInput(this.config, "hero_wake_push", { label: "push", min: 0, max: 2, step: 0.05 }).on("change", onWakeChange));
        addWakeControl(wakeFolder.addInput(this.config, "hero_wake_tint", { label: "debug tint" }).on("change", onWakeChange));
        // ⓘ: описания параметров + live-мониторы состояния wake-поля
        // (radius_world/vertical_k/stamping/strength_max + график растворения).
        addConfigDescriptionList({
            folder: wakeFolder,
            expanded: false,
            items: CLOUD_HERO_WAKE_INFO,
            model: this.wake.monitors,
            monitors: CLOUD_HERO_WAKE_MONITORS,
        });
        // D: world-preview следа (плоскость с wake-текстурой + кольцо радиуса героя).
        addConfigDebugToggle({
            folder: wakeFolder,
            model: this.config,
            key: "hero_wake_debug",
            tooltip: "Wake world preview: текстура следа над слоем туч + кольцо радиуса героя",
            onChange: () => onChange(),
        });
        const refreshScreenGui = () => {
            syncQualitySteps();
            (screenFolder as any).refresh?.();
            onChange();
            syncModeGui();
            syncWakeGui();
            (options.gui as any)?.refresh?.();
        };
        addConfigResetButton({
            folder: screenFolder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => pickCloudFieldDefaults(CLOUD_SCREEN_MAIN_RESET_KEYS),
            tooltip: "Reset Screen pass main defaults",
            onReset: refreshScreenGui,
        });
        const applyScreenPreset = (patch: Partial<CloudFieldConfig>) => {
            Object.assign(this.config, patch);
            syncQualitySteps();
            (screenFolder as any).refresh?.();
            onChange();
            syncModeGui();
            syncWakeGui();
            (options.gui as any)?.refresh?.();
        };
        const presetFolder = screenFolder.addFolder({ title: "Presets", expanded: false });
        addConfigResetButton({
            folder: presetFolder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => pickCloudFieldDefaults([
                ...CLOUD_SCREEN_MAIN_RESET_KEYS,
                ...CLOUD_SCREEN_SHAPE_RESET_KEYS,
                ...CLOUD_SCREEN_LIGHT_RESET_KEYS,
            ]),
            tooltip: "Reset Screen pass preset defaults",
            onReset: refreshScreenGui,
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
            chunk_window: 63,
            center_chunk_window: 15,
            edge_fade_chunks: 5,
            color_low: "#526baf",
            color_mid: "#eef5ff",
            color_high: "#ffc77e",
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
            chunk_window: 63,
            center_chunk_window: 15,
            edge_fade_chunks: 5,
            color_low: "#526baf",
            color_mid: "#eef5ff",
            color_high: "#ffc77e",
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
            chunk_window: 43,
            center_chunk_window: 11,
            edge_fade_chunks: 4,
        }));
        screenFolder.addSeparator();
        addWorldInput(screenFolder.addInput(this.config, "altitude", { label: "altitude", min: -20, max: 50, step: 0.01 }).on("change", onChange));
        addWorldInput(screenFolder.addInput(this.config, "height", { label: "height", min: 0, max: 20, step: 0.01 }).on("change", onChange));
        addWorldInput(screenFolder.addInput(this.config, "screen_far_chunks", { label: "far_chunks", min: 2, max: CLOUD_FIELD_SCREEN_FAR_CHUNKS_MAX, step: 1 }).on("change", onChange));
        addWorldInput(screenFolder.addInput(this.config, "chunk_window", { label: "window_chunks", min: 1, max: CLOUD_FIELD_SCREEN_WINDOW_MAX, step: 2 }).on("change", onChange));
        addWorldInput(screenFolder.addInput(this.config, "coverage", { label: "coverage", min: 0, max: 1, step: 0.001 }).on("change", onChange));
        addWorldInput(screenFolder.addInput(this.config, "screen_open_sky", { label: "open_sky", min: 0, max: 1, step: 0.001 }).on("change", onChange));
        addWorldInput(screenFolder.addInput(this.config, "screen_opacity", { label: "opacity", min: 0, max: 3, step: 0.001 }).on("change", onChange));
        addWorldInput(screenFolder.addInput(this.config, "screen_wind", { label: "wind", min: 0, max: 3, step: 0.001 }).on("change", onChange));
        addWorldInput(screenFolder.addInput(this.config, "screen_wind_dir", { label: "wind_dir", min: -180, max: 180, step: 1 }).on("change", onChange));
        addWorldInput(screenFolder.addInput(this.config, "screen_exposure", { label: "exposure", min: 0.1, max: 3, step: 0.01 }).on("change", onChange));
        screenFolder.addInput(this.config, "preview_enabled", { label: "map_preview" }).on("change", onChange);

        const shapeFolder = screenFolder.addFolder({ title: "Shape advanced", expanded: false });
        addConfigResetButton({
            folder: shapeFolder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => pickCloudFieldDefaults(CLOUD_SCREEN_SHAPE_RESET_KEYS),
            tooltip: "Reset Shape advanced defaults",
            onReset: refreshScreenGui,
        });
        addWorldInput(shapeFolder.addInput(this.config, "screen_density_model", {
            label: "cloud_model",
            options: { source: "source", signed_lod: "signed_lod" },
        }).on("change", onChange));
        addWorldInput(shapeFolder.addInput(this.config, "screen_height_softness", { label: "height_soft", min: 0, max: 1, step: 0.001 }).on("change", onChange));
        addWorldInput(shapeFolder.addInput(this.config, "edge_fade_chunks", { label: "edge_fade", min: 0, max: 8, step: 0.01 }).on("change", onChange));
        addWorldInput(shapeFolder.addInput(this.config, "frequency", { label: "frequency", min: 0.001, max: 0.2, step: 0.001 }).on("change", onChange));
        addWorldInput(shapeFolder.addInput(this.config, "screen_detail", { label: "detail", min: 0, max: 2, step: 0.01 }).on("change", onChange));
        addWorldInput(shapeFolder.addInput(this.config, "screen_lod_chunks", { label: "lod_chunks", min: 2, max: CLOUD_FIELD_SCREEN_WINDOW_MAX, step: 1 }).on("change", onChange));

        const lightFolder = screenFolder.addFolder({ title: "Light/color advanced", expanded: false });
        addConfigResetButton({
            folder: lightFolder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => pickCloudFieldDefaults(CLOUD_SCREEN_LIGHT_RESET_KEYS),
            tooltip: "Reset Light/color defaults",
            onReset: refreshScreenGui,
        });
        addWorldInput(lightFolder.addInput(this.config, "screen_mood", { label: "mood (mouse_y)", min: 0, max: 1, step: 0.001 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "screen_light", { label: "light", min: 0, max: 4, step: 0.01 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "screen_shadow", { label: "shadow", min: 0, max: 1, step: 0.01 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "screen_fog", { label: "fog", min: 0, max: 1, step: 0.01 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "screen_depth_bias", { label: "depth_bias", min: 0, max: 2, step: 0.001 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "screen_dither_strength", { label: "dither", min: 0, max: 1, step: 0.001 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "screen_sun_elevation", { label: "sun_elev", min: -25, max: 85, step: 0.1 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "screen_sun_azimuth", { label: "sun_azim", min: -180, max: 180, step: 1 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "screen_sun_glow", { label: "sun_glow", min: 0, max: 3, step: 0.01 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "screen_sun_flare", { label: "sun_flare", min: 0, max: 3, step: 0.01 }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "color_low", { label: "shadow_color" }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "color_mid", { label: "cloud_color" }).on("change", onChange));
        addWorldInput(lightFolder.addInput(this.config, "color_high", { label: "sun_color" }).on("change", onChange));

        syncModeGui();
        syncWakeGui();

        addConfigDescriptionList({
            folder: screenFolder,
            expanded: false,
            items: CLOUD_FIELD_SCREEN_INFO,
            model: this._runtime,
            monitors: [
                { key: "screen_pass_enabled", label: "screen_enabled" },
                { key: "screen_mode", label: "mode" },
                { key: "screen_scale", label: "screen_scale", format: (v: number) => Number(v || 0).toFixed(2) },
                { key: "screen_steps", label: "steps" },
                { key: "screen_render_w", label: "render_w" },
                { key: "screen_render_h", label: "render_h" },
                { key: "screen_depth_ok", label: "depth_ok" },
                { key: "screen_cloud_ms", label: "cloud_ms", format: (v: number) => Number(v || 0).toFixed(2) },
            ],
        });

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
        perfMonitor.gauge("cloud_pass_ms", state.cloudMs);
        perfMonitor.gauge("cloud_pass_scale", state.scale);
    }

    releaseHeavyResources() {
        this.map.dispose();
        this._disposeMesh();
        this._disposeSoftMesh();
        this._disposeClusterMesh();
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

    update(_delta: number, heroWorldPos: Vector3 | null | undefined = null, heroRadius: number | null = null, elapsed: number | null = null) {
        this._normalizeConfigInPlace();
        this.visible = this.config.enabled;
        if (!this.config.enabled) {
            this.releaseHeavyResources();
            return;
        }

        this._updateRootTransform();
        this._visualTime += Math.max(0, _delta);

        // Phase 5d: wake-поле «тучи расходятся от героя». hero_wake = 0 выключает.
        if (this.config.screen_enabled && this.config.hero_wake_enabled && this.config.hero_wake > 0.001) {
            // Радиус героя (~0.2-0.4) неразличим в облаках с фичами 15-30 units —
            // базой следа служит МАКСИМУМ из физического радиуса и hero_radius
            // конфига (default 2.2 × 2.5 = 5.5 world ≈ видимый тоннель).
            const wakeRadius = Math.max(Math.max(0, Number(heroRadius) || 0), this.config.hero_radius) * this.config.hero_radius_k;
            // Тот же ветровой дрейф, что двигает облачный паттерн в шейдере
            // (uTime * uWind * uWindDir * 8): след хранится в cloud-anchored
            // координатах и едет вместе с тучами. elapsed должен совпадать
            // со временем, которое app передаёт в CloudScreenPass.syncFromField.
            const windTime = elapsed ?? this._visualTime;
            const windRad = (this.config.screen_wind_dir * Math.PI) / 180;
            const windDrift = windTime * this.config.screen_wind * 8;
            this._wakeDrift.set(windDrift * Math.cos(windRad), windDrift * Math.sin(windRad));
            this.wake.update(
                this.worldField,
                _delta,
                heroWorldPos ?? null,
                wakeRadius,
                this.worldField.origin.y + this.config.altitude,
                Math.max(0.5, this.config.height * 0.5),
                this._wakeDrift.x,
                this._wakeDrift.y,
                this.config.hero_wake_close,
            );
        } else if (this.wake.alive) {
            this.wake.reset();
        }
        this._updateWakeDebugPreview(heroWorldPos ?? null, heroRadius);

        const hasPreviewTarget = this.config.preview_enabled && !!this._previewCanvas && !!this._previewCtx;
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
        this.detachPreview();
        this.map.dispose();
        this.wake.dispose();
        if (this._wakeDebugGroup) {
            this._wakeDebugGroup.removeFromParent();
            this._wakeDebugGroup.traverse((obj: any) => {
                obj.geometry?.dispose?.();
                obj.material?.dispose?.();
            });
            this._wakeDebugGroup = null;
            this._wakePreviewPlane = null;
            this._wakeHeroRing = null;
        }
        this._disposeMesh();
        this._disposeSoftMesh();
        this._disposeClusterMesh();
        this.removeFromParent();
        this._folder = null;
    }

    private _updateRootTransform() {
        const shift = this.worldField.getFieldShiftWorld(1, this._rootShift);
        this.position.set(
            this.worldField.origin.x + shift.x,
            this.worldField.origin.y,
            this.worldField.origin.z + shift.z,
        );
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
        (uniforms.uColorLow.value as Color).set(this.config.color_low);
        (uniforms.uColorMid.value as Color).set(this.config.color_mid);
        (uniforms.uColorHigh.value as Color).set(this.config.color_high);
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
            this.config.color_low,
            this.config.color_mid,
            this.config.color_high,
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
        this._colorLow.set(this.config.color_low);
        this._colorMid.set(this.config.color_mid);
        this._colorHigh.set(this.config.color_high);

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
            this.config.color_low,
            this.config.color_mid,
            this.config.color_high,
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
        this._colorLow.set(this.config.color_low);
        this._colorMid.set(this.config.color_mid);
        this._colorHigh.set(this.config.color_high);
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
        const enabled = this.config.enabled && this.config.preview_enabled;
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
        Object.assign(this.config, normalizeCloudFieldConfig(this.config));
    }
}
