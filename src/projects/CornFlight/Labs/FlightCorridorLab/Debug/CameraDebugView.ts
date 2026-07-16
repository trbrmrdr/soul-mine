import * as THREE from "three";
import type { CorridorCameraPathBuffer, CorridorCameraShotSnapshot } from "../Camera/CorridorCameraDirectorTypes";
import type { CorridorCameraPreview } from "../Camera/CorridorCameraPreview";
import { FLIGHT_CORRIDOR_DEBUG_COLORS } from "./FlightCorridorDebugTokens";

export type CameraDebugViewLayers = {
    rawRail: boolean;
    safetyRail: boolean;
    finalRail: boolean;
    focusRail: boolean;
    radiusBoundary: boolean;
    frustum: boolean;
    currentPose: boolean;
    visibilityRay: boolean;
};

export type CameraDebugViewFrame = {
    path?: CorridorCameraPathBuffer | null;
    snapshot?: CorridorCameraShotSnapshot | null;
    preview?: CorridorCameraPreview | null;
    radiusCenter?: THREE.Vector3 | null;
    maxHeroRadius?: number;
};

export type CameraDebugViewOptions = {
    maxPathPoints?: number;
    opacity?: number;
    markerSize?: number;
};

type DynamicLine = {
    geometry: THREE.BufferGeometry;
    positions: Float32Array;
    material: THREE.LineBasicMaterial;
    object: THREE.Line | THREE.LineSegments;
};

const FRUSTUM_EDGES = [
    0, 1, 1, 2, 2, 3, 3, 0,
    4, 5, 5, 6, 6, 7, 7, 4,
    0, 4, 1, 5, 2, 6, 3, 7,
] as const;

const DEFAULT_LAYERS: CameraDebugViewLayers = {
    rawRail: true,
    safetyRail: true,
    finalRail: true,
    focusRail: true,
    radiusBoundary: true,
    frustum: true,
    currentPose: true,
    visibilityRay: true,
};

/**
 * Камерная world-map для режима D. Ресурсы создаются один раз, обновляются
 * только через updateFrame и не имеют собственного loop/renderer/camera owner.
 */
export class CameraDebugView extends THREE.Group {
    readonly layersState: CameraDebugViewLayers = { ...DEFAULT_LAYERS };

    private _enabled = false;
    private readonly _maxPathPoints: number;
    private readonly _markerSize: number;
    private readonly _rawRail: DynamicLine;
    private readonly _safetyRail: DynamicLine;
    private readonly _finalRail: DynamicLine;
    private readonly _focusRail: DynamicLine;
    private readonly _radiusBoundary: DynamicLine;
    private readonly _frustum: DynamicLine;
    private readonly _rawMarker: DynamicLine;
    private readonly _safetyMarker: DynamicLine;
    private readonly _finalMarker: DynamicLine;
    private readonly _focusLink: DynamicLine;
    private readonly _visibilityRay: DynamicLine;
    private readonly _clearRayColor = new THREE.Color(FLIGHT_CORRIDOR_DEBUG_COLORS.occlusionClear);
    private readonly _blockedRayColor = new THREE.Color(FLIGHT_CORRIDOR_DEBUG_COLORS.occlusionBlocked);
    private readonly _forward = new THREE.Vector3();
    private readonly _right = new THREE.Vector3();
    private readonly _up = new THREE.Vector3();

    constructor(options: CameraDebugViewOptions = {}) {
        super();
        this.name = "corn-flight-camera-debug-view";
        this._maxPathPoints = Math.max(2, Math.floor(options.maxPathPoints ?? 256));
        this._markerSize = Math.max(0.01, options.markerSize ?? 42);
        const opacity = THREE.MathUtils.clamp(options.opacity ?? 0.9, 0, 1);
        this._rawRail = this._createLine(this._maxPathPoints, FLIGHT_CORRIDOR_DEBUG_COLORS.cameraPath, false, opacity * 0.38);
        this._safetyRail = this._createLine(this._maxPathPoints, FLIGHT_CORRIDOR_DEBUG_COLORS.occlusionClear, false, opacity * 0.58);
        this._finalRail = this._createLine(this._maxPathPoints, FLIGHT_CORRIDOR_DEBUG_COLORS.cameraFrustum, false, opacity);
        this._focusRail = this._createLine(this._maxPathPoints, FLIGHT_CORRIDOR_DEBUG_COLORS.heroPath, false, opacity * 0.72);
        this._radiusBoundary = this._createLine(64 * 6, FLIGHT_CORRIDOR_DEBUG_COLORS.cameraRadius, true, opacity * 0.5);
        this._frustum = this._createLine(FRUSTUM_EDGES.length, FLIGHT_CORRIDOR_DEBUG_COLORS.cameraFrustum, true, opacity);
        this._rawMarker = this._createLine(6, FLIGHT_CORRIDOR_DEBUG_COLORS.cameraPath, true, opacity * 0.55);
        this._safetyMarker = this._createLine(6, FLIGHT_CORRIDOR_DEBUG_COLORS.occlusionClear, true, opacity * 0.72);
        this._finalMarker = this._createLine(6, FLIGHT_CORRIDOR_DEBUG_COLORS.cameraFrustum, true, opacity);
        this._focusLink = this._createLine(2, FLIGHT_CORRIDOR_DEBUG_COLORS.heroPath, true, opacity * 0.82);
        this._visibilityRay = this._createLine(2, FLIGHT_CORRIDOR_DEBUG_COLORS.occlusionClear, true, opacity);
        this.add(
            this._rawRail.object,
            this._safetyRail.object,
            this._finalRail.object,
            this._focusRail.object,
            this._radiusBoundary.object,
            this._frustum.object,
            this._rawMarker.object,
            this._safetyMarker.object,
            this._finalMarker.object,
            this._focusLink.object,
            this._visibilityRay.object,
        );
        this.setEnabled(false);
    }

    setEnabled(enabled: boolean) {
        this._enabled = enabled === true;
        this.visible = this._enabled;
        this._applyVisibility();
    }

    setLayerVisibility(patch: Partial<CameraDebugViewLayers>) {
        Object.assign(this.layersState, patch);
        this._applyVisibility();
    }

    updateFrame(frame: CameraDebugViewFrame) {
        if (!this._enabled || !this.visible) return false;
        if (frame.path !== undefined) this._updatePath(frame.path ?? null);
        if (frame.snapshot !== undefined) this._updateSnapshot(frame.snapshot ?? null);
        if (frame.preview !== undefined) this._updateFrustum(frame.preview ?? null);
        if (frame.radiusCenter !== undefined || frame.maxHeroRadius !== undefined) {
            this._updateRadiusBoundary(frame.radiusCenter ?? null, frame.maxHeroRadius ?? 0);
        }
        return true;
    }

    clearDebug() {
        this._allLines((line) => line.geometry.setDrawRange(0, 0));
    }

    dispose() {
        this._allLines((line) => {
            line.geometry.dispose();
            line.material.dispose();
        });
        super.clear();
    }

    private _updatePath(path: CorridorCameraPathBuffer | null) {
        if (!path) {
            this._rawRail.geometry.setDrawRange(0, 0);
            this._safetyRail.geometry.setDrawRange(0, 0);
            this._finalRail.geometry.setDrawRange(0, 0);
            this._focusRail.geometry.setDrawRange(0, 0);
            return;
        }
        const count = Math.min(path.count, path.capacity, this._maxPathPoints);
        this._copyTypedPath(this._rawRail, path.rawPositions, count);
        this._copyTypedPath(this._safetyRail, path.safetyPositions, count);
        this._copyTypedPath(this._finalRail, path.finalPositions, count);
        this._copyTypedPath(this._focusRail, path.focusPositions, count);
    }

    private _updateSnapshot(snapshot: CorridorCameraShotSnapshot | null) {
        if (!snapshot) {
            this._rawMarker.geometry.setDrawRange(0, 0);
            this._safetyMarker.geometry.setDrawRange(0, 0);
            this._finalMarker.geometry.setDrawRange(0, 0);
            this._focusLink.geometry.setDrawRange(0, 0);
            this._visibilityRay.geometry.setDrawRange(0, 0);
            return;
        }
        this._writePoseMarker(this._rawMarker, snapshot.raw.position, snapshot.raw.lookAt, snapshot.raw.up);
        this._writePoseMarker(this._safetyMarker, snapshot.safety.position, snapshot.safety.lookAt, snapshot.safety.up);
        this._writePoseMarker(this._finalMarker, snapshot.final.position, snapshot.final.lookAt, snapshot.final.up);
        this._writeSegment(this._focusLink, snapshot.final.position, snapshot.final.lookAt);
        this._writeSegment(this._visibilityRay, snapshot.final.position, snapshot.heroPosition);
        this._visibilityRay.material.color.copy(
            snapshot.safetyResult.blocked || snapshot.safetyResult.corrected
                ? this._blockedRayColor
                : this._clearRayColor,
        );
    }

    private _updateFrustum(preview: CorridorCameraPreview | null) {
        if (!preview || preview.frustumCorners.length < 8) {
            this._frustum.geometry.setDrawRange(0, 0);
            return;
        }
        for (let vertex = 0; vertex < FRUSTUM_EDGES.length; vertex += 1) {
            this._writeVector(this._frustum.positions, vertex, preview.frustumCorners[FRUSTUM_EDGES[vertex]]);
        }
        this._frustum.geometry.setDrawRange(0, FRUSTUM_EDGES.length);
        this._markDirty(this._frustum);
    }

    private _updateRadiusBoundary(center: THREE.Vector3 | null, radiusValue: number) {
        const radius = Number.isFinite(radiusValue) ? Math.max(0, radiusValue) : 0;
        if (!center || radius <= 0) {
            this._radiusBoundary.geometry.setDrawRange(0, 0);
            return;
        }
        const segments = 64;
        let vertex = 0;
        for (let plane = 0; plane < 3; plane += 1) {
            for (let index = 0; index < segments; index += 1) {
                const angleA = index / segments * Math.PI * 2;
                const angleB = (index + 1) / segments * Math.PI * 2;
                this._writeRadiusPoint(this._radiusBoundary.positions, vertex, center, radius, plane, angleA);
                this._writeRadiusPoint(this._radiusBoundary.positions, vertex + 1, center, radius, plane, angleB);
                vertex += 2;
            }
        }
        this._radiusBoundary.geometry.setDrawRange(0, vertex);
        this._markDirty(this._radiusBoundary);
    }

    private _writeRadiusPoint(
        target: Float32Array,
        vertex: number,
        center: THREE.Vector3,
        radius: number,
        plane: number,
        angle: number,
    ) {
        const cosine = Math.cos(angle) * radius;
        const sine = Math.sin(angle) * radius;
        const offset = vertex * 3;
        target[offset] = center.x + (plane === 2 ? 0 : cosine);
        target[offset + 1] = center.y + (plane === 0 ? 0 : plane === 1 ? sine : cosine);
        target[offset + 2] = center.z + (plane === 1 ? 0 : sine);
    }

    private _copyTypedPath(target: DynamicLine, source: Float32Array, count: number) {
        const valueCount = count * 3;
        for (let index = 0; index < valueCount; index += 1) {
            target.positions[index] = source[index];
        }
        target.geometry.setDrawRange(0, count);
        this._markDirty(target);
    }

    private _writePoseMarker(
        target: DynamicLine,
        position: THREE.Vector3,
        lookAt: THREE.Vector3,
        up: THREE.Vector3,
    ) {
        this._forward.copy(lookAt).sub(position);
        if (this._forward.lengthSq() < 1e-8) this._forward.set(0, 0, -1);
        else this._forward.normalize();
        this._up.copy(up).addScaledVector(this._forward, -up.dot(this._forward));
        if (this._up.lengthSq() < 1e-8) this._up.set(0, 1, 0);
        else this._up.normalize();
        this._right.crossVectors(this._forward, this._up);
        if (this._right.lengthSq() < 1e-8) this._right.set(1, 0, 0);
        else this._right.normalize();
        this._up.crossVectors(this._right, this._forward).normalize();
        this._writeAxis(target.positions, 0, position, this._right);
        this._writeAxis(target.positions, 2, position, this._up);
        this._writeAxis(target.positions, 4, position, this._forward);
        target.geometry.setDrawRange(0, 6);
        this._markDirty(target);
    }

    private _writeAxis(
        positions: Float32Array,
        vertex: number,
        origin: THREE.Vector3,
        axis: THREE.Vector3,
    ) {
        this._writeVector(positions, vertex, origin);
        const offset = (vertex + 1) * 3;
        positions[offset] = origin.x + axis.x * this._markerSize;
        positions[offset + 1] = origin.y + axis.y * this._markerSize;
        positions[offset + 2] = origin.z + axis.z * this._markerSize;
    }

    private _writeSegment(target: DynamicLine, from: THREE.Vector3, to: THREE.Vector3) {
        this._writeVector(target.positions, 0, from);
        this._writeVector(target.positions, 1, to);
        target.geometry.setDrawRange(0, 2);
        this._markDirty(target);
    }

    private _writeVector(target: Float32Array, vertex: number, source: THREE.Vector3) {
        const offset = vertex * 3;
        target[offset] = source.x;
        target[offset + 1] = source.y;
        target[offset + 2] = source.z;
    }

    private _createLine(maxVertices: number, color: string, segments: boolean, opacity: number): DynamicLine {
        const positions = new Float32Array(maxVertices * 3);
        const geometry = new THREE.BufferGeometry();
        const attribute = new THREE.BufferAttribute(positions, 3);
        attribute.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute("position", attribute);
        geometry.setDrawRange(0, 0);
        const material = new THREE.LineBasicMaterial({
            color,
            transparent: opacity < 1,
            opacity,
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
        });
        const object = segments
            ? new THREE.LineSegments(geometry, material)
            : new THREE.Line(geometry, material);
        object.frustumCulled = false;
        object.renderOrder = 1420;
        return { geometry, positions, material, object };
    }

    private _markDirty(line: DynamicLine) {
        const attribute = line.geometry.getAttribute("position") as THREE.BufferAttribute;
        attribute.needsUpdate = true;
        line.geometry.computeBoundingSphere();
    }

    private _applyVisibility() {
        const enabled = this._enabled;
        this._rawRail.object.visible = enabled && this.layersState.rawRail;
        this._safetyRail.object.visible = enabled && this.layersState.safetyRail;
        this._finalRail.object.visible = enabled && this.layersState.finalRail;
        this._focusRail.object.visible = enabled && this.layersState.focusRail;
        this._radiusBoundary.object.visible = enabled && this.layersState.radiusBoundary;
        this._frustum.object.visible = enabled && this.layersState.frustum;
        this._rawMarker.object.visible = enabled && this.layersState.currentPose;
        this._safetyMarker.object.visible = enabled && this.layersState.currentPose;
        this._finalMarker.object.visible = enabled && this.layersState.currentPose;
        this._focusLink.object.visible = enabled && this.layersState.currentPose;
        this._visibilityRay.object.visible = enabled && this.layersState.visibilityRay;
    }

    private _allLines(callback: (line: DynamicLine) => void) {
        callback(this._rawRail);
        callback(this._safetyRail);
        callback(this._finalRail);
        callback(this._focusRail);
        callback(this._radiusBoundary);
        callback(this._frustum);
        callback(this._rawMarker);
        callback(this._safetyMarker);
        callback(this._finalMarker);
        callback(this._focusLink);
        callback(this._visibilityRay);
    }
}
