import * as THREE from "three";
import {
    CorridorCenterlineSampler,
    CorridorRadii,
    CorridorSample,
    CorridorSampler,
    wrapDistance,
} from "./CorridorTypes";
import { ParallelTransportFrame } from "./ParallelTransportFrame";

export type ParallelTransportSamplerSettings = CorridorRadii & {
    frameSegments: number;
    initialUp: THREE.Vector3;
};

/** Добавляет random-access parallel-transport frame к любой центральной линии. */
export class ParallelTransportCorridorSampler implements CorridorSampler {
    private readonly _frame = new ParallelTransportFrame();
    private readonly _position = new THREE.Vector3();
    private readonly _tangent = new THREE.Vector3();
    private readonly _storedTangent = new THREE.Vector3();
    private readonly _storedUp = new THREE.Vector3();
    private readonly _nextTangent = new THREE.Vector3();
    private readonly _nextUp = new THREE.Vector3();
    private readonly _transport = new THREE.Quaternion();
    private readonly _matrix = new THREE.Matrix4();
    private _frames = new Float32Array(0);
    private _frameSegments = 0;
    private _radiusU = 1;
    private _radiusV = 1;
    private _safetyRadius = 0;
    private _captureRadius = 0;
    private readonly _initialUp = new THREE.Vector3(0, 1, 0);

    constructor(private readonly _centerline: CorridorCenterlineSampler, settings: ParallelTransportSamplerSettings) {
        this.applySettings(settings);
    }

    get length() { return this._centerline.length; }
    get closed() { return this._centerline.closed; }

    applySettings(settings: ParallelTransportSamplerSettings) {
        this._radiusU = Math.max(0.001, settings.radiusU);
        this._radiusV = Math.max(0.001, settings.radiusV);
        this._safetyRadius = Math.max(0, settings.safetyRadius);
        this._captureRadius = Math.max(0, settings.captureRadius);
        this._initialUp.copy(settings.initialUp);
        const nextSegments = Math.max(8, Math.floor(settings.frameSegments));
        if (nextSegments !== this._frameSegments) {
            this._frameSegments = nextSegments;
            this._frames = new Float32Array((nextSegments + 1) * 9);
        }
        return this.rebuildFrames();
    }

    rebuildFrames() {
        const segmentLength = this.length / this._frameSegments;
        this._centerline.sampleCenterline(0, this._position, this._tangent);
        this._frame.reset(this._tangent, this._initialUp);
        this._storeFrame(0);
        for (let index = 1; index <= this._frameSegments; index += 1) {
            this._centerline.sampleCenterline(segmentLength * index, this._position, this._tangent);
            this._frame.transport(this._tangent);
            this._storeFrame(index);
        }
        return this;
    }

    sampleCenterline(distance: number, position: THREE.Vector3, tangent: THREE.Vector3) {
        this._centerline.sampleCenterline(distance, position, tangent);
    }

    sample(distance: number, target: CorridorSample) {
        const sampledDistance = this.closed
            ? wrapDistance(distance, this.length)
            : THREE.MathUtils.clamp(distance, 0, this.length);
        const progress = this.length > 0.0001 ? sampledDistance / this.length : 0;
        this._centerline.sampleCenterline(sampledDistance, target.position, target.tangent);
        target.tangent.normalize();

        const frameValue = progress * this._frameSegments;
        const lowerIndex = Math.min(this._frameSegments, Math.max(0, Math.floor(frameValue)));
        const upperIndex = Math.min(this._frameSegments, lowerIndex + 1);
        const mix = frameValue - lowerIndex;
        const lowerOffset = lowerIndex * 9;
        const upperOffset = upperIndex * 9;
        this._storedTangent.fromArray(this._frames, lowerOffset);
        this._nextTangent.fromArray(this._frames, upperOffset);
        this._storedTangent.lerp(this._nextTangent, mix).normalize();
        this._storedUp.fromArray(this._frames, lowerOffset + 3);
        this._nextUp.fromArray(this._frames, upperOffset + 3);
        this._storedUp.lerp(this._nextUp, mix).normalize();
        this._transport.setFromUnitVectors(this._storedTangent, target.tangent);
        target.up.copy(this._storedUp).applyQuaternion(this._transport);
        target.up.addScaledVector(target.tangent, -target.up.dot(target.tangent));
        if (target.up.lengthSq() < 0.000001) target.up.copy(this._initialUp);
        target.up.normalize();
        target.right.crossVectors(target.up, target.tangent).normalize();
        target.up.crossVectors(target.tangent, target.right).normalize();
        this._matrix.makeBasis(target.right, target.up, target.tangent);
        target.orientation.setFromRotationMatrix(this._matrix).normalize();
        target.distance = sampledDistance;
        target.progress = progress;
        target.radiusU = this._radiusU;
        target.radiusV = this._radiusV;
        target.safetyRadius = this._safetyRadius;
        target.captureRadius = this._captureRadius;
        return target;
    }

    private _storeFrame(index: number) {
        const offset = index * 9;
        this._frame.tangent.toArray(this._frames, offset);
        this._frame.up.toArray(this._frames, offset + 3);
        this._frame.right.toArray(this._frames, offset + 6);
    }
}
