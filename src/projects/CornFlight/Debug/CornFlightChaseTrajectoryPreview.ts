import * as THREE from "three";
import type { CornFlightTransferController } from "../Gameplay/CornFlightTransferController";

export class CornFlightChaseTrajectoryPreview extends THREE.Group {
    private readonly _geometry = new THREE.BufferGeometry();
    private readonly _material = new THREE.LineBasicMaterial({
        color: "#ffe066",
        transparent: true,
        opacity: 0.92,
        depthTest: false,
    });
    private readonly _line = new THREE.Line(this._geometry, this._material);

    constructor() {
        super();
        this.name = "corn-flight-chase-trajectory-preview";
        this.visible = false;
        this._line.frustumCulled = false;
        this._line.renderOrder = 1200;
        this.add(this._line);
    }

    rebuild(transfer: CornFlightTransferController) {
        const points: THREE.Vector3[] = [];
        for (let index = 0; index <= 96; index += 1) {
            points.push(transfer.getPoint(index / 96));
        }
        this._geometry.setFromPoints(points);
        this._geometry.computeBoundingSphere();
    }

    dispose() {
        this._geometry.dispose();
        this._material.dispose();
        this.clear();
    }
}
