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
    syncConfigDebugToggles,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { evalCurve } from "@soulmine/tp-menu/tweakpane/MotionCurve";
import options from "../../options";
import type {
    CloudCompositeLayer,
    CloudCompositeLayerProvider,
} from "../CloudField/CloudScreenPass";
import { Hero } from "../Hero/Hero";
import { GrassInteractionState, type HeroMotionAnimationState } from "../Hero/HeroMotionTypes";
import { MorphMesh } from "../MorphMesh/MorphMesh";
import type { WorldWind } from "../WorldWind/WorldWind";
import {
    createHeroSpiritConfig,
    HERO_SPIRIT_AMOUNT_MAP,
    HERO_SPIRIT_CONFIG_KEY,
    HERO_SPIRIT_SCHEMA_VERSION,
    heroSpiritUsesStylizedFlow,
    heroSpiritUsesWorldAnchoring,
    HeroSpiritAmount,
    HeroSpiritConfig,
    HeroSpiritQuickPatch,
    HeroSpiritVisualStyle,
    normalizeHeroSpiritConfig,
} from "./HeroSpiritConfig";
import { HeroSpiritCloudCompositeLayer } from "./HeroSpiritCloudCompositeLayer";
import { HeroSpiritSurfaceSource } from "./HeroSpiritSurfaceSource";
import {
    HERO_SPIRIT_ACTIVATION_INFO,
    HERO_SPIRIT_ACTIVATION_LEGEND,
    HERO_SPIRIT_ACTIVATION_MONITORS,
    HERO_SPIRIT_BIRD_MATERIAL_INFO,
    HERO_SPIRIT_CLOUD_INTERACTION_INFO,
    HERO_SPIRIT_CLOUD_INTERACTION_MONITORS,
    HERO_SPIRIT_EMITTER_LEGEND,
    HERO_SPIRIT_EMITTER_INFO,
    HERO_SPIRIT_FLOW_INFO,
    HERO_SPIRIT_GENERATOR_INFO,
    HERO_SPIRIT_GUI,
    HERO_SPIRIT_LEGACY_ROOT_INFO,
    HERO_SPIRIT_POST_INFO,
    HERO_SPIRIT_RENDER_APPEARANCE_INFO,
    HERO_SPIRIT_RENDER_INFO,
    HERO_SPIRIT_RENDER_LIFECYCLE_INFO,
    HERO_SPIRIT_ROOT_INFO,
    HERO_SPIRIT_SIMULATOR_INFO,
    HERO_SPIRIT_SURFACE_FLOW_INFO,
    HERO_SPIRIT_SURFACE_FLOW_LEGEND,
    HERO_SPIRIT_TRAIL_SOLVER_INFO,
    HERO_SPIRIT_TRAIL_SPIRIT_INFO,
    HERO_SPIRIT_TRAIL_VOLUME_FLOW_INFO,
    HERO_SPIRIT_MOTION_SYNC_INFO,
    HERO_SPIRIT_MOTION_SYNC_LEGEND,
    HERO_SPIRIT_MOTION_SYNC_MONITORS,
} from "./HeroSpiritGuiMeta";
import {
    HeroSpiritDebugGizmoAdapter,
    type HeroSpiritDebugCaptureRequest,
    type HeroSpiritDebugFrame,
} from "./HeroSpiritDebugGizmo";
import {
    registerSunFlyQuickControlTarget,
    SUNFLY_QUICK_CONTROL_TARGETS,
    type SunFlyQuickControlTargetId,
} from "../QuickControls/SunFlyQuickControlNavigation";

const SPIRIT_CURL_SOURCE = require("./shaders/spiritCurl.glsl");
const SURFACE_STATE_SOURCE = require("./shaders/surfaceState.glsl");
const VISUAL_STATE_SOURCE = require("./shaders/visualState.glsl");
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
const HERO_SPIRIT_EMISSION_EPSILON = 0.00001;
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

export class HeroSpirit extends Group implements CloudCompositeLayerProvider {
    static guiFolder: FolderApi | null = null;

    readonly config: HeroSpiritConfig;
    private readonly _debugGizmoAdapter: HeroSpiritDebugGizmoAdapter;
    private _debugGizmoHostAttached = false;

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
    private _surfacePointMesh: Points<BufferGeometry, ShaderMaterial> | null = null;
    private _surfaceTriangleMesh: Mesh<BufferGeometry, ShaderMaterial> | null = null;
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
    private _activationResponseT = 0;
    private _activationVisibilityResponseT = 1;
    private _activationFlightElapsed = 0;
    private _activationFlightActive = false;
    private _emissionStrength = 0;
    private _activationVisualStrength = 0;
    private _activationVisibility = 1;
    private _landingPoolResetDone = false;
    private _simulationTime = 0;
    private _surfaceWallTime = 0;
    private _visualSimulationSpeed = 1;
    private _followPointTime = 0;
    private _flipRatio = 0;
    private _activeVisualStyle: HeroSpiritVisualStyle = "custom";
    private _resetRequested = false;
    private _hasPreviousEmitterWorld = false;
    private _emitterFrameVelocityValid = false;
    private readonly _quickControlTargetDisposers: Array<() => void> = [];
    private readonly _configListeners = new Set<() => void>();
    private _legacyGuiFolder: FolderApi | null = null;
    private _surfaceGuiFolder: FolderApi | null = null;
    private _trailSolverGuiFolder: FolderApi | null = null;
    private _trailSpiritGuiFolder: FolderApi | null = null;
    private _trailVolumeGuiFolder: FolderApi | null = null;
    private readonly _activationSpeedGuiBindings: Array<{ hidden: boolean; disabled: boolean }> = [];
    private readonly _activationTimingGuiBindings: Array<{ hidden: boolean; disabled: boolean }> = [];
    private readonly _activationLegacyGuiBindings: Array<{ hidden: boolean; disabled: boolean }> = [];
    private readonly _motionSurfaceGuiBindings: Array<{ hidden: boolean; disabled: boolean }> = [];
    private readonly _motionWorldGuiBindings: Array<{ hidden: boolean; disabled: boolean }> = [];
    private readonly _surfaceStylizedGuiBindings: Array<{ hidden: boolean; disabled: boolean }> = [];
    private readonly _trailCommonGuiBindings: Array<{ hidden: boolean; disabled: boolean }> = [];
    private readonly _legacySurfaceTrailGuiBindings: Array<{ hidden: boolean; disabled: boolean }> = [];
    private readonly _birdDitherGuiBindings: Array<{ hidden: boolean; disabled: boolean }> = [];
    private readonly _motionBlurGuiBindings: Array<{ hidden: boolean; disabled: boolean }> = [];
    private readonly _bloomGuiBindings: Array<{ hidden: boolean; disabled: boolean }> = [];
    private readonly _cloudHashGuiBindings: Array<{ hidden: boolean; disabled: boolean }> = [];
    private readonly _cloudCompositeGuiBindings: Array<{ hidden: boolean; disabled: boolean }> = [];

    private _cloudInteractionAvailable = false;
    private _cloudInteractionUnavailableReason = "Cloud недоступен";
    private _cloudCompositeActive = false;
    private _cloudCompositeBasePassIsolated = false;
    private _cloudCompositePointColorWrite: boolean | null = null;
    private _cloudCompositeTriangleColorWrite: boolean | null = null;
    private _cloudCompositeLayer: HeroSpiritCloudCompositeLayer | null = null;
    private readonly _cloudInteractionRuntime: Record<string, string | number> = {
        active_mode: "Выключено",
        rt_size: "—",
        approx_memory_mib: 0,
    };

    private readonly _surfaceSource = new HeroSpiritSurfaceSource();
    private readonly _selfVelocityWorld = new Vector3();
    private readonly _heroSceneVelocityWorld = new Vector3();
    private readonly _heroRelativeVelocityWorld = new Vector3();
    private readonly _relativeAirVelocityWorld = new Vector3();
    private readonly _heroVelocityWorld = new Vector3();
    private readonly _ambientWindVelocityWorld = new Vector3();
    private readonly _releasedAirVelocityWorld = new Vector3();
    private readonly _airVelocityWorld = new Vector3();
    private readonly _flowTargetWorld = new Vector3();
    private readonly _softFlowWorld = new Vector3();
    private readonly _physicalFlowWorld = new Vector3();
    private readonly _heroForwardWorld = new Vector3();
    private readonly _heroVelocityLocal = new Vector3();
    private readonly _airVelocityLocal = new Vector3();
    private readonly _releasedAirVelocityLocal = new Vector3();
    private readonly _worldAdvectionDeltaLocal = new Vector3();
    private readonly _worldCurlOffsetLocal = new Vector3();
    private readonly _environmentShiftWorld = new Vector3();
    private readonly _previousEnvironmentShiftWorld = new Vector3();
    private readonly _environmentFrameDeltaWorld = new Vector3();
    private readonly _environmentHistoryDeltaWorld = new Vector3();
    private readonly _emitterFrameDeltaWorld = new Vector3();
    private readonly _windDirection = new Vector3();
    private readonly _trailP0 = new Vector3();
    private readonly _trailP1 = new Vector3();
    private readonly _trailP2 = new Vector3();
    private readonly _trailP3 = new Vector3();
    private readonly _worldToSpirit = new Matrix4();
    private readonly _trailHistory: Array<{ time: number; position: Vector3 }> = [];
    private _hasSmoothedFlow = false;
    private _lastFlowMode: HeroSpiritConfig["mode"] | null = null;
    private _lastMotionSyncMode: HeroSpiritConfig["motion_sync"]["mode"] | null = null;
    private _hasPreviousEnvironmentShift = false;
    private _motionFrameTeleported = false;
    private readonly _activationRuntime: Record<string, string | number> = {
        activation_state: "Idle",
        activation_mode: "Flight Legacy",
        activation_speed: 0,
        activation_speed_k: 0,
        activation_speed_mix: 0,
        activation_k: 0,
        finish_mode: "Natural tail",
        finish_k: 1,
    };
    private readonly _motionSyncRuntime: Record<string, string | number> = {
        motion_space: "Stylized",
        external_speed: 0,
        movement_mix: 1,
        world_hold: 0,
        world_shift: 0,
        release_speed: 0,
    };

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
        const rawStoredConfig = options.Get(HERO_SPIRIT_CONFIG_KEY, null) as Partial<HeroSpiritConfig> | null;
        const storageDefaults = createHeroSpiritConfig();
        const storedSchema = Number(rawStoredConfig?.schema_version);
        const shouldPersistSchemaMigration = !!rawStoredConfig
            && typeof rawStoredConfig === "object"
            && (!Number.isFinite(storedSchema) || storedSchema < HERO_SPIRIT_SCHEMA_VERSION);
        const migrationSource: Record<string, any> = rawStoredConfig
            && typeof rawStoredConfig === "object"
            ? { ...rawStoredConfig }
            : storageDefaults;
        // В старой схеме не было блоков activation/motion: сохраняем прежний
        // бинарный полётный шлюз и решатель Stylized.
        if (rawStoredConfig && typeof rawStoredConfig === "object") {
            migrationSource.mode = rawStoredConfig.mode === "legacy"
                || rawStoredConfig.mode === "surface_dissolve"
                ? rawStoredConfig.mode
                : rawStoredConfig.surface_flow?.enabled === true ? "surface_dissolve" : "legacy";
            migrationSource.activation = { ...(rawStoredConfig.activation ?? {}) };
            migrationSource.motion_sync = { ...(rawStoredConfig.motion_sync ?? {}) };
            if (!rawStoredConfig.activation
                || !Number.isFinite(storedSchema)
                || storedSchema < 6) {
                migrationSource.activation.mode = "flight";
            }
            if (!rawStoredConfig.motion_sync) migrationSource.motion_sync.mode = "stylized";
            if (!Number.isFinite(storedSchema) || storedSchema < 7) {
                migrationSource.activation.speed_mix = 1;
                migrationSource.activation.finish_mode = "natural_tail";
                migrationSource.motion_sync.movement_mix = 1;
            }
            // Quick Control exposes one canonical activation contract. Migrate
            // older saves once so its speed interval is effective immediately,
            // without waiting for the user to touch the control first.
            if (!Number.isFinite(storedSchema) || storedSchema < 11) {
                migrationSource.activation.mode = "flight_speed";
            }
        }
        // Normalize the raw save. options.Read() deep-fills current-schema fields
        // first and would hide schema-9 lifecycle mirrors before migration.
        this.config = normalizeHeroSpiritConfig(migrationSource);
        this._debugGizmoAdapter = new HeroSpiritDebugGizmoAdapter({
            config: this.config,
            captureFrame: (target, request) => this._copyDebugGizmoFrame(target, request),
            onHostAttached: (attached) => {
                this._debugGizmoHostAttached = attached;
                this._syncEmitterDebug();
                this._syncSurfaceFlowDebug();
            },
        });
        if (!rawStoredConfig || shouldPersistSchemaMigration) options.Set(HERO_SPIRIT_CONFIG_KEY, this.config);
        if (this.config.simulator.speed > 0.0001) {
            this._visualSimulationSpeed = this.config.simulator.speed;
        }
        this._activeVisualStyle = this.config.rendering.style;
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
        this._syncGuiModeVisibility();
        options.Set(HERO_SPIRIT_CONFIG_KEY, this.config);
        this.visible = this.config.enabled;
        if (!this.config.enabled) {
            this._resetActivationState();
            this._resetMotionFrameState();
            this.releaseHeavyResources();
        }
        this._syncEmitterDebug();
        this._syncSurfaceFlowDebug();
        (options.gui as any)?.refresh?.();
        this._emitConfigChange();
    }

    subscribeConfig(listener: () => void) {
        this._configListeners.add(listener);
        return () => this._configListeners.delete(listener);
    }

    /** Единый sparse provider для scene-wide DebugGizmoHost. */
    getDebugGizmoProvider() {
        return this._debugGizmoAdapter.provider;
    }

    setDebugGizmoHostAttached(attached: boolean) {
        this._debugGizmoAdapter.setHostAttached(attached);
    }

    /**
     * Reconciles a Project Save mutation with the live HeroSpirit owner.
     * RuntimeConfigRegistry writes into `config` directly, so normalization
     * must preserve all object identities used by Tweakpane before the GPU
     * resources are released exactly once for a lazy rebuild on the next frame.
     */
    applyRuntimeConfig() {
        this._normalizeConfigInPlace();
        this._syncGuiModeVisibility();
        this.visible = this.config.enabled;
        this._resetActivationState();
        this._resetMotionFrameState();
        this.releaseHeavyResources();
        if (!this.config.enabled) this._surfaceSource.restoreBirdMaterials();
        this._syncEmitterDebug();
        this._syncSurfaceFlowDebug();
        this._emitConfigChange();
    }

    applyQuickPatch(patch: HeroSpiritQuickPatch, commit = true) {
        const previousMode = this.config.mode;
        const previousActivationMode = this.config.activation.mode;
        const previousMotionMode = this.config.motion_sync.mode;
        const previousTrailSolverMode = this.config.trail_solver.mode;
        const previousAmount = this.config.simulator.amount;
        if (patch.mode !== undefined) this.config.mode = patch.mode;
        if (patch.activation_mode !== undefined) this.config.activation.mode = patch.activation_mode;
        if (patch.activation_speed_source !== undefined) this.config.activation.speed_source = patch.activation_speed_source;
        if (patch.activation_speed_range) Object.assign(this.config.activation.speed_range, patch.activation_speed_range);
        if (patch.activation_speed_mix !== undefined) this.config.activation.speed_mix = patch.activation_speed_mix;
        if (patch.activation_rise_time !== undefined) this.config.activation.rise_time = patch.activation_rise_time;
        if (patch.activation_fall_time !== undefined) this.config.activation.fall_time = patch.activation_fall_time;
        if (patch.activation_start_delay !== undefined) this.config.activation.start_delay = patch.activation_start_delay;
        if (patch.activation_finish_mode !== undefined) this.config.activation.finish_mode = patch.activation_finish_mode;
        if (patch.activation_curve_preset !== undefined) this.config.activation.curve_preset = patch.activation_curve_preset;
        if (patch.activation_curve) this.config.activation.curve.splice(0, 4, ...patch.activation_curve);
        if (patch.motion_sync_mode !== undefined) this.config.motion_sync.mode = patch.motion_sync_mode;
        if (patch.motion_external_mix !== undefined) this.config.motion_sync.external_mix = patch.motion_external_mix;
        if (patch.motion_movement_mix !== undefined) this.config.motion_sync.movement_mix = patch.motion_movement_mix;
        if (patch.motion_world_lock !== undefined) this.config.motion_sync.world_lock = patch.motion_world_lock;
        if (patch.motion_release_inherit !== undefined) this.config.motion_sync.release_inherit = patch.motion_release_inherit;
        if (patch.trail_solver_mode !== undefined) this.config.trail_solver.mode = patch.trail_solver_mode;
        if (patch.trail_handoff_time !== undefined) this.config.trail_solver.handoff_time = patch.trail_handoff_time;
        if (patch.trail_curl_strength !== undefined) this.config.trail_solver.curl_strength = patch.trail_curl_strength;
        if (patch.trail_curl_scale !== undefined) this.config.trail_solver.curl_scale = patch.trail_curl_scale;
        if (patch.trail_noise_time_scale !== undefined) {
            this.config.trail_solver.noise_time_scale = patch.trail_noise_time_scale;
        }
        if (patch.trail_spirit_attraction !== undefined) {
            this.config.trail_solver.spirit.attraction = patch.trail_spirit_attraction;
        }
        if (patch.trail_volume_base_flow !== undefined) {
            this.config.trail_solver.volume_flow.base_flow = patch.trail_volume_base_flow;
        }
        if (patch.surface_trajectory !== undefined) {
            this.config.surface_flow.trajectory = patch.surface_trajectory;
        }
        if (patch.surface_duration !== undefined) this.config.surface_flow.duration = patch.surface_duration;
        if (patch.emission_rate !== undefined) this.config.generator.emission_rate = patch.emission_rate;
        if (patch.simulator_amount !== undefined) this.config.simulator.amount = patch.simulator_amount;
        if (patch.spawn_delay) Object.assign(this.config.generator.spawn_delay, patch.spawn_delay);
        if (patch.lifetime) Object.assign(this.config.generator.lifetime, patch.lifetime);
        if (patch.relative_wind !== undefined) this.config.simulator.relative_wind = patch.relative_wind;
        if (patch.spread !== undefined) this.config.simulator.spread = patch.spread;
        if (patch.particle_size !== undefined) this.config.rendering.particle_size = patch.particle_size;
        if (patch.opacity !== undefined) this.config.rendering.opacity = patch.opacity;
        if (patch.color1 !== undefined) {
            this.config.rendering.color1 = patch.color1;
        }
        if (patch.color2 !== undefined) {
            this.config.rendering.color2 = patch.color2;
        }
        if (patch.surface_flow_enabled !== undefined) {
            this.config.mode = patch.surface_flow_enabled ? "surface_dissolve" : "legacy";
        }
        if (patch.bird_material_mode !== undefined) this.config.bird_material.mode = patch.bird_material_mode;
        if (patch.post_fxaa !== undefined) this.config.postprocessing.fxaa = patch.post_fxaa;
        if (patch.post_motion_blur !== undefined) this.config.postprocessing.motionBlur = patch.post_motion_blur;
        this._storeActiveVisualProfile();
        this._normalizeConfigInPlace();
        this._syncGuiModeVisibility();
        if (this.config.activation.mode !== previousActivationMode) {
            this._resetActivationState();
            // Flight и timed activation по-разному инициализируют первый pool.
            // Переключение режима не должно оставлять texel со старым ramp.
            this.releaseHeavyResources();
        }
        if (this.config.mode !== previousMode || this.config.motion_sync.mode !== previousMotionMode) {
            this._resetMotionFrameState();
            this.releaseHeavyResources();
        } else if (this.config.trail_solver.mode !== previousTrailSolverMode) {
            // Solver variants share the same pool/FBO. Keep living particles
            // and only restart the CPU-side guide/noise frame for comparison.
            this._resetMotionFrameState();
        }
        if (this.config.simulator.amount !== previousAmount) {
            this.config.simulator.radius = HERO_SPIRIT_AMOUNT_MAP[this.config.simulator.amount].radius;
            this.releaseHeavyResources();
        }
        this._syncEmitterDebug();
        this._syncSurfaceFlowDebug();
        if (commit) {
            options.Set(HERO_SPIRIT_CONFIG_KEY, this.config);
            (options.gui as any)?.refresh?.();
            this._emitConfigChange();
        }
    }

    initGUI(
        parentFolder: FolderApi = options.gui as unknown as FolderApi,
        parentAncestors: FolderApi[] = [],
    ) {
        if (HeroSpirit.guiFolder) return HeroSpirit.guiFolder;
        const folder = HeroSpirit.guiFolder = parentFolder.addFolder({
            title: HERO_SPIRIT_GUI.root.title,
            expanded: false,
        });
        const onChange = (rebuild = false) => {
            this._storeActiveVisualProfile();
            this._normalizeConfigInPlace();
            this._syncGuiModeVisibility();
            options.Set(HERO_SPIRIT_CONFIG_KEY, this.config);
            this.visible = this.config.enabled;
            if (!this.config.enabled || rebuild) this.releaseHeavyResources();
            this._syncEmitterDebug();
            this._syncSurfaceFlowDebug();
            this._emitConfigChange();
        };
        const enabledBinding = folder.addInput(this.config, "enabled").on("change", () => onChange());
        addConfigEnableToggle({
            folder,
            getEnabled: () => this.config.enabled === true,
            setEnabled: (enabled) => this.setEnabled(enabled),
            tooltip: "Создаёт или освобождает runtime-эффект The Spirit у героя",
            sourceBinding: enabledBinding,
        });

        const modeBinding = folder.addInput(
            this.config,
            "mode",
            canonicalControlOptions(HERO_SPIRIT_GUI.root.mode),
        ).on("change", () => {
            this._resetMotionFrameState();
            onChange(true);
        });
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
            onReset: () => {
                this._activeVisualStyle = this.config.rendering.style;
                this._applyVisualStyle(this.config.rendering.style);
                this._resetActivationState();
                this._resetMotionFrameState();
                onChange(true);
            },
        });

        const activation = folder.addFolder({ title: HERO_SPIRIT_GUI.activation.title, expanded: true });
        const activationModeBinding = activation.addInput(
            this.config.activation,
            "mode",
            canonicalControlOptions(HERO_SPIRIT_GUI.activation.mode),
        ).on("change", () => {
            this._resetActivationState();
            // Меняется владелец первого заполнения pool: Flight использует
            // start_ramp, а Smooth/Speed — собственную activation envelope.
            onChange(true);
        });
        this._activationSpeedGuiBindings.push(
            activation.addInput(
                this.config.activation,
                "speed_source",
                canonicalControlOptions(HERO_SPIRIT_GUI.activation.speedSource),
            ).on("change", () => onChange()),
        );
        const activationSpeedRangeBinding = activation.addInput(
            this.config.activation,
            "speed_range",
            canonicalControlOptions(HERO_SPIRIT_GUI.activation.speedRange),
        ).on("change", () => onChange());
        const activationSpeedMixBinding = activation.addInput(
            this.config.activation,
            "speed_mix",
            canonicalControlOptions(HERO_SPIRIT_GUI.activation.speedMix),
        ).on("change", () => onChange());
        const activationRiseBinding = activation.addInput(
            this.config.activation,
            "rise_time",
            canonicalControlOptions(HERO_SPIRIT_GUI.activation.riseTime),
        ).on("change", () => onChange());
        const activationFallBinding = activation.addInput(
            this.config.activation,
            "fall_time",
            canonicalControlOptions(HERO_SPIRIT_GUI.activation.fallTime),
        ).on("change", () => onChange());
        const activationFinishBinding = activation.addInput(
            this.config.activation,
            "finish_mode",
            canonicalControlOptions(HERO_SPIRIT_GUI.activation.finishMode),
        ).on("change", () => onChange());
        this._activationSpeedGuiBindings.push(
            activationSpeedRangeBinding,
            activationSpeedMixBinding,
        );
        this._activationTimingGuiBindings.push(
            activationRiseBinding,
            activationFallBinding,
            activation.addInput(
                this.config.activation,
                "start_delay",
                canonicalControlOptions(HERO_SPIRIT_GUI.activation.startDelay),
            ).on("change", () => onChange()),
            activationFinishBinding,
        );
        const activationCurveChildStart = activation.children.length;
        const activationCurveControl = addCustomBezierControl({
            folder: activation,
            model: this.config.activation as unknown as Record<string, any>,
            curveKey: "curve",
            presetKey: "curve_preset",
            labelPreset: HERO_SPIRIT_GUI.activation.curvePreset,
            labelCurve: HERO_SPIRIT_GUI.activation.curve,
            onChange: () => onChange(),
        });
        this._activationTimingGuiBindings.push(
            ...activation.children.slice(activationCurveChildStart) as unknown as Array<{
                hidden: boolean;
                disabled: boolean;
            }>,
        );
        addConfigDescriptionList({
            folder: activation,
            expanded: false,
            model: this._activationRuntime,
            monitors: HERO_SPIRIT_ACTIVATION_MONITORS,
            lazyMonitors: true,
            includeGraphs: true,
            items: HERO_SPIRIT_ACTIVATION_INFO,
        });
        addConfigDebugToggle({
            folder: activation,
            model: this.config.activation as unknown as Record<string, any>,
            key: "debug",
            tooltip: "Activation phase, speed gate and emission gizmos",
            legend: HERO_SPIRIT_ACTIVATION_LEGEND,
            onChange: () => onChange(),
        });
        addConfigResetButton({
            folder: activation,
            target: this.config.activation,
            getDefaults: () => createHeroSpiritConfig().activation,
            tooltip: "Reset Spirit activation",
            onReset: () => {
                activationCurveControl.sync();
                this._resetActivationState();
                onChange();
            },
        });

        const motionSync = folder.addFolder({ title: HERO_SPIRIT_GUI.motionSync.title, expanded: false });
        const motionSyncModeBinding = motionSync.addInput(
            this.config.motion_sync,
            "mode",
            canonicalControlOptions(HERO_SPIRIT_GUI.motionSync.mode),
        ).on("change", () => {
            this._resetMotionFrameState();
            onChange(true);
        });
        this._motionSurfaceGuiBindings.push(motionSyncModeBinding);
        const externalMixBinding = motionSync.addInput(
            this.config.motion_sync,
            "external_mix",
            canonicalControlOptions(HERO_SPIRIT_GUI.motionSync.externalMix),
        ).on("change", () => onChange());
        const movementMixBinding = motionSync.addInput(
            this.config.motion_sync,
            "movement_mix",
            canonicalControlOptions(HERO_SPIRIT_GUI.motionSync.movementMix),
        ).on("change", () => onChange());
        const worldLockBinding = motionSync.addInput(
            this.config.motion_sync,
            "world_lock",
            canonicalControlOptions(HERO_SPIRIT_GUI.motionSync.worldLock),
        ).on("change", () => onChange());
        this._motionWorldGuiBindings.push(
            worldLockBinding,
            motionSync.addInput(
                this.config.motion_sync,
                "release_inherit",
                canonicalControlOptions(HERO_SPIRIT_GUI.motionSync.releaseInherit),
            ).on("change", () => onChange()),
        );
        addConfigDescriptionList({
            folder: motionSync,
            expanded: false,
            model: this._motionSyncRuntime,
            monitors: HERO_SPIRIT_MOTION_SYNC_MONITORS,
            lazyMonitors: true,
            includeGraphs: true,
            items: HERO_SPIRIT_MOTION_SYNC_INFO,
        });
        addConfigDebugToggle({
            folder: motionSync,
            model: this.config.motion_sync as unknown as Record<string, any>,
            key: "debug",
            tooltip: "Motion Sync world vectors and Trail guide",
            legend: HERO_SPIRIT_MOTION_SYNC_LEGEND,
            onChange: () => onChange(),
        });
        addConfigResetButton({
            folder: motionSync,
            target: this.config.motion_sync,
            getDefaults: () => createHeroSpiritConfig().motion_sync,
            tooltip: "Reset Spirit motion sync",
            onReset: () => {
                this._resetMotionFrameState();
                onChange(true);
            },
        });

        const trailSolver = folder.addFolder({
            title: HERO_SPIRIT_GUI.trailSolver.title,
            expanded: true,
        });
        this._trailSolverGuiFolder = trailSolver;
        const trailSolverModeBinding = trailSolver.addInput(
            this.config.trail_solver,
            "mode",
            canonicalControlOptions(HERO_SPIRIT_GUI.trailSolver.mode),
        ).on("change", () => {
            this._resetMotionFrameState();
            onChange();
        });
        const trailHandoffBinding = trailSolver.addInput(
            this.config.trail_solver,
            "handoff_time",
            canonicalControlOptions(HERO_SPIRIT_GUI.trailSolver.handoffTime),
        ).on("change", () => onChange());
        const trailCurlScaleBinding = trailSolver.addInput(
            this.config.trail_solver,
            "curl_scale",
            canonicalControlOptions(HERO_SPIRIT_GUI.trailSolver.curlScale),
        ).on("change", () => onChange());
        const trailCurlStrengthBinding = trailSolver.addInput(
            this.config.trail_solver,
            "curl_strength",
            canonicalControlOptions(HERO_SPIRIT_GUI.trailSolver.curlStrength),
        ).on("change", () => onChange());
        const trailNoiseTimeScaleBinding = trailSolver.addInput(
            this.config.trail_solver,
            "noise_time_scale",
            canonicalControlOptions(HERO_SPIRIT_GUI.trailSolver.noiseTimeScale),
        ).on("change", () => onChange());
        const trailPersistenceStartBinding = trailSolver.addInput(
            this.config.trail_solver,
            "persistence_start",
            canonicalControlOptions(HERO_SPIRIT_GUI.trailSolver.persistenceStart),
        ).on("change", () => onChange());
        const trailPersistenceEndBinding = trailSolver.addInput(
            this.config.trail_solver,
            "persistence_end",
            canonicalControlOptions(HERO_SPIRIT_GUI.trailSolver.persistenceEnd),
        ).on("change", () => onChange());
        const trailResponseBinding = trailSolver.addInput(
            this.config.trail_solver,
            "response",
            canonicalControlOptions(HERO_SPIRIT_GUI.trailSolver.response),
        ).on("change", () => onChange());
        this._trailCommonGuiBindings.push(
            trailHandoffBinding,
            trailCurlScaleBinding,
            trailCurlStrengthBinding,
            trailNoiseTimeScaleBinding,
            trailPersistenceStartBinding,
            trailPersistenceEndBinding,
            trailResponseBinding,
        );
        addConfigDescriptionList({
            folder: trailSolver,
            expanded: false,
            items: HERO_SPIRIT_TRAIL_SOLVER_INFO,
        });

        const trailSpirit = trailSolver.addFolder({
            title: HERO_SPIRIT_GUI.trailSolver.spirit.title,
            expanded: true,
        });
        this._trailSpiritGuiFolder = trailSpirit;
        const trailSpiritAttractionBinding = trailSpirit.addInput(
            this.config.trail_solver.spirit,
            "attraction",
            canonicalControlOptions(HERO_SPIRIT_GUI.trailSolver.spirit.attraction),
        ).on("change", () => onChange());
        trailSpirit.addInput(
            this.config.trail_solver.spirit,
            "attraction_inner",
            canonicalControlOptions(HERO_SPIRIT_GUI.trailSolver.spirit.attractionInner),
        ).on("change", () => onChange());
        trailSpirit.addInput(
            this.config.trail_solver.spirit,
            "attraction_outer",
            canonicalControlOptions(HERO_SPIRIT_GUI.trailSolver.spirit.attractionOuter),
        ).on("change", () => onChange());
        addConfigDescriptionList({
            folder: trailSpirit,
            expanded: false,
            items: HERO_SPIRIT_TRAIL_SPIRIT_INFO,
        });
        addConfigResetButton({
            folder: trailSpirit,
            target: this.config.trail_solver.spirit,
            getDefaults: () => createHeroSpiritConfig().trail_solver.spirit,
            tooltip: "Сбросить The Spirit Attractor",
            onReset: () => onChange(),
        });

        const trailVolume = trailSolver.addFolder({
            title: HERO_SPIRIT_GUI.trailSolver.volumeFlow.title,
            expanded: true,
        });
        this._trailVolumeGuiFolder = trailVolume;
        const trailVolumeBaseFlowBinding = trailVolume.addInput(
            this.config.trail_solver.volume_flow,
            "base_flow",
            canonicalControlOptions(HERO_SPIRIT_GUI.trailSolver.volumeFlow.baseFlow),
        ).on("change", () => onChange());
        addConfigDescriptionList({
            folder: trailVolume,
            expanded: false,
            items: HERO_SPIRIT_TRAIL_VOLUME_FLOW_INFO,
        });
        addConfigResetButton({
            folder: trailVolume,
            target: this.config.trail_solver.volume_flow,
            getDefaults: () => createHeroSpiritConfig().trail_solver.volume_flow,
            tooltip: "Сбросить Volume Flow",
            onReset: () => onChange(),
        });
        addConfigResetButton({
            folder: trailSolver,
            target: this.config.trail_solver,
            getDefaults: () => createHeroSpiritConfig().trail_solver,
            tooltip: "Сбросить post-Peel solver",
            onReset: () => {
                this._resetMotionFrameState();
                onChange();
            },
        });

        const legacy = folder.addFolder({ title: HERO_SPIRIT_GUI.legacy.title, expanded: false });
        this._legacyGuiFolder = legacy;
        const emitter = legacy.addFolder({ title: HERO_SPIRIT_GUI.emitter.title, expanded: false });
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
        const emissionRateBinding = generator.addInput(
            this.config.generator,
            "emission_rate",
            canonicalControlOptions(emissionRateMeta),
        )
            .on("change", () => onChange());
        const spawnDelayMeta = HERO_SPIRIT_GUI.generator.spawnDelay;
        generator.addInput(this.config.generator, "spawn_delay", canonicalControlOptions(spawnDelayMeta))
            .on("change", () => onChange());
        const lifetimeMeta = HERO_SPIRIT_GUI.generator.lifetime;
        const lifetimeBinding = generator.addInput(this.config.generator, "lifetime", canonicalControlOptions(lifetimeMeta))
            .on("change", () => onChange());
        const startRampMeta = HERO_SPIRIT_GUI.generator.startRamp;
        this._activationLegacyGuiBindings.push(
            generator.addInput(
                this.config.generator,
                "start_ramp",
                canonicalControlOptions(startRampMeta),
            ).on("change", () => onChange(true)),
        );
        addConfigDescriptionList({ folder: generator, expanded: false, items: HERO_SPIRIT_GENERATOR_INFO });
        addConfigResetButton({
            folder: generator,
            target: this.config.generator,
            getDefaults: () => createHeroSpiritConfig().generator,
            tooltip: "Сбросить генератор",
            onReset: () => onChange(true),
        });

        const simulator = folder.addFolder({ title: HERO_SPIRIT_GUI.simulator.title, expanded: true });
        const simulatorAmountBinding = simulator.addInput(this.config.simulator, "amount", {
            options: {
                "4k": "4k", "8k": "8k", "16k": "16k", "32k": "32k", "65k": "65k",
                "131k": "131k", "252k": "252k", "524k": "524k", "1m": "1m", "2m": "2m", "4m": "4m",
            },
        }).on("change", () => {
            this.config.simulator.radius = HERO_SPIRIT_AMOUNT_MAP[this.config.simulator.amount].radius;
            onChange(true);
        });
        simulator.addInput(this.config.simulator, "speed", { min: 0, max: 3, step: 0.01 }).on("change", () => onChange());
        legacy.addInput(this.config.simulator, "radius", {
            min: 0.2, max: 3, step: 0.01,
        }).on("change", () => onChange());
        simulator.addInput(this.config.simulator, "curlSize", { min: 0.001, max: 0.05, step: 0.001 }).on("change", () => onChange());
        legacy.addInput(this.config.simulator, "attraction", {
            min: -2, max: 2, step: 0.01,
        }).on("change", () => onChange());
        addConfigDescriptionList({ folder: legacy, expanded: false, items: HERO_SPIRIT_LEGACY_ROOT_INFO });
        addConfigDescriptionList({ folder: simulator, expanded: false, items: HERO_SPIRIT_SIMULATOR_INFO });
        addConfigResetButton({
            folder: simulator,
            target: this.config.simulator,
            getDefaults: () => createHeroSpiritConfig().simulator,
            tooltip: "Сбросить симуляцию",
            onReset: () => onChange(true),
        });

        const flow = legacy.addFolder({ title: HERO_SPIRIT_GUI.flow.title, expanded: true });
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
        this._surfaceGuiFolder = surfaceFlow;
        surfaceFlow.addInput(this.config.surface_flow, "coverage_samples", canonicalControlOptions(
            HERO_SPIRIT_GUI.surfaceFlow.coverageSamples,
        )).on("change", () => onChange(true));
        surfaceFlow.addInput(this.config.surface_flow, "source_offset", canonicalControlOptions(
            HERO_SPIRIT_GUI.surfaceFlow.sourceOffset,
        )).on("change", () => onChange());
        surfaceFlow.addInput(this.config.emitter, "scale", canonicalControlOptions(
            HERO_SPIRIT_GUI.surfaceFlow.effectScale,
        )).on("change", () => onChange(true));
        surfaceFlow.addInput(this.config.emitter, "reset_distance", canonicalControlOptions(
            HERO_SPIRIT_GUI.surfaceFlow.resetDistance,
        )).on("change", () => onChange());
        const surfaceDuration = HERO_SPIRIT_GUI.surfaceFlow.duration;
        const surfaceDurationBinding = surfaceFlow.addInput(
            this.config.surface_flow,
            "duration",
            canonicalControlOptions(surfaceDuration),
        ).on("change", () => onChange());
        surfaceFlow.addInput(
            this.config.surface_flow,
            "coat_fraction",
            canonicalControlOptions(HERO_SPIRIT_GUI.surfaceFlow.coatFraction),
        ).on("change", () => onChange());
        const surfaceFollow = HERO_SPIRIT_GUI.surfaceFlow.follow;
        surfaceFlow.addInput(this.config.surface_flow, "follow", canonicalControlOptions(surfaceFollow)).on("change", () => onChange());
        const surfaceTangentWind = HERO_SPIRIT_GUI.surfaceFlow.tangentWind;
        surfaceFlow.addInput(this.config.surface_flow, "tangent_wind", canonicalControlOptions(surfaceTangentWind)).on("change", () => onChange());
        surfaceFlow.addInput(
            this.config.surface_flow,
            "slide",
            canonicalControlOptions(HERO_SPIRIT_GUI.surfaceFlow.slide),
        ).on("change", () => onChange());
        const surfaceLift = HERO_SPIRIT_GUI.surfaceFlow.lift;
        surfaceFlow.addInput(this.config.surface_flow, "lift", canonicalControlOptions(surfaceLift)).on("change", () => onChange());
        surfaceFlow.addInput(
            this.config.surface_flow,
            "clearance",
            canonicalControlOptions(HERO_SPIRIT_GUI.surfaceFlow.clearance),
        ).on("change", () => onChange());
        surfaceFlow.addInput(
            this.config.surface_flow,
            "jitter",
            canonicalControlOptions(HERO_SPIRIT_GUI.surfaceFlow.jitter),
        ).on("change", () => onChange());
        const surfaceCurl = HERO_SPIRIT_GUI.surfaceFlow.curlForce;
        surfaceFlow.addInput(this.config.surface_flow, "curl_force", canonicalControlOptions(surfaceCurl)).on("change", () => onChange());
        const surfaceTrajectoryBinding = surfaceFlow.addInput(
            this.config.surface_flow,
            "trajectory",
            canonicalControlOptions(HERO_SPIRIT_GUI.surfaceFlow.trajectory),
        ).on("change", () => onChange());
        this._surfaceStylizedGuiBindings.push(
            surfaceTrajectoryBinding,
            surfaceFlow.addInput(this.config.surface_flow, "vertical_influence", canonicalControlOptions(
                HERO_SPIRIT_GUI.surfaceFlow.verticalInfluence,
            )).on("change", () => onChange()),
            surfaceFlow.addInput(this.config.surface_flow, "flow_smoothing", canonicalControlOptions(
                HERO_SPIRIT_GUI.surfaceFlow.flowSmoothing,
            )).on("change", () => onChange()),
        );
        surfaceFlow.addInput(this.config.surface_flow, "speed_influence", canonicalControlOptions(
            HERO_SPIRIT_GUI.surfaceFlow.speedInfluence,
        )).on("change", () => onChange());
        this._legacySurfaceTrailGuiBindings.push(
            surfaceFlow.addInput(this.config.surface_flow, "lane_retention", canonicalControlOptions(
                HERO_SPIRIT_GUI.surfaceFlow.laneRetention,
            )).on("change", () => onChange()),
            surfaceFlow.addInput(this.config.surface_flow, "guide_delay", canonicalControlOptions(
                HERO_SPIRIT_GUI.surfaceFlow.guideDelay,
            )).on("change", () => onChange()),
            surfaceFlow.addInput(this.config.surface_flow, "trail_drag", canonicalControlOptions(
                HERO_SPIRIT_GUI.surfaceFlow.trailDrag,
            )).on("change", () => onChange()),
        );
        surfaceFlow.addInput(this.config.surface_flow, "wind_influence", canonicalControlOptions(
            HERO_SPIRIT_GUI.surfaceFlow.windInfluence,
        )).on("change", () => onChange());
        this._legacySurfaceTrailGuiBindings.push(
            surfaceFlow.addInput(this.config.surface_flow, "trail_curl_force", canonicalControlOptions(
                HERO_SPIRIT_GUI.surfaceFlow.trailCurlForce,
            )).on("change", () => onChange()),
            surfaceFlow.addInput(this.config.surface_flow, "guide_strength", canonicalControlOptions(
                HERO_SPIRIT_GUI.surfaceFlow.guideStrength,
            )).on("change", () => onChange()),
        );
        surfaceFlow.addInput(this.config.surface_flow, "trail_seconds", canonicalControlOptions(
            HERO_SPIRIT_GUI.surfaceFlow.trailSeconds,
        )).on("change", () => onChange());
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
            target: {
                emitter: this.config.emitter,
                surface_flow: this.config.surface_flow,
            },
            getDefaults: () => {
                const defaults = createHeroSpiritConfig();
                return {
                    emitter: {
                        scale: defaults.emitter.scale,
                        reset_distance: defaults.emitter.reset_distance,
                    },
                    surface_flow: defaults.surface_flow,
                };
            },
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
        addConfigDescriptionList({ folder: rendering, expanded: false, items: HERO_SPIRIT_RENDER_INFO });

        const appearance = rendering.addFolder({
            title: HERO_SPIRIT_GUI.rendering.appearance.title,
            expanded: true,
        });
        const emissiveIntensityMeta = HERO_SPIRIT_GUI.rendering.emissiveIntensity;
        appearance.addInput(
            this.config.rendering,
            "emissive_intensity",
            canonicalControlOptions(emissiveIntensityMeta),
        ).on("change", () => onChange());
        appearance.addInput(this.config.rendering, "shadowDarkness", { min: 0, max: 1, step: 0.01 }).on("change", () => onChange());
        appearance.addInput(this.config.rendering, "useTriangleParticles").on("change", () => onChange());
        const color1Binding = appearance.addInput(this.config.rendering, "color1").on("change", () => onChange());
        const color2Binding = appearance.addInput(this.config.rendering, "color2").on("change", () => onChange());
        appearance.addInput(this.config.rendering, "bgColor").on("change", () => onChange());
        const particleSizeMeta = HERO_SPIRIT_GUI.rendering.particleSize;
        const particleSizeBinding = appearance.addInput(this.config.rendering, "particle_size", canonicalControlOptions(particleSizeMeta)).on("change", () => onChange());
        const opacityMeta = HERO_SPIRIT_GUI.rendering.opacity;
        appearance.addInput(this.config.rendering, "opacity", canonicalControlOptions(opacityMeta)).on("change", () => onChange());
        addConfigDescriptionList({
            folder: appearance,
            expanded: false,
            items: HERO_SPIRIT_RENDER_APPEARANCE_INFO,
        });
        const appearanceKeys = [
            "emissive_intensity", "shadowDarkness", "useTriangleParticles",
            "color1", "color2", "bgColor", "particle_size", "opacity",
        ] as const;
        const appearanceResetTarget: Record<string, any> = {};
        appearanceKeys.forEach((key) => Object.defineProperty(appearanceResetTarget, key, {
            enumerable: true,
            get: () => this.config.rendering[key],
            set: (value) => { (this.config.rendering as any)[key] = value; },
        }));
        addConfigResetButton({
            folder: appearance,
            target: appearanceResetTarget,
            getDefaults: () => ({ ...createHeroSpiritConfig().rendering.profiles[this.config.rendering.style] }),
            tooltip: "Сбросить активный профиль отрисовки",
            onReset: () => onChange(),
        });

        const lifecycle = rendering.addFolder({
            title: HERO_SPIRIT_GUI.rendering.lifecycle.title,
            expanded: true,
        });
        lifecycle.addInput(this.config.rendering.lifecycle, "reveal", canonicalControlOptions(
            HERO_SPIRIT_GUI.rendering.lifecycle.reveal,
        )).on("change", () => onChange());
        lifecycle.addInput(this.config.rendering.lifecycle, "source_to_primary", canonicalControlOptions(
            HERO_SPIRIT_GUI.rendering.lifecycle.sourceToPrimary,
        )).on("change", () => onChange());
        lifecycle.addInput(this.config.rendering.lifecycle, "primary_to_fade", canonicalControlOptions(
            HERO_SPIRIT_GUI.rendering.lifecycle.primaryToFade,
        )).on("change", () => onChange());
        lifecycle.addInput(this.config.rendering.lifecycle, "size_transition", canonicalControlOptions(
            HERO_SPIRIT_GUI.rendering.lifecycle.sizeTransition,
        )).on("change", () => onChange());
        lifecycle.addInput(this.config.rendering.lifecycle, "fade_out", canonicalControlOptions(
            HERO_SPIRIT_GUI.rendering.lifecycle.fadeOut,
        )).on("change", () => onChange());
        lifecycle.addInput(this.config.rendering.lifecycle, "source_color_mix", canonicalControlOptions(
            HERO_SPIRIT_GUI.rendering.lifecycle.sourceColorMix,
        )).on("change", () => onChange());
        lifecycle.addInput(this.config.rendering.lifecycle, "surface_opacity", canonicalControlOptions(
            HERO_SPIRIT_GUI.rendering.lifecycle.surfaceOpacity,
        )).on("change", () => onChange());
        lifecycle.addInput(this.config.rendering.lifecycle, "start_size_scale", canonicalControlOptions(
            HERO_SPIRIT_GUI.rendering.lifecycle.startSizeScale,
        )).on("change", () => onChange());
        lifecycle.addInput(this.config.rendering.lifecycle, "end_size_scale", canonicalControlOptions(
            HERO_SPIRIT_GUI.rendering.lifecycle.endSizeScale,
        )).on("change", () => onChange());
        addConfigDescriptionList({
            folder: lifecycle,
            expanded: false,
            items: HERO_SPIRIT_RENDER_LIFECYCLE_INFO,
        });
        addConfigResetButton({
            folder: lifecycle,
            target: this.config.rendering.lifecycle,
            getDefaults: () => createHeroSpiritConfig().rendering.lifecycle,
            tooltip: "Сбросить визуальный lifecycle",
            onReset: () => onChange(),
        });
        addConfigResetButton({
            folder: rendering,
            target: this.config.rendering,
            getDefaults: () => createHeroSpiritConfig().rendering,
            tooltip: "Сбросить отрисовку частиц",
            onReset: () => {
                this._activeVisualStyle = this.config.rendering.style;
                this._applyVisualStyle(this.config.rendering.style);
                onChange();
            },
        });

        const birdMaterial = folder.addFolder({ title: HERO_SPIRIT_GUI.birdMaterial.title, expanded: false });
        const birdMaterialModeBinding = birdMaterial.addInput(this.config.bird_material, "mode", {
            options: { "Original": "unchanged", "Dither": "spirit_dither" },
        }).on("change", () => onChange());
        this._birdDitherGuiBindings.push(
            birdMaterial.addInput(this.config.bird_material, "opacity", { min: 0.05, max: 1, step: 0.01 }).on("change", () => onChange()),
            birdMaterial.addInput(this.config.bird_material, "tint").on("change", () => onChange()),
            birdMaterial.addInput(this.config.bird_material, "tint_mix", { min: 0, max: 1, step: 0.01 }).on("change", () => onChange()),
            birdMaterial.addInput(this.config.bird_material, "glow", { min: 0, max: 2, step: 0.01 }).on("change", () => onChange()),
            birdMaterial.addInput(this.config.bird_material, "dither_scale", { min: 1, max: 1000, step: 1 }).on("change", () => onChange()),
        );
        addConfigDescriptionList({ folder: birdMaterial, expanded: false, items: HERO_SPIRIT_BIRD_MATERIAL_INFO });
        addConfigResetButton({
            folder: birdMaterial,
            target: this.config.bird_material,
            getDefaults: () => createHeroSpiritConfig().bird_material,
            tooltip: "Сбросить материал птицы",
            onReset: () => onChange(),
        });

        const cloudInteraction = folder.addFolder({
            title: HERO_SPIRIT_GUI.cloudInteraction.title,
            expanded: false,
        });
        cloudInteraction.addInput(
            this.config.cloud_interaction,
            "mode",
            canonicalControlOptions(HERO_SPIRIT_GUI.cloudInteraction.mode),
        ).on("change", () => {
            this.setCloudCompositeActive(false);
            onChange();
        });
        this._cloudHashGuiBindings.push(
            cloudInteraction.addInput(
                this.config.cloud_interaction,
                "hash_coverage",
                canonicalControlOptions(HERO_SPIRIT_GUI.cloudInteraction.hashCoverage),
            ).on("change", () => onChange()),
            cloudInteraction.addInput(
                this.config.cloud_interaction,
                "hash_alpha_cutoff",
                canonicalControlOptions(HERO_SPIRIT_GUI.cloudInteraction.hashAlphaCutoff),
            ).on("change", () => onChange()),
        );
        this._cloudCompositeGuiBindings.push(
            cloudInteraction.addInput(
                this.config.cloud_interaction,
                "composite_scale",
                canonicalControlOptions(HERO_SPIRIT_GUI.cloudInteraction.compositeScale),
            ).on("change", () => onChange()),
            cloudInteraction.addInput(
                this.config.cloud_interaction,
                "depth_dilate",
                canonicalControlOptions(HERO_SPIRIT_GUI.cloudInteraction.depthDilate),
            ).on("change", () => onChange()),
            cloudInteraction.addInput(
                this.config.cloud_interaction,
                "occlusion_strength",
                canonicalControlOptions(HERO_SPIRIT_GUI.cloudInteraction.occlusionStrength),
            ).on("change", () => onChange()),
            cloudInteraction.addInput(
                this.config.cloud_interaction,
                "depth_bias",
                canonicalControlOptions(HERO_SPIRIT_GUI.cloudInteraction.depthBias),
            ).on("change", () => onChange()),
        );
        addConfigDescriptionList({
            folder: cloudInteraction,
            expanded: false,
            model: this._cloudInteractionRuntime,
            monitors: HERO_SPIRIT_CLOUD_INTERACTION_MONITORS,
            items: HERO_SPIRIT_CLOUD_INTERACTION_INFO,
        });
        addConfigResetButton({
            folder: cloudInteraction,
            target: this.config.cloud_interaction,
            getDefaults: () => createHeroSpiritConfig().cloud_interaction,
            tooltip: "Сбросить взаимодействие Spirit с облаками",
            onReset: () => {
                this.setCloudCompositeActive(false);
                onChange();
            },
        });

        const post = folder.addFolder({ title: HERO_SPIRIT_GUI.post.title, expanded: false });
        const fxaaBinding = post.addInput(
            this.config.postprocessing,
            "fxaa",
            canonicalControlOptions(HERO_SPIRIT_GUI.post.fxaa),
        ).on("change", () => onChange());
        const motionBlurBinding = post.addInput(
            this.config.postprocessing,
            "motionBlur",
            canonicalControlOptions(HERO_SPIRIT_GUI.post.motionBlur),
        ).on("change", () => onChange());
        this._motionBlurGuiBindings.push(
            post.addInput(this.config.postprocessing, "motionBlurPause").on("change", () => onChange()),
            post.addInput(this.config.postprocessing, "motionMaxDistance", { min: 1, max: 300, step: 1 }).on("change", () => onChange()),
            post.addInput(this.config.postprocessing, "motionMultiplier", { min: 0.1, max: 15, step: 0.1 }).on("change", () => onChange()),
            post.addInput(this.config.postprocessing, "motionBlurQuality", {
                options: { best: "best", high: "high", medium: "medium", low: "low" },
            }).on("change", () => onChange()),
        );
        post.addInput(this.config.postprocessing, "bloom").on("change", () => onChange());
        this._bloomGuiBindings.push(
            post.addInput(this.config.postprocessing, "bloomRadius", { min: 0, max: 3, step: 0.01 }).on("change", () => onChange()),
            post.addInput(this.config.postprocessing, "bloomAmount", { min: 0, max: 3, step: 0.01 }).on("change", () => onChange()),
        );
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
                ancestors: [...parentAncestors, ...ancestors],
                target,
            }));
        };
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritEnabled, [folder], enabledBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritMode, [folder], modeBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritLifetime, [folder, generator], lifetimeBinding);
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritActivationMode,
            [folder, activation],
            activationModeBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritActivationSpeedRange,
            [folder, activation],
            activationSpeedRangeBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritActivationSpeedMix,
            [folder, activation],
            activationSpeedMixBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritActivationRiseTime,
            [folder, activation],
            activationRiseBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritActivationFallTime,
            [folder, activation],
            activationFallBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritActivationFinishMode,
            [folder, activation],
            activationFinishBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritMotionSyncMode,
            [folder, motionSync],
            motionSyncModeBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritWorldLock,
            [folder, motionSync],
            worldLockBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritExternalMix,
            [folder, motionSync],
            externalMixBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritMovementMix,
            [folder, motionSync],
            movementMixBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritTrailSolverMode,
            [folder, trailSolver],
            trailSolverModeBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritTrailHandoffTime,
            [folder, trailSolver],
            trailHandoffBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritTrailCurlStrength,
            [folder, trailSolver],
            trailCurlStrengthBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritTrailNoiseTimeScale,
            [folder, trailSolver],
            trailNoiseTimeScaleBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritTrailSpiritAttraction,
            [folder, trailSolver, trailSpirit],
            trailSpiritAttractionBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritTrailVolumeBaseFlow,
            [folder, trailSolver, trailVolume],
            trailVolumeBaseFlowBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritEmissionRate,
            [folder, generator],
            emissionRateBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritSimulatorAmount,
            [folder, simulator],
            simulatorAmountBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritSurfaceDuration,
            [folder, surfaceFlow],
            surfaceDurationBinding,
        );
        registerTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.spiritSurfaceTrajectory,
            [folder, surfaceFlow],
            surfaceTrajectoryBinding,
        );
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritParticleSize, [folder, rendering, appearance], particleSizeBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritColor1, [folder, rendering, appearance], color1Binding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritColor2, [folder, rendering, appearance], color2Binding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritBirdMaterialMode, [folder, birdMaterial], birdMaterialModeBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritPostFxaa, [folder, post], fxaaBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.spiritPostMotionBlur, [folder, post], motionBlurBinding);
        this._syncGuiModeVisibility();
        return folder;
    }

    update(
        renderer: WebGLRenderer,
        delta: number,
        elapsed: number,
        hero: Hero | null,
        morphMesh: MorphMesh | null = null,
        worldWind: WorldWind | null = null,
    ) {
        this.visible = this.config.enabled;
        if (!this.config.enabled || !hero) {
            this._resetActivationState();
            this._resetMotionFrameState();
            this._surfaceSource.dispose();
            this._trailHistory.length = 0;
            this.releaseHeavyResources();
            this._syncEmitterDebug();
            this._syncSurfaceFlowDebug();
            return;
        }

        const interaction = hero.getGrassInteractionState(morphMesh?.worldField);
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
        this._updateMotionFrame(hero, morphMesh, Math.max(0, delta), worldWind);
        const animationState = hero.getFlightVisualState();
        this._updateActivation(animationState, Math.max(0, delta));
        const emissionStrength = this._emissionStrength > HERO_SPIRIT_EMISSION_EPSILON
            ? this._emissionStrength
            : 0;
        const emitting = emissionStrength > 0;
        if (emitting) {
            this._lastEmissionElapsed = elapsed;
            this._particlesAlive = true;
        }

        const simulationSpeed = Math.max(0, this.config.simulator.speed);
        const fadeDuration = simulationSpeed > 0.0001
            ? this.config.generator.lifetime.max / simulationSpeed + 0.25
            : 0;
        if (!emitting && (simulationSpeed <= 0.0001 || elapsed - this._lastEmissionElapsed > fadeDuration)) {
            this._particlesAlive = false;
            this._trailHistory.length = 0;
            this._hasSmoothedFlow = false;
            this._lastFlowMode = null;
            this._surfaceSource.restoreBirdMaterials();
            if (simulationSpeed <= 0.0001 && this._positionTarget) this.releaseHeavyResources();
            this._syncParticleVisibility();
            this._syncEmitterDebug();
            this._syncSurfaceFlowDebug();
            return;
        }

        if (this._unsupported || (!this._positionTarget && emitting && !this._supportsRenderer(renderer))) {
            this._unsupported = true;
            if (!this._warnedUnsupported) {
                this._warnedUnsupported = true;
                console.warn("[HeroSpirit] Float render targets or vertex textures are not supported; effect disabled.");
            }
            this._particlesAlive = false;
            this._trailHistory.length = 0;
            this._surfaceSource.dispose();
            this._syncParticleVisibility();
            this._syncEmitterDebug();
            this._syncSurfaceFlowDebug();
            return;
        }

        if (!this._positionTarget && !emitting) {
            this._particlesAlive = false;
            this._trailHistory.length = 0;
            this._hasSmoothedFlow = false;
            this._lastFlowMode = null;
            this._surfaceSource.restoreBirdMaterials();
            this._syncParticleVisibility();
            this._syncEmitterDebug();
            this._syncSurfaceFlowDebug();
            return;
        }

        const shouldSampleSurface = this._isSurfaceDissolve() || this.config.emitter.mode === "surface";
        const surfaceReady = this._surfaceSource.update(
            hero,
            this,
            this.config,
            this._activationVisualStrength > HERO_SPIRIT_EMISSION_EPSILON,
            shouldSampleSurface,
            this._activationVisualStrength,
        );
        this._updateFlowFrame(hero, interaction, elapsed, Math.max(0, delta), surfaceReady);
        this._syncSurfaceFlowDebug();
        if (!this._ensureResources(renderer)) return;
        if (this._resetRequested) {
            this._initializePositionTargets(renderer);
            this._resetRequested = false;
        }

        this._simulate(renderer, Math.max(0, Math.min(0.1, delta)), emissionStrength);
        this._updateParticleMaterials();
        this._syncParticleVisibility();
        this._syncEmitterDebug();
        this._syncSurfaceFlowDebug();
    }

    hasRenderableParticles() {
        return this.config.enabled
            && this._particlesAlive
            && this._activationVisibility > HERO_SPIRIT_EMISSION_EPSILON
            && !!this._positionTarget;
    }

    setCloudInteractionAvailable(available: boolean, unavailableReason = "Cloud недоступен") {
        const next = available === true;
        const nextReason = unavailableReason || "Cloud недоступен";
        const changed = this._cloudInteractionAvailable !== next
            || this._cloudInteractionUnavailableReason !== nextReason;
        this._cloudInteractionAvailable = next;
        this._cloudInteractionUnavailableReason = nextReason;
        if (!next) this.setCloudCompositeActive(false);
        if (!changed) {
            this._syncCloudInteractionRuntimeMode();
            return;
        }
        this._syncCloudInteractionMaterialState();
    }

    setCloudCompositeActive(active: boolean) {
        const next = active === true
            && this._cloudInteractionAvailable
            && this.config.cloud_interaction.mode === "depth_composite"
            && this.hasRenderableParticles();
        if (this._cloudCompositeActive === next) {
            this._syncCloudInteractionRuntimeMode();
            return;
        }
        this._cloudCompositeActive = next;
        if (!next) {
            this.endCloudCompositeBasePass();
            this._disposeCloudCompositeLayer();
        }
        this._syncCloudInteractionMaterialState();
    }

    /**
     * Excludes the regular transparent Trail only from the composer's base
     * color pass. The meshes stay visible so the renderer can still use their
     * customDepthMaterial in the shadow pass.
     */
    beginCloudCompositeBasePass() {
        if (!this._cloudCompositeActive || this._cloudCompositeBasePassIsolated) return;
        this._cloudCompositeBasePassIsolated = true;
        this._cloudCompositePointColorWrite = this._pointMesh?.material.colorWrite ?? null;
        this._cloudCompositeTriangleColorWrite = this._triangleMesh?.material.colorWrite ?? null;
        if (this._pointMesh) this._pointMesh.material.colorWrite = false;
        if (this._triangleMesh) this._triangleMesh.material.colorWrite = false;
    }

    /** Restores Trail color output before auxiliary cameras render the scene. */
    endCloudCompositeBasePass() {
        if (!this._cloudCompositeBasePassIsolated) return;
        if (this._pointMesh && this._cloudCompositePointColorWrite !== null) {
            this._pointMesh.material.colorWrite = this._cloudCompositePointColorWrite;
        }
        if (this._triangleMesh && this._cloudCompositeTriangleColorWrite !== null) {
            this._triangleMesh.material.colorWrite = this._cloudCompositeTriangleColorWrite;
        }
        this._cloudCompositeBasePassIsolated = false;
        this._cloudCompositePointColorWrite = null;
        this._cloudCompositeTriangleColorWrite = null;
    }

    renderCloudCompositeLayer(
        renderer: WebGLRenderer,
        camera: Camera,
        width: number,
        height: number,
        cloudScale: number,
    ): CloudCompositeLayer | null {
        if (!this._cloudCompositeActive || this.config.cloud_interaction.mode !== "depth_composite") {
            return null;
        }
        const sourceMesh = this.config.rendering.useTriangleParticles ? this._triangleMesh : this._pointMesh;
        const depthMaterial = this.config.rendering.useTriangleParticles
            ? this._triangleDepthMaterial
            : this._pointDepthMaterial;
        if (!sourceMesh || !depthMaterial) return null;

        if (!this._cloudCompositeLayer) {
            this._cloudCompositeLayer = new HeroSpiritCloudCompositeLayer();
        }
        const layer = this._cloudCompositeLayer.render(
            renderer,
            camera,
            width,
            height,
            this.config.cloud_interaction.composite_scale,
            sourceMesh,
            depthMaterial,
        );
        const cloudWidth = Math.max(1, Math.floor(width * cloudScale));
        const cloudHeight = Math.max(1, Math.floor(height * cloudScale));
        const extraCloudMrtMiB = cloudWidth * cloudHeight * 4 / (1024 * 1024);
        const totalMemoryMiB = layer.memoryMiB + extraCloudMrtMiB;
        this._cloudInteractionRuntime.rt_size = `S ${layer.width}×${layer.height} · C ${cloudWidth}×${cloudHeight}`;
        this._cloudInteractionRuntime.approx_memory_mib = totalMemoryMiB;
        return {
            colorTexture: layer.colorTexture,
            depthTexture: layer.depthTexture,
            texelSize: layer.texelSize,
            memoryMiB: totalMemoryMiB,
            depthDilate: this.config.cloud_interaction.depth_dilate,
            occlusionStrength: this.config.cloud_interaction.occlusion_strength,
            depthBias: this.config.cloud_interaction.depth_bias,
        };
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
        material.uniforms.textureDefaultPosition.value = this._defaultPositionTexture;
        material.uniforms.prevModelViewMatrix.value.copy(this._previousModelViewMatrix);
        material.uniforms.sceneDepth.value = sceneDepth;
        material.uniforms.resolution.value.copy(this._motionResolution);
        material.uniforms.hasSceneDepth.value = sceneDepth ? 1 : 0;
        if (material.uniforms.flipRatio) material.uniforms.flipRatio.value = this._flipRatio;
        if (material.uniforms.worldScale) material.uniforms.worldScale.value = this._worldScale;
        if (material.uniforms.particleSize) material.uniforms.particleSize.value = this.config.rendering.particle_size;
        if (material.uniforms.opacity) material.uniforms.opacity.value = this.config.rendering.opacity;
        if (material.uniforms.activationVisibility) material.uniforms.activationVisibility.value = this._activationVisibility;
        if (material.uniforms.surfaceFlowEnabled) material.uniforms.surfaceFlowEnabled.value = this._isSurfaceDissolve() ? 1 : 0;
        if (material.uniforms.surfaceCount) material.uniforms.surfaceCount.value = this._surfaceSource.count;
        if (material.uniforms.wallTime) material.uniforms.wallTime.value = this._surfaceWallTime;
        if (material.uniforms.surfaceDuration) material.uniforms.surfaceDuration.value = this.config.surface_flow.duration;
        this._updateVisualLifecycleUniforms(material.uniforms);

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
        this.endCloudCompositeBasePass();
        this._cloudCompositeActive = false;
        this._disposeCloudCompositeLayer();
        this._syncCloudInteractionRuntimeMode();
        this._pointMesh?.removeFromParent();
        this._triangleMesh?.removeFromParent();
        this._surfacePointMesh?.removeFromParent();
        this._surfaceTriangleMesh?.removeFromParent();
        this._pointMesh?.geometry.dispose();
        this._triangleMesh?.geometry.dispose();
        this._pointMesh?.material.dispose();
        this._triangleMesh?.material.dispose();
        this._surfacePointMesh?.material.dispose();
        this._surfaceTriangleMesh?.material.dispose();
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
        this._surfacePointMesh = null;
        this._surfaceTriangleMesh = null;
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
        this._particlesAlive = false;
        this._hasPreviousModelView = false;
        this._simulationTime = 0;
        this._surfaceWallTime = 0;
        this._worldCurlOffsetLocal.set(0, 0, 0);
        this._hasSmoothedFlow = false;
        this._lastFlowMode = null;
    }

    dispose() {
        this._debugGizmoAdapter.dispose();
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
        this.config.schema_version = HERO_SPIRIT_SCHEMA_VERSION;
        this.config.enabled = next.enabled;
        this.config.flight_only = next.flight_only;
        this.config.mode = next.mode;
        this.config.activation.debug = next.activation.debug;
        this.config.activation.mode = next.activation.mode;
        this.config.activation.speed_source = next.activation.speed_source;
        Object.assign(this.config.activation.speed_range, next.activation.speed_range);
        this.config.activation.speed_mix = next.activation.speed_mix;
        this.config.activation.rise_time = next.activation.rise_time;
        this.config.activation.fall_time = next.activation.fall_time;
        this.config.activation.start_delay = next.activation.start_delay;
        this.config.activation.finish_mode = next.activation.finish_mode;
        this.config.activation.curve_preset = next.activation.curve_preset;
        this.config.activation.curve.splice(0, 4, ...next.activation.curve);
        Object.assign(this.config.motion_sync, next.motion_sync);
        this.config.trail_solver.mode = next.trail_solver.mode;
        this.config.trail_solver.handoff_time = next.trail_solver.handoff_time;
        this.config.trail_solver.curl_scale = next.trail_solver.curl_scale;
        this.config.trail_solver.curl_strength = next.trail_solver.curl_strength;
        this.config.trail_solver.noise_time_scale = next.trail_solver.noise_time_scale;
        this.config.trail_solver.persistence_start = next.trail_solver.persistence_start;
        this.config.trail_solver.persistence_end = next.trail_solver.persistence_end;
        this.config.trail_solver.response = next.trail_solver.response;
        Object.assign(this.config.trail_solver.spirit, next.trail_solver.spirit);
        Object.assign(this.config.trail_solver.volume_flow, next.trail_solver.volume_flow);
        Object.assign(this.config.emitter, next.emitter);
        this.config.generator.emission_rate = next.generator.emission_rate;
        this.config.generator.start_ramp = next.generator.start_ramp;
        Object.assign(this.config.generator.spawn_delay, next.generator.spawn_delay);
        Object.assign(this.config.generator.lifetime, next.generator.lifetime);
        this.config.surface_flow.enabled = next.surface_flow.enabled;
        this.config.surface_flow.debug = next.surface_flow.debug;
        this.config.surface_flow.coverage_samples = next.surface_flow.coverage_samples;
        this.config.surface_flow.source_offset = next.surface_flow.source_offset;
        this.config.surface_flow.duration = next.surface_flow.duration;
        this.config.surface_flow.coat_fraction = next.surface_flow.coat_fraction;
        this.config.surface_flow.follow = next.surface_flow.follow;
        this.config.surface_flow.tangent_wind = next.surface_flow.tangent_wind;
        this.config.surface_flow.slide = next.surface_flow.slide;
        this.config.surface_flow.lift = next.surface_flow.lift;
        this.config.surface_flow.clearance = next.surface_flow.clearance;
        this.config.surface_flow.jitter = next.surface_flow.jitter;
        this.config.surface_flow.curl_force = next.surface_flow.curl_force;
        this.config.surface_flow.start_size = next.surface_flow.start_size;
        this.config.surface_flow.trajectory = next.surface_flow.trajectory;
        this.config.surface_flow.speed_influence = next.surface_flow.speed_influence;
        this.config.surface_flow.vertical_influence = next.surface_flow.vertical_influence;
        this.config.surface_flow.flow_smoothing = next.surface_flow.flow_smoothing;
        this.config.surface_flow.trail_drag = next.surface_flow.trail_drag;
        this.config.surface_flow.wind_influence = next.surface_flow.wind_influence;
        this.config.surface_flow.trail_curl_force = next.surface_flow.trail_curl_force;
        this.config.surface_flow.guide_strength = next.surface_flow.guide_strength;
        this.config.surface_flow.trail_seconds = next.surface_flow.trail_seconds;
        this.config.surface_flow.lane_retention = next.surface_flow.lane_retention;
        this.config.surface_flow.guide_delay = next.surface_flow.guide_delay;
        this.config.surface_flow.source_color_mix = next.surface_flow.source_color_mix;
        this.config.surface_flow.shell_opacity = next.surface_flow.shell_opacity;
        this.config.surface_flow.release_curve_preset = next.surface_flow.release_curve_preset;
        this.config.surface_flow.release_curve.splice(0, 4, ...next.surface_flow.release_curve);
        Object.assign(this.config.simulator, next.simulator);
        this.config.rendering.style = next.rendering.style;
        this.config.rendering.emissive_intensity = next.rendering.emissive_intensity;
        this.config.rendering.shadowDarkness = next.rendering.shadowDarkness;
        this.config.rendering.useTriangleParticles = next.rendering.useTriangleParticles;
        this.config.rendering.color1 = next.rendering.color1;
        this.config.rendering.color2 = next.rendering.color2;
        this.config.rendering.bgColor = next.rendering.bgColor;
        this.config.rendering.particle_size = next.rendering.particle_size;
        this.config.rendering.opacity = next.rendering.opacity;
        (["custom", "spirit", "fire", "ice"] as const).forEach((style) => {
            Object.assign(this.config.rendering.profiles[style], next.rendering.profiles[style]);
        });
        // Tweakpane binds directly to this object. Preserve its identity while
        // normalizing so all interval controls keep updating after the first
        // edit/reset instead of writing into an orphaned lifecycle object.
        Object.assign(this.config.rendering.lifecycle, next.rendering.lifecycle);
        this._activeVisualStyle = this.config.rendering.style;
        Object.assign(this.config.bird_material, next.bird_material);
        Object.assign(this.config.cloud_interaction, next.cloud_interaction);
        Object.assign(this.config.postprocessing, next.postprocessing);
        this._updateSurfaceReleaseCurveTexture();
    }

    private _syncGuiModeVisibility() {
        const surface = this.config.mode === "surface_dissolve";
        const speedActivation = this.config.activation.mode === "flight_speed";
        const timedActivation = this.config.activation.mode !== "flight";
        const worldAnchored = surface
            && heroSpiritUsesWorldAnchoring(this.config.motion_sync.mode);
        const stylizedFlow = surface
            && heroSpiritUsesStylizedFlow(this.config.motion_sync.mode);
        const trailSolverMode = this.config.trail_solver.mode;
        const modernTrail = surface && trailSolverMode !== "legacy";
        const birdDither = this.config.bird_material.mode === "spirit_dither";
        const motionBlur = this.config.postprocessing.motionBlur;
        const bloom = this.config.postprocessing.bloom;
        this.config.surface_flow.enabled = surface;
        if (surface) this.config.emitter.debug = false;
        else this.config.surface_flow.debug = false;
        if (this._legacyGuiFolder) {
            this._legacyGuiFolder.hidden = surface;
            this._legacyGuiFolder.disabled = surface;
        }
        if (this._surfaceGuiFolder) {
            this._surfaceGuiFolder.hidden = !surface;
            this._surfaceGuiFolder.disabled = !surface;
        }
        if (this._trailSolverGuiFolder) {
            this._trailSolverGuiFolder.hidden = !surface;
            this._trailSolverGuiFolder.disabled = !surface;
        }
        this._trailCommonGuiBindings.forEach((binding) => {
            binding.hidden = !modernTrail;
            binding.disabled = !modernTrail;
        });
        this._legacySurfaceTrailGuiBindings.forEach((binding) => {
            const visible = surface && trailSolverMode === "legacy";
            binding.hidden = !visible;
            binding.disabled = !visible;
        });
        if (this._trailSpiritGuiFolder) {
            const visible = surface && trailSolverMode === "spirit";
            this._trailSpiritGuiFolder.hidden = !visible;
            this._trailSpiritGuiFolder.disabled = !visible;
        }
        if (this._trailVolumeGuiFolder) {
            const visible = surface && trailSolverMode === "volume_flow";
            this._trailVolumeGuiFolder.hidden = !visible;
            this._trailVolumeGuiFolder.disabled = !visible;
        }
        this._activationSpeedGuiBindings.forEach((binding) => {
            binding.hidden = !speedActivation;
            binding.disabled = !speedActivation;
        });
        this._activationTimingGuiBindings.forEach((binding) => {
            binding.hidden = !timedActivation;
            binding.disabled = !timedActivation;
        });
        this._activationLegacyGuiBindings.forEach((binding) => {
            binding.hidden = timedActivation;
            binding.disabled = timedActivation;
        });
        this._motionSurfaceGuiBindings.forEach((binding) => {
            binding.hidden = !surface;
            binding.disabled = !surface;
        });
        this._motionWorldGuiBindings.forEach((binding) => {
            binding.hidden = !worldAnchored;
            binding.disabled = !worldAnchored;
        });
        this._surfaceStylizedGuiBindings.forEach((binding) => {
            binding.hidden = !stylizedFlow;
            binding.disabled = !stylizedFlow;
        });
        this._birdDitherGuiBindings.forEach((binding) => {
            binding.hidden = !birdDither;
            binding.disabled = !birdDither;
        });
        this._motionBlurGuiBindings.forEach((binding) => {
            binding.hidden = !motionBlur;
            binding.disabled = !motionBlur;
        });
        this._bloomGuiBindings.forEach((binding) => {
            binding.hidden = !bloom;
            binding.disabled = !bloom;
        });
        const cloudMode = this.config.cloud_interaction.mode;
        this._cloudHashGuiBindings.forEach((binding) => {
            binding.hidden = cloudMode !== "depth_hash";
            binding.disabled = cloudMode !== "depth_hash";
        });
        this._cloudCompositeGuiBindings.forEach((binding) => {
            binding.hidden = cloudMode !== "depth_composite";
            binding.disabled = cloudMode !== "depth_composite";
        });
        this._syncCloudInteractionRuntimeMode();
        syncConfigDebugToggles();
    }

    private _disposeCloudCompositeLayer() {
        this._cloudCompositeLayer?.dispose();
        this._cloudCompositeLayer = null;
        this._cloudInteractionRuntime.rt_size = "—";
        this._cloudInteractionRuntime.approx_memory_mib = 0;
    }

    private _syncCloudInteractionRuntimeMode() {
        const savedMode = this.config.cloud_interaction.mode;
        const effectiveMode = this._getEffectiveCloudInteractionMode();
        this._cloudInteractionRuntime.active_mode = savedMode === "off"
            ? "Выключено"
            : !this._cloudInteractionAvailable
                ? `${savedMode === "depth_hash" ? "Малая" : "Умеренная"} · fallback · ${this._cloudInteractionUnavailableReason}`
                : effectiveMode === "depth_hash"
                    ? this.hasRenderableParticles() ? "Малая · активна" : "Малая · ожидание"
                    : effectiveMode === "depth_composite"
                        ? "Умеренная · активна"
                        : this.hasRenderableParticles() ? "Умеренная · fallback" : "Умеренная · ожидание";
        if (effectiveMode !== "depth_composite") {
            this._cloudInteractionRuntime.rt_size = "—";
            this._cloudInteractionRuntime.approx_memory_mib = 0;
        }
    }

    private _getEffectiveCloudInteractionMode(): HeroSpiritConfig["cloud_interaction"]["mode"] {
        const savedMode = this.config.cloud_interaction.mode;
        if (savedMode === "off" || !this._cloudInteractionAvailable) return "off";
        if (savedMode === "depth_composite" && !this._cloudCompositeActive) return "off";
        return savedMode;
    }

    private _isSurfaceDissolve() {
        return this.config.mode === "surface_dissolve";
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
        const surface = this._isSurfaceDissolve();
        const offsetRight = surface ? 0 : this.config.emitter.offset_right;
        const offsetUp = surface ? 0 : this.config.emitter.offset_up;
        const offsetBack = surface ? 0 : this.config.emitter.offset_back;
        this._right.copy(interaction.up).cross(interaction.forward).normalize();
        this._heroLocalEmitter.copy(interaction.position)
            .addScaledVector(this._right, offsetRight)
            .addScaledVector(interaction.up, height * 0.55 + offsetUp)
            .addScaledVector(interaction.forward, -(depth * 0.42 + offsetBack));

        hero.updateWorldMatrix(true, false);
        this.updateWorldMatrix(true, false);
        this._emitterWorld.copy(this._heroLocalEmitter);
        hero.localToWorld(this._emitterWorld);
        this._motionFrameTeleported = false;
        this._emitterFrameVelocityValid = this._hasPreviousEmitterWorld;
        this._emitterFrameDeltaWorld.set(0, 0, 0);
        if (this._hasPreviousEmitterWorld) {
            this._emitterFrameDeltaWorld.copy(this._emitterWorld).sub(this._previousEmitterWorld);
            if (this._emitterFrameDeltaWorld.length() > this.config.emitter.reset_distance) {
                this._resetRequested = true;
                this._motionFrameTeleported = true;
                this._emitterFrameVelocityValid = false;
                this._emitterFrameDeltaWorld.set(0, 0, 0);
            }
        }
        this._previousEmitterWorld.copy(this._emitterWorld);
        this._hasPreviousEmitterWorld = true;
        this._emitterLocal.copy(this._emitterWorld);
        this.worldToLocal(this._emitterLocal);

        if (!surface && !this.config.emitter.follow) {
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

    private _resetActivationState() {
        this._activationResponseT = 0;
        this._activationVisibilityResponseT = 1;
        this._activationFlightElapsed = 0;
        this._activationFlightActive = false;
        this._emissionStrength = 0;
        this._activationVisualStrength = 0;
        this._activationVisibility = 1;
        this._landingPoolResetDone = false;
        this._activationRuntime.activation_state = "Idle";
        this._activationRuntime.activation_mode = "Flight Legacy";
        this._activationRuntime.activation_speed = 0;
        this._activationRuntime.activation_speed_k = 0;
        this._activationRuntime.activation_speed_mix = 0;
        this._activationRuntime.activation_k = 0;
        this._activationRuntime.finish_mode = "Natural tail";
        this._activationRuntime.finish_k = 1;
    }

    private _updateActivation(animationState: HeroMotionAnimationState, delta: number) {
        const flightActive = animationState.flying || animationState.takingOff;
        const mode = this.config.activation.mode;
        const timedActivation = mode !== "flight";
        const justStarted = flightActive && !this._activationFlightActive;
        if (justStarted) this._landingPoolResetDone = false;
        let speed = 0;
        if (this.config.activation.speed_source === "total") {
            speed = this._heroVelocityWorld.length();
        } else if (this.config.activation.speed_source === "relative_air") {
            this._relativeAirVelocityWorld.copy(this._ambientWindVelocityWorld)
                .sub(this._heroRelativeVelocityWorld);
            speed = this._relativeAirVelocityWorld.length();
        } else {
            speed = this._selfVelocityWorld.length();
        }

        const speedRange = this.config.activation.speed_range;
        const speedSpan = speedRange.max - speedRange.min;
        const speedT = speedSpan > 0.000001
            ? Math.max(0, Math.min(1, (speed - speedRange.min) / speedSpan))
            : speed >= speedRange.max ? 1 : 0;

        if (mode === "flight") {
            // Путь совместимости: прежний бинарный полётный шлюз без новых
            // задержек, кривой, finish и времени отклика новых режимов.
            this._activationResponseT = flightActive ? 1 : 0;
            this._activationFlightElapsed = flightActive ? this._activationFlightElapsed + delta : 0;
            this._emissionStrength = flightActive ? 1 : 0;
            this._activationVisualStrength = this._emissionStrength;
            this._activationVisibilityResponseT = 1;
            this._activationVisibility = 1;
            this._activationRuntime.activation_state = flightActive ? "Active · flight" : "Idle";
        } else {
            if (!flightActive) {
                this._activationFlightElapsed = 0;
            } else if (justStarted) {
                this._activationFlightElapsed = 0;
            } else {
                this._activationFlightElapsed += Math.max(0, delta);
            }
            const delayPassed = flightActive
                && this._activationFlightElapsed >= this.config.activation.start_delay;
            const finishAtLanding = this.config.activation.finish_mode === "at_landing";
            const landingFadeActive = finishAtLanding
                && flightActive
                && animationState.landingPredicted
                && Number.isFinite(animationState.timeToLanding)
                && animationState.timeToLanding >= 0
                && animationState.timeToLanding <= this.config.activation.fall_time;
            const speedMix = Math.max(0, Math.min(1, this.config.activation.speed_mix));
            // Speed is a strict gate: below the configured interval the pool
            // remains closed for every mix value. `speed_mix` only bends the
            // response inside the interval from linear to a softer quadratic
            // ramp; it can no longer reintroduce a constant Flight baseline.
            const flightTarget = mode === "flight_speed"
                ? speedT * (1 + (speedT - 1) * speedMix)
                : 1;
            const target = delayPassed && !landingFadeActive ? flightTarget : 0;
            const responseTime = target >= this._activationResponseT
                ? this.config.activation.rise_time
                : this.config.activation.fall_time;
            this._activationResponseT = this._approachActivationValue(
                this._activationResponseT,
                target,
                responseTime,
                delta,
            );
            this._activationVisualStrength = evalCurve(
                this.config.activation.curve,
                this._activationResponseT,
            );
            // На подтверждённой посадке рождения прекращаются сразу. До неё
            // At landing успевает плавно свести target и видимость к нулю.
            this._emissionStrength = delayPassed ? this._activationVisualStrength : 0;
            if (animationState.landed) this._emissionStrength = 0;

            if (finishAtLanding) {
                if (animationState.landed) {
                    this._activationResponseT = 0;
                    this._activationVisualStrength = 0;
                    this._activationVisibilityResponseT = 0;
                    this._activationVisibility = 0;
                    if (!this._landingPoolResetDone) {
                        // Старый невидимый Trail не должен вернуться при
                        // быстром повторном взлёте до естественного lifetime.
                        this._landingPoolResetDone = true;
                        this._resetRequested = true;
                        this._particlesAlive = false;
                        this._lastEmissionElapsed = -Infinity;
                        this._trailHistory.length = 0;
                    }
                } else {
                    const visibilityTarget = this._landingPoolResetDone || landingFadeActive ? 0 : 1;
                    const visibilityTime = visibilityTarget >= this._activationVisibilityResponseT
                        ? this.config.activation.rise_time
                        : this.config.activation.fall_time;
                    this._activationVisibilityResponseT = this._approachActivationValue(
                        this._activationVisibilityResponseT,
                        visibilityTarget,
                        visibilityTime,
                        delta,
                    );
                    this._activationVisibility = evalCurve(
                        this.config.activation.curve,
                        this._activationVisibilityResponseT,
                    );
                }
            } else {
                this._activationVisibilityResponseT = 1;
                this._activationVisibility = 1;
            }

            if (animationState.landed) {
                this._activationRuntime.activation_state = finishAtLanding
                    ? "Finished · landed"
                    : "Falling · landed";
            } else if (!flightActive) {
                this._activationRuntime.activation_state = this._activationResponseT > 0.0001
                    ? "Falling · landed"
                    : "Idle";
            } else if (landingFadeActive) {
                this._activationRuntime.activation_state = "Landing fade";
            } else if (!delayPassed) {
                this._activationRuntime.activation_state = "Start delay";
            } else if (Math.abs(this._activationResponseT - target) <= 0.0001) {
                this._activationRuntime.activation_state = mode === "flight_speed" && target < 0.9999
                    ? "Speed ramp"
                    : "Active";
            } else {
                this._activationRuntime.activation_state = target > this._activationResponseT
                    ? "Rising"
                    : "Falling";
            }
        }
        this._activationFlightActive = flightActive;
        this._activationRuntime.activation_mode = mode === "flight"
            ? "Flight Legacy"
            : mode === "flight_smooth" ? "Flight Smooth" : "Flight + Speed";
        this._activationRuntime.activation_speed = speed;
        this._activationRuntime.activation_speed_k = mode === "flight_speed" ? speedT : 1;
        this._activationRuntime.activation_speed_mix = mode === "flight_speed"
            ? this.config.activation.speed_mix
            : 0;
        this._activationRuntime.activation_k = this._emissionStrength;
        this._activationRuntime.finish_mode = timedActivation
            && this.config.activation.finish_mode === "at_landing"
            ? "At landing"
            : "Natural tail";
        this._activationRuntime.finish_k = this._activationVisibility;
    }

    private _approachActivationValue(current: number, target: number, responseTime: number, delta: number) {
        const safeCurrent = Math.max(0, Math.min(1, current));
        const safeTarget = Math.max(0, Math.min(1, target));
        const maxStep = responseTime <= 0.000001
            ? 1
            : Math.max(0, delta) / responseTime;
        if (safeCurrent < safeTarget) return Math.min(safeTarget, safeCurrent + maxStep);
        if (safeCurrent > safeTarget) return Math.max(safeTarget, safeCurrent - maxStep);
        return safeCurrent;
    }

    private _resetMotionFrameState() {
        this._trailHistory.length = 0;
        this._hasPreviousEmitterWorld = false;
        this._emitterFrameVelocityValid = false;
        this._emitterFrameDeltaWorld.set(0, 0, 0);
        this._hasSmoothedFlow = false;
        this._lastFlowMode = null;
        this._lastMotionSyncMode = null;
        this._hasPreviousEnvironmentShift = false;
        this._environmentShiftWorld.set(0, 0, 0);
        this._previousEnvironmentShiftWorld.set(0, 0, 0);
        this._environmentFrameDeltaWorld.set(0, 0, 0);
        this._worldAdvectionDeltaLocal.set(0, 0, 0);
        this._worldCurlOffsetLocal.set(0, 0, 0);
        this._releasedAirVelocityWorld.set(0, 0, 0);
        this._releasedAirVelocityLocal.set(0, 0, 0);
        this._motionFrameTeleported = false;
    }

    private _updateMotionFrame(
        hero: Hero,
        morphMesh: MorphMesh | null,
        delta: number,
        worldWind: WorldWind | null,
    ) {
        hero.getSkyMotionVelocity(this._heroVelocityWorld);
        hero.getSelfMotionVelocity(this._selfVelocityWorld);

        const safeDelta = Math.max(0, delta);
        if (safeDelta > 0.000001 && this._emitterFrameVelocityValid && !this._motionFrameTeleported) {
            this._heroSceneVelocityWorld.copy(this._emitterFrameDeltaWorld).multiplyScalar(1 / safeDelta);
        } else {
            this._heroSceneVelocityWorld.copy(this._selfVelocityWorld);
        }

        this._environmentFrameDeltaWorld.set(0, 0, 0);
        const worldField = morphMesh?.worldField;
        if (worldField) {
            worldField.getEnvironmentShiftWorld(1, this._environmentShiftWorld);
            if (this._hasPreviousEnvironmentShift) {
                this._environmentFrameDeltaWorld.copy(this._environmentShiftWorld)
                    .sub(this._previousEnvironmentShiftWorld);
                const period = Math.max(0.0001, worldField.getWorldPeriod());
                this._environmentFrameDeltaWorld.x -= Math.round(
                    this._environmentFrameDeltaWorld.x / period,
                ) * period;
                this._environmentFrameDeltaWorld.z -= Math.round(
                    this._environmentFrameDeltaWorld.z / period,
                ) * period;
                if (this._environmentFrameDeltaWorld.length() > this.config.emitter.reset_distance) {
                    this._environmentFrameDeltaWorld.set(0, 0, 0);
                    this._motionFrameTeleported = true;
                    this._resetRequested = true;
                }
            }
            this._previousEnvironmentShiftWorld.copy(this._environmentShiftWorld);
            this._hasPreviousEnvironmentShift = true;
        } else {
            this._hasPreviousEnvironmentShift = false;
            this._previousEnvironmentShiftWorld.set(0, 0, 0);
        }

        if (this._motionFrameTeleported) {
            this._trailHistory.length = 0;
            this._environmentFrameDeltaWorld.set(0, 0, 0);
            this._heroSceneVelocityWorld.copy(this._selfVelocityWorld);
        }

        this._heroRelativeVelocityWorld.copy(this._heroSceneVelocityWorld);
        if (safeDelta > 0.000001) {
            this._heroRelativeVelocityWorld.addScaledVector(
                this._environmentFrameDeltaWorld,
                -1 / safeDelta,
            );
        }

        const environment = morphMesh?.config.environment;
        const wind = environment?.wind;
        const windAngle = (wind?.direction ?? 0) * Math.PI / 180;
        // Morph remains the local Spirit branch. World Wind resolves Local /
        // World / Blend without writing the result back into either config.
        const windSpeed = environment?.enabled && wind?.enabled
            ? Math.max(0, wind.speed)
            : 0;
        this._windDirection
            .set(Math.cos(windAngle), 0, Math.sin(windAngle))
            .multiplyScalar(windSpeed);
        if (worldWind) {
            worldWind.resolveConsumer(
                "spirit",
                this._windDirection,
                hero.posHero,
                this._ambientWindVelocityWorld,
            );
        } else {
            this._ambientWindVelocityWorld.copy(this._windDirection);
        }
        this._ambientWindVelocityWorld.multiplyScalar(this.config.motion_sync.external_mix);

        this._motionSyncRuntime.motion_space = this._isSurfaceDissolve()
            ? this.config.motion_sync.mode === "stylized_world"
                ? "Stylized World"
                : this.config.motion_sync.mode === "world_locked" ? "World Direct" : "Stylized Local"
            : "Legacy";
        this._motionSyncRuntime.external_speed = this._ambientWindVelocityWorld.length();
        this._motionSyncRuntime.movement_mix = this.config.motion_sync.movement_mix;
        this._motionSyncRuntime.world_hold = heroSpiritUsesWorldAnchoring(this.config.motion_sync.mode)
            ? this.config.motion_sync.world_lock
            : 0;
        this._motionSyncRuntime.world_shift = this._environmentFrameDeltaWorld.length();
    }

    private _updateFlowFrame(
        hero: Hero,
        interaction: GrassInteractionState,
        elapsed: number,
        delta: number,
        surfaceReady: boolean,
    ) {
        const surface = this._isSurfaceDissolve();
        const worldAnchored = surface
            && heroSpiritUsesWorldAnchoring(this.config.motion_sync.mode);
        const stylizedFlow = surface
            && heroSpiritUsesStylizedFlow(this.config.motion_sync.mode);
        const worldHold = worldAnchored
            ? Math.max(0, Math.min(1, this.config.motion_sync.world_lock))
            : 0;
        const flowMotionVelocity = worldAnchored
            ? this._heroRelativeVelocityWorld
            : this._heroVelocityWorld;
        const movementMix = Math.max(0, Math.min(1, this.config.motion_sync.movement_mix));
        if (this._lastMotionSyncMode !== null && this._lastMotionSyncMode !== this.config.motion_sync.mode) {
            this._trailHistory.length = 0;
            this._hasSmoothedFlow = false;
            this._worldCurlOffsetLocal.set(0, 0, 0);
            this._resetRequested = true;
        }
        this._lastMotionSyncMode = this.config.motion_sync.mode;

        if (surface && stylizedFlow) {
            this._physicalFlowWorld.copy(this._ambientWindVelocityWorld)
                .multiplyScalar(this.config.surface_flow.wind_influence)
                .addScaledVector(
                    flowMotionVelocity,
                    -this.config.surface_flow.speed_influence * movementMix,
                );

            this._heroForwardWorld.copy(interaction.forward).transformDirection(hero.matrixWorld);
            if (this._heroForwardWorld.lengthSq() < 0.000001) this._heroForwardWorld.set(0, 0, 1);
            const projectedSpeed = Math.abs(flowMotionVelocity.dot(this._heroForwardWorld));
            const travelSpeed = Math.max(projectedSpeed, flowMotionVelocity.length() * 0.35);
            this._softFlowWorld.copy(this._ambientWindVelocityWorld)
                .multiplyScalar(this.config.surface_flow.wind_influence)
                .addScaledVector(
                    this._heroForwardWorld,
                    -travelSpeed * this.config.surface_flow.speed_influence * movementMix,
                );
            this._softFlowWorld.y = this._physicalFlowWorld.y * this.config.surface_flow.vertical_influence;

            this._flowTargetWorld.copy(this._softFlowWorld);
            if (this.config.surface_flow.trajectory === "balanced") {
                this._flowTargetWorld.lerp(this._physicalFlowWorld, 0.45);
            } else if (this.config.surface_flow.trajectory === "physical") {
                this._flowTargetWorld.copy(this._physicalFlowWorld);
            }

            if (!this._hasSmoothedFlow || this._lastFlowMode !== this.config.mode) {
                this._airVelocityWorld.copy(this._flowTargetWorld);
                this._hasSmoothedFlow = true;
            } else {
                const response = 3 + (1 - this.config.surface_flow.flow_smoothing) * 25;
                const alpha = 1 - Math.exp(-Math.max(0, delta) * response);
                this._airVelocityWorld.lerp(this._flowTargetWorld, alpha);
            }
            // Скорость птицы владеет только Coat/Peel. После detach даже
            // Stylized получает лишь отдельный внешний ветер, поэтому уже
            // созданный хвост не поворачивает вслед за новым курсом Hero.
            this._releasedAirVelocityWorld.copy(this._ambientWindVelocityWorld)
                .multiplyScalar(this.config.surface_flow.wind_influence);
        } else if (surface && worldAnchored) {
            this._airVelocityWorld.copy(this._ambientWindVelocityWorld)
                .multiplyScalar(this.config.surface_flow.wind_influence)
                .addScaledVector(
                    flowMotionVelocity,
                    -this.config.surface_flow.speed_influence * movementMix,
                );
            this._releasedAirVelocityWorld.copy(this._ambientWindVelocityWorld)
                .multiplyScalar(this.config.surface_flow.wind_influence);
            this._hasSmoothedFlow = false;
        } else {
            // Legacy path stays byte-for-byte equivalent in meaning: the shader
            // still applies windInfluence and velocityInherit separately.
            this._airVelocityWorld.copy(this._ambientWindVelocityWorld)
                .addScaledVector(
                    this._heroVelocityWorld,
                    -this.config.simulator.relative_wind * movementMix,
                );
            this._releasedAirVelocityWorld.copy(this._airVelocityWorld);
            this._hasSmoothedFlow = false;
        }
        this._lastFlowMode = this.config.mode;

        const inverseScale = 1 / Math.max(0.00001, this._worldScale);
        this._heroVelocityLocal.copy(flowMotionVelocity).multiplyScalar(inverseScale);
        this._airVelocityLocal.copy(this._airVelocityWorld).multiplyScalar(inverseScale);
        this._releasedAirVelocityLocal.copy(this._releasedAirVelocityWorld).multiplyScalar(inverseScale);
        this._worldAdvectionDeltaLocal.copy(this._environmentFrameDeltaWorld)
            .multiplyScalar(inverseScale * worldHold);

        if (worldAnchored && !this._motionFrameTeleported && this._worldAdvectionDeltaLocal.lengthSq() > 0) {
            this._environmentHistoryDeltaWorld.copy(this._environmentFrameDeltaWorld)
                .multiplyScalar(worldHold);
            this._trailHistory.forEach((sample) => sample.position.add(this._environmentHistoryDeltaWorld));
        } else if (!worldAnchored) {
            this._worldCurlOffsetLocal.set(0, 0, 0);
        }

        const last = this._trailHistory[this._trailHistory.length - 1];
        if (!last || elapsed - last.time >= 1 / 90) {
            this._trailHistory.push({ time: elapsed, position: this._emitterWorld.clone() });
        } else {
            last.time = elapsed;
            last.position.copy(this._emitterWorld);
        }
        const trailSeconds = Math.max(
            0.1,
            this._isSurfaceDissolve()
                ? this.config.surface_flow.trail_seconds
                : this.config.simulator.trail_seconds,
        );
        while (this._trailHistory.length > 2 && elapsed - this._trailHistory[0].time > trailSeconds * 1.5) {
            this._trailHistory.shift();
        }

        this._trailP0.copy(this._emitterWorld);
        this._sampleTrailPosition(elapsed - trailSeconds * 0.22, this._trailP1);
        this._sampleTrailPosition(elapsed - trailSeconds * 0.56, this._trailP2);
        this._sampleTrailPosition(elapsed - trailSeconds, this._trailP3);
        if (stylizedFlow) {
            // Художественная направляющая может дрейфовать только с внешней
            // средой; текущий hero-backflow не должен деформировать старый Trail.
            this._trailP1.addScaledVector(this._releasedAirVelocityWorld, trailSeconds * 0.06);
            this._trailP2.addScaledVector(this._releasedAirVelocityWorld, trailSeconds * 0.2);
            this._trailP3.addScaledVector(this._releasedAirVelocityWorld, trailSeconds * 0.42);
        }

        this.updateWorldMatrix(true, false);
        this._worldToSpirit.copy(this.matrixWorld).invert();
        [this._trailP0, this._trailP1, this._trailP2, this._trailP3].forEach((point) => point.applyMatrix4(this._worldToSpirit));
        if (!surfaceReady && this.config.emitter.mode === "surface") {
            this._trailP0.copy(this._emitterLocal);
        }
        this._motionSyncRuntime.release_speed = this._airVelocityWorld.length();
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
        // Main and motion vertices sample position, velocity, defaults,
        // surface color/previous position and the visual release curve.
        const vertexTextures = renderer.capabilities.maxVertexTextures >= 5;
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
                textureSurfaceTangent: { value: null },
                surfaceSize: { value: this._surfaceSource.size.clone() },
                surfaceCount: { value: 0 },
                emitterPosition: { value: this._emitterLocal.clone() },
                radius: { value: this.config.simulator.radius },
                delta: { value: 1 / 60 },
                flowDelta: { value: 1 / 60 },
                birthDelta: { value: 1 / 60 },
                spawnDelta: { value: 1 / 60 },
                wallTime: { value: 0 },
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
                surfaceDuration: { value: this.config.surface_flow.duration },
                surfacePhaseFollow: { value: this.config.surface_flow.follow },
                surfaceClearance: { value: this.config.surface_flow.clearance },
                surfaceJitter: { value: this.config.surface_flow.jitter },
                surfaceCoatFraction: { value: this.config.surface_flow.coat_fraction },
                surfaceSlide: { value: this.config.surface_flow.slide },
                worldAdvectionDelta: { value: new Vector3() },
                worldLock: { value: 0 },
            },
            vertexShader: QUAD_VERTEX,
            fragmentShader: `${SURFACE_STATE_SOURCE}\n${POSITION_FRAGMENT_SOURCE}`,
            depthTest: false,
            depthWrite: false,
            blending: NoBlending,
        });
        this._velocityMaterial = new ShaderMaterial({
            uniforms: {
                texturePosition: { value: null },
                textureVelocity: { value: null },
                textureDefaultPosition: { value: null },
                textureSurfaceNormal: { value: null },
                textureSurfaceTangent: { value: null },
                surfaceSize: { value: this._surfaceSource.size.clone() },
                surfaceCount: { value: 0 },
                emitterPosition: { value: this._emitterLocal.clone() },
                heroVelocity: { value: new Vector3() },
                airVelocity: { value: new Vector3() },
                releasedAirVelocity: { value: new Vector3() },
                motionWorldLocked: { value: 0 },
                movementMix: { value: 1 },
                releaseInherit: { value: 0 },
                trailP0: { value: new Vector3() },
                trailP1: { value: new Vector3() },
                trailP2: { value: new Vector3() },
                trailP3: { value: new Vector3() },
                time: { value: 0 },
                delta: { value: 1 / 60 },
                birthDelta: { value: 1 / 60 },
                spawnDelta: { value: 1 / 60 },
                wallTime: { value: 0 },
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
                surfaceDuration: { value: this.config.surface_flow.duration },
                surfacePhaseFollow: { value: this.config.surface_flow.follow },
                surfaceTangentWind: { value: this.config.surface_flow.tangent_wind },
                surfaceLift: { value: this.config.surface_flow.lift },
                surfaceCurlForce: { value: this.config.surface_flow.curl_force },
                surfaceCoatFraction: { value: this.config.surface_flow.coat_fraction },
                surfaceJitter: { value: this.config.surface_flow.jitter },
                surfaceSlide: { value: this.config.surface_flow.slide },
                surfaceLaneRetention: { value: this.config.surface_flow.lane_retention },
                surfaceGuideDelay: { value: this.config.surface_flow.guide_delay },
                surfaceGuideTravelTime: { value: this.config.surface_flow.trail_seconds },
                worldCurlOffset: { value: new Vector3() },
                trailSolverMode: { value: 0 },
                trailCurlScale: { value: this.config.trail_solver.curl_scale },
                trailCurlStrength: { value: this.config.trail_solver.curl_strength },
                trailNoiseTime: { value: 0 },
                trailPersistenceStart: { value: this.config.trail_solver.persistence_start },
                trailPersistenceEnd: { value: this.config.trail_solver.persistence_end },
                trailHandoffTime: { value: this.config.trail_solver.handoff_time },
                trailResponse: { value: this.config.trail_solver.response },
                spiritAttraction: { value: this.config.trail_solver.spirit.attraction },
                spiritAttractionInner: { value: this.config.trail_solver.spirit.attraction_inner },
                spiritAttractionOuter: { value: this.config.trail_solver.spirit.attraction_outer },
                volumeBaseFlow: { value: this.config.trail_solver.volume_flow.base_flow },
            },
            vertexShader: QUAD_VERTEX,
            fragmentShader: `${SURFACE_STATE_SOURCE}\n${SPIRIT_CURL_SOURCE}\n${VELOCITY_FRAGMENT_SOURCE}`,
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
        const surfaceInitial = this._surfaceSource.count > 0
            && (this._isSurfaceDissolve() || this.config.emitter.mode === "surface");
        const timedActivation = this.config.activation.mode !== "flight";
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
            const delayHashValue = Math.sin(seed * 47.73 + 3.19) * 43758.5453123;
            const delayRank = delayHashValue - Math.floor(delayHashValue);
            // M0: первое заполнение распределяем РАВНОМЕРНО по окну рождения, а не
            // произведением двух рангов. Прежний `selectedDelay * delayRank` — это
            // произведение двух uniform[0..1] (при spawn_delay.min=0), плотность
            // которого резко концентрируется у нуля → непропорционально много texel
            // рождается в первом кадре = стартовый «зонтик». Равномерный спред по
            // окну даёт постоянный темп рождения и мягкую первую генерацию.
            // Окно привязано к rise_time активации, чтобы «связать со временем».
            const firstFillWindow = Math.max(
                this.config.generator.spawn_delay.max,
                this.config.activation.rise_time,
                0.001,
            );
            const initialWait = timedActivation
                // start_delay остаётся единственной явной пред-birth паузой
                // Smooth/Speed; repeat-циклы по-прежнему берут spawn_delay.min..max
                // в шейдере (uniform spawnDelayRange).
                ? firstFillWindow * delayRank
                : seed * this.config.generator.start_ramp * this.config.generator.emission_rate;
            initial[offset + 3] = -Math.max(
                0.0001,
                initialWait,
            );
            // In Surface mode velocity.w is the latest birth wall timestamp.
            // -1 means this texel has not completed an actual birth yet.
            velocity[offset + 3] = this._isSurfaceDissolve() ? -1 : seed;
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
        this._surfaceWallTime = 0;
        this._worldCurlOffsetLocal.set(0, 0, 0);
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

    private _simulate(renderer: WebGLRenderer, delta: number, emissionStrength: number) {
        if (!this._positionTarget || !this._previousPositionTarget
            || !this._velocityTarget || !this._previousVelocityTarget
            || !this._positionMaterial || !this._velocityMaterial || !this._simulationQuad) return;
        const wallDelta = Math.max(0, delta);
        const simulationSpeed = Math.max(0, this.config.simulator.speed);
        const activeWallDelta = simulationSpeed > 0.0001 ? wallDelta : 0;
        const lifeDelta = wallDelta * simulationSpeed;
        const worldAnchored = this._isSurfaceDissolve()
            && heroSpiritUsesWorldAnchoring(this.config.motion_sync.mode);
        const modernTrail = this._isSurfaceDissolve()
            && this.config.trail_solver.mode !== "legacy";
        // The reference solvers evolve in their own wall-time field. Lifetime
        // may remain art-directed by simulator.speed, but it no longer slows
        // Curl or turns it into a second integration.
        const flowDelta = worldAnchored || modernTrail ? activeWallDelta : lifeDelta;
        const birthDelta = this.config.activation.mode === "flight"
            ? lifeDelta
            : activeWallDelta;
        this._surfaceWallTime += activeWallDelta;
        this._simulationTime += flowDelta;
        const swap = this._positionTarget;
        this._positionTarget = this._previousPositionTarget;
        this._previousPositionTarget = swap;
        const velocitySwap = this._velocityTarget;
        this._velocityTarget = this._previousVelocityTarget;
        this._previousVelocityTarget = velocitySwap;

        const surfacePosition = this._surfaceSource.positionTexture ?? this._defaultPositionTexture;
        const surfaceNormal = this._surfaceSource.normalTexture ?? this._defaultPositionTexture;
        const surfaceTangent = this._surfaceSource.tangentTexture ?? this._defaultPositionTexture;
        const surfaceMode = this._surfaceSource.count > 0
            && (this._isSurfaceDissolve() || this.config.emitter.mode === "surface") ? 1 : 0;
        const lifetimeSeconds = (this.config.generator.lifetime.min + this.config.generator.lifetime.max) * 0.5;
        const attachFraction = Math.min(0.95, this.config.simulator.attach_time / lifetimeSeconds);
        const inverseScale = 1 / Math.max(0.00001, this._worldScale);

        this._simulationQuad.material = this._velocityMaterial;
        const velocityUniforms = this._velocityMaterial.uniforms;
        velocityUniforms.texturePosition.value = this._previousPositionTarget.texture;
        velocityUniforms.textureVelocity.value = this._previousVelocityTarget.texture;
        velocityUniforms.textureDefaultPosition.value = this._defaultPositionTexture;
        velocityUniforms.textureSurfaceNormal.value = surfaceNormal;
        velocityUniforms.textureSurfaceTangent.value = surfaceTangent;
        velocityUniforms.surfaceSize.value.copy(this._surfaceSource.size);
        velocityUniforms.surfaceCount.value = this._surfaceSource.count;
        velocityUniforms.emitterPosition.value.copy(this._emitterLocal);
        velocityUniforms.heroVelocity.value.copy(this._heroVelocityLocal);
        velocityUniforms.airVelocity.value.copy(this._airVelocityLocal);
        velocityUniforms.releasedAirVelocity.value.copy(this._releasedAirVelocityLocal);
        velocityUniforms.motionWorldLocked.value = this._isSurfaceDissolve()
            && heroSpiritUsesWorldAnchoring(this.config.motion_sync.mode) ? 1 : 0;
        velocityUniforms.movementMix.value = this.config.motion_sync.movement_mix;
        velocityUniforms.releaseInherit.value = this.config.motion_sync.release_inherit;
        velocityUniforms.trailP0.value.copy(this._trailP0);
        velocityUniforms.trailP1.value.copy(this._trailP1);
        velocityUniforms.trailP2.value.copy(this._trailP2);
        velocityUniforms.trailP3.value.copy(this._trailP3);
        velocityUniforms.time.value = this._simulationTime;
        velocityUniforms.delta.value = flowDelta;
        velocityUniforms.birthDelta.value = birthDelta;
        velocityUniforms.spawnDelta.value = activeWallDelta;
        velocityUniforms.wallTime.value = this._surfaceWallTime;
        velocityUniforms.emit.value = Math.max(0, Math.min(1, emissionStrength));
        velocityUniforms.emissionRate.value = this.config.generator.emission_rate;
        velocityUniforms.surfaceMode.value = surfaceMode;
        velocityUniforms.attachFraction.value = attachFraction;
        velocityUniforms.surfaceFollow.value = this.config.simulator.surface_follow;
        velocityUniforms.detachSpeed.value = this.config.simulator.detach_speed * inverseScale;
        velocityUniforms.spread.value = this.config.simulator.spread * inverseScale;
        velocityUniforms.velocityInherit.value = this.config.simulator.velocity_inherit;
        velocityUniforms.airDrag.value = this._isSurfaceDissolve()
            ? this.config.surface_flow.trail_drag
            : this.config.simulator.air_drag;
        velocityUniforms.windInfluence.value = this.config.simulator.wind_influence;
        velocityUniforms.curlSize.value = this.config.simulator.curlSize;
        velocityUniforms.curlForce.value = (
            this._isSurfaceDissolve()
                ? this.config.surface_flow.trail_curl_force
                : this.config.simulator.curl_force
        ) * inverseScale;
        velocityUniforms.guideStrength.value = this._isSurfaceDissolve()
            ? this.config.surface_flow.guide_strength
            : this.config.simulator.guide_strength;
        velocityUniforms.attraction.value = this.config.simulator.attraction;
        velocityUniforms.surfaceReleaseCurve.value = this._surfaceReleaseCurveTexture;
        velocityUniforms.surfaceFlowEnabled.value = this._isSurfaceDissolve() ? 1 : 0;
        velocityUniforms.surfaceDuration.value = this.config.surface_flow.duration;
        velocityUniforms.surfacePhaseFollow.value = this.config.surface_flow.follow;
        velocityUniforms.surfaceTangentWind.value = this.config.surface_flow.tangent_wind;
        velocityUniforms.surfaceLift.value = this.config.surface_flow.lift * inverseScale;
        velocityUniforms.surfaceCurlForce.value = this.config.surface_flow.curl_force * inverseScale;
        velocityUniforms.surfaceCoatFraction.value = this.config.surface_flow.coat_fraction;
        velocityUniforms.surfaceJitter.value = this.config.surface_flow.jitter;
        velocityUniforms.surfaceSlide.value = this.config.surface_flow.slide * inverseScale;
        velocityUniforms.surfaceLaneRetention.value = this.config.surface_flow.lane_retention;
        velocityUniforms.surfaceGuideDelay.value = this.config.surface_flow.guide_delay;
        velocityUniforms.surfaceGuideTravelTime.value = this.config.surface_flow.trail_seconds;
        velocityUniforms.worldCurlOffset.value.copy(this._worldCurlOffsetLocal);
        velocityUniforms.trailSolverMode.value = !this._isSurfaceDissolve()
            || this.config.trail_solver.mode === "legacy"
            ? 0
            : this.config.trail_solver.mode === "spirit" ? 1 : 2;
        velocityUniforms.trailCurlScale.value = this.config.trail_solver.curl_scale;
        velocityUniforms.trailCurlStrength.value = this.config.trail_solver.curl_strength * inverseScale;
        velocityUniforms.trailNoiseTime.value = this._surfaceWallTime
            * this.config.trail_solver.noise_time_scale;
        velocityUniforms.trailPersistenceStart.value = this.config.trail_solver.persistence_start;
        velocityUniforms.trailPersistenceEnd.value = this.config.trail_solver.persistence_end;
        velocityUniforms.trailHandoffTime.value = this.config.trail_solver.handoff_time;
        velocityUniforms.trailResponse.value = this.config.trail_solver.response;
        velocityUniforms.spiritAttraction.value = this.config.trail_solver.spirit.attraction;
        velocityUniforms.spiritAttractionInner.value = this.config.trail_solver.spirit.attraction_inner
            * inverseScale;
        velocityUniforms.spiritAttractionOuter.value = this.config.trail_solver.spirit.attraction_outer
            * inverseScale;
        velocityUniforms.volumeBaseFlow.value = this.config.trail_solver.volume_flow.base_flow * inverseScale;
        this._renderSimulationScene(renderer, this._velocityTarget);

        this._simulationQuad.material = this._positionMaterial;
        const uniforms = this._positionMaterial.uniforms;
        uniforms.texturePosition.value = this._previousPositionTarget.texture;
        uniforms.textureVelocity.value = this._velocityTarget.texture;
        uniforms.textureDefaultPosition.value = this._defaultPositionTexture;
        uniforms.textureSurfacePosition.value = surfacePosition;
        uniforms.textureSurfaceNormal.value = surfaceNormal;
        uniforms.textureSurfaceTangent.value = surfaceTangent;
        uniforms.surfaceSize.value.copy(this._surfaceSource.size);
        uniforms.surfaceCount.value = this._surfaceSource.count;
        uniforms.emitterPosition.value.copy(this._emitterLocal);
        uniforms.radius.value = this.config.simulator.radius;
        uniforms.delta.value = lifeDelta;
        uniforms.flowDelta.value = flowDelta;
        uniforms.birthDelta.value = birthDelta;
        uniforms.spawnDelta.value = activeWallDelta;
        uniforms.wallTime.value = this._surfaceWallTime;
        uniforms.emit.value = Math.max(0, Math.min(1, emissionStrength));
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
        const sourceOffset = this._isSurfaceDissolve()
            ? this.config.surface_flow.source_offset
            : this.config.emitter.surface_offset;
        uniforms.surfaceOffset.value = sourceOffset * inverseScale;
        uniforms.attachFraction.value = attachFraction;
        uniforms.surfaceFollow.value = this.config.simulator.surface_follow;
        uniforms.surfaceReleaseCurve.value = this._surfaceReleaseCurveTexture;
        uniforms.surfaceFlowEnabled.value = this._isSurfaceDissolve() ? 1 : 0;
        uniforms.surfaceDuration.value = this.config.surface_flow.duration;
        uniforms.surfacePhaseFollow.value = this.config.surface_flow.follow;
        uniforms.surfaceClearance.value = this.config.surface_flow.clearance * inverseScale;
        uniforms.surfaceJitter.value = this.config.surface_flow.jitter;
        uniforms.surfaceCoatFraction.value = this.config.surface_flow.coat_fraction;
        uniforms.surfaceSlide.value = this.config.surface_flow.slide * inverseScale;
        uniforms.worldAdvectionDelta.value.copy(this._worldAdvectionDeltaLocal);
        uniforms.worldLock.value = this._isSurfaceDissolve()
            && heroSpiritUsesWorldAnchoring(this.config.motion_sync.mode) ? 1 : 0;
        this._renderSimulationScene(renderer, this._positionTarget);
        if (worldAnchored && !this._motionFrameTeleported) {
            // Velocity samples the previous position FBO, so advance the Curl
            // frame only after the matching exact delta reaches position.
            this._worldCurlOffsetLocal.add(this._worldAdvectionDeltaLocal);
        }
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
        const surfacePointMaterial = this._createParticleMaterial(POINTS_VERTEX_SOURCE, false, true);
        const surfaceTriangleMaterial = this._createParticleMaterial(TRIANGLES_VERTEX_SOURCE, true, true);
        this._pointMesh = new Points(pointGeometry, pointMaterial);
        this._triangleMesh = new Mesh(triangleGeometry, triangleMaterial);
        this._surfacePointMesh = new Points(pointGeometry, surfacePointMaterial);
        this._surfaceTriangleMesh = new Mesh(triangleGeometry, surfaceTriangleMaterial);
        this._pointMesh.name = "the_spirit_points";
        this._triangleMesh.name = "the_spirit_triangles";
        this._surfacePointMesh.name = "the_spirit_surface_points";
        this._surfaceTriangleMesh.name = "the_spirit_surface_triangles";
        this._pointMesh.frustumCulled = false;
        this._triangleMesh.frustumCulled = false;
        this._surfacePointMesh.frustumCulled = false;
        this._surfaceTriangleMesh.frustumCulled = false;
        this._surfacePointMesh.renderOrder = -1;
        this._surfaceTriangleMesh.renderOrder = -1;
        this._pointMesh.castShadow = true;
        this._pointMesh.receiveShadow = true;
        this._triangleMesh.castShadow = true;
        this._triangleMesh.receiveShadow = true;
        this._surfacePointMesh.receiveShadow = true;
        this._surfaceTriangleMesh.receiveShadow = true;
        this._pointDepthMaterial = this._createDepthMaterial(DEPTH_POINTS_VERTEX_SOURCE);
        this._triangleDepthMaterial = this._createDepthMaterial(DEPTH_TRIANGLES_VERTEX_SOURCE, true);
        this._pointMesh.customDepthMaterial = this._pointDepthMaterial;
        this._triangleMesh.customDepthMaterial = this._triangleDepthMaterial;
        this.add(this._surfacePointMesh, this._surfaceTriangleMesh, this._pointMesh, this._triangleMesh);
        this._createMotionResources(pointGeometry, triangleGeometry);
    }

    private _createVisualLifecycleUniforms() {
        const lifecycle = this.config.rendering.lifecycle;
        return {
            surfaceReleaseCurve: { value: this._surfaceReleaseCurveTexture },
            lifetimeRange: {
                value: new Vector2(
                    this.config.generator.lifetime.min,
                    this.config.generator.lifetime.max,
                ),
            },
            simulationSpeed: { value: this._getVisualSimulationSpeed() },
            surfaceCoatFraction: { value: this.config.surface_flow.coat_fraction },
            surfaceJitter: { value: this.config.surface_flow.jitter },
            visualRevealRange: { value: new Vector2(lifecycle.reveal.min, lifecycle.reveal.max) },
            visualSourceToPrimaryRange: {
                value: new Vector2(lifecycle.source_to_primary.min, lifecycle.source_to_primary.max),
            },
            visualPrimaryToFadeRange: {
                value: new Vector2(lifecycle.primary_to_fade.min, lifecycle.primary_to_fade.max),
            },
            visualSizeTransitionRange: {
                value: new Vector2(lifecycle.size_transition.min, lifecycle.size_transition.max),
            },
            visualFadeOut: { value: lifecycle.fade_out },
            visualSurfaceOpacity: { value: lifecycle.surface_opacity },
            visualStartSizeScale: { value: lifecycle.start_size_scale },
            visualEndSizeScale: { value: lifecycle.end_size_scale },
        };
    }

    private _updateVisualLifecycleUniforms(uniforms: Record<string, { value: any }>) {
        const lifecycle = this.config.rendering.lifecycle;
        uniforms.surfaceReleaseCurve.value = this._surfaceReleaseCurveTexture;
        uniforms.lifetimeRange.value.set(
            this.config.generator.lifetime.min,
            this.config.generator.lifetime.max,
        );
        uniforms.simulationSpeed.value = this._getVisualSimulationSpeed();
        uniforms.surfaceCoatFraction.value = this.config.surface_flow.coat_fraction;
        uniforms.surfaceJitter.value = this.config.surface_flow.jitter;
        uniforms.visualRevealRange.value.set(lifecycle.reveal.min, lifecycle.reveal.max);
        uniforms.visualSourceToPrimaryRange.value.set(
            lifecycle.source_to_primary.min,
            lifecycle.source_to_primary.max,
        );
        uniforms.visualPrimaryToFadeRange.value.set(
            lifecycle.primary_to_fade.min,
            lifecycle.primary_to_fade.max,
        );
        uniforms.visualSizeTransitionRange.value.set(
            lifecycle.size_transition.min,
            lifecycle.size_transition.max,
        );
        uniforms.visualFadeOut.value = lifecycle.fade_out;
        uniforms.visualSurfaceOpacity.value = lifecycle.surface_opacity;
        uniforms.visualStartSizeScale.value = lifecycle.start_size_scale;
        uniforms.visualEndSizeScale.value = lifecycle.end_size_scale;
    }

    private _getVisualSimulationSpeed() {
        if (this.config.simulator.speed > 0.0001) {
            this._visualSimulationSpeed = this.config.simulator.speed;
        }
        return this._visualSimulationSpeed;
    }

    private _createParticleMaterial(vertexShader: string, triangles = false, surfaceShell = false) {
        const effectiveCloudMode = this._getEffectiveCloudInteractionMode();
        const depthHashShell = surfaceShell && effectiveCloudMode === "depth_hash";
        const material = new ShaderMaterial({
            defines: {
                ...(triangles ? {} : { POINT_PARTICLE: 1 }),
                HERO_SPIRIT_UNLIT_COLOR_PASS: 1,
            },
            uniforms: {
                texturePosition: { value: this._positionTarget?.texture ?? null },
                textureVelocity: { value: this._velocityTarget?.texture ?? null },
                textureDefaultPosition: { value: this._defaultPositionTexture },
                textureSurfaceColor: { value: this._surfaceSource.colorTexture },
                surfaceSize: { value: this._surfaceSource.size.clone() },
                surfaceCount: { value: this._surfaceSource.count },
                worldScale: { value: this._worldScale },
                flipRatio: { value: 0 },
                particleSize: { value: this.config.rendering.particle_size },
                color1: { value: this._color1.clone() },
                color2: { value: this._color2.clone() },
                spiritBgColor: { value: new Color(this.config.rendering.bgColor) },
                emissiveIntensity: { value: this.config.rendering.emissive_intensity },
                shadowDarkness: { value: this.config.rendering.shadowDarkness },
                opacity: { value: this.config.rendering.opacity },
                activationVisibility: { value: this._activationVisibility },
                surfaceFlowEnabled: { value: this._isSurfaceDissolve() ? 1 : 0 },
                wallTime: { value: this._surfaceWallTime },
                surfaceDuration: { value: this.config.surface_flow.duration },
                sourceColorMix: { value: this.config.rendering.lifecycle.source_color_mix },
                surfaceShellPass: { value: surfaceShell ? 1 : 0 },
                ...this._createVisualLifecycleUniforms(),
                cloudInteractionMode: {
                    value: effectiveCloudMode === "depth_hash"
                        ? 1
                        : effectiveCloudMode === "depth_composite" ? 2 : 0,
                },
                cloudHashCoverage: { value: this.config.cloud_interaction.hash_coverage },
                cloudHashAlphaCutoff: { value: this.config.cloud_interaction.hash_alpha_cutoff },
            },
            vertexShader: `${SURFACE_STATE_SOURCE}\n${VISUAL_STATE_SOURCE}\n${vertexShader}`,
            fragmentShader: PARTICLE_FRAGMENT_SOURCE,
            // Цвет Trail эмиссивный и не зависит от Scene. Cast shadow остаётся у
            // отдельного depth material, а color pass не читает разные WebGLLights-массивы
            // основной и cloud proxy сцен.
            lights: false,
            depthTest: true,
            depthWrite: surfaceShell,
            colorWrite: !surfaceShell || depthHashShell,
            transparent: !surfaceShell || depthHashShell,
            blending: surfaceShell && !depthHashShell ? NoBlending : NormalBlending,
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
                textureDefaultPosition: { value: this._defaultPositionTexture },
                surfaceCount: { value: this._surfaceSource.count },
                worldScale: { value: this._worldScale },
                flipRatio: { value: 0 },
                particleSize: { value: this.config.rendering.particle_size },
                activationVisibility: { value: this._activationVisibility },
                surfaceFlowEnabled: { value: this._isSurfaceDissolve() ? 1 : 0 },
                wallTime: { value: this._surfaceWallTime },
                surfaceDuration: { value: this.config.surface_flow.duration },
                opacity: { value: this.config.rendering.opacity },
                ...this._createVisualLifecycleUniforms(),
            },
            vertexShader: `${SURFACE_STATE_SOURCE}\n${VISUAL_STATE_SOURCE}\n${vertexShader}`,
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
            textureDefaultPosition: { value: this._defaultPositionTexture },
            surfaceCount: { value: this._surfaceSource.count },
            prevModelViewMatrix: { value: new Matrix4() },
            worldScale: { value: this._worldScale },
            flipRatio: { value: 0 },
            particleSize: { value: this.config.rendering.particle_size },
            activationVisibility: { value: this._activationVisibility },
            surfaceFlowEnabled: { value: this._isSurfaceDissolve() ? 1 : 0 },
            wallTime: { value: this._surfaceWallTime },
            surfaceDuration: { value: this.config.surface_flow.duration },
            opacity: { value: this.config.rendering.opacity },
            ...this._createVisualLifecycleUniforms(),
            sceneDepth: { value: null },
            resolution: { value: new Vector2(1, 1) },
            hasSceneDepth: { value: 0 },
        });
        this._motionPointMaterial = new ShaderMaterial({
            defines: { POINT_PARTICLE: 1 },
            uniforms: makeUniforms(),
            vertexShader: `${SURFACE_STATE_SOURCE}\n${VISUAL_STATE_SOURCE}\n${MOTION_POINTS_VERTEX_SOURCE}`,
            fragmentShader: MOTION_FRAGMENT_SOURCE,
            depthTest: true,
            depthWrite: true,
            side: DoubleSide,
            blending: NoBlending,
        });
        this._motionTriangleMaterial = new ShaderMaterial({
            uniforms: makeUniforms(),
            vertexShader: `${SURFACE_STATE_SOURCE}\n${VISUAL_STATE_SOURCE}\n${MOTION_TRIANGLES_VERTEX_SOURCE}`,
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
        [
            this._pointMesh?.material,
            this._triangleMesh?.material,
            this._surfacePointMesh?.material,
            this._surfaceTriangleMesh?.material,
        ].forEach((material) => {
            if (!material) return;
            material.uniforms.texturePosition.value = this._positionTarget!.texture;
            material.uniforms.textureVelocity.value = this._velocityTarget?.texture ?? null;
            material.uniforms.textureDefaultPosition.value = this._defaultPositionTexture;
            material.uniforms.textureSurfaceColor.value = this._surfaceSource.colorTexture ?? this._defaultPositionTexture;
            material.uniforms.surfaceSize.value.copy(this._surfaceSource.size);
            material.uniforms.surfaceCount.value = this._surfaceSource.count;
            material.uniforms.worldScale.value = this._worldScale;
            material.uniforms.particleSize.value = this.config.rendering.particle_size;
            material.uniforms.color1.value.copy(this._color1);
            material.uniforms.color2.value.copy(this._color2);
            material.uniforms.spiritBgColor.value.set(this.config.rendering.bgColor);
            material.uniforms.emissiveIntensity.value = this.config.rendering.emissive_intensity;
            material.uniforms.shadowDarkness.value = this.config.rendering.shadowDarkness;
            material.uniforms.opacity.value = this.config.rendering.opacity;
            material.uniforms.activationVisibility.value = this._activationVisibility;
            material.uniforms.surfaceFlowEnabled.value = this._isSurfaceDissolve() ? 1 : 0;
            material.uniforms.wallTime.value = this._surfaceWallTime;
            material.uniforms.surfaceDuration.value = this.config.surface_flow.duration;
            material.uniforms.sourceColorMix.value = this.config.rendering.lifecycle.source_color_mix;
            this._updateVisualLifecycleUniforms(material.uniforms);
            material.uniforms.cloudHashCoverage.value = this.config.cloud_interaction.hash_coverage;
            material.uniforms.cloudHashAlphaCutoff.value = this.config.cloud_interaction.hash_alpha_cutoff;
            if (material.uniforms.flipRatio) material.uniforms.flipRatio.value = this._flipRatio;
        });
        [this._pointDepthMaterial, this._triangleDepthMaterial].forEach((material) => {
            if (!material) return;
            material.uniforms.texturePosition.value = this._positionTarget!.texture;
            material.uniforms.textureVelocity.value = this._velocityTarget?.texture ?? null;
            material.uniforms.textureDefaultPosition.value = this._defaultPositionTexture;
            material.uniforms.surfaceCount.value = this._surfaceSource.count;
            material.uniforms.worldScale.value = this._worldScale;
            material.uniforms.particleSize.value = this.config.rendering.particle_size;
            material.uniforms.activationVisibility.value = this._activationVisibility;
            material.uniforms.surfaceFlowEnabled.value = this._isSurfaceDissolve() ? 1 : 0;
            material.uniforms.wallTime.value = this._surfaceWallTime;
            material.uniforms.surfaceDuration.value = this.config.surface_flow.duration;
            material.uniforms.opacity.value = this.config.rendering.opacity;
            this._updateVisualLifecycleUniforms(material.uniforms);
            if (material.uniforms.flipRatio) material.uniforms.flipRatio.value = this._flipRatio;
        });
        this._syncCloudInteractionMaterialState();
    }

    private _syncCloudInteractionMaterialState() {
        const effectiveMode = this._getEffectiveCloudInteractionMode();
        const uniformMode = effectiveMode === "depth_hash"
            ? 1
            : effectiveMode === "depth_composite" ? 2 : 0;
        [
            this._pointMesh?.material,
            this._triangleMesh?.material,
            this._surfacePointMesh?.material,
            this._surfaceTriangleMesh?.material,
        ].forEach((material) => {
            if (material?.uniforms.cloudInteractionMode) {
                material.uniforms.cloudInteractionMode.value = uniformMode;
            }
        });

        const depthHashShell = effectiveMode === "depth_hash";
        [this._surfacePointMesh?.material, this._surfaceTriangleMesh?.material].forEach((material) => {
            if (!material) return;
            const nextBlending = depthHashShell ? NormalBlending : NoBlending;
            const nextColorWrite = depthHashShell;
            if (
                material.transparent === depthHashShell
                && material.blending === nextBlending
                && material.colorWrite === nextColorWrite
            ) return;
            material.transparent = depthHashShell;
            material.blending = nextBlending;
            material.colorWrite = nextColorWrite;
            material.needsUpdate = true;
        });
        this._syncParticleVisibility();
        this._syncCloudInteractionRuntimeMode();
    }

    private _syncParticleVisibility() {
        const visible = this.config.enabled
            && this._particlesAlive
            && this._activationVisibility > HERO_SPIRIT_EMISSION_EPSILON;
        const mainVisible = visible;
        const depthHashShell = this._getEffectiveCloudInteractionMode() === "depth_hash";
        const surfaceShell = visible
            && (depthHashShell || (this._surfaceSource.count > 0 && this._isSurfaceDissolve()));
        if (this._pointMesh) this._pointMesh.visible = mainVisible && !this.config.rendering.useTriangleParticles;
        if (this._triangleMesh) this._triangleMesh.visible = mainVisible && this.config.rendering.useTriangleParticles;
        if (this._surfacePointMesh) {
            this._surfacePointMesh.visible = surfaceShell && !this.config.rendering.useTriangleParticles;
        }
        if (this._surfaceTriangleMesh) {
            this._surfaceTriangleMesh.visible = surfaceShell && this.config.rendering.useTriangleParticles;
        }
        if (this._motionPointMesh) this._motionPointMesh.visible = visible && !this.config.rendering.useTriangleParticles;
        if (this._motionTriangleMesh) this._motionTriangleMesh.visible = visible && this.config.rendering.useTriangleParticles;
    }

    private _syncEmitterDebug() {
        this._emitterDebug.visible = !this._debugGizmoHostAttached
            && this.config.enabled
            && !this._isSurfaceDissolve()
            && this.config.emitter.debug;
    }

    private _applyVisualStyle(style: HeroSpiritVisualStyle) {
        this._storeActiveVisualProfile();
        this.config.rendering.style = style;
        const profile = this.config.rendering.profiles[style];
        this.config.rendering.emissive_intensity = profile.emissive_intensity;
        this.config.rendering.shadowDarkness = profile.shadowDarkness;
        this.config.rendering.useTriangleParticles = profile.useTriangleParticles;
        this.config.rendering.color1 = profile.color1;
        this.config.rendering.color2 = profile.color2;
        this.config.rendering.bgColor = profile.bgColor;
        this.config.rendering.particle_size = profile.particle_size;
        this.config.rendering.opacity = profile.opacity;
        this._activeVisualStyle = style;
    }

    private _storeActiveVisualProfile() {
        const profile = this.config.rendering.profiles?.[this._activeVisualStyle];
        if (!profile) return;
        profile.emissive_intensity = this.config.rendering.emissive_intensity;
        profile.shadowDarkness = this.config.rendering.shadowDarkness;
        profile.useTriangleParticles = this.config.rendering.useTriangleParticles;
        profile.color1 = this.config.rendering.color1;
        profile.color2 = this.config.rendering.color2;
        profile.bgColor = this.config.rendering.bgColor;
        profile.particle_size = this.config.rendering.particle_size;
        profile.opacity = this.config.rendering.opacity;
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

    private _syncSurfaceFlowDebug() {
        const visible = !this._debugGizmoHostAttached
            && this.config.enabled
            && this._isSurfaceDissolve()
            && this.config.surface_flow.debug
            && this._surfaceSource.count > 0;
        this._surfaceDebugLines.visible = visible;
        if (!visible) return;

        this._surfaceDebugRelease.copy(this._airVelocityLocal);
        if (!this._isSurfaceDissolve()) {
            this._surfaceDebugRelease.multiplyScalar(this.config.simulator.wind_influence)
                .addScaledVector(this._heroVelocityLocal, -this.config.simulator.velocity_inherit);
        }
        const lineLength = 0.045 / Math.max(0.00001, this._worldScale);
        let lineIndex = 0;
        for (let sample = 0; sample < SURFACE_DEBUG_SAMPLES; sample++) {
            const anchor = Math.floor((sample + 0.5) / SURFACE_DEBUG_SAMPLES * this._surfaceSource.count);
            if (!this._surfaceSource.copyPosition(anchor, this._surfaceDebugPosition)
                || !this._surfaceSource.copyNormal(anchor, this._surfaceDebugNormal)) continue;

            this._writeSurfaceDebugLine(lineIndex++, this._surfaceDebugPosition, this._surfaceDebugNormal, lineLength);
            if (!this._surfaceSource.copyTangent(anchor, this._surfaceDebugTangent)) {
                this._surfaceDebugTangent.copy(this._surfaceDebugRelease)
                    .addScaledVector(this._surfaceDebugNormal, -this._surfaceDebugRelease.dot(this._surfaceDebugNormal));
            }
            if (this._surfaceDebugTangent.lengthSq() < 0.000001) {
                this._surfaceDebugTangent.set(1, 0, 0).cross(this._surfaceDebugNormal);
            }
            this._surfaceDebugTangent.normalize();
            if (this._surfaceDebugTangent.dot(this._surfaceDebugRelease) < 0) {
                this._surfaceDebugTangent.negate();
            }
            this._writeSurfaceDebugLine(lineIndex++, this._surfaceDebugPosition, this._surfaceDebugTangent, lineLength);

            this._surfaceDebugTangent.copy(this._surfaceDebugRelease);
            if (this._surfaceDebugTangent.lengthSq() < 0.000001) this._surfaceDebugTangent.set(0, 0, -1);
            this._surfaceDebugTangent.normalize();
            this._writeSurfaceDebugLine(lineIndex++, this._surfaceDebugPosition, this._surfaceDebugTangent, lineLength);
        }
        this._surfaceDebugGeometry.setDrawRange(0, lineIndex * 2);
        (this._surfaceDebugGeometry.getAttribute("position") as Float32BufferAttribute).needsUpdate = true;
    }

    /**
     * Allocation-free проекция авторитетного CPU-состояния Spirit. Она не
     * читает GPU particle textures обратно и семплирует не больше одного
     * cached surface anchor при включённом локальном D.
     */
    private _copyDebugGizmoFrame(
        target: HeroSpiritDebugFrame,
        request: HeroSpiritDebugCaptureRequest,
    ) {
        if (!this.config.enabled) return false;

        target.emitterWorld.copy(this._emitterWorld);
        target.emitterRadiusWorld = Math.max(0, this.config.simulator.radius * this._worldScale);
        target.emitterVelocityWorld.copy(this._heroSceneVelocityWorld);
        target.releaseVelocityWorld.copy(this._airVelocityWorld);
        target.worldShiftWorld.copy(this._environmentFrameDeltaWorld);
        target.activationActive = this._activationFlightActive;
        target.activationProgress = this._activationResponseT;
        target.activationEased = this._activationVisualStrength;
        target.activationSpeed = Number(this._activationRuntime.activation_speed) || 0;
        target.activationSpeedResponse = Number(this._activationRuntime.activation_speed_k) || 0;
        target.emissionStrength = this._emissionStrength;
        target.tailVisibility = this._activationVisibility;

        const selectedAmount = HERO_SPIRIT_AMOUNT_MAP[this.config.simulator.amount];
        const allocatedAmount = this._resourceAmount
            ? HERO_SPIRIT_AMOUNT_MAP[this._resourceAmount]
            : null;
        target.poolCapacity = selectedAmount.width * selectedAmount.height;
        target.poolAllocatedCount = this._positionTarget && allocatedAmount
            ? allocatedAmount.width * allocatedAmount.height
            : 0;

        target.trailPathValid = false;
        target.surfaceValid = false;
        target.surfaceAnchorCount = this._surfaceSource.count;
        target.solverHandoffValid = false;
        target.solverHandoffActive = false;
        target.solverHandoffProgress = 0;
        target.solverHandoffElapsed = 0;
        target.solverHandoffDuration = 0;

        if (request.motion) {
            this.updateWorldMatrix(true, false);
            target.trailPathWorld[0].copy(this._trailP0).applyMatrix4(this.matrixWorld);
            target.trailPathWorld[1].copy(this._trailP1).applyMatrix4(this.matrixWorld);
            target.trailPathWorld[2].copy(this._trailP2).applyMatrix4(this.matrixWorld);
            target.trailPathWorld[3].copy(this._trailP3).applyMatrix4(this.matrixWorld);
            target.trailPathValid = this._particlesAlive || this._trailHistory.length > 0;
        }

        if (request.surface && this._surfaceSource.count > 0) {
            const anchorIndex = Math.floor(this._surfaceSource.count * 0.5);
            const hasPosition = this._surfaceSource.copyPosition(anchorIndex, target.surfaceAnchorWorld);
            const hasNormal = this._surfaceSource.copyNormal(anchorIndex, target.surfaceNormalWorld);
            const hasTangent = this._surfaceSource.copyTangent(anchorIndex, target.surfaceTangentWorld);
            if (hasPosition && hasNormal) {
                this.updateWorldMatrix(true, false);
                target.surfaceAnchorWorld.applyMatrix4(this.matrixWorld);
                target.surfaceNormalWorld.transformDirection(this.matrixWorld);
                if (hasTangent) target.surfaceTangentWorld.transformDirection(this.matrixWorld);
                else target.surfaceTangentWorld.set(0, 0, 0);
                target.surfaceReleaseWorld.copy(this._airVelocityWorld);
                target.surfaceValid = true;
            }
        }
        return true;
    }

    private _writeSurfaceDebugLine(index: number, start: Vector3, direction: Vector3, length: number) {
        const offset = index * 6;
        start.toArray(this._surfaceDebugPositions, offset);
        this._surfaceDebugEnd.copy(start).addScaledVector(direction, length)
            .toArray(this._surfaceDebugPositions, offset + 3);
    }
}
