import { Vector3 } from "three";

import { clamp01 } from "../../../../helper/Easing";
import { evalCurve } from "../../../../base/tweakpane/MotionCurve";
import { heroMotionRangeT } from "./HeroMotionConfig";
import { HeroMotionConfig } from "./HeroMotionTypes";

export type HeroProceduralPoseFrame = {
    yaw: number;
    yawRate: number;
    yawAngle: number;
    bankAngle: number;
    yawSpeed: number;
    yawSource: "disabled" | "velocity" | "none";
    yawK: number;
    bank: number;
    turnBank: number;
    rollHoldNow: number;
    rollHoldRawX: number;
    rollHoldSign: number;
    rollHoldOn: number;
    pitch: number;
    verticalPitch: number;
    pitchTarget: number;
    pitchK: number;
    pitchGroundK: number;
    poseK: number;
    yzSpeedK: number;
    yzHeightK: number;
    yzTakeoffK: number;
    yzMotionK: number;
    yawAngleRaw: number;
    yawStepFinal: number;
    zRollRaw: number;
    zRollFinal: number;
    forwardSpeed: number;
    forwardK: number;
    forwardOffset: number;
    forwardPitch: number;
};

type HeroProceduralPoseUpdateArgs = {
    conf: HeroMotionConfig;
    delta: number;
    effectiveMoveVelocity: Vector3;
    headingVelocity?: Vector3;
    turnIntentVelocity?: Vector3;
    forwardVelocity: Vector3;
    inputDir: Vector3;
    idleSpeed: number;
    verticalSignal: number;
    phi: number;
    landHeight: number;
    flightAirTime: number;
};

export class HeroProceduralPose {
    private readonly _yawCommandVelocity = new Vector3();
    private readonly _bankCommandVelocity = new Vector3();
    private readonly _frame: HeroProceduralPoseFrame = {
        yaw: 0,
        yawRate: 0,
        yawAngle: 0,
        bankAngle: 0,
        yawSpeed: 0,
        yawSource: "none",
        yawK: 0,
        bank: 0,
        turnBank: 0,
        rollHoldNow: 0,
        rollHoldRawX: 0,
        rollHoldSign: 0,
        rollHoldOn: 0,
        pitch: 0,
        verticalPitch: 0,
        pitchTarget: 0,
        pitchK: 0,
        pitchGroundK: 1,
        poseK: 0,
        yzSpeedK: 1,
        yzHeightK: 1,
        yzTakeoffK: 1,
        yzMotionK: 1,
        yawAngleRaw: 0,
        yawStepFinal: 0,
        zRollRaw: 0,
        zRollFinal: 0,
        forwardSpeed: 0,
        forwardK: 0,
        forwardOffset: 0,
        forwardPitch: 0,
    };

    yaw = 0;
    yawRate = 0;
    bank = 0;
    pitch = 0;

    private _yawTarget = 0;
    private _yawAngle = 0;
    private _bankAngle = 0;
    private _yawSpeed = 0;
    private _yawSource: "disabled" | "velocity" | "none" = "none";
    private _yawTurnDir = 0;
    private _bankTurnDir = 0;
    private _bankSourceActive = false;
    private _turnBank = 0;
    private _rollHoldPeak = 0;
    private _rollHoldSign = 0;
    private _rollHoldSessionActive = false;
    private _rollHoldApplied = false;
    private _rollReleaseActive = false;
    private _rollHoldCaptureBlockSign = 0;
    private _pitchTarget = 0;
    private _pitchGroundFactor = 1;
    private _poseK = 1;
    private _yawK = 1;
    private _yzSpeedK = 1;
    private _yzHeightK = 1;
    private _yzTakeoffK = 1;
    private _yzMotionK = 1;
    private _yawStepFinal = 0;
    private _bankTargetRaw = 0;
    private _verticalPitch = 0;
    private _forwardSpeed = 0;
    private _forwardK = 0;
    private _forwardOffset = 0;
    private _forwardPitch = 0;

    update(args: HeroProceduralPoseUpdateArgs) {
        this._poseK = this._getMotionPoseK(args.conf.surface?.align_h, args.phi, args.landHeight);
        this._yawK = 1;
        this._updateYzMotionK(args);
        this._updateHorizontal(args);
        this._updateVertical(args);
        this._updateForward(args);
        return this._syncFrame();
    }

    // Тестируемое казуальное гашение визуального Z-roll/pose: yz_motion_k = speed_k * height_k * takeoff_k.
    // Yaw и X-pitch этой функцией не гаснут: yaw должен сразу смотреть в desired direction, X отвечает за подъём/пике.
    private _updateYzMotionK({ conf, delta, effectiveMoveVelocity, phi, flightAirTime }: HeroProceduralPoseUpdateArgs) {
        const yz = conf.animation.yz_pose;
        const speed = Math.sqrt(
            effectiveMoveVelocity.x * effectiveMoveVelocity.x
            + effectiveMoveVelocity.z * effectiveMoveVelocity.z,
        );
        const height = Math.max(0, Number(phi) || 0);
        this._yzSpeedK = this._smoothstepRange(yz.min_speed, yz.full_speed, speed);
        this._yzHeightK = this._smoothstepRange(yz.min_height, yz.full_height, height);
        this._yzTakeoffK = flightAirTime >= Math.max(0, yz.takeoff_delay) ? 1 : 0;

        const target = evalCurve(yz.curve, clamp01(this._yzSpeedK * this._yzHeightK * this._yzTakeoffK));
        const responseT = target > this._yzMotionK ? yz.in_t : yz.out_t;
        const blend = 1 - Math.exp(-Math.max(0.0001, delta) / Math.max(0.001, responseT));
        this._yzMotionK += (target - this._yzMotionK) * blend;
        if (this._yzMotionK < 0.0001 && target <= 0.0001) {
            this._yzMotionK = 0;
        }
    }

    private _smoothstepRange(edge0: number, edge1: number, value: number) {
        if (edge1 <= edge0) return value >= edge1 ? 1 : 0;
        return this._smooth01((value - edge0) / (edge1 - edge0));
    }

    private _updateHorizontal({
        conf,
        delta,
        effectiveMoveVelocity,
        headingVelocity = effectiveMoveVelocity,
        turnIntentVelocity = headingVelocity,
        inputDir,
        idleSpeed,
    }: HeroProceduralPoseUpdateArgs) {
        const safeDelta = Math.max(0.0001, delta);
        const horizontalPose = conf.animation.horizontal_pose;
        const poseK = this._poseK;
        const yawK = this._yawK;

        if (horizontalPose?.enabled === false || yawK <= 0.0001) {
            const bankBlend = 1 - Math.exp(-safeDelta / conf.animation.z_turn_t);
            this._yawTarget = this.yaw;
            this.yawRate = 0;
            this._yawAngle = 0;
            this._bankAngle = 0;
            this._yawSpeed = 0;
            this._yawSource = "disabled";
            this._yawTurnDir = 0;
            this._bankTurnDir = 0;
            this._bankSourceActive = false;
            this._yawStepFinal = 0;
            this._bankTargetRaw = 0;
            this._turnBank += (0 - this._turnBank) * bankBlend;
            this._resetRollHold();
            this.bank = this._clampBank(this._turnBank);
            return;
        }

        this._yawCommandVelocity.copy(headingVelocity);
        this._yawCommandVelocity.y = 0;
        this._yawSpeed = this._yawCommandVelocity.length();
        // Гистерезис источника: у порога скорость шумит, target не должен каждый кадр
        // прыгать между live-направлением и сохранённым углом.
        const yawEnterSpeed = Math.max(0.01, idleSpeed * 0.25);
        const yawExitSpeed = yawEnterSpeed * 0.6;
        const yawActive = this._yawSource === "velocity"
            ? this._yawSpeed > yawExitSpeed
            : this._yawSpeed > yawEnterSpeed;
        this._yawSource = yawActive ? "velocity" : "none";

        if (this._yawSource !== "none") {
            this._yawTarget = Math.atan2(this._yawCommandVelocity.x, this._yawCommandVelocity.z);
        }

        let deltaYaw = this._yawTarget - this.yaw;
        while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
        while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;

        // Разворот около 180°: знак wrap-остатка шумит и может каждый кадр менять сторону
        // поворота, из-за чего yaw застревает, а Z-крен щёлкает влево/вправо.
        // Пока остаток внутри reverse-band, сторона разворота удерживается латчем.
        const reverseBand = Math.PI - 0.35;
        if (Math.abs(deltaYaw) >= reverseBand) {
            if (this._yawTurnDir === 0) {
                this._yawTurnDir = deltaYaw >= 0 ? 1 : -1;
            }
            deltaYaw = this._yawTurnDir * Math.abs(deltaYaw);
        } else {
            this._yawTurnDir = 0;
        }

        let bankDeltaYaw = deltaYaw;
        let bankSpeed = this._yawSpeed;
        if (turnIntentVelocity !== headingVelocity) {
            this._bankCommandVelocity.copy(turnIntentVelocity);
            this._bankCommandVelocity.y = 0;
            bankSpeed = this._bankCommandVelocity.length();
            this._bankSourceActive = this._bankSourceActive
                ? bankSpeed > yawExitSpeed
                : bankSpeed > yawEnterSpeed;

            if (this._bankSourceActive) {
                const bankTarget = Math.atan2(this._bankCommandVelocity.x, this._bankCommandVelocity.z);
                bankDeltaYaw = bankTarget - this.yaw;
                while (bankDeltaYaw > Math.PI) bankDeltaYaw -= Math.PI * 2;
                while (bankDeltaYaw < -Math.PI) bankDeltaYaw += Math.PI * 2;

                if (Math.abs(bankDeltaYaw) >= reverseBand) {
                    if (this._bankTurnDir === 0) {
                        this._bankTurnDir = bankDeltaYaw >= 0 ? 1 : -1;
                    }
                    bankDeltaYaw = this._bankTurnDir * Math.abs(bankDeltaYaw);
                } else {
                    this._bankTurnDir = 0;
                }
            } else {
                bankDeltaYaw = 0;
                this._bankTurnDir = 0;
            }
        } else {
            this._bankSourceActive = this._yawSource === "velocity";
            this._bankTurnDir = this._yawTurnDir;
        }

        const absYaw = Math.abs(deltaYaw);
        const turnT = evalCurve(conf.animation.y_curve, heroMotionRangeT(absYaw, conf.animation.y_angle_range));
        const turnSpeed = conf.animation.y_speed_range.min
            + (conf.animation.y_speed_range.max - conf.animation.y_speed_range.min) * turnT;
        // Yaw читает выбранный heading-сигнал даже на старте; Bank activation гасит
        // только видимый Z-roll, чтобы модель не выглядела приклеенной к земле.
        const maxStep = Math.max(0.0001, turnSpeed) * safeDelta * yawK;
        const yawStep = Math.max(-maxStep, Math.min(maxStep, deltaYaw));
        this.yaw += yawStep;
        this.yawRate = yawStep / safeDelta;
        this._yawAngle = deltaYaw;
        this._yawStepFinal = yawStep;

        this._bankAngle = bankDeltaYaw;
        const absBankYaw = Math.abs(bankDeltaYaw);
        const turnRollT = evalCurve(conf.animation.z_turn_curve, heroMotionRangeT(absBankYaw, conf.animation.z_turn_angle_range));
        this._bankTargetRaw = !this._bankSourceActive || absBankYaw <= 0.0001
            ? 0
            : -Math.sign(bankDeltaYaw) * conf.animation.z_turn_roll * turnRollT * poseK;
        const bankTarget = this._bankTargetRaw * this._yzMotionK;
        const bankBlend = 1 - Math.exp(-safeDelta / conf.animation.z_turn_t);
        this._turnBank += (bankTarget - this._turnBank) * bankBlend;
        this._updateRollHold({
            conf,
            delta: safeDelta,
            bankTarget,
            horizontalSpeed: bankSpeed,
            inputX: Math.max(-1, Math.min(1, inputDir.x)),
            idleSpeed,
        });
    }

    private _updateRollHold({
        conf,
        delta,
        bankTarget,
        horizontalSpeed,
        inputX,
        idleSpeed,
    }: {
        conf: HeroMotionConfig;
        delta: number;
        bankTarget: number;
        horizontalSpeed: number;
        inputX: number;
        idleSpeed: number;
    }) {
        const horizontalPose = conf.animation.horizontal_pose;
        const holdEnabled = horizontalPose.z_roll_hold !== false;
        const holdMin = Math.max(0, horizontalPose.z_roll_hold_min);
        const holdIntent = holdEnabled
            && horizontalSpeed > Math.max(0.0001, idleSpeed)
            && Math.abs(inputX) > 0.0001
            ? Math.sign(inputX)
            : 0;

        if (!holdEnabled) {
            this._resetRollHold();
        } else if (holdIntent === 0) {
            this._beginRollReleaseIfNeeded(holdMin);
            this._releaseRollHoldPeak(delta, horizontalPose.z_roll_release_t);
            this._rollHoldSign = 0;
            this._rollHoldSessionActive = false;
            this._rollHoldCaptureBlockSign = 0;
        } else {
            if (!this._rollHoldSessionActive || this._rollHoldSign !== holdIntent) {
                const sideChanged = this._rollHoldSessionActive
                    && this._rollHoldSign !== 0
                    && this._rollHoldSign !== holdIntent;
                const resumesRelease = !this._rollHoldSessionActive && this._rollReleaseActive;
                const blockedSign = Math.sign(this._rollHoldPeak || this.bank || this._turnBank);
                const hadHeldRoll = this._rollHoldApplied
                    || Math.abs(this._rollHoldPeak) >= holdMin
                    || Math.abs(this.bank - this._turnBank) > 0.0001;
                if ((sideChanged || resumesRelease) && hadHeldRoll) {
                    this._turnBank = this.bank;
                }
                this._rollHoldSessionActive = true;
                this._rollHoldPeak = 0;
                this._rollReleaseActive = false;
                this._rollHoldCaptureBlockSign = sideChanged ? blockedSign : 0;
            }
            this._rollHoldSign = holdIntent;

            const bankTargetSign = Math.sign(bankTarget);
            const heldPeakSign = Math.sign(this._rollHoldPeak);
            if (bankTargetSign !== 0 && heldPeakSign !== 0 && bankTargetSign !== heldPeakSign) {
                // Поворот камерой сменил сторону live-крена: peak прежней стороны
                // не должен через ноль возвращать модель в старый правый/левый угол.
                this._rollHoldPeak = 0;
            }
            if (bankTargetSign !== 0 && bankTargetSign !== this._rollHoldCaptureBlockSign) {
                this._rollHoldCaptureBlockSign = 0;
            }
            const canCapturePeak = bankTargetSign !== 0
                && bankTargetSign !== this._rollHoldCaptureBlockSign
                && Math.sign(this._turnBank) === bankTargetSign;
            if (
                canCapturePeak
                && Math.abs(this._turnBank) >= holdMin
                && Math.abs(this._turnBank) > Math.abs(this._rollHoldPeak)
            ) {
                this._rollHoldPeak = this._turnBank;
            }
        }

        let targetBank = this._clampBank(this._turnBank);
        let holdApplied = false;
        if (holdEnabled && holdIntent !== 0 && Math.abs(this._rollHoldPeak) >= holdMin) {
            const turnSign = Math.sign(this._turnBank);
            const peakSign = Math.sign(this._rollHoldPeak);
            const sameSide = turnSign === 0 || turnSign === peakSign;
            if (
                sameSide
                && Math.abs(this._turnBank) < Math.abs(this._rollHoldPeak)
            ) {
                targetBank = this._rollHoldPeak;
                holdApplied = true;
            }
        }

        if (holdApplied) {
            this.bank = targetBank;
            this._turnBank = targetBank;
            this._rollReleaseActive = false;
        } else if (this._rollReleaseActive) {
            const blend = 1 - Math.exp(-delta / Math.max(0.001, horizontalPose.z_roll_release_t));
            this.bank += (targetBank - this.bank) * blend;
            if (Math.abs(this.bank - targetBank) <= 0.0001) {
                this.bank = targetBank;
                this._rollReleaseActive = false;
            }
        } else {
            this.bank = targetBank;
        }

        this._rollHoldApplied = holdApplied;
    }

    private _updateVertical({
        conf,
        delta,
        verticalSignal,
        phi,
        landHeight,
    }: HeroProceduralPoseUpdateArgs) {
        const pose = conf.animation.vertical_pose;
        const safeDelta = Math.max(0.0001, delta);
        const poseK = this._poseK;
        const speedT = heroMotionRangeT(Math.abs(verticalSignal), pose.x_speed_range);
        const v01 = evalCurve(pose.x_curve, speedT);
        let target = 0;
        let groundFactor = 1;

        if (pose.enabled && v01 > 0.0001) {
            target = verticalSignal > 0
                ? pose.x_up * v01
                : pose.x_down * v01;

            if (verticalSignal < 0) {
                const groundH = Math.max(
                    landHeight + 0.0001,
                    conf.landing.height_range.max,
                );
                groundFactor = this._smooth01((Math.max(0, Number(phi) || 0) - landHeight) / (groundH - landHeight));
                target *= groundFactor;
            }
            target *= poseK;
        }

        this._pitchTarget = target;

        const targetAbs = Math.abs(target);
        const currentAbs = Math.abs(this._verticalPitch);
        const signFlip = target !== 0
            && this._verticalPitch !== 0
            && Math.sign(target) !== Math.sign(this._verticalPitch);
        const entering = targetAbs > currentAbs && !signFlip;
        const responseTime = entering ? pose.x_in : pose.x_out;
        const blend = 1 - Math.exp(-safeDelta / Math.max(0.001, responseTime));
        this._verticalPitch += (this._pitchTarget - this._verticalPitch) * blend;
        if (Math.abs(this._verticalPitch) < 0.000001 && Math.abs(this._pitchTarget) < 0.000001) {
            this._verticalPitch = 0;
        }

        this._pitchGroundFactor = groundFactor;
        this._frame.pitchK = v01 * poseK;
    }

    private _updateForward({ conf, delta, forwardVelocity }: HeroProceduralPoseUpdateArgs) {
        const pose = conf.animation.forward_pose;
        const headingX = Math.sin(this.yaw);
        const headingZ = Math.cos(this.yaw);
        this._forwardSpeed = Math.max(
            0,
            forwardVelocity.x * headingX + forwardVelocity.z * headingZ,
        );
        const speedK = pose.enabled
            ? evalCurve(pose.curve, this._smoothstepRange(
                pose.speed_range.min,
                pose.speed_range.max,
                this._forwardSpeed,
            ))
            : 0;
        const responseT = speedK > this._forwardK ? pose.in_t : pose.out_t;
        const blend = 1 - Math.exp(-Math.max(0.0001, delta) / Math.max(0.001, responseT));
        this._forwardK += (speedK - this._forwardK) * blend;
        if (this._forwardK < 0.0001 && speedK <= 0.0001) this._forwardK = 0;

        const visualK = this._forwardK * this._poseK;
        this._forwardOffset = pose.forward_offset * visualK;
        this._forwardPitch = pose.pitch * visualK;
    }

    private _getMotionPoseK(alignHeight: unknown, phi: number, landHeight: number) {
        const poseH = Math.max(
            landHeight + 0.001,
            Number(alignHeight) || landHeight + 0.001,
        );
        return this._smooth01((Math.max(0, Number(phi) || 0) - landHeight) / (poseH - landHeight));
    }

    private _beginRollReleaseIfNeeded(holdMin: number) {
        if (this._rollHoldApplied || Math.abs(this._rollHoldPeak) >= holdMin) {
            this._rollReleaseActive = true;
        }
    }

    private _releaseRollHoldPeak(delta: number, releaseT: number) {
        const blend = 1 - Math.exp(-delta / Math.max(0.001, releaseT));
        this._rollHoldPeak += (0 - this._rollHoldPeak) * blend;
        if (Math.abs(this._rollHoldPeak) <= 0.0001) {
            this._rollHoldPeak = 0;
        }
    }

    private _resetRollHold() {
        this._rollHoldPeak = 0;
        this._rollHoldSign = 0;
        this._rollHoldSessionActive = false;
        this._rollHoldApplied = false;
        this._rollReleaseActive = false;
        this._rollHoldCaptureBlockSign = 0;
    }

    private _syncFrame() {
        this._frame.yaw = this.yaw;
        this._frame.yawRate = this.yawRate;
        this._frame.yawAngle = this._yawAngle;
        this._frame.bankAngle = this._bankAngle;
        this._frame.yawSpeed = this._yawSource === "velocity" ? this._yawSpeed : 0;
        this._frame.yawSource = this._yawSource;
        this._frame.yawK = this._yawK;
        this._frame.bank = this.bank;
        this._frame.turnBank = this._turnBank;
        this._frame.rollHoldNow = this._rollHoldPeak;
        this._frame.rollHoldRawX = this._rollHoldSign;
        this._frame.rollHoldSign = this._rollHoldSign;
        this._frame.rollHoldOn = this._rollHoldApplied ? 1 : 0;
        this.pitch = this._verticalPitch + this._forwardPitch;
        this._frame.pitch = this.pitch;
        this._frame.verticalPitch = this._verticalPitch;
        this._frame.pitchTarget = this._pitchTarget;
        this._frame.pitchGroundK = this._pitchGroundFactor;
        this._frame.poseK = this._poseK;
        this._frame.yzSpeedK = this._yzSpeedK;
        this._frame.yzHeightK = this._yzHeightK;
        this._frame.yzTakeoffK = this._yzTakeoffK;
        this._frame.yzMotionK = this._yzMotionK;
        this._frame.yawAngleRaw = this._yawAngle;
        this._frame.yawStepFinal = this._yawStepFinal;
        this._frame.zRollRaw = this._bankTargetRaw;
        this._frame.zRollFinal = this.bank;
        this._frame.forwardSpeed = this._forwardSpeed;
        this._frame.forwardK = this._forwardK;
        this._frame.forwardOffset = this._forwardOffset;
        this._frame.forwardPitch = this._forwardPitch;
        return this._frame;
    }

    private _smooth01(value: number) {
        const t = clamp01(value);
        return t * t * (3 - 2 * t);
    }

    private _clampBank(bank: number) {
        return Math.max(-1.2, Math.min(1.2, bank));
    }
}
