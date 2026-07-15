import { Vector3 } from "three";

import type { HeroMotionControlFrame } from "./HeroMotionTypes";

const HORIZONTAL_EPSILON_SQ = 0.000001;
const INPUT_EPSILON = 0.001;

export type HeroHorizontalControlIntentOptions = {
    inputEnabled: boolean;
    forwardInput: number;
    sideInput: number;
    preserveForwardOnSideOnly: boolean;
    isMoving: boolean;
};

/**
 * Записывает канонические горизонтальные оси управления Hero:
 * forward — направление W, right — направление D.
 *
 * `sourceForward` может совпадать с `outForward`: исходные X/Z читаются до
 * записи результата. Вертикальная составляющая всегда отбрасывается.
 */
export function writeHorizontalControlAxes(
    sourceForward: Vector3,
    outForward: Vector3,
    outRight: Vector3,
) {
    const x = sourceForward.x;
    const z = sourceForward.z;
    const lengthSq = x * x + z * z;

    if (lengthSq <= HORIZONTAL_EPSILON_SQ) {
        outForward.set(0, 0, 1);
    } else {
        const inverseLength = 1 / Math.sqrt(lengthSq);
        outForward.set(x * inverseLength, 0, z * inverseLength);
    }

    outRight.set(-outForward.z, 0, outForward.x);
}

/**
 * Собирает ненормализованный горизонтальный input-вектор без изменения frame.
 * Нормализация и масштаб скорости остаются ответственностью HeroMotion.
 */
export function composeHorizontalControlIntent(
    outIntent: Vector3,
    controlFrame: Pick<HeroMotionControlFrame, "forward" | "right">,
    options: HeroHorizontalControlIntentOptions,
) {
    outIntent.set(0, 0, 0);
    if (!options.inputEnabled) return outIntent;

    const hasForwardInput = Math.abs(options.forwardInput) > INPUT_EPSILON;
    const hasSideInput = Math.abs(options.sideInput) > INPUT_EPSILON;
    if (
        options.preserveForwardOnSideOnly
        && options.isMoving
        && hasSideInput
        && !hasForwardInput
    ) {
        outIntent.add(controlFrame.forward);
    }
    if (hasSideInput) {
        outIntent.addScaledVector(controlFrame.right, options.sideInput);
    }
    if (hasForwardInput) {
        outIntent.addScaledVector(controlFrame.forward, options.forwardInput);
    }

    return outIntent;
}
