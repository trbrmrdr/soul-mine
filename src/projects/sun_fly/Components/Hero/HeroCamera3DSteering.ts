import { Vector3 } from "three";

import { evalCurve } from "../../../../base/tweakpane/MotionCurve";
import type { Curve4 } from "../../../../base/tweakpane/MotionCurve";
import type { HeroMotionRange } from "./HeroMotionTypes";

const EPSILON = 0.000001;
const HALF_PI_SAFE = Math.PI * 0.5 - 0.001;

export type HeroCamera3DDirectionalConfig = {
    neutral_pitch: number;
    pitch_deadzone: number;
    flight_pitch_range: HeroMotionRange;
    pitch_curve: Curve4;
};

export type HeroCamera3DSteeringSample = {
    viewPitch: number;
    inputK: number;
    flightPitch: number;
};

export function createHeroCamera3DSteeringSample(): HeroCamera3DSteeringSample {
    return {
        viewPitch: 0,
        inputK: 0,
        flightPitch: 0,
    };
}

function clamp(value: number, min: number, max: number) {
    return Math.max(min, Math.min(max, value));
}

/**
 * Переводит безопасный orbit-pitch камеры в независимый flight-pitch героя.
 * Нейтраль позволяет смотреть немного вниз на спину персонажа и при этом лететь
 * горизонтально. Пределы orbit и flight не обязаны совпадать.
 */
export function sampleHeroCamera3DSteering(
    viewForwardY: number,
    viewPitchMin: number | undefined,
    viewPitchMax: number | undefined,
    conf: HeroCamera3DDirectionalConfig,
    out: HeroCamera3DSteeringSample = createHeroCamera3DSteeringSample(),
) {
    const safeViewY = clamp(Number(viewForwardY) || 0, -1, 1);
    const rawPitch = Math.asin(safeViewY);
    const minPitch = clamp(
        Number.isFinite(viewPitchMin) ? Number(viewPitchMin) : -HALF_PI_SAFE,
        -HALF_PI_SAFE,
        HALF_PI_SAFE,
    );
    const maxPitch = clamp(
        Number.isFinite(viewPitchMax) ? Number(viewPitchMax) : HALF_PI_SAFE,
        minPitch + EPSILON,
        HALF_PI_SAFE,
    );
    const neutral = clamp(Number(conf.neutral_pitch) || 0, minPitch, maxPitch);
    const deadzone = Math.max(0, Number(conf.pitch_deadzone) || 0);
    const delta = rawPitch - neutral;
    const sign = Math.sign(delta);
    const distance = Math.max(0, Math.abs(delta) - deadzone);
    const available = sign >= 0
        ? Math.max(EPSILON, maxPitch - neutral - deadzone)
        : Math.max(EPSILON, neutral - minPitch - deadzone);
    const rawK = clamp(distance / available, 0, 1);
    const curvedK = rawK > 0 ? evalCurve(conf.pitch_curve, rawK) : 0;
    const flightLimit = sign >= 0
        ? Math.max(0, Number(conf.flight_pitch_range?.max) || 0)
        : Math.max(0, -(Number(conf.flight_pitch_range?.min) || 0));

    out.viewPitch = rawPitch;
    out.inputK = sign * curvedK;
    out.flightPitch = clamp(sign * curvedK * flightLimit, -HALF_PI_SAFE, HALF_PI_SAFE);
    return out;
}

/**
 * Собирает единый XYZ target. Его длина равна targetSpeed: при подъёме скорость
 * перераспределяется между горизонталью и Y, а не добавляется вторым каналом.
 */
export function writeHeroCamera3DDesiredVelocity(
    outVelocity: Vector3,
    outSteeringForward: Vector3,
    horizontalForward: Vector3,
    horizontalRight: Vector3,
    flightPitch: number,
    forwardInput: number,
    sideInput: number,
    targetSpeed: number,
    inputEnabled: boolean,
) {
    const forwardX = Number(horizontalForward.x) || 0;
    const forwardZ = Number(horizontalForward.z) || 0;
    const forwardLength = Math.hypot(forwardX, forwardZ);
    const inverseForwardLength = forwardLength > EPSILON ? 1 / forwardLength : 0;
    const canonicalX = forwardLength > EPSILON ? forwardX * inverseForwardLength : 0;
    const canonicalZ = forwardLength > EPSILON ? forwardZ * inverseForwardLength : 1;
    const safePitch = clamp(Number(flightPitch) || 0, -HALF_PI_SAFE, HALF_PI_SAFE);
    const pitchCos = Math.cos(safePitch);

    outSteeringForward.set(
        canonicalX * pitchCos,
        Math.sin(safePitch),
        canonicalZ * pitchCos,
    );
    outVelocity.set(0, 0, 0);
    if (!inputEnabled) return outVelocity;

    const forward = Math.max(0, Number(forwardInput) || 0);
    const side = Number(sideInput) || 0;
    if (Math.abs(side) > EPSILON) {
        outVelocity.addScaledVector(horizontalRight, side);
    }
    if (forward > EPSILON) {
        outVelocity.addScaledVector(outSteeringForward, forward);
    }

    const inputLength = outVelocity.length();
    if (inputLength > EPSILON) {
        outVelocity
            .multiplyScalar(1 / inputLength)
            .multiplyScalar(Math.max(0, targetSpeed) * Math.min(1, inputLength));
    }
    return outVelocity;
}
