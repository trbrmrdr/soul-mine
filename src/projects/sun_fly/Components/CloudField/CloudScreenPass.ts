import {
    AlwaysDepth,
    Camera,
    Color,
    GLSL3,
    LinearFilter,
    Matrix4,
    NearestFilter,
    NoBlending,
    RGBAFormat,
    RepeatWrapping,
    ShaderMaterial,
    Texture,
    TextureLoader,
    Vector2,
    Vector3,
    WebGLRenderer,
    WebGLRenderTarget,
} from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass";

import type { CloudFieldWorldContext } from "./CloudFieldWorldContext";
import type { IslandField } from "../IslandField/IslandField";
import type { IslandFieldSurfaceBounds } from "../IslandField/IslandFieldGenerator";
import {
    CloudFieldConfig,
    CloudFieldScreenMode,
    resolveCloudFieldVerticalBounds,
    type CloudFieldVerticalBounds,
} from "./CloudFieldConfig";
import {
    CloudFieldState,
    type CloudFieldStateObstacle,
    type CloudFieldStateSyncInput,
} from "./CloudFieldState";
import {
    projectCloudFieldIslandObstacle,
    type CloudFieldIslandObstacleCandidate,
    type CloudFieldIslandObstacleProjection,
} from "./CloudFieldIslandObstacles";
import { createCloudFieldStateFragment } from "./CloudFieldStateShader";
import {
    evaluateCloudFieldSkyTime,
    type CloudFieldSkyTimeEvaluation,
} from "./CloudFieldSkyTimeState";
import {
    CloudFieldCameraDemand,
    shouldRenderCloudFieldUpperLayer,
    type CloudFieldCameraDemandBounds,
} from "./CloudFieldCameraDemand";
import { createWorldFieldAnalyticHeightUniforms } from "../WorldField/WorldFieldAnalyticHeightUniforms";

export type CloudCompositeLayer = {
    /** Изолированный premultiplied RGBA-слой в разрешении composer-а. */
    colorTexture: Texture;
    /** Device depth в той же проекции камеры, что и сцена; clear-значение равно 1. */
    depthTexture: Texture;
    /** Размер одного texel color/depthTexture в UV-координатах. */
    texelSize: Vector2;
    memoryMiB: number;
    /** Радиус консервативного depth-neighborhood в texel-ах слоя. */
    depthDilate?: number;
    /** 0 воспроизводит прежний порядок «облака поверх слоя», 1 включает volumetric occlusion. */
    occlusionStrength?: number;
    /** Положительный normalized device-depth bias слегка выдвигает слой вперёд. */
    depthBias?: number;
};

export interface CloudCompositeLayerProvider {
    renderCloudCompositeLayer(
        renderer: WebGLRenderer,
        camera: Camera,
        width: number,
        height: number,
        scale: number,
    ): CloudCompositeLayer | null;
}

export type CloudScreenWindOverride = {
    speed: number;
    directionToDeg: number;
    /** Integrated world XZ displacement; null keeps the legacy time formula. */
    offset?: Vector2 | null;
};

const CLOUD_SOURCE_NOISE_URL = "/assets/noise/source-cloud-noise-256.png";
const CLOUD_SOURCE_DITHER_URL = "/assets/noise/source-cloud-dither-1024.png";

function loadCloudNoiseTexture(url: string, nearest = false) {
    const texture = new TextureLoader().load(url);
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.minFilter = nearest ? NearestFilter : LinearFilter;
    texture.magFilter = nearest ? NearestFilter : LinearFilter;
    texture.generateMipmaps = false;
    texture.flipY = false;
    return texture;
}

// Экранный volumetric cloud pass — основной визуальный слой неба.
//
// Идеи (raymarch по slab, domain warp, density-gradient light, fog/color ramp) взяты
// из Protean Clouds / IQ как референс; код собственный, дословного копирования нет
// (у референсов restrictive/noncommercial лицензии). Полноэкранного 130-step марша нет:
// шаги ограничены quality-пресетом (48/72/96), march идёт только внутри cloud slab
// и до depth сцены, сам pass рендерится в уменьшенный render target (screen_scale).
//
// Слой не зависит от chunk-window: density семплится в shader напрямую из
// непрерывных field-координат (uFieldOffset обновляется из WorldField каждый кадр),
// поэтому на границах чанков нет ни rebuild, ни затыков.
const MARCH_VERTEX: string = require("./shaders/march.vertex.glsl");

// raw-loader не разворачивает #include, поэтому общие партиалы WorldField
// подставляются в маркер на стороне TS — как в соседних Particle.ts и HeroSpirit.
function inlineMarchWorldPartials(fragment: string) {
    const hook = "    // CLOUD_FIELD_WORLD_PARTIALS_HOOK\n";
    if (fragment.indexOf(hook) < 0) {
        throw new Error("[CloudScreenPass] march.fragment.glsl потерял маркер CLOUD_FIELD_WORLD_PARTIALS_HOOK");
    }
    // partials/perlin3d.glsl держит `permute`/`taylorInvSqrt` закомментированными и
    // ждёт их от владельца (остальные потребители берут их из MorphMesh/header.glsl).
    // Без них вариант с CLOUD_ISLANDS не компилировался: VALIDATE_STATUS false →
    // весь экран чёрный при включённых screen clouds (найдено 22.10.2026).
    const perlinHelpers = [
        "vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }",
        "vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }",
    ].join("\n");
    return fragment.replace(
        hook,
        () => `${perlinHelpers}\n${require("../shaders/partials/perlin3d.glsl")}\n${require("../shaders/WorldField/analytic_height.glsl")}\n`,
    );
}

const MARCH_FRAGMENT = inlineMarchWorldPartials(require("./shaders/march.fragment.glsl"));

// Stable material компилируется без CLOUD_VOLUME_APPEARANCE и сохраняет
// legacy-формулу. State Field и volume appearance выбираются как отдельные lazy variants.
const STATE_FIELD_MARCH_FRAGMENT = `#define CLOUD_STATE_FIELD 1\n${createCloudFieldStateFragment(MARCH_FRAGMENT)}`;

const COMPOSITE_VERTEX = MARCH_VERTEX;

const COMPOSITE_FRAGMENT: string = require("./shaders/composite.fragment.glsl");

export class CloudScreenPass extends Pass {
    // Живые данные для GUI monitors.
    renderWidth = 0;
    renderHeight = 0;
    depthOk = false;
    cloudMs = 0;
    activeSteps = 72;
    activeScale = 0.5;
    activeMode: CloudFieldScreenMode = "source_world";
    stateEnabled = false;
    stateResolution = 0;
    stateWorldSize = 0;
    stateUpdates = 0;
    stateUpdateMs = 0;
    stateMemoryKiB = 0;
    stateObstacleCount = 0;
    externalStarsActive = false;
    cloudStarsActive = false;
    sceneDepthTexture: Texture | null = null;
    compositeLayerActive = false;
    compositeLayerMemoryMiB = 0;
    islandRequested = false;
    islandMaskAvailable = false;
    islandAvailable = false;
    islandActive = false;
    islandDepthCapSafe = false;
    upperCameraVisible = true;
    islandCameraVisible = false;
    cloudMarchCulled = false;

    private _cloudTarget: WebGLRenderTarget;
    private _cloudTargetCount = 1;
    private readonly _marchMaterial: ShaderMaterial;
    private _mrtMarchMaterial: ShaderMaterial | null = null;
    private _mrtMarchQuad: FullScreenQuad | null = null;
    private _experimentalMarchMaterial: ShaderMaterial | null = null;
    private _experimentalMarchQuad: FullScreenQuad | null = null;
    private _experimentalMrtMarchMaterial: ShaderMaterial | null = null;
    private _experimentalMrtMarchQuad: FullScreenQuad | null = null;
    private _volumeAppearanceMarchMaterial: ShaderMaterial | null = null;
    private _volumeAppearanceMarchQuad: FullScreenQuad | null = null;
    private _volumeAppearanceStateMarchMaterial: ShaderMaterial | null = null;
    private _volumeAppearanceStateMarchQuad: FullScreenQuad | null = null;
    private _volumeAppearanceMrtMarchMaterial: ShaderMaterial | null = null;
    private _volumeAppearanceMrtMarchQuad: FullScreenQuad | null = null;
    private _volumeAppearanceStateMrtMarchMaterial: ShaderMaterial | null = null;
    private _volumeAppearanceStateMrtMarchQuad: FullScreenQuad | null = null;
    private _volumeAppearanceActive = false;
    private _stateFieldActive = false;
    private _stateField: CloudFieldState | null = null;
    private _cloudCompositeLayerProvider: CloudCompositeLayerProvider | null = null;
    private readonly _compositeMaterial: ShaderMaterial;
    private readonly _marchQuad: FullScreenQuad;
    private readonly _compositeQuad: FullScreenQuad;
    private readonly _activeMarchResources: {
        material: ShaderMaterial | null;
        quad: FullScreenQuad | null;
    } = { material: null, quad: null };
    private readonly _noiseTexture: Texture;
    private readonly _ditherTexture: Texture;
    private readonly _windowCenter = new Vector2();
    private readonly _dataWindowCenterField = new Vector2();
    private readonly _heightTextureCenterWorld = new Vector3();
    private readonly _cameraDemand = new CloudFieldCameraDemand();
    private readonly _upperCameraDemandBounds = {
        minX: 0, minY: 0, minZ: 0,
        maxX: 0, maxY: 0, maxZ: 0,
        paddingXZ: 0, paddingY: 0,
    };
    private readonly _islandCameraDemandBounds = {
        minX: 0, minY: 0, minZ: 0,
        maxX: 0, maxY: 0, maxZ: 0,
        paddingXZ: 0, paddingY: 0,
    };
    private readonly _cameraDemandBounds: CloudFieldCameraDemandBounds = {
        upper: this._upperCameraDemandBounds,
        island: this._islandCameraDemandBounds,
    };
    private _worldField: CloudFieldWorldContext | null = null;
    private _skipCloudMarch = false;
    private _baseWidth = 1;
    private _baseHeight = 1;
    private _scale = 1;
    // Собственное время reference-режима: scale/pause не трогают world uTime.
    private _refTime = 0;
    private _lastSyncTime: number | null = null;
    private _lastCamera: Camera | null = null;
    private readonly _cameraWorldInverse = new Matrix4();
    private readonly _sunProjectedPoint = new Vector3();
    private readonly _sunViewDir = new Vector3();
    private readonly _stateHeroField = new Vector2();
    private readonly _previousStateHeroField = new Vector2();
    private readonly _stateHeroMotion = new Vector2();
    private _hasPreviousStateHero = false;
    private readonly _stateWindDirection = new Vector2(1, 0);
    private readonly _stateObstacles: CloudFieldStateObstacle[] = [];
    private readonly _islandFieldRootWorld = new Vector3();
    private readonly _islandObstacleFieldCenter = new Vector2();
    private readonly _islandObstacleSurfaceBounds: IslandFieldSurfaceBounds = {
        radiusX: 0,
        radiusZ: 0,
        top: 0,
        bottom: 0,
    };
    private readonly _islandObstacleProjection: CloudFieldIslandObstacleProjection = {
        fieldCenterX: 0,
        fieldCenterZ: 0,
        stateCenterX: 0,
        stateCenterZ: 0,
        stateHalfWorld: 0,
        rootWorldY: 0,
        verticalBottom: 0,
        verticalTop: 0,
        cellSize: 1,
        flowPadding: 0,
        surfaceBounds: this._islandObstacleSurfaceBounds,
    };
    private readonly _islandObstacleCandidateScratch: CloudFieldIslandObstacleCandidate = {
        centerX: 0,
        centerZ: 0,
        radiusX: 0,
        radiusZ: 0,
        axisX: 1,
        axisZ: 0,
        fade: 0,
        recordKey: "",
        tierPriority: 0,
        distanceSq: 0,
    };
    private readonly _islandObstacleCandidatePool: CloudFieldIslandObstacleCandidate[] =
        Array.from({ length: 8 }, () => ({
            centerX: 0,
            centerZ: 0,
            radiusX: 0,
            radiusZ: 0,
            axisX: 1,
            axisZ: 0,
            fade: 0,
            recordKey: "",
            tierPriority: 0,
            distanceSq: 0,
        }));
    private readonly _stateSyncInput: CloudFieldStateSyncInput = {
        config: null as unknown as CloudFieldStateSyncInput["config"],
        time: 0,
        centerField: this._windowCenter,
        worldSize: 1,
        windDirection: this._stateWindDirection,
        windSpeed: 0,
        windOffset: null,
        frequency: 0.032,
        coverage: 0.38,
        openSky: 0.58,
        seed: 7,
        islandObstacleSourceActive: false,
    };
    private readonly _cameraForwardWorld = new Vector3(0, 0, -1);
    private readonly _cameraForwardField = new Vector2(0, -1);
    private readonly _verticalBounds: CloudFieldVerticalBounds = {
        bottom: 0,
        top: 0,
        center: 0,
        halfHeight: 0,
    };
    private readonly _skyTimeEvaluation: CloudFieldSkyTimeEvaluation = {
        hour: 12,
        sun_elevation: 16,
        sun_azimuth: 122,
        sun_x: 0,
        sun_y: 1,
        sun_z: 0,
        day_factor: 1,
        twilight_factor: 0,
        night_factor: 0,
    };
    private _cameraHalfFov = Math.PI / 6;
    private _cloudsEnabled = true;
    private _debugMapRect = {
        x: 12,
        bottom: 76,
        size: 184,
        visible: true,
        centerFieldX: Number.NaN,
        centerFieldZ: Number.NaN,
        worldSize: 0,
    };

    constructor() {
        super();
        this.needsSwap = true;
        this.enabled = false;

        this._cloudTarget = new WebGLRenderTarget(1, 1, {
            minFilter: LinearFilter,
            magFilter: LinearFilter,
            format: RGBAFormat,
            depthBuffer: false,
            stencilBuffer: false,
        });
        this._noiseTexture = loadCloudNoiseTexture(CLOUD_SOURCE_NOISE_URL);
        this._ditherTexture = loadCloudNoiseTexture(CLOUD_SOURCE_DITHER_URL, true);

        this._marchMaterial = new ShaderMaterial({
            uniforms: {
                uDepth: { value: null },
                uNoiseTex: { value: this._noiseTexture },
                uDitherTex: { value: this._ditherTexture },
                uResolution: { value: new Vector2(1, 1) },
                uInvProj: { value: new Matrix4() },
                uCamWorld: { value: new Matrix4() },
                uCamPos: { value: new Vector3() },
                uIsOrtho: { value: 0 },
                uFieldOffset: { value: new Vector2() },
                uWindowCenter: { value: new Vector2() },
                uChunkSize: { value: 1 },
                uWindowChunks: { value: 9 },
                uCenterChunks: { value: 3 },
                uEdgeFadeChunks: { value: 2.5 },
                uTime: { value: 0 },
                uMode: { value: 0 },
                uBottom: { value: 0 },
                uTop: { value: 1 },
                uHeightSoftness: { value: 0.42 },
                uSteps: { value: 150 },
                uQuality: { value: 1 },
                uFrequency: { value: 0.02 },
                uCoverage: { value: 0.38 },
                uOpenSky: { value: 0.54 },
                uSoftness: { value: 0.2 },
                uWarp: { value: 0.8 },
                uDetail: { value: 0.6 },
                uDensityModel: { value: 0 },
                uLodChunks: { value: 24 },
                uWind: { value: 0.25 },
                uWindOffset: { value: new Vector2() },
                uUseWindOffset: { value: 0 },
                uOpacity: { value: 1 },
                uLightK: { value: 1.6 },
                uShadowK: { value: 0.45 },
                uFog: { value: 0.35 },
                uFar: { value: 90 },
                uDepthBias: { value: 0.05 },
                uDitherStrength: { value: 0.35 },
                uDebugView: { value: 0 },
                // Stable shader игнорирует эти uniforms. State Field material
                // разделяет тот же uniform-object и создаётся лениво.
                uStateTexture: { value: null },
                uStateCenter: { value: new Vector2() },
                uStateWorldSize: { value: 1 },
                uStateEdgeFeather: { value: 4 / 256 },
                uStateDebugView: { value: 0 },
                uMood: { value: 0.58 },
                uExposure: { value: 1 },
                uWindDir: { value: new Vector2(0.8387, -0.5446) },
                uRefMouse: { value: new Vector2(0, 0.58) },
                uRefTime: { value: 0 },
                uFogColor: { value: new Color("#8fb0d8") },
                uSunDir: { value: new Vector3(-0.45, 0.28, 0.72).normalize() },
                uSunGlow: { value: 1 },
                uSunFlare: { value: 0.85 },
                uSkyNightMix: { value: 0 },
                uColorResponse: { value: 0 },
                uVolumeAppearanceEnabled: { value: 0 },
                uVolumeNightMix: { value: 0 },
                uVolumeUndersideLift: { value: 0.3 },
                uVolumeUndersideDensity: { value: 0.82 },
                uTexture_height: { value: null },
                uTexture_size: { value: 0 },
                uTexture_px: { value: 0 },
                uTexture_offset: { value: new Vector2() },
                uTexture_ring_offset: { value: new Vector2() },
                uTexture_window_chunks: { value: 1 },
                uTexture_chunk_resolution: { value: 1 },
                uDpos: { value: new Vector3() },
                amplitude: { value: 0 },
                frequency: { value: 0 },
                ...createWorldFieldAnalyticHeightUniforms(),
                uGroundHeightMaskEnabled: { value: 0 },
                uGroundHeightMaskMode: { value: 1 },
                uGroundHeightMaskMin: { value: -0.1 },
                uGroundHeightMaskMax: { value: 0.1 },
                uGroundHeightMaskInvert: { value: 0 },
                uGroundHeightMaskStrength: { value: 1 },
                uGroundHeightMaskCutoff: { value: 0.5 },
                uGroundHeightMaskSoftness: { value: 0.08 },
                uIslandEnabled: { value: 0 },
                uIslandMode: { value: 0 },
                uIslandShapeVariant: { value: 0 },
                uIslandDepth: { value: 8 },
                uIslandSurfaceGap: { value: 0.2 },
                uIslandHaze: { value: 0.1 },
                uIslandDensity: { value: 0.8 },
                uIslandEdgeSoftness: { value: 0.2 },
                uIslandDetail: { value: 0.65 },
                uIslandUndersideTaper: { value: 0.72 },
                uIslandSurfaceMin: { value: 0 },
                uIslandSurfaceMax: { value: 0 },
                uSunScreen: { value: new Vector2(999, 999) },
                uSunVisible: { value: 0 },
                uColorLow: { value: new Color() },
                uColorMid: { value: new Color() },
                uColorHigh: { value: new Color() },
                uVolumeDayLow: { value: new Color("#526baf") },
                uVolumeDayMid: { value: new Color("#eef5ff") },
                uVolumeDayHigh: { value: new Color("#ffc77e") },
                uVolumeNightLow: { value: new Color("#25395f") },
                uVolumeNightMid: { value: new Color("#6f8fbd") },
                uVolumeNightHigh: { value: new Color("#c4d8f2") },
                uCompositeLayerDepth: { value: null },
                uCompositeLayerTexelSize: { value: new Vector2(1, 1) },
                uCompositeLayerDepthDilate: { value: 1 },
                uCompositeLayerDepthBias: { value: 0 },
            },
            vertexShader: MARCH_VERTEX,
            fragmentShader: MARCH_FRAGMENT,
            blending: NoBlending,
            depthTest: false,
            depthWrite: false,
        });
        this._marchMaterial.name = "CloudScreenPass:StableMarch";

        this._compositeMaterial = new ShaderMaterial({
            uniforms: {
                tScene: { value: null },
                tCloud: { value: null },
                tCloudFront: { value: null },
                tDepth: { value: null },
                tState: { value: null },
                tCompositeLayerColor: { value: null },
                tCompositeLayerDepth: { value: null },
                uCloudTexelSize: { value: new Vector2(1, 1) },
                uCompositeLayerTexelSize: { value: new Vector2(1, 1) },
                uHasCloud: { value: 0 },
                uHasDepth: { value: 0 },
                uHasState: { value: 0 },
                uHasCompositeLayer: { value: 0 },
                uCompositeLayerOcclusionStrength: { value: 1 },
                uCompositeLayerDepthDilate: { value: 0 },
                uCompositeLayerDepthBias: { value: 0 },
                uDebugView: { value: 0 },
                uMapEnabled: { value: 0 },
                uMapSizePx: { value: 184 },
                uMapOriginPx: { value: new Vector2(12, 76) },
                uOutputResolution: { value: new Vector2(1, 1) },
                uStateWorldSize: { value: 1 },
                uMapStateUvCenter: { value: new Vector2(0.5, 0.5) },
                uMapStateUvScale: { value: 1 },
                uCameraStateUv: { value: new Vector2(0.5, 0.5) },
                uHeroStateUv: { value: new Vector2(0.5, 0.5) },
                uCameraForwardField: { value: new Vector2(0, -1) },
                uHeroMotionField: { value: new Vector2() },
                uMapWindDirection: { value: new Vector2(1, 0) },
                uCameraHalfFov: { value: Math.PI / 6 },
                uMapFar: { value: 120 },
                uSkyEnabled: { value: 0 },
                uSkyBackgroundEnabled: { value: 0 },
                uSkyNightBackgroundEnabled: { value: 1 },
                uSkyBackgroundMix: { value: 0 },
                uSkyPreserveSceneEmission: { value: 0 },
                uSceneBaseColor: { value: new Color("#8fb0d8") },
                uSkyTime: { value: 0 },
                uSkyInvProj: { value: new Matrix4() },
                uSkyCamWorld: { value: new Matrix4() },
                uSkyIsOrtho: { value: 0 },
                uSkyDayFactor: { value: 1 },
                uSkyTwilightFactor: { value: 0 },
                uSkyNightFactor: { value: 0 },
                uSkyDayZenith: { value: new Color("#4778bd") },
                uSkyDayHorizon: { value: new Color("#c7d7ef") },
                uSkySunsetColor: { value: new Color("#f58a68") },
                uSkySunsetStrength: { value: 0.24 },
                uSkyNightZenith: { value: new Color("#030817") },
                uSkyNightHorizon: { value: new Color("#132442") },
                uSkyStarsEnabled: { value: 0 },
                uSkyStarsIntensity: { value: 0.85 },
                uSkyStarsDensity: { value: 0.45 },
                uSkyStarsTwinkle: { value: 0.28 },
                uSkyStarsScale: { value: 0.7 },
                uSkySunDir: { value: new Vector3(-0.45, 0.28, 0.72).normalize() },
                uSkySunEnabled: { value: 0 },
                uSkySunIntensity: { value: 1 },
                uSkySunSize: { value: 1 },
                uSkySunGlow: { value: 0.42 },
                uSkySunDayColor: { value: new Color("#fff1c4") },
                uSkySunTwilightColor: { value: new Color("#f58a68") },
                uSkyAuroraEnabled: { value: 0 },
                uSkyAuroraIntensity: { value: 0.85 },
                uSkyAuroraSpeed: { value: 0.06 },
                uSkyAuroraScale: { value: 1 },
                uSkyAuroraSteps: { value: 2 },
                uSkyAuroraColorA: { value: new Color("#48f0a5") },
                uSkyAuroraColorB: { value: new Color("#735cff") },
            },
            vertexShader: COMPOSITE_VERTEX,
            fragmentShader: COMPOSITE_FRAGMENT,
            extensions: { fragDepth: true } as any,
            blending: NoBlending,
            depthTest: true,
            depthFunc: AlwaysDepth,
            depthWrite: true,
        });
        this._compositeMaterial.name = "CloudScreenPass:CompositeAndDebugMap";

        this._marchQuad = new FullScreenQuad(this._marchMaterial);
        this._compositeQuad = new FullScreenQuad(this._compositeMaterial);
    }

    setSkyBoxEmissionComposition(enabled: boolean) {
        this.externalStarsActive = enabled;
        this._compositeMaterial.uniforms.uSkyPreserveSceneEmission.value = enabled ? 1 : 0;
    }

    setIslandDepthCapSafe(safe: boolean) {
        this.islandDepthCapSafe = safe === true;
    }

    setCloudCompositeLayerProvider(provider: CloudCompositeLayerProvider | null) {
        this._cloudCompositeLayerProvider = provider;
        if (provider) return;
        this.compositeLayerActive = false;
        this.compositeLayerMemoryMiB = 0;
        this._clearCompositeLayerUniforms();
        this._ensureCloudTargetCount(1);
    }

    setSize(width: number, height: number) {
        this._baseWidth = Math.max(1, Math.floor(width));
        this._baseHeight = Math.max(1, Math.floor(height));
        this._applyCloudTargetSize();
    }

    // Камера кадра: матрицы для реконструкции world ray из пикселя.
    syncCamera(camera: Camera) {
        this._lastCamera = camera;
        camera.updateMatrixWorld();
        this._cameraWorldInverse.copy(camera.matrixWorld).invert();
        const u = this._marchMaterial.uniforms;
        (u.uInvProj.value as Matrix4).copy((camera as any).projectionMatrixInverse);
        (u.uCamWorld.value as Matrix4).copy(camera.matrixWorld);
        (u.uCamPos.value as Vector3).setFromMatrixPosition(camera.matrixWorld);
        u.uIsOrtho.value = camera.type === "OrthographicCamera" ? 1 : 0;
        const compositeUniforms = this._compositeMaterial.uniforms;
        (compositeUniforms.uSkyInvProj.value as Matrix4).copy((camera as any).projectionMatrixInverse);
        (compositeUniforms.uSkyCamWorld.value as Matrix4).copy(camera.matrixWorld);
        compositeUniforms.uSkyIsOrtho.value = camera.type === "OrthographicCamera" ? 1 : 0;
        camera.getWorldDirection(this._cameraForwardWorld);
        this._cameraForwardField.set(this._cameraForwardWorld.x, this._cameraForwardWorld.z);
        if (this._cameraForwardField.lengthSq() < 0.000001) {
            this._cameraForwardField.set(0, -1);
        } else {
            this._cameraForwardField.normalize();
        }
        const perspective = camera as any;
        const verticalFov = Number.isFinite(Number(perspective.fov))
            ? Number(perspective.fov) * Math.PI / 180
            : Math.PI / 3;
        const aspect = Math.max(0.01, Number(perspective.aspect) || this._baseWidth / Math.max(1, this._baseHeight));
        this._cameraHalfFov = Math.atan(Math.tan(verticalFov * 0.5) * aspect);
    }

    setDebugMapRect(rect: {
        x: number;
        bottom: number;
        size: number;
        visible?: boolean;
        centerFieldX?: number;
        centerFieldZ?: number;
        worldSize?: number;
    } | null) {
        if (!rect) {
            this._debugMapRect.visible = false;
            return;
        }
        this._debugMapRect.x = rect.x;
        this._debugMapRect.bottom = rect.bottom;
        this._debugMapRect.size = rect.size;
        this._debugMapRect.visible = rect.visible !== false;
        this._debugMapRect.centerFieldX = Number(rect.centerFieldX);
        this._debugMapRect.centerFieldZ = Number(rect.centerFieldZ);
        this._debugMapRect.worldSize = Math.max(0, Number(rect.worldSize) || 0);
    }

    // Художественные uniforms + привязка к field-space; вызывается CloudField-ом каждый кадр.
    syncFromField(
        config: CloudFieldConfig,
        worldField: CloudFieldWorldContext,
        time: number,
        fogColor: string,
        fieldShift: Vector3,
        heroWorldPosition: Vector3 | null = null,
        windOverride: CloudScreenWindOverride | null = null,
        islandField: IslandField | null = null,
    ) {
        this.activeScale = config.screen_scale;
        this.activeSteps = config.screen_steps;
        this.activeMode = config.screen_mode;
        this.enabled = config.enabled && config.screen_enabled;
        this._cloudsEnabled = config.screen_clouds_enabled;
        const u = this._marchMaterial.uniforms;
        const volumeAppearance = config.volume_appearance;
        const islandClouds = config.island_clouds;
        const volumeAppearanceExperimental = this.enabled
            && config.screen_mode === "source_world"
            && volumeAppearance.experimental_enabled;
        this.islandRequested = volumeAppearanceExperimental
            && this._cloudsEnabled
            && islandClouds.experimental_enabled
            && islandClouds.mode !== "upper_only";
        if (this._worldField && this._worldField !== worldField) {
            this._worldField.setSurfaceTextureDemand("cloud_field_islands", false);
        }
        this._worldField = worldField;
        const heightSourceEnabled = worldField.chunkConfig.enabled;
        const heightSourceWindowReady = heightSourceEnabled
            && worldField.activeChunks.size > 0;
        worldField.setSurfaceTextureDemand(
            "cloud_field_islands",
            this.islandRequested && heightSourceEnabled,
        );
        this.islandMaskAvailable = heightSourceWindowReady
            && (islandClouds.distribution_source !== "world_height_mask"
                || worldField.isGroundHeightMaskEnabled());
        // Morph visibility/material only affects visual depth occlusion. The
        // production height source is independently owned by WorldField.
        this.islandAvailable = this.islandMaskAvailable;
        this.islandActive = this.islandRequested && this.islandAvailable;
        // A requested but unavailable Island still needs the Island-aware
        // shader so Island-only resolves to an explicit empty layer instead of
        // silently falling back to the stable upper slab.
        const experimentalVolumeVariant = volumeAppearanceExperimental || this.islandRequested;
        if (this._volumeAppearanceActive && !experimentalVolumeVariant) {
            this._disposeVolumeAppearanceMarchResources();
        }
        this._volumeAppearanceActive = experimentalVolumeVariant;
        u.uVolumeAppearanceEnabled.value = experimentalVolumeVariant ? 1 : 0;
        u.uIslandEnabled.value = this.islandActive ? 1 : 0;
        const chunkSize = Math.max(0.25, Number(worldField.chunkConfig.chunkSize) || 1);
        const cameraPos = u.uCamPos.value as Vector3;
        worldField.worldToFieldXZ(cameraPos.x, cameraPos.z, this._windowCenter);
        this._stateFieldActive = this.enabled
            && config.screen_mode === "source_world"
            && config.state_field.enabled;
        if (!this._stateFieldActive) {
            this._disposeStateFieldResources();
        }
        if (!this.enabled) {
            this.depthOk = false;
            this.cloudMs = 0;
            this.cloudStarsActive = false;
            this._lastSyncTime = null;
            this._disposeStateFieldResources();
            u.uTexture_height.value = null;
            this._skipCloudMarch = false;
            this.cloudMarchCulled = false;
            return;
        }

        if (this._scale !== config.screen_scale) {
            this._scale = config.screen_scale;
            this._applyCloudTargetSize();
        }

        // Stable OFF does not bind the height texture. Island owns only mask
        // shaping; the source texture itself remains the shared WorldField data.
        if (this.islandActive) {
            worldField.bindMaterialUniforms(this._marchMaterial);
            if (islandClouds.distribution_source === "cloud_height") {
                u.uGroundHeightMaskEnabled.value = 1;
                u.uGroundHeightMaskMode.value = 1;
                u.uGroundHeightMaskMin.value = islandClouds.height_min;
                u.uGroundHeightMaskMax.value = islandClouds.height_max;
                u.uGroundHeightMaskInvert.value = islandClouds.height_invert ? 1 : 0;
                u.uGroundHeightMaskStrength.value = 1;
                u.uGroundHeightMaskCutoff.value = islandClouds.height_cutoff;
                u.uGroundHeightMaskSoftness.value = islandClouds.height_softness;
            } else if (islandClouds.distribution_source === "full_surface") {
                u.uGroundHeightMaskEnabled.value = 0;
            }
        } else {
            u.uTexture_height.value = null;
            u.uGroundHeightMaskEnabled.value = 0;
        }
        // field = world - origin - shift: паттерн прибит к field-space и едет вместе с миром.
        (u.uFieldOffset.value as Vector2).set(
            worldField.origin.x + fieldShift.x,
            worldField.origin.z + fieldShift.z,
        );
        (u.uWindowCenter.value as Vector2).copy(this._windowCenter);
        u.uChunkSize.value = chunkSize;
        u.uWindowChunks.value = config.chunk_window;
        u.uCenterChunks.value = config.center_chunk_window;
        u.uEdgeFadeChunks.value = config.edge_fade_chunks;
        u.uTime.value = time;
        const refDelta = this._lastSyncTime === null ? 0 : Math.max(0, time - this._lastSyncTime);
        this._lastSyncTime = time;
        if (!config.ref_pause) {
            this._refTime += refDelta * config.ref_time_scale;
        }
        u.uRefTime.value = this._refTime;
        (u.uRefMouse.value as Vector2).set(config.ref_mouse_x, config.ref_mouse_y);
        u.uMode.value = config.screen_mode === "source_reference" ? 4 : 5;
        // The cloud volume is world-anchored. Following camera.y made the slab
        // run away from the Hero, so entering a cloud was mathematically
        // impossible. clearance=0 restores the original terrain overlap/haze;
        // a positive value is an explicit elevated-layer mode.
        const verticalBounds = resolveCloudFieldVerticalBounds(
            config,
            worldField.origin.y,
            worldField.amplitude,
            this._verticalBounds,
        );
        u.uBottom.value = verticalBounds.bottom;
        u.uTop.value = verticalBounds.top;
        u.uHeightSoftness.value = config.screen_height_softness;
        u.uSteps.value = config.screen_steps;
        u.uQuality.value = config.screen_quality === "low" ? 0 : config.screen_quality === "high" ? 2 : 1;
        u.uFrequency.value = Math.max(0.0001, config.frequency);
        u.uCoverage.value = config.coverage;
        u.uOpenSky.value = config.screen_open_sky;
        u.uSoftness.value = config.softness;
        u.uWarp.value = config.screen_warp;
        u.uDetail.value = config.screen_detail;
        u.uDensityModel.value = config.screen_density_model === "signed_lod" ? 1 : 0;
        u.uLodChunks.value = config.screen_lod_chunks;
        const windSpeed = Math.max(0, Number(windOverride?.speed ?? config.screen_wind) || 0);
        const windDirectionToDeg = Number.isFinite(windOverride?.directionToDeg)
            ? Number(windOverride?.directionToDeg)
            : config.screen_wind_dir;
        u.uWind.value = windSpeed;
        if (windOverride?.offset) {
            (u.uWindOffset.value as Vector2).copy(windOverride.offset);
            u.uUseWindOffset.value = 1;
        } else {
            (u.uWindOffset.value as Vector2).set(0, 0);
            u.uUseWindOffset.value = 0;
        }
        u.uOpacity.value = config.screen_opacity;
        u.uLightK.value = config.screen_light;
        u.uShadowK.value = config.screen_shadow;
        u.uFog.value = config.screen_fog;
        u.uFar.value = Math.max(chunkSize * 2, config.screen_far_chunks * chunkSize);
        u.uDepthBias.value = config.screen_depth_bias;
        u.uDitherStrength.value = config.screen_dither_strength;
        u.uMood.value = config.screen_mood;
        u.uExposure.value = config.screen_exposure;
        const windRad = (windDirectionToDeg * Math.PI) / 180;
        this._stateWindDirection.set(Math.cos(windRad), Math.sin(windRad));
        (u.uWindDir.value as Vector2).copy(this._stateWindDirection);
        const skyTime = evaluateCloudFieldSkyTime(
            config.sky_time,
            config.screen_sun_elevation,
            config.screen_sun_azimuth,
            this._skyTimeEvaluation,
        );
        const sunDir = u.uSunDir.value as Vector3;
        sunDir.set(skyTime.sun_x, skyTime.sun_y, skyTime.sun_z).normalize();
        const camera = this._lastCamera;
        const sunScreen = u.uSunScreen.value as Vector2;
        let sunInCamera = false;
        if (camera) {
            this._sunProjectedPoint.copy(u.uCamPos.value as Vector3).add(sunDir).project(camera);
            const aspect = this._baseHeight > 0 ? this._baseWidth / this._baseHeight : 1;
            sunScreen.set(this._sunProjectedPoint.x * 0.5 * aspect, this._sunProjectedPoint.y * 0.5);
            this._sunViewDir.copy(sunDir).transformDirection(this._cameraWorldInverse);
            const inFront = this._sunViewDir.z < -0.001;
            const inExtendedViewport = camera.type === "OrthographicCamera"
                || (Math.abs(this._sunProjectedPoint.x) < 1.45 && Math.abs(this._sunProjectedPoint.y) < 1.45);
            sunInCamera = inFront && inExtendedViewport;
            u.uSunVisible.value = sunInCamera ? 1 : 0;
        } else {
            sunScreen.set(999, 999);
            u.uSunVisible.value = 0;
        }
        const compositeUniforms = this._compositeMaterial.uniforms;
        compositeUniforms.uMapEnabled.value = this._stateFieldActive
            && config.state_field.debug_map_enabled
            && this._debugMapRect.visible ? 1 : 0;
        compositeUniforms.uMapSizePx.value = this._debugMapRect.size || config.state_field.debug_map_size;
        (compositeUniforms.uMapOriginPx.value as Vector2).set(
            this._debugMapRect.x,
            this._debugMapRect.bottom,
        );
        (compositeUniforms.uCameraForwardField.value as Vector2).copy(this._cameraForwardField);
        (compositeUniforms.uMapWindDirection.value as Vector2).copy(this._stateWindDirection);
        compositeUniforms.uCameraHalfFov.value = this._cameraHalfFov;
        compositeUniforms.uMapFar.value = Math.max(chunkSize * 2, config.screen_far_chunks * chunkSize);
        const skyExperimental = config.screen_mode === "source_world"
            && config.sky.experimental_enabled;
        const nightMix = config.sky.transition_mode === "manual"
            ? config.sky.day_night_mix
            : skyTime.night_factor;
        const twilightMix = config.sky.transition_mode === "manual"
            ? 1 - Math.abs(nightMix * 2 - 1)
            : skyTime.twilight_factor;
        u.uSkyNightMix.value = skyExperimental ? nightMix : 0;
        (u.uVolumeDayLow.value as Color).set(config.appearance.day.shadow);
        (u.uVolumeDayMid.value as Color).set(config.appearance.day.body);
        (u.uVolumeDayHigh.value as Color).set(config.appearance.day.light);
        (u.uVolumeNightLow.value as Color).set(config.appearance.night.shadow);
        (u.uVolumeNightMid.value as Color).set(config.appearance.night.body);
        (u.uVolumeNightHigh.value as Color).set(config.appearance.night.light);
        if (experimentalVolumeVariant) {
            u.uVolumeNightMix.value = skyExperimental ? nightMix : 0;
            u.uVolumeUndersideLift.value = volumeAppearance.underside_lift;
            u.uVolumeUndersideDensity.value = volumeAppearance.underside_density;
        }
        u.uIslandDepth.value = islandClouds.depth;
        u.uIslandSurfaceGap.value = islandClouds.surface_gap;
        u.uIslandHaze.value = islandClouds.haze;
        u.uIslandDensity.value = islandClouds.density;
        u.uIslandEdgeSoftness.value = islandClouds.edge_softness;
        u.uIslandDetail.value = islandClouds.detail;
        u.uIslandShapeVariant.value = islandClouds.shape_variant === "tapered_v2" ? 1 : 0;
        u.uIslandUndersideTaper.value = islandClouds.underside_taper;
        const surfaceFallback = worldField.origin.y;
        const surfaceMin = Number(worldField.chunkDebug.surfaceMin);
        const surfaceMax = Number(worldField.chunkDebug.surfaceMax);
        u.uIslandSurfaceMin.value = Number.isFinite(surfaceMin) ? surfaceMin : surfaceFallback;
        u.uIslandSurfaceMax.value = Number.isFinite(surfaceMax) ? surfaceMax : surfaceFallback;
        this._syncCameraVolumeDemand(
            config,
            worldField,
            time,
            cameraPos,
            verticalBounds,
            chunkSize,
            Number(u.uIslandSurfaceMin.value),
            Number(u.uIslandSurfaceMax.value),
            volumeAppearanceExperimental,
        );
        u.uColorResponse.value = config.appearance.color_response === "true_palette" ? 1 : 0;
        if (experimentalVolumeVariant) {
            u.uLightK.value = config.screen_light;
            u.uExposure.value = config.screen_exposure;
        } else {
            u.uLightK.value = config.screen_light * (skyExperimental ? 1 - nightMix * 0.72 : 1);
            u.uExposure.value = config.screen_exposure * (skyExperimental ? 1 - nightMix * 0.45 : 1);
        }
        compositeUniforms.uSkyEnabled.value = skyExperimental ? 1 : 0;
        compositeUniforms.uSkyBackgroundEnabled.value = skyExperimental && config.sky.enabled ? 1 : 0;
        compositeUniforms.uSkyNightBackgroundEnabled.value = config.sky.night_background_enabled ? 1 : 0;
        compositeUniforms.uSkyBackgroundMix.value = config.sky.background_mix;
        compositeUniforms.uSkyTime.value = time;
        compositeUniforms.uSkyDayFactor.value = 1 - nightMix;
        compositeUniforms.uSkyTwilightFactor.value = twilightMix;
        compositeUniforms.uSkyNightFactor.value = nightMix;
        (compositeUniforms.uSkyDayZenith.value as Color).set(config.sky.day_zenith);
        (compositeUniforms.uSkyDayHorizon.value as Color).set(config.sky.day_horizon);
        (compositeUniforms.uSkySunsetColor.value as Color).set(config.sky.sunset_color);
        compositeUniforms.uSkySunsetStrength.value = config.sky.sunset_strength;
        (compositeUniforms.uSkyNightZenith.value as Color).set(config.sky.night_zenith);
        (compositeUniforms.uSkyNightHorizon.value as Color).set(config.sky.night_horizon);
        this.cloudStarsActive = skyExperimental
            && config.sky.stars_enabled
            && nightMix > 0.001
            && !this.externalStarsActive;
        compositeUniforms.uSkyStarsEnabled.value = this.cloudStarsActive ? 1 : 0;
        compositeUniforms.uSkyStarsIntensity.value = config.sky.stars_intensity;
        compositeUniforms.uSkyStarsDensity.value = config.sky.stars_density;
        compositeUniforms.uSkyStarsTwinkle.value = config.sky.stars_twinkle;
        compositeUniforms.uSkyStarsScale.value = config.sky.stars_scale;
        (compositeUniforms.uSkySunDir.value as Vector3).copy(sunDir);
        compositeUniforms.uSkySunEnabled.value = skyExperimental
            && config.sky.sun_enabled
            && skyTime.sun_y > -0.065
            && nightMix < 0.999
            && sunInCamera ? 1 : 0;
        compositeUniforms.uSkySunIntensity.value = config.sky.sun_intensity;
        compositeUniforms.uSkySunSize.value = config.sky.sun_size;
        compositeUniforms.uSkySunGlow.value = config.sky.sun_glow;
        (compositeUniforms.uSkySunDayColor.value as Color).set(config.appearance.sun_day_color);
        (compositeUniforms.uSkySunTwilightColor.value as Color).set(config.appearance.sun_twilight_color);
        compositeUniforms.uSkyAuroraEnabled.value = skyExperimental
            && config.sky.aurora_enabled
            && nightMix > 0.001 ? 1 : 0;
        compositeUniforms.uSkyAuroraIntensity.value = config.sky.aurora_intensity;
        compositeUniforms.uSkyAuroraSpeed.value = config.sky.aurora_speed;
        compositeUniforms.uSkyAuroraScale.value = config.sky.aurora_scale;
        compositeUniforms.uSkyAuroraSteps.value = config.sky.aurora_quality === "low"
            ? 1
            : config.sky.aurora_quality === "high"
                ? 3
                : 2;
        (compositeUniforms.uSkyAuroraColorA.value as Color).set(config.sky.aurora_color_a);
        (compositeUniforms.uSkyAuroraColorB.value as Color).set(config.sky.aurora_color_b);
        if (this._stateFieldActive) {
            const stateField = this._ensureStateField();
            if (heroWorldPosition) {
                worldField.worldToFieldPosition(heroWorldPosition, this._stateHeroField);
                if (this._hasPreviousStateHero) {
                    this._stateHeroMotion.subVectors(this._stateHeroField, this._previousStateHeroField);
                    if (this._stateHeroMotion.lengthSq() > 0.000004) {
                        this._stateHeroMotion.normalize();
                    } else {
                        this._stateHeroMotion.set(0, 0);
                    }
                } else {
                    this._stateHeroMotion.set(0, 0);
                    this._hasPreviousStateHero = true;
                }
                this._previousStateHeroField.copy(this._stateHeroField);
            } else {
                this._stateHeroField.copy(this._windowCenter);
                this._stateHeroMotion.set(0, 0);
                this._hasPreviousStateHero = false;
            }
            // Storage следует за активной render-камерой. Hero используется только
            // как дешёвый marker debug-map и никак не меняет cloud density.
            const stateCenter = this._windowCenter;
            const marchFar = Math.max(chunkSize * 2, config.screen_far_chunks * chunkSize);
            const stateGuard = Math.max(chunkSize * 2, marchFar * 0.12);
            const stateWorldSize = Math.max(chunkSize * 3, (marchFar + stateGuard) * 2);
            const stateSyncInput = this._stateSyncInput;
            stateSyncInput.config = config.state_field;
            stateSyncInput.time = time;
            stateSyncInput.centerField = stateCenter;
            stateSyncInput.worldSize = stateWorldSize;
            stateSyncInput.windDirection = this._stateWindDirection;
            stateSyncInput.windSpeed = windSpeed;
            stateSyncInput.windOffset = windOverride?.offset ?? null;
            stateSyncInput.frequency = config.frequency;
            stateSyncInput.coverage = config.coverage;
            stateSyncInput.openSky = config.screen_open_sky;
            stateSyncInput.seed = config.seed;
            stateSyncInput.islandObstacleSourceActive =
                config.state_field.island_obstacles_enabled
                && config.state_field.island_obstacle_strength > 0
                && islandField?.config.enabled === true;
            stateSyncInput.obstacles = this._collectStateIslandObstacles(
                islandField,
                stateCenter,
                stateWorldSize,
                config,
            );
            stateField.sync(stateSyncInput);
            (u.uStateCenter.value as Vector2).copy(stateCenter);
            u.uStateWorldSize.value = stateWorldSize;
            u.uStateEdgeFeather.value = 4 / Math.max(1, config.state_field.resolution);
            u.uStateDebugView.value = config.state_field.debug_view === "coverage"
                ? 1
                : config.state_field.debug_view === "cloud_type"
                    ? 2
                    : config.state_field.debug_view === "obstacles"
                        ? 3
                    : 0;
            const mapCenterX = Number.isFinite(this._debugMapRect.centerFieldX)
                ? this._debugMapRect.centerFieldX
                : stateCenter.x;
            const mapCenterZ = Number.isFinite(this._debugMapRect.centerFieldZ)
                ? this._debugMapRect.centerFieldZ
                : stateCenter.y;
            const mapWorldSize = this._debugMapRect.worldSize > 0
                ? this._debugMapRect.worldSize
                : stateWorldSize;
            compositeUniforms.uStateWorldSize.value = mapWorldSize;
            (compositeUniforms.uMapStateUvCenter.value as Vector2).set(
                (mapCenterX - stateCenter.x) / stateWorldSize + 0.5,
                (mapCenterZ - stateCenter.y) / stateWorldSize + 0.5,
            );
            compositeUniforms.uMapStateUvScale.value = mapWorldSize / stateWorldSize;
            (compositeUniforms.uCameraStateUv.value as Vector2).set(
                (stateCenter.x - mapCenterX) / mapWorldSize + 0.5,
                (stateCenter.y - mapCenterZ) / mapWorldSize + 0.5,
            );
            (compositeUniforms.uHeroStateUv.value as Vector2).set(
                (this._stateHeroField.x - mapCenterX) / mapWorldSize + 0.5,
                (this._stateHeroField.y - mapCenterZ) / mapWorldSize + 0.5,
            );
            (compositeUniforms.uHeroMotionField.value as Vector2).copy(this._stateHeroMotion);
            this.stateEnabled = true;
            this.stateWorldSize = stateWorldSize;
            this.stateObstacleCount = stateSyncInput.obstacles.length;
        } else {
            this._hasPreviousStateHero = false;
            this._stateHeroMotion.set(0, 0);
            this.stateObstacleCount = 0;
        }
        const sunDayK = skyExperimental ? 1 - nightMix : 1;
        u.uSunGlow.value = config.screen_sun_glow * sunDayK;
        u.uSunFlare.value = config.screen_sun_flare * sunDayK;
        u.uDebugView.value = config.screen_debug_view === "cloud_only"
            ? 1
            : config.screen_debug_view === "depth"
                ? 2
                : config.screen_debug_view === "density"
                    ? 3
                    : 0;
        (u.uFogColor.value as Color).set(fogColor);
        (compositeUniforms.uSceneBaseColor.value as Color).set(fogColor);
        const stableNightMix = skyExperimental ? nightMix : 0;
        (u.uColorLow.value as Color)
            .set(config.appearance.day.shadow)
            .lerp(u.uVolumeNightLow.value as Color, stableNightMix);
        (u.uColorMid.value as Color)
            .set(config.appearance.day.body)
            .lerp(u.uVolumeNightMid.value as Color, stableNightMix);
        (u.uColorHigh.value as Color)
            .set(config.appearance.day.light)
            .lerp(u.uVolumeNightHigh.value as Color, stableNightMix);
        this._compositeMaterial.uniforms.uDebugView.value = u.uDebugView.value;
    }

    private _syncCameraVolumeDemand(
        config: CloudFieldConfig,
        worldField: CloudFieldWorldContext,
        time: number,
        cameraPos: Vector3,
        verticalBounds: CloudFieldVerticalBounds,
        chunkSize: number,
        surfaceMin: number,
        surfaceMax: number,
        experimental: boolean,
    ) {
        const u = this._marchMaterial.uniforms;
        if (!experimental || !this._cloudsEnabled) {
            this._cameraDemandBounds.upper = null;
            this._cameraDemandBounds.island = null;
            this._cameraDemand.syncBounds(this._cameraDemandBounds);
            this.upperCameraVisible = this.enabled && this._cloudsEnabled;
            this.islandCameraVisible = false;
            this._skipCloudMarch = false;
            this.cloudMarchCulled = false;
            u.uIslandMode.value = 0;
            u.uIslandEnabled.value = 0;
            return;
        }

        // Island's own safety gate is also its fallback switch. Turning the
        // experiment OFF must restore Upper even if the saved mode was
        // `island_only`; an enabled but unavailable Island-only request stays
        // explicitly empty so the diagnostics remain truthful.
        const wantsUpper = shouldRenderCloudFieldUpperLayer(
            config.island_clouds.experimental_enabled,
            config.island_clouds.mode,
        );
        const wantsIsland = this.islandActive && config.island_clouds.mode !== "upper_only";
        const marchFar = Math.max(chunkSize * 2, config.screen_far_chunks * chunkSize);
        const upperHalfXZ = Math.max(
            chunkSize,
            Math.min(marchFar, config.chunk_window * chunkSize * 0.5),
        );
        const upperSoft = Math.max(0.05, verticalBounds.top - verticalBounds.bottom)
            * (0.08 + (0.48 - 0.08) * Math.min(1, Math.max(0, config.screen_height_softness)));
        const upper = this._upperCameraDemandBounds;
        upper.minX = cameraPos.x - upperHalfXZ;
        upper.maxX = cameraPos.x + upperHalfXZ;
        upper.minZ = cameraPos.z - upperHalfXZ;
        upper.maxZ = cameraPos.z + upperHalfXZ;
        upper.minY = verticalBounds.bottom - upperSoft;
        upper.maxY = verticalBounds.top + upperSoft;
        upper.paddingXZ = chunkSize;
        upper.paddingY = upperSoft * 0.25;
        this._cameraDemandBounds.upper = wantsUpper ? upper : null;

        const island = this._islandCameraDemandBounds;
        if (wantsIsland) {
            const dataWindowReady = worldField.activeChunks.size > 0;
            const textureWindowReady = !!worldField.heightTexture
                && worldField.heightTextureSize > 0
                && worldField.heightTexturePx > 0;
            // surfaceMin/surfaceMax above belong to the published data window.
            // Keep XZ bounds on that same snapshot while an older atlas is
            // still visible; mixing old texture-center with new Y extrema can
            // incorrectly cull the island volume during live_apply/placement.
            if (dataWindowReady) {
                worldField.getDataWindowCenterField(this._dataWindowCenterField);
                worldField.dataFieldToWorldPosition(
                    this._dataWindowCenterField.x,
                    this._dataWindowCenterField.y,
                    worldField.origin.y,
                    this._heightTextureCenterWorld,
                );
            } else if (textureWindowReady) {
                worldField.getHeightTextureCenterWorld(worldField.origin.y, this._heightTextureCenterWorld);
            } else {
                this._heightTextureCenterWorld.copy(worldField.origin);
            }
            const dataWindowSize = chunkSize * Math.max(1, Math.sqrt(worldField.activeChunks.size));
            const islandHalfXZ = Math.max(
                chunkSize,
                (dataWindowReady
                    ? dataWindowSize
                    : textureWindowReady
                        ? worldField.heightTextureSize
                        : chunkSize) * 0.5,
            );
            const islandSoft = Math.max(
                0.001,
                config.island_clouds.depth * Math.min(0.49, Math.max(0.001, config.island_clouds.edge_softness)),
            );
            island.minX = this._heightTextureCenterWorld.x - islandHalfXZ;
            island.maxX = this._heightTextureCenterWorld.x + islandHalfXZ;
            island.minZ = this._heightTextureCenterWorld.z - islandHalfXZ;
            island.maxZ = this._heightTextureCenterWorld.z + islandHalfXZ;
            island.minY = Math.min(surfaceMin, surfaceMax)
                - config.island_clouds.surface_gap
                - config.island_clouds.depth
                - islandSoft;
            island.maxY = Math.max(surfaceMin, surfaceMax)
                - config.island_clouds.surface_gap
                + islandSoft;
            island.paddingXZ = chunkSize;
            island.paddingY = islandSoft * 0.25;
        }
        this._cameraDemandBounds.island = wantsIsland ? island : null;

        const demandNowMs = typeof performance !== "undefined"
            ? performance.now()
            : Math.max(0, time) * 1000;
        const demand = this._cameraDemand.syncRenderDemand(
            this._cameraDemandBounds,
            config.screen_debug_view === "final" ? this._lastCamera : null,
            demandNowMs,
        );
        const renderUpper = wantsUpper && demand.renderUpper;
        const renderIsland = wantsIsland && demand.renderIsland;
        this.upperCameraVisible = wantsUpper && demand.upperFrustumVisible;
        this.islandCameraVisible = wantsIsland && demand.islandFrustumVisible;
        this._skipCloudMarch = demand.skipCloudMarch;
        this.cloudMarchCulled = this._skipCloudMarch;
        u.uIslandEnabled.value = renderIsland ? 1 : 0;
        u.uIslandMode.value = renderUpper
            ? renderIsland ? 1 : 0
            : renderIsland ? 2 : config.island_clouds.mode === "island_only" ? 2 : 0;
    }

    render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget) {
        const startedAt = typeof performance !== "undefined" ? performance.now() : 0;
        const depthTexture = (readBuffer as any).depthTexture ?? null;
        this.sceneDepthTexture = depthTexture;
        this.depthOk = !!depthTexture;
        const isReferenceMode = Math.abs(Number(this._marchMaterial.uniforms.uMode.value) - 4) < 0.5;
        const canRenderCloud = this._cloudsEnabled && (!!depthTexture || isReferenceMode);
        const shouldRenderCloud = canRenderCloud && !this._skipCloudMarch;
        const compositeLayer = shouldRenderCloud
            ? this._requestCloudCompositeLayer(renderer, isReferenceMode)
            : null;
        // Frustum skip is temporary. Preserve an already allocated MRT while
        // the depth-composite provider is connected, otherwise every camera
        // boundary crossing would dispose/recreate a 1↔2 attachment target.
        const keepMrtWhileCulled = !shouldRenderCloud
            && !isReferenceMode
            && this._cloudTargetCount === 2
            && this._cloudCompositeLayerProvider !== null;
        this._ensureCloudTargetCount(compositeLayer || keepMrtWhileCulled ? 2 : 1);
        this._syncCompositeLayerUniforms(compositeLayer);

        let activeStateTexture: Texture | null = null;
        let useExperimental = false;
        const debugMapNeedsState = Number(this._compositeMaterial.uniforms.uMapEnabled.value) > 0.5;
        if (this._stateFieldActive && !isReferenceMode && (shouldRenderCloud || debugMapNeedsState)) {
            const stateField = this._ensureStateField();
            const stateTexture = stateField.update(renderer);
            this._marchMaterial.uniforms.uStateTexture.value = stateTexture;
            activeStateTexture = stateTexture;
            this.stateResolution = stateField.resolution;
            this.stateWorldSize = stateField.worldSize;
            this.stateUpdates = stateField.updateCount;
            this.stateUpdateMs = stateField.updateMs;
            this.stateMemoryKiB = stateField.memoryKiB;
        }
        if (shouldRenderCloud) {
            // 1. March облаков в уменьшенный RT.
            useExperimental = this._stateFieldActive
                && !isReferenceMode
                && !!this._marchMaterial.uniforms.uStateTexture.value;
            const useVolumeAppearance = !isReferenceMode
                && Number(this._marchMaterial.uniforms.uVolumeAppearanceEnabled.value) > 0.5;
            const marchResources = compositeLayer
                ? this._ensureMrtMarchResources(useExperimental, useVolumeAppearance)
                : useVolumeAppearance
                    ? this._ensureVolumeAppearanceMarchResources(useExperimental)
                    : useExperimental
                        ? this._ensureExperimentalMarchResources()
                        : this._useMarchResources(this._marchMaterial, this._marchQuad);
            const marchMaterial = marchResources.material!;
            const marchQuad = marchResources.quad!;
            marchMaterial.uniforms.uDepth.value = depthTexture;
            renderer.setRenderTarget(this._cloudTarget);
            marchQuad.render(renderer);
        }

        // 2. Композит поверх цвета сцены (или прозрачный blit при отсутствии depth).
        this._compositeMaterial.uniforms.tScene.value = readBuffer.texture;
        this._compositeMaterial.uniforms.tCloud.value = this._cloudTarget.texture;
        this._compositeMaterial.uniforms.tCloudFront.value = compositeLayer
            ? this._cloudTarget.textures[1]
            : this._cloudTarget.texture;
        this._compositeMaterial.uniforms.tDepth.value = depthTexture;
        this._compositeMaterial.uniforms.tState.value = activeStateTexture;
        this._compositeMaterial.uniforms.uHasCloud.value = shouldRenderCloud ? 1 : 0;
        this._compositeMaterial.uniforms.uHasDepth.value = depthTexture ? 1 : 0;
        this._compositeMaterial.uniforms.uHasState.value = activeStateTexture ? 1 : 0;
        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
        this._compositeQuad.render(renderer);
        this.cloudMs = startedAt > 0 && typeof performance !== "undefined"
            ? performance.now() - startedAt
            : 0;
    }

    dispose() {
        this.sceneDepthTexture = null;
        this.islandRequested = false;
        this.islandMaskAvailable = false;
        this.islandAvailable = false;
        this.islandActive = false;
        this._worldField?.setSurfaceTextureDemand("cloud_field_islands", false);
        this._worldField = null;
        this._skipCloudMarch = false;
        this.cloudMarchCulled = false;
        this._marchMaterial.uniforms.uTexture_height.value = null;
        this._marchMaterial.uniforms.uIslandEnabled.value = 0;
        this._cloudCompositeLayerProvider = null;
        this._clearCompositeLayerUniforms();
        this._cloudTarget.dispose();
        this._noiseTexture.dispose();
        this._ditherTexture.dispose();
        this._disposeStateFieldResources();
        this._disposeVolumeAppearanceMarchResources();
        this._disposeMrtMarchResources();
        this._marchMaterial.dispose();
        this._compositeMaterial.dispose();
        this._marchQuad.dispose();
        this._compositeQuad.dispose();
    }

    private _applyCloudTargetSize() {
        this.renderWidth = Math.max(1, Math.floor(this._baseWidth * this._scale));
        this.renderHeight = Math.max(1, Math.floor(this._baseHeight * this._scale));
        this._cloudTarget.setSize(this.renderWidth, this.renderHeight);
        (this._marchMaterial.uniforms.uResolution.value as Vector2).set(this.renderWidth, this.renderHeight);
        (this._compositeMaterial.uniforms.uOutputResolution.value as Vector2).set(this._baseWidth, this._baseHeight);
        (this._compositeMaterial.uniforms.uCloudTexelSize.value as Vector2).set(
            1 / this.renderWidth,
            1 / this.renderHeight,
        );
    }

    private _requestCloudCompositeLayer(renderer: WebGLRenderer, isReferenceMode: boolean) {
        const provider = this._cloudCompositeLayerProvider;
        const camera = this._lastCamera;
        if (!provider || !camera || isReferenceMode || !renderer.capabilities.isWebGL2) {
            return null;
        }
        const layer = provider.renderCloudCompositeLayer(
            renderer,
            camera,
            this._baseWidth,
            this._baseHeight,
            this._scale,
        );
        if (!layer?.colorTexture || !layer.depthTexture || !layer.texelSize) return null;
        return layer;
    }

    private _syncCompositeLayerUniforms(layer: CloudCompositeLayer | null) {
        if (!layer) {
            this.compositeLayerActive = false;
            this.compositeLayerMemoryMiB = 0;
            this._clearCompositeLayerUniforms();
            return;
        }

        const requestedDepthDilate = Number(layer.depthDilate ?? 1);
        const depthDilate = Math.max(0, Math.min(2, Number.isFinite(requestedDepthDilate) ? requestedDepthDilate : 1));
        const occlusionStrength = Math.max(0, Math.min(1, Number(layer.occlusionStrength ?? 1) || 0));
        const depthBias = Math.max(0, Math.min(0.05, Number(layer.depthBias) || 0));
        const texelX = Number.isFinite(layer.texelSize.x) && layer.texelSize.x > 0
            ? layer.texelSize.x
            : 1 / Math.max(1, this._baseWidth);
        const texelY = Number.isFinite(layer.texelSize.y) && layer.texelSize.y > 0
            ? layer.texelSize.y
            : 1 / Math.max(1, this._baseHeight);

        const marchUniforms = this._marchMaterial.uniforms;
        marchUniforms.uCompositeLayerDepth.value = layer.depthTexture;
        (marchUniforms.uCompositeLayerTexelSize.value as Vector2).set(texelX, texelY);
        marchUniforms.uCompositeLayerDepthDilate.value = depthDilate;
        marchUniforms.uCompositeLayerDepthBias.value = depthBias;

        const compositeUniforms = this._compositeMaterial.uniforms;
        compositeUniforms.tCompositeLayerColor.value = layer.colorTexture;
        compositeUniforms.tCompositeLayerDepth.value = layer.depthTexture;
        (compositeUniforms.uCompositeLayerTexelSize.value as Vector2).set(texelX, texelY);
        compositeUniforms.uHasCompositeLayer.value = 1;
        compositeUniforms.uCompositeLayerOcclusionStrength.value = occlusionStrength;
        compositeUniforms.uCompositeLayerDepthDilate.value = depthDilate;
        compositeUniforms.uCompositeLayerDepthBias.value = depthBias;

        this.compositeLayerActive = true;
        this.compositeLayerMemoryMiB = Math.max(0, Number(layer.memoryMiB) || 0);
    }

    private _clearCompositeLayerUniforms() {
        const marchUniforms = this._marchMaterial.uniforms;
        marchUniforms.uCompositeLayerDepth.value = null;
        marchUniforms.uCompositeLayerDepthDilate.value = 0;
        marchUniforms.uCompositeLayerDepthBias.value = 0;

        const compositeUniforms = this._compositeMaterial.uniforms;
        compositeUniforms.tCompositeLayerColor.value = null;
        compositeUniforms.tCompositeLayerDepth.value = null;
        compositeUniforms.uHasCompositeLayer.value = 0;
        compositeUniforms.uCompositeLayerOcclusionStrength.value = 1;
        compositeUniforms.uCompositeLayerDepthDilate.value = 0;
        compositeUniforms.uCompositeLayerDepthBias.value = 0;
    }

    private _ensureCloudTargetCount(count: 1 | 2) {
        if (this._cloudTargetCount === count) return;
        const previous = this._cloudTarget;
        this._cloudTarget = new WebGLRenderTarget(
            Math.max(1, this.renderWidth),
            Math.max(1, this.renderHeight),
            {
                minFilter: LinearFilter,
                magFilter: LinearFilter,
                format: RGBAFormat,
                depthBuffer: false,
                stencilBuffer: false,
                count,
            },
        );
        this._cloudTarget.textures.forEach((texture, index) => {
            texture.generateMipmaps = false;
            texture.name = index === 0
                ? "cloud_screen_total"
                : "cloud_screen_front_composite_layer";
        });
        this._cloudTargetCount = count;
        previous.dispose();
    }

    private _ensureMrtMarchResources(experimental: boolean, volumeAppearance: boolean) {
        if (volumeAppearance) {
            if (experimental) {
                if (!this._volumeAppearanceStateMrtMarchMaterial || !this._volumeAppearanceStateMrtMarchQuad) {
                    this._volumeAppearanceStateMrtMarchMaterial = this._createMrtMarchMaterial(
                        STATE_FIELD_MARCH_FRAGMENT,
                        "CloudScreenPass:VolumeAppearanceStateFieldMrtMarch",
                        true,
                    );
                    this._volumeAppearanceStateMrtMarchQuad = new FullScreenQuad(
                        this._volumeAppearanceStateMrtMarchMaterial,
                    );
                }
                return this._useMarchResources(
                    this._volumeAppearanceStateMrtMarchMaterial,
                    this._volumeAppearanceStateMrtMarchQuad,
                );
            }
            if (!this._volumeAppearanceMrtMarchMaterial || !this._volumeAppearanceMrtMarchQuad) {
                this._volumeAppearanceMrtMarchMaterial = this._createMrtMarchMaterial(
                    MARCH_FRAGMENT,
                    "CloudScreenPass:VolumeAppearanceMrtMarch",
                    true,
                );
                this._volumeAppearanceMrtMarchQuad = new FullScreenQuad(this._volumeAppearanceMrtMarchMaterial);
            }
            return this._useMarchResources(
                this._volumeAppearanceMrtMarchMaterial,
                this._volumeAppearanceMrtMarchQuad,
            );
        }
        if (experimental) {
            if (!this._experimentalMrtMarchMaterial || !this._experimentalMrtMarchQuad) {
                this._experimentalMrtMarchMaterial = this._createMrtMarchMaterial(
                    STATE_FIELD_MARCH_FRAGMENT,
                    "CloudScreenPass:StateFieldMrtMarch",
                );
                this._experimentalMrtMarchQuad = new FullScreenQuad(this._experimentalMrtMarchMaterial);
            }
            return this._useMarchResources(
                this._experimentalMrtMarchMaterial,
                this._experimentalMrtMarchQuad,
            );
        }

        if (!this._mrtMarchMaterial || !this._mrtMarchQuad) {
            this._mrtMarchMaterial = this._createMrtMarchMaterial(
                MARCH_FRAGMENT,
                "CloudScreenPass:StableMrtMarch",
            );
            this._mrtMarchQuad = new FullScreenQuad(this._mrtMarchMaterial);
        }
        return this._useMarchResources(this._mrtMarchMaterial, this._mrtMarchQuad);
    }

    private _createMrtMarchMaterial(fragmentShader: string, name: string, volumeAppearance = false) {
        const material = new ShaderMaterial({
            uniforms: this._marchMaterial.uniforms,
            defines: volumeAppearance
                ? { CLOUD_COMPOSITE_LAYER_MRT: 1, CLOUD_VOLUME_APPEARANCE: 1, CLOUD_ISLANDS: 1 }
                : { CLOUD_COMPOSITE_LAYER_MRT: 1 },
            glslVersion: GLSL3,
            vertexShader: MARCH_VERTEX,
            fragmentShader,
            blending: NoBlending,
            depthTest: false,
            depthWrite: false,
        });
        material.name = name;
        return material;
    }

    private _disposeMrtMarchResources() {
        this._mrtMarchMaterial?.dispose();
        this._mrtMarchQuad?.dispose();
        this._experimentalMrtMarchMaterial?.dispose();
        this._experimentalMrtMarchQuad?.dispose();
        this._volumeAppearanceMrtMarchMaterial?.dispose();
        this._volumeAppearanceMrtMarchQuad?.dispose();
        this._volumeAppearanceStateMrtMarchMaterial?.dispose();
        this._volumeAppearanceStateMrtMarchQuad?.dispose();
        this._mrtMarchMaterial = null;
        this._mrtMarchQuad = null;
        this._experimentalMrtMarchMaterial = null;
        this._experimentalMrtMarchQuad = null;
        this._volumeAppearanceMrtMarchMaterial = null;
        this._volumeAppearanceMrtMarchQuad = null;
        this._volumeAppearanceStateMrtMarchMaterial = null;
        this._volumeAppearanceStateMrtMarchQuad = null;
    }

    private _disposeVolumeAppearanceMarchResources() {
        this._volumeAppearanceMarchMaterial?.dispose();
        this._volumeAppearanceMarchQuad?.dispose();
        this._volumeAppearanceStateMarchMaterial?.dispose();
        this._volumeAppearanceStateMarchQuad?.dispose();
        this._volumeAppearanceMrtMarchMaterial?.dispose();
        this._volumeAppearanceMrtMarchQuad?.dispose();
        this._volumeAppearanceStateMrtMarchMaterial?.dispose();
        this._volumeAppearanceStateMrtMarchQuad?.dispose();
        this._volumeAppearanceMarchMaterial = null;
        this._volumeAppearanceMarchQuad = null;
        this._volumeAppearanceStateMarchMaterial = null;
        this._volumeAppearanceStateMarchQuad = null;
        this._volumeAppearanceMrtMarchMaterial = null;
        this._volumeAppearanceMrtMarchQuad = null;
        this._volumeAppearanceStateMrtMarchMaterial = null;
        this._volumeAppearanceStateMrtMarchQuad = null;
        this._volumeAppearanceActive = false;
    }

    private _ensureVolumeAppearanceMarchResources(experimental: boolean) {
        if (experimental) {
            if (!this._volumeAppearanceStateMarchMaterial || !this._volumeAppearanceStateMarchQuad) {
                this._volumeAppearanceStateMarchMaterial = new ShaderMaterial({
                    uniforms: this._marchMaterial.uniforms,
                    defines: { CLOUD_VOLUME_APPEARANCE: 1, CLOUD_ISLANDS: 1 },
                    vertexShader: MARCH_VERTEX,
                    fragmentShader: STATE_FIELD_MARCH_FRAGMENT,
                    blending: NoBlending,
                    depthTest: false,
                    depthWrite: false,
                });
                this._volumeAppearanceStateMarchMaterial.name = "CloudScreenPass:VolumeAppearanceStateFieldMarch";
                this._volumeAppearanceStateMarchQuad = new FullScreenQuad(this._volumeAppearanceStateMarchMaterial);
            }
            return this._useMarchResources(
                this._volumeAppearanceStateMarchMaterial,
                this._volumeAppearanceStateMarchQuad,
            );
        }
        if (!this._volumeAppearanceMarchMaterial || !this._volumeAppearanceMarchQuad) {
            this._volumeAppearanceMarchMaterial = new ShaderMaterial({
                uniforms: this._marchMaterial.uniforms,
                defines: { CLOUD_VOLUME_APPEARANCE: 1, CLOUD_ISLANDS: 1 },
                vertexShader: MARCH_VERTEX,
                fragmentShader: MARCH_FRAGMENT,
                blending: NoBlending,
                depthTest: false,
                depthWrite: false,
            });
            this._volumeAppearanceMarchMaterial.name = "CloudScreenPass:VolumeAppearanceMarch";
            this._volumeAppearanceMarchQuad = new FullScreenQuad(this._volumeAppearanceMarchMaterial);
        }
        return this._useMarchResources(
            this._volumeAppearanceMarchMaterial,
            this._volumeAppearanceMarchQuad,
        );
    }

    private _ensureExperimentalMarchResources() {
        if (!this._experimentalMarchMaterial || !this._experimentalMarchQuad) {
            this._experimentalMarchMaterial = new ShaderMaterial({
                // Uniform objects разделяются со stable material: camera/field sync
                // остаётся одним, а выключение experiment просто выбирает stable quad.
                uniforms: this._marchMaterial.uniforms,
                vertexShader: MARCH_VERTEX,
                fragmentShader: STATE_FIELD_MARCH_FRAGMENT,
                blending: NoBlending,
                depthTest: false,
                depthWrite: false,
            });
            this._experimentalMarchMaterial.name = "CloudScreenPass:StateFieldMarch";
            this._experimentalMarchQuad = new FullScreenQuad(this._experimentalMarchMaterial);
        }
        return this._useMarchResources(
            this._experimentalMarchMaterial!,
            this._experimentalMarchQuad!,
        );
    }

    private _useMarchResources(material: ShaderMaterial, quad: FullScreenQuad) {
        this._activeMarchResources.material = material;
        this._activeMarchResources.quad = quad;
        return this._activeMarchResources;
    }

    private _disposeExperimentalMarchResources() {
        this._experimentalMarchMaterial?.dispose();
        this._experimentalMarchQuad?.dispose();
        this._volumeAppearanceStateMarchMaterial?.dispose();
        this._volumeAppearanceStateMarchQuad?.dispose();
        this._experimentalMrtMarchMaterial?.dispose();
        this._experimentalMrtMarchQuad?.dispose();
        this._volumeAppearanceStateMrtMarchMaterial?.dispose();
        this._volumeAppearanceStateMrtMarchQuad?.dispose();
        this._experimentalMarchMaterial = null;
        this._experimentalMarchQuad = null;
        this._volumeAppearanceStateMarchMaterial = null;
        this._volumeAppearanceStateMarchQuad = null;
        this._experimentalMrtMarchMaterial = null;
        this._experimentalMrtMarchQuad = null;
        this._volumeAppearanceStateMrtMarchMaterial = null;
        this._volumeAppearanceStateMrtMarchQuad = null;
    }

    private _collectStateIslandObstacles(
        islandField: IslandField | null,
        center: Vector2,
        worldSize: number,
        config: CloudFieldConfig,
    ) {
        this._stateObstacles.length = 0;
        const obstacleConfig = config.state_field;
        if (!obstacleConfig.island_obstacles_enabled
            || obstacleConfig.island_obstacle_strength <= 0
            || !islandField?.config.enabled) {
            return this._stateObstacles;
        }

        const limit = Math.max(1, Math.min(8, obstacleConfig.island_obstacle_limit));
        const halfWorld = Math.max(1, worldSize) * 0.5;
        const cellSize = islandField.getCellSize();
        islandField.getWorldRootPosition(this._islandFieldRootWorld);
        const projection = this._islandObstacleProjection;
        projection.stateCenterX = center.x;
        projection.stateCenterZ = center.y;
        projection.stateHalfWorld = halfWorld;
        projection.rootWorldY = this._islandFieldRootWorld.y;
        projection.verticalBottom = this._verticalBounds.bottom;
        projection.verticalTop = this._verticalBounds.top;
        projection.cellSize = cellSize;
        projection.flowPadding = obstacleConfig.island_obstacle_padding;
        let rankedCount = 0;
        islandField.forEachRecord(record => {
            // IslandField records live in the unwrapped layout frame while the
            // cloud State Field is sampled in the procedural field frame. Go
            // through world-space so world scroll / autonomous phase cannot
            // detach the obstacle from the visible shell.
            const worldX = this._islandFieldRootWorld.x + record.localX;
            const worldZ = this._islandFieldRootWorld.z + record.localZ;
            const obstacleFieldCenter = this._worldField?.worldToFieldXZ(
                worldX,
                worldZ,
                this._islandObstacleFieldCenter,
            ) ?? this._islandObstacleFieldCenter.set(worldX, worldZ);
            projection.fieldCenterX = obstacleFieldCenter.x;
            projection.fieldCenterZ = obstacleFieldCenter.y;
            const candidate = projectCloudFieldIslandObstacle(
                record,
                projection,
                this._islandObstacleCandidateScratch,
            );
            if (candidate) {
                rankedCount = this._insertStateIslandObstacleCandidate(
                    candidate,
                    rankedCount,
                    limit,
                );
            }
        });
        for (let index = 0; index < rankedCount; index++) {
            this._stateObstacles.push(this._islandObstacleCandidatePool[index]);
        }
        return this._stateObstacles;
    }

    /** Bounded nearest-eight insertion over reusable objects; no frame-array sort/GC. */
    private _insertStateIslandObstacleCandidate(
        candidate: CloudFieldIslandObstacleCandidate,
        count: number,
        limit: number,
    ) {
        let insertAt = count;
        for (let index = 0; index < count; index++) {
            if (this._compareStateIslandObstacle(candidate, this._islandObstacleCandidatePool[index]) < 0) {
                insertAt = index;
                break;
            }
        }
        if (insertAt >= limit) return count;
        const nextCount = Math.min(limit, count + 1);
        for (let index = nextCount - 1; index > insertAt; index--) {
            this._copyStateIslandObstacle(
                this._islandObstacleCandidatePool[index - 1],
                this._islandObstacleCandidatePool[index],
            );
        }
        this._copyStateIslandObstacle(candidate, this._islandObstacleCandidatePool[insertAt]);
        return nextCount;
    }

    private _compareStateIslandObstacle(
        a: CloudFieldIslandObstacleCandidate,
        b: CloudFieldIslandObstacleCandidate,
    ) {
        if (a.distanceSq !== b.distanceSq) return a.distanceSq - b.distanceSq;
        if (a.tierPriority !== b.tierPriority) return a.tierPriority - b.tierPriority;
        return a.recordKey < b.recordKey ? -1 : a.recordKey > b.recordKey ? 1 : 0;
    }

    private _copyStateIslandObstacle(
        source: CloudFieldIslandObstacleCandidate,
        target: CloudFieldIslandObstacleCandidate,
    ) {
        target.centerX = source.centerX;
        target.centerZ = source.centerZ;
        target.radiusX = source.radiusX;
        target.radiusZ = source.radiusZ;
        target.axisX = source.axisX;
        target.axisZ = source.axisZ;
        target.fade = source.fade;
        target.recordKey = source.recordKey;
        target.tierPriority = source.tierPriority;
        target.distanceSq = source.distanceSq;
    }

    private _ensureStateField() {
        if (!this._stateField) {
            this._stateField = new CloudFieldState();
        }
        return this._stateField;
    }

    private _disposeStateFieldResources() {
        this._disposeExperimentalMarchResources();
        this._stateField?.dispose();
        this._stateField = null;
        this._marchMaterial.uniforms.uStateTexture.value = null;
        this._compositeMaterial.uniforms.tState.value = null;
        this._compositeMaterial.uniforms.uHasState.value = 0;
        this._compositeMaterial.uniforms.uMapEnabled.value = 0;
        this._hasPreviousStateHero = false;
        this._stateHeroMotion.set(0, 0);
        this.stateEnabled = false;
        this.stateResolution = 0;
        this.stateWorldSize = 0;
        this.stateUpdates = 0;
        this.stateUpdateMs = 0;
        this.stateMemoryKiB = 0;
        this.stateObstacleCount = 0;
    }
}
