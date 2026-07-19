import { MathUtils, PerspectiveCamera, Vector3 } from "three";

import { evalCurve } from "../../../../base/tweakpane/MotionCurve";
import { heroCameraCurveFollowT, HeroCameraConfig } from "./HeroCameraConfig";
import type { HeroCameraMotionState } from "./HeroMotionTypes";
import type { HeroCameraTrace } from "./HeroCameraTrace";
import type { HeroWorldMotionContext } from "./HeroWorldContext";

// FocusRail — "Follow Target" камеры: цепочка rawFocus -> anchor ->
// visualFocus -> lookAtFocus, mode-машина (REST/ACTIVE/FLOW), stable sleep,
// motion deadband и вертикальная lookAt-реакция. Вынесен из HeroCamera.ts
// без изменения поведения (по паттерну HeroCameraTrace/HeroCameraDebugDraw).

// Режим камеры решается первым, слои focus/reaction/grip подчиняются ему.
// REST_*: focus зафиксирован, микрошум worldY игнорируется.
// ACTIVE_VERTICAL: реальное вертикальное действие (jump/dive/fall/intent/selfY).
// FLOW_DRIFT: устойчивый поток несёт птицу — focus следует медленно.
// COLLISION_PROTECTED: collision ограничивает камеру в rest — position можно, focus нет.
export type HeroCameraMode =
    | "REST_SURFACE"
    | "REST_AIR"
    | "ACTIVE_VERTICAL"
    | "FLOW_DRIFT"
    | "COLLISION_PROTECTED";

export const HERO_CAMERA_MODE_NUM: Record<HeroCameraMode, number> = {
    REST_SURFACE: 0,
    REST_AIR: 1,
    ACTIVE_VERTICAL: 2,
    FLOW_DRIFT: 3,
    COLLISION_PROTECTED: 4,
};

export type HeroCameraFocusRailConst = {
    // Camera mode state machine: пороги входа/выхода ACTIVE_VERTICAL,
    // фильтр worldY для FLOW_DRIFT и время затухания rest_k.
    modeEnterK: number;
    modeExitK: number;
    modeHoldT: number;
    flowFilterT: number;
    flowDeadzoneMin: number;
    restFadeT: number;
};

// Хост-хуки координатора: rail не знает про collision solver, spring arm и
// rig напрямую — только читает их состояние через лямбды HeroCamera.
export type HeroCameraFocusRailHost = {
    getSurfaceY: (world: HeroWorldMotionContext, point: Vector3) => number;
    // Радиус для адаптивного deadzone: clamped orbit anchor radius
    // (fallback conf.radius, пока anchor не инициализирован).
    getDeadzoneRadius: () => number;
    getScenePerspective: () => PerspectiveCamera | null;
    getPitchFloor: () => number;
    // Rig обновляется после focus — хук возвращает offset прошлого кадра.
    getRigOffsetY: () => number;
    isCollisionTargetConstrained: () => boolean;
    getTrace: () => HeroCameraTrace;
};

export class HeroCameraFocusRail {
    // Монитор-модель Focus: пишется каждый кадр, читается GUI/trace.
    readonly debug = {
        raw_y: 0,
        anchor_y: 0,
        visual_y: 0,
        look_y: 0,
        focus_d: 0,
        y_t: 0,
        auto_deadzone_y: 0,
        anchor_gap_y: 0,
        anchor_deadzone_y: 0,
        motion_deadband_y: 0,
        motion_target_y: 0,
        motion_dir: 0,
        stable_gap_y: 0,
        stable_sleep: 0,
        ground_k: 0,
        motion_y: 0,
        motion_raw_y: 0,
        motion_k: 0,
        motion_hold: 0,
        look_y_offset: 0,
        reaction_y: 0,
        raw_dy: 0,
        anchor_dy: 0,
        visual_dy: 0,
        look_dy: 0,
        self_y: 0,
        world_y: 0,
        explicit_k: 0,
        vertical_intent: 0,
        jump_k: 0,
        double_jump_k: 0,
        jump_motion_k: 0,
        dive_k: 0,
        fall_k: 0,
        pitch_floor: 0,
        camera_mode: 1,
        rig_mode: 0,
        ride_k: 0,
        rest_k: 0,
        surface_rest_k: 0,
        air_rest_k: 0,
        meaningful_vertical_k: 0,
        filtered_world_y: 0,
        // Rider Frame: 0 rest/frozen, 1 controlled, 2 external.
        rider_mode: 0,
        rider_inside: 0,
        rider_gap_xz: 0,
        rider_gap_forward: 0,
        rider_gap_side: 0,
        rider_gap_y: 0,
        rider_gap_norm: 0,
        rider_soft_k: 0,
        rider_hard_k: 0,
        rider_hard_correction: 0,
        rider_controlled_k: 0,
        aim_lag: 0,
        resolved_vy: 0,
        intent_applied_k: 0,
        surface_constrained: 0,
    };

    private readonly _rawCameraFocus = new Vector3();
    private readonly _anchorCameraFocus = new Vector3();
    private readonly _visualCameraFocus = new Vector3();
    private readonly _lookAtCameraFocus = new Vector3();
    private readonly _riderAnchor = new Vector3();
    private readonly _riderGap = new Vector3();
    private readonly _riderTarget = new Vector3();
    private readonly _riderStep = new Vector3();
    private readonly _riderDeadCorrection = new Vector3();
    private readonly _riderHardCorrection = new Vector3();
    private readonly _riderDebugCorrection = new Vector3();
    private readonly _riderForward = new Vector3(0, 0, 1);
    private readonly _riderRight = new Vector3(1, 0, 0);
    private _hasRiderAnchor = false;
    private _riderInside = false;
    private _riderHardActive = false;
    private _riderControlledBlend = 0;
    private readonly _prevFocusDebugRaw = new Vector3();
    private readonly _prevFocusDebugAnchor = new Vector3();
    private readonly _prevFocusDebugVisual = new Vector3();
    private readonly _prevFocusDebugLook = new Vector3();
    private _focusMotionDir = 0;
    private _focusMotionDirHoldT = 0;
    private _focusMotionTargetY = Number.NaN;
    private _focusMotionTargetDir = 0;
    private _focusAnchorY = 0;
    private _hasFocusAnchorY = false;
    private _cameraMode: HeroCameraMode = "REST_AIR";
    private _modeHoldT = 0;
    private _restK = 0;
    private _surfaceRestK = 0;
    private _airRestK = 0;
    private _filteredWorldY = 0;
    private _meaningfulVerticalK = 0;
    private _hasPrevFocusDebug = false;
    private _focusMotionK = 0;
    private _focusMotionInputY = 0;
    private _focusMotionHoldT = 0;
    private _focusLookYOffset = 0;
    private _focusStableYSleep = false;
    private _focusAutoDeadzoneY = 0;
    private _focusStableGapY = 0;
    private _hasVisualCameraFocus = false;
    // Aim Composer: собственное состояние точки взгляда (rider-путь).
    private readonly _aimTarget = new Vector3();
    private readonly _aimAnticipation = new Vector3();
    private _hasAimFocus = false;
    private _aimLagDist = 0;

    constructor(
        private readonly conf: HeroCameraConfig,
        private readonly confConst: HeroCameraFocusRailConst,
        private readonly _host: HeroCameraFocusRailHost,
    ) {}

    get rawFocus(): Vector3 {
        return this._rawCameraFocus;
    }

    get visualFocus(): Vector3 {
        return this._visualCameraFocus;
    }

    get lookAtFocus(): Vector3 {
        return this._lookAtCameraFocus;
    }

    get cameraMode(): HeroCameraMode {
        return this._cameraMode;
    }

    get riderAnchor(): Vector3 {
        return this._riderAnchor;
    }

    get riderGap(): Vector3 {
        return this._riderGap;
    }

    get riderInside(): boolean {
        return this._riderInside;
    }

    get riderModeNum(): number {
        return this.debug.rider_mode;
    }

    // refresh(focus): вся цепочка мгновенно ставится в текущую точку героя.
    snapTo(cameraFocus: Vector3) {
        this._rawCameraFocus.copy(cameraFocus);
        this._anchorCameraFocus.copy(cameraFocus);
        this._visualCameraFocus.copy(cameraFocus);
        this._lookAtCameraFocus.copy(cameraFocus);
        this._hasVisualCameraFocus = true;
        this._resetCameraAnchorY(cameraFocus.y);
        this._resetRiderAnchor(cameraFocus);
        this._prevFocusDebugRaw.copy(cameraFocus);
        this._prevFocusDebugAnchor.copy(cameraFocus);
        this._prevFocusDebugVisual.copy(cameraFocus);
        this._prevFocusDebugLook.copy(cameraFocus);
        this._hasPrevFocusDebug = false;
        this._hasAimFocus = false;
        this._aimLagDist = 0;
    }

    update(
        mesh: HeroWorldMotionContext,
        heroFocus: Vector3,
        motionState: HeroCameraMotionState | null,
        delta: number,
    ) {
        const rawFocus = this._rawCameraFocus.copy(heroFocus).add(this.conf.focus_offset);
        if (motionState?.teleported === true) {
            // Телепорт сокета — смена координат: цепочка снапается целиком.
            this.snapTo(rawFocus);
        }
        const selfY = motionState?.selfVelocity.y ?? 0;
        const worldY = motionState?.worldVelocity.y ?? 0;
        const rawTotalY = motionState?.totalVelocity.y ?? (selfY + worldY);
        const groundK = this._getFocusGroundK(mesh, heroFocus);
        // Режим решается ПЕРЕД слоями focus: слои читают готовый _cameraMode.
        this._updateCameraMode(selfY, worldY, groundK, motionState, delta);
        const reactionY = this._getFocusReactionY(selfY, worldY, rawTotalY, motionState);
        const yFollowTime = this._getFocusYFollowTime(selfY, worldY, groundK, motionState);
        const riderEnabled = this.conf.rider_anchor.enable === true;
        const anchorFocus = this._anchorCameraFocus.copy(rawFocus);
        if (!riderEnabled) {
            anchorFocus.y = this._getCameraAnchorY(rawFocus.y, rawTotalY, delta);
        }

        if (!this.conf.focus.enable || !this._hasVisualCameraFocus) {
            this._resetCameraAnchorY(rawFocus.y);
            this._resetRiderAnchor(rawFocus);
            anchorFocus.y = rawFocus.y;
            this._visualCameraFocus.copy(anchorFocus);
            this._hasVisualCameraFocus = true;
            this._resetFocusYStability();
            this._resetFocusMotionDeadband();
            this.debug.motion_deadband_y = 0;
            this.debug.motion_target_y = Number(anchorFocus.y.toFixed(4));
            this.debug.motion_dir = 0;
        } else if (riderEnabled) {
            // Rider Frame заменяет legacy-стабилизацию (anchor_t / stable
            // sleep / motion deadband) целиком: comfort volume держит XZ и Y.
            this._updateRiderAnchorFocus(rawFocus, motionState, delta);
            anchorFocus.copy(this._riderAnchor);
        } else {
            this._smoothFocusAxis("x", anchorFocus.x, this.conf.focus.xz_t, delta);
            this._smoothFocusAxis("z", anchorFocus.z, this.conf.focus.xz_t, delta);

            const targetY = this._getStableFocusYTarget(anchorFocus.y, selfY, worldY, motionState, delta);
            this._smoothFocusAxis("y", targetY, yFollowTime, delta);
            this._resetRiderDebug();
        }

        this._buildLookAtFocus(reactionY, delta, motionState);
        this.debug.aim_lag = Number(this._aimLagDist.toFixed(4));
        this.debug.resolved_vy = Number((motionState?.resolvedVelocity.y ?? 0).toFixed(4));
        this.debug.intent_applied_k = Number((motionState?.intentAppliedK ?? 1).toFixed(4));
        this.debug.surface_constrained = motionState?.surfaceConstrained === true ? 1 : 0;
        this._updateFocusDebug(rawFocus, anchorFocus, this._visualCameraFocus, this._lookAtCameraFocus, selfY, worldY, reactionY, rawTotalY, yFollowTime, groundK, delta);
        return this._visualCameraFocus;
    }

    // worldY (поток/поверхность/скролл) сам по себе НЕ действие: он входит в
    // режим только через медленный фильтр (FLOW_DRIFT). Действие камеры — это
    // фазы jump/dive/fall, verticalIntent и собственная вертикаль selfY.
    private _updateCameraMode(
        selfY: number,
        worldY: number,
        groundK: number,
        motionState: HeroCameraMotionState | null,
        delta: number,
    ) {
        const dt = Math.max(0, delta);
        const explicitPhaseK = Math.max(
            motionState?.jumpK ?? 0,
            motionState?.doubleJumpK ?? 0,
            motionState?.jumpMotionK ?? 0,
            motionState?.diveK ?? 0,
            motionState?.fallK ?? 0,
            Math.abs(motionState?.verticalIntent ?? 0),
        );
        this._meaningfulVerticalK = Math.max(explicitPhaseK, this._getSelfYExplicitK(selfY));

        const flowBlend = 1 - Math.exp(-dt / Math.max(0.001, this.confConst.flowFilterT));
        this._filteredWorldY += (worldY - this._filteredWorldY) * MathUtils.clamp(flowBlend, 0, 1);
        const flowDeadzone = Math.max(this.confConst.flowDeadzoneMin, this.conf.focus.vertical_deadzone * 0.5);
        const flowActive = Math.abs(this._filteredWorldY) > flowDeadzone;

        const wasActive = this._cameraMode === "ACTIVE_VERTICAL";
        const activeNow = wasActive
            ? this._meaningfulVerticalK > this.confConst.modeExitK
            : this._meaningfulVerticalK > this.confConst.modeEnterK;

        let next: HeroCameraMode;
        if (activeNow) {
            next = "ACTIVE_VERTICAL";
        } else if (flowActive) {
            next = "FLOW_DRIFT";
        } else if (this._host.isCollisionTargetConstrained()) {
            next = "COLLISION_PROTECTED";
        } else if (groundK > 0.5) {
            next = "REST_SURFACE";
        } else {
            next = "REST_AIR";
        }

        // Hold: не дёргать режим чаще, чем раз в modeHoldT; вход в ACTIVE мгновенный.
        if (next !== this._cameraMode) {
            if (next === "ACTIVE_VERTICAL" || this._modeHoldT <= 0) {
                this._cameraMode = next;
                this._modeHoldT = this.confConst.modeHoldT;
            }
        }
        this._modeHoldT = Math.max(0, this._modeHoldT - dt);

        const isRest = this._cameraMode === "REST_SURFACE"
            || this._cameraMode === "REST_AIR"
            || this._cameraMode === "COLLISION_PROTECTED";
        const restBlend = 1 - Math.exp(-dt / Math.max(0.001, this.confConst.restFadeT));
        this._restK += ((isRest ? 1 : 0) - this._restK) * MathUtils.clamp(restBlend, 0, 1);
        this._surfaceRestK += ((this._cameraMode === "REST_SURFACE" ? 1 : 0) - this._surfaceRestK) * MathUtils.clamp(restBlend, 0, 1);
        this._airRestK += ((this._cameraMode === "REST_AIR" ? 1 : 0) - this._airRestK) * MathUtils.clamp(restBlend, 0, 1);

        this.debug.camera_mode = HERO_CAMERA_MODE_NUM[this._cameraMode];
        this.debug.rest_k = Number(this._restK.toFixed(4));
        this.debug.surface_rest_k = Number(this._surfaceRestK.toFixed(4));
        this.debug.air_rest_k = Number(this._airRestK.toFixed(4));
        this.debug.meaningful_vertical_k = Number(this._meaningfulVerticalK.toFixed(4));
        this.debug.filtered_world_y = Number(this._filteredWorldY.toFixed(4));
    }

    // Rider Composition: Dead Zone не двигает anchor, Soft Zone плавно набирает
    // follow, Hard Zone ускоряет тот же follow. Hard никогда не проецирует и
    // не ограничивает героя: raw socket может свободно пересечь границу.
    private _updateRiderAnchorFocus(
        rawFocus: Vector3,
        motionState: HeroCameraMotionState | null,
        delta: number,
    ) {
        const conf = this.conf.rider_anchor;
        if (!this._hasRiderAnchor) {
            this._resetRiderAnchor(rawFocus);
        }

        const gap = this._riderGap.copy(rawFocus).sub(this._riderAnchor);
        const poseYaw = motionState?.poseYaw ?? 0;
        const forward = this._riderForward.set(Math.sin(poseYaw), 0, Math.cos(poseYaw));
        const right = this._riderRight.set(forward.z, 0, -forward.x);
        const hardScale = Math.max(1.01, conf.hard_scale);
        const hardNorm = this._buildRiderBoundaryCorrection(
            gap,
            forward,
            right,
            hardScale,
            this._riderHardCorrection,
        );
        let hardOverflowLen = this._riderHardCorrection.length();
        // Две границы убирают переключение Hard на каждом кадре, когда raw
        // socket идёт ровно вдоль оболочки.
        this._riderHardActive = this._riderHardActive
            ? hardNorm >= 0.96
            : hardNorm > 1.04;
        let hardActive = this._riderHardActive;

        const deadNorm = this._buildRiderBoundaryCorrection(
            gap,
            forward,
            right,
            1,
            this._riderDeadCorrection,
        );
        // Rider Zone является только композицией камеры. Гистерезис не даёт
        // anchor стартовать/останавливаться из-за микрошумa у границы.
        const inside = this._riderInside
            ? deadNorm <= 1.08
            : deadNorm < 0.92;
        const legacyCollisionFreeze = this.conf.collision.strategy === "LEGACY_LIFT"
            && this._cameraMode === "COLLISION_PROTECTED";
        const frozen = inside || legacyCollisionFreeze;

        let riderMode = 0;
        let softK = 0;
        if (!frozen) {
            const controlledTarget = this._getRiderControlledWeight(motionState);
            const sourceBlend = 1 - Math.exp(-Math.max(0, delta) / 0.10);
            this._riderControlledBlend += (controlledTarget - this._riderControlledBlend)
                * MathUtils.clamp(sourceBlend, 0, 1);
            riderMode = this._riderControlledBlend >= 0.5 ? 1 : 2;

            const baseFollowT = MathUtils.lerp(
                Math.max(0, conf.external_follow_t),
                Math.max(0, conf.controlled_follow_t),
                MathUtils.clamp(this._riderControlledBlend, 0, 1),
            );
            const penetration = MathUtils.clamp((deadNorm - 0.92) / (hardScale - 0.92), 0, 1);
            softK = hardActive ? 1 : evalCurve(conf.soft_curve, penetration);
            // За Hard boundary камера только ускоряется. Скорость растёт
            // непрерывно от 1x до 8x: пересечение границы не создаёт ни
            // positional clamp героя, ни ступеньку в движении камеры.
            const hardOvershoot = Math.max(0, hardNorm - 1);
            const hardRamp = MathUtils.smoothstep(hardOvershoot, 0, 0.35);
            const hardSpeedup = 1 + hardRamp * 7;
            const followT = baseFollowT / hardSpeedup;
            const timeBlend = followT <= 0.000001
                ? 1
                : MathUtils.clamp(1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, followT)), 0, 1);
            const blend = MathUtils.clamp(timeBlend * softK, 0, 1);
            this._riderTarget.copy(this._riderAnchor).add(this._riderDeadCorrection);
            this._riderStep.copy(this._riderTarget).sub(this._riderAnchor).multiplyScalar(blend);

            // Лимит относится только к Soft Zone. За Hard boundary работает
            // быстрый follow без speed clamp, но всё ещё без телепортации.
            const targetSpeed = motionState?.totalVelocity.length() ?? 0;
            const maxStep = Math.max(Math.max(0, conf.max_step), targetSpeed * 1.25);
            if (!hardActive && maxStep > 0) {
                const maxLen = maxStep * Math.max(0, delta);
                const stepLen = this._riderStep.length();
                if (stepLen > maxLen && stepLen > 0.000001) {
                    this._riderStep.multiplyScalar(maxLen / Math.max(0.000001, stepLen));
                }
            }
            this._riderAnchor.add(this._riderStep);
        } else {
            const sourceBlend = 1 - Math.exp(-Math.max(0, delta) / 0.10);
            this._riderControlledBlend += (0 - this._riderControlledBlend)
                * MathUtils.clamp(sourceBlend, 0, 1);
        }

        // Hard Zone is a camera-only composition boundary, matching a
        // Cinemachine-style hard guide. Soft follow runs first; any residual
        // overflow then moves the anchor just enough to keep the actor inside
        // the outer guide. The actor transform is never read back or changed.
        gap.copy(rawFocus).sub(this._riderAnchor);
        const residualHardNorm = this._buildRiderBoundaryCorrection(
            gap,
            forward,
            right,
            hardScale,
            this._riderHardCorrection,
        );
        if (residualHardNorm > 1) {
            hardOverflowLen = this._riderHardCorrection.length();
            this._riderAnchor.add(this._riderHardCorrection);
            this._riderHardActive = true;
            hardActive = true;
        }

        gap.copy(rawFocus).sub(this._riderAnchor);
        const debugNorm = this._buildRiderBoundaryCorrection(
            gap,
            forward,
            right,
            1,
            this._riderDebugCorrection,
        );
        const gapXZ = Math.hypot(gap.x, gap.z);
        const gapForward = gap.dot(forward);
        const gapSide = gap.dot(right);
        this._visualCameraFocus.copy(this._riderAnchor);
        this._hasVisualCameraFocus = true;
        this._riderInside = inside;
        this.debug.rider_mode = riderMode;
        this.debug.rider_inside = inside ? 1 : 0;
        this.debug.rider_gap_xz = Number(gapXZ.toFixed(4));
        this.debug.rider_gap_forward = Number(gapForward.toFixed(4));
        this.debug.rider_gap_side = Number(gapSide.toFixed(4));
        this.debug.rider_gap_y = Number(gap.y.toFixed(4));
        this.debug.rider_gap_norm = Number(debugNorm.toFixed(4));
        this.debug.rider_soft_k = Number(softK.toFixed(4));
        this.debug.rider_hard_k = hardActive ? 1 : 0;
        this.debug.rider_hard_correction = Number(hardOverflowLen.toFixed(4));
        this.debug.rider_controlled_k = Number(this._riderControlledBlend.toFixed(4));
    }

    private _buildRiderBoundaryCorrection(
        gap: Vector3,
        forward: Vector3,
        right: Vector3,
        scale: number,
        out: Vector3,
    ) {
        out.set(0, 0, 0);
        const conf = this.conf.rider_anchor;
        const gapForward = gap.dot(forward);
        const gapSide = gap.dot(right);
        const forwardLimit = Math.max(0.000001, conf.forward * scale);
        const backLimit = Math.max(0.000001, conf.back * scale);
        const sideLimit = Math.max(0.000001, conf.side * scale);
        const verticalLimit = Math.max(
            0.000001,
            (gap.y >= 0 ? conf.up : conf.down) * scale,
        );
        const longitudinalNorm = gapForward >= 0
            ? gapForward / forwardLimit
            : -gapForward / backLimit;
        const crossNorm = Math.hypot(gapSide / sideLimit, gap.y / verticalLimit);

        if (gapForward > forwardLimit) {
            out.addScaledVector(forward, gapForward - forwardLimit);
        } else if (gapForward < -backLimit) {
            out.addScaledVector(forward, gapForward + backLimit);
        }
        if (crossNorm > 1) {
            const boundarySide = gapSide / crossNorm;
            const boundaryY = gap.y / crossNorm;
            out.addScaledVector(right, gapSide - boundarySide);
            out.y += gap.y - boundaryY;
        }
        return Math.max(longitudinalNorm, crossNorm);
    }

    private _getRiderControlledWeight(motionState: HeroCameraMotionState | null) {
        if (!motionState) return 0;
        const selfSpeed = motionState.selfVelocity.length();
        const externalSpeed = motionState.externalVelocity.length();
        const speedSum = selfSpeed + externalSpeed;
        const selfShare = speedSum > 0.0001 ? selfSpeed / speedSum : 0;
        const externalShare = speedSum > 0.0001 ? externalSpeed / speedSum : 0;
        const controlledScore = Math.max(
            MathUtils.clamp(motionState.controlledMotionK, 0, 1),
            selfShare,
        );
        const externalScore = Math.max(
            MathUtils.clamp(motionState.externalMotionK, 0, 1),
            externalShare,
        );
        const total = controlledScore + externalScore;
        return total > 0.0001 ? MathUtils.clamp(controlledScore / total, 0, 1) : 0;
    }

    private _resetRiderAnchor(pos: Vector3) {
        this._riderAnchor.copy(pos);
        this._riderGap.set(0, 0, 0);
        this._hasRiderAnchor = true;
        this._riderInside = true;
        this._riderHardActive = false;
        this._riderControlledBlend = 0;
        this._resetRiderDebug();
    }

    private _resetRiderDebug() {
        this.debug.rider_mode = 0;
        this.debug.rider_inside = this._riderInside ? 1 : 0;
        this.debug.rider_gap_xz = 0;
        this.debug.rider_gap_forward = 0;
        this.debug.rider_gap_side = 0;
        this.debug.rider_gap_y = 0;
        this.debug.rider_gap_norm = 0;
        this.debug.rider_soft_k = 0;
        this.debug.rider_hard_k = 0;
        this.debug.rider_hard_correction = 0;
        this.debug.rider_controlled_k = 0;
    }

    private _isRestMode() {
        return this._cameraMode === "REST_SURFACE"
            || this._cameraMode === "REST_AIR"
            || this._cameraMode === "COLLISION_PROTECTED";
    }

    private _getCameraAnchorY(rawY: number, rawTotalY: number, delta: number) {
        const deadzoneY = this._getCameraAnchorDeadzoneY();
        this.debug.anchor_deadzone_y = Number(deadzoneY.toFixed(5));

        if (!this.conf.focus.anchor_enable || !this.conf.focus.stability_enable) {
            this._resetCameraAnchorY(rawY);
            return rawY;
        }

        const dt = Math.max(0, delta);
        if (!this._hasFocusAnchorY || !Number.isFinite(this._focusAnchorY) || dt <= 0) {
            this._resetCameraAnchorY(rawY);
            return rawY;
        }

        const gapY = rawY - this._focusAnchorY;
        if (Math.abs(gapY) > Math.max(0.75, deadzoneY * 24)) {
            this._resetCameraAnchorY(rawY);
            return rawY;
        }

        let nextY = this._focusAnchorY;

        if (Math.abs(gapY) > deadzoneY) {
            const sign = Math.sign(gapY);
            const targetY = rawY - sign * deadzoneY;
            const speedK = MathUtils.clamp(
                Math.abs(rawTotalY) / Math.max(0.001, this.conf.focus.vertical_full_v),
                0,
                1,
            );
            const followT = Math.max(0.018, this.conf.focus.anchor_t * (1 - speedK * 0.55));
            const baseBlend = 1 - Math.exp(-dt / followT);
            nextY += (targetY - this._focusAnchorY) * MathUtils.clamp(baseBlend, 0, 1);
        }

        this._focusAnchorY = nextY;
        this.debug.anchor_gap_y = Number((rawY - this._focusAnchorY).toFixed(5));
        return this._focusAnchorY;
    }

    private _getCameraAnchorDeadzoneY() {
        const adaptiveY = this._getAdaptiveFocusYDeadzone();
        return MathUtils.clamp(adaptiveY * 0.22, 0.0015, 0.025);
    }

    private _resetCameraAnchorY(rawY: number) {
        this._focusAnchorY = rawY;
        this._hasFocusAnchorY = true;
        this.debug.anchor_y = Number(rawY.toFixed(4));
        this.debug.anchor_gap_y = 0;
    }

    private _getStableFocusYTarget(
        rawY: number,
        selfY: number,
        worldY: number,
        motionState: HeroCameraMotionState | null,
        delta: number,
    ) {
        this._focusAutoDeadzoneY = this._getAdaptiveFocusYDeadzone();
        this._focusStableGapY = rawY - this._visualCameraFocus.y;
        this.debug.motion_deadband_y = 0;
        this.debug.motion_target_y = Number(rawY.toFixed(4));
        this.debug.motion_dir = 0;

        if (!this.conf.focus.stability_enable) {
            this._focusStableYSleep = false;
            this._resetFocusMotionDeadband();
            return rawY;
        }

        // Deadband-follow разрешён только режимом: в ACTIVE — от реального
        // действия (+worldY, т.к. падение с потоком реально), в FLOW — от
        // фильтрованного worldY. В REST любые мгновенные K игнорируются.
        let followK = 0;
        if (this._cameraMode === "ACTIVE_VERTICAL") {
            followK = Math.max(this._meaningfulVerticalK, this._getWorldYExplicitK(worldY));
        } else if (this._cameraMode === "FLOW_DRIFT") {
            followK = this._getWorldYExplicitK(this._filteredWorldY);
        }

        if (followK > 0.02) {
            this._focusStableYSleep = false;
            const dirWorldY = this._cameraMode === "FLOW_DRIFT" ? this._filteredWorldY : worldY;
            return this._getMotionDeadbandFocusYTarget(rawY, selfY, dirWorldY, motionState, followK, delta);
        }

        this._resetFocusMotionDeadband();

        const gapAbs = Math.abs(this._focusStableGapY);
        const sleepDeadzone = this._focusAutoDeadzoneY;
        const wakeDeadzone = sleepDeadzone * Math.max(1, this.conf.focus.stability_hysteresis_k);

        if (gapAbs <= sleepDeadzone) {
            this._focusStableYSleep = true;
        } else if (this._focusStableYSleep && gapAbs > wakeDeadzone) {
            this._focusStableYSleep = false;
        }

        // Rest-settle: накопленный после действия gap не замораживается на
        // весь deadzone (до ~7см у земли) — медленно доезжаем к raw, пока gap
        // не станет визуально нулевым, дальше полная фиксация.
        if (this._focusStableYSleep) {
            const settleGap = sleepDeadzone * 0.25;
            return gapAbs > settleGap ? rawY : this._visualCameraFocus.y;
        }

        return rawY;
    }

    private _getSelfYExplicitK(selfY: number) {
        const absY = Math.abs(selfY);
        const deadzone = Math.max(0.002, this.conf.focus.vertical_deadzone * 0.25);
        if (absY <= deadzone) return 0;

        const fullY = Math.max(deadzone + 0.001, this.conf.focus.vertical_full_v);
        return MathUtils.clamp((absY - deadzone) / (fullY - deadzone), 0, 1);
    }

    private _getWorldYExplicitK(worldY: number) {
        const absY = Math.abs(worldY);
        const deadzone = Math.max(0.004, this.conf.focus.vertical_deadzone * 0.35);
        if (absY <= deadzone) return 0;

        const fullY = Math.max(deadzone + 0.001, this.conf.focus.vertical_full_v);
        return MathUtils.clamp((absY - deadzone) / (fullY - deadzone), 0, 1);
    }

    private _getMotionDeadbandFocusYTarget(
        rawY: number,
        selfY: number,
        worldY: number,
        motionState: HeroCameraMotionState | null,
        explicitK: number,
        delta: number,
    ) {
        const deadbandY = this._getMotionDeadbandY(explicitK);
        const gapY = rawY - this._visualCameraFocus.y;
        const dir = this._getMotionDeadbandDirection(gapY, selfY, worldY, motionState, deadbandY, delta);
        let targetY = this._visualCameraFocus.y;

        if (dir !== 0) {
            const desiredEdgeY = rawY - dir * deadbandY;
            if (!Number.isFinite(this._focusMotionTargetY) || this._focusMotionTargetDir !== dir) {
                this._focusMotionTargetY = this._visualCameraFocus.y;
                this._focusMotionTargetDir = dir;
            }

            if (dir > 0) {
                this._focusMotionTargetY = Math.max(this._focusMotionTargetY, desiredEdgeY);
                if (rawY < this._focusMotionTargetY - deadbandY * 2.5) {
                    this._focusMotionTargetY = rawY + deadbandY;
                }
            } else {
                this._focusMotionTargetY = Math.min(this._focusMotionTargetY, desiredEdgeY);
                if (rawY > this._focusMotionTargetY + deadbandY * 2.5) {
                    this._focusMotionTargetY = rawY - deadbandY;
                }
            }
            targetY = this._focusMotionTargetY;
        } else {
            this._focusMotionTargetY = Number.NaN;
            this._focusMotionTargetDir = 0;
        }

        this.debug.motion_deadband_y = Number(deadbandY.toFixed(5));
        this.debug.motion_target_y = Number(targetY.toFixed(4));
        this.debug.motion_dir = dir;
        return targetY;
    }

    private _getMotionDeadbandY(explicitK: number) {
        const phaseK = MathUtils.clamp(explicitK, 0, 1);
        const k = 0.42 - 0.14 * phaseK;
        return MathUtils.clamp(this._focusAutoDeadzoneY * k, 0.0015, 0.035);
    }

    private _getMotionDeadbandDirection(
        gapY: number,
        selfY: number,
        worldY: number,
        motionState: HeroCameraMotionState | null,
        deadbandY: number,
        delta: number,
    ) {
        const phaseDir = this._getExplicitFocusPhaseDirection(selfY, worldY, motionState);
        const holdT = Math.max(0.015, Math.min(0.16, this.conf.focus.vertical_signal_t + this.conf.focus.vertical_hold_t));

        if (phaseDir !== 0) {
            this._focusMotionDir = phaseDir;
            this._focusMotionDirHoldT = holdT;
            return this._focusMotionDir;
        }

        const gapDir = Math.abs(gapY) > deadbandY ? Math.sign(gapY) : 0;
        if (gapDir !== 0) {
            if (this._focusMotionDir === 0 || this._focusMotionDir === gapDir || this._focusMotionDirHoldT <= 0) {
                this._focusMotionDir = gapDir;
                this._focusMotionDirHoldT = holdT;
            } else {
                this._focusMotionDirHoldT = Math.max(0, this._focusMotionDirHoldT - Math.max(0, delta));
            }
            return this._focusMotionDir;
        }

        this._focusMotionDirHoldT = Math.max(0, this._focusMotionDirHoldT - Math.max(0, delta));
        if (this._focusMotionDirHoldT <= 0) {
            this._focusMotionDir = 0;
        }
        return this._focusMotionDir;
    }

    private _getExplicitFocusPhaseDirection(
        selfY: number,
        worldY: number,
        motionState: HeroCameraMotionState | null,
    ) {
        const verticalIntent = motionState?.verticalIntent ?? 0;
        const totalY = selfY + worldY;
        const deadzone = Math.max(0.002, this.conf.focus.vertical_deadzone * 0.25);
        if (totalY > deadzone) return 1;
        if (totalY < -deadzone) return -1;

        const riseK = Math.max(
            motionState?.jumpK ?? 0,
            motionState?.doubleJumpK ?? 0,
            motionState?.jumpMotionK ?? 0,
            Math.max(0, verticalIntent),
        );
        const fallK = Math.max(
            motionState?.diveK ?? 0,
            motionState?.fallK ?? 0,
            Math.max(0, -verticalIntent),
        );

        if (riseK > fallK + 0.03) return 1;
        if (fallK > riseK + 0.03) return -1;
        return 0;
    }

    private _resetFocusMotionDeadband() {
        this._focusMotionDir = 0;
        this._focusMotionDirHoldT = 0;
        this._focusMotionTargetY = Number.NaN;
        this._focusMotionTargetDir = 0;
    }

    private _getAdaptiveFocusYDeadzone() {
        const legacyMin = Math.max(0, this.conf.focus.y_deadzone);
        if (!this.conf.focus.stability_enable) {
            return legacyMin;
        }

        const radius = Math.max(0.001, this._host.getDeadzoneRadius());
        const camera = this._host.getScenePerspective();
        const fovDeg = camera
            ? (typeof camera.getEffectiveFOV === "function" ? camera.getEffectiveFOV() : camera.fov)
            : 50;
        const documentHeight = typeof document !== "undefined"
            ? document.documentElement?.clientHeight || 0
            : 0;
        const viewportH = typeof window !== "undefined"
            ? Math.max(1, window.innerHeight || documentHeight || 720)
            : Math.max(1, documentHeight || 720);
        const px = Math.max(0, this.conf.focus.stability_px);
        const fovRad = MathUtils.degToRad(Math.max(1, Math.min(175, fovDeg)));
        const worldPerPixel = (2 * Math.tan(fovRad * 0.5) * radius) / viewportH;

        return Math.max(legacyMin, worldPerPixel * px);
    }

    private _resetFocusYStability() {
        this._focusStableYSleep = false;
        this._focusAutoDeadzoneY = 0;
        this._focusStableGapY = 0;
    }

    private _getFocusReactionY(
        selfY: number,
        worldY: number,
        _rawTotalY: number,
        motionState: HeroCameraMotionState | null,
    ) {
        // Debug-поля фаз обновляются всегда, но lookAt-реакция живёт только в
        // ACTIVE_VERTICAL: rest/flow не должны наклонять взгляд от шума.
        this._getFocusExplicitPhaseK(motionState);

        if (this._cameraMode !== "ACTIVE_VERTICAL") {
            return 0;
        }

        return selfY + worldY;
    }

    private _getFocusExplicitPhaseK(motionState: HeroCameraMotionState | null) {
        const verticalIntent = Math.abs(motionState?.verticalIntent ?? 0);
        const jumpK = motionState?.jumpK ?? 0;
        const doubleJumpK = motionState?.doubleJumpK ?? 0;
        const jumpMotionK = motionState?.jumpMotionK ?? 0;
        const diveK = motionState?.diveK ?? 0;
        const fallK = motionState?.fallK ?? 0;
        const explicitK = Math.max(
            verticalIntent,
            jumpK,
            doubleJumpK,
            jumpMotionK,
            diveK,
            fallK,
        );

        this.debug.explicit_k = Number(explicitK.toFixed(4));
        this.debug.vertical_intent = Number(verticalIntent.toFixed(4));
        this.debug.jump_k = Number(jumpK.toFixed(4));
        this.debug.double_jump_k = Number(doubleJumpK.toFixed(4));
        this.debug.jump_motion_k = Number(jumpMotionK.toFixed(4));
        this.debug.dive_k = Number(diveK.toFixed(4));
        this.debug.fall_k = Number(fallK.toFixed(4));

        return explicitK;
    }

    private _smoothFocusAxis(axis: "x" | "y" | "z", target: number, followTime: number, delta: number) {
        const safeTime = Math.max(0, followTime);
        if (safeTime <= 0.000001) {
            this._setFocusAxis(axis, target);
            return;
        }

        const blend = 1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, safeTime));
        const current = this._getFocusAxis(axis);
        this._setFocusAxis(axis, current + (target - current) * MathUtils.clamp(blend, 0, 1));
    }

    private _getFocusAxis(axis: "x" | "y" | "z") {
        if (axis === "x") return this._visualCameraFocus.x;
        if (axis === "y") return this._visualCameraFocus.y;
        return this._visualCameraFocus.z;
    }

    private _setFocusAxis(axis: "x" | "y" | "z", value: number) {
        if (axis === "x") {
            this._visualCameraFocus.x = value;
        } else if (axis === "y") {
            this._visualCameraFocus.y = value;
        } else {
            this._visualCameraFocus.z = value;
        }
    }

    private _getFocusYFollowTime(
        selfY: number,
        worldY: number,
        groundK: number,
        motionState: HeroCameraMotionState | null,
    ) {
        // Тайминг выбирается режимом камеры, а не мгновенными сигналами.
        if (this._cameraMode === "ACTIVE_VERTICAL") {
            const totalY = selfY + worldY;
            const riseK = Math.max(
                motionState?.jumpK ?? 0,
                motionState?.doubleJumpK ?? 0,
                motionState?.jumpMotionK ?? 0,
                Math.max(0, motionState?.verticalIntent ?? 0),
            );
            const fallK = Math.max(
                motionState?.diveK ?? 0,
                motionState?.fallK ?? 0,
                Math.max(0, -(motionState?.verticalIntent ?? 0)),
            );
            const rising = Math.abs(totalY) > 0.0001
                ? totalY >= 0
                : riseK >= fallK;
            return rising
                ? this.conf.focus.rise_y_t
                : this.conf.focus.fall_y_t;
        }
        if (this._cameraMode === "FLOW_DRIFT") {
            return this.conf.focus.world_y_t;
        }
        if (this._cameraMode === "REST_SURFACE" || groundK > 0.5) {
            return this.conf.focus.ground_y_t;
        }
        // REST_AIR / COLLISION_PROTECTED: rest-settle идёт самым медленным таймингом
        return Math.max(this.conf.focus.world_y_t, this.conf.focus.ground_y_t);
    }

    private _getFocusGroundK(mesh: HeroWorldMotionContext, heroFocus: Vector3) {
        if (
            !mesh.surface.available
            || !mesh.surface.worldField
            || !this.conf.collision.enable
            || !this.conf.collision.surface_enable
        ) {
            return 0;
        }

        const groundH = Math.max(0.001, this.conf.focus.ground_h);
        const surfaceY = this._host.getSurfaceY(mesh, heroFocus);
        const height = Math.max(0, heroFocus.y - surfaceY);
        return 1 - MathUtils.clamp(height / groundH, 0, 1);
    }

    private _buildLookAtFocus(
        totalY: number,
        delta: number,
        motionState: HeroCameraMotionState | null,
    ) {
        if (!this.conf.focus.enable) {
            this._lookAtCameraFocus.copy(this._visualCameraFocus);
            this._focusMotionK = 0;
            this._focusMotionInputY = 0;
            this._focusMotionHoldT = 0;
            this._focusLookYOffset = 0;
            this._hasAimFocus = false;
            this._aimLagDist = 0;
            return;
        }
        this._updateFocusVerticalReaction(totalY, delta);
        if (this.conf.rider_anchor.enable !== true) {
            // Legacy-путь без изменений: lookAt = visualFocus + Y-реакция.
            this._lookAtCameraFocus.copy(this._visualCameraFocus);
            this._lookAtCameraFocus.y += this._focusLookYOffset;
            this._hasAimFocus = false;
            this._aimLagDist = 0;
            return;
        }

        // Aim Composer (rider-путь): взгляд держит raw socket — саму птицу —
        // со своим per-axis damping, независимо от body-anchor. Anticipation
        // подмешивает только ПРИМЕНЁННЫЙ интент: intentAppliedK гейтит
        // заблокированный поверхностью Ctrl.
        const aim = this.conf.aim;
        const target = this._aimTarget.copy(this._rawCameraFocus);
        target.y += this._focusLookYOffset;
        const anticipationK = Math.max(0, aim.anticipation_k)
            * MathUtils.clamp(motionState?.intentAppliedK ?? 0, 0, 1);
        if (anticipationK > 0.000001 && motionState) {
            this._aimAnticipation.copy(motionState.intentVelocity).multiplyScalar(anticipationK);
            const maxLen = Math.max(0, aim.anticipation_max);
            if (maxLen > 0 && this._aimAnticipation.lengthSq() > maxLen * maxLen) {
                this._aimAnticipation.setLength(maxLen);
            }
            target.add(this._aimAnticipation);
        }

        if (!this._hasAimFocus) {
            this._lookAtCameraFocus.copy(target);
            this._hasAimFocus = true;
            this._aimLagDist = 0;
            return;
        }

        const blendXZ = this._aimExpBlend(delta, aim.damping_t);
        const blendY = this._aimExpBlend(delta, aim.damping_y_t);
        this._lookAtCameraFocus.x += (target.x - this._lookAtCameraFocus.x) * blendXZ;
        this._lookAtCameraFocus.z += (target.z - this._lookAtCameraFocus.z) * blendXZ;
        this._lookAtCameraFocus.y += (target.y - this._lookAtCameraFocus.y) * blendY;
        this._aimLagDist = this._lookAtCameraFocus.distanceTo(target);
    }

    private _aimExpBlend(delta: number, t: number) {
        if (t <= 0.000001) return 1;
        return MathUtils.clamp(1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, t)), 0, 1);
    }

    get aimLagDist() {
        return this._aimLagDist;
    }

    private _updateFocusVerticalReaction(totalY: number, delta: number) {
        const signalT = Math.max(0, this.conf.focus.vertical_signal_t);
        if (signalT <= 0.000001) {
            this._focusMotionInputY = totalY;
        } else {
            const signalBlend = 1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, signalT));
            this._focusMotionInputY += (totalY - this._focusMotionInputY) * MathUtils.clamp(signalBlend, 0, 1);
        }

        const deadzone = Math.max(0, this.conf.focus.vertical_deadzone);
        const fullV = Math.max(deadzone + 0.001, this.conf.focus.vertical_full_v);
        const absY = Math.abs(this._focusMotionInputY);
        const rawTargetK = absY <= deadzone
            ? 0
            : Math.sign(this._focusMotionInputY) * MathUtils.clamp((absY - deadzone) / (fullV - deadzone), 0, 1);
        const rawActive = Math.abs(rawTargetK) > 0.000001;
        const holdTime = Math.max(0, this.conf.focus.vertical_hold_t);
        let targetK = rawTargetK;

        if (rawActive) {
            this._focusMotionHoldT = holdTime;
        } else if (this._focusMotionHoldT > 0.000001) {
            this._focusMotionHoldT = Math.max(0, this._focusMotionHoldT - Math.max(0, delta));
            targetK = this._focusMotionK;
        }

        const isRelease = !rawActive && this._focusMotionHoldT <= 0.000001;
        const followTime = isRelease
            ? this.conf.focus.vertical_release_t
            : this.conf.focus.vertical_t;
        const followT = heroCameraCurveFollowT(delta, followTime, this.conf.focus.vertical_curve);

        this._focusMotionK += (targetK - this._focusMotionK) * followT;
        if (Math.abs(this._focusMotionK) <= 0.0001) {
            this._focusMotionK = 0;
        }

        const kAbs = Math.abs(this._focusMotionK);
        const rising = this._focusMotionK >= 0;
        this._focusLookYOffset = (rising ? this.conf.focus.rise_focus_y : this.conf.focus.fall_focus_y)
            * kAbs;
    }

    private _updateFocusDebug(
        rawFocus: Vector3,
        anchorFocus: Vector3,
        visualFocus: Vector3,
        lookAtFocus: Vector3,
        selfY: number,
        worldY: number,
        reactionY: number,
        rawTotalY: number,
        yFollowTime: number,
        groundK: number,
        delta: number,
    ) {
        const rawDy = this._hasPrevFocusDebug ? rawFocus.y - this._prevFocusDebugRaw.y : 0;
        const anchorDy = this._hasPrevFocusDebug ? anchorFocus.y - this._prevFocusDebugAnchor.y : 0;
        const visualDy = this._hasPrevFocusDebug ? visualFocus.y - this._prevFocusDebugVisual.y : 0;
        const lookDy = this._hasPrevFocusDebug ? lookAtFocus.y - this._prevFocusDebugLook.y : 0;

        this.debug.raw_y = Number(rawFocus.y.toFixed(4));
        this.debug.anchor_y = Number(anchorFocus.y.toFixed(4));
        this.debug.visual_y = Number(visualFocus.y.toFixed(4));
        this.debug.look_y = Number(lookAtFocus.y.toFixed(4));
        this.debug.focus_d = Number(rawFocus.distanceTo(visualFocus).toFixed(4));
        this.debug.y_t = Number(yFollowTime.toFixed(4));
        this.debug.auto_deadzone_y = Number(this._focusAutoDeadzoneY.toFixed(5));
        this.debug.stable_gap_y = Number(this._focusStableGapY.toFixed(5));
        this.debug.stable_sleep = this._focusStableYSleep ? 1 : 0;
        this.debug.ground_k = Number(groundK.toFixed(4));
        this.debug.motion_y = Number(this._focusMotionInputY.toFixed(4));
        this.debug.motion_raw_y = Number(rawTotalY.toFixed(4));
        this.debug.motion_k = Number(this._focusMotionK.toFixed(4));
        this.debug.motion_hold = Number(this._focusMotionHoldT.toFixed(4));
        this.debug.look_y_offset = Number(this._focusLookYOffset.toFixed(4));
        this.debug.reaction_y = Number(reactionY.toFixed(4));
        this.debug.raw_dy = Number(rawDy.toFixed(5));
        this.debug.anchor_dy = Number(anchorDy.toFixed(5));
        this.debug.visual_dy = Number(visualDy.toFixed(5));
        this.debug.look_dy = Number(lookDy.toFixed(5));
        this.debug.self_y = Number(selfY.toFixed(4));
        this.debug.world_y = Number(worldY.toFixed(4));
        this.debug.pitch_floor = Number(this._host.getPitchFloor().toFixed(4));

        this._prevFocusDebugRaw.copy(rawFocus);
        this._prevFocusDebugAnchor.copy(anchorFocus);
        this._prevFocusDebugVisual.copy(visualFocus);
        this._prevFocusDebugLook.copy(lookAtFocus);
        this._hasPrevFocusDebug = true;
        this._host.getTrace().updateFocusTrace(delta, rawDy, anchorDy, visualDy, lookDy, rawTotalY, reactionY, this._host.getRigOffsetY());
    }
}
