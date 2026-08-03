import { Vector3 } from "three";

import { clamp01 } from "../../../../helper/Easing";
import { evalCurve } from "@soulmine/tp-menu/tweakpane/MotionCurve";
import {
    heroCanGlide,
    heroMotionRangeT,
    heroUsesSpaceField,
    heroUsesWorldPhysics,
} from "./HeroMotionConfig";
import { HeroFlightImpulse, HeroMotionConfig } from "./HeroMotionTypes";

export type HeroHorizontalMotionState = {
    moveVelocity: Vector3;
    inertiaVelocity: Vector3;
    appliedMoveVelocity: Vector3;
    effectiveMoveVelocity: Vector3;
    // Выход agility: позиция на кривой 0..1 и итоговый множитель времени отклика.
    agilityK?: number;
    agilityMul?: number;
};

export type HeroVerticalStepResult = {
    positionDeltaY: number;
    verticalVelocity: number;
    diveHeldTime: number;
    jumpLiftVelocity: number;
    glideWeight: number;
    glideAccel: number;
    diveAccel: number;
    dragAccel: number;
    groundedIdle: boolean;
};

export type HeroVerticalForceSample = {
    nextDiveHeldTime: number;
    glideWeight: number;
    glideAccel: number;
    diveAccel: number;
    dragAccel: number;
    acceleration: number;
    forecastBaseAcceleration: number;
    forecastDragK: number;
};

export type HeroVerticalForceSampleInput = {
    delta: number;
    grounded: boolean;
    diveHeld: boolean;
    flightMotionSpeed: number;
    verticalVelocity: number;
    diveHeldTime: number;
    jumpLiftVelocity?: number;
    releasedImpulseVelocity?: number;
    terrainApproachK?: number;
};

export type HeroVerticalAnimationSignalInput = {
    diveHeld: boolean;
    physicalVelocity: number;
    diveSignalFloor: number;
    jumpVelocity: number;
    airLiftVelocity: number;
    cameraControlActive: boolean;
    cameraVelocity: number;
};

const _zeroVelocity = new Vector3();

export function createHeroVerticalStepResult(): HeroVerticalStepResult {
    return {
        positionDeltaY: 0,
        verticalVelocity: 0,
        diveHeldTime: 0,
        jumpLiftVelocity: 0,
        glideWeight: 0,
        glideAccel: 0,
        diveAccel: 0,
        dragAccel: 0,
        groundedIdle: false,
    };
}

export function createHeroVerticalForceSample(): HeroVerticalForceSample {
    return {
        nextDiveHeldTime: 0,
        glideWeight: 0,
        glideAccel: 0,
        diveAccel: 0,
        dragAccel: 0,
        acceleration: 0,
        forecastBaseAcceleration: 0,
        forecastDragK: 0,
    };
}

const _verticalForceSample = createHeroVerticalForceSample();

export function resolveHeroVerticalAnimationSignal(input: HeroVerticalAnimationSignalInput) {
    if (input.diveHeld) {
        return -Math.max(
            0.0001,
            Math.max(0, -input.physicalVelocity),
            Math.max(0, input.diveSignalFloor),
        );
    }

    const liftVelocity = Math.max(0, input.jumpVelocity, input.airLiftVelocity);
    if (liftVelocity > 0.0001) return liftVelocity;

    if (!input.cameraControlActive) return 0;
    return Number.isFinite(input.cameraVelocity) ? input.cameraVelocity : 0;
}

export function sampleHeroVerticalForces(
    conf: HeroMotionConfig,
    input: HeroVerticalForceSampleInput,
    out: HeroVerticalForceSample = createHeroVerticalForceSample(),
) {
    const mass = Math.max(0.01, conf.body.mass);
    const worldPhysicsEnabled = heroUsesWorldPhysics(conf);
    const nextDiveHeldTime = input.diveHeld ? input.diveHeldTime + input.delta : 0;

    let diveForce = 0;
    if (input.diveHeld) {
        const diveT = clamp01(nextDiveHeldTime / Math.max(0.01, conf.fall.dive_t));
        const diveMul = evalCurve(conf.fall.dive_curve, diveT);
        diveForce = -conf.fall.dive_acc * diveMul * mass;
    }

    const gravityAccelerationValue = worldPhysicsEnabled ? conf.field.gravity : 0;
    const gravityForce = -gravityAccelerationValue * mass;
    const glideEnabled = worldPhysicsEnabled
        && heroCanGlide(conf)
        && conf.motion.glide.enabled !== false
        && !input.diveHeld;
    const glideDescending = glideEnabled
        && !input.grounded
        && input.verticalVelocity < -0.0001
        && (input.jumpLiftVelocity ?? 0) <= 0.0001
        && (input.releasedImpulseVelocity ?? 0) <= 0.0001;
    const rawGlideWeight = glideDescending
        ? heroMotionRangeT(Math.max(0, input.flightMotionSpeed), conf.motion.glide.speed_range)
        : 0;
    const approachScale = 1 - clamp01(input.terrainApproachK ?? 0);
    const glideWeight = rawGlideWeight * approachScale;
    const glideK = Math.max(0, conf.motion.glide.support_k);
    const glideSupportAccel = gravityAccelerationValue * glideK * glideWeight;
    const glideDampingK = glideWeight > 0
        ? glideK * glideWeight / Math.max(0.01, conf.motion.glide.vertical_damping_t)
        : 0;
    const glideAccel = glideSupportAccel - input.verticalVelocity * glideDampingK;

    const glideDragK = glideWeight > 0
        ? glideK * glideWeight * (0.6 + 1.4 * glideWeight)
        : 0;
    const passiveDragK = worldPhysicsEnabled ? conf.field.drag_k : 0;
    const dragK = glideDragK + passiveDragK;
    const dragAccel = -input.verticalVelocity * dragK;
    const diveAcceleration = diveForce / mass;
    const gravityAcceleration = gravityForce / mass;

    out.nextDiveHeldTime = nextDiveHeldTime;
    out.glideWeight = glideWeight;
    out.glideAccel = glideAccel;
    out.diveAccel = Math.max(0, -diveAcceleration);
    out.dragAccel = dragAccel;
    out.acceleration = gravityAcceleration + glideAccel + diveAcceleration + dragAccel;
    out.forecastBaseAcceleration = gravityAcceleration + glideSupportAccel + diveAcceleration;
    out.forecastDragK = glideDampingK + dragK;
    return out;
}

const _impulseStep = { deltaY: 0, releasedVelocity: 0, releasedOverstepY: 0 };

export function updateJumpImpulseDelta(
    conf: HeroMotionConfig,
    flightImpulses: HeroFlightImpulse[],
    delta: number,
) {
    _impulseStep.deltaY = 0;
    _impulseStep.releasedVelocity = 0;
    _impulseStep.releasedOverstepY = 0;

    for (let i = flightImpulses.length - 1; i >= 0; i--) {
        const impulse = flightImpulses[i];
        const curve = impulse.curve ?? conf.jump.jump_curve;
        const elapsedBefore = impulse.elapsed;
        const prevT = Math.min(1, elapsedBefore / impulse.duration);
        const prevValue = impulse.amplitude * evalCurve(curve, prevT);

        impulse.elapsed = Math.min(impulse.duration, elapsedBefore + delta);

        const nextT = Math.min(1, impulse.elapsed / impulse.duration);
        const nextValue = impulse.amplitude * evalCurve(curve, nextT);
        _impulseStep.deltaY += nextValue - prevValue;

        if (impulse.elapsed >= impulse.duration - 0.000001) {
            // Ground takeoff целиком принадлежит jump_1_curve. Передача её
            // конечного наклона в vy создавала второй, уже неуправляемый подъём.
            if (impulse.kind !== "start") {
                const sampleDt = Math.min(1 / 60, impulse.duration);
                const tailT = Math.max(0, (impulse.duration - sampleDt) / impulse.duration);
                const tailValue = impulse.amplitude * evalCurve(curve, tailT);
                const releasedV = Math.max(0, nextValue - tailValue) / sampleDt;
                const overT = Math.max(0, Math.min(delta, elapsedBefore + delta - impulse.duration));
                _impulseStep.releasedVelocity += releasedV;
                _impulseStep.releasedOverstepY -= releasedV * (delta - overT);
            }
            flightImpulses.splice(i, 1);
        }
    }

    return _impulseStep;
}

const _agilityDelta = new Vector3();
const _agilityDir = new Vector3();
const _agilityParallel = new Vector3();

export type HeroHorizontalMotionContext = {
    /** Есть ли какая-либо горизонтальная команда (движение или торможение назад). */
    hasCommand: boolean;
    grounded: boolean;
};

const _defaultHorizontalContext: HeroHorizontalMotionContext = { hasCommand: true, grounded: false };

export function updateHorizontalMotionState(
    conf: HeroMotionConfig,
    desiredVelocity: Vector3,
    surfaceFlowVelocity: Vector3,
    environmentVelocity: Vector3,
    delta: number,
    state: HeroHorizontalMotionState,
    context: HeroHorizontalMotionContext = _defaultHorizontalContext,
    includeExternalMotion = true,
) {
    const fieldEnabled = heroUsesSpaceField(conf);
    const arcadeMove = fieldEnabled && conf.field.controller === "ARCADE_FLOW"
        ? conf.field.arcade.move
        : null;
    const cruise = conf.motion?.cruise;
    // «Космос»-скольжение действует только в воздухе и только без команды игрока:
    // нажатая клавиша (в т.ч. торможение назад с нулевым desired) и земля гасят как раньше.
    const physicsOff = !heroUsesWorldPhysics(conf);
    const vacuumCoast = physicsOff && !context.grounded && !context.hasCommand;
    const hasDesired = desiredVelocity.lengthSq() > 0.0000001;
    const currentSpeedSq = state.moveVelocity.lengthSq();
    const currentSpeed = Math.sqrt(currentSpeedSq);
    const opposeCommand = hasDesired && currentSpeedSq > 0.0000001
        && desiredVelocity.dot(state.moveVelocity) < 0;
    const targetSlowerThanCurrent = hasDesired
        && !opposeCommand
        && desiredVelocity.lengthSq() < state.moveVelocity.lengthSq();
    // Противоположный input (например, резко в назад при движении вперёд)
    // не должен рвать инерцию в ноль одним кадром — даём ей сглаженный демпф.
    const reverseBlend = opposeCommand ? 0.45 : 1;
    const baseResponseTime = hasDesired
        ? targetSlowerThanCurrent
            ? Math.max(0.001, cruise?.dec_time ?? arcadeMove?.dec_time ?? conf.move.dec_time)
            : Math.max(0.001, cruise?.acc_time ?? arcadeMove?.acc_time ?? conf.move.acc_time)
        : Math.max(0.001, cruise?.dec_time ?? arcadeMove?.dec_time ?? conf.move.dec_time);
    const responseTime = baseResponseTime * reverseBlend;

    // Манёвренность от скорости масштабирует ТОЛЬКО поворотную (поперечную) составляющую:
    // прямолинейный разгон и торможение остаются на базовых acc/dec_time.
    const agility = conf.motion?.agility;
    let agilityK = 0;
    let agilityMul = 1;
    const speedNow = state.moveVelocity.length();
    if (agility && agility.enabled !== false) {
        agilityK = clamp01(evalCurve(agility.curve, heroMotionRangeT(speedNow, agility.speed_range)));
        agilityMul = Math.max(
            0.05,
            agility.response_mul.min + (agility.response_mul.max - agility.response_mul.min) * agilityK,
        );
    }
    const moveBlend = 1 - Math.exp(-delta / Math.max(0.001, responseTime));

    if (!vacuumCoast) {
        if (hasDesired && agilityMul !== 1 && !opposeCommand && speedNow > 0.0001) {
            _agilityDelta.copy(desiredVelocity).sub(state.moveVelocity);
            _agilityDir.copy(state.moveVelocity).multiplyScalar(1 / speedNow);
            _agilityParallel.copy(_agilityDir).multiplyScalar(_agilityDelta.dot(_agilityDir));
            const turnBlend = 1 - Math.exp(-delta / Math.max(0.001, baseResponseTime * agilityMul));
            state.moveVelocity.addScaledVector(_agilityParallel, moveBlend);
            _agilityDelta.sub(_agilityParallel);
            state.moveVelocity.addScaledVector(_agilityDelta, turnBlend);
        } else {
            state.moveVelocity.lerp(desiredVelocity, moveBlend);
        }
    }
    if (!hasDesired && state.moveVelocity.lengthSq() < 0.0000001) {
        state.moveVelocity.set(0, 0, 0);
    }

    const inertiaTime = Math.max(0.001, (arcadeMove?.inertia_t ?? conf.body.inertia_t) * conf.body.mass);
    const inertiaBlendBase = 1 - Math.exp(-delta / inertiaTime);
    const mediumDragK = physicsOff
        ? 0
        : conf.field.controller === "ARCADE_FLOW" && conf.field.arcade.surface.enabled !== false
            ? conf.field.arcade.surface.flow_drag_k
            : conf.field.controller === "NEAR_FIELD"
                ? conf.field.drag_k
                : 0;
    const mediumDragBlend = clamp01(mediumDragK * delta);
    // Инерционный хвост не распадается сам по себе только в «космос»-скольжении.
    // Нельзя насильственно убивать инерцию при любом input:
    // при активном управлении она затухает мягче, чтобы не возникало
    // “плавания/залипания” при смене направления и прыжке.
    const inertiaInputMul = hasDesired ? 0.35 : 1;
    const inertiaBlend = vacuumCoast ? mediumDragBlend : Math.max(
        inertiaBlendBase * inertiaInputMul,
        mediumDragBlend,
    );

    state.inertiaVelocity.lerp(_zeroVelocity, inertiaBlend);
    if (state.inertiaVelocity.lengthSq() < 0.0000001) {
        state.inertiaVelocity.set(0, 0, 0);
    }

    state.appliedMoveVelocity.copy(state.moveVelocity).add(state.inertiaVelocity);
    if (includeExternalMotion && fieldEnabled) {
        state.effectiveMoveVelocity
            .copy(state.appliedMoveVelocity)
            .add(surfaceFlowVelocity)
            .add(environmentVelocity);
    } else {
        state.effectiveMoveVelocity.copy(state.appliedMoveVelocity);
    }
    state.agilityK = agilityK;
    state.agilityMul = agilityMul;

    return state.moveVelocity;
}

export function stepVerticalMotion(
    conf: HeroMotionConfig,
    flightImpulses: HeroFlightImpulse[],
    delta: number,
    grounded: boolean,
    diveHeld: boolean,
    flightMotionSpeed: number,
    verticalVelocity: number,
    diveHeldTime: number,
    out: HeroVerticalStepResult = createHeroVerticalStepResult(),
    terrainApproachK = 0,
) {
    const safeDelta = Math.max(0.0001, delta);
    // Явное пике становится новым вертикальным состоянием. Остаток jump-curve
    // не должен продолжать поднимать героя одновременно с dive-curve.
    if (diveHeld && flightImpulses.length > 0) {
        flightImpulses.length = 0;
    }
    const impulseStep = updateJumpImpulseDelta(conf, flightImpulses, delta);
    const jumpDeltaY = impulseStep.deltaY;
    const jumpLiftVelocity = jumpDeltaY / safeDelta;
    const releasedImpulseVelocity = impulseStep.releasedVelocity;
    const releasedOverstepY = impulseStep.releasedOverstepY;

    if (grounded && flightImpulses.length === 0 && !diveHeld) {
        out.positionDeltaY = 0;
        out.verticalVelocity = 0;
        out.diveHeldTime = 0;
        out.jumpLiftVelocity = 0;
        out.glideWeight = 0;
        out.glideAccel = 0;
        out.diveAccel = 0;
        out.dragAccel = 0;
        out.groundedIdle = true;
        return out;
    }

    const forces = sampleHeroVerticalForces(conf, {
        delta,
        grounded,
        diveHeld,
        flightMotionSpeed,
        verticalVelocity,
        diveHeldTime,
        jumpLiftVelocity,
        releasedImpulseVelocity,
        terrainApproachK,
    }, _verticalForceSample);
    let nextVerticalVelocity = verticalVelocity + forces.acceleration * delta + releasedImpulseVelocity;
    if (forces.glideWeight > 0 && nextVerticalVelocity > 0) {
        nextVerticalVelocity = 0;
    }
    if (jumpLiftVelocity > 0.0001 && nextVerticalVelocity < 0) {
        nextVerticalVelocity = 0;
    }

    out.positionDeltaY = jumpDeltaY + nextVerticalVelocity * delta + releasedOverstepY;
    out.verticalVelocity = nextVerticalVelocity;
    out.diveHeldTime = forces.nextDiveHeldTime;
    out.jumpLiftVelocity = jumpLiftVelocity;
    out.glideWeight = forces.glideWeight;
    out.glideAccel = forces.glideAccel;
    out.diveAccel = forces.diveAccel;
    out.dragAccel = forces.dragAccel;
    out.groundedIdle = false;
    return out;
}
