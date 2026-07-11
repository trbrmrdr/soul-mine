import {
    BasicDepthPacking,
    Camera,
    Color,
    DepthTexture,
    MeshDepthMaterial,
    MeshNormalMaterial,
    NearestFilter,
    Scene,
    ShaderMaterial,
    UnsignedShortType,
    Vector2,
    WebGLRenderer,
    WebGLRenderTarget,
} from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass";

import { RecolorConfig, RecolorDitherType, RecolorEdgeSource } from "./RecolorConfig";

const vertexShader = require("./fullscreen.vert");
const fragmentShader = require("./recolor.frag");

export type RecolorRuntime = {
    source: RecolorEdgeSource;
    auxiliaryPasses: number;
    renderMs: number;
};

const DITHER_INDEX: Record<RecolorDitherType, number> = {
    "2x2": 0,
    "3x3": 1,
    "4x4": 2,
    "8x8": 3,
};

const EDGE_INDEX: Record<RecolorEdgeSource, number> = {
    color: 0,
    depth: 1,
    normal: 2,
};

export class RecolorPass extends Pass {
    readonly runtime: RecolorRuntime = {
        source: "color",
        auxiliaryPasses: 0,
        renderMs: 0,
    };

    private readonly _material: ShaderMaterial;
    private readonly _quad: FullScreenQuad;
    private readonly _depthMaterial = new MeshDepthMaterial({ depthPacking: BasicDepthPacking });
    private readonly _normalMaterial = new MeshNormalMaterial();
    private readonly _depthTarget: WebGLRenderTarget;
    private readonly _normalTarget: WebGLRenderTarget;
    private readonly _clearColor = new Color();
    private _config: RecolorConfig;
    private _width = 1;
    private _height = 1;
    private _auxWidth = 1;
    private _auxHeight = 1;

    constructor(
        private readonly _scene: Scene,
        private readonly _getCamera: () => Camera,
        config: RecolorConfig,
    ) {
        super();
        this._config = config;
        this._depthTarget = new WebGLRenderTarget(1, 1, {
            minFilter: NearestFilter,
            magFilter: NearestFilter,
            depthBuffer: true,
            stencilBuffer: false,
        });
        this._depthTarget.depthTexture = new DepthTexture(1, 1, UnsignedShortType);
        this._depthTarget.depthTexture.minFilter = NearestFilter;
        this._depthTarget.depthTexture.magFilter = NearestFilter;
        this._normalTarget = new WebGLRenderTarget(1, 1, {
            minFilter: NearestFilter,
            magFilter: NearestFilter,
            depthBuffer: true,
            stencilBuffer: false,
        });

        this._material = new ShaderMaterial({
            uniforms: {
                tDiffuse: { value: null },
                tDepth: { value: this._depthTarget.depthTexture },
                tNormal: { value: this._normalTarget.texture },
                uResolution: { value: new Vector2(1, 1) },
                uCameraNear: { value: 0.01 },
                uCameraFar: { value: 20000 },
                uIsPerspective: { value: 1 },
                uGradientColors: { value: Array.from({ length: 8 }, () => new Color()) },
                uGradientPositions: { value: new Array(8).fill(0) },
                uGradientCount: { value: 4 },
                uGradientMode: { value: 0 },
                uFillOpacity: { value: 0 },
                uEdgeSource: { value: 0 },
                uEdgeColor: { value: new Color() },
                uEdgeOpacity: { value: 0 },
                uEdgeThreshold: { value: 0.2 },
                uEdgeContrast: { value: 0.5 },
                uDitherType: { value: 2 },
                uDitherStrength: { value: 0 },
            },
            vertexShader,
            fragmentShader,
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
        });
        this._quad = new FullScreenQuad(this._material);
        this.setConfig(config);
    }

    setConfig(config: RecolorConfig) {
        this._config = config;
        this.enabled = config.enabled && (config.fill.opacity > 0 || config.edge.opacity > 0);
    }

    override setSize(width: number, height: number) {
        this._width = Math.max(1, Math.floor(width));
        this._height = Math.max(1, Math.floor(height));
    }

    private _ensureAuxiliarySize() {
        if (this._auxWidth === this._width && this._auxHeight === this._height) return;
        this._auxWidth = this._width;
        this._auxHeight = this._height;
        this._depthTarget.setSize(this._width, this._height);
        this._normalTarget.setSize(this._width, this._height);
    }

    private _renderSurface(renderer: WebGLRenderer, target: WebGLRenderTarget, material: MeshDepthMaterial | MeshNormalMaterial) {
        const camera = this._getCamera();
        const override = this._scene.overrideMaterial;
        const background = this._scene.background;
        const clearAlpha = renderer.getClearAlpha();
        renderer.getClearColor(this._clearColor);
        this._scene.overrideMaterial = material;
        this._scene.background = null;
        renderer.setClearColor(0x000000, 0);
        renderer.setRenderTarget(target);
        renderer.clear(true, true, true);
        renderer.render(this._scene, camera);
        this._scene.overrideMaterial = override;
        this._scene.background = background;
        renderer.setClearColor(this._clearColor, clearAlpha);
    }

    private _syncUniforms(readBuffer: WebGLRenderTarget) {
        const config = this._config;
        const camera = this._getCamera() as Camera & { near?: number; far?: number; isPerspectiveCamera?: boolean };
        const uniforms = this._material.uniforms;
        uniforms.tDiffuse.value = readBuffer.texture;
        uniforms.tDepth.value = this._depthTarget.depthTexture;
        uniforms.tNormal.value = this._normalTarget.texture;
        uniforms.uResolution.value.set(readBuffer.width, readBuffer.height);
        uniforms.uCameraNear.value = Number(camera.near) || 0.01;
        uniforms.uCameraFar.value = Number(camera.far) || 20000;
        uniforms.uIsPerspective.value = camera.isPerspectiveCamera ? 1 : 0;
        uniforms.uGradientCount.value = config.gradient.count;
        uniforms.uGradientMode.value = config.gradient.mode === "fixed" ? 1 : 0;
        uniforms.uFillOpacity.value = config.fill.opacity;
        uniforms.uEdgeSource.value = EDGE_INDEX[config.edge.source];
        uniforms.uEdgeColor.value.set(config.edge.color);
        uniforms.uEdgeOpacity.value = config.edge.opacity;
        uniforms.uEdgeThreshold.value = config.edge.threshold;
        uniforms.uEdgeContrast.value = config.edge.contrast;
        uniforms.uDitherType.value = DITHER_INDEX[config.dither.type];
        uniforms.uDitherStrength.value = config.dither.strength;

        const sourceIndices = config.gradient.count === 4 ? [0, 2, 4, 7] : [0, 1, 2, 3, 4, 5, 6, 7];
        const colors = uniforms.uGradientColors.value as Color[];
        const positions = uniforms.uGradientPositions.value as number[];
        sourceIndices.forEach((sourceIndex, packedIndex) => {
            const key = config.gradient.keys[sourceIndex];
            colors[packedIndex].set(key.color);
            positions[packedIndex] = key.position;
        });
    }

    override render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget) {
        const startedAt = typeof performance !== "undefined" ? performance.now() : 0;
        const source = this._config.edge.source;
        let auxiliaryPasses = 0;
        if (this._config.edge.opacity > 0 && source !== "color") {
            this._ensureAuxiliarySize();
            if (source === "depth") this._renderSurface(renderer, this._depthTarget, this._depthMaterial);
            else this._renderSurface(renderer, this._normalTarget, this._normalMaterial);
            auxiliaryPasses = 1;
        }

        this._syncUniforms(readBuffer);
        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
        if (this.clear) renderer.clear();
        this._quad.render(renderer);

        this.runtime.source = source;
        this.runtime.auxiliaryPasses = auxiliaryPasses;
        this.runtime.renderMs = startedAt > 0 && typeof performance !== "undefined"
            ? performance.now() - startedAt
            : 0;
    }

    override dispose() {
        this._quad.dispose();
        this._material.dispose();
        this._depthMaterial.dispose();
        this._normalMaterial.dispose();
        this._depthTarget.dispose();
        this._normalTarget.dispose();
    }
}
