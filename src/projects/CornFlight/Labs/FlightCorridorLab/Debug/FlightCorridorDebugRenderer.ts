import * as THREE from "three";
import { FLIGHT_CORRIDOR_DEBUG_COLORS } from "./FlightCorridorDebugTokens";

export type FlightCorridorVectorLike = Readonly<Pick<THREE.Vector3, "x" | "y" | "z">>;

export type FlightCorridorDebugSample = {
    center: FlightCorridorVectorLike;
    right: FlightCorridorVectorLike;
    up: FlightCorridorVectorLike;
    radiusX: number;
    radiusY: number;
};

export type FlightCorridorOcclusionRay = {
    from: FlightCorridorVectorLike;
    to: FlightCorridorVectorLike;
    blocked: boolean;
};

export type FlightCorridorInputVector = {
    origin: FlightCorridorVectorLike;
    vector: FlightCorridorVectorLike;
    scale?: number;
};

export type FlightCorridorDebugFrameMarker = {
    origin: FlightCorridorVectorLike;
    right: FlightCorridorVectorLike;
    up: FlightCorridorVectorLike;
    forward: FlightCorridorVectorLike;
    radius: number;
    axisLength?: number;
};

export type FlightCorridorDebugLayers = {
    corridor: boolean;
    centerline: boolean;
    heroPath: boolean;
    cameraPath: boolean;
    cameraFrustum: boolean;
    occlusionRays: boolean;
    inputVector: boolean;
    captureGeometry: boolean;
};

export type FlightCorridorDebugFrame = {
    corridorSamples?: readonly FlightCorridorDebugSample[] | null;
    heroPath?: readonly FlightCorridorVectorLike[] | null;
    heroPathCount?: number;
    cameraPath?: readonly FlightCorridorVectorLike[] | null;
    /** 8 углов: near 0..3, far 4..7, одинаковый winding обеих рамок. */
    cameraFrustumCorners?: readonly FlightCorridorVectorLike[] | null;
    occlusionRays?: readonly FlightCorridorOcclusionRay[] | null;
    inputVector?: FlightCorridorInputVector | null;
    captureGate?: FlightCorridorDebugFrameMarker | null;
    landingFrame?: FlightCorridorDebugFrameMarker | null;
};

export type FlightCorridorDebugRendererOptions = {
    maxCorridorSamples?: number;
    radialSegments?: number;
    maxPathPoints?: number;
    maxOcclusionRays?: number;
    opacity?: number;
};

type DynamicPrimitive = {
    geometry: THREE.BufferGeometry;
    positions: Float32Array;
    object: THREE.Line | THREE.LineSegments;
    material: THREE.LineBasicMaterial;
};

const DEFAULT_LAYERS: FlightCorridorDebugLayers = {
    corridor: true,
    centerline: true,
    heroPath: true,
    cameraPath: true,
    cameraFrustum: true,
    occlusionRays: true,
    inputVector: true,
    captureGeometry: true,
};

export class FlightCorridorDebugRenderer extends THREE.Group {
    readonly layersState: FlightCorridorDebugLayers = { ...DEFAULT_LAYERS };

    private _enabled = false;
    private readonly _maxCorridorSamples: number;
    private readonly _radialSegments: number;
    private readonly _maxPathPoints: number;
    private readonly _maxOcclusionRays: number;
    private readonly _corridorRails: DynamicPrimitive;
    private readonly _corridorRings: DynamicPrimitive;
    private readonly _centerline: DynamicPrimitive;
    private readonly _heroPath: DynamicPrimitive;
    private readonly _cameraPath: DynamicPrimitive;
    private readonly _cameraFrustum: DynamicPrimitive;
    private readonly _occlusionRays: DynamicPrimitive;
    private readonly _occlusionColors: Float32Array;
    private readonly _inputVector: DynamicPrimitive;
    private readonly _captureGate: DynamicPrimitive;
    private readonly _landingFrame: DynamicPrimitive;
    private readonly _clearRayColor = new THREE.Color(FLIGHT_CORRIDOR_DEBUG_COLORS.occlusionClear);
    private readonly _blockedRayColor = new THREE.Color(FLIGHT_CORRIDOR_DEBUG_COLORS.occlusionBlocked);

    constructor(options: FlightCorridorDebugRendererOptions = {}) {
        super();
        this.name = "corn-flight-corridor-world-debug";
        this._maxCorridorSamples = Math.max(2, Math.floor(options.maxCorridorSamples ?? 256));
        this._radialSegments = Math.max(3, Math.floor(options.radialSegments ?? 12));
        this._maxPathPoints = Math.max(2, Math.floor(options.maxPathPoints ?? 512));
        this._maxOcclusionRays = Math.max(1, Math.floor(options.maxOcclusionRays ?? 64));
        const opacity = THREE.MathUtils.clamp(options.opacity ?? 0.9, 0, 1);
        const maxRingSegments = this._maxCorridorSamples * this._radialSegments;
        const maxRailSegments = (this._maxCorridorSamples - 1) * this._radialSegments;

        this._corridorRails = this._createPrimitive(maxRailSegments * 2, FLIGHT_CORRIDOR_DEBUG_COLORS.corridorVolume, true, opacity * 0.64);
        this._corridorRings = this._createPrimitive(maxRingSegments * 2, FLIGHT_CORRIDOR_DEBUG_COLORS.corridorRings, true, opacity * 0.82);
        this._centerline = this._createPrimitive(this._maxCorridorSamples, FLIGHT_CORRIDOR_DEBUG_COLORS.centerline, false, opacity);
        this._heroPath = this._createPrimitive(this._maxPathPoints, FLIGHT_CORRIDOR_DEBUG_COLORS.heroPath, false, opacity);
        this._cameraPath = this._createPrimitive(this._maxPathPoints, FLIGHT_CORRIDOR_DEBUG_COLORS.cameraPath, false, opacity);
        this._cameraFrustum = this._createPrimitive(24, FLIGHT_CORRIDOR_DEBUG_COLORS.cameraFrustum, true, opacity * 0.9);
        this._occlusionRays = this._createPrimitive(this._maxOcclusionRays * 2, "#ffffff", true, opacity);
        this._occlusionColors = new Float32Array(this._maxOcclusionRays * 2 * 3);
        const occlusionColorAttribute = new THREE.BufferAttribute(this._occlusionColors, 3);
        occlusionColorAttribute.setUsage(THREE.DynamicDrawUsage);
        this._occlusionRays.geometry.setAttribute("color", occlusionColorAttribute);
        this._occlusionRays.material.vertexColors = true;
        this._occlusionRays.material.needsUpdate = true;
        this._inputVector = this._createPrimitive(2, FLIGHT_CORRIDOR_DEBUG_COLORS.inputVector, true, opacity);
        this._captureGate = this._createPrimitive(72, FLIGHT_CORRIDOR_DEBUG_COLORS.captureGate, true, opacity);
        this._landingFrame = this._createPrimitive(6, FLIGHT_CORRIDOR_DEBUG_COLORS.landingFrame, true, opacity);

        this.add(
            this._corridorRails.object,
            this._corridorRings.object,
            this._centerline.object,
            this._heroPath.object,
            this._cameraPath.object,
            this._cameraFrustum.object,
            this._occlusionRays.object,
            this._inputVector.object,
            this._captureGate.object,
            this._landingFrame.object,
        );
        this.setEnabled(false);
    }

    setEnabled(enabled: boolean) {
        this._enabled = enabled;
        this.visible = enabled;
        this._applyLayerVisibility();
    }

    setLayerVisibility(patch: Partial<FlightCorridorDebugLayers>) {
        Object.assign(this.layersState, patch);
        this._applyLayerVisibility();
    }

    /** Возвращает false, если D выключен или сам renderer скрыт. */
    updateFrame(frame: FlightCorridorDebugFrame) {
        if (!this._enabled || !this.visible) return false;
        if (frame.corridorSamples !== undefined) {
            const samples = frame.corridorSamples ?? [];
            if (this.layersState.corridor) this._updateCorridor(samples);
            if (this.layersState.centerline) this._updateCenterline(samples);
        }
        if (frame.heroPath !== undefined && this.layersState.heroPath) {
            this._updatePath(this._heroPath, frame.heroPath ?? [], frame.heroPathCount);
        }
        if (frame.cameraPath !== undefined && this.layersState.cameraPath) {
            this._updatePath(this._cameraPath, frame.cameraPath ?? []);
        }
        if (frame.cameraFrustumCorners !== undefined && this.layersState.cameraFrustum) {
            this._updateFrustum(frame.cameraFrustumCorners ?? []);
        }
        if (frame.occlusionRays !== undefined && this.layersState.occlusionRays) {
            this._updateOcclusionRays(frame.occlusionRays ?? []);
        }
        if (frame.inputVector !== undefined && this.layersState.inputVector) {
            this._updateInputVector(frame.inputVector);
        }
        if (frame.captureGate !== undefined && this.layersState.captureGeometry) {
            this._updateFrameMarker(this._captureGate, frame.captureGate, true);
        }
        if (frame.landingFrame !== undefined && this.layersState.captureGeometry) {
            this._updateFrameMarker(this._landingFrame, frame.landingFrame, false);
        }
        return true;
    }

    clearDebug() {
        this._corridorRails.geometry.setDrawRange(0, 0);
        this._corridorRings.geometry.setDrawRange(0, 0);
        this._centerline.geometry.setDrawRange(0, 0);
        this._heroPath.geometry.setDrawRange(0, 0);
        this._cameraPath.geometry.setDrawRange(0, 0);
        this._cameraFrustum.geometry.setDrawRange(0, 0);
        this._occlusionRays.geometry.setDrawRange(0, 0);
        this._inputVector.geometry.setDrawRange(0, 0);
        this._captureGate.geometry.setDrawRange(0, 0);
        this._landingFrame.geometry.setDrawRange(0, 0);
    }

    dispose() {
        [
            this._corridorRails,
            this._corridorRings,
            this._centerline,
            this._heroPath,
            this._cameraPath,
            this._cameraFrustum,
            this._occlusionRays,
            this._inputVector,
            this._captureGate,
            this._landingFrame,
        ].forEach((primitive) => {
            primitive.geometry.dispose();
            primitive.material.dispose();
        });
        super.clear();
    }

    private _createPrimitive(maxVertices: number, color: string, segments: boolean, opacity: number): DynamicPrimitive {
        const positions = new Float32Array(maxVertices * 3);
        const geometry = new THREE.BufferGeometry();
        const positionAttribute = new THREE.BufferAttribute(positions, 3);
        positionAttribute.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute("position", positionAttribute);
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
        object.renderOrder = 1400;
        return { geometry, positions, material, object };
    }

    private _updateCorridor(samples: readonly FlightCorridorDebugSample[]) {
        const count = Math.min(samples.length, this._maxCorridorSamples);
        let ringVertex = 0;
        for (let sampleIndex = 0; sampleIndex < count; sampleIndex += 1) {
            const sample = samples[sampleIndex];
            for (let radialIndex = 0; radialIndex < this._radialSegments; radialIndex += 1) {
                const nextRadialIndex = (radialIndex + 1) % this._radialSegments;
                this._writeRingPoint(this._corridorRings.positions, ringVertex++, sample, radialIndex);
                this._writeRingPoint(this._corridorRings.positions, ringVertex++, sample, nextRadialIndex);
            }
        }
        let railVertex = 0;
        for (let sampleIndex = 0; sampleIndex + 1 < count; sampleIndex += 1) {
            const from = samples[sampleIndex];
            const to = samples[sampleIndex + 1];
            for (let radialIndex = 0; radialIndex < this._radialSegments; radialIndex += 1) {
                this._writeRingPoint(this._corridorRails.positions, railVertex++, from, radialIndex);
                this._writeRingPoint(this._corridorRails.positions, railVertex++, to, radialIndex);
            }
        }
        this._corridorRings.geometry.setDrawRange(0, ringVertex);
        this._corridorRails.geometry.setDrawRange(0, railVertex);
        this._markPositionDirty(this._corridorRings);
        this._markPositionDirty(this._corridorRails);
    }

    private _updateCenterline(samples: readonly FlightCorridorDebugSample[]) {
        const count = Math.min(samples.length, this._maxCorridorSamples);
        for (let index = 0; index < count; index += 1) {
            this._writeVector(this._centerline.positions, index, samples[index].center);
        }
        this._centerline.geometry.setDrawRange(0, count);
        this._markPositionDirty(this._centerline);
    }

    private _updatePath(
        primitive: DynamicPrimitive,
        points: readonly FlightCorridorVectorLike[],
        requestedCount = points.length,
    ) {
        const count = Math.min(points.length, this._maxPathPoints, Math.max(0, requestedCount));
        for (let index = 0; index < count; index += 1) {
            this._writeVector(primitive.positions, index, points[index]);
        }
        primitive.geometry.setDrawRange(0, count);
        this._markPositionDirty(primitive);
    }

    private _updateFrustum(corners: readonly FlightCorridorVectorLike[]) {
        if (corners.length < 8) {
            this._cameraFrustum.geometry.setDrawRange(0, 0);
            return;
        }
        const edges = [
            0, 1, 1, 2, 2, 3, 3, 0,
            4, 5, 5, 6, 6, 7, 7, 4,
            0, 4, 1, 5, 2, 6, 3, 7,
        ];
        for (let vertex = 0; vertex < edges.length; vertex += 1) {
            this._writeVector(this._cameraFrustum.positions, vertex, corners[edges[vertex]]);
        }
        this._cameraFrustum.geometry.setDrawRange(0, edges.length);
        this._markPositionDirty(this._cameraFrustum);
    }

    private _updateOcclusionRays(rays: readonly FlightCorridorOcclusionRay[]) {
        const count = Math.min(rays.length, this._maxOcclusionRays);
        for (let index = 0; index < count; index += 1) {
            const ray = rays[index];
            const vertex = index * 2;
            this._writeVector(this._occlusionRays.positions, vertex, ray.from);
            this._writeVector(this._occlusionRays.positions, vertex + 1, ray.to);
            const color = ray.blocked ? this._blockedRayColor : this._clearRayColor;
            this._writeColor(this._occlusionColors, vertex, color);
            this._writeColor(this._occlusionColors, vertex + 1, color);
        }
        this._occlusionRays.geometry.setDrawRange(0, count * 2);
        this._markPositionDirty(this._occlusionRays);
        const colorAttribute = this._occlusionRays.geometry.getAttribute("color") as THREE.BufferAttribute;
        colorAttribute.needsUpdate = true;
    }

    private _updateInputVector(input: FlightCorridorInputVector | null) {
        if (!input) {
            this._inputVector.geometry.setDrawRange(0, 0);
            return;
        }
        const scale = input.scale ?? 1;
        this._writeVector(this._inputVector.positions, 0, input.origin);
        const offset = 3;
        this._inputVector.positions[offset] = input.origin.x + input.vector.x * scale;
        this._inputVector.positions[offset + 1] = input.origin.y + input.vector.y * scale;
        this._inputVector.positions[offset + 2] = input.origin.z + input.vector.z * scale;
        this._inputVector.geometry.setDrawRange(0, 2);
        this._markPositionDirty(this._inputVector);
    }

    private _updateFrameMarker(
        primitive: DynamicPrimitive,
        marker: FlightCorridorDebugFrameMarker | null,
        drawRing: boolean,
    ) {
        if (!marker) {
            primitive.geometry.setDrawRange(0, 0);
            return;
        }
        let vertex = 0;
        if (drawRing) {
            const segments = 32;
            const radius = Math.max(0, marker.radius);
            for (let index = 0; index < segments; index += 1) {
                const a0 = index / segments * Math.PI * 2;
                const a1 = (index + 1) / segments * Math.PI * 2;
                vertex = this._writeMarkerRingPoint(primitive.positions, vertex, marker, radius, a0);
                vertex = this._writeMarkerRingPoint(primitive.positions, vertex, marker, radius, a1);
            }
        }
        const axisLength = Math.max(1, marker.axisLength ?? Math.max(30, marker.radius * 0.7));
        for (const axis of [marker.right, marker.up, marker.forward]) {
            this._writeVector(primitive.positions, vertex++, marker.origin);
            const offset = vertex * 3;
            primitive.positions[offset] = marker.origin.x + axis.x * axisLength;
            primitive.positions[offset + 1] = marker.origin.y + axis.y * axisLength;
            primitive.positions[offset + 2] = marker.origin.z + axis.z * axisLength;
            vertex += 1;
        }
        primitive.geometry.setDrawRange(0, vertex);
        this._markPositionDirty(primitive);
    }

    private _writeMarkerRingPoint(
        positions: Float32Array,
        vertex: number,
        marker: FlightCorridorDebugFrameMarker,
        radius: number,
        angle: number,
    ) {
        const offset = vertex * 3;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        positions[offset] = marker.origin.x + marker.right.x * x + marker.up.x * y;
        positions[offset + 1] = marker.origin.y + marker.right.y * x + marker.up.y * y;
        positions[offset + 2] = marker.origin.z + marker.right.z * x + marker.up.z * y;
        return vertex + 1;
    }

    private _writeRingPoint(target: Float32Array, vertex: number, sample: FlightCorridorDebugSample, radialIndex: number) {
        const angle = radialIndex / this._radialSegments * Math.PI * 2;
        const x = Math.cos(angle) * sample.radiusX;
        const y = Math.sin(angle) * sample.radiusY;
        const offset = vertex * 3;
        target[offset] = sample.center.x + sample.right.x * x + sample.up.x * y;
        target[offset + 1] = sample.center.y + sample.right.y * x + sample.up.y * y;
        target[offset + 2] = sample.center.z + sample.right.z * x + sample.up.z * y;
    }

    private _writeVector(target: Float32Array, vertex: number, vector: FlightCorridorVectorLike) {
        const offset = vertex * 3;
        target[offset] = vector.x;
        target[offset + 1] = vector.y;
        target[offset + 2] = vector.z;
    }

    private _writeColor(target: Float32Array, vertex: number, color: THREE.Color) {
        const offset = vertex * 3;
        target[offset] = color.r;
        target[offset + 1] = color.g;
        target[offset + 2] = color.b;
    }

    private _markPositionDirty(primitive: DynamicPrimitive) {
        (primitive.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    }

    private _applyLayerVisibility() {
        const enabled = this._enabled;
        this._corridorRails.object.visible = enabled && this.layersState.corridor;
        this._corridorRings.object.visible = enabled && this.layersState.corridor;
        this._centerline.object.visible = enabled && this.layersState.centerline;
        this._heroPath.object.visible = enabled && this.layersState.heroPath;
        this._cameraPath.object.visible = enabled && this.layersState.cameraPath;
        this._cameraFrustum.object.visible = enabled && this.layersState.cameraFrustum;
        this._occlusionRays.object.visible = enabled && this.layersState.occlusionRays;
        this._inputVector.object.visible = enabled && this.layersState.inputVector;
    }
}
