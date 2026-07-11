import * as THREE from "three";
import type { CornFlightConfig } from "../CornFlightConfig";
import type { CornFlightTransferController } from "../Gameplay/CornFlightTransferController";
import type { CornFlightTransferCameraDirector } from "../Transfer/CornFlightTransferCameraDirector";

export const CORN_FLIGHT_TRANSFER_DEBUG_COLORS = {
    airplanePath: "#ff5a52",
    cameraPath: "#55d7ff",
    planetBounds: "#ffd166",
} as const;

export class CornFlightTransferDebugRenderer extends THREE.Group {
    private readonly _airplaneGeometry = new THREE.BufferGeometry();
    private readonly _cameraGeometry = new THREE.BufferGeometry();
    private readonly _airplaneMaterial = new THREE.LineBasicMaterial({
        color: CORN_FLIGHT_TRANSFER_DEBUG_COLORS.airplanePath,
        depthTest: false,
        transparent: true,
        opacity: 0.95,
    });
    private readonly _cameraMaterial = new THREE.LineBasicMaterial({
        color: CORN_FLIGHT_TRANSFER_DEBUG_COLORS.cameraPath,
        depthTest: false,
        transparent: true,
        opacity: 0.95,
    });
    private readonly _airplaneLine = new THREE.Line(this._airplaneGeometry, this._airplaneMaterial);
    private readonly _cameraLine = new THREE.Line(this._cameraGeometry, this._cameraMaterial);
    private readonly _frames = new THREE.Group();
    private readonly _bounds = new THREE.Group();
    private readonly _frameMatrix = new THREE.Matrix4();
    private readonly _frameRight = new THREE.Vector3();
    private readonly _frameUp = new THREE.Vector3();

    constructor(private readonly _config: CornFlightConfig) {
        super();
        this.name = "corn-flight-transfer-debug";
        this._airplaneLine.frustumCulled = false;
        this._cameraLine.frustumCulled = false;
        this._airplaneLine.renderOrder = 999;
        this._cameraLine.renderOrder = 999;
        this.add(this._airplaneLine, this._cameraLine, this._frames, this._bounds);
        this.applyVisibility();
    }

    rebuild(
        transfer: CornFlightTransferController,
        camera: CornFlightTransferCameraDirector,
        currentCenter: THREE.Vector3,
        nextCenter: THREE.Vector3,
        currentRadius: number,
        nextRadius: number,
    ) {
        const airplanePoints: THREE.Vector3[] = [];
        const cameraPoints: THREE.Vector3[] = [];
        for (let index = 0; index <= 72; index += 1) {
            const progress = index / 72;
            airplanePoints.push(transfer.getPoint(progress));
            if (camera.built) cameraPoints.push(camera.getPoint(progress));
        }
        this._airplaneGeometry.setFromPoints(airplanePoints);
        this._cameraGeometry.setFromPoints(cameraPoints);

        this._disposeGroupChildren(this._frames);
        [0, 0.5, 1].forEach((progress) => {
            const point = transfer.getPoint(progress);
            const forward = transfer.getTangent(progress);
            const up = transfer.getUp(progress);
            this._frameRight.crossVectors(forward, up).normalize();
            this._frameUp.crossVectors(this._frameRight, forward).normalize();
            this._frameMatrix.makeBasis(forward, this._frameUp, this._frameRight);
            const axes = new THREE.AxesHelper(85);
            axes.position.copy(point);
            axes.quaternion.setFromRotationMatrix(this._frameMatrix);
            axes.frustumCulled = false;
            this._frames.add(axes);
        });

        this._disposeGroupChildren(this._bounds);
        this._bounds.add(
            this._createBound(currentCenter, currentRadius),
            this._createBound(nextCenter, nextRadius),
        );
        this.applyVisibility();
    }

    applyVisibility() {
        const enabled = this._config.debug.transferDevelopment;
        this.visible = enabled;
        this._airplaneLine.visible = enabled && this._config.debug.showTransferPath;
        this._cameraLine.visible = enabled && this._config.debug.showCameraPath;
        this._frames.visible = enabled && this._config.debug.showTransferFrames;
        this._bounds.visible = enabled && (
            this._config.debug.showTransferPath
            || this._config.debug.showCameraPath
            || this._config.debug.showTransferFrames
        );
    }

    dispose() {
        this._airplaneGeometry.dispose();
        this._cameraGeometry.dispose();
        this._airplaneMaterial.dispose();
        this._cameraMaterial.dispose();
        this._disposeGroupChildren(this._frames);
        this._disposeGroupChildren(this._bounds);
        this.clear();
    }

    private _disposeGroupChildren(group: THREE.Group) {
        group.traverse((object) => {
            if (object === group) return;
            const renderable = object as THREE.Mesh;
            renderable.geometry?.dispose?.();
            const material = renderable.material as THREE.Material | THREE.Material[] | undefined;
            if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
            else material?.dispose?.();
        });
        group.clear();
    }

    private _createBound(center: THREE.Vector3, radius: number) {
        const geometry = new THREE.IcosahedronGeometry(radius, 2);
        const material = new THREE.MeshBasicMaterial({
            color: CORN_FLIGHT_TRANSFER_DEBUG_COLORS.planetBounds,
            wireframe: true,
            transparent: true,
            opacity: 0.3,
            depthWrite: false,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.copy(center);
        return mesh;
    }
}
