import {
    ClampToEdgeWrapping,
    Color,
    HalfFloatType,
    LinearFilter,
    RGBAFormat,
    ShaderMaterial,
    Vector2,
    WebGLRenderer,
    WebGLRenderTarget,
} from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass";

import { StreakConfig } from "./StreakConfig";

const vertexShader = require("./fullscreen.vert");
const prefilterShader = require("./prefilter.frag");
const downsampleShader = require("./downsample.frag");
const upsampleShader = require("./upsample.frag");
const compositeShader = require("./composite.frag");

type StreakMip = {
    down: WebGLRenderTarget;
    up: WebGLRenderTarget | null;
};

export type StreakRuntime = {
    passes: number;
    resolution: string;
    renderMs: number;
};

const createTarget = (width: number, height: number) => new WebGLRenderTarget(width, height, {
    type: HalfFloatType,
    format: RGBAFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    wrapS: ClampToEdgeWrapping,
    wrapT: ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
});

const createMaterial = (fragmentShader: string, uniforms: Record<string, any>) => new ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
});

export class StreakPass extends Pass {
    readonly runtime: StreakRuntime = {
        passes: 0,
        resolution: "0 × 0",
        renderMs: 0,
    };

    private readonly _prefilterMaterial = createMaterial(prefilterShader, {
        tSource: { value: null },
        uSourceTexel: { value: new Vector2(1, 1) },
        uThreshold: { value: 1 },
    });
    private readonly _downsampleMaterial = createMaterial(downsampleShader, {
        tInput: { value: null },
        uInputTexel: { value: new Vector2(1, 1) },
    });
    private readonly _upsampleMaterial = createMaterial(upsampleShader, {
        tInput: { value: null },
        tHigh: { value: null },
        uInputTexel: { value: new Vector2(1, 1) },
        uStretch: { value: 0.75 },
    });
    private readonly _compositeMaterial = createMaterial(compositeShader, {
        tSource: { value: null },
        tStreak: { value: null },
        uStreakTexel: { value: new Vector2(1, 1) },
        uIntensity: { value: 0.35 },
        uTint: { value: new Color("#8c8cff") },
    });
    private readonly _prefilterQuad = new FullScreenQuad(this._prefilterMaterial);
    private readonly _downsampleQuad = new FullScreenQuad(this._downsampleMaterial);
    private readonly _upsampleQuad = new FullScreenQuad(this._upsampleMaterial);
    private readonly _compositeQuad = new FullScreenQuad(this._compositeMaterial);
    private _config: StreakConfig;
    private _mips: StreakMip[] = [];
    private _baseWidth = 1;
    private _baseHeight = 1;
    private _allocationKey = "";

    constructor(config: StreakConfig) {
        super();
        this._config = config;
        this.setConfig(config);
    }

    setConfig(config: StreakConfig) {
        const previousKey = `${this._config?.budget?.resolutionScale}:${this._config?.budget?.maxLevels}`;
        this._config = config;
        const nextKey = `${config.budget.resolutionScale}:${config.budget.maxLevels}`;
        this.enabled = config.enabled && config.intensity > 0;
        if (previousKey !== nextKey) this._allocationKey = "";
        if (!this.enabled) this._releaseMips();
    }

    override setSize(width: number, height: number) {
        const nextWidth = Math.max(1, Math.floor(width));
        const nextHeight = Math.max(1, Math.floor(height));
        if (nextWidth === this._baseWidth && nextHeight === this._baseHeight) return;
        this._baseWidth = nextWidth;
        this._baseHeight = nextHeight;
        this._allocationKey = "";
    }

    private _releaseMips() {
        this._mips.forEach((mip) => {
            mip.down.dispose();
            mip.up?.dispose();
        });
        this._mips = [];
        this._allocationKey = "";
        this.runtime.passes = 0;
        this.runtime.resolution = "0 × 0";
    }

    private _ensureMips() {
        const scale = this._config.budget.resolutionScale;
        const width = Math.max(4, Math.floor(this._baseWidth * scale));
        const height = Math.max(1, Math.floor(this._baseHeight * scale * 0.5));
        const key = `${width}:${height}:${this._config.budget.maxLevels}`;
        if (key === this._allocationKey && this._mips.length > 0) return;
        this._releaseMips();

        let mipWidth = width;
        for (let level = 0; level < this._config.budget.maxLevels && mipWidth >= 4; level++) {
            this._mips.push({
                down: createTarget(mipWidth, height),
                up: level === 0 ? null : createTarget(mipWidth, height),
            });
            mipWidth = Math.floor(mipWidth / 2);
        }
        this._allocationKey = key;
        this.runtime.resolution = `${width} × ${height}`;
    }

    override render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget) {
        const startedAt = typeof performance !== "undefined" ? performance.now() : 0;
        this._ensureMips();
        if (this._mips.length === 0) return;
        let passes = 0;

        this._prefilterMaterial.uniforms.tSource.value = readBuffer.texture;
        this._prefilterMaterial.uniforms.uSourceTexel.value.set(1 / readBuffer.width, 1 / readBuffer.height);
        this._prefilterMaterial.uniforms.uThreshold.value = this._config.threshold;
        renderer.setRenderTarget(this._mips[0].down);
        renderer.clear();
        this._prefilterQuad.render(renderer);
        passes++;

        for (let level = 1; level < this._mips.length; level++) {
            const previous = this._mips[level - 1].down;
            this._downsampleMaterial.uniforms.tInput.value = previous.texture;
            this._downsampleMaterial.uniforms.uInputTexel.value.set(1 / previous.width, 1 / previous.height);
            renderer.setRenderTarget(this._mips[level].down);
            renderer.clear();
            this._downsampleQuad.render(renderer);
            passes++;
        }

        let last = this._mips[this._mips.length - 1].down;
        for (let level = this._mips.length - 2; level >= 1; level--) {
            const mip = this._mips[level];
            if (!mip.up) continue;
            this._upsampleMaterial.uniforms.tInput.value = last.texture;
            this._upsampleMaterial.uniforms.tHigh.value = mip.down.texture;
            this._upsampleMaterial.uniforms.uInputTexel.value.set(1 / last.width, 1 / last.height);
            this._upsampleMaterial.uniforms.uStretch.value = this._config.stretch;
            renderer.setRenderTarget(mip.up);
            renderer.clear();
            this._upsampleQuad.render(renderer);
            last = mip.up;
            passes++;
        }

        this._compositeMaterial.uniforms.tSource.value = readBuffer.texture;
        this._compositeMaterial.uniforms.tStreak.value = last.texture;
        this._compositeMaterial.uniforms.uStreakTexel.value.set(1 / last.width, 1 / last.height);
        this._compositeMaterial.uniforms.uIntensity.value = this._config.intensity;
        this._compositeMaterial.uniforms.uTint.value.set(this._config.tint);
        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
        if (this.clear) renderer.clear();
        this._compositeQuad.render(renderer);
        passes++;

        this.runtime.passes = passes;
        this.runtime.renderMs = startedAt > 0 && typeof performance !== "undefined"
            ? performance.now() - startedAt
            : 0;
    }

    override dispose() {
        this._releaseMips();
        this._prefilterQuad.dispose();
        this._downsampleQuad.dispose();
        this._upsampleQuad.dispose();
        this._compositeQuad.dispose();
        this._prefilterMaterial.dispose();
        this._downsampleMaterial.dispose();
        this._upsampleMaterial.dispose();
        this._compositeMaterial.dispose();
    }
}
