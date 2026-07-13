import {
    BufferGeometry,
    Camera,
    Color,
    DataTexture,
    DoubleSide,
    Float32BufferAttribute,
    FloatType,
    Group,
    LinearFilter,
    LineBasicMaterial,
    LineSegments,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    NearestFilter,
    NormalBlending,
    NoBlending,
    OrthographicCamera,
    PlaneGeometry,
    Points,
    RGBAFormat,
    Scene,
    ShaderMaterial,
    SphereGeometry,
    Texture,
    UniformsLib,
    UniformsUtils,
    Vector2,
    Vector3,
    WebGLRenderer,
    WebGLRenderTarget,
} from "three";
import { FolderApi } from "tweakpane";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    addCustomBezierControl,
} from "../../../../base/tweakpane/TweakpaneTools";
import { evalCurve } from "../../../../base/tweakpane/MotionCurve";
import options from "../../options";
import { Hero } from "../Hero/Hero";
import { GrassInteractionState } from "../Hero/HeroMotionTypes";
import { MorphMesh } from "../MorphMesh/MorphMesh";
import {
    createHeroSpiritConfig,
    HERO_SPIRIT_AMOUNT_MAP,
    HeroSpiritAmount,
    HeroSpiritConfig,
    HeroSpiritQuickPatch,
    HeroSpiritVisualStyle,
    normalizeHeroSpiritConfig,
} from "./HeroSpiritConfig";
import { HeroSpiritSurfaceSource } from "./HeroSpiritSurfaceSource";
import {
    HERO_SPIRIT_BIRD_MATERIAL_INFO,
    HERO_SPIRIT_EMITTER_LEGEND,
    HERO_SPIRIT_EMITTER_INFO,
    HERO_SPIRIT_FLOW_INFO,
    HERO_SPIRIT_GENERATOR_INFO,
    HERO_SPIRIT_GUI,
    HERO_SPIRIT_POST_INFO,
    HERO_SPIRIT_RENDER_INFO,
    HERO_SPIRIT_ROOT_INFO,
    HERO_SPIRIT_SIMULATOR_INFO,
    HERO_SPIRIT_SURFACE_FLOW_INFO,
    HERO_SPIRIT_SURFACE_FLOW_LEGEND,
} from "./HeroSpiritGuiMeta";
import {
    registerSunFlyQuickControlTarget,
    SUNFLY_QUICK_CONTROL_TARGETS,
    type SunFlyQuickControlTargetId,
} from "../QuickControls/SunFlyQuickControlNavigation";

const CONFIG_KEY = "hero_spirit_config_v5";
const SPIRIT_CURL_SOURCE = require("./shaders/spiritCurl.glsl");
const POSITION_FRAGMENT_SOURCE = require("./shaders/position.frag");
const VELOCITY_FRAGMENT_SOURCE = require("./shaders/velocity.frag");
const PARTICLE_FRAGMENT_SOURCE = require("./shaders/particles.frag");
const POINTS_VERTEX_SOURCE = require("./shaders/points.vert");
const TRIANGLES_VERTEX_SOURCE = require("./shaders/triangles.vert");
const DEPTH_FRAGMENT_SOURCE = require("./shaders/depth.frag");
const DEPTH_POINTS_VERTEX_SOURCE = require("./shaders/depthPoints.vert");
const DEPTH_TRIANGLES_VERTEX_SOURCE = require("./shaders/depthTriangles.vert");
const MOTION_FRAGMENT_SOURCE = require("./shaders/motion.frag");
const MOTION_POINTS_VERTEX_SOURCE = require("./shaders/motionPoints.vert");
const MOTION_TRIANGLES_VERTEX_SOURCE = require("./shaders/motionTriangles.vert");
const SURFACE_CURVE_SAMPLES = 64;
const SURFACE_DEBUG_SAMPLES = 8;
const HERO_SPIRIT_VISUAL_STYLES: Record<Exclude<HeroSpiritVisualStyle, "custom">, {
    color1: string;
    color2: string;
    bgColor: string;
    emissiveIntensity: number;
}> = {
    spirit: { color1: "#e7fbff", color2: "#70b8dc", bgColor: "#343434", emissiveIntensity: 1 },
    fire: { color1: "#fff4b0", color2: "#ff4b12", bgColor: "#4b0703", emissiveIntensity: 2.2 },
    ice: { color1: "#edffff", color2: "#3b73ff", bgColor: "#07194a", emissiveIntensity: 1.7 },
};

const QUAD_VERTEX = `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;

const COPY_FRAGMENT = `
    uniform sampler2D textureSource;
    varying vec2 vUv;
    void main() {
        gl_FragColor = texture2D(textureSource, vUv);
    }
`;

type SpiritParticleMesh = Mesh<BufferGeometry, ShaderMaterial> | Points<BufferGeometry, ShaderMaterial>;

const canonicalControlOptions = <T extends { label: string }>(meta: T): Omit<T, "label"> => {
    const { label: _label, ...options } = meta;
    return options;
};

export class HeroSpirit extends Group {
    static guiFolder: FolderApi | null = null;

    readonly config: HeroSpiritConfig;

    private _simulationScene: Scene | null = null;
    private _simulationCamera: OrthographicCamera | null = null;
    private _simulationQuad: Mesh | null = null;
    private _copyMaterial: ShaderMaterial | null = null;
    private _positionMaterial: ShaderMaterial | null = null;
    private _velocityMaterial: ShaderMaterial | null = null;
    private _defaultPositionTexture: DataTexture | null = null;
    private _positionTarget: WebGLRenderTarget | null = null;
    private _previousPositionTarget: WebGLRenderTarget | null = null;
    private _velocityTarget: WebGLRenderTarget | null = null;
    private _previousVelocityTarget: WebGLRenderTarget | null = null;

    private _pointMesh: Points<BufferGeometry, ShaderMaterial> | null = null;
    private _triangleMesh: Mesh<BufferGeometry, ShaderMaterial> | null = null;
    private _pointDepthMaterial: ShaderMaterial | null = null;
    private _triangleDepthMaterial: ShaderMaterial | null = null;

    private readonly _motionScene = new Scene();
    private _motionPointMesh: Points<BufferGeometry, ShaderMaterial> | null = null;
    private _motionTriangleMesh: Mesh<BufferGeometry, ShaderMaterial> | null = null;
    private _motionPointMaterial: ShaderMaterial | null = null;
    private _motionTriangleMaterial: ShaderMaterial | null = null;
    private readonly _previousModelViewMatrix = new Matrix4();
    private readonly _currentModelViewMatrix = new Matrix4();
    private _hasPreviousModelView = false;

    private _resourceAmount: HeroSpiritAmount | null = null;
    private _worldScale = 0.01;
    private _unsupported = false;
    private _warnedUnsupported = false;
    private _particlesAlive = false;
    private _lastEmissionElapsed = -Infinity;
    private _simulationTime = 0;
    private _followPointTime = 0;
    private _flipRatio = 0;
    private _resetRequested = false;
    private _hasPreviousEmitterWorld = false;
    private readonly _quickControlTargetDisposers: Array<() => void> = [];
    private readonly _configListeners = new Set<() => void>();

    private readonly _surfaceSource = new HeroSpiritSurfaceSource();
    private readonly _heroVelocityWorld = new Vector3();
    private readonly _airVelocityWorld = new Vector3();
    private readonly _heroVelocityLocal = new Vector3();
    private readonly _airVelocityLocal = new Vector3();
    private readonly _windDirection = new Vector3();
    private readonly _trailP0 = new Vector3();
    private readonly _trailP1 = new Vector3();
    private readonly _trailP2 = new Vector3();
    private readonly _trailP3 = new Vector3();
    private readonly _worldToSpirit = new Matrix4();
    private readonly _trailHistory: Array<{ time: number; position: Vector3 }> = [];

    private readonly _emitterLocal = new Vector3();
    private readonly _emitterWorld = new Vector3();
    private readonly _previousEmitterWorld = new Vector3();
    private readonly _heroLocalEmitter = new Vector3();
    private readonly _right = new Vector3();
    private readonly _followPoint = new Vector3();
    private readonly _color1 = new Color();
    private readonly _color2 = new Color();
    private readonly _tmpColor = new Color();
    private readonly _motionResolution = new Vector2(1, 1);
    private readonly _surfaceReleaseCurveData = new Uint8Array(SURFACE_CURVE_SAMPLES * 4);
    private readonly _surfaceReleaseCurveTexture = new DataTexture(
        this._surfaceReleaseCurveData,
        SURFACE_CURVE_SAMPLES,
        1,
        RGBAFormat,
    );
    private readonly _surfaceDebugPositions = new Float32Array(SURFACE_DEBUG_SAMPLES * 3 * 2 * 3);
    private readonly _surfaceDebugGeometry = new BufferGeometry();
    private readonly _surfaceDebugLines = new LineSegments(
        this._surfaceDebugGeometry,
        new LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.9 }),
    );
    private readonly _surfaceDebugPosition = new Vector3();
    private readonly _surfaceDebugNormal = new Vector3();
    private readonly _surfaceDebugTangent = new Vector3();
    private readonly _surfaceDebugRelease = new Vector3();
    private readonly _surfaceDebugEnd = new Vector3();

    private readonly _emitterDebug = new Mesh(
        new SphereGeometry(1, 14, 8),
        new MeshBasicMaterial({ color: 0xff2bd6, wireframe: true, depthTest: false }),
    );

    constructor() {
        super();
        this.name = "HeroSpirit";
        this.config = normalizeHeroSpiritConfig(options.Read(CONFIG_KEY, createHeroSpiritConfig(), true));
        this._color1.set(this.config.rendering.color1);
        this._color2.set(this.config.rendering.color2);
        this._emitterDebug.name = "hero_spirit_emitter_debug";
        this._emitterDebug.renderOrder = 1000;
        this._emitterDebug.visible = false;
        this._surfaceReleaseCurveTexture.minFilter = LinearFilter;
        this._surfaceReleaseCurveTexture.magFilter = LinearFilter;
        this._surfaceReleaseCurveTexture.generateMipmaps = false;
        this._surfaceReleaseCurveTexture.name = "hero_spirit_surface_release_curve";
        this._surfaceDebugGeometry.setAttribute("position", new Float32BufferAttribute(this._surfaceDebugPositions, 3));
        const debugColors = new Float32Array(this._surfaceDebugPositions.length);
        const lineColors = [new Color("#60e8ff"), new Color("#ffb347"), new Color("#ff4fd8")];
        for (let sample = 0; sample < SURFACE_DEBUG_SAMPLES; sample++) {
            lineColors.forEach((color, line) => {
                const offset = (sample * 6 + line * 2) * 3;
                color.toArray(debugColors, offset);
                color.toArray(debugColors, offset + 3);
            });
        }
        this._surfaceDebugGeometry.setAttribute("color", new Float32BufferAttribute(debugColors, 3));
        this._surfaceDebugLines.name = "hero_spirit_surface_flow_debug";
        this._surfaceDebugLines.frustumCulled = false;
        this._surfaceDebugLines.renderOrder = 1001;
        this._surfaceDebugLines.visible = false;
        this._updateSurfaceReleaseCurveTexture();
        this.add(this._emitterDebug, this._surfaceDebugLines);
        this.visible = this.config.enabled;
    }

    setEnabled(enabled: boolean) {
        this.config.enabled = enabled === true;
        this._normalizeConfigInPlace();
        options.Set(CONFIG_KEY, this.config);
        this.visible = this.config.enabled;
        if (!this.config.enabled) this.releaseHeavyResources();
        this._syncEmitterDebug();
        this._syncSurfaceFlowDebug();
        (options.gui as any)?.refresh?.();
        this._emitConfigChange();
    }

    subscribeConfig(listener: () => void) {
        this._configListeners.add(listener);
        return () => this._configListeners.delete(listener);
    }

    applyQuickPatch(patch: HeroSpiritQuickPatch, commit = true) {
        if (patch.emission_rate !== undefined) this.config.generator.emission_rate = patch.emission_rate;
        if (patch.spawn_delay) Object.assign(this.config.generator.spawn_delay, patch.spawn_delay);
        if (patch.lifetime) Object.assign(this.config.generator.lifetime, patch.lifetime);
        if (patch.relative_wind !== undefined) this.config.simulator.relative_wind = patch.relative_wind;
        if (patch.spread !== undefined) this.config.simulator.spread = patch.spread;
        if (patch.particle_size !== undefined) this.config.rendering.particle_size = patch.particle_size;
        if (patch.opacity !== undefined) this.config.rendering.opacity = patch.opacity;
        if (patch.color1 !== undefined) {
            this.config.rendering.color1 = patch.color1;
            this.config.rendering.style = "custom";
        }
        if (patch.color2 !== undefined) {
            this.config.rendering.color2 = patch.color2;
            this.config.rendering.style = "custom";
        }
        if (patch.surface_flow_enabled !== undefined) this.config.surface_flow.enabled = patch.surface_flow_enabled;
        if (patch.bird_material_mode !== undefined) this.config.bird_material.mode = patch.bird_material_mode;
        this._normalizeConfigInPlace();
        this._syncEmitterDebug();
        this._syncSurfaceFlowDebug();
        if (commit) {
            options.Set(CONFIG_KEY, this.config);
            (options.gui as any)?.refresh?.();
            this._emitConfigChange();
        }
    }

    initGUI() {
        if (HeroSpirit.guiFolder) return HeroSpirit.guiFolder;
        const folder = HeroSpirit.guiFolder = options.gui.addFolder({
            title: HERO_SPIRIT_GUI.root.title,
            expanded: false,
        });
        const onChange = (rebuild = false) => {
            this._normalizeConfigInPlace();
            options.Set(CONFIG_KEY, this.config);
            this.visible = this.config.enabled;
            if (!this.config.enabled || rebuild) this.releaseHeavyResources();
            this._syncEmitterDebug();
            this._syncSurfaceFlowDebug();
            this._emitConfigChange();
        };
        addConfigEnableToggle({
            folder,
            getEnabled: () => this.config.enabled === true,
            setEnabled: (enabled) => this.setEnabled(enabled),
            tooltip: "The Spirit",
        });

        const enabledBinding = folder.addInput(this.config, "enabled").on("change", () => onChange());
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: HERO_SPIRIT_ROOT_INFO,
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => createHeroSpiritConfig() as unknown as Record<string, any>,
            tooltip: "Reset The Spirit",
            onReset: () => onChange(true),
        });

        const emitter = folder.addFolder({ title: HERO_SPIRIT_GUI.emitter.title, expanded: false });
        emitter.addInput(this.config.emitter, "mode", {
            options: { "Поверхность птицы": "surface", "Legacy point": "point" },
        }).on("change", () => onChange(true));
        emitter.addInput(this.config.emitter, "follow").on("change", () => onChange());
        emitter.addInput(this.config.emitter, "offset_right", { min: -2, max: 2, step: 0.001 }).on("change", () => onChange());
        emitter.addInput(this.config.emitter, "offset_up", { min: -2, max: 2, step: 0.001 }).on("change", () => onChange());
        emitter.addInput(this.config.emitter, "offset_back", { min: -2, max: 2, step: 0.001 }).on("change", () => onChange());
        emitter.addInput(this.config.emitter, "scale", { min: 0.05, max: 20, step: 0.01 }).on("change", () => onChange(true));
        emitter.addInput(this.config.emitter, "reset_distance", { min: 0.1, max: 100, step: 0.1 }).on("change", () => onChange());
        emitter.addInput(this.config.emitter, "surface_anchors", {
            options: { "512": 512, "1k": 1024, "2k": 2048, "4k": 4096, "8k": 8192 },
        }).on("change", () => onChange(true));
        emitter.addInput(this.config.emitter, "surface_offset", { min: -0.05, max: 0.1, step: 0.001 }).on("change", () => onChange());
        addConfigDescriptionList({ folder: emitter, expanded: false, items: HERO_SPIRIT_EMITTER_INFO });
        addConfigDebugToggle({
            folder: emitter,
            model: this.config.emitter,
            key: "debug",
            tooltip: "Показать fallback-emitter",
            legend: HERO_SPIRIT_EMITTER_LEGEND,
            onChange: () => onChange(),
        });
        addConfigResetButton({
            folder: emitter,
            target: this.config.emitter,
            getDefaults: () => createHeroSpiritConfig().emitter,
            tooltip: "Сбросить источник поверхности",
            onReset: () => onChange(true),
        });

        const generator = folder.addFolder({ title: HERO_SPIRIT_GUI.generator.title, expanded: true });
        const emissionRateMeta = HERO_SPIRIT_GUI.generator.emissionRate;
        generator.addInput(this.config.generator, "emission_rate", canonicalControlOptions(emissionRateMeta))
            .on("change", () => onChange());
        const spawnDelayMeta = HERO_SPIRIT_GUI.generator.spawnDelay;
        generator.addInput(this.config.generator, "spawn_delay", canonicalControlOptions(spawnDelayMeta))
            .on("change", () => onChange());
        const lifetimeMeta = HERO_SPIRIT_GUI.generator.lifetime;
        const lifetimeBinding = generator.addInput(this.config.generator, "lifetime", canonicalControlOptions(lifetimeMeta))
            .on("change", () => onChange());
        const startRampMeta = HERO_SPIRIT_GUI.generator.startRamp;
        generator.addInput(this.config.generator, "start_ramp", canonicalControlOptions(startRampMeta)).on("change", () => onChange(true));
        addConfigDescriptionList({ folder: generator, expanded: false, items: HERO_SPIRIT_GENERATOR_INFO });
        addConfigResetButton({
            folder: generator,
            target: this.config.generator,
            getDefaults: () => createHeroSpiritConfig().generator,
            tooltip: "Сбросить генератор",
            onReset: () => onChange(true),
        });

        const simulator = folder.addFolder({ title: HERO_SPIRIT_GUI.simulator.title, expanded: true });
        simulator.addInput(this.config.simulator, "amount", {
            options: {
                "4k": "4k", "8k": "8k", "16k": "16k", "32k": "32k", "65k": "65k",
                "131k": "131k", "252k": "252k", "524k": "524k", "1m": "1m", "2m": "2m", "4m": "4m",
            },
        }).on("change", () => {
            this.config.simulator.radius = HERO_SPIRIT_AMOUNT_MAP[this.config.simulator.amount].radius;
            onChange(true);
        });
        simulator.addInput(this.config.simulator, "speed", { min: 0, max: 3, step: 0.01 }).on("change", () => onChange());
        simulator.addInput(this.config.simulator, "radius", { min: 0.2, max: 3, step: 0.01 }).on("change", () => onChange());
        simulator.addInput(this.config.simulator, "curlSize", { min: 0.001, max: 0.05, step: 0.001 }).on("change", () => onChange());
        simulator.addInput(this.config.simulator, "attraction", { min: -2, max: 2, step: 0.01 }).on("change", () => onChange());
        addConfigDescriptionList({ folder: simulator, expanded: false, items: HERO_SPIRIT_SIMULATOR_INFO });
        addConfigResetButton({
            folder: simulator,
            target: this.config.simulator,
            getDefaults: () => createHeroSpiritConfig().simulator,
            tooltip: "Сбросить симуляцию",
            onReset: () => onChange(true),
        });

        const flow = simulator.addFolder({ title: HERO_SPIRIT_GUI.flow.title, expanded: true });
        flow.addInput(this.config.simulator, "attach_time", { min: 0, max: 2, step: 0.01 }).on("change", () => onChange());
        flow.addInput(this.config.simulator, "surface_follow", { min: 0, max: 1, step: 0.01 }).on("change", () => onChange());
        flow.addInput(this.config.simulator, "detach_speed", { min: 0, max: 3, step: 0.01 }).on("change", () => onChange());
        const spreadMeta = HERO_SPIRIT_GUI.flow.spread;
        flow.addInput(this.config.simulator, "spread", canonicalControlOptions(spreadMeta)).on("change", () => onChange());
        flow.addInput(this.config.simulator, "velocity_inherit", { min: 0, max: 2, step: 0.01 }).on("change", () => onChange());
        flow.addInput(this.config.simulator, "air_drag", { min: 0, max: 20, step: 0.05 }).on("change", () => onChange());
        flow.addInput(this.config.simulator, "wind_influence", { min: 0, max: 4, step: 0.01 }).on("change", () => onChange());
        const relativeWindMeta = HERO_SPIRIT_GUI.flow.relativeWind;
        flow.addInput(this.config.simulator, "relative_wind", canonicalControlOptions(relativeWindMeta)).on("change", () => onChange());
        flow.addInput(this.config.simulator, "curl_force", { min: 0, max: 5, step: 0.01 }).on("change", () => onChange());
        flow.addInput(this.config.simulator, "guide_strength", { min: 0, max: 5, step: 0.01 }).on("change", () => onChange());
        flow.addInput(this.config.simulator, "trail_seconds", { min: 0.1, max: 5, step: 0.05 }).on("change", () => onChange());
        addConfigDescriptionList({ folder: flow, expanded: false, items: HERO_SPIRIT_FLOW_INFO });

        const flowKeys: Array<keyof HeroSpiritConfig["simulator"]> = [
            "attach_time", "surface_follow", "detach_speed", "spread", "velocity_inherit",
            "air_drag", "wind_influence", "relative_wind", "curl_force", "guide_strength", "trail_seconds",
        ];
        const flowResetTarget: Record<string, any> = {};
        flowKeys.forEach((key) => Object.defineProperty(flowResetTarget, key, {
            enumerable: true,
            get: () => this.config.simulator[key],
            set: (value) => { (this.config.simulator as any)[key] = value; },
        }));
        addConfigResetButton({
            folder: flow,
            target: flowResetTarget,
            getDefaults: () => {
                const defaults = createHeroSpiritConfig().simulator;
                return Object.fromEntries(flowKeys.map((key) => [key, defaults[key]]));
            },
            tooltip: "Сбросить отделение и дальний шлейф",
            onReset: () => onChange(),
        });

        const surfaceFlow = folder.addFolder({ title: HERO_SPIRIT_GUI.surfaceFlow.title, expanded: true });
        const surfaceFlowEnabledBinding = surfaceFlow.addInput(this.config.surface_flow, "enabled")
            .on("change", () => onChange());
        addConfigEnableToggle({
            folder: surfaceFlow,
            getEnabled: () => this.config.surface_flow.enabled,
            setEnabled: (enabled) => {
                this.config.surface_flow.enabled = enabled;
                onChange();
                (surfaceFlow as any).refresh?.();
            },
            tooltip: "Поток частиц у поверхности птицы",
        });
        const surfaceDuration = HERO_SPIRIT_GUI.surfaceFlow.duration;
        surfaceFlow.addInput(this.config.surface_flow, "duration", canonicalControlOptions(surfaceDuration)).on("change", () => onChange());
        const surfaceFollow = HERO_SPIRIT_GUI.surfaceFlow.follow;
        surfaceFlow.addInput(this.config.surface_flow, "follow", canonicalControlOptions(surfaceFollow)).on("change", () => onChange());
        const surfaceTangentWind = HERO_SPIRIT_GUI.surfaceFlow.tangentWind;
        surfaceFlow.addInput(this.config.surface_flow, "tangent_wind", canonicalControlOptions(surfaceTangentWind)).on("change", () => onChange());
        const surfaceLift = HERO_SPIRIT_GUI.surfaceFlow.lift;
        surfaceFlow.addInput(this.config.surface_flow, "lift", canonicalControlOptions(surfaceLift)).on("change", () => onChange());
        const surfaceCurl = HERO_SPIRIT_GUI.surfaceFlow.curlForce;
        surfaceFlow.addInput(this.config.surface_flow, "curl_force", canonicalControlOptions(surfaceCurl)).on("change", () => onChange());
        const surfaceStartSize = HERO_SPIRIT_GUI.surfaceFlow.startSize;
        surfaceFlow.addInput(this.config.surface_flow, "start_size", canonicalControlOptions(surfaceStartSize)).on("change", () => onChange());
        const surfaceCurveControl = addCustomBezierControl({
            folder: surfaceFlow,
            model: this.config.surface_flow as unknown as Record<string, any>,
            curveKey: "release_curve",
            presetKey: "release_curve_preset",
            labelPreset: "release_curve_preset",
            labelCurve: "release_curve",
            onChange: () => onChange(),
        });
        addConfigDescriptionList({ folder: surfaceFlow, expanded: false, items: HERO_SPIRIT_SURFACE_FLOW_INFO });
        addConfigDebugToggle({
            folder: surfaceFlow,
            model: this.config.surface_flow,
            key: "debug",
            tooltip: "Показать нормали и потоки поверхности",
            legend: HERO_SPIRIT_SURFACE_FLOW_LEGEND,
            onChange: () => onChange(),
        });
        addConfigResetButton({
            folder: surfaceFlow,
            target: this.config.surface_flow,
            getDefaults: () => createHeroSpiritConfig().surface_flow,
            tooltip: "Сбросить поток у поверхности",
            onReset: () => {
                surfaceCurveControl.sync();
                onChange();
            },
        });

        const rendering = folder.addFolder({ title: HERO_SPIRIT_GUI.rendering.title, expanded: true });
        rendering.addInput(this.config.rendering, "style", {
            options: { Custom: "custom", Spirit: "spirit", Fire: "fire", Ice: "ice" },
        }).on("change", () => {
            this._applyVisualStyle(this.config.rendering.style);
            onChange();
            (rendering as any).refresh?.();
        });
        const emissiveIntensityMeta = HERO_SPIRIT_GUI.rendering.emissiveIntensity;
        rendering.addInput(
            this.config.rendering,
            "emissive_intensity",
            canonicalControlOptions(emissiveIntensityMeta),
        ).on("change", () => {
            this.config.rendering.style = "custom";
            onChange();
        });
        rendering.addInput(this.config.rendering, "shadowDarkness", { min: 0, max: 1, step: 0.01 }).on("change", () => onChange());
        rendering.addInput(this.config.rendering, "useTriangleParticles").on("change", () => onChange());
        const color1Binding = rendering.addInput(this.config.rendering, "color1").on("change", () => {
            this.config.rendering.style = "custom";
            onChange();
        });
        const color2Binding = rendering.addInput(this.config.rendering, "color2").on("change", () => {
            this.config.rendering.style = "custom";
            onChange();
        });
        rendering.addInput(this.config.rendering, "bgColor").on("change", () => {
            this.config.rendering.style = "custom";
            onChange();
        });
        const particleSizeMeta = HERO_SPIRIT_GUI.rendering.particleSize;
        const particleSizeBinding = rendering.addInput(this.config.rendering, "particle_size", canonicalControlOptions(particleSizeMeta)).on("change", () => onChange());
        const opacityMeta = HERO_SPIRIT_GUI.rendering.opacity;
        rendering.addInput(this.config.rendering, "opacity", canonicalControlOptions(opacityMeta)).on("change", () => onChange());
        addConfigDescriptionList({ folder: rendering, expanded: false, items: HERO_SPIRIT_RENDER_INFO });
        addConfigResetButton({
            folder: rendering,
            target: this.config.rendering,
            getDefaults: () => createHeroSpiritConfig().rendering,
            tooltip: "Сбросить отрисовку частиц",
            onReset: () => onChange(),
        });

        const birdMaterial = folder.addFolder({ title: HERO_SPIRIT_GUI.birdMaterial.title, expanded: false });
        const birdMaterialModeBinding = birdMaterial.addInput(this.config.bird_material, "mode", {
            options: { "Original": "unchanged", "Dither": "spirit_dither" },
        }).on("change", () => onChange());
        birdMaterial.addInput(this.config.bird_material, "opacity", { min: 0.05, max: 1, step: 0.01 }).on("change", () => onChange());
        birdMaterial.addInput(this.config.bird_material, "tint").on("change", () => onChange());
        birdMaterial.addInput(this.config.bird_material, "tint_mix", { min: 0, max: 1, step: 0.01 }).on("change", () => onChange());
        birdMaterial.addInput(this.config.bird_material, "glow", { min: 0, max: 2, step: 0.01 }).on("change", () => onChange());
        birdMaterial.addInput(this.config.bird_material, "dither_scale", { min: 1, max: 1000, step: 1 }).on("change", () => onChange());
        addConfigDescriptionList({ folder: birdMaterial, expanded: false, items: HERO_SPIRIT_BIRD_MATERIAL_INFO });
        addConfigResetButton({
            folder: birdMaterial,
            target: this.config.bird_material,
            getDefaults: () => createHeroSpiritConfig().bird_material,
            tooltip: "Сбросить материал птицы",
            onReset: () => onChange(),
        });

        const post = folder.addFolder({ title: HERO_SPIRIT_GUI.post.title, expanded: true });
        post.addInput(this.config.postprocessing, "fxaa").on("change", () => onChange());
        post.addInput(this.config.postprocessing, "motionBlur").on("change", () => onChange());
        post.addInput(this.config.postprocessing, "motionBlurPause").on("change", () => onChange());
        post.addInput(this.config.postprocessing, "motionMaxDistance", { min: 1, max: 300, step: 1 }).on("change", () => onChange());
        post.addInput(this.config.postprocessing, "motionMultiplier", { min: 0.1, max: 15, step: 0.1 }).on("change", () => onChange());
        post.addInput(this.config.postprocessing, "motionBlurQuality", {
            options: { best: "best", high: "high", medium: "medium", low: "low" },
        }).on("change", () => onChange());
        post.addInput(this.config.postprocessing, "bloom").on("change", () => onChange());
        post.addInput(this.config.postprocessing, "bloomRadius", { min: 0, max: 3, step: 0.01 }).on("change", () => onChange());
        post.addInput(this.config.postprocessing, "bloomAmount", { min: 0, max: 3, step: 0.01 }).on("change", () => onChange());
        addConfigDescriptionList({ folder: post, expanded: false, items: HERO_SPIRIT_POST_INFO });
        addConfigResetButton({
            folder: post,
            target: this.config.postprocessing,
            getDefaults: () => createHeroSpiritConfig().postprocessing,
            tooltip: "Сбросить постобработку Spirit",
            onReset: () => onChange(),
        });

        this._clearQuickControlTargets();
        const registerTarget = (
            id: SunFlyQuickControlTargetId,
            ancestors: FolderApi[],
            target: { element: HTMLElement },
        ) => {
            this._quickControlTargetDisposers.push(registerSunFlyQuickControlTarget(id, {
                root: options.gui as unknown as FolderApi,
                ancestors,
                target,
            }));
        };
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritEnabled, [folder], enabledBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritLifetime, [folder, generator], lifetimeBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritSurfaceFlowEnabled, [folder, surfaceFlow], surfaceFlowEnabledBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritParticleSize, [folder, rendering], particleSizeBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritColor1, [folder, rendering], color1Binding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritColor2, [folder, rendering], color2Binding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritBirdMaterialMode, [folder, birdMaterial], birdMaterialModeBinding);
        return folder;
    }

    update(renderer: WebGLRenderer, delta: number, elapsed: number, hero: Hero | null, morphMesh: MorphMesh | null = null) {
        this.visible = this.config.enabled;
        if (!this.config.enabled || !hero) {
            this._surfaceSource.dispose();
            this._trailHistory.length = 0;
            this.releaseHeavyResources();
            this._syncEmitterDebug();
            this._syncSurfaceFlowDebug();
            return;
        }

        const interaction = hero.getGrassInteractionState();
        const desiredScale = Math.max(0.00001, (interaction.boundsHeight ?? interaction.height ?? 0.35) / 35 * this.config.emitter.scale);
        if (Math.abs(desiredScale - this._worldScale) / Math.max(this._worldScale, 0.00001) > 0.04) {
            this._worldScale = desiredScale;
            this.scale.setScalar(this._worldScale);
            this.releaseHeavyResources();
        } else {
            this._worldScale = desiredScale;
            this.scale.setScalar(this._worldScale);
        }

        this._resolveEmitter(hero, interaction, Math.max(0, delta));
        const animationState = hero.getFlightVisualState();
        const emitting = animationState.flying || animationState.takingOff;
        const surfaceReady = this._surfaceSource.update(
            hero,
            this,
            this.config,
            emitting || this._particlesAlive,
        );
        this._updateFlowFrame(hero, morphMesh, elapsed, surfaceReady);
        this._syncSurfaceFlowDebug();
        if (emitting) {
            this._lastEmissionElapsed = elapsed;
            this._particlesAlive = true;
        }

        const fadeDuration = this.config.generator.lifetime.max + 0.25;
        if (!emitting && elapsed - this._lastEmissionElapsed > fadeDuration) {
            this._particlesAlive = false;
            this._syncParticleVisibility();
            this._syncEmitterDebug();
            this._syncSurfaceFlowDebug();
            return;
        }
        if (!this._positionTarget && !emitting) {
            this._syncEmitterDebug();
            this._syncSurfaceFlowDebug();
            return;
        }
        if (!this._ensureResources(renderer)) return;
        if (this._resetRequested) {
            this._initializePositionTargets(renderer);
            this._resetRequested = false;
        }

        this._simulate(renderer, Math.max(0, Math.min(0.1, delta)), emitting);
        this._updateParticleMaterials();
        this._syncParticleVisibility();
        this._syncEmitterDebug();
        this._syncSurfaceFlowDebug();
    }

    hasRenderableParticles() {
        return this.config.enabled && this._particlesAlive && !!this._positionTarget;
    }

    wantsPostProcessing() {
        const post = this.config.postprocessing;
        return this.hasRenderableParticles() && (post.motionBlur || post.bloom || post.fxaa);
    }

    renderMotionVectors(
        renderer: WebGLRenderer,
        camera: Camera,
        target: WebGLRenderTarget,
        sceneDepth: Texture | null,
        width: number,
        height: number,
    ) {
        if (!this.hasRenderableParticles() || !this._positionTarget || !this._previousPositionTarget) return;
        const displayMesh = this.config.rendering.useTriangleParticles ? this._triangleMesh : this._pointMesh;
        const motionMesh = this.config.rendering.useTriangleParticles ? this._motionTriangleMesh : this._motionPointMesh;
        const material = this.config.rendering.useTriangleParticles ? this._motionTriangleMaterial : this._motionPointMaterial;
        if (!displayMesh || !motionMesh || !material) return;

        displayMesh.updateWorldMatrix(true, false);
        motionMesh.matrix.copy(displayMesh.matrixWorld);
        motionMesh.matrixAutoUpdate = false;
        motionMesh.visible = true;
        this._motionResolution.set(width, height);
        this._currentModelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, displayMesh.matrixWorld);
        if (!this._hasPreviousModelView) this._previousModelViewMatrix.copy(this._currentModelViewMatrix);
        material.uniforms.texturePosition.value = this._positionTarget.texture;
        material.uniforms.texturePrevPosition.value = this._previousPositionTarget.texture;
        material.uniforms.textureVelocity.value = this._velocityTarget?.texture ?? null;
        material.uniforms.prevModelViewMatrix.value.copy(this._previousModelViewMatrix);
        material.uniforms.sceneDepth.value = sceneDepth;
        material.uniforms.resolution.value.copy(this._motionResolution);
        material.uniforms.hasSceneDepth.value = sceneDepth ? 1 : 0;
        if (material.uniforms.flipRatio) material.uniforms.flipRatio.value = this._flipRatio;
        if (material.uniforms.worldScale) material.uniforms.worldScale.value = this._worldScale;
        if (material.uniforms.particleSize) material.uniforms.particleSize.value = this.config.rendering.particle_size;
        if (material.uniforms.surfaceFlowEnabled) material.uniforms.surfaceFlowEnabled.value = this.config.surface_flow.enabled ? 1 : 0;
        if (material.uniforms.surfacePhaseFraction) material.uniforms.surfacePhaseFraction.value = this._getSurfacePhaseFraction();
        if (material.uniforms.surfaceStartSize) material.uniforms.surfaceStartSize.value = this.config.surface_flow.start_size;

        const previousTarget = renderer.getRenderTarget();
        const previousAutoClear = renderer.autoClear;
        const previousXr = renderer.xr.enabled;
        const previousColor = renderer.getClearColor(new Color());
        const previousAlpha = renderer.getClearAlpha();
        try {
            renderer.xr.enabled = false;
            renderer.autoClear = true;
            renderer.setClearColor(0x000000, 0);
            renderer.setRenderTarget(target);
            renderer.clear(true, true, false);
            renderer.render(this._motionScene, camera);
        } finally {
            renderer.setRenderTarget(previousTarget);
            renderer.setClearColor(previousColor, previousAlpha);
            renderer.autoClear = previousAutoClear;
            renderer.xr.enabled = previousXr;
        }
        this._previousModelViewMatrix.copy(this._currentModelViewMatrix);
        this._hasPreviousModelView = true;
    }

    releaseHeavyResources() {
        this._pointMesh?.removeFromParent();
        this._triangleMesh?.removeFromParent();
        this._pointMesh?.geometry.dispose();
        this._triangleMesh?.geometry.dispose();
        this._pointMesh?.material.dispose();
        this._triangleMesh?.material.dispose();
        this._pointDepthMaterial?.dispose();
        this._triangleDepthMaterial?.dispose();
        this._motionPointMaterial?.dispose();
        this._motionTriangleMaterial?.dispose();
        this._motionPointMesh?.removeFromParent();
        this._motionTriangleMesh?.removeFromParent();
        this._simulationQuad?.geometry.dispose();
        this._copyMaterial?.dispose();
        this._positionMaterial?.dispose();
        this._velocityMaterial?.dispose();
        this._defaultPositionTexture?.dispose();
        this._positionTarget?.dispose();
        this._previousPositionTarget?.dispose();
        this._velocityTarget?.dispose();
        this._previousVelocityTarget?.dispose();
        this._pointMesh = null;
        this._triangleMesh = null;
        this._pointDepthMaterial = null;
        this._triangleDepthMaterial = null;
        this._motionPointMesh = null;
        this._motionTriangleMesh = null;
        this._motionPointMaterial = null;
        this._motionTriangleMaterial = null;
        this._simulationScene = null;
        this._simulationCamera = null;
        this._simulationQuad = null;
        this._copyMaterial = null;
        this._positionMaterial = null;
        this._velocityMaterial = null;
        this._defaultPositionTexture = null;
        this._positionTarget = null;
        this._previousPositionTarget = null;
        this._velocityTarget = null;
        this._previousVelocityTarget = null;
        this._resourceAmount = null;
        this._hasPreviousModelView = false;
        this._simulationTime = 0;
    }

    dispose() {
        this._clearQuickControlTargets();
        this.releaseHeavyResources();
        this._surfaceSource.dispose();
        this._trailHistory.length = 0;
        this._configListeners.clear();
        this._emitterDebug.geometry.dispose();
        (this._emitterDebug.material as MeshBasicMaterial).dispose();
        this._surfaceReleaseCurveTexture.dispose();
        this._surfaceDebugGeometry.dispose();
        (this._surfaceDebugLines.material as LineBasicMaterial).dispose();
        this.removeFromParent();
    }

    private _normalizeConfigInPlace() {
        const next = normalizeHeroSpiritConfig(this.config);
        this.config.enabled = next.enabled;
        this.config.flight_only = next.flight_only;
        Object.assign(this.config.emitter, next.emitter);
        this.config.generator.emission_rate = next.generator.emission_rate;
        this.config.generator.start_ramp = next.generator.start_ramp;
        Object.assign(this.config.generator.spawn_delay, next.generator.spawn_delay);
        Object.assign(this.config.generator.lifetime, next.generator.lifetime);
        this.config.surface_flow.enabled = next.surface_flow.enabled;
        this.config.surface_flow.debug = next.surface_flow.debug;
        this.config.surface_flow.duration = next.surface_flow.duration;
        this.config.surface_flow.follow = next.surface_flow.follow;
        this.config.surface_flow.tangent_wind = next.surface_flow.tangent_wind;
        this.config.surface_flow.lift = next.surface_flow.lift;
        this.config.surface_flow.curl_force = next.surface_flow.curl_force;
        this.config.surface_flow.start_size = next.surface_flow.start_size;
        this.config.surface_flow.release_curve_preset = next.surface_flow.release_curve_preset;
        this.config.surface_flow.release_curve.splice(0, 4, ...next.surface_flow.release_curve);
        Object.assign(this.config.simulator, next.simulator);
        Object.assign(this.config.rendering, next.rendering);
        Object.assign(this.config.bird_material, next.bird_material);
        Object.assign(this.config.postprocessing, next.postprocessing);
        this._updateSurfaceReleaseCurveTexture();
    }

    private _clearQuickControlTargets() {
        this._quickControlTargetDisposers.splice(0).forEach((dispose) => dispose());
    }

    private _emitConfigChange() {
        this._configListeners.forEach((listener) => listener());
    }

    private _resolveEmitter(hero: Hero, interaction: GrassInteractionState, delta: number) {
        const height = Math.max(0.001, interaction.boundsHeight ?? interaction.height ?? 0.35);
        const depth = Math.max(0.001, interaction.boundsDepth ?? 0.32);
        this._right.copy(interaction.up).cross(interaction.forward).normalize();
        this._heroLocalEmitter.copy(interaction.position)
            .addScaledVector(this._right, this.config.emitter.offset_right)
            .addScaledVector(interaction.up, height * 0.55 + this.config.emitter.offset_up)
            .addScaledVector(interaction.forward, -(depth * 0.42 + this.config.emitter.offset_back));

        hero.updateWorldMatrix(true, false);
        this.updateWorldMatrix(true, false);
        this._emitterWorld.copy(this._heroLocalEmitter);
        hero.localToWorld(this._emitterWorld);
        if (this._hasPreviousEmitterWorld
            && this._previousEmitterWorld.distanceTo(this._emitterWorld) > this.config.emitter.reset_distance) {
            this._resetRequested = true;
        }
        this._previousEmitterWorld.copy(this._emitterWorld);
        this._hasPreviousEmitterWorld = true;
        this._emitterLocal.copy(this._emitterWorld);
        this.worldToLocal(this._emitterLocal);

        if (!this.config.emitter.follow) {
            this._followPointTime += delta * this.config.simulator.speed;
            this._followPoint.set(
                this._emitterLocal.x + Math.cos(this._followPointTime) * 200,
                this._emitterLocal.y + Math.cos(this._followPointTime * 4) * 60,
                this._emitterLocal.z + Math.sin(this._followPointTime * 2) * 200,
            );
            this._emitterLocal.lerp(this._followPoint, 0.2);
        }
        this._emitterDebug.position.copy(this._emitterLocal);
    }

    private _updateFlowFrame(hero: Hero, morphMesh: MorphMesh | null, elapsed: number, surfaceReady: boolean) {
        hero.getSkyMotionVelocity(this._heroVelocityWorld);
        const wind = morphMesh?.config.environment.wind;
        const windAngle = (wind?.direction ?? 0) * Math.PI / 180;
        const windSpeed = wind?.enabled ? Math.max(0, wind.speed) : 0;
        this._windDirection.set(Math.cos(windAngle), 0, Math.sin(windAngle));
        this._airVelocityWorld.copy(this._windDirection).multiplyScalar(windSpeed)
            .addScaledVector(this._heroVelocityWorld, -this.config.simulator.relative_wind);

        const inverseScale = 1 / Math.max(0.00001, this._worldScale);
        this._heroVelocityLocal.copy(this._heroVelocityWorld).multiplyScalar(inverseScale);
        this._airVelocityLocal.copy(this._airVelocityWorld).multiplyScalar(inverseScale);

        const last = this._trailHistory[this._trailHistory.length - 1];
        if (!last || elapsed - last.time >= 1 / 90) {
            this._trailHistory.push({ time: elapsed, position: this._emitterWorld.clone() });
        } else {
            last.time = elapsed;
            last.position.copy(this._emitterWorld);
        }
        const trailSeconds = Math.max(0.1, this.config.simulator.trail_seconds);
        while (this._trailHistory.length > 2 && elapsed - this._trailHistory[0].time > trailSeconds * 1.5) {
            this._trailHistory.shift();
        }

        this._trailP0.copy(this._emitterWorld);
        this._sampleTrailPosition(elapsed - trailSeconds * 0.22, this._trailP1)
            .addScaledVector(this._airVelocityWorld, trailSeconds * 0.06);
        this._sampleTrailPosition(elapsed - trailSeconds * 0.56, this._trailP2)
            .addScaledVector(this._airVelocityWorld, trailSeconds * 0.2);
        this._sampleTrailPosition(elapsed - trailSeconds, this._trailP3)
            .addScaledVector(this._airVelocityWorld, trailSeconds * 0.42);

        this.updateWorldMatrix(true, false);
        this._worldToSpirit.copy(this.matrixWorld).invert();
        [this._trailP0, this._trailP1, this._trailP2, this._trailP3].forEach((point) => point.applyMatrix4(this._worldToSpirit));
        if (!surfaceReady && this.config.emitter.mode === "surface") {
            this._trailP0.copy(this._emitterLocal);
        }
    }

    private _sampleTrailPosition(targetTime: number, out: Vector3) {
        if (!this._trailHistory.length) return out.copy(this._emitterWorld);
        if (targetTime <= this._trailHistory[0].time) return out.copy(this._trailHistory[0].position);
        for (let index = 1; index < this._trailHistory.length; index++) {
            const right = this._trailHistory[index];
            if (right.time < targetTime) continue;
            const left = this._trailHistory[index - 1];
            const span = Math.max(0.00001, right.time - left.time);
            return out.copy(left.position).lerp(right.position, (targetTime - left.time) / span);
        }
        return out.copy(this._trailHistory[this._trailHistory.length - 1].position);
    }

    private _ensureResources(renderer: WebGLRenderer) {
        if (this._unsupported) return false;
        if (!this._supportsRenderer(renderer)) {
            this._unsupported = true;
            if (!this._warnedUnsupported) {
                this._warnedUnsupported = true;
                console.warn("[HeroSpirit] Float render targets or vertex textures are not supported; effect disabled.");
            }
            return false;
        }
        if (this._positionTarget && this._resourceAmount === this.config.simulator.amount) return true;
        this.releaseHeavyResources();
        this._createSimulationResources();
        this._createParticleResources();
        this._initializePositionTargets(renderer);
        this._resourceAmount = this.config.simulator.amount;
        this._particlesAlive = true;
        return true;
    }

    private _supportsRenderer(renderer: WebGLRenderer) {
        const vertexTextures = renderer.capabilities.maxVertexTextures > 0;
        const floatColor = renderer.capabilities.isWebGL2
            ? renderer.extensions.has("EXT_color_buffer_float")
            : renderer.extensions.has("OES_texture_float") && renderer.extensions.has("WEBGL_color_buffer_float");
        return vertexTextures && floatColor;
    }

    private _createSimulationResources() {
        const amount = HERO_SPIRIT_AMOUNT_MAP[this.config.simulator.amount];
        this._simulationScene = new Scene();
        this._simulationCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this._copyMaterial = new ShaderMaterial({
            uniforms: { textureSource: { value: null } },
            vertexShader: QUAD_VERTEX,
            fragmentShader: COPY_FRAGMENT,
            depthTest: false,
            depthWrite: false,
            blending: NoBlending,
        });
        this._positionMaterial = new ShaderMaterial({
            uniforms: {
                texturePosition: { value: null },
                textureVelocity: { value: null },
                textureDefaultPosition: { value: null },
                textureSurfacePosition: { value: null },
                textureSurfaceNormal: { value: null },
                surfaceSize: { value: this._surfaceSource.size.clone() },
                surfaceCount: { value: 0 },
                emitterPosition: { value: this._emitterLocal.clone() },
                radius: { value: this.config.simulator.radius },
                delta: { value: 1 / 60 },
                emit: { value: 1 },
                emissionRate: { value: this.config.generator.emission_rate },
                spawnDelayRange: { value: new Vector2() },
                lifetimeRange: { value: new Vector2() },
                surfaceMode: { value: 1 },
                surfaceOffset: { value: 0 },
                attachFraction: { value: 0.1 },
                surfaceFollow: { value: 1 },
                surfaceReleaseCurve: { value: this._surfaceReleaseCurveTexture },
                surfaceFlowEnabled: { value: 0 },
                surfacePhaseFraction: { value: 0.1 },
                surfacePhaseFollow: { value: this.config.surface_flow.follow },
            },
            vertexShader: QUAD_VERTEX,
            fragmentShader: POSITION_FRAGMENT_SOURCE,
            depthTest: false,
            depthWrite: false,
            blending: NoBlending,
        });
        this._velocityMaterial = new ShaderMaterial({
            uniforms: {
                texturePosition: { value: null },
                textureVelocity: { value: null },
                textureDefaultPosition: { value: null },
                textureSurfacePosition: { value: null },
                textureSurfaceNormal: { value: null },
                surfaceSize: { value: this._surfaceSource.size.clone() },
                surfaceCount: { value: 0 },
                emitterPosition: { value: this._emitterLocal.clone() },
                heroVelocity: { value: new Vector3() },
                airVelocity: { value: new Vector3() },
                trailP0: { value: new Vector3() },
                trailP1: { value: new Vector3() },
                trailP2: { value: new Vector3() },
                trailP3: { value: new Vector3() },
                time: { value: 0 },
                delta: { value: 1 / 60 },
                emit: { value: 1 },
                emissionRate: { value: this.config.generator.emission_rate },
                surfaceMode: { value: 1 },
                attachFraction: { value: 0.1 },
                surfaceFollow: { value: 1 },
                detachSpeed: { value: 0 },
                spread: { value: 0 },
                velocityInherit: { value: 0 },
                airDrag: { value: 0 },
                windInfluence: { value: 0 },
                curlSize: { value: this.config.simulator.curlSize },
                curlForce: { value: 0 },
                guideStrength: { value: 0 },
                attraction: { value: this.config.simulator.attraction },
                surfaceReleaseCurve: { value: this._surfaceReleaseCurveTexture },
                surfaceFlowEnabled: { value: 0 },
                surfacePhaseFraction: { value: 0.1 },
                surfacePhaseFollow: { value: this.config.surface_flow.follow },
                surfaceTangentWind: { value: this.config.surface_flow.tangent_wind },
                surfaceLift: { value: this.config.surface_flow.lift },
                surfaceCurlForce: { value: this.config.surface_flow.curl_force },
            },
            vertexShader: QUAD_VERTEX,
            fragmentShader: `${SPIRIT_CURL_SOURCE}\n${VELOCITY_FRAGMENT_SOURCE}`,
            depthTest: false,
            depthWrite: false,
            blending: NoBlending,
        });
        this._simulationQuad = new Mesh(new PlaneGeometry(2, 2), this._copyMaterial);
        this._simulationScene.add(this._simulationQuad);
        this._positionTarget = this._createPositionTarget(amount.width, amount.height);
        this._previousPositionTarget = this._createPositionTarget(amount.width, amount.height);
        this._velocityTarget = this._createPositionTarget(amount.width, amount.height, "the_spirit_velocity");
        this._previousVelocityTarget = this._createPositionTarget(amount.width, amount.height, "the_spirit_prev_velocity");
    }

    private _createPositionTarget(width: number, height: number, name = "the_spirit_position") {
        const target = new WebGLRenderTarget(width, height, {
            minFilter: NearestFilter,
            magFilter: NearestFilter,
            format: RGBAFormat,
            type: FloatType,
            depthBuffer: false,
            stencilBuffer: false,
        });
        target.texture.generateMipmaps = false;
        target.texture.name = name;
        return target;
    }

    private _initializePositionTargets(renderer: WebGLRenderer) {
        if (!this._positionTarget || !this._previousPositionTarget || !this._velocityTarget || !this._previousVelocityTarget) return;
        this._defaultPositionTexture?.dispose();
        const amount = HERO_SPIRIT_AMOUNT_MAP[this.config.simulator.amount];
        const count = amount.width * amount.height;
        const defaults = new Float32Array(count * 4);
        const initial = new Float32Array(count * 4);
        const velocity = new Float32Array(count * 4);
        const surfaceInitial = this.config.emitter.mode === "surface" && this._surfaceSource.count > 0;
        for (let index = 0; index < count; index++) {
            const offset = index * 4;
            const r = (0.5 + Math.random() * 0.5) * 50;
            const phi = (Math.random() - 0.5) * Math.PI;
            const theta = Math.random() * Math.PI * 2;
            const x = r * Math.cos(theta) * Math.cos(phi);
            const y = r * Math.sin(phi);
            const z = r * Math.sin(theta) * Math.cos(phi);
            const seed = Math.random();
            defaults[offset] = x;
            defaults[offset + 1] = y;
            defaults[offset + 2] = z;
            defaults[offset + 3] = seed;
            const surfaceIndex = Math.floor(seed * Math.max(1, this._surfaceSource.count));
            if (surfaceInitial && this._surfaceSource.copyPosition(surfaceIndex, this._followPoint)) {
                initial[offset] = this._followPoint.x;
                initial[offset + 1] = this._followPoint.y;
                initial[offset + 2] = this._followPoint.z;
            } else {
                initial[offset] = this._emitterLocal.x + x * 0.4 * this.config.simulator.radius;
                initial[offset + 1] = this._emitterLocal.y + y * 0.4 * this.config.simulator.radius;
                initial[offset + 2] = this._emitterLocal.z + z * 0.4 * this.config.simulator.radius;
            }
            // Отрицательное life — ожидание рождения. Seed распределяет первое
            // заполнение пула по start_ramp без общего стартового выброса.
            initial[offset + 3] = -Math.max(
                0.0001,
                seed * this.config.generator.start_ramp * this.config.generator.emission_rate,
            );
            velocity[offset + 3] = seed;
        }
        this._defaultPositionTexture = this._createDataTexture(defaults, amount.width, amount.height);
        const initialTexture = this._createDataTexture(initial, amount.width, amount.height);
        this._copyTexture(renderer, initialTexture, this._positionTarget);
        this._copyTexture(renderer, initialTexture, this._previousPositionTarget);
        const velocityTexture = this._createDataTexture(velocity, amount.width, amount.height);
        this._copyTexture(renderer, velocityTexture, this._velocityTarget);
        this._copyTexture(renderer, velocityTexture, this._previousVelocityTarget);
        initialTexture.dispose();
        velocityTexture.dispose();
        this._simulationTime = 0;
        this._hasPreviousModelView = false;
    }

    private _createDataTexture(data: Float32Array, width: number, height: number) {
        const texture = new DataTexture(data, width, height, RGBAFormat, FloatType);
        texture.minFilter = NearestFilter;
        texture.magFilter = NearestFilter;
        texture.generateMipmaps = false;
        texture.flipY = false;
        texture.needsUpdate = true;
        return texture;
    }

    private _copyTexture(renderer: WebGLRenderer, texture: Texture, target: WebGLRenderTarget) {
        if (!this._simulationScene || !this._simulationCamera || !this._simulationQuad || !this._copyMaterial) return;
        this._simulationQuad.material = this._copyMaterial;
        this._copyMaterial.uniforms.textureSource.value = texture;
        this._renderSimulationScene(renderer, target);
    }

    private _simulate(renderer: WebGLRenderer, delta: number, emitting: boolean) {
        if (!this._positionTarget || !this._previousPositionTarget
            || !this._velocityTarget || !this._previousVelocityTarget
            || !this._positionMaterial || !this._velocityMaterial || !this._simulationQuad) return;
        const simulationDelta = Math.max(0.00001, delta * this.config.simulator.speed);
        this._simulationTime += simulationDelta;
        const swap = this._positionTarget;
        this._positionTarget = this._previousPositionTarget;
        this._previousPositionTarget = swap;
        const velocitySwap = this._velocityTarget;
        this._velocityTarget = this._previousVelocityTarget;
        this._previousVelocityTarget = velocitySwap;

        const surfacePosition = this._surfaceSource.positionTexture ?? this._defaultPositionTexture;
        const surfaceNormal = this._surfaceSource.normalTexture ?? this._defaultPositionTexture;
        const surfaceMode = this.config.emitter.mode === "surface" && this._surfaceSource.count > 0 ? 1 : 0;
        const lifetimeSeconds = (this.config.generator.lifetime.min + this.config.generator.lifetime.max) * 0.5;
        const attachFraction = Math.min(0.95, this.config.simulator.attach_time / lifetimeSeconds);
        const surfacePhaseFraction = this._getSurfacePhaseFraction();
        const inverseScale = 1 / Math.max(0.00001, this._worldScale);

        this._simulationQuad.material = this._velocityMaterial;
        const velocityUniforms = this._velocityMaterial.uniforms;
        velocityUniforms.texturePosition.value = this._previousPositionTarget.texture;
        velocityUniforms.textureVelocity.value = this._previousVelocityTarget.texture;
        velocityUniforms.textureDefaultPosition.value = this._defaultPositionTexture;
        velocityUniforms.textureSurfacePosition.value = surfacePosition;
        velocityUniforms.textureSurfaceNormal.value = surfaceNormal;
        velocityUniforms.surfaceSize.value.copy(this._surfaceSource.size);
        velocityUniforms.surfaceCount.value = this._surfaceSource.count;
        velocityUniforms.emitterPosition.value.copy(this._emitterLocal);
        velocityUniforms.heroVelocity.value.copy(this._heroVelocityLocal);
        velocityUniforms.airVelocity.value.copy(this._airVelocityLocal);
        velocityUniforms.trailP0.value.copy(this._trailP0);
        velocityUniforms.trailP1.value.copy(this._trailP1);
        velocityUniforms.trailP2.value.copy(this._trailP2);
        velocityUniforms.trailP3.value.copy(this._trailP3);
        velocityUniforms.time.value = this._simulationTime;
        velocityUniforms.delta.value = simulationDelta;
        velocityUniforms.emit.value = emitting ? 1 : 0;
        velocityUniforms.emissionRate.value = this.config.generator.emission_rate;
        velocityUniforms.surfaceMode.value = surfaceMode;
        velocityUniforms.attachFraction.value = attachFraction;
        velocityUniforms.surfaceFollow.value = this.config.simulator.surface_follow;
        velocityUniforms.detachSpeed.value = this.config.simulator.detach_speed * inverseScale;
        velocityUniforms.spread.value = this.config.simulator.spread * inverseScale;
        velocityUniforms.velocityInherit.value = this.config.simulator.velocity_inherit;
        velocityUniforms.airDrag.value = this.config.simulator.air_drag;
        velocityUniforms.windInfluence.value = this.config.simulator.wind_influence;
        velocityUniforms.curlSize.value = this.config.simulator.curlSize;
        velocityUniforms.curlForce.value = this.config.simulator.curl_force * inverseScale;
        velocityUniforms.guideStrength.value = this.config.simulator.guide_strength;
        velocityUniforms.attraction.value = this.config.simulator.attraction;
        velocityUniforms.surfaceReleaseCurve.value = this._surfaceReleaseCurveTexture;
        velocityUniforms.surfaceFlowEnabled.value = this.config.surface_flow.enabled ? 1 : 0;
        velocityUniforms.surfacePhaseFraction.value = surfacePhaseFraction;
        velocityUniforms.surfacePhaseFollow.value = this.config.surface_flow.follow;
        velocityUniforms.surfaceTangentWind.value = this.config.surface_flow.tangent_wind;
        velocityUniforms.surfaceLift.value = this.config.surface_flow.lift * inverseScale;
        velocityUniforms.surfaceCurlForce.value = this.config.surface_flow.curl_force * inverseScale;
        this._renderSimulationScene(renderer, this._velocityTarget);

        this._simulationQuad.material = this._positionMaterial;
        const uniforms = this._positionMaterial.uniforms;
        uniforms.texturePosition.value = this._previousPositionTarget.texture;
        uniforms.textureVelocity.value = this._velocityTarget.texture;
        uniforms.textureDefaultPosition.value = this._defaultPositionTexture;
        uniforms.textureSurfacePosition.value = surfacePosition;
        uniforms.textureSurfaceNormal.value = surfaceNormal;
        uniforms.surfaceSize.value.copy(this._surfaceSource.size);
        uniforms.surfaceCount.value = this._surfaceSource.count;
        uniforms.emitterPosition.value.copy(this._emitterLocal);
        uniforms.radius.value = this.config.simulator.radius;
        uniforms.delta.value = simulationDelta;
        uniforms.emit.value = emitting ? 1 : 0;
        uniforms.emissionRate.value = this.config.generator.emission_rate;
        uniforms.spawnDelayRange.value.set(
            this.config.generator.spawn_delay.min,
            this.config.generator.spawn_delay.max,
        );
        uniforms.lifetimeRange.value.set(
            this.config.generator.lifetime.min,
            this.config.generator.lifetime.max,
        );
        uniforms.surfaceMode.value = surfaceMode;
        uniforms.surfaceOffset.value = this.config.emitter.surface_offset * inverseScale;
        uniforms.attachFraction.value = attachFraction;
        uniforms.surfaceFollow.value = this.config.simulator.surface_follow;
        uniforms.surfaceReleaseCurve.value = this._surfaceReleaseCurveTexture;
        uniforms.surfaceFlowEnabled.value = this.config.surface_flow.enabled ? 1 : 0;
        uniforms.surfacePhaseFraction.value = surfacePhaseFraction;
        uniforms.surfacePhaseFollow.value = this.config.surface_flow.follow;
        this._renderSimulationScene(renderer, this._positionTarget);
    }

    private _renderSimulationScene(renderer: WebGLRenderer, target: WebGLRenderTarget) {
        if (!this._simulationScene || !this._simulationCamera) return;
        const previousTarget = renderer.getRenderTarget();
        const previousAutoClear = renderer.autoClear;
        const previousXr = renderer.xr.enabled;
        try {
            renderer.xr.enabled = false;
            renderer.autoClear = false;
            renderer.setRenderTarget(target);
            renderer.render(this._simulationScene, this._simulationCamera);
        } finally {
            renderer.setRenderTarget(previousTarget);
            renderer.autoClear = previousAutoClear;
            renderer.xr.enabled = previousXr;
        }
    }

    private _createParticleResources() {
        const amount = HERO_SPIRIT_AMOUNT_MAP[this.config.simulator.amount];
        const pointGeometry = this._createPointGeometry(amount.width, amount.height);
        const triangleGeometry = this._createTriangleGeometry(amount.width, amount.height);
        const pointMaterial = this._createParticleMaterial(POINTS_VERTEX_SOURCE);
        const triangleMaterial = this._createParticleMaterial(TRIANGLES_VERTEX_SOURCE, true);
        this._pointMesh = new Points(pointGeometry, pointMaterial);
        this._triangleMesh = new Mesh(triangleGeometry, triangleMaterial);
        this._pointMesh.name = "the_spirit_points";
        this._triangleMesh.name = "the_spirit_triangles";
        this._pointMesh.frustumCulled = false;
        this._triangleMesh.frustumCulled = false;
        this._pointMesh.castShadow = true;
        this._pointMesh.receiveShadow = true;
        this._triangleMesh.castShadow = true;
        this._triangleMesh.receiveShadow = true;
        this._pointDepthMaterial = this._createDepthMaterial(DEPTH_POINTS_VERTEX_SOURCE);
        this._triangleDepthMaterial = this._createDepthMaterial(DEPTH_TRIANGLES_VERTEX_SOURCE, true);
        this._pointMesh.customDepthMaterial = this._pointDepthMaterial;
        this._triangleMesh.customDepthMaterial = this._triangleDepthMaterial;
        this.add(this._pointMesh, this._triangleMesh);
        this._createMotionResources(pointGeometry, triangleGeometry);
    }

    private _createParticleMaterial(vertexShader: string, triangles = false) {
        const material = new ShaderMaterial({
            defines: triangles ? {} : { POINT_PARTICLE: 1 },
            uniforms: {
                ...UniformsUtils.clone(UniformsLib.lights),
                texturePosition: { value: this._positionTarget?.texture ?? null },
                textureVelocity: { value: this._velocityTarget?.texture ?? null },
                worldScale: { value: this._worldScale },
                flipRatio: { value: 0 },
                particleSize: { value: this.config.rendering.particle_size },
                color1: { value: this._color1.clone() },
                color2: { value: this._color2.clone() },
                spiritBgColor: { value: new Color(this.config.rendering.bgColor) },
                emissiveIntensity: { value: this.config.rendering.emissive_intensity },
                shadowDarkness: { value: this.config.rendering.shadowDarkness },
                opacity: { value: this.config.rendering.opacity },
                surfaceFlowEnabled: { value: this.config.surface_flow.enabled ? 1 : 0 },
                surfacePhaseFraction: { value: this._getSurfacePhaseFraction() },
                surfaceStartSize: { value: this.config.surface_flow.start_size },
            },
            vertexShader,
            fragmentShader: PARTICLE_FRAGMENT_SOURCE,
            lights: true,
            depthTest: true,
            depthWrite: false,
            transparent: true,
            blending: NormalBlending,
            side: DoubleSide,
        });
        return material;
    }

    private _createDepthMaterial(vertexShader: string, triangles = false) {
        return new ShaderMaterial({
            defines: triangles ? {} : { POINT_PARTICLE: 1 },
            uniforms: {
                texturePosition: { value: this._positionTarget?.texture ?? null },
                textureVelocity: { value: this._velocityTarget?.texture ?? null },
                worldScale: { value: this._worldScale },
                flipRatio: { value: 0 },
                particleSize: { value: this.config.rendering.particle_size },
                surfaceFlowEnabled: { value: this.config.surface_flow.enabled ? 1 : 0 },
                surfacePhaseFraction: { value: this._getSurfacePhaseFraction() },
                surfaceStartSize: { value: this.config.surface_flow.start_size },
            },
            vertexShader,
            fragmentShader: DEPTH_FRAGMENT_SOURCE,
            depthTest: true,
            depthWrite: true,
            blending: NoBlending,
            side: DoubleSide,
        });
    }

    private _createMotionResources(pointGeometry: BufferGeometry, triangleGeometry: BufferGeometry) {
        const makeUniforms = () => ({
            texturePosition: { value: this._positionTarget?.texture ?? null },
            texturePrevPosition: { value: this._previousPositionTarget?.texture ?? null },
            textureVelocity: { value: this._velocityTarget?.texture ?? null },
            prevModelViewMatrix: { value: new Matrix4() },
            worldScale: { value: this._worldScale },
            flipRatio: { value: 0 },
            particleSize: { value: this.config.rendering.particle_size },
            surfaceFlowEnabled: { value: this.config.surface_flow.enabled ? 1 : 0 },
            surfacePhaseFraction: { value: this._getSurfacePhaseFraction() },
            surfaceStartSize: { value: this.config.surface_flow.start_size },
            sceneDepth: { value: null },
            resolution: { value: new Vector2(1, 1) },
            hasSceneDepth: { value: 0 },
        });
        this._motionPointMaterial = new ShaderMaterial({
            defines: { POINT_PARTICLE: 1 },
            uniforms: makeUniforms(),
            vertexShader: MOTION_POINTS_VERTEX_SOURCE,
            fragmentShader: MOTION_FRAGMENT_SOURCE,
            depthTest: true,
            depthWrite: true,
            side: DoubleSide,
            blending: NoBlending,
        });
        this._motionTriangleMaterial = new ShaderMaterial({
            uniforms: makeUniforms(),
            vertexShader: MOTION_TRIANGLES_VERTEX_SOURCE,
            fragmentShader: MOTION_FRAGMENT_SOURCE,
            depthTest: true,
            depthWrite: true,
            side: DoubleSide,
            blending: NoBlending,
        });
        this._motionPointMesh = new Points(pointGeometry, this._motionPointMaterial);
        this._motionTriangleMesh = new Mesh(triangleGeometry, this._motionTriangleMaterial);
        this._motionPointMesh.frustumCulled = false;
        this._motionTriangleMesh.frustumCulled = false;
        this._motionPointMesh.visible = false;
        this._motionTriangleMesh.visible = false;
        this._motionScene.add(this._motionPointMesh, this._motionTriangleMesh);
    }

    private _createPointGeometry(width: number, height: number) {
        const count = width * height;
        const position = new Float32Array(count * 3);
        for (let index = 0; index < count; index++) {
            const offset = index * 3;
            position[offset] = (index % width) / width;
            position[offset + 1] = Math.floor(index / width) / height;
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
        return geometry;
    }

    private _createTriangleGeometry(width: number, height: number) {
        const count = width * height;
        const position = new Float32Array(count * 9);
        const positionFlip = new Float32Array(count * 9);
        const fboUv = new Float32Array(count * 6);
        const angle = Math.PI * 2 / 3;
        const angles = [
            Math.sin(angle * 2 + Math.PI), Math.cos(angle * 2 + Math.PI),
            Math.sin(angle + Math.PI), Math.cos(angle + Math.PI),
            Math.sin(angle * 3 + Math.PI), Math.cos(angle * 3 + Math.PI),
            Math.sin(angle * 2), Math.cos(angle * 2),
            Math.sin(angle), Math.cos(angle),
            Math.sin(angle * 3), Math.cos(angle * 3),
        ];
        for (let index = 0; index < count; index++) {
            const i6 = index * 6;
            const i9 = index * 9;
            const source = index % 2 ? angles : angles.slice(6).concat(angles.slice(0, 6));
            const flipped = index % 2 ? angles.slice(6).concat(angles.slice(0, 6)) : angles;
            for (let vertex = 0; vertex < 3; vertex++) {
                position[i9 + vertex * 3] = source[vertex * 2];
                position[i9 + vertex * 3 + 1] = source[vertex * 2 + 1];
                positionFlip[i9 + vertex * 3] = flipped[vertex * 2];
                positionFlip[i9 + vertex * 3 + 1] = flipped[vertex * 2 + 1];
                fboUv[i6 + vertex * 2] = (index % width) / width;
                fboUv[i6 + vertex * 2 + 1] = Math.floor(index / width) / height;
            }
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
        geometry.setAttribute("positionFlip", new Float32BufferAttribute(positionFlip, 3));
        geometry.setAttribute("fboUV", new Float32BufferAttribute(fboUv, 2));
        return geometry;
    }

    private _updateParticleMaterials() {
        if (!this._positionTarget || !this._previousPositionTarget) return;
        this._tmpColor.set(this.config.rendering.color1);
        this._color1.lerp(this._tmpColor, 0.05);
        this._tmpColor.set(this.config.rendering.color2);
        this._color2.lerp(this._tmpColor, 0.05);
        this._flipRatio = this._flipRatio > 0.5 ? 0 : 1;
        [this._pointMesh?.material, this._triangleMesh?.material].forEach((material) => {
            if (!material) return;
            material.uniforms.texturePosition.value = this._positionTarget!.texture;
            material.uniforms.textureVelocity.value = this._velocityTarget?.texture ?? null;
            material.uniforms.worldScale.value = this._worldScale;
            material.uniforms.particleSize.value = this.config.rendering.particle_size;
            material.uniforms.color1.value.copy(this._color1);
            material.uniforms.color2.value.copy(this._color2);
            material.uniforms.spiritBgColor.value.set(this.config.rendering.bgColor);
            material.uniforms.emissiveIntensity.value = this.config.rendering.emissive_intensity;
            material.uniforms.shadowDarkness.value = this.config.rendering.shadowDarkness;
            material.uniforms.opacity.value = this.config.rendering.opacity;
            material.uniforms.surfaceFlowEnabled.value = this.config.surface_flow.enabled ? 1 : 0;
            material.uniforms.surfacePhaseFraction.value = this._getSurfacePhaseFraction();
            material.uniforms.surfaceStartSize.value = this.config.surface_flow.start_size;
            if (material.uniforms.flipRatio) material.uniforms.flipRatio.value = this._flipRatio;
        });
        [this._pointDepthMaterial, this._triangleDepthMaterial].forEach((material) => {
            if (!material) return;
            material.uniforms.texturePosition.value = this._positionTarget!.texture;
            material.uniforms.textureVelocity.value = this._velocityTarget?.texture ?? null;
            material.uniforms.worldScale.value = this._worldScale;
            material.uniforms.particleSize.value = this.config.rendering.particle_size;
            material.uniforms.surfaceFlowEnabled.value = this.config.surface_flow.enabled ? 1 : 0;
            material.uniforms.surfacePhaseFraction.value = this._getSurfacePhaseFraction();
            material.uniforms.surfaceStartSize.value = this.config.surface_flow.start_size;
            if (material.uniforms.flipRatio) material.uniforms.flipRatio.value = this._flipRatio;
        });
    }

    private _syncParticleVisibility() {
        const visible = this.config.enabled && this._particlesAlive;
        if (this._pointMesh) this._pointMesh.visible = visible && !this.config.rendering.useTriangleParticles;
        if (this._triangleMesh) this._triangleMesh.visible = visible && this.config.rendering.useTriangleParticles;
        if (this._motionPointMesh) this._motionPointMesh.visible = visible && !this.config.rendering.useTriangleParticles;
        if (this._motionTriangleMesh) this._motionTriangleMesh.visible = visible && this.config.rendering.useTriangleParticles;
    }

    private _syncEmitterDebug() {
        this._emitterDebug.visible = this.config.enabled && this.config.emitter.debug;
    }

    private _applyVisualStyle(style: HeroSpiritVisualStyle) {
        this.config.rendering.style = style;
        if (style === "custom") return;
        const preset = HERO_SPIRIT_VISUAL_STYLES[style];
        this.config.rendering.color1 = preset.color1;
        this.config.rendering.color2 = preset.color2;
        this.config.rendering.bgColor = preset.bgColor;
        this.config.rendering.emissive_intensity = preset.emissiveIntensity;
    }

    private _updateSurfaceReleaseCurveTexture() {
        const curve = this.config.surface_flow.release_curve;
        for (let index = 0; index < SURFACE_CURVE_SAMPLES; index++) {
            const value = Math.round(evalCurve(curve, index / (SURFACE_CURVE_SAMPLES - 1)) * 255);
            const offset = index * 4;
            this._surfaceReleaseCurveData[offset] = value;
            this._surfaceReleaseCurveData[offset + 1] = value;
            this._surfaceReleaseCurveData[offset + 2] = value;
            this._surfaceReleaseCurveData[offset + 3] = 255;
        }
        this._surfaceReleaseCurveTexture.needsUpdate = true;
    }

    private _getSurfacePhaseFraction() {
        const averageLifetime = Math.max(
            0.0001,
            (this.config.generator.lifetime.min + this.config.generator.lifetime.max) * 0.5,
        );
        return Math.min(
            0.95,
            Math.max(0.0001, this.config.surface_flow.duration * this.config.simulator.speed / averageLifetime),
        );
    }

    private _syncSurfaceFlowDebug() {
        const visible = this.config.enabled
            && this.config.surface_flow.enabled
            && this.config.surface_flow.debug
            && this._surfaceSource.count > 0;
        this._surfaceDebugLines.visible = visible;
        if (!visible) return;

        this._surfaceDebugRelease.copy(this._airVelocityLocal)
            .multiplyScalar(this.config.simulator.wind_influence)
            .addScaledVector(this._heroVelocityLocal, -this.config.simulator.velocity_inherit);
        const lineLength = 0.045 / Math.max(0.00001, this._worldScale);
        let lineIndex = 0;
        for (let sample = 0; sample < SURFACE_DEBUG_SAMPLES; sample++) {
            const anchor = Math.floor((sample + 0.5) / SURFACE_DEBUG_SAMPLES * this._surfaceSource.count);
            if (!this._surfaceSource.copyPosition(anchor, this._surfaceDebugPosition)
                || !this._surfaceSource.copyNormal(anchor, this._surfaceDebugNormal)) continue;

            this._writeSurfaceDebugLine(lineIndex++, this._surfaceDebugPosition, this._surfaceDebugNormal, lineLength);
            this._surfaceDebugTangent.copy(this._surfaceDebugRelease)
                .addScaledVector(this._surfaceDebugNormal, -this._surfaceDebugRelease.dot(this._surfaceDebugNormal));
            if (this._surfaceDebugTangent.lengthSq() < 0.000001) {
                this._surfaceDebugTangent.set(1, 0, 0).cross(this._surfaceDebugNormal);
            }
            this._surfaceDebugTangent.normalize();
            this._writeSurfaceDebugLine(lineIndex++, this._surfaceDebugPosition, this._surfaceDebugTangent, lineLength);

            this._surfaceDebugTangent.copy(this._surfaceDebugRelease);
            if (this._surfaceDebugTangent.lengthSq() < 0.000001) this._surfaceDebugTangent.set(0, 0, -1);
            this._surfaceDebugTangent.normalize();
            this._writeSurfaceDebugLine(lineIndex++, this._surfaceDebugPosition, this._surfaceDebugTangent, lineLength);
        }
        this._surfaceDebugGeometry.setDrawRange(0, lineIndex * 2);
        (this._surfaceDebugGeometry.getAttribute("position") as Float32BufferAttribute).needsUpdate = true;
    }

    private _writeSurfaceDebugLine(index: number, start: Vector3, direction: Vector3, length: number) {
        const offset = index * 6;
        start.toArray(this._surfaceDebugPositions, offset);
        this._surfaceDebugEnd.copy(start).addScaledVector(direction, length)
            .toArray(this._surfaceDebugPositions, offset + 3);
    }
}
