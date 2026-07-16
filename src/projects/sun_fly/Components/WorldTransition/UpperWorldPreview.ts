import {
    DoubleSide,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    Vector3,
} from "three";

import type { UpperWorldPreviewConfig } from "./WorldTransitionTypes";

export class UpperWorldPreview extends Mesh<PlaneGeometry, MeshBasicMaterial> {
    private _materialColor: string;

    constructor() {
        const geometry = new PlaneGeometry(1, 1, 1, 1);
        geometry.rotateX(-Math.PI * 0.5);
        const material = new MeshBasicMaterial({
            color: "#84d9ff",
            transparent: true,
            opacity: 0,
            depthWrite: false,
            side: DoubleSide,
        });
        super(geometry, material);
        this._materialColor = "";
        this.name = "UpperWorldPreview";
        this.visible = false;
        this.renderOrder = 8;
    }

    sync(
        centerWorld: Vector3,
        surfaceY: number,
        baseCellSize: number,
        upperWeight: number,
        config: UpperWorldPreviewConfig,
    ) {
        const weight = Math.max(0, Math.min(1, Number(upperWeight) || 0));
        this.visible = config.enabled && weight > 0.0001 && config.opacity > 0;
        if (!this.visible) return;
        const cellSize = Math.max(0.0001, Number(baseCellSize) || 1);
        const sizeWorld = Math.max(1, Number(config.size_cells) || 1) * cellSize;
        this.position.set(
            centerWorld.x,
            surfaceY + Math.max(0, Number(config.height_cells) || 0) * cellSize,
            centerWorld.z,
        );
        this.scale.set(sizeWorld, 1, sizeWorld);
        if (config.color !== this._materialColor) {
            this._materialColor = config.color;
            this.material.color.set(config.color);
        }
        this.material.opacity = Math.max(0, Math.min(1, config.opacity * weight));
    }

    dispose() {
        this.geometry.dispose();
        this.material.dispose();
        this.removeFromParent();
    }
}

export default UpperWorldPreview;
