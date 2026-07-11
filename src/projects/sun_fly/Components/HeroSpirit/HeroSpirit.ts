import {
    AdditiveBlending,
    BufferGeometry,
    Color,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    HalfFloatType,
    Mesh,
    NearestFilter,
    NormalBlending,
    OrthographicCamera,
    PlaneGeometry,
    RGBAFormat,
    Scene,
    ShaderMaterial,
    Vector3,
    WebGLRenderer,
    WebGLRenderTarget,
} from "three";
import { FolderApi } from "tweakpane";

import { addConfigDescriptionList, addConfigResetButton } from "../../../../base/tweakpane/TweakpaneTools";
import options from "../../options";
import { Hero } from "../Hero/Hero";
import {
    createHeroSpiritConfig,
    HERO_SPIRIT_QUALITY_SIZE,
    HeroSpiritConfig,
    HeroSpiritQuality,
    normalizeHeroSpiritConfig,
} from "./HeroSpiritConfig";

const CONFIG_KEY = "hero_spirit_config_v1";
const SPIRIT_CURL_SOURCE = require("./shaders/spiritCurl.glsl");

const SIMULATION_VERTEX = `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;

const SIMULATION_FRAGMENT = `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uPositions;
    uniform float uDelta;
    uniform float uTime;
    uniform float uReset;
    uniform float uEmit;
    uniform float uDensity;
    uniform float uLifetime;
    uniform float uLifetimeVariation;
    uniform float uRadius;
    uniform vec3 uEmitter;
    uniform vec3 uHeroVelocity;
    uniform float uFlowSpeed;
    uniform float uCurlStrength;
    uniform float uCurlScale;
    uniform float uCurlSpeed;
    uniform float uTurbulence;
    uniform float uRadialSpeed;
    uniform float uVelocityInherit;
    uniform float uAttraction;
    uniform vec3 uFlowDirection;

    ${SPIRIT_CURL_SOURCE}

    float spiritHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
    }

    vec3 spiritRandomDirection(vec2 uv, float salt) {
        float z = spiritHash(uv * 173.31 + salt) * 2.0 - 1.0;
        float angle = spiritHash(uv.yx * 271.17 + salt * 1.73) * 6.28318530718;
        float radial = sqrt(max(0.0, 1.0 - z * z));
        return vec3(cos(angle) * radial, z, sin(angle) * radial);
    }

    vec3 spiritSpawn(vec2 uv, float seed) {
        vec3 direction = spiritRandomDirection(uv, seed * 19.13 + 0.7);
        float radius = uRadius * pow(spiritHash(uv * 419.17 + seed * 7.1), 0.3333333);
        return uEmitter + direction * radius;
    }

    void main() {
        vec4 state = texture2D(uPositions, vUv);
        float seed = spiritHash(vUv * 911.73 + 0.17);
        bool activeParticle = seed <= uDensity;
        bool emitting = uEmit > 0.5;
        float variation = mix(1.0 - uLifetimeVariation, 1.0 + uLifetimeVariation, spiritHash(vUv * 317.9 + 4.3));
        float lifeStep = uDelta / max(0.01, uLifetime * variation);

        if (uReset > 0.5) {
            if (emitting && activeParticle) {
                state.a = max(0.015, spiritHash(vUv * 677.1 + uTime * 0.013));
                state.xyz = spiritSpawn(vUv, seed) - uHeroVelocity * (1.0 - state.a) * uLifetime * 0.42;
            } else {
                state.xyz = uEmitter;
                state.a = -1.0;
            }
            gl_FragColor = state;
            return;
        }

        float nextLife = state.a - lifeStep;
        if (nextLife <= 0.0) {
            if (emitting && activeParticle) {
                state.xyz = spiritSpawn(vUv, seed + fract(uTime * 0.071));
                state.a = 1.0;
            } else {
                state.a = -1.0;
            }
            gl_FragColor = state;
            return;
        }

        state.a = nextLife;
        vec3 fromEmitter = state.xyz - uEmitter;
        float emitterDistance = length(fromEmitter);
        vec3 outward = emitterDistance > 0.0001
            ? fromEmitter / emitterDistance
            : spiritRandomDirection(vUv, seed + 3.0);
        vec3 curlVelocity = spiritCurl(
            state.xyz * uCurlScale + spiritRandomDirection(vUv, seed) * 0.17,
            uTime * uCurlSpeed + seed * 2.0,
            uTurbulence
        ) * uCurlStrength;
        vec3 attractionVelocity = (uEmitter - state.xyz) * uAttraction;
        vec3 velocity = curlVelocity
            + outward * uRadialSpeed
            + uHeroVelocity * uVelocityInherit
            + attractionVelocity
            + uFlowDirection;
        state.xyz += velocity * uDelta * uFlowSpeed;
        gl_FragColor = state;
    }
`;

const RENDER_VERTEX = `
    precision highp float;
    attribute vec2 aParticleUv;
    attribute vec2 aCorner;
    uniform sampler2D uPositions;
    uniform sampler2D uPreviousPositions;
    uniform vec3 uHeroVelocity;
    uniform float uDelta;
    uniform float uDensity;
    uniform float uWidth;
    uniform float uTrailBase;
    uniform float uTrailSpeed;
    uniform float uMotionMix;
    uniform float uSpeed01;
    uniform float uBoost;
    varying float vLife;
    varying vec2 vCorner;
    varying float vSeed;

    float spiritRenderHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
        vec4 current = texture2D(uPositions, aParticleUv);
        vec4 previous = texture2D(uPreviousPositions, aParticleUv);
        float seed = spiritRenderHash(aParticleUv * 911.73 + 0.17);
        vSeed = seed;
        vLife = max(0.0, current.a);
        vCorner = aCorner;
        if (current.a <= 0.0 || seed > uDensity) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
        }

        vec3 particleMotion = previous.a > 0.0 ? current.xyz - previous.xyz : vec3(0.0);
        vec3 heroMotion = uHeroVelocity * max(0.0001, uDelta);
        vec3 motion = mix(particleMotion, heroMotion, uMotionMix);
        vec3 viewMotion = (modelViewMatrix * vec4(motion, 0.0)).xyz;
        vec2 along = length(viewMotion.xy) > 0.00001 ? normalize(viewMotion.xy) : vec2(0.0, 1.0);
        vec2 across = vec2(-along.y, along.x);
        float particleScale = mix(0.68, 1.32, spiritRenderHash(aParticleUv * 503.9 + 8.1));
        float lifeShape = 0.32 + sin(clamp(current.a, 0.0, 1.0) * 3.14159265) * 0.68;
        float trailLength = (uTrailBase + uTrailSpeed * uSpeed01) * mix(1.0, uBoost, uSpeed01);
        vec2 offset = across * aCorner.x * uWidth * particleScale * lifeShape
            + along * aCorner.y * trailLength * particleScale;
        vec4 mvPosition = modelViewMatrix * vec4(current.xyz, 1.0);
        mvPosition.xy += offset;
        gl_Position = projectionMatrix * mvPosition;
    }
`;

const RENDER_FRAGMENT = `
    precision highp float;
    uniform vec3 uColorStart;
    uniform vec3 uColorEnd;
    uniform vec3 uColorSpeed;
    uniform float uSpeedColorMix;
    uniform float uOpacity;
    uniform float uFadeIn;
    uniform float uFadeOut;
    uniform float uSpeed01;
    varying float vLife;
    varying vec2 vCorner;
    varying float vSeed;

    void main() {
        float age = 1.0 - clamp(vLife, 0.0, 1.0);
        float birthFade = smoothstep(0.0, max(0.001, uFadeIn), age);
        float deathFade = smoothstep(0.0, max(0.001, uFadeOut), vLife);
        float tailFade = smoothstep(-1.0, -0.72, vCorner.y) * (1.0 - smoothstep(0.08, 0.24, vCorner.y));
        float core = 1.0 - smoothstep(0.05, 0.52, abs(vCorner.x));
        float shape = max(0.18, core) * tailFade;
        float alpha = birthFade * deathFade * shape * uOpacity * mix(0.72, 1.0, vSeed);
        if (alpha <= 0.004) discard;
        vec3 color = mix(uColorStart, uColorEnd, smoothstep(0.05, 0.92, age));
        color = mix(color, uColorSpeed, clamp(uSpeed01 * uSpeedColorMix, 0.0, 1.0));
        gl_FragColor = vec4(color, alpha);
    }
`;

export class HeroSpirit extends Group {
    static guiFolder: FolderApi | null = null;

    readonly config: HeroSpiritConfig;

    private _simulationScene: Scene | null = null;
    private _simulationCamera: OrthographicCamera | null = null;
    private _simulationMaterial: ShaderMaterial | null = null;
    private _simulationQuad: Mesh | null = null;
    private _renderMaterial: ShaderMaterial | null = null;
    private _particleMesh: Mesh | null = null;
    private _readTarget: WebGLRenderTarget | null = null;
    private _writeTarget: WebGLRenderTarget | null = null;
    private _resourceQuality: HeroSpiritQuality | null = null;
    private _needsReset = true;
    private _unsupported = false;
    private _warnedUnsupported = false;
    private _lastEmissionTime = -Infinity;
    private _hasPreviousEmitter = false;

    private readonly _emitter = new Vector3();
    private readonly _previousEmitter = new Vector3();
    private readonly _heroVelocity = new Vector3();
    private readonly _localEmitter = new Vector3();
    private readonly _localVelocityPoint = new Vector3();
    private readonly _worldEmitter = new Vector3();
    private readonly _worldVelocityPoint = new Vector3();
    private readonly _right = new Vector3();
    private readonly _flowDirection = new Vector3();
    private readonly _colorStart = new Color();
    private readonly _colorEnd = new Color();
    private readonly _colorSpeed = new Color();

    constructor() {
        super();
        this.name = "HeroSpirit";
        this.config = normalizeHeroSpiritConfig(options.Read(CONFIG_KEY, createHeroSpiritConfig(), true));
        this.visible = this.config.enabled;
    }

    initGUI() {
        if (HeroSpirit.guiFolder) return HeroSpirit.guiFolder;
        const folder = HeroSpirit.guiFolder = options.gui.addFolder({
            title: "Spirit flight particles",
            expanded: false,
        });
        const onChange = (rebuild = false) => {
            this._normalizeConfigInPlace();
            options.Set(CONFIG_KEY, this.config);
            this.visible = this.config.enabled;
            if (!this.config.enabled || rebuild) this.releaseHeavyResources();
        };

        folder.addInput(this.config, "enabled", { label: "enable" }).on("change", () => onChange());
        folder.addInput(this.config, "flight_only", { label: "flight only" }).on("change", () => onChange());
        folder.addInput(this.config, "quality", {
            options: { "Low · 4k": "low", "Medium · 16k": "medium", "High · 32k": "high", "Ultra · 65k": "ultra" },
        }).on("change", () => onChange(true));
        folder.addInput(this.config, "density", { min: 0.01, max: 1, step: 0.01 }).on("change", () => onChange());
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: [{
                name: "The Spirit",
                desc: "GPU curl-noise частицы по мотивам edankwan/The-Spirit. Генерация следует за Hero; выключение освобождает render targets.",
            }],
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => createHeroSpiritConfig() as unknown as Record<string, any>,
            tooltip: "Reset Spirit flight particles",
            onReset: () => onChange(true),
        });

        const emission = folder.addFolder({ title: "Emission", expanded: false });
        emission.addInput(this.config.emission, "radius", { min: 0, max: 2, step: 0.001 }).on("change", () => onChange());
        emission.addInput(this.config.emission, "lifetime", { min: 0.1, max: 10, step: 0.01 }).on("change", () => onChange());
        emission.addInput(this.config.emission, "lifetime_variation", { label: "life variation", min: 0, max: 0.9, step: 0.01 }).on("change", () => onChange());
        emission.addInput(this.config.emission, "offset_right", { label: "offset right", min: -2, max: 2, step: 0.001 }).on("change", () => onChange());
        emission.addInput(this.config.emission, "offset_up", { label: "offset up", min: -2, max: 2, step: 0.001 }).on("change", () => onChange());
        emission.addInput(this.config.emission, "offset_back", { label: "offset back", min: -2, max: 2, step: 0.001 }).on("change", () => onChange());
        emission.addInput(this.config.emission, "reset_distance", { label: "teleport reset", min: 0.1, max: 100, step: 0.1 }).on("change", () => onChange());

        const flow = folder.addFolder({ title: "Flow", expanded: false });
        flow.addInput(this.config.flow, "speed", { min: 0, max: 5, step: 0.01 }).on("change", () => onChange());
        flow.addInput(this.config.flow, "curl_strength", { label: "curl strength", min: 0, max: 0.1, step: 0.0001 }).on("change", () => onChange());
        flow.addInput(this.config.flow, "curl_scale", { label: "curl scale", min: 0.01, max: 20, step: 0.01 }).on("change", () => onChange());
        flow.addInput(this.config.flow, "curl_speed", { label: "curl speed", min: -5, max: 5, step: 0.01 }).on("change", () => onChange());
        flow.addInput(this.config.flow, "turbulence", { min: 0, max: 1, step: 0.01 }).on("change", () => onChange());
        flow.addInput(this.config.flow, "radial_speed", { label: "radial", min: -2, max: 2, step: 0.001 }).on("change", () => onChange());
        flow.addInput(this.config.flow, "velocity_inherit", { label: "inherit velocity", min: -1, max: 1, step: 0.001 }).on("change", () => onChange());
        flow.addInput(this.config.flow, "attraction", { min: -3, max: 3, step: 0.001 }).on("change", () => onChange());
        flow.addInput(this.config.flow, "direction_x", { label: "direction X", min: -3, max: 3, step: 0.001 }).on("change", () => onChange());
        flow.addInput(this.config.flow, "direction_y", { label: "direction Y", min: -3, max: 3, step: 0.001 }).on("change", () => onChange());
        flow.addInput(this.config.flow, "direction_z", { label: "direction Z", min: -3, max: 3, step: 0.001 }).on("change", () => onChange());

        const appearance = folder.addFolder({ title: "Appearance", expanded: false });
        appearance.addInput(this.config.appearance, "color_start", { label: "start color" }).on("change", () => onChange());
        appearance.addInput(this.config.appearance, "color_end", { label: "end color" }).on("change", () => onChange());
        appearance.addInput(this.config.appearance, "color_speed", { label: "speed color" }).on("change", () => onChange());
        appearance.addInput(this.config.appearance, "speed_color_mix", { label: "speed color mix", min: 0, max: 1, step: 0.01 }).on("change", () => onChange());
        appearance.addInput(this.config.appearance, "opacity", { min: 0, max: 1, step: 0.01 }).on("change", () => onChange());
        appearance.addInput(this.config.appearance, "width", { min: 0.001, max: 0.5, step: 0.001 }).on("change", () => onChange());
        appearance.addInput(this.config.appearance, "fade_in", { label: "fade in", min: 0.001, max: 1, step: 0.001 }).on("change", () => onChange());
        appearance.addInput(this.config.appearance, "fade_out", { label: "fade out", min: 0.001, max: 1, step: 0.001 }).on("change", () => onChange());
        appearance.addInput(this.config.appearance, "blend", { options: { Additive: "additive", Alpha: "alpha" } }).on("change", () => onChange());
        appearance.addInput(this.config.appearance, "depth_test", { label: "depth test" }).on("change", () => onChange());

        const trail = folder.addFolder({ title: "Trail", expanded: false });
        trail.addInput(this.config.trail, "base_length", { label: "base length", min: 0, max: 2, step: 0.001 }).on("change", () => onChange());
        trail.addInput(this.config.trail, "speed_length", { label: "from speed", min: 0, max: 4, step: 0.001 }).on("change", () => onChange());
        trail.addInput(this.config.trail, "motion_mix", { label: "hero direction", min: 0, max: 1, step: 0.01 }).on("change", () => onChange());
        trail.addInput(this.config.trail, "boost_multiplier", { label: "boost", min: 0, max: 5, step: 0.01 }).on("change", () => onChange());
        return folder;
    }

    update(renderer: WebGLRenderer, delta: number, elapsed: number, hero: Hero | null) {
        this.visible = this.config.enabled;
        if (!this.config.enabled || !hero) {
            this.releaseHeavyResources();
            return;
        }

        const animationState = hero.getFlightVisualState();
        const emitting = !this.config.flight_only || animationState.flying || animationState.takingOff;
        this._resolveEmitter(hero);
        if (this._hasPreviousEmitter && this._previousEmitter.distanceTo(this._emitter) > this.config.emission.reset_distance) {
            this._needsReset = true;
        }
        this._previousEmitter.copy(this._emitter);
        this._hasPreviousEmitter = true;

        if (emitting) this._lastEmissionTime = elapsed;
        const fadeDuration = this.config.emission.lifetime * (1 + this.config.emission.lifetime_variation) + 0.1;
        const particlesCanBeAlive = emitting || elapsed - this._lastEmissionTime <= fadeDuration;
        if (!this._readTarget && !emitting) return;
        if (!particlesCanBeAlive) {
            if (this._particleMesh) this._particleMesh.visible = false;
            return;
        }
        if (!this._ensureResources(renderer)) return;

        const safeDelta = Math.max(0, Math.min(0.05, Number(delta) || 0));
        this._applySimulationUniforms(safeDelta, elapsed, emitting);
        this._runSimulation(renderer);
        this._applyRenderUniforms(safeDelta, animationState.speed01, animationState.boosting);
        if (this._particleMesh) this._particleMesh.visible = true;
    }

    releaseHeavyResources() {
        this._particleMesh?.removeFromParent();
        this._particleMesh?.geometry.dispose();
        this._renderMaterial?.dispose();
        this._simulationQuad?.geometry.dispose();
        this._simulationMaterial?.dispose();
        this._readTarget?.dispose();
        this._writeTarget?.dispose();
        this._particleMesh = null;
        this._renderMaterial = null;
        this._simulationQuad = null;
        this._simulationMaterial = null;
        this._simulationScene = null;
        this._simulationCamera = null;
        this._readTarget = null;
        this._writeTarget = null;
        this._resourceQuality = null;
        this._needsReset = true;
        this._hasPreviousEmitter = false;
    }

    dispose() {
        this.releaseHeavyResources();
        this.removeFromParent();
    }

    private _normalizeConfigInPlace() {
        const next = normalizeHeroSpiritConfig(this.config);
        this.config.enabled = next.enabled;
        this.config.flight_only = next.flight_only;
        this.config.quality = next.quality;
        this.config.density = next.density;
        Object.assign(this.config.emission, next.emission);
        Object.assign(this.config.flow, next.flow);
        Object.assign(this.config.appearance, next.appearance);
        Object.assign(this.config.trail, next.trail);
    }

    private _resolveEmitter(hero: Hero) {
        const interaction = hero.getGrassInteractionState();
        const height = Math.max(0.001, interaction.boundsHeight ?? interaction.height ?? 0.35);
        const depth = Math.max(0.001, interaction.boundsDepth ?? 0.32);
        this._right.copy(interaction.up).cross(interaction.forward).normalize();
        this._localEmitter.copy(interaction.position)
            .addScaledVector(this._right, this.config.emission.offset_right)
            .addScaledVector(interaction.up, height * 0.55 + this.config.emission.offset_up)
            .addScaledVector(interaction.forward, -(depth * 0.42 + this.config.emission.offset_back));
        hero.getSkyMotionVelocity(this._heroVelocity);
        this._localVelocityPoint.copy(this._localEmitter).add(this._heroVelocity);

        hero.updateWorldMatrix(true, false);
        this.updateWorldMatrix(true, false);
        this._worldEmitter.copy(this._localEmitter);
        this._worldVelocityPoint.copy(this._localVelocityPoint);
        hero.localToWorld(this._worldEmitter);
        hero.localToWorld(this._worldVelocityPoint);
        this._emitter.copy(this._worldEmitter);
        this.worldToLocal(this._emitter);
        this._heroVelocity.copy(this._worldVelocityPoint);
        this.worldToLocal(this._heroVelocity);
        this._heroVelocity.sub(this._emitter);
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
        if (this._readTarget && this._writeTarget && this._resourceQuality === this.config.quality) return true;
        this.releaseHeavyResources();
        const [width, height] = HERO_SPIRIT_QUALITY_SIZE[this.config.quality];
        this._readTarget = this._createTarget(width, height);
        this._writeTarget = this._createTarget(width, height);
        this._simulationScene = new Scene();
        this._simulationCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this._simulationMaterial = this._createSimulationMaterial();
        this._simulationQuad = new Mesh(new PlaneGeometry(2, 2), this._simulationMaterial);
        this._simulationScene.add(this._simulationQuad);
        this._renderMaterial = this._createRenderMaterial();
        this._particleMesh = new Mesh(this._createParticleGeometry(width, height), this._renderMaterial);
        this._particleMesh.name = "hero_spirit_particles";
        this._particleMesh.frustumCulled = false;
        this._particleMesh.renderOrder = 6;
        this.add(this._particleMesh);
        this._resourceQuality = this.config.quality;
        this._needsReset = true;
        return true;
    }

    private _supportsRenderer(renderer: WebGLRenderer) {
        const vertexTextures = renderer.capabilities.maxVertexTextures > 0;
        const halfFloat = renderer.capabilities.isWebGL2
            || renderer.extensions.has("OES_texture_half_float")
            || renderer.extensions.has("EXT_color_buffer_half_float");
        return vertexTextures && halfFloat;
    }

    private _createTarget(width: number, height: number) {
        const target = new WebGLRenderTarget(width, height, {
            type: HalfFloatType,
            format: RGBAFormat,
            minFilter: NearestFilter,
            magFilter: NearestFilter,
            depthBuffer: false,
            stencilBuffer: false,
        });
        target.texture.generateMipmaps = false;
        target.texture.name = "hero_spirit_positions";
        return target;
    }

    private _createSimulationMaterial() {
        return new ShaderMaterial({
            uniforms: {
                uPositions: { value: this._readTarget?.texture ?? null },
                uDelta: { value: 0 },
                uTime: { value: 0 },
                uReset: { value: 1 },
                uEmit: { value: 0 },
                uDensity: { value: this.config.density },
                uLifetime: { value: this.config.emission.lifetime },
                uLifetimeVariation: { value: this.config.emission.lifetime_variation },
                uRadius: { value: this.config.emission.radius },
                uEmitter: { value: this._emitter.clone() },
                uHeroVelocity: { value: this._heroVelocity.clone() },
                uFlowSpeed: { value: this.config.flow.speed },
                uCurlStrength: { value: this.config.flow.curl_strength },
                uCurlScale: { value: this.config.flow.curl_scale },
                uCurlSpeed: { value: this.config.flow.curl_speed },
                uTurbulence: { value: this.config.flow.turbulence },
                uRadialSpeed: { value: this.config.flow.radial_speed },
                uVelocityInherit: { value: this.config.flow.velocity_inherit },
                uAttraction: { value: this.config.flow.attraction },
                uFlowDirection: { value: this._flowDirection.clone() },
            },
            vertexShader: SIMULATION_VERTEX,
            fragmentShader: SIMULATION_FRAGMENT,
            depthTest: false,
            depthWrite: false,
            transparent: false,
            blending: NormalBlending,
        });
    }

    private _createRenderMaterial() {
        this._colorStart.set(this.config.appearance.color_start);
        this._colorEnd.set(this.config.appearance.color_end);
        this._colorSpeed.set(this.config.appearance.color_speed);
        return new ShaderMaterial({
            uniforms: {
                uPositions: { value: this._readTarget?.texture ?? null },
                uPreviousPositions: { value: this._writeTarget?.texture ?? null },
                uHeroVelocity: { value: this._heroVelocity.clone() },
                uDelta: { value: 0 },
                uDensity: { value: this.config.density },
                uWidth: { value: this.config.appearance.width },
                uTrailBase: { value: this.config.trail.base_length },
                uTrailSpeed: { value: this.config.trail.speed_length },
                uMotionMix: { value: this.config.trail.motion_mix },
                uSpeed01: { value: 0 },
                uBoost: { value: this.config.trail.boost_multiplier },
                uColorStart: { value: this._colorStart.clone() },
                uColorEnd: { value: this._colorEnd.clone() },
                uColorSpeed: { value: this._colorSpeed.clone() },
                uSpeedColorMix: { value: this.config.appearance.speed_color_mix },
                uOpacity: { value: this.config.appearance.opacity },
                uFadeIn: { value: this.config.appearance.fade_in },
                uFadeOut: { value: this.config.appearance.fade_out },
            },
            vertexShader: RENDER_VERTEX,
            fragmentShader: RENDER_FRAGMENT,
            transparent: true,
            depthWrite: false,
            depthTest: this.config.appearance.depth_test,
            side: DoubleSide,
            blending: this.config.appearance.blend === "additive" ? AdditiveBlending : NormalBlending,
        });
    }

    private _createParticleGeometry(width: number, height: number) {
        const count = width * height;
        const positions = new Float32Array(count * 3 * 3);
        const particleUvs = new Float32Array(count * 3 * 2);
        const corners = new Float32Array(count * 3 * 2);
        const triangle = [0, 0.24, -0.52, -1, 0.52, -1];
        for (let index = 0; index < count; index++) {
            const x = index % width;
            const y = Math.floor(index / width);
            const u = (x + 0.5) / width;
            const v = (y + 0.5) / height;
            for (let vertex = 0; vertex < 3; vertex++) {
                const uvOffset = (index * 3 + vertex) * 2;
                particleUvs[uvOffset] = u;
                particleUvs[uvOffset + 1] = v;
                corners[uvOffset] = triangle[vertex * 2];
                corners[uvOffset + 1] = triangle[vertex * 2 + 1];
            }
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        geometry.setAttribute("aParticleUv", new Float32BufferAttribute(particleUvs, 2));
        geometry.setAttribute("aCorner", new Float32BufferAttribute(corners, 2));
        return geometry;
    }

    private _applySimulationUniforms(delta: number, elapsed: number, emitting: boolean) {
        if (!this._simulationMaterial) return;
        const uniforms = this._simulationMaterial.uniforms;
        this._flowDirection.set(
            this.config.flow.direction_x,
            this.config.flow.direction_y,
            this.config.flow.direction_z,
        );
        uniforms.uPositions.value = this._readTarget?.texture ?? null;
        uniforms.uDelta.value = delta;
        uniforms.uTime.value = elapsed;
        uniforms.uReset.value = this._needsReset ? 1 : 0;
        uniforms.uEmit.value = emitting ? 1 : 0;
        uniforms.uDensity.value = this.config.density;
        uniforms.uLifetime.value = this.config.emission.lifetime;
        uniforms.uLifetimeVariation.value = this.config.emission.lifetime_variation;
        uniforms.uRadius.value = this.config.emission.radius;
        uniforms.uEmitter.value.copy(this._emitter);
        uniforms.uHeroVelocity.value.copy(this._heroVelocity);
        uniforms.uFlowSpeed.value = this.config.flow.speed;
        uniforms.uCurlStrength.value = this.config.flow.curl_strength;
        uniforms.uCurlScale.value = this.config.flow.curl_scale;
        uniforms.uCurlSpeed.value = this.config.flow.curl_speed;
        uniforms.uTurbulence.value = this.config.flow.turbulence;
        uniforms.uRadialSpeed.value = this.config.flow.radial_speed;
        uniforms.uVelocityInherit.value = this.config.flow.velocity_inherit;
        uniforms.uAttraction.value = this.config.flow.attraction;
        uniforms.uFlowDirection.value.copy(this._flowDirection);
    }

    private _runSimulation(renderer: WebGLRenderer) {
        if (!this._simulationScene || !this._simulationCamera || !this._readTarget || !this._writeTarget) return;
        const previousTarget = renderer.getRenderTarget();
        const previousXrEnabled = renderer.xr.enabled;
        const previousAutoClear = renderer.autoClear;
        try {
            renderer.xr.enabled = false;
            renderer.autoClear = false;
            renderer.setRenderTarget(this._writeTarget);
            renderer.render(this._simulationScene, this._simulationCamera);
        } finally {
            renderer.setRenderTarget(previousTarget);
            renderer.autoClear = previousAutoClear;
            renderer.xr.enabled = previousXrEnabled;
        }
        const previous = this._readTarget;
        this._readTarget = this._writeTarget;
        this._writeTarget = previous;
        this._needsReset = false;
    }

    private _applyRenderUniforms(delta: number, speed01: number, boosting: boolean) {
        if (!this._renderMaterial) return;
        const uniforms = this._renderMaterial.uniforms;
        this._colorStart.set(this.config.appearance.color_start);
        this._colorEnd.set(this.config.appearance.color_end);
        this._colorSpeed.set(this.config.appearance.color_speed);
        uniforms.uPositions.value = this._readTarget?.texture ?? null;
        uniforms.uPreviousPositions.value = this._writeTarget?.texture ?? null;
        uniforms.uHeroVelocity.value.copy(this._heroVelocity);
        uniforms.uDelta.value = delta;
        uniforms.uDensity.value = this.config.density;
        uniforms.uWidth.value = this.config.appearance.width;
        uniforms.uTrailBase.value = this.config.trail.base_length;
        uniforms.uTrailSpeed.value = this.config.trail.speed_length;
        uniforms.uMotionMix.value = this.config.trail.motion_mix;
        uniforms.uSpeed01.value = Math.max(0, Math.min(1, speed01));
        uniforms.uBoost.value = boosting ? this.config.trail.boost_multiplier : 1;
        uniforms.uColorStart.value.copy(this._colorStart);
        uniforms.uColorEnd.value.copy(this._colorEnd);
        uniforms.uColorSpeed.value.copy(this._colorSpeed);
        uniforms.uSpeedColorMix.value = this.config.appearance.speed_color_mix;
        uniforms.uOpacity.value = this.config.appearance.opacity;
        uniforms.uFadeIn.value = this.config.appearance.fade_in;
        uniforms.uFadeOut.value = this.config.appearance.fade_out;
        this._renderMaterial.depthTest = this.config.appearance.depth_test;
        this._renderMaterial.blending = this.config.appearance.blend === "additive" ? AdditiveBlending : NormalBlending;
    }
}
