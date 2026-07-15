import * as THREE from "three";
import { CorridorSample, damp } from "./CorridorTypes";

export type PlanetSurfaceNavigationSettings = {
    cruiseSpeed: number;
    minSpeed: number;
    maxSpeed: number;
    acceleration: number;
    braking: number;
    turnRate: number;
    turnResponse: number;
    minAltitude: number;
    maxAltitude: number;
    altitudeSpeed: number;
    altitudeResponse: number;
};

export type PlanetSurfaceNavigationInput = {
    steer: number;
    vertical: number;
    throttle: number;
};

/** Структурная граница, с которой напрямую совместим WorldFlowMotionState. */
export type PlanetSurfaceWorldBoundary = {
    readonly position: THREE.Vector3;
    readonly velocity: THREE.Vector3;
    readonly tangent?: THREE.Vector3;
    readonly up?: THREE.Vector3;
    readonly angularVelocity?: THREE.Vector3;
    readonly speed?: number;
    readonly routeDistance?: number;
};

export type PlanetSurfaceWorldAdoptionOptions = {
    altitude?: number;
    altitudeVelocity?: number;
    speed?: number;
    turnVelocity?: number;
    travelled?: number;
    /** Используется только для намеренного входа в жёсткие gameplay-границы. */
    clampAltitude?: boolean;
    clampSpeed?: boolean;
};

/**
 * Движение непосредственно по сферической поверхности. Позиция всегда строится
 * из surfaceNormal и высоты над планетой; фиксированной орбитальной окружности нет.
 */
export class PlanetSurfaceNavigator {
    readonly center = new THREE.Vector3();
    readonly surfaceNormal = new THREE.Vector3(0, 1, 0);
    readonly forward = new THREE.Vector3(1, 0, 0);
    readonly right = new THREE.Vector3(0, 0, -1);
    readonly up = this.surfaceNormal;
    readonly position = new THREE.Vector3();
    readonly velocity = new THREE.Vector3();
    readonly orientation = new THREE.Quaternion();
    radius = 600;
    surfaceRadius = 600;
    altitude = 45;
    altitudeVelocity = 0;
    speed = 230;
    turnVelocity = 0;
    travelled = 0;

    private readonly _settings: PlanetSurfaceNavigationSettings;
    private readonly _previousPosition = new THREE.Vector3();
    private readonly _rotation = new THREE.Quaternion();
    private readonly _sampleNormal = new THREE.Vector3();
    private readonly _sampleForward = new THREE.Vector3();
    private readonly _sampleRight = new THREE.Vector3();
    private readonly _adoptPosition = new THREE.Vector3();
    private readonly _adoptVelocity = new THREE.Vector3();
    private readonly _adoptForward = new THREE.Vector3();
    private readonly _matrix = new THREE.Matrix4();
    private _surfaceRadiusProvider: ((normal: THREE.Vector3) => number) | null = null;

    constructor(settings: PlanetSurfaceNavigationSettings) {
        this._settings = { ...settings };
        this.applySettings(settings);
        this._updateFrame();
    }

    applySettings(settings: PlanetSurfaceNavigationSettings) {
        this._settings.cruiseSpeed = Math.max(0, settings.cruiseSpeed);
        this._settings.minSpeed = Math.max(0, Math.min(settings.minSpeed, settings.maxSpeed));
        this._settings.maxSpeed = Math.max(this._settings.minSpeed, settings.maxSpeed);
        this._settings.acceleration = Math.max(0, settings.acceleration);
        this._settings.braking = Math.max(0, settings.braking);
        this._settings.turnRate = Math.max(0, settings.turnRate);
        this._settings.turnResponse = Math.max(0, settings.turnResponse);
        this._settings.minAltitude = Math.max(0, Math.min(settings.minAltitude, settings.maxAltitude));
        this._settings.maxAltitude = Math.max(this._settings.minAltitude, settings.maxAltitude);
        this._settings.altitudeSpeed = Math.max(0, settings.altitudeSpeed);
        this._settings.altitudeResponse = Math.max(0, settings.altitudeResponse);
        this.altitude = THREE.MathUtils.clamp(
            this.altitude,
            this._settings.minAltitude,
            this._settings.maxAltitude,
        );
        this.speed = THREE.MathUtils.clamp(this.speed, this._settings.minSpeed, this._settings.maxSpeed);
        this._updateFrame();
        return this;
    }

    setSurfaceRadiusProvider(provider: ((normal: THREE.Vector3) => number) | null) {
        this._surfaceRadiusProvider = provider;
        this._updateFrame();
        return this;
    }

    reset(
        center: THREE.Vector3,
        radius: number,
        normal: THREE.Vector3,
        forward: THREE.Vector3,
        altitude: number,
        speed = this._settings.cruiseSpeed,
    ) {
        this.center.copy(center);
        this.radius = Math.max(1, radius);
        this.surfaceNormal.copy(normal).normalize();
        if (this.surfaceNormal.lengthSq() < 0.000001) this.surfaceNormal.set(0, 1, 0);
        this.forward.copy(forward)
            .addScaledVector(this.surfaceNormal, -forward.dot(this.surfaceNormal));
        if (this.forward.lengthSq() < 0.000001) {
            this.forward.set(1, 0, 0)
                .addScaledVector(this.surfaceNormal, -this.surfaceNormal.x);
        }
        if (this.forward.lengthSq() < 0.000001) {
            this.forward.set(0, 0, 1)
                .addScaledVector(this.surfaceNormal, -this.surfaceNormal.z);
        }
        this.forward.normalize();
        this.altitude = THREE.MathUtils.clamp(altitude, this._settings.minAltitude, this._settings.maxAltitude);
        this.altitudeVelocity = 0;
        this.speed = THREE.MathUtils.clamp(speed, this._settings.minSpeed, this._settings.maxSpeed);
        this.turnVelocity = 0;
        this.travelled = 0;
        this._updateFrame();
        this.velocity.copy(this.forward).multiplyScalar(this.speed);
        return this;
    }

    /**
     * Принимает фактическую world boundary другого domain. В отличие от reset
     * метод не обнуляет radial/turn derivatives и сохраняет входные P/V на
     * первом surface-кадре.
     */
    adoptWorldFlowState(
        center: THREE.Vector3,
        radius: number,
        boundary: PlanetSurfaceWorldBoundary,
        options: PlanetSurfaceWorldAdoptionOptions = {},
    ) {
        this._adoptPosition.copy(boundary.position);
        this._adoptVelocity.copy(boundary.velocity);
        this.center.copy(center);
        this.radius = Math.max(1, radius);

        this.surfaceNormal.copy(this._adoptPosition).sub(this.center);
        const radialDistance = this.surfaceNormal.length();
        if (radialDistance > 0.000001) {
            this.surfaceNormal.multiplyScalar(1 / radialDistance);
        } else if (boundary.up && boundary.up.lengthSq() > 0.000001) {
            this.surfaceNormal.copy(boundary.up).normalize();
        } else {
            this.surfaceNormal.set(0, 1, 0);
        }

        this.surfaceRadius = this._readSurfaceRadius(this.surfaceNormal);
        const worldAltitude = Math.max(0, radialDistance - this.surfaceRadius);
        this.altitude = finiteOr(options.altitude, worldAltitude);
        if (options.clampAltitude === true) {
            this.altitude = THREE.MathUtils.clamp(
                this.altitude,
                this._settings.minAltitude,
                this._settings.maxAltitude,
            );
        }

        const radialVelocity = this._adoptVelocity.dot(this.surfaceNormal);
        this._adoptForward.copy(this._adoptVelocity)
            .addScaledVector(this.surfaceNormal, -radialVelocity);
        const tangentSpeed = this._adoptForward.length();
        if (tangentSpeed > 0.000001) {
            this.forward.copy(this._adoptForward).multiplyScalar(1 / tangentSpeed);
        } else if (boundary.tangent && boundary.tangent.lengthSq() > 0.000001) {
            this.forward.copy(boundary.tangent)
                .addScaledVector(this.surfaceNormal, -boundary.tangent.dot(this.surfaceNormal));
        } else {
            this.forward.addScaledVector(this.surfaceNormal, -this.forward.dot(this.surfaceNormal));
        }
        if (this.forward.lengthSq() < 0.000001) {
            this.forward.set(1, 0, 0)
                .addScaledVector(this.surfaceNormal, -this.surfaceNormal.x);
        }
        if (this.forward.lengthSq() < 0.000001) {
            this.forward.set(0, 0, 1)
                .addScaledVector(this.surfaceNormal, -this.surfaceNormal.z);
        }
        this.forward.normalize();

        this.speed = finiteOr(options.speed, tangentSpeed > 0.000001
            ? tangentSpeed
            : finiteOr(boundary.speed, this.speed));
        if (options.clampSpeed === true) {
            this.speed = THREE.MathUtils.clamp(
                this.speed,
                this._settings.minSpeed,
                this._settings.maxSpeed,
            );
        }
        this.altitudeVelocity = finiteOr(options.altitudeVelocity, radialVelocity);
        this.turnVelocity = finiteOr(
            options.turnVelocity,
            boundary.angularVelocity
                ? boundary.angularVelocity.dot(this.surfaceNormal)
                : this.turnVelocity,
        );
        this.travelled = Math.max(
            0,
            finiteOr(options.travelled, finiteOr(boundary.routeDistance, this.travelled)),
        );

        this._updateFrame();
        this.position.copy(this._adoptPosition);
        this.velocity.copy(this._adoptVelocity);
        this._previousPosition.copy(this.position);
        return this;
    }

    update(delta: number, input: PlanetSurfaceNavigationInput) {
        const dt = THREE.MathUtils.clamp(delta, 0, 0.1);
        if (dt <= 0) return this;
        this._previousPosition.copy(this.position);
        const steer = THREE.MathUtils.clamp(input.steer, -1, 1);
        const vertical = THREE.MathUtils.clamp(input.vertical, -1, 1);
        const throttle = THREE.MathUtils.clamp(input.throttle, -1, 1);
        const targetSpeed = throttle >= 0
            ? THREE.MathUtils.lerp(this._settings.cruiseSpeed, this._settings.maxSpeed, throttle)
            : THREE.MathUtils.lerp(this._settings.cruiseSpeed, this._settings.minSpeed, -throttle);
        this.speed = damp(
            this.speed,
            targetSpeed,
            targetSpeed >= this.speed ? this._settings.acceleration : this._settings.braking,
            dt,
        );
        this.turnVelocity = damp(
            this.turnVelocity,
            steer * this._settings.turnRate,
            this._settings.turnResponse,
            dt,
        );
        if (Math.abs(this.turnVelocity) > 0.000001) {
            this._rotation.setFromAxisAngle(this.surfaceNormal, this.turnVelocity * dt);
            this.forward.applyQuaternion(this._rotation).normalize();
        }
        this.altitudeVelocity = damp(
            this.altitudeVelocity,
            vertical * this._settings.altitudeSpeed,
            this._settings.altitudeResponse,
            dt,
        );
        this.altitude = THREE.MathUtils.clamp(
            this.altitude + this.altitudeVelocity * dt,
            this._settings.minAltitude,
            this._settings.maxAltitude,
        );
        if (
            (this.altitude <= this._settings.minAltitude && this.altitudeVelocity < 0)
            || (this.altitude >= this._settings.maxAltitude && this.altitudeVelocity > 0)
        ) {
            this.altitudeVelocity = 0;
        }
        this.right.crossVectors(this.surfaceNormal, this.forward).normalize();
        const distance = this.speed * dt;
        const angle = distance / Math.max(1, this.surfaceRadius + this.altitude);
        this._rotation.setFromAxisAngle(this.right, angle);
        this.surfaceNormal.applyQuaternion(this._rotation).normalize();
        this.forward.applyQuaternion(this._rotation)
            .addScaledVector(this.surfaceNormal, -this.forward.dot(this.surfaceNormal))
            .normalize();
        this.travelled += distance;
        this._updateFrame();
        this.velocity.copy(this.position).sub(this._previousPosition).multiplyScalar(1 / dt);
        return this;
    }

    sampleAhead(distance: number, target: CorridorSample) {
        const angle = Math.max(0, distance) / Math.max(1, this.surfaceRadius + this.altitude);
        this._sampleNormal.copy(this.surfaceNormal);
        this._sampleForward.copy(this.forward);
        this._sampleRight.crossVectors(this._sampleNormal, this._sampleForward).normalize();
        this._rotation.setFromAxisAngle(this._sampleRight, angle);
        this._sampleNormal.applyQuaternion(this._rotation).normalize();
        this._sampleForward.applyQuaternion(this._rotation)
            .addScaledVector(this._sampleNormal, -this._sampleForward.dot(this._sampleNormal))
            .normalize();
        this._sampleRight.crossVectors(this._sampleNormal, this._sampleForward).normalize();
        const sampledRadius = this._readSurfaceRadius(this._sampleNormal);
        target.position.copy(this.center).addScaledVector(this._sampleNormal, sampledRadius + this.altitude);
        target.tangent.copy(this._sampleForward);
        target.up.copy(this._sampleNormal);
        target.right.copy(this._sampleRight);
        this._matrix.makeBasis(target.right, target.up, target.tangent);
        target.orientation.setFromRotationMatrix(this._matrix).normalize();
        target.distance = Math.max(0, distance);
        target.progress = 0;
        target.radiusU = 0;
        target.radiusV = 0;
        target.safetyRadius = 0;
        target.captureRadius = 0;
        return target;
    }

    private _updateFrame() {
        this.forward.addScaledVector(this.surfaceNormal, -this.forward.dot(this.surfaceNormal));
        if (this.forward.lengthSq() < 0.000001) this.forward.set(1, 0, 0);
        this.forward.normalize();
        this.right.crossVectors(this.surfaceNormal, this.forward).normalize();
        this.surfaceRadius = this._readSurfaceRadius(this.surfaceNormal);
        this.position.copy(this.center).addScaledVector(this.surfaceNormal, this.surfaceRadius + this.altitude);
        this._matrix.makeBasis(this.right, this.surfaceNormal, this.forward);
        this.orientation.setFromRotationMatrix(this._matrix).normalize();
    }

    private _readSurfaceRadius(normal: THREE.Vector3) {
        const sampled = Number(this._surfaceRadiusProvider?.(normal));
        return Number.isFinite(sampled) && sampled > 0 ? sampled : this.radius;
    }
}

function finiteOr(value: number | undefined, fallback: number) {
    return Number.isFinite(value) ? value as number : fallback;
}
