import * as THREE from "three";

export type CorridorRadii = {
    radiusU: number;
    radiusV: number;
    safetyRadius: number;
    captureRadius: number;
};

export class CorridorSample {
    readonly position = new THREE.Vector3();
    readonly tangent = new THREE.Vector3(0, 0, 1);
    readonly up = new THREE.Vector3(0, 1, 0);
    readonly right = new THREE.Vector3(1, 0, 0);
    readonly orientation = new THREE.Quaternion();
    distance = 0;
    progress = 0;
    radiusU = 1;
    radiusV = 1;
    safetyRadius = 0;
    captureRadius = 0;
}

export interface CorridorCenterlineSampler {
    readonly length: number;
    readonly closed: boolean;
    sampleCenterline(distance: number, position: THREE.Vector3, tangent: THREE.Vector3): void;
}

export interface CorridorSampler extends CorridorCenterlineSampler {
    sample(distance: number, target: CorridorSample): CorridorSample;
}

export type CorridorMotionInput = {
    /** Быстрый локальный стрейф внутри сечения corridor. */
    u: number;
    /** Быстрый локальный подъём/снижение внутри сечения corridor. */
    v: number;
    /** -1 тормозит, +1 ускоряет автоматическое движение. */
    throttle: number;
    /** Разрешает медленно изгибать будущий macro-route. */
    macroSteering: boolean;
};

export type CorridorMotionSettings = {
    minSpeed: number;
    maxSpeed: number;
    cruiseSpeed: number;
    acceleration: number;
    braking: number;
    speedResponse: number;
    localImpulse: number;
    localDrag: number;
    localCentering: number;
    localBoundarySpring: number;
    maxLocalVelocity: number;
    inputDeadzone: number;
    macroDelay: number;
    macroResponse: number;
    macroReturn: number;
    maxMacroSteerU: number;
    maxMacroSteerV: number;
};

export class CorridorRuntimeState {
    readonly sample = new CorridorSample();
    readonly position = new THREE.Vector3();
    readonly velocity = new THREE.Vector3();
    readonly orientation = new THREE.Quaternion();
    distance = 0;
    speed = 0;
    u = 0;
    v = 0;
    uVelocity = 0;
    vVelocity = 0;
    macroSteerU = 0;
    macroSteerV = 0;
    macroHoldTime = 0;

    reset() {
        this.position.set(0, 0, 0);
        this.velocity.set(0, 0, 0);
        this.orientation.identity();
        this.distance = 0;
        this.speed = 0;
        this.u = 0;
        this.v = 0;
        this.uVelocity = 0;
        this.vVelocity = 0;
        this.macroSteerU = 0;
        this.macroSteerV = 0;
        this.macroHoldTime = 0;
        return this;
    }
}

export function clampUnitInput(value: number, deadzone: number) {
    const absolute = Math.abs(value);
    if (absolute <= deadzone) return 0;
    const normalized = (absolute - deadzone) / Math.max(0.0001, 1 - deadzone);
    return Math.sign(value) * Math.min(1, normalized);
}

export function wrapDistance(distance: number, length: number) {
    if (length <= 0.0001) return 0;
    return ((distance % length) + length) % length;
}

export function damp(current: number, target: number, response: number, delta: number) {
    return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-Math.max(0, response) * delta));
}
