import {
    BackSide,
    BufferGeometry,
    Camera,
    Color,
    DataTexture,
    DoubleSide,
    Float32BufferAttribute,
    FloatType,
    FrontSide,
    Group,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    NearestFilter,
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

import { addConfigDescriptionList, addConfigEnableToggle, addConfigResetButton } from "../../../../base/tweakpane/TweakpaneTools";
import options from "../../options";
import { Hero } from "../Hero/Hero";
import { GrassInteractionState } from "../Hero/HeroMotionTypes";
import {
    createHeroSpiritConfig,
    HERO_SPIRIT_AMOUNT_MAP,
    HeroSpiritAmount,
    HeroSpiritConfig,
    normalizeHeroSpiritConfig,
} from "./HeroSpiritConfig";

const CONFIG_KEY = "hero_spirit_config_v2";
const SPIRIT_CURL_SOURCE = require("./shaders/spiritCurl.glsl");
const POSITION_FRAGMENT_SOURCE = require("./shaders/position.frag");
const PARTICLE_FRAGMENT_SOURCE = require("./shaders/particles.frag");
const POINTS_VERTEX_SOURCE = require("./shaders/points.vert");
const TRIANGLES_VERTEX_SOURCE = require("./shaders/triangles.vert");
const DEPTH_FRAGMENT_SOURCE = require("./shaders/depth.frag");
const DEPTH_POINTS_VERTEX_SOURCE = require("./shaders/depthPoints.vert");
const DEPTH_TRIANGLES_VERTEX_SOURCE = require("./shaders/depthTriangles.vert");
const MOTION_FRAGMENT_SOURCE = require("./shaders/motion.frag");
const MOTION_POINTS_VERTEX_SOURCE = require("./shaders/motionPoints.vert");
const MOTION_TRIANGLES_VERTEX_SOURCE = require("./shaders/motionTriangles.vert");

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

export class HeroSpirit extends Group {
    static guiFolder: FolderApi | null = null;

    readonly config: HeroSpiritConfig;

    private _simulationScene: Scene | null = null;
    private _simulationCamera: OrthographicCamera | null = null;
    private _simulationQuad: Mesh | null = null;
    private _copyMaterial: ShaderMaterial | null = null;
    private _positionMaterial: ShaderMaterial | null = null;
    private _defaultPositionTexture: DataTexture | null = null;
    private _positionTarget: WebGLRenderTarget | null = null;
    private _previousPositionTarget: WebGLRenderTarget | null = null;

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
        this.add(this._emitterDebug);
        this.visible = this.config.enabled;
    }

    setEnabled(enabled: boolean) {
        this.config.enabled = enabled === true;
        this._normalizeConfigInPlace();
        options.Set(CONFIG_KEY, this.config);
        this.visible = this.config.enabled;
        if (!this.config.enabled) this.releaseHeavyResources();
        this._syncEmitterDebug();
        (options.gui as any)?.refresh?.();
    }

    initGUI() {
        if (HeroSpirit.guiFolder) return HeroSpirit.guiFolder;
        const folder = HeroSpirit.guiFolder = options.gui.addFolder({
            title: "The Spirit",
            expanded: false,
        });
        const onChange = (rebuild = false) => {
            this._normalizeConfigInPlace();
            options.Set(CONFIG_KEY, this.config);
            this.visible = this.config.enabled;
            if (!this.config.enabled || rebuild) this.releaseHeavyResources();
            this._syncEmitterDebug();
        };
        addConfigEnableToggle({
            folder,
            getEnabled: () => this.config.enabled === true,
            setEnabled: (enabled) => this.setEnabled(enabled),
            tooltip: "The Spirit",
        });

        folder.addInput(this.config, "enabled", { label: "enable" }).on("change", () => onChange());
        folder.addInput(this.config, "flight_only", { label: "flight only" }).on("change", () => onChange());
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: [{
                name: "full port",
                desc: "Полный particle pipeline edankwan/The-Spirit: float FBO simulation, original points/triangles, motion blur, bloom и FXAA.",
            }],
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => createHeroSpiritConfig() as unknown as Record<string, any>,
            tooltip: "Reset The Spirit",
            onReset: () => onChange(true),
        });

        const emitter = folder.addFolder({ title: "Emitter", expanded: false });
        emitter.addInput(this.config.emitter, "follow", { label: "follow emitter" }).on("change", () => onChange());
        emitter.addInput(this.config.emitter, "debug", { label: "debug point" }).on("change", () => onChange());
        emitter.addInput(this.config.emitter, "offset_right", { label: "offset right", min: -2, max: 2, step: 0.001 }).on("change", () => onChange());
        emitter.addInput(this.config.emitter, "offset_up", { label: "offset up", min: -2, max: 2, step: 0.001 }).on("change", () => onChange());
        emitter.addInput(this.config.emitter, "offset_back", { label: "offset back", min: -2, max: 2, step: 0.001 }).on("change", () => onChange());
        emitter.addInput(this.config.emitter, "scale", { label: "effect scale", min: 0.05, max: 20, step: 0.01 }).on("change", () => onChange(true));
        emitter.addInput(this.config.emitter, "reset_distance", { label: "teleport reset", min: 0.1, max: 100, step: 0.1 }).on("change", () => onChange());

        const simulator = folder.addFolder({ title: "Simulator", expanded: true });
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
        simulator.addInput(this.config.simulator, "dieSpeed", { min: 0.0005, max: 0.05, step: 0.0005 }).on("change", () => onChange());
        simulator.addInput(this.config.simulator, "radius", { min: 0.2, max: 3, step: 0.01 }).on("change", () => onChange());
        simulator.addInput(this.config.simulator, "curlSize", { min: 0.001, max: 0.05, step: 0.001 }).on("change", () => onChange());
        simulator.addInput(this.config.simulator, "attraction", { min: -2, max: 2, step: 0.01 }).on("change", () => onChange());

        const rendering = folder.addFolder({ title: "Rendering", expanded: true });
        rendering.addInput(this.config.rendering, "shadowDarkness", { label: "shadow", min: 0, max: 1, step: 0.01 }).on("change", () => onChange());
        rendering.addInput(this.config.rendering, "useTriangleParticles", { label: "new particle" }).on("change", () => onChange());
        rendering.addInput(this.config.rendering, "color1", { label: "base Color" }).on("change", () => onChange());
        rendering.addInput(this.config.rendering, "color2", { label: "fade Color" }).on("change", () => onChange());
        rendering.addInput(this.config.rendering, "bgColor", { label: "background Color" }).on("change", () => onChange());

        const post = folder.addFolder({ title: "Post-Processing", expanded: true });
        post.addInput(this.config.postprocessing, "fxaa").on("change", () => onChange());
        post.addInput(this.config.postprocessing, "motionBlur", { label: "motion blur" }).on("change", () => onChange());
        post.addInput(this.config.postprocessing, "motionBlurPause", { label: "motion pause" }).on("change", () => onChange());
        post.addInput(this.config.postprocessing, "motionMaxDistance", { label: "motion distance", min: 1, max: 300, step: 1 }).on("change", () => onChange());
        post.addInput(this.config.postprocessing, "motionMultiplier", { label: "motion multiplier", min: 0.1, max: 15, step: 0.1 }).on("change", () => onChange());
        post.addInput(this.config.postprocessing, "motionBlurQuality", {
            label: "motion quality",
            options: { best: "best", high: "high", medium: "medium", low: "low" },
        }).on("change", () => onChange());
        post.addInput(this.config.postprocessing, "bloom").on("change", () => onChange());
        post.addInput(this.config.postprocessing, "bloomRadius", { label: "bloom radius", min: 0, max: 3, step: 0.01 }).on("change", () => onChange());
        post.addInput(this.config.postprocessing, "bloomAmount", { label: "bloom amount", min: 0, max: 3, step: 0.01 }).on("change", () => onChange());
        return folder;
    }

    update(renderer: WebGLRenderer, delta: number, elapsed: number, hero: Hero | null) {
        this.visible = this.config.enabled;
        if (!this.config.enabled || !hero) {
            this.releaseHeavyResources();
            this._syncEmitterDebug();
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
        const emitting = !this.config.flight_only || animationState.flying || animationState.takingOff;
        if (emitting) {
            this._lastEmissionElapsed = elapsed;
            this._particlesAlive = true;
        }

        const fadeDuration = 2 / Math.max(0.0001, this.config.simulator.dieSpeed * 60);
        if (!emitting && elapsed - this._lastEmissionElapsed > fadeDuration) {
            this._particlesAlive = false;
            this._syncParticleVisibility();
            this._syncEmitterDebug();
            return;
        }
        if (!this._positionTarget && !emitting) {
            this._syncEmitterDebug();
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
        material.uniforms.prevModelViewMatrix.value.copy(this._previousModelViewMatrix);
        material.uniforms.sceneDepth.value = sceneDepth;
        material.uniforms.resolution.value.copy(this._motionResolution);
        material.uniforms.hasSceneDepth.value = sceneDepth ? 1 : 0;
        if (material.uniforms.flipRatio) material.uniforms.flipRatio.value = this._flipRatio;
        if (material.uniforms.worldScale) material.uniforms.worldScale.value = this._worldScale;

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
        this._defaultPositionTexture?.dispose();
        this._positionTarget?.dispose();
        this._previousPositionTarget?.dispose();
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
        this._defaultPositionTexture = null;
        this._positionTarget = null;
        this._previousPositionTarget = null;
        this._resourceAmount = null;
        this._hasPreviousModelView = false;
        this._simulationTime = 0;
    }

    dispose() {
        this.releaseHeavyResources();
        this._emitterDebug.geometry.dispose();
        (this._emitterDebug.material as MeshBasicMaterial).dispose();
        this.removeFromParent();
    }

    private _normalizeConfigInPlace() {
        const next = normalizeHeroSpiritConfig(this.config);
        this.config.enabled = next.enabled;
        this.config.flight_only = next.flight_only;
        Object.assign(this.config.emitter, next.emitter);
        Object.assign(this.config.simulator, next.simulator);
        Object.assign(this.config.rendering, next.rendering);
        Object.assign(this.config.postprocessing, next.postprocessing);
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
                textureDefaultPosition: { value: null },
                emitterPosition: { value: this._emitterLocal.clone() },
                time: { value: 0 },
                speed: { value: 1 },
                dieSpeed: { value: 0 },
                radius: { value: this.config.simulator.radius },
                curlSize: { value: this.config.simulator.curlSize },
                attraction: { value: this.config.simulator.attraction },
                initAnimation: { value: 1 },
                emit: { value: 1 },
            },
            vertexShader: QUAD_VERTEX,
            fragmentShader: `${SPIRIT_CURL_SOURCE}\n${POSITION_FRAGMENT_SOURCE}`,
            depthTest: false,
            depthWrite: false,
            blending: NoBlending,
        });
        this._simulationQuad = new Mesh(new PlaneGeometry(2, 2), this._copyMaterial);
        this._simulationScene.add(this._simulationQuad);
        this._positionTarget = this._createPositionTarget(amount.width, amount.height);
        this._previousPositionTarget = this._createPositionTarget(amount.width, amount.height);
    }

    private _createPositionTarget(width: number, height: number) {
        const target = new WebGLRenderTarget(width, height, {
            minFilter: NearestFilter,
            magFilter: NearestFilter,
            format: RGBAFormat,
            type: FloatType,
            depthBuffer: false,
            stencilBuffer: false,
        });
        target.texture.generateMipmaps = false;
        target.texture.name = "the_spirit_position";
        return target;
    }

    private _initializePositionTargets(renderer: WebGLRenderer) {
        if (!this._positionTarget || !this._previousPositionTarget) return;
        this._defaultPositionTexture?.dispose();
        const amount = HERO_SPIRIT_AMOUNT_MAP[this.config.simulator.amount];
        const count = amount.width * amount.height;
        const defaults = new Float32Array(count * 4);
        const initial = new Float32Array(count * 4);
        for (let index = 0; index < count; index++) {
            const offset = index * 4;
            const r = (0.5 + Math.random() * 0.5) * 50;
            const phi = (Math.random() - 0.5) * Math.PI;
            const theta = Math.random() * Math.PI * 2;
            const x = r * Math.cos(theta) * Math.cos(phi);
            const y = r * Math.sin(phi);
            const z = r * Math.sin(theta) * Math.cos(phi);
            const life = Math.random();
            defaults[offset] = x;
            defaults[offset + 1] = y;
            defaults[offset + 2] = z;
            defaults[offset + 3] = life;
            initial[offset] = this._emitterLocal.x + x * 0.4 * this.config.simulator.radius;
            initial[offset + 1] = this._emitterLocal.y + y * 0.4 * this.config.simulator.radius;
            initial[offset + 2] = this._emitterLocal.z + z * 0.4 * this.config.simulator.radius;
            initial[offset + 3] = life;
        }
        this._defaultPositionTexture = this._createDataTexture(defaults, amount.width, amount.height);
        const initialTexture = this._createDataTexture(initial, amount.width, amount.height);
        this._copyTexture(renderer, initialTexture, this._positionTarget);
        this._copyTexture(renderer, initialTexture, this._previousPositionTarget);
        initialTexture.dispose();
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
        if (!this._positionTarget || !this._previousPositionTarget || !this._positionMaterial || !this._simulationQuad) return;
        const deltaMs = delta * 1000;
        const deltaRatio = deltaMs / 16.6667;
        this._simulationTime += delta;
        const swap = this._positionTarget;
        this._positionTarget = this._previousPositionTarget;
        this._previousPositionTarget = swap;
        this._simulationQuad.material = this._positionMaterial;
        const uniforms = this._positionMaterial.uniforms;
        uniforms.texturePosition.value = this._previousPositionTarget.texture;
        uniforms.textureDefaultPosition.value = this._defaultPositionTexture;
        uniforms.emitterPosition.value.copy(this._emitterLocal);
        uniforms.time.value = this._simulationTime;
        uniforms.speed.value = this.config.simulator.speed * deltaRatio;
        uniforms.dieSpeed.value = this.config.simulator.dieSpeed * deltaRatio;
        uniforms.radius.value = this.config.simulator.radius;
        uniforms.curlSize.value = this.config.simulator.curlSize;
        uniforms.attraction.value = this.config.simulator.attraction;
        uniforms.initAnimation.value = 1;
        uniforms.emit.value = emitting ? 1 : 0;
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
            uniforms: {
                ...UniformsUtils.clone(UniformsLib.lights),
                texturePosition: { value: this._positionTarget?.texture ?? null },
                worldScale: { value: this._worldScale },
                flipRatio: { value: 0 },
                color1: { value: this._color1.clone() },
                color2: { value: this._color2.clone() },
                spiritBgColor: { value: new Color(this.config.rendering.bgColor) },
                shadowDarkness: { value: this.config.rendering.shadowDarkness },
            },
            vertexShader,
            fragmentShader: PARTICLE_FRAGMENT_SOURCE,
            lights: true,
            depthTest: true,
            depthWrite: true,
            transparent: false,
            blending: NoBlending,
            side: triangles ? FrontSide : DoubleSide,
        });
        return material;
    }

    private _createDepthMaterial(vertexShader: string, triangles = false) {
        return new ShaderMaterial({
            uniforms: {
                texturePosition: { value: this._positionTarget?.texture ?? null },
                worldScale: { value: this._worldScale },
                flipRatio: { value: 0 },
            },
            vertexShader,
            fragmentShader: DEPTH_FRAGMENT_SOURCE,
            depthTest: true,
            depthWrite: true,
            blending: NoBlending,
            side: triangles ? BackSide : DoubleSide,
        });
    }

    private _createMotionResources(pointGeometry: BufferGeometry, triangleGeometry: BufferGeometry) {
        const makeUniforms = () => ({
            texturePosition: { value: this._positionTarget?.texture ?? null },
            texturePrevPosition: { value: this._previousPositionTarget?.texture ?? null },
            prevModelViewMatrix: { value: new Matrix4() },
            worldScale: { value: this._worldScale },
            flipRatio: { value: 0 },
            sceneDepth: { value: null },
            resolution: { value: new Vector2(1, 1) },
            hasSceneDepth: { value: 0 },
        });
        this._motionPointMaterial = new ShaderMaterial({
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
            material.uniforms.worldScale.value = this._worldScale;
            material.uniforms.color1.value.copy(this._color1);
            material.uniforms.color2.value.copy(this._color2);
            material.uniforms.spiritBgColor.value.set(this.config.rendering.bgColor);
            material.uniforms.shadowDarkness.value = this.config.rendering.shadowDarkness;
            if (material.uniforms.flipRatio) material.uniforms.flipRatio.value = this._flipRatio;
        });
        [this._pointDepthMaterial, this._triangleDepthMaterial].forEach((material) => {
            if (!material) return;
            material.uniforms.texturePosition.value = this._positionTarget!.texture;
            material.uniforms.worldScale.value = this._worldScale;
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
}
