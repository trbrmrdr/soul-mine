import { Vector2 } from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass";

import { BloomConfig } from "./BloomConfig";

export class BloomPass extends UnrealBloomPass {
    readonly runtime = { resolution: "1 × 1" };
    private _baseWidth = 1;
    private _baseHeight = 1;
    private _resolutionScale = 1;

    constructor(config: BloomConfig) {
        super(new Vector2(1, 1), config.strength, config.radius, config.threshold);
        this.setConfig(config);
    }

    setConfig(config: BloomConfig) {
        this.enabled = config.enabled;
        this.strength = config.strength;
        this.radius = config.radius;
        this.threshold = config.threshold;
        this._resolutionScale = config.resolutionScale;
        this._applyScaledSize();
    }

    override setSize(width: number, height: number) {
        this._baseWidth = Math.max(1, Math.floor(width));
        this._baseHeight = Math.max(1, Math.floor(height));
        this._applyScaledSize();
    }

    private _applyScaledSize() {
        const scale = Number(this._resolutionScale) || 1;
        const width = Math.max(1, Math.floor(this._baseWidth * scale));
        const height = Math.max(1, Math.floor(this._baseHeight * scale));
        super.setSize(width, height);
        this.runtime.resolution = `${width} × ${height}`;
    }
}
