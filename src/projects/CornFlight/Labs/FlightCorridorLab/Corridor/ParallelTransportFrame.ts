import * as THREE from "three";

export class ParallelTransportFrame {
    readonly tangent = new THREE.Vector3(0, 0, 1);
    readonly up = new THREE.Vector3(0, 1, 0);
    readonly right = new THREE.Vector3(1, 0, 0);
    readonly orientation = new THREE.Quaternion();

    private readonly _transport = new THREE.Quaternion();
    private readonly _matrix = new THREE.Matrix4();
    private readonly _fallback = new THREE.Vector3();

    reset(tangent: THREE.Vector3, preferredUp: THREE.Vector3) {
        this.tangent.copy(tangent).normalize();
        this.up.copy(preferredUp).addScaledVector(this.tangent, -preferredUp.dot(this.tangent));
        if (this.up.lengthSq() < 0.000001) {
            this._fallback.set(Math.abs(this.tangent.y) < 0.9 ? 0 : 1, Math.abs(this.tangent.y) < 0.9 ? 1 : 0, 0);
            this.up.copy(this._fallback).addScaledVector(this.tangent, -this._fallback.dot(this.tangent));
        }
        this.up.normalize();
        this.right.crossVectors(this.up, this.tangent).normalize();
        this.up.crossVectors(this.tangent, this.right).normalize();
        return this._updateOrientation();
    }

    transport(nextTangent: THREE.Vector3) {
        this._fallback.copy(nextTangent).normalize();
        if (this._fallback.lengthSq() < 0.000001) return this;
        this._transport.setFromUnitVectors(this.tangent, this._fallback);
        this.up.applyQuaternion(this._transport);
        this.right.applyQuaternion(this._transport);
        this.tangent.copy(this._fallback);

        this.right.addScaledVector(this.tangent, -this.right.dot(this.tangent));
        if (this.right.lengthSq() < 0.000001) this.right.crossVectors(this.up, this.tangent);
        this.right.normalize();
        this.up.crossVectors(this.tangent, this.right).normalize();
        return this._updateOrientation();
    }

    private _updateOrientation() {
        this._matrix.makeBasis(this.right, this.up, this.tangent);
        this.orientation.setFromRotationMatrix(this._matrix).normalize();
        return this;
    }
}
