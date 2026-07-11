import { Clock, ShaderMaterial, Vector2, WebGLRenderer, WebGLRenderTarget } from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass";

import { GlitchConfig } from "./GlitchConfig";

const vertexShader = require("./fullscreen.vert");
const fragmentShader = require("./glitch.frag");

export type GlitchRuntime = {
    seed: number;
    jumpPhase: number;
    renderMs: number;
};

export class GlitchPass extends Pass {
    readonly runtime: GlitchRuntime = {
        seed: 0,
        jumpPhase: 0,
        renderMs: 0,
    };

    private readonly _clock = new Clock();
    private readonly _material: ShaderMaterial;
    private readonly _quad: FullScreenQuad;
    private _config: GlitchConfig;
    private _elapsed = 0;
    private _jumpTime = 0;
    private _blockTime = 0;
    private _blockSeed1 = 71;
    private _blockSeed2 = 113;
    private _blockStride = 1;

    constructor(config: GlitchConfig) {
        super();
        this._config = config;
        this._material = new ShaderMaterial({
            uniforms: {
                tDiffuse: { value: null },
                uResolution: { value: new Vector2(1, 1) },
                uSeed: { value: 0 },
                uBlockStrength: { value: 0 },
                uBlockStride: { value: 1 },
                uBlockSeed1: { value: 71 },
                uBlockSeed2: { value: 113 },
                uDrift: { value: new Vector2() },
                uJitter: { value: new Vector2() },
                uJump: { value: new Vector2() },
                uShake: { value: 0 },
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

    setConfig(config: GlitchConfig) {
        this._config = config;
        const strength = config.block + config.drift + config.jitter + config.jump + config.shake;
        this.enabled = config.enabled && strength > 0;
    }

    override render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget) {
        const startedAt = typeof performance !== "undefined" ? performance.now() : 0;
        const delta = Math.min(this._clock.getDelta(), 0.1);
        this._elapsed += delta;
        this._jumpTime += delta * this._config.jump * 11.3;
        this._blockTime += delta * 60;
        if (this._blockTime > 1) {
            if (Math.random() < 0.09) this._blockSeed1 += 251;
            if (Math.random() < 0.29) this._blockSeed2 += 373;
            if (Math.random() < 0.25) this._blockStride = 1 + Math.floor(Math.random() * 31);
            this._blockTime = 0;
        }

        const config = this._config;
        const seed = Math.floor(this._elapsed * 10000) % 1000000;
        const uniforms = this._material.uniforms;
        uniforms.tDiffuse.value = readBuffer.texture;
        uniforms.uResolution.value.set(readBuffer.width, readBuffer.height);
        uniforms.uSeed.value = seed;
        uniforms.uBlockStrength.value = config.block * config.block * config.block;
        uniforms.uBlockStride.value = this._blockStride;
        uniforms.uBlockSeed1.value = this._blockSeed1;
        uniforms.uBlockSeed2.value = this._blockSeed2;
        uniforms.uDrift.value.set((this._elapsed * 606.11) % (Math.PI * 2), config.drift * 0.04);
        uniforms.uJitter.value.set(Math.max(0, 1.001 - config.jitter * 1.2), 0.002 + Math.pow(config.jitter, 3) * 0.05);
        uniforms.uJump.value.set(this._jumpTime, config.jump);
        uniforms.uShake.value = config.shake * 0.2;

        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
        if (this.clear) renderer.clear();
        this._quad.render(renderer);

        this.runtime.seed = seed;
        this.runtime.jumpPhase = this._jumpTime % 1;
        this.runtime.renderMs = startedAt > 0 && typeof performance !== "undefined"
            ? performance.now() - startedAt
            : 0;
    }

    override dispose() {
        this._clock.stop();
        this._quad.dispose();
        this._material.dispose();
    }
}
