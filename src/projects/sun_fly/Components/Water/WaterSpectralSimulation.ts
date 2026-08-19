import {
    ClampToEdgeWrapping,
    DataTexture,
    FloatType,
    LinearFilter,
    Mesh,
    NearestFilter,
    NoBlending,
    OrthographicCamera,
    PlaneGeometry,
    RawShaderMaterial,
    RepeatWrapping,
    RGBAFormat,
    Scene,
    Texture,
    Vector2,
    WebGLRenderTarget,
    type WebGLRenderer,
} from "three";

/**
 * Three.js port of David Li's dli/waves spectral simulation (MIT).
 * One global simulation is shared by every Water chunk; chunks only sample the
 * resulting periodic displacement/normal textures. See LICENSE.dli-waves.txt.
 */

const FULLSCREEN_VERTEX = require("./shaders/spectral/fullscreen.vert.glsl");
const INITIAL_SPECTRUM_FRAGMENT = require("./shaders/spectral/initial_spectrum.frag.glsl");
const PHASE_FRAGMENT = require("./shaders/spectral/phase.frag.glsl");
const SPECTRUM_FRAGMENT = require("./shaders/spectral/spectrum.frag.glsl");
const SUBTRANSFORM_FRAGMENT = require("./shaders/spectral/subtransform.frag.glsl");
const NORMAL_FRAGMENT = require("./shaders/spectral/normal.frag.glsl");

export type WaterSpectralOptions = {
    enabled: boolean;
    resolution: number;
    size: number;
    windX: number;
    windZ: number;
    choppiness: number;
    timeScale: number;
};

type TargetSet = {
    initialSpectrum: WebGLRenderTarget;
    phaseA: WebGLRenderTarget;
    phaseB: WebGLRenderTarget;
    spectrum: WebGLRenderTarget;
    fftA: WebGLRenderTarget;
    fftB: WebGLRenderTarget;
    displacement: WebGLRenderTarget;
    normal: WebGLRenderTarget;
};

const DEFAULTS: WaterSpectralOptions = {
    enabled: true,
    resolution: 512,
    size: 250,
    windX: 10,
    windZ: 10,
    choppiness: 1.5,
    timeScale: 1,
};

const normalizeResolution = (value: number) => {
    if (value >= 384) return 512;
    if (value >= 192) return 256;
    return 128;
};

const makeMaterial = (
    name: string,
    fragmentShader: string,
    uniforms: Record<string, { value: any }>,
    defines?: Record<string, number>,
) => {
    const material = new RawShaderMaterial({
        name,
        vertexShader: FULLSCREEN_VERTEX,
        fragmentShader,
        uniforms,
        defines,
        depthTest: false,
        depthWrite: false,
        blending: NoBlending,
    });
    return material;
};

export class WaterSpectralSimulation {
    private _options: WaterSpectralOptions = { ...DEFAULTS };
    private readonly _scene = new Scene();
    private readonly _camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private readonly _quad: Mesh;
    private readonly _materials: RawShaderMaterial[];
    private readonly _initialMaterial: RawShaderMaterial;
    private readonly _phaseMaterial: RawShaderMaterial;
    private readonly _spectrumMaterial: RawShaderMaterial;
    private readonly _fftHorizontalMaterial: RawShaderMaterial;
    private readonly _fftVerticalMaterial: RawShaderMaterial;
    private readonly _normalMaterial: RawShaderMaterial;
    private _targets: TargetSet | null = null;
    private _phaseSeed: DataTexture | null = null;
    private _phaseLatestIsA = false;
    private _phaseSeedActive = true;
    private _builtResolution = 0;
    private _spectrumDirty = true;
    private _failedReason: string | null = null;
    private _ready = false;
    private _lastPasses = 0;
    private _linearFloat = false;

    constructor() {
        this._initialMaterial = makeMaterial("WaterSpectral:InitialSpectrum", INITIAL_SPECTRUM_FRAGMENT, {
            uWind: { value: new Vector2(DEFAULTS.windX, DEFAULTS.windZ) },
            uResolution: { value: DEFAULTS.resolution },
            uSize: { value: DEFAULTS.size },
        });
        this._phaseMaterial = makeMaterial("WaterSpectral:Phase", PHASE_FRAGMENT, {
            uPhases: { value: null },
            uDeltaTime: { value: 0 },
            uResolution: { value: DEFAULTS.resolution },
            uSize: { value: DEFAULTS.size },
        });
        this._spectrumMaterial = makeMaterial("WaterSpectral:Spectrum", SPECTRUM_FRAGMENT, {
            uPhases: { value: null },
            uInitialSpectrum: { value: null },
            uResolution: { value: DEFAULTS.resolution },
            uSize: { value: DEFAULTS.size },
            uChoppiness: { value: DEFAULTS.choppiness },
        });
        const fftUniforms = () => ({
            uInput: { value: null },
            uTransformSize: { value: DEFAULTS.resolution },
            uSubtransformSize: { value: 2 },
        });
        this._fftHorizontalMaterial = makeMaterial(
            "WaterSpectral:FFT-H",
            SUBTRANSFORM_FRAGMENT,
            fftUniforms(),
            { HORIZONTAL: 1 },
        );
        this._fftVerticalMaterial = makeMaterial(
            "WaterSpectral:FFT-V",
            SUBTRANSFORM_FRAGMENT,
            fftUniforms(),
        );
        this._normalMaterial = makeMaterial("WaterSpectral:Normal", NORMAL_FRAGMENT, {
            uDisplacementMap: { value: null },
            uResolution: { value: DEFAULTS.resolution },
            uSize: { value: DEFAULTS.size },
        });
        this._materials = [
            this._initialMaterial,
            this._phaseMaterial,
            this._spectrumMaterial,
            this._fftHorizontalMaterial,
            this._fftVerticalMaterial,
            this._normalMaterial,
        ];
        this._quad = new Mesh(new PlaneGeometry(2, 2), this._phaseMaterial);
        this._quad.frustumCulled = false;
        this._scene.add(this._quad);
    }

    get ready() { return this._ready && !!this._targets; }
    get displacementTexture(): Texture | null { return this._targets?.displacement.texture ?? null; }
    get normalTexture(): Texture | null { return this._targets?.normal.texture ?? null; }
    get lastPasses() { return this._lastPasses; }
    get resolution() { return this._builtResolution || normalizeResolution(this._options.resolution); }
    get status() {
        if (this._failedReason) return `fallback Gerstner · ${this._failedReason}`;
        if (!this._options.enabled) return "Gerstner";
        return this.ready ? `dli/waves FFT ${this.resolution}²` : "dli/waves FFT · init";
    }

    configure(options: WaterSpectralOptions) {
        const resolution = normalizeResolution(options.resolution);
        const size = Math.max(1, options.size);
        const windX = Number.isFinite(options.windX) ? options.windX : DEFAULTS.windX;
        const windZ = Number.isFinite(options.windZ) ? options.windZ : DEFAULTS.windZ;
        const spectrumChanged = size !== this._options.size
            || windX !== this._options.windX
            || windZ !== this._options.windZ;
        if (resolution !== this._options.resolution) {
            this._disposeTargets();
            this._failedReason = null;
        }
        // Mutate the retained object: configure runs every owner frame and must
        // not allocate in steady state.
        this._options.enabled = options.enabled;
        this._options.resolution = resolution;
        this._options.size = size;
        this._options.windX = windX;
        this._options.windZ = windZ;
        this._options.choppiness = Math.max(0, options.choppiness);
        this._options.timeScale = Math.max(0, options.timeScale);
        if (spectrumChanged) this._spectrumDirty = true;
        if (!options.enabled) this._ready = false;
    }

    update(renderer: WebGLRenderer, deltaSeconds: number) {
        this._lastPasses = 0;
        if (!this._options.enabled || this._failedReason) return false;
        if (!renderer.capabilities.isWebGL2 || !renderer.extensions.has("EXT_color_buffer_float")) {
            this._failedReason = "нет WebGL2 float render target";
            this._ready = false;
            return false;
        }
        try {
            this._linearFloat = renderer.extensions.has("OES_texture_float_linear");
            this._ensureTargets();
            const targets = this._targets!;
            const resolution = this._builtResolution;
            const size = this._options.size;
            const previousTarget = renderer.getRenderTarget();
            const previousAutoClear = renderer.autoClear;
            const previousXr = renderer.xr.enabled;
            renderer.xr.enabled = false;
            renderer.autoClear = false;
            try {
                if (this._spectrumDirty) {
                    (this._initialMaterial.uniforms.uWind.value as Vector2).set(this._options.windX, this._options.windZ);
                    this._initialMaterial.uniforms.uResolution.value = resolution;
                    this._initialMaterial.uniforms.uSize.value = size;
                    this._renderPass(renderer, this._initialMaterial, targets.initialSpectrum);
                    this._spectrumDirty = false;
                }

                const phaseSource = this._phaseSeedActive
                    ? this._phaseSeed
                    : (this._phaseLatestIsA ? targets.phaseA.texture : targets.phaseB.texture);
                const phaseTarget = this._phaseSeedActive || !this._phaseLatestIsA
                    ? targets.phaseA
                    : targets.phaseB;
                this._phaseMaterial.uniforms.uPhases.value = phaseSource;
                this._phaseMaterial.uniforms.uDeltaTime.value = Math.min(0.1, Math.max(0, deltaSeconds)) * this._options.timeScale;
                this._phaseMaterial.uniforms.uResolution.value = resolution;
                this._phaseMaterial.uniforms.uSize.value = size;
                this._renderPass(renderer, this._phaseMaterial, phaseTarget);
                this._phaseLatestIsA = phaseTarget === targets.phaseA;
                this._phaseSeedActive = false;

                this._spectrumMaterial.uniforms.uPhases.value = phaseTarget.texture;
                this._spectrumMaterial.uniforms.uInitialSpectrum.value = targets.initialSpectrum.texture;
                this._spectrumMaterial.uniforms.uResolution.value = resolution;
                this._spectrumMaterial.uniforms.uSize.value = size;
                this._spectrumMaterial.uniforms.uChoppiness.value = this._options.choppiness;
                this._renderPass(renderer, this._spectrumMaterial, targets.spectrum);

                const stages = Math.round(Math.log(resolution) / Math.LN2);
                const iterations = stages * 2;
                let input: Texture = targets.spectrum.texture;
                for (let i = 0; i < iterations; i++) {
                    const horizontal = i < stages;
                    const material = horizontal ? this._fftHorizontalMaterial : this._fftVerticalMaterial;
                    const target = i === iterations - 1
                        ? targets.displacement
                        : (i % 2 === 0 ? targets.fftA : targets.fftB);
                    material.uniforms.uInput.value = input;
                    material.uniforms.uTransformSize.value = resolution;
                    material.uniforms.uSubtransformSize.value = Math.pow(2, (i % stages) + 1);
                    this._renderPass(renderer, material, target);
                    input = target.texture;
                }

                this._normalMaterial.uniforms.uDisplacementMap.value = targets.displacement.texture;
                this._normalMaterial.uniforms.uResolution.value = resolution;
                this._normalMaterial.uniforms.uSize.value = size;
                this._renderPass(renderer, this._normalMaterial, targets.normal);
                this._ready = true;
            } finally {
                renderer.setRenderTarget(previousTarget);
                renderer.autoClear = previousAutoClear;
                renderer.xr.enabled = previousXr;
            }
            return true;
        } catch (error) {
            this._failedReason = error instanceof Error ? error.message : "ошибка инициализации GPU";
            this._ready = false;
            this._disposeTargets();
            return false;
        }
    }

    dispose() {
        this._disposeTargets();
        (this._quad.geometry as PlaneGeometry).dispose();
        this._materials.forEach((material) => material.dispose());
    }

    private _renderPass(renderer: WebGLRenderer, material: RawShaderMaterial, target: WebGLRenderTarget) {
        this._quad.material = material;
        renderer.setRenderTarget(target);
        renderer.render(this._scene, this._camera);
        this._lastPasses += 1;
    }

    private _ensureTargets() {
        const resolution = normalizeResolution(this._options.resolution);
        if (this._targets && this._builtResolution === resolution) return;
        this._disposeTargets();
        const makeTarget = (name: string, linear = false, repeat = false) => {
            const target = new WebGLRenderTarget(resolution, resolution, {
                type: FloatType,
                format: RGBAFormat,
                minFilter: linear && this._linearFloat ? LinearFilter : NearestFilter,
                magFilter: linear && this._linearFloat ? LinearFilter : NearestFilter,
                wrapS: repeat ? RepeatWrapping : ClampToEdgeWrapping,
                wrapT: repeat ? RepeatWrapping : ClampToEdgeWrapping,
                depthBuffer: false,
                stencilBuffer: false,
                generateMipmaps: false,
            });
            target.texture.name = `WaterSpectral:${name}`;
            target.texture.generateMipmaps = false;
            return target;
        };
        this._targets = {
            initialSpectrum: makeTarget("InitialSpectrum", false, true),
            phaseA: makeTarget("PhaseA"),
            phaseB: makeTarget("PhaseB"),
            spectrum: makeTarget("Spectrum"),
            fftA: makeTarget("FftA"),
            fftB: makeTarget("FftB"),
            displacement: makeTarget("Displacement", true, true),
            normal: makeTarget("Normal", true, true),
        };
        const phaseData = new Float32Array(resolution * resolution * 4);
        let randomState = 0x6d2b79f5;
        for (let i = 0; i < resolution * resolution; i++) {
            randomState = Math.imul(randomState ^ (randomState >>> 15), 1 | randomState);
            randomState ^= randomState + Math.imul(randomState ^ (randomState >>> 7), 61 | randomState);
            const random01 = ((randomState ^ (randomState >>> 14)) >>> 0) / 4294967296;
            phaseData[i * 4] = random01 * Math.PI * 2;
        }
        this._phaseSeed = new DataTexture(phaseData, resolution, resolution, RGBAFormat, FloatType);
        this._phaseSeed.name = "WaterSpectral:PhaseSeed";
        this._phaseSeed.minFilter = NearestFilter;
        this._phaseSeed.magFilter = NearestFilter;
        this._phaseSeed.wrapS = ClampToEdgeWrapping;
        this._phaseSeed.wrapT = ClampToEdgeWrapping;
        this._phaseSeed.generateMipmaps = false;
        this._phaseSeed.needsUpdate = true;
        this._phaseLatestIsA = false;
        this._phaseSeedActive = true;
        this._builtResolution = resolution;
        this._spectrumDirty = true;
        this._ready = false;
    }

    private _disposeTargets() {
        if (this._targets) {
            Object.values(this._targets).forEach((target) => target.dispose());
            this._targets = null;
        }
        this._phaseSeed?.dispose();
        this._phaseSeed = null;
        this._builtResolution = 0;
        this._ready = false;
    }
}
