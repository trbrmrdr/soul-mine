import { MathUtils, Vector3 } from "three";

import { heroCameraCurveFollowT, HeroCameraConfig } from "./HeroCameraConfig";
import type { HeroCameraMode } from "./HeroCameraFocusRail";
import type { HeroCameraMotionState } from "./HeroMotionTypes";

// Motion Rig операторского подвеса: один offset двигает camera position и
// lookAt согласованно. Каналы едут ТОЛЬКО от фактов контракта:
// - Lift: jump/double jump/air lift (jumpRawVelocity/airLiftSignal/selfY);
// - Dive: только явное пике (diveK от Ctrl / verticalIntent вниз);
// - Ride: внешнее поле — externalMotionK + externalVerticalSpeed;
// - Fall (Legacy, off): старый канал от fallK — fallK растёт на ЛЮБОМ спуске
//   (в т.ч. после обычного прыжка), что давало «клевок»; оставлен за флагом.
// Сюда же вынесен jump signal (сглаженная вертикаль для motion state).

// Каналы Motion Rig: один offset двигает position+lookAt согласованно.
export type HeroCameraRigMode = "return" | "lift" | "dive" | "fall" | "ride";

export const HERO_CAMERA_RIG_MODE_NUM: Record<HeroCameraRigMode, number> = {
    return: 0,
    lift: 1,
    dive: 2,
    fall: 3,
    ride: 4,
};

// Rig пишет свой режим в общий focus-монитор (rig_mode/ride_k видны в trace).
type HeroCameraRigFocusDebug = {
    rig_mode: number;
    ride_k: number;
};

export type HeroCameraVerticalRigLayers = {
    controlled: boolean;
    external: boolean;
};

export class HeroCameraVerticalRig {
    // Итоговый offset кадра: применяется к camera position И lookAt.
    readonly offset = new Vector3();

    readonly jumpCameraDebug = {
        focus_gap: 0,
        target_y: 0,
        offset_y: 0,
        jump_k: 0,
        dive_k: 0,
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
        controlledMotionK: 0,
        externalMotionK: 0,
        externalVerticalSpeed: 0,
        surfaceK: 0,
        supportK: 0,
        grounded: false,
        fieldNormal: new Vector3(0, 1, 0),
        externalVelocity: new Vector3(),
        externalLiftAcceleration: 0,
        poseYaw: 0,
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
        resolvedVelocity: new Vector3(),
        resolvedAcceleration: new Vector3(),
        intentVelocity: new Vector3(),
        intentAppliedK: 1,
        externalResolvedVelocity: new Vector3(),
        surfaceConstrained: false,
        teleported: false,
    };
    private _jumpSignalVelocity = 0;
    private _jumpRigOffsetY = 0;
    private _jumpRigEventId = 0;
    private _jumpRideActive = false;
    private _jumpRideReturnHoldT = 0;
    private _rigEnvelopeChannel: "lift" | "dive" | null = null;
    private _rigEnvelopeMagnitude = 0;
    // Последний активный канал — выбирает тайминг возврата (legacy fall
    // возвращается через fall_return_t, остальные — через общий return_t).
    private _lastActiveChannel: HeroCameraRigMode = "return";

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
        prepared.controlledMotionK = motionState.controlledMotionK;
        prepared.externalMotionK = motionState.externalMotionK;
        prepared.externalVerticalSpeed = motionState.externalVerticalSpeed;
        prepared.surfaceK = motionState.surfaceK;
        prepared.supportK = motionState.supportK;
        prepared.grounded = motionState.grounded;
        prepared.fieldNormal.copy(motionState.fieldNormal);
        prepared.externalVelocity.copy(motionState.externalVelocity);
        prepared.externalLiftAcceleration = motionState.externalLiftAcceleration;
        prepared.poseYaw = motionState.poseYaw;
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
        // CameraTargetFrame: resolved-факты копируются как есть; jump signal
        // ниже правит только художественные каналы (total/self), не resolved.
        prepared.resolvedVelocity.copy(motionState.resolvedVelocity);
        prepared.resolvedAcceleration.copy(motionState.resolvedAcceleration);
        prepared.intentVelocity.copy(motionState.intentVelocity);
        prepared.intentAppliedK = motionState.intentAppliedK;
        prepared.externalResolvedVelocity.copy(motionState.externalResolvedVelocity);
        prepared.surfaceConstrained = motionState.surfaceConstrained;
        prepared.teleported = motionState.teleported;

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

    // Каналы едут ТОЛЬКО от фактов контракта, а не от гэпа raw↔visual focus:
    // гэп содержит ошибку самого focus, и rig её усиливал. Амплитуда — через
    // собственный lag_t канала (секунды компенсации отставания), а не через
    // focus.rise_y_t/fall_y_t. Гэп остаётся только в debug.
    update(
        motionState: HeroCameraMotionState | null,
        delta: number,
        rawFocusY: number,
        visualFocusY: number,
        cameraMode: HeroCameraMode,
        layers: HeroCameraVerticalRigLayers = {
            controlled: true,
            external: true,
        },
    ) {
        this.offset.set(0, 0, 0);

        if (!this.conf.vertical_rig.enable || (!layers.controlled && !layers.external)) {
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
        const newJumpEvent = eventId > 0 && eventId !== this._jumpRigEventId;
        // Гэп фокуса — только диагностика, в расчёте target не участвует.
        const debugFocusGapY = Math.max(0, rawY - visualFocusY);

        const diveK = MathUtils.clamp(motionState?.diveK ?? 0, 0, 1);
        const verticalIntent = motionState?.verticalIntent ?? 0;
        const diveIntentActive = diveK > 0.05 || verticalIntent < -0.05;
        const downVelocity = Math.max(0, -(motionState?.resolvedVelocity.y ?? 0));
        const resolvedFallActive = downVelocity > 0.05;

        // Lift: только явные подъёмные факты (jump/double jump/air lift).
        const liftVelocity = Math.max(
            0,
            motionState?.jumpRawVelocity ?? 0,
            motionState?.airLiftSignalVelocity ?? 0,
            motionState?.selfVelocity.y ?? 0,
        );
        const liftPhaseActive = layers.controlled
            && !diveIntentActive
            && !resolvedFallActive
            && liftVelocity > 0.0001
            && (
                jumpK > 0.0001
                || (motionState?.jumpEventAge ?? Infinity) <= 0.05
            );

        // Dive: явное пике, ПОДТВЕРЖДЁННОЕ фактическим снижением (resolved vy).
        // Интент один канал не активирует: при заблокированном поверхностью
        // Ctrl (vy≈0) камера не опускается. Обычный пост-jump спуск сюда
        // по-прежнему не попадает — нужен интент (это был «клевок»).
        const divePhaseActive = layers.controlled
            && diveIntentActive
            && downVelocity > 0.05;

        // Legacy Fall: от fallK (растёт на любом спуске) — только за флагом.
        const fallGripEnabled = layers.controlled
            && this.conf.vertical_rig.fall_enable === true;
        const actualFallK = fallGripEnabled
            ? this._getActualFallGripK(motionState)
            : 0;
        const fallPhaseActive = fallGripEnabled
            && !liftPhaseActive
            && !divePhaseActive
            && actualFallK > 0.05
            && cameraMode === "ACTIVE_VERTICAL";

        // Ride: внешний подъём/спуск двигает весь подвес — position и lookAt
        // вместе. Сигнал — контракт externalVerticalSpeed (slope-follow +
        // layer-подхват), взвешенный externalMotionK; offset = скорость × ride_k
        // (секунды компенсации отставания). Lift/Dive имеют приоритет.
        const rideK = MathUtils.clamp(motionState?.externalMotionK ?? 0, 0, 1);
        const rideLagK = Math.max(0, this.conf.vertical_rig.ride_k);
        const rideY = motionState?.externalVerticalSpeed ?? 0;
        const rideDeadzone = Math.max(0.02, this.conf.focus.vertical_deadzone * 0.35);
        const ridePhaseActive = layers.external
            && !liftPhaseActive
            && !divePhaseActive
            && !fallPhaseActive
            && this.conf.vertical_rig.ride_enable === true
            && rideLagK > 0.0001
            && rideK > 0.15
            && cameraMode !== "ACTIVE_VERTICAL"
            && Math.abs(rideY) > rideDeadzone;

        if (newJumpEvent || liftPhaseActive) {
            this._jumpRigEventId = eventId;
            this._jumpRideActive = true;
            this._jumpRideReturnHoldT = 0;
        } else if (divePhaseActive || fallPhaseActive || ridePhaseActive) {
            this._jumpRideActive = true;
            this._jumpRideReturnHoldT = 0;
        } else if (this._jumpRideActive || Math.abs(this._jumpRigOffsetY) > 0.0001) {
            this._jumpRideReturnHoldT += Math.max(0, delta);
        }

        const returnHoldT = Math.max(0, this.conf.vertical_rig.return_hold_t);
        const releaseVelocity = motionState?.totalVelocity.y ?? 0;
        const releaseDeadzone = Math.max(0.03, this.conf.focus.vertical_deadzone);
        const directionalReturnHold = (
            this._lastActiveChannel === "lift"
            && this._jumpRigOffsetY > 0.0001
            && releaseVelocity > releaseDeadzone
        ) || (
            (this._lastActiveChannel === "dive" || this._lastActiveChannel === "fall")
            && this._jumpRigOffsetY < -0.0001
            && releaseVelocity < -releaseDeadzone
        );
        const holdingReturn = !liftPhaseActive
            && !divePhaseActive
            && !fallPhaseActive
            && !ridePhaseActive
            && this._jumpRideActive
            && Math.abs(this._jumpRigOffsetY) > 0.0001
            && (this._jumpRideReturnHoldT < returnHoldT || directionalReturnHold);
        let gripMode: HeroCameraRigMode = "return";
        let targetY = holdingReturn ? this._jumpRigOffsetY : 0;
        if (liftPhaseActive) {
            gripMode = "lift";
            targetY = this._limitLiftRigY(
                liftVelocity
                * Math.max(0, this.conf.vertical_rig.lift_lag_t)
                * Math.max(0, this.conf.vertical_rig.lift_k)
                * jumpK,
            );
        } else if (divePhaseActive) {
            gripMode = "dive";
            // Амплитуда — только lag-компенсация фактического снижения; floor
            // от diveK удалён: интент сам по себе камеру не двигает.
            const diveDepthY = downVelocity * Math.max(0, this.conf.vertical_rig.dive_lag_t);
            targetY = -this._limitDiveRigY(diveDepthY * Math.max(0, this.conf.vertical_rig.dive_k));
        } else if (fallPhaseActive) {
            gripMode = "fall";
            // Legacy-амплитуда сохранена как была (включая focus.fall_y_t).
            const fallFollowK = Math.max(0, this.conf.vertical_rig.fall_follow_k);
            const fallGapTargetY = downVelocity * Math.max(0, this.conf.focus.fall_y_t) * fallFollowK;
            const fallPhaseTargetY = this.conf.vertical_rig.fall_y_max * MathUtils.clamp(actualFallK * fallFollowK, 0, 1);
            targetY = -this._limitFallRigY(Math.max(fallGapTargetY, fallPhaseTargetY));
        } else if (ridePhaseActive) {
            gripMode = "ride";
            const rideMax = Math.max(0, this.conf.vertical_rig.ride_y_max);
            targetY = MathUtils.clamp(rideY * rideLagK * rideK, -rideMax, rideMax);
        }

        // Глобальная сила рига масштабирует амплитуду каналов; return-target
        // (текущий offset при hold) не трогаем, чтобы возврат был честным.
        if (gripMode !== "return") {
            targetY *= Math.max(0, this.conf.vertical_rig.strength);
            targetY = this._applyRigEventEnvelope(
                targetY,
                gripMode,
                motionState?.surfaceConstrained === true,
            );
            this._lastActiveChannel = gripMode;
        } else {
            this._rigEnvelopeChannel = null;
            this._rigEnvelopeMagnitude = 0;
        }

        this._smoothJumpRideOffset(targetY, delta, gripMode);

        if (!liftPhaseActive && !divePhaseActive && !fallPhaseActive && !ridePhaseActive && !holdingReturn && Math.abs(targetY) <= 0.0001 && Math.abs(this._jumpRigOffsetY) <= 0.0001) {
            this._jumpRideActive = false;
            this._jumpRigOffsetY = 0;
            this._jumpRideReturnHoldT = 0;
            this._lastActiveChannel = "return";
        }

        this.offset.set(0, this._jumpRigOffsetY, 0);
        this.jumpCameraDebug.focus_gap = debugFocusGapY;
        this.jumpCameraDebug.target_y = targetY;
        this.jumpCameraDebug.offset_y = this._jumpRigOffsetY;
        this.jumpCameraDebug.jump_k = jumpK;
        this.jumpCameraDebug.dive_k = diveK;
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
        // Пока канал активен, его target может естественно расти и падать.
        // Это всё ещё один Lift/Dive/Ride, а не чередование In↔Return на
        // вершине сигнала. Return curve включается только после фактического
        // перехода rigMode в return.
        const returning = gripMode === "return";
        const smoothTime = this._getJumpRideSmoothTime(gripMode);
        const blend = returning
            ? heroCameraCurveFollowT(delta, smoothTime, this.conf.vertical_rig.return_curve)
            : (smoothTime <= 0.000001
                ? 1
                : 1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, smoothTime)));
        this._jumpRigOffsetY += (targetY - this._jumpRigOffsetY) * MathUtils.clamp(blend, 0, 1);
        if (Math.abs(this._jumpRigOffsetY) <= 0.0001 && Math.abs(targetY) <= 0.0001) {
            this._jumpRigOffsetY = 0;
        }
    }

    private _getJumpRideSmoothTime(gripMode: HeroCameraRigMode) {
        if (gripMode === "ride") return this.conf.vertical_rig.ride_t;
        if (gripMode === "dive") return this.conf.vertical_rig.dive_in_t;
        if (gripMode === "fall") return this.conf.vertical_rig.fall_in_t;
        if (gripMode === "lift") return this.conf.vertical_rig.lift_in_t;
        // Возврат — общий return_t (обычный damped follow, без отдельной
        // анимации); fall_return_t остался только за legacy fall-каналом.
        return this._lastActiveChannel === "fall"
            ? this.conf.vertical_rig.fall_return_t
            : this.conf.vertical_rig.return_t;
    }

    private _applyRigEventEnvelope(
        targetY: number,
        gripMode: HeroCameraRigMode,
        allowDecay: boolean,
    ) {
        if (gripMode !== "lift" && gripMode !== "dive") {
            this._rigEnvelopeChannel = null;
            this._rigEnvelopeMagnitude = 0;
            return targetY;
        }

        if (this._rigEnvelopeChannel !== gripMode) {
            this._rigEnvelopeChannel = gripMode;
            this._rigEnvelopeMagnitude = gripMode === "lift"
                ? Math.max(0, this._jumpRigOffsetY)
                : Math.max(0, -this._jumpRigOffsetY);
        }

        // Внутри события амплитуда только растёт (анти-дрожь у вершины), но
        // если поверхность заблокировала спуск — огибающей разрешено спадать.
        this._rigEnvelopeMagnitude = allowDecay
            ? Math.abs(targetY)
            : Math.max(this._rigEnvelopeMagnitude, Math.abs(targetY));
        return gripMode === "lift"
            ? this._rigEnvelopeMagnitude
            : -this._rigEnvelopeMagnitude;
    }

    private _limitLiftRigY(value: number) {
        const yMax = Math.max(0, this.conf.vertical_rig.lift_y_max);
        if (yMax <= 0.000001) return 0;
        return Math.min(yMax, Math.max(0, value));
    }

    private _limitDiveRigY(value: number) {
        const yMax = Math.max(0, this.conf.vertical_rig.dive_y_max);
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
        this._rigEnvelopeChannel = null;
        this._rigEnvelopeMagnitude = 0;
        this._lastActiveChannel = "return";
        this.jumpCameraDebug.focus_gap = 0;
        this.jumpCameraDebug.target_y = 0;
        this.jumpCameraDebug.offset_y = 0;
        this.jumpCameraDebug.jump_k = 0;
        this.jumpCameraDebug.dive_k = 0;
        this.jumpCameraDebug.fall_k = 0;
        this.jumpCameraDebug.ride_k = 0;
        this.jumpCameraDebug.rig_mode = 0;
        this.jumpCameraDebug.return_hold = 0;
        this._focusDebug.rig_mode = 0;
        this._focusDebug.ride_k = 0;
    }
}
