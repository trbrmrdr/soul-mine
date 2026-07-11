import { MathUtils, Vector3 } from "three";

import { HeroCameraConfig } from "./HeroCameraConfig";

// Panel-debug камеры: заполнение monitor-моделей collision debug/diag
// и throttled console-лог спайков. Мировая отрисовка живёт в
// HeroCameraDebugRenderer, сюда вынесена только диагностика панелей.

export type HeroCameraCollisionDebugModel = {
    cam_y: number;
    ground_y: number;
    ground_gap: number;
    required_min_y: number;
    base_lift: number;
    collision_lift: number;
    r0: number;
    r1: number;
    r_lift: number;
    r_ray: number;
    r2: number;
};

export type HeroCameraCollisionDiagModel = {
    view_angle: number;
    raw_jump: number;
    response_jump: number;
    final_jump: number;
    raw_to_response: number;
    response_to_final: number;
    reset: number;
    response_reset: number;
    adopt_reset: number;
    constrained: number;
    solver_c: number;
    hold_t: number;
    base_c: number;
    ground_c: number;
    ray_c: number;
    lift_c: number;
    pull_c: number;
    actor_c: number;
    adopt_c: number;
    final_v: number;
    target_step: number;
    final_dist: number;
    look_target_step: number;
    look_step: number;
    look_dist: number;
};

export class HeroCameraDebugDraw {
    private readonly _diagPrevRawCollision = new Vector3();
    private readonly _diagPrevResponseCollision = new Vector3();
    private readonly _diagPrevFinalCamera = new Vector3();
    private readonly _diagPrevViewDir = new Vector3();
    private readonly _tmpViewDir = new Vector3();
    private _diagPrevRawValid = false;
    private _diagPrevResponseValid = false;
    private _diagPrevFinalValid = false;
    private _diagPrevViewDirValid = false;
    private _responseReset = 0;
    private _adoptReset = 0;
    private _lastLogAt = 0;

    constructor(
        private readonly _conf: HeroCameraConfig,
        private readonly _collisionDebug: HeroCameraCollisionDebugModel,
        private readonly _collisionDiag: HeroCameraCollisionDiagModel,
    ) {}

    markResponseReset() {
        this._responseReset = 1;
    }

    markAdoptReset() {
        this._adoptReset = 1;
    }

    updateCollisionDebug({
        focus,
        camera0,
        camera1,
        rayLiftCamera,
        rayRawCamera,
        camera2,
        cameraPos,
        groundMinY,
        requiredMinY,
        collisionOrbit,
        baseDesired,
        collisionLift,
        collisionMargin,
    }: {
        focus: Vector3;
        camera0: Vector3;
        camera1: Vector3;
        rayLiftCamera: Vector3 | null;
        rayRawCamera: Vector3;
        camera2: Vector3;
        cameraPos: Vector3;
        groundMinY: number | null;
        requiredMinY: number | null;
        collisionOrbit: Vector3;
        baseDesired: Vector3;
        collisionLift: number;
        collisionMargin: number;
    }) {
        const camY = cameraPos.y;
        const safeGroundY = groundMinY != null
            ? groundMinY - collisionMargin
            : camY;
        this._collisionDebug.cam_y = Number(camY.toFixed(4));
        this._collisionDebug.ground_y = Number(safeGroundY.toFixed(4));
        this._collisionDebug.ground_gap = Number((camY - safeGroundY).toFixed(4));
        this._collisionDebug.required_min_y = Number((requiredMinY ?? camY).toFixed(4));
        this._collisionDebug.base_lift = Number(Math.max(0, collisionOrbit.y - baseDesired.y).toFixed(4));
        this._collisionDebug.collision_lift = Number(Math.max(0, collisionLift).toFixed(4));
        this._collisionDebug.r0 = Number(camera0.distanceTo(focus).toFixed(4));
        this._collisionDebug.r1 = Number(camera1.distanceTo(focus).toFixed(4));
        this._collisionDebug.r_lift = Number((rayLiftCamera?.distanceTo(focus) ?? 0).toFixed(4));
        this._collisionDebug.r_ray = Number(rayRawCamera.distanceTo(focus).toFixed(4));
        this._collisionDebug.r2 = Number(camera2.distanceTo(focus).toFixed(4));
    }

    updateCollisionDiag({
        focus,
        rawTarget,
        responseTarget,
        finalCamera,
        constrained,
        solverConstrained,
        baseOrbitConstrained,
        hasGroundClamp,
        hasRayCollision,
        hasHybridLift,
        hasHybridPull,
        hasActorConstraint,
        constraintHoldT,
        adoptActive,
    }: {
        focus: Vector3;
        rawTarget: Vector3;
        responseTarget: Vector3;
        finalCamera: Vector3;
        constrained: boolean;
        solverConstrained: boolean;
        baseOrbitConstrained: boolean;
        hasGroundClamp: boolean;
        hasRayCollision: boolean;
        hasHybridLift: boolean;
        hasHybridPull: boolean;
        hasActorConstraint: boolean;
        constraintHoldT: number;
        adoptActive: boolean;
    }) {
        if (!this._conf.collision.diag_enable) {
            if (
                this._diagPrevRawValid ||
                this._diagPrevResponseValid ||
                this._diagPrevFinalValid ||
                this._diagPrevViewDirValid ||
                this._collisionDiag.reset !== 0 ||
                this._collisionDiag.view_angle !== 0 ||
                this._collisionDiag.raw_jump !== 0 ||
                this._collisionDiag.response_jump !== 0 ||
                this._collisionDiag.final_jump !== 0 ||
                this._collisionDiag.final_v !== 0 ||
                this._collisionDiag.target_step !== 0 ||
                this._collisionDiag.final_dist !== 0 ||
                this._collisionDiag.look_target_step !== 0 ||
                this._collisionDiag.look_step !== 0 ||
                this._collisionDiag.look_dist !== 0
            ) {
                this._resetDiagState();
            }
            return;
        }

        const rawJump = this._diagPrevRawValid
            ? rawTarget.distanceTo(this._diagPrevRawCollision)
            : 0;
        const responseJump = this._diagPrevResponseValid
            ? responseTarget.distanceTo(this._diagPrevResponseCollision)
            : 0;
        const finalJump = this._diagPrevFinalValid
            ? finalCamera.distanceTo(this._diagPrevFinalCamera)
            : 0;
        const viewDir = this._tmpViewDir.copy(focus).sub(finalCamera);
        const viewAngle = this._diagPrevViewDirValid && viewDir.lengthSq() > 0.000001
            ? MathUtils.radToDeg(this._diagPrevViewDir.angleTo(viewDir))
            : 0;
        const reset = Math.max(this._responseReset, this._adoptReset);

        this._collisionDiag.view_angle = this._round(viewAngle);
        this._collisionDiag.raw_jump = this._round(rawJump);
        this._collisionDiag.response_jump = this._round(responseJump);
        this._collisionDiag.final_jump = this._round(finalJump);
        this._collisionDiag.raw_to_response = this._round(rawTarget.distanceTo(responseTarget));
        this._collisionDiag.response_to_final = this._round(responseTarget.distanceTo(finalCamera));
        this._collisionDiag.reset = reset;
        this._collisionDiag.response_reset = this._responseReset;
        this._collisionDiag.adopt_reset = this._adoptReset;
        this._collisionDiag.constrained = constrained ? 1 : 0;
        this._collisionDiag.solver_c = solverConstrained ? 1 : 0;
        this._collisionDiag.hold_t = this._round(constraintHoldT);
        this._collisionDiag.base_c = baseOrbitConstrained ? 1 : 0;
        this._collisionDiag.ground_c = hasGroundClamp ? 1 : 0;
        this._collisionDiag.ray_c = hasRayCollision ? 1 : 0;
        this._collisionDiag.lift_c = hasHybridLift ? 1 : 0;
        this._collisionDiag.pull_c = hasHybridPull ? 1 : 0;
        this._collisionDiag.actor_c = hasActorConstraint ? 1 : 0;
        this._collisionDiag.adopt_c = adoptActive ? 1 : 0;

        this._logDiagIfNeeded(rawJump, responseJump, finalJump, viewAngle, reset);

        this._diagPrevRawCollision.copy(rawTarget);
        this._diagPrevResponseCollision.copy(responseTarget);
        this._diagPrevFinalCamera.copy(finalCamera);
        if (viewDir.lengthSq() > 0.000001) {
            this._diagPrevViewDir.copy(viewDir.normalize());
            this._diagPrevViewDirValid = true;
        } else {
            this._diagPrevViewDirValid = false;
        }
        this._diagPrevRawValid = true;
        this._diagPrevResponseValid = true;
        this._diagPrevFinalValid = true;
        this._responseReset = 0;
        this._adoptReset = 0;
    }

    private _resetDiagState() {
        this._diagPrevRawValid = false;
        this._diagPrevResponseValid = false;
        this._diagPrevFinalValid = false;
        this._diagPrevViewDirValid = false;
        this._responseReset = 0;
        this._adoptReset = 0;
        this._collisionDiag.view_angle = 0;
        this._collisionDiag.raw_jump = 0;
        this._collisionDiag.response_jump = 0;
        this._collisionDiag.final_jump = 0;
        this._collisionDiag.raw_to_response = 0;
        this._collisionDiag.response_to_final = 0;
        this._collisionDiag.reset = 0;
        this._collisionDiag.response_reset = 0;
        this._collisionDiag.adopt_reset = 0;
        this._collisionDiag.constrained = 0;
        this._collisionDiag.solver_c = 0;
        this._collisionDiag.hold_t = 0;
        this._collisionDiag.base_c = 0;
        this._collisionDiag.ground_c = 0;
        this._collisionDiag.ray_c = 0;
        this._collisionDiag.lift_c = 0;
        this._collisionDiag.pull_c = 0;
        this._collisionDiag.actor_c = 0;
        this._collisionDiag.adopt_c = 0;
        this._collisionDiag.final_v = 0;
        this._collisionDiag.target_step = 0;
        this._collisionDiag.final_dist = 0;
        this._collisionDiag.look_target_step = 0;
        this._collisionDiag.look_step = 0;
        this._collisionDiag.look_dist = 0;
    }

    private _logDiagIfNeeded(rawJump: number, responseJump: number, finalJump: number, viewAngle: number, reset: number) {
        if (!this._conf.collision.diag_log) {
            return;
        }

        const rawThreshold = Number(this._conf.collision.diag_threshold);
        const threshold = Math.max(0.02, Number.isFinite(rawThreshold) ? rawThreshold : 0.08);
        const maxJump = Math.max(rawJump, responseJump, finalJump);
        const hasSpike = maxJump >= threshold || (reset > 0 && maxJump >= threshold * 0.5);
        const hasAngleSpike = viewAngle >= MathUtils.clamp(threshold * 35, 0.5, 8);
        if (!hasSpike && !hasAngleSpike) {
            return;
        }

        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        if (now - this._lastLogAt < 500) {
            return;
        }
        this._lastLogAt = now;

        console.info("[HeroCamera][collision_diag]", {
            view_angle: this._collisionDiag.view_angle,
            raw_jump: this._collisionDiag.raw_jump,
            response_jump: this._collisionDiag.response_jump,
            final_jump: this._collisionDiag.final_jump,
            raw_to_response: this._collisionDiag.raw_to_response,
            response_to_final: this._collisionDiag.response_to_final,
            final_v: this._collisionDiag.final_v,
            target_step: this._collisionDiag.target_step,
            final_dist: this._collisionDiag.final_dist,
            look_target_step: this._collisionDiag.look_target_step,
            look_step: this._collisionDiag.look_step,
            look_dist: this._collisionDiag.look_dist,
            reset: this._collisionDiag.reset,
            response_reset: this._collisionDiag.response_reset,
            adopt_reset: this._collisionDiag.adopt_reset,
            constrained: this._collisionDiag.constrained,
            solver_c: this._collisionDiag.solver_c,
            hold_t: this._collisionDiag.hold_t,
            base_c: this._collisionDiag.base_c,
            ground_c: this._collisionDiag.ground_c,
            ray_c: this._collisionDiag.ray_c,
        });
    }

    private _round(value: number) {
        return Number(value.toFixed(4));
    }
}
