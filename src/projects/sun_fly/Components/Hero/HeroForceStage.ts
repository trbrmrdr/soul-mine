import { Vector3 } from "three";

import { clamp01 } from "../../../../helper/Easing";
import { evalCurve } from "../../../../base/tweakpane/MotionCurve";
import { HeroFlightImpulse, HeroMotionConfig } from "./HeroMotionTypes";

export type HeroHorizontalMotionState = {
    moveVelocity: Vector3;
    inertiaVelocity: Vector3;
    appliedMoveVelocity: Vector3;
    effectiveMoveVelocity: Vector3;
};

export type HeroVerticalStepResult = {
    positionDeltaY: number;
    verticalVelocity: number;
    diveHeldTime: number;
    jumpLiftVelocity: number;
    liftAccel: number;
    gravityAccel: number;
    diveAccel: number;
    dragAccel: number;
    groundedIdle: boolean;
};

const _zeroVelocity = new Vector3();

export function createHeroVerticalStepResult(): HeroVerticalStepResult {
    return {
        positionDeltaY: 0,
        verticalVelocity: 0,
        diveHeldTime: 0,
        jumpLiftVelocity: 0,
        liftAccel: 0,
        gravityAccel: 0,
        diveAccel: 0,
        dragAccel: 0,
        groundedIdle: false,
    };
}

export function updateJumpImpulseDelta(
    conf: HeroMotionConfig,
    flightImpulses: HeroFlightImpulse[],
    delta: number,
) {
    let deltaY = 0;

    for (let i = flightImpulses.length - 1; i >= 0; i--) {
        const impulse = flightImpulses[i];
        const prevT = Math.min(1, impulse.elapsed / impulse.duration);
        const prevValue = impulse.amplitude * evalCurve(conf.jump.jump_curve, prevT);

        impulse.elapsed = Math.min(impulse.duration, impulse.elapsed + delta);

        const nextT = Math.min(1, impulse.elapsed / impulse.duration);
        const nextValue = impulse.amplitude * evalCurve(conf.jump.jump_curve, nextT);
        deltaY += nextValue - prevValue;

        if (impulse.elapsed >= impulse.duration - 0.000001) {
            flightImpulses.splice(i, 1);
        }
    }

    return deltaY;
}

export function updateHorizontalMotionState(
    conf: HeroMotionConfig,
    desiredVelocity: Vector3,
    surfaceFlowVelocity: Vector3,
    environmentVelocity: Vector3,
    delta: number,
    state: HeroHorizontalMotionState,
) {
    const hasDesired = desiredVelocity.lengthSq() > 0.0000001;
    const responseTime = hasDesired
        ? Math.max(0.001, conf.move.acc_time)
        : Math.max(0.001, conf.move.dec_time);
    const moveBlend = 1 - Math.exp(-delta / responseTime);

    state.moveVelocity.lerp(desiredVelocity, moveBlend);
    if (!hasDesired && state.moveVelocity.lengthSq() < 0.0000001) {
        state.moveVelocity.set(0, 0, 0);
    }

    const inertiaTime = Math.max(0.001, conf.physics.inertia_t * conf.physics.mass);
    const inertiaBlendBase = 1 - Math.exp(-delta / inertiaTime);
    const mediumDragBlend = clamp01(conf.field.drag_k * delta);
    const inertiaBlend = Math.max(inertiaBlendBase, mediumDragBlend);

    state.inertiaVelocity.lerp(_zeroVelocity, inertiaBlend);
    if (state.inertiaVelocity.lengthSq() < 0.0000001) {
        state.inertiaVelocity.set(0, 0, 0);
    }

    state.appliedMoveVelocity.copy(state.moveVelocity).add(state.inertiaVelocity);
    state.effectiveMoveVelocity
        .copy(state.appliedMoveVelocity)
        .add(surfaceFlowVelocity)
        .add(environmentVelocity);

    return state.moveVelocity;
}

export function stepVerticalMotion(
    conf: HeroMotionConfig,
    flightImpulses: HeroFlightImpulse[],
    delta: number,
    grounded: boolean,
    diveHeld: boolean,
    verticalVelocity: number,
    diveHeldTime: number,
    out: HeroVerticalStepResult = createHeroVerticalStepResult(),
) {
    const safeDelta = Math.max(0.0001, delta);
    const mass = Math.max(0.01, conf.physics.mass);
    const jumpDeltaY = updateJumpImpulseDelta(conf, flightImpulses, delta);
    const jumpLiftVelocity = jumpDeltaY / safeDelta;

    if (grounded && flightImpulses.length === 0 && !diveHeld) {
        out.positionDeltaY = 0;
        out.verticalVelocity = 0;
        out.diveHeldTime = 0;
        out.jumpLiftVelocity = 0;
        out.liftAccel = 0;
        out.gravityAccel = conf.fall.gravity;
        out.diveAccel = 0;
        out.dragAccel = 0;
        out.groundedIdle = true;
        return out;
    }

    const nextDiveHeldTime = diveHeld ? diveHeldTime + delta : 0;

    let diveForce = 0;
    if (diveHeld) {
        const diveT = clamp01(nextDiveHeldTime / Math.max(0.01, conf.fall.dive_t));
        const diveMul = evalCurve(conf.fall.fall_curve, diveT);
        diveForce = -conf.fall.dive_acc * diveMul * mass;
    }

    const gravityForce = -conf.fall.gravity * mass;
    let liftForce = 0;
    if (conf.can_fly && !diveHeld) {
        liftForce += conf.fall.gravity * mass * conf.fall.air_drag;
        const hoverTime = 0.22;
        const dampingAcc = (0 - verticalVelocity) / Math.max(0.01, hoverTime);
        liftForce += dampingAcc * mass * conf.fall.air_drag;
    }

    const dragK = conf.can_fly && !diveHeld
        ? conf.fall.air_drag * 2.0 + conf.field.drag_k
        : conf.fall.air_drag * 0.6 + conf.field.drag_k;
    const dragForce = -verticalVelocity * dragK * mass;
    const accelY = (gravityForce + liftForce + diveForce + dragForce) / mass;
    const nextVerticalVelocity = verticalVelocity + accelY * delta;

    out.positionDeltaY = jumpDeltaY + nextVerticalVelocity * delta;
    out.verticalVelocity = nextVerticalVelocity;
    out.diveHeldTime = nextDiveHeldTime;
    out.jumpLiftVelocity = jumpLiftVelocity;
    out.liftAccel = liftForce / mass;
    out.gravityAccel = Math.max(0, -gravityForce / mass);
    out.diveAccel = Math.max(0, -diveForce / mass);
    out.dragAccel = dragForce / mass;
    out.groundedIdle = false;
    return out;
}
