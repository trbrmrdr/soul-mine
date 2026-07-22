import { ShaderMaterial, WebGLRenderer, WebGLRenderTarget } from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass";

import { ToneMappingConfig, toneMappingModeIndex } from "./ToneMappingConfig";

const vertexShader = require("./fullscreen.vert");
const fragmentShader = require("./tone-mapping.frag");

export type ToneMappingRuntime = {
    mode: number;
    exposure: number;
    renderMs: number;
};

/**
 * Fullscreen tone mapping pass. Ставится последним перед OutputPass: он сжимает
 * накопленный линейный HDR (bloom/streak и т.д.) выбранным оператором и оставляет
 * результат линейным — sRGB-кодирование выполняет OutputPass. renderer.toneMapping
 * при этом остаётся NoToneMapping, поэтому задвоения нет.
 */
export class ToneMappingPass extends Pass {
    readonly runtime: ToneMappingRuntime = {
        mode: 0,
        exposure: 1,
        renderMs: 0,
    };

    private readonly _material: ShaderMaterial;
    private readonly _quad: FullScreenQuad;
    private _config: ToneMappingConfig;

    constructor(config: ToneMappingConfig) {
        super();
        this._config = config;
        this._material = new ShaderMaterial({
            uniforms: {
                tDiffuse: { value: null },
                toneMappingExposure: { value: 1 },
                uMode: { value: 0 },
            },
            vertexShader,
            fragmentShader,
            depthTest: false,
            depthWrite: false,
            // Материал сам является tone-mapper-ом: авто-тонмаппинг движка тут запрещён.
            toneMapped: false,
        });
        this._quad = new FullScreenQuad(this._material);
        this.setConfig(config);
    }

    setConfig(config: ToneMappingConfig) {
        this._config = config;
        this.enabled = config.enabled === true;
        this._material.uniforms.uMode.value = toneMappingModeIndex(config.mode);
        this._material.uniforms.toneMappingExposure.value = config.exposure;
        this.runtime.mode = this._material.uniforms.uMode.value;
        this.runtime.exposure = config.exposure;
    }

    override render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget) {
        const startedAt = typeof performance !== "undefined" ? performance.now() : 0;

        this._material.uniforms.tDiffuse.value = readBuffer.texture;

        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
        if (this.clear) renderer.clear();
        this._quad.render(renderer);

        this.runtime.renderMs = startedAt > 0 && typeof performance !== "undefined"
            ? performance.now() - startedAt
            : 0;
    }

    override dispose() {
        this._quad.dispose();
        this._material.dispose();
    }
}
