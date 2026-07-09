import { MathUtils, Vector3 } from "three";

import { heroCameraCurveFollowT, HeroCameraConfig } from "./HeroCameraConfig";
import type { HeroCameraMode } from "./HeroCameraFocusRail";
import type { HeroCameraMotionState } from "./HeroMotionTypes";

// Vertical Rig — "Motion Rig" операторского подвеса: один offset двигает
// camera position и lookAt согласованно. Каналы jump/fall/ride/return едут
// ТОЛЬКО от фактов движения (motionState), не от гэпа raw↔visual focus.
// Сюда же вынесен jump signal (сглаженная вертикаль для подмешивания в
// motion state). Вынесен из HeroCamera.ts без изменения поведения.

// Каналы Vertical Rig: один offset двигает position+lookAt согласованно.
export type HeroCameraRigMode = "return" | "jump" | "fall" | "ride";

export const HERO_CAMERA_RIG_MODE_NUM: Record<HeroCameraRigMode, number> = {
    return: 0,
    jump: 1,
    fall: 2,
    ride: 3,
};

// Rig пишет свой режим в общий focus-монитор (rig_mode/ride_k видны в trace).
type HeroCameraRigFocusDebug = {
    rig_mode: number;
    ride_k: number;
};

export class HeroCameraVerticalRig {
    // Итоговый offset кадра: применяется к camera position И lookAt.
    readonly offset = new Vector3();

    readonly jumpCameraDebug = {
        focus_gap: 0,
        target_y: 0,
        offset_y: 0,
        jump_k: 0,
        fall_k: 0,
        ride_k: 0,
        rig_mode: 0,
        return_hold: 0,
    };
    readonly jumpSignalDebug = {
        raw_jump_v: 0,
        air_lift_signal_v: 0,
        jump_signal_v: 0,
        jump_motion_k: 0,
    };

    private readonly _cameraMotionStateWithJumpSignal: HeroCameraMotionState = {
        selfVelocity: new Vector3(),
        worldVelocity: new Vector3(),
        totalVelocity: new Vector3(),
        jumpRawVelocity: 0,
        airLiftSignalVelocity: 0,
        rideK: 0,
        rideVerticalSpeed: 0,
        jumpK: 0,
        doubleJumpK: 0,
        jumpMotionK: 0,
        jumpEventId: 0,
        jumpEventAge: Infinity,
        jumpEventKind: "none",
        jumpLiftK: 0,
        diveK: 0,
        fallK: 0,
        cameraPitchIntent: 0,
        verticalIntent: 0,
        posePitch: 0,
    };
    private _jumpSignalVelocity = 0;
    private _jumpRigOffsetY = 0;
    private _jumpRigEventId = 0;
    private _jumpRideActive = false;
    private _jumpRideReturnHoldT = 0;

    constructor(
        private readonly conf: HeroCameraConfig,
        private readonly _focusDebug: HeroCameraRigFocusDebug,
    ) {}

    get offsetY() {
        return this._jumpRigOffsetY;
    }

    prepareMotionState(
        motionState: HeroCameraMotionState | null,
        delta: number,
    ) {
        const signalVelocity = this._updateJumpSignalVelocity(motionState, delta);
        if (!motionState) {
            return null;
        }

        const prepared = this._cameraMotionStateWithJumpSignal;
        prepared.selfVelocity.copy(motionState.selfVelocity);
        prepared.worldVelocity.copy(motionState.worldVelocity);
        prepared.totalVelocity.copy(motionState.totalVelocity);
        prepared.jumpRawVelocity = motionState.jumpRawVelocity;
        prepared.airLiftSignalVelocity = motionState.airLiftSignalVelocity;
        prepared.rideK = motionState.rideK;
        prepared.rideVerticalSpeed = motionState.rideVerticalSpeed;
        prepared.jumpK = motionState.jumpK;
        prepared.doubleJumpK = motionState.doubleJumpK;
        prepared.jumpMotionK = motionState.jumpMotionK;
        prepared.jumpEventId = motionState.jumpEventId;
        prepared.jumpEventAge = motionState.jumpEventAge;
        prepared.jumpEventKind = motionState.jumpEventKind;
        prepared.jumpLiftK = motionState.jumpLiftK;
        prepared.diveK = motionState.diveK;
        prepared.fallK = motionState.fallK;
        prepared.cameraPitchIntent = motionState.cameraPitchIntent;
        prepared.verticalIntent = motionState.verticalIntent;
        prepared.posePitch = motionState.posePitch;

        if (this.conf.vertical_rig.signal_enable && signalVelocity > 0.0001) {
            const rawJumpVelocity = Math.max(0, motionState.jumpRawVelocity);
            const baseTotalY = motionState.totalVelocity.y - rawJumpVelocity;
            const signaledTotalY = baseTotalY + signalVelocity;
            prepared.totalVelocity.y = signaledTotalY;
            prepared.selfVelocity.y = Math.max(prepared.selfVelocity.y, Math.max(0, signaledTotalY));
            prepared.worldVelocity.copy(prepared.totalVelocity).sub(prepared.selfVelocity);
            const signalK = MathUtils.clamp(signalVelocity / Math.max(0.001, this.conf.focus.vertical_full_v), 0, 1);
            prepared.jumpMotionK = Math.max(prepared.jumpMotionK, signalK);
        }

        return prepared;
    }

    private _updateJumpSignalVelocity(
        motionState: HeroCameraMotionState | null,
        delta: number,
    ) {
        const rawJumpVelocity = Math.max(0, motionState?.jumpRawVelocity ?? 0);
        const airLiftVelocity = Math.max(0, motionState?.airLiftSignalVelocity ?? 0);
        const target = this.conf.vertical_rig.signal_enable
            ? Math.max(rawJumpVelocity, airLiftVelocity)
            : 0;

        if (!this.conf.vertical_rig.signal_enable) {
            this._jumpSignalVelocity = 0;
        } else {
            const blend = 1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, this.conf.vertical_rig.signal_t));
            this._jumpSignalVelocity += (target - this._jumpSignalVelocity) * MathUtils.clamp(blend, 0, 1);
            if (this._jumpSignalVelocity < 0.0001 && target <= 0.0001) {
                this._jumpSignalVelocity = 0;
            }
        }

        this.jumpSignalDebug.raw_jump_v = Number(rawJumpVelocity.toFixed(4));
        this.jumpSignalDebug.air_lift_signal_v = Number(airLiftVelocity.toFixed(4));
        this.jumpSignalDebug.jump_signal_v = Number(this._jumpSignalVelocity.toFixed(4));
        this.jumpSignalDebug.jump_motion_k = Number((motionState?.jumpMotionK ?? 0).toFixed(4));
        return this._jumpSignalVelocity;
    }

    // Vertical Rig едет ТОЛЬКО от фактов движения (скорости и фазы из
    // motionState), а не от гэпа raw↔visual focus: гэп содержит ошибку
    // самого focus, и rig её усиливал. Вместо гэпа используется предсказанный
    // лаг фокуса: скорость × y-follow тайминг. Гэп остаётся только в debug.
    update(
        motionState: HeroCameraMotionState | null,
        delta: number,
        rawFocusY: number,
        visualFocusY: number,
        cameraMode: HeroCameraMode,
    ) {
        this.offset.set(0, 0, 0);

        if (!this.conf.vertical_rig.enable) {
            this.reset();
            return;
        }

        const rawY = rawFocusY;
        const eventId = motionState?.jumpEventId ?? 0;
        const visualJumpK = MathUtils.clamp(
            Math.max(motionState?.jumpK ?? 0, motionState?.doubleJumpK ?? 0),
            0,
            1,
        );
        const jumpK = MathUtils.clamp(motionState?.jumpMotionK ?? visualJumpK, 0, 1);
        const fallGripEnabled = this.conf.vertical_rig.fall_enable === true;
        const actualFallK = fallGripEnabled
            ? this._getActualFallGripK(motionState)
            : 0;
        const newJumpEvent = eventId > 0 && eventId !== this._jumpRigEventId;
        // Гэп фокуса — только диагностика, в расчёте target не участвует.
        const debugFocusGapY = Math.max(0, rawY - visualFocusY);
        // Предсказанный лаг фокуса от фактов: скорость подъёма/падения ×
        // соответствующий y-follow тайминг (столько focus реально отстаёт).
        const jumpVelocity = Math.max(
            0,
            motionState?.jumpRawVelocity ?? 0,
            motionState?.airLiftSignalVelocity ?? 0,
            motionState?.selfVelocity.y ?? 0,
        );
        const predictedJumpGapY = jumpVelocity * Math.max(0, this.conf.focus.rise_y_t);
        const fallVelocity = Math.max(0, -(motionState?.totalVelocity.y ?? 0));
        const predictedFallGapY = fallVelocity * Math.max(0, this.conf.focus.fall_y_t);
        const actualFallActive = actualFallK > 0.05;
        const jumpPhaseActive = !actualFallActive
            && (jumpK > 0.0001 || (motionState?.jumpEventAge ?? Infinity) <= 0.05);
        // fall-grip включается только от реальной fall-фазы в ACTIVE_VERTICAL.
        // Раньше триггером был любой gap raw↔visual (>0.0001) — stable sleep
        // легитимно держит gap до deadzone (~7см у земли), и grip тянул камеру
        // вниз у стоящей птицы. Gap остаётся только в амплитуде.
        const fallPhaseActive = fallGripEnabled
            && !jumpPhaseActive
            && actualFallActive
            && cameraMode === "ACTIVE_VERTICAL";

        // Ride: внешний подъём/спуск двигает весь подвес — position и lookAt
        // вместе. Сигнал — фактическая внешняя вертикаль (worldVelocity.y),
        // взвешенная rideK поля; offset = скорость × ride_k (секунды
        // компенсации отставания). НЕ от gap raw↔visual: gap содержит ошибку
        // самого focus, и rig её усиливал. Jump/Fall имеют приоритет.
        const rideK = MathUtils.clamp(motionState?.rideK ?? 0, 0, 1);
        const rideLagK = Math.max(0, this.conf.vertical_rig.ride_k);
        const externalY = motionState?.worldVelocity.y ?? 0;
        const rideDeadzone = Math.max(0.02, this.conf.focus.vertical_deadzone * 0.35);
        const ridePhaseActive = !jumpPhaseActive
            && !fallPhaseActive
            && rideLagK > 0.0001
            && rideK > 0.15
            && cameraMode !== "ACTIVE_VERTICAL"
            && Math.abs(externalY) > rideDeadzone;

        if (newJumpEvent || jumpPhaseActive) {
            this._jumpRigEventId = eventId;
            this._jumpRideActive = true;
            this._jumpRideReturnHoldT = 0;
        } else if (fallPhaseActive || ridePhaseActive) {
            this._jumpRideActive = true;
            this._jumpRideReturnHoldT = 0;
        } else if (this._jumpRideActive || Math.abs(this._jumpRigOffsetY) > 0.0001) {
            this._jumpRideReturnHoldT += Math.max(0, delta);
        }

        const returnHoldT = Math.max(0, this.conf.vertical_rig.return_hold_t);
        const holdingReturn = !jumpPhaseActive
            && !fallPhaseActive
            && !ridePhaseActive
            && this._jumpRideActive
            && this._jumpRigOffsetY > 0.0001
            && this._jumpRideReturnHoldT < returnHoldT;
        let gripMode: HeroCameraRigMode = "return";
        let targetY = holdingReturn ? this._jumpRigOffsetY : 0;
        if (jumpPhaseActive) {
            gripMode = "jump";
            targetY = this._limitJumpRigY(predictedJumpGapY * Math.max(0, this.conf.vertical_rig.follow_k) * jumpK);
        } else if (fallPhaseActive) {
            gripMode = "fall";
            const fallFollowK = Math.max(0, this.conf.vertical_rig.fall_follow_k);
            const fallGapTargetY = predictedFallGapY * fallFollowK;
            const fallPhaseTargetY = this.conf.vertical_rig.fall_y_max * MathUtils.clamp(actualFallK * fallFollowK, 0, 1);
            targetY = -this._limitFallRigY(Math.max(fallGapTargetY, fallPhaseTargetY));
        } else if (ridePhaseActive) {
            gripMode = "ride";
            const rideMax = Math.max(0, this.conf.vertical_rig.ride_y_max);
            targetY = MathUtils.clamp(externalY * rideLagK * rideK, -rideMax, rideMax);
        }

        // Глобальная сила рига масштабирует амплитуду каналов; return-target
        // (текущий offset при hold) не трогаем, чтобы возврат был честным.
        if (gripMode !== "return") {
            targetY *= Math.max(0, this.conf.vertical_rig.strength);
        }

        this._smoothJumpRideOffset(targetY, delta, gripMode);

        if (!jumpPhaseActive && !fallPhaseActive && !ridePhaseActive && !holdingReturn && Math.abs(targetY) <= 0.0001 && Math.abs(this._jumpRigOffsetY) <= 0.0001) {
            this._jumpRideActive = false;
            this._jumpRigOffsetY = 0;
            this._jumpRideReturnHoldT = 0;
        }

        this.offset.set(0, this._jumpRigOffsetY, 0);
        this.jumpCameraDebug.focus_gap = debugFocusGapY;
        this.jumpCameraDebug.target_y = targetY;
        this.jumpCameraDebug.offset_y = this._jumpRigOffsetY;
        this.jumpCameraDebug.jump_k = jumpK;
        this.jumpCameraDebug.fall_k = actualFallK;
        this.jumpCameraDebug.ride_k = rideK;
        this.jumpCameraDebug.rig_mode = HERO_CAMERA_RIG_MODE_NUM[gripMode];
        this.jumpCameraDebug.return_hold = this._jumpRideReturnHoldT;
        this._focusDebug.rig_mode = HERO_CAMERA_RIG_MODE_NUM[gripMode];
        this._focusDebug.ride_k = Number(rideK.toFixed(4));
    }

    private _getActualFallGripK(motionState: HeroCameraMotionState | null) {
        const velocityY = motionState?.totalVelocity.y
            ?? ((motionState?.selfVelocity.y ?? 0) + (motionState?.worldVelocity.y ?? 0));
        const fallVelocity = Math.max(0, -velocityY);
        const deadzone = Math.min(Math.max(0, this.conf.focus.vertical_deadzone), 0.02);
        const fullV = Math.max(deadzone + 0.001, this.conf.focus.vertical_full_v);
        const velocityK = fallVelocity <= deadzone
            ? 0
            : MathUtils.clamp((fallVelocity - deadzone) / (fullV - deadzone), 0, 1);
        return MathUtils.clamp(Math.max(motionState?.fallK ?? 0, velocityK), 0, 1);
    }

    private _smoothJumpRideOffset(targetY: number, delta: number, gripMode: HeroCameraRigMode) {
        const signSwitchToFall = gripMode === "fall"
            && targetY < -0.0001
            && this._jumpRigOffsetY > 0.0001;
        const signSwitchToJump = gripMode === "jump"
            && targetY > 0.0001
            && this._jumpRigOffsetY < -0.0001;
        const signSwitchRide = gripMode === "ride"
            && Math.abs(targetY) > 0.0001
            && Math.abs(this._jumpRigOffsetY) > 0.0001
            && Math.sign(targetY) !== Math.sign(this._jumpRigOffsetY);
        const movingAwayFromRest = Math.abs(targetY) > Math.abs(this._jumpRigOffsetY)
            || signSwitchToFall
            || signSwitchToJump
            || signSwitchRide;
        const smoothTime = this._getJumpRideSmoothTime(targetY, movingAwayFromRest, gripMode);
        const blend = movingAwayFromRest
            ? (smoothTime <= 0.000001
                ? 1
                : 1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, smoothTime)))
            : heroCameraCurveFollowT(delta, smoothTime, this.conf.vertical_rig.return_curve);
        this._jumpRigOffsetY += (targetY - this._jumpRigOffsetY) * MathUtils.clamp(blend, 0, 1);
        if (Math.abs(this._jumpRigOffsetY) <= 0.0001 && Math.abs(targetY) <= 0.0001) {
            this._jumpRigOffsetY = 0;
        }
    }

    private _getJumpRideSmoothTime(targetY: number, movingAwayFromRest: boolean, gripMode: HeroCameraRigMode) {
        if (movingAwayFromRest) {
            if (gripMode === "ride") return this.conf.vertical_rig.ride_t;
            return gripMode === "fall"
                ? this.conf.vertical_rig.fall_in_t
                : this.conf.vertical_rig.in_t;
        }
        return (targetY < -0.0001 || this._jumpRigOffsetY < -0.0001)
            ? this.conf.vertical_rig.fall_return_t
            : this.conf.vertical_rig.return_t;
    }

    private _limitJumpRigY(value: number) {
        const yMax = Math.max(0, this.conf.vertical_rig.y_max);
        if (yMax <= 0.000001) return 0;
        return Math.min(yMax, Math.max(0, value));
    }

    private _limitFallRigY(value: number) {
        const yMax = Math.max(0, this.conf.vertical_rig.fall_y_max);
        if (yMax <= 0.000001) return 0;
        return Math.min(yMax, Math.max(0, value));
    }

    reset() {
        this._jumpRigOffsetY = 0;
        this._jumpRigEventId = 0;
        this._jumpRideActive = false;
        this._jumpRideReturnHoldT = 0;
        this.jumpCameraDebug.focus_gap = 0;
        this.jumpCameraDebug.target_y = 0;
        this.jumpCameraDebug.offset_y = 0;
        this.jumpCameraDebug.jump_k = 0;
        this.jumpCameraDebug.fall_k = 0;
        this.jumpCameraDebug.ride_k = 0;
        this.jumpCameraDebug.rig_mode = 0;
        this.jumpCameraDebug.return_hold = 0;
        this._focusDebug.rig_mode = 0;
        this._focusDebug.ride_k = 0;
    }
}
