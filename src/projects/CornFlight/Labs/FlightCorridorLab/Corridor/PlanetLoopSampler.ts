import * as THREE from "three";
import { CorridorCenterlineSampler, wrapDistance } from "./CorridorTypes";

export type PlanetLoopSettings = {
    center: THREE.Vector3;
    planetRadius: number;
    altitude: number;
    orbitAxis: THREE.Vector3;
    startNormal: THREE.Vector3;
    direction: 1 | -1;
};

/** Замкнутая центральная линия вокруг планеты без выделений в sample(). */
export class PlanetLoopSampler implements CorridorCenterlineSampler {
    readonly closed = true;
    readonly center = new THREE.Vector3();
    readonly orbitAxis = new THREE.Vector3(0, 0, 1);
    readonly startNormal = new THREE.Vector3(0, 1, 0);
    length = Math.PI * 2;
    orbitRadius = 1;
    direction: 1 | -1 = 1;

    private readonly _rotation = new THREE.Quaternion();
    private readonly _normal = new THREE.Vector3();
    private readonly _fallback = new THREE.Vector3();

    constructor(settings: PlanetLoopSettings) {
        this.applySettings(settings);
    }

    applySettings(settings: PlanetLoopSettings) {
        this.center.copy(settings.center);
        this.orbitRadius = Math.max(0.001, settings.planetRadius + settings.altitude);
        this.length = Math.PI * 2 * this.orbitRadius;
        this.direction = settings.direction < 0 ? -1 : 1;
        this.orbitAxis.copy(settings.orbitAxis).normalize();
        if (this.orbitAxis.lengthSq() < 0.000001) this.orbitAxis.set(0, 0, 1);
        this.startNormal.copy(settings.startNormal)
            .addScaledVector(this.orbitAxis, -settings.startNormal.dot(this.orbitAxis));
        if (this.startNormal.lengthSq() < 0.000001) {
            this._fallback.set(Math.abs(this.orbitAxis.y) < 0.9 ? 0 : 1, Math.abs(this.orbitAxis.y) < 0.9 ? 1 : 0, 0);
            this.startNormal.copy(this._fallback).addScaledVector(this.orbitAxis, -this._fallback.dot(this.orbitAxis));
        }
        this.startNormal.normalize();
        return this;
    }

    sampleCenterline(distance: number, position: THREE.Vector3, tangent: THREE.Vector3) {
        const angle = wrapDistance(distance, this.length) / this.orbitRadius * this.direction;
        this._rotation.setFromAxisAngle(this.orbitAxis, angle);
        this._normal.copy(this.startNormal).applyQuaternion(this._rotation).normalize();
        position.copy(this.center).addScaledVector(this._normal, this.orbitRadius);
        tangent.crossVectors(this.orbitAxis, this._normal).multiplyScalar(this.direction).normalize();
    }
}
