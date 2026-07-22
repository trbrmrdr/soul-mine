import { WebGLRenderer, WebGLRenderTarget } from "three";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass";

import { SmaaConfig } from "./SmaaConfig";

export type SmaaRuntime = {
    renderMs: number;
};

/**
 * Тонкая обёртка над штатным three SMAAPass. Даёт эффектам общий контракт
 * (enabled/setConfig/runtime/render-таймер). Антиалиасинг ставится последним эффектом
 * перед OutputPass и убирает мерцание тонкой геометрии (трава, края), которое возникает
 * потому что композер отключает нативный MSAA рендерера.
 */
export class SmaaPass extends SMAAPass {
    readonly runtime: SmaaRuntime = { renderMs: 0 };
    private _config: SmaaConfig;

    constructor(config: SmaaConfig) {
        // Реальный размер выставит composer через setSize() при attach/resize.
        super(1, 1);
        this._config = config;
        this.setConfig(config);
    }

    setConfig(config: SmaaConfig) {
        this._config = config;
        this.enabled = config.enabled === true;
    }

    override render(
        renderer: WebGLRenderer,
        writeBuffer: WebGLRenderTarget,
        readBuffer: WebGLRenderTarget,
        deltaTime?: number,
        maskActive?: boolean,
    ) {
        const startedAt = typeof performance !== "undefined" ? performance.now() : 0;
        super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
        this.runtime.renderMs = startedAt > 0 && typeof performance !== "undefined"
            ? performance.now() - startedAt
            : 0;
    }
}
