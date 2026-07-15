import {
    AddEquation,
    BufferGeometry,
    Camera,
    Color,
    CustomBlending,
    Float32BufferAttribute,
    FloatType,
    HalfFloatType,
    LinearFilter,
    LineSegments,
    NoBlending,
    OneFactor,
    OrthographicCamera,
    RGBAFormat,
    Scene,
    ShaderMaterial,
    Texture,
    TextureDataType,
    UniformsUtils,
    Vector2,
    WebGLRenderer,
    WebGLRenderTarget,
} from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass";
import { FXAAShader } from "three/examples/jsm/shaders/FXAAShader";

import { HERO_SPIRIT_MOTION_QUALITY_SCALE } from "./HeroSpiritConfig";
import { HeroSpirit } from "./HeroSpirit";

const FULLSCREEN_VERTEX = `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = vec4(position, 1.0);
    }
`;

const LINES_VERTEX = `
    precision highp float;
    uniform sampler2D baseTexture;
    uniform sampler2D motionTexture;
    uniform vec2 resolution;
    uniform float maxDistance;
    uniform float jitter;
    uniform float motionMultiplier;
    uniform float leaning;
    varying vec3 vColor;
    varying float vRatio;
    varying float vDepth;
    varying vec2 vUv;

    void main() {
        vColor = texture2D(baseTexture, position.xy).rgb;
        float side = step(0.001, position.z);
        vRatio = side;
        vec3 motion = texture2D(motionTexture, position.xy).xyz;
        vDepth = motion.z;
        vec2 offset = motion.xy * resolution * motionMultiplier;
        float offsetDistance = length(offset);
        if (offsetDistance > maxDistance) offset = normalize(offset) * maxDistance;
        vec2 pos = position.xy * 2.0 - 1.0 - offset / resolution * 2.0 * (1.0 - position.z * jitter) * (side - leaning);
        vUv = pos * 0.5 + 0.5;
        gl_Position = vec4(pos, 0.0, 1.0);
    }
`;

const LINES_FRAGMENT = `
    precision highp float;
    uniform sampler2D motionTexture;
    uniform float depthTestEnabled;
    uniform float opacity;
    uniform float leaning;
    uniform float fadeStrength;
    uniform float depthBias;
    varying vec3 vColor;
    varying float vRatio;
    varying float vDepth;
    varying vec2 vUv;

    void main() {
        vec3 motion = texture2D(motionTexture, vUv).xyz;
        float alpha = smoothstep(0.0, leaning, vRatio) * (1.0 - smoothstep(leaning, 1.0, vRatio));
        alpha = pow(alpha, fadeStrength) * opacity;
        if (alpha < 0.00392157) discard;
        float threshold = vDepth * step(0.0001, motion.z);
        alpha *= max(1.0 - depthTestEnabled, smoothstep(threshold - depthBias, threshold, motion.z));
        gl_FragColor = vec4(vColor * alpha, alpha);
    }
`;

const MOTION_COMPOSITE_FRAGMENT = `
    uniform sampler2D baseTexture;
    uniform sampler2D linesTexture;
    uniform float lineAlphaMultiplier;
    varying vec2 vUv;
    void main() {
        vec3 base = texture2D(baseTexture, vUv).rgb;
        vec4 lines = texture2D(linesTexture, vUv);
        vec3 color = (base + lines.rgb * lineAlphaMultiplier) / (lines.a * lineAlphaMultiplier + 1.0);
        gl_FragColor = vec4(color, 1.0);
    }
`;

const BLOOM_BLUR_FRAGMENT = `
    uniform sampler2D baseTexture;
    uniform vec2 delta;
    varying vec2 vUv;
    void main() {
        vec3 color = texture2D(baseTexture, vUv).rgb * 0.1633;
        vec2 d = delta;
        color += texture2D(baseTexture, vUv - d).rgb * 0.1531;
        color += texture2D(baseTexture, vUv + d).rgb * 0.1531;
        d += delta;
        color += texture2D(baseTexture, vUv - d).rgb * 0.12245;
        color += texture2D(baseTexture, vUv + d).rgb * 0.12245;
        d += delta;
        color += texture2D(baseTexture, vUv - d).rgb * 0.0918;
        color += texture2D(baseTexture, vUv + d).rgb * 0.0918;
        d += delta;
        color += texture2D(baseTexture, vUv - d).rgb * 0.051;
        color += texture2D(baseTexture, vUv + d).rgb * 0.051;
        gl_FragColor = vec4(color, 1.0);
    }
`;

const BLOOM_COMPOSITE_FRAGMENT = `
    uniform sampler2D baseTexture;
    uniform sampler2D blurTexture;
    uniform float amount;
    varying vec2 vUv;
    void main() {
        vec3 baseColor = texture2D(baseTexture, vUv).rgb;
        vec3 blurColor = texture2D(blurTexture, vUv).rgb;
        vec3 color = mix(baseColor, 1.0 - ((1.0 - baseColor) * (1.0 - blurColor)), amount);
        gl_FragColor = vec4(color, 1.0);
    }
`;

const FINAL_FRAGMENT = `
    uniform sampler2D baseTexture;
    uniform sampler2D sceneDepth;
    uniform float hasSceneDepth;
    varying vec2 vUv;
    void main() {
        gl_FragColor = texture2D(baseTexture, vUv);
        if (hasSceneDepth > 0.5) gl_FragDepthEXT = texture2D(sceneDepth, vUv).x;
    }
`;

export class HeroSpiritPostPass extends Pass {
    private readonly _motionTarget = this._createTarget(1, 1, FloatType, true);
    private readonly _linesTarget = this._createTarget(1, 1, FloatType, false);
    private readonly _workTargetA = this._createTarget(1, 1, HalfFloatType, false);
    private readonly _workTargetB = this._createTarget(1, 1, HalfFloatType, false);
    private readonly _blurTargetA = this._createTarget(1, 1, HalfFloatType, false);
    private readonly _blurTargetB = this._createTarget(1, 1, HalfFloatType, false);

    private readonly _linesScene = new Scene();
    private readonly _linesCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private readonly _linesGeometry = new BufferGeometry();
    private readonly _linesMaterial = new ShaderMaterial({
        uniforms: {
            baseTexture: { value: null },
            motionTexture: { value: this._motionTarget.texture },
            resolution: { value: new Vector2(1, 1) },
            maxDistance: { value: 120 },
            jitter: { value: 0 },
            fadeStrength: { value: 1 },
            motionMultiplier: { value: 7 },
            depthTestEnabled: { value: 0 },
            opacity: { value: 1 },
            leaning: { value: 0.5 },
            depthBias: { value: 0.002 },
        },
        vertexShader: LINES_VERTEX,
        fragmentShader: LINES_FRAGMENT,
        blending: CustomBlending,
        blendEquation: AddEquation,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        blendEquationAlpha: AddEquation,
        blendSrcAlpha: OneFactor,
        blendDstAlpha: OneFactor,
        depthTest: false,
        depthWrite: false,
        transparent: true,
    });
    private readonly _lines = new LineSegments(this._linesGeometry, this._linesMaterial);

    private readonly _motionCompositeMaterial = this._makeMaterial({
        baseTexture: { value: null },
        linesTexture: { value: this._linesTarget.texture },
        lineAlphaMultiplier: { value: 1 },
    }, MOTION_COMPOSITE_FRAGMENT);
    private readonly _bloomBlurMaterial = this._makeMaterial({
        baseTexture: { value: null },
        delta: { value: new Vector2() },
    }, BLOOM_BLUR_FRAGMENT);
    private readonly _bloomCompositeMaterial = this._makeMaterial({
        baseTexture: { value: null },
        blurTexture: { value: this._blurTargetB.texture },
        amount: { value: 0.3 },
    }, BLOOM_COMPOSITE_FRAGMENT);
    private readonly _fxaaMaterial = new ShaderMaterial({
        uniforms: UniformsUtils.clone(FXAAShader.uniforms),
        vertexShader: FXAAShader.vertexShader,
        fragmentShader: FXAAShader.fragmentShader,
        depthTest: false,
        depthWrite: false,
        blending: NoBlending,
    });
    private readonly _finalMaterial = new ShaderMaterial({
        uniforms: {
            baseTexture: { value: null },
            sceneDepth: { value: null },
            hasSceneDepth: { value: 0 },
        },
        vertexShader: FULLSCREEN_VERTEX,
        fragmentShader: FINAL_FRAGMENT,
        depthTest: false,
        depthWrite: true,
        blending: NoBlending,
    });

    private readonly _motionCompositeQuad = new FullScreenQuad(this._motionCompositeMaterial);
    private readonly _bloomBlurQuad = new FullScreenQuad(this._bloomBlurMaterial);
    private readonly _bloomCompositeQuad = new FullScreenQuad(this._bloomCompositeMaterial);
    private readonly _fxaaQuad = new FullScreenQuad(this._fxaaMaterial);
    private readonly _finalQuad = new FullScreenQuad(this._finalMaterial);

    private _camera: Camera | null = null;
    private _width = 1;
    private _height = 1;
    private _linesScale = -1;
    private _motionResourcesActive = false;
    private _bloomResourcesActive = false;
    private _workTargetBActive = false;

    constructor(private readonly _spirit: HeroSpirit) {
        super();
        this.needsSwap = true;
        this.clear = false;
        this._lines.frustumCulled = false;
        this._linesScene.add(this._lines);
    }

    syncCamera(camera: Camera) {
        this._camera = camera;
    }

    setSize(width: number, height: number) {
        this._width = Math.max(1, Math.floor(width));
        this._height = Math.max(1, Math.floor(height));
        this._workTargetA.setSize(this._width, this._height);
        // Feature-owned RTs remain 1x1 until their feature is actually used.
        // A resize invalidates the motion line grid, but rebuilding waits for
        // Motion Blur so FXAA alone does not allocate its large CPU geometry.
        this._linesScale = -1;
    }

    render(
        renderer: WebGLRenderer,
        writeBuffer: WebGLRenderTarget,
        readBuffer: WebGLRenderTarget,
        deltaTime = 1 / 60,
    ) {
        const camera = this._camera;
        if (!camera || !this._spirit.hasRenderableParticles()) {
            this._renderFinal(renderer, readBuffer.texture, readBuffer.depthTexture ?? null, writeBuffer);
            return;
        }
        const config = this._spirit.config.postprocessing;
        const motionActive = config.motionBlur
            && !(config.motionBlurPause && this._spirit.config.simulator.speed === 0);
        const enabledEffectCount = Number(config.fxaa) + Number(motionActive) + Number(config.bloom);
        this._syncFeatureResources(motionActive, config.bloom, enabledEffectCount > 1);
        const sceneDepth = readBuffer.depthTexture ?? null;
        let source: Texture = readBuffer.texture;
        let workIndex = 0;

        // The Spirit applies its screen passes in this order: FXAA first,
        // then velocity lines, then bloom. Keeping that order matters because
        // bloom must soften both the particles and their motion trails.
        if (config.fxaa) {
            this._fxaaMaterial.uniforms.tDiffuse.value = source;
            this._fxaaMaterial.uniforms.resolution.value.set(1 / this._width, 1 / this._height);
            const target = this._workTargetA;
            this._renderQuad(renderer, this._fxaaQuad, target, true);
            source = target.texture;
            workIndex = 1;
        }

        if (motionActive) {
            this._spirit.renderMotionVectors(
                renderer,
                camera,
                this._motionTarget,
                sceneDepth,
                this._width,
                this._height,
            );
            const fpsRatio = 1 / (Math.max(1 / 60, deltaTime) * 60);
            const lineUniforms = this._linesMaterial.uniforms;
            lineUniforms.baseTexture.value = source;
            lineUniforms.motionTexture.value = this._motionTarget.texture;
            lineUniforms.resolution.value.set(this._width, this._height);
            lineUniforms.maxDistance.value = config.motionMaxDistance;
            lineUniforms.motionMultiplier.value = config.motionMultiplier * fpsRatio;
            lineUniforms.jitter.value = 0;
            lineUniforms.fadeStrength.value = 1;
            // Do not let screen-space streaks paint through the bird/terrain
            // when the camera moves around the character.
            lineUniforms.depthTestEnabled.value = sceneDepth ? 1 : 0;
            lineUniforms.opacity.value = 1;
            lineUniforms.leaning.value = 0.5;
            lineUniforms.depthBias.value = 0.002;
            this._renderLines(renderer);
            this._motionCompositeMaterial.uniforms.baseTexture.value = source;
            this._motionCompositeMaterial.uniforms.linesTexture.value = this._linesTarget.texture;
            this._motionCompositeMaterial.uniforms.lineAlphaMultiplier.value = 1;
            const target = workIndex === 0 ? this._workTargetA : this._workTargetB;
            this._renderQuad(renderer, this._motionCompositeQuad, target, true);
            source = target.texture;
            workIndex = workIndex === 0 ? 1 : 0;
        }

        if (config.bloom) {
            this._bloomBlurMaterial.uniforms.baseTexture.value = source;
            this._bloomBlurMaterial.uniforms.delta.value.set(config.bloomRadius / this._width, 0);
            this._renderQuad(renderer, this._bloomBlurQuad, this._blurTargetA, true);
            this._bloomBlurMaterial.uniforms.baseTexture.value = this._blurTargetA.texture;
            this._bloomBlurMaterial.uniforms.delta.value.set(0, config.bloomRadius / this._height);
            this._renderQuad(renderer, this._bloomBlurQuad, this._blurTargetB, true);
            this._bloomCompositeMaterial.uniforms.baseTexture.value = source;
            this._bloomCompositeMaterial.uniforms.blurTexture.value = this._blurTargetB.texture;
            this._bloomCompositeMaterial.uniforms.amount.value = config.bloomAmount;
            const target = workIndex === 0 ? this._workTargetA : this._workTargetB;
            this._renderQuad(renderer, this._bloomCompositeQuad, target, true);
            source = target.texture;
            workIndex = workIndex === 0 ? 1 : 0;
        }

        this._renderFinal(renderer, source, sceneDepth, writeBuffer);
    }

    dispose() {
        this._motionTarget.dispose();
        this._linesTarget.dispose();
        this._workTargetA.dispose();
        this._workTargetB.dispose();
        this._blurTargetA.dispose();
        this._blurTargetB.dispose();
        this._linesGeometry.dispose();
        this._linesMaterial.dispose();
        this._motionCompositeMaterial.dispose();
        this._bloomBlurMaterial.dispose();
        this._bloomCompositeMaterial.dispose();
        this._fxaaMaterial.dispose();
        this._finalMaterial.dispose();
        this._motionCompositeQuad.dispose();
        this._bloomBlurQuad.dispose();
        this._bloomCompositeQuad.dispose();
        this._fxaaQuad.dispose();
        this._finalQuad.dispose();
    }

    private _makeMaterial(uniforms: Record<string, { value: any }>, fragmentShader: string) {
        return new ShaderMaterial({
            uniforms,
            vertexShader: FULLSCREEN_VERTEX,
            fragmentShader,
            depthTest: false,
            depthWrite: false,
            blending: NoBlending,
        });
    }

    private _createTarget(width: number, height: number, type: TextureDataType, depthBuffer: boolean) {
        const target = new WebGLRenderTarget(width, height, {
            format: RGBAFormat,
            type,
            minFilter: LinearFilter,
            magFilter: LinearFilter,
            depthBuffer,
            stencilBuffer: false,
        });
        target.texture.generateMipmaps = false;
        return target;
    }

    private _syncFeatureResources(motionActive: boolean, bloomActive: boolean, workTargetBActive: boolean) {
        this._resizeTarget(this._workTargetA, this._width, this._height);
        if (workTargetBActive) {
            this._resizeTarget(this._workTargetB, this._width, this._height);
        } else if (this._workTargetBActive) {
            this._resizeTarget(this._workTargetB, 1, 1);
        }
        this._workTargetBActive = workTargetBActive;

        if (motionActive) {
            this._resizeTarget(this._motionTarget, this._width, this._height);
            this._rebuildLinesIfNeeded(false);
        } else if (this._motionResourcesActive) {
            this._resizeTarget(this._motionTarget, 1, 1);
            this._resizeTarget(this._linesTarget, 1, 1);
            // dispose() releases the renderer-owned WebGLBuffer. The geometry
            // object itself remains reusable and will register the next
            // attribute lazily when Motion Blur is enabled again.
            this._linesGeometry.dispose();
            this._linesGeometry.deleteAttribute("position");
            this._linesGeometry.setDrawRange(0, 0);
            this._linesScale = -1;
        }
        this._motionResourcesActive = motionActive;

        if (bloomActive) {
            const blurWidth = Math.max(1, this._width >> 1);
            const blurHeight = Math.max(1, this._height >> 1);
            this._resizeTarget(this._blurTargetA, blurWidth, blurHeight);
            this._resizeTarget(this._blurTargetB, blurWidth, blurHeight);
        } else if (this._bloomResourcesActive) {
            this._resizeTarget(this._blurTargetA, 1, 1);
            this._resizeTarget(this._blurTargetB, 1, 1);
        }
        this._bloomResourcesActive = bloomActive;
    }

    private _resizeTarget(target: WebGLRenderTarget, width: number, height: number) {
        if (target.width === width && target.height === height) return;
        target.setSize(width, height);
    }

    private _rebuildLinesIfNeeded(force: boolean) {
        const scale = HERO_SPIRIT_MOTION_QUALITY_SCALE[this._spirit.config.postprocessing.motionBlurQuality];
        if (!force && Math.abs(scale - this._linesScale) < 0.000001) return;
        this._linesScale = scale;
        const width = Math.max(1, Math.floor(this._width * scale));
        const height = Math.max(1, Math.floor(this._height * scale));
        this._linesTarget.setSize(width, height);
        if (this._linesGeometry.getAttribute("position")) {
            this._linesGeometry.dispose();
        }
        const amount = width * height;
        const positions = new Float32Array(amount * 6);
        for (let index = 0; index < amount; index++) {
            const offset = index * 6;
            const x = index % width;
            const y = Math.floor(index / width);
            positions[offset] = positions[offset + 3] = (x + 0.5) / width;
            positions[offset + 1] = positions[offset + 4] = (y + 0.5) / height;
            positions[offset + 2] = 0;
            positions[offset + 5] = 0.001 + 0.999 * Math.random();
        }
        this._linesGeometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        this._linesGeometry.setDrawRange(0, amount * 2);
    }

    private _renderLines(renderer: WebGLRenderer) {
        const previousTarget = renderer.getRenderTarget();
        const previousColor = renderer.getClearColor(new Color());
        const previousAlpha = renderer.getClearAlpha();
        try {
            renderer.setClearColor(0x000000, 0);
            renderer.setRenderTarget(this._linesTarget);
            renderer.clear(true, false, false);
            renderer.render(this._linesScene, this._linesCamera);
        } finally {
            renderer.setRenderTarget(previousTarget);
            renderer.setClearColor(previousColor, previousAlpha);
        }
    }

    private _renderQuad(renderer: WebGLRenderer, quad: FullScreenQuad, target: WebGLRenderTarget | null, clear: boolean) {
        renderer.setRenderTarget(target);
        if (clear) renderer.clear(true, false, false);
        quad.render(renderer);
    }

    private _renderFinal(
        renderer: WebGLRenderer,
        source: Texture,
        sceneDepth: Texture | null,
        writeBuffer: WebGLRenderTarget,
    ) {
        this._finalMaterial.uniforms.baseTexture.value = source;
        this._finalMaterial.uniforms.sceneDepth.value = sceneDepth;
        this._finalMaterial.uniforms.hasSceneDepth.value = sceneDepth ? 1 : 0;
        this._finalMaterial.depthWrite = sceneDepth != null;
        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
        if (this.clear) renderer.clear(true, true, false);
        this._finalQuad.render(renderer);
    }
}
