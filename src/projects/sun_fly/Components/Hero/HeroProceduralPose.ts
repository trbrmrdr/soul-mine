import { Vector3 } from "three";

import { clamp01 } from "../../../../helper/Easing";
import { evalCurve } from "../../../../base/tweakpane/MotionCurve";
import { heroMotionRangeT } from "./HeroMotionConfig";
import { HeroMotionConfig } from "./HeroMotionTypes";

export type HeroProceduralPoseFrame = {
    yaw: number;
    yawRate: number;
    yawAngle: number;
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
    pitchTarget: number;
    pitchK: number;
    pitchGroundK: number;
    poseK: number;
};

type HeroProceduralPoseUpdateArgs = {
    conf: HeroMotionConfig;
    delta: number;
    effectiveMoveVelocity: Vector3;
    inputDir: Vector3;
    idleSpeed: number;
    verticalSignal: number;
    phi: number;
    landHeight: number;
};

export class HeroProceduralPose {
    private readonly _yawCommandVelocity = new Vector3();
    private readonly _frame: HeroProceduralPoseFrame = {
        yaw: 0,
        yawRate: 0,
        yawAngle: 0,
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
        pitchTarget: 0,
        pitchK: 0,
        pitchGroundK: 1,
        poseK: 0,
    };

    yaw = 0;
    yawRate = 0;
    bank = 0;
    pitch = 0;

    private _yawTarget = 0;
    private _yawAngle = 0;
    private _yawSpeed = 0;
    private _yawSource: "disabled" | "velocity" | "none" = "none";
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

    update(args: HeroProceduralPoseUpdateArgs) {
        this._poseK = this._getMotionPoseK(args.conf, args.phi, args.landHeight);
        this._yawK = this._getMotionYawK(args.conf, args.phi, args.landHeight);
        this._updateHorizontal(args);
        this._updateVertical(args);
        return this._syncFrame();
    }

    private _updateHorizontal({
        conf,
        delta,
        effectiveMoveVelocity,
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
            this._yawSpeed = 0;
            this._yawSource = "disabled";
            this._turnBank += (0 - this._turnBank) * bankBlend;
            this._resetRollHold();
            this.bank = this._clampBank(this._turnBank);
            return;
        }

        this._yawCommandVelocity.copy(effectiveMoveVelocity);
        this._yawCommandVelocity.y = 0;
        this._yawSpeed = this._yawCommandVelocity.length();
        const yawSpeedThreshold = Math.max(0.01, idleSpeed * 0.25);
        this._yawSource = this._yawSpeed > yawSpeedThreshold ? "velocity" : "none";

        if (this._yawSource !== "none") {
            this._yawTarget = Math.atan2(this._yawCommandVelocity.x, this._yawCommandVelocity.z);
        }

        let deltaYaw = this._yawTarget - this.yaw;
        while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
        while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;

        const absYaw = Math.abs(deltaYaw);
        const turnT = evalCurve(conf.animation.y_curve, heroMotionRangeT(absYaw, conf.animation.y_angle_range));
        const turnSpeed = conf.animation.y_speed_range.min
            + (conf.animation.y_speed_range.max - conf.animation.y_speed_range.min) * turnT;
        const maxStep = Math.max(0.0001, turnSpeed) * safeDelta * yawK;
        const yawStep = Math.max(-maxStep, Math.min(maxStep, deltaYaw));
        this.yaw += yawStep;
        this.yawRate = yawStep / safeDelta;
        this._yawAngle = deltaYaw;

        const turnRollT = evalCurve(conf.animation.z_turn_curve, heroMotionRangeT(absYaw, conf.animation.z_turn_angle_range));
        const bankTarget = this._yawSource === "none" || absYaw <= 0.0001
            ? 0
            : -Math.sign(deltaYaw) * conf.animation.z_turn_roll * turnRollT * poseK;
        const bankBlend = 1 - Math.exp(-safeDelta / conf.animation.z_turn_t);
        this._turnBank += (bankTarget - this._turnBank) * bankBlend;
        this._updateRollHold({
            conf,
            delta: safeDelta,
            bankTarget,
            horizontalSpeed: this._yawSpeed,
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
                const groundH = Math.max(landHeight + 0.0001, pose.x_ground_h);
                groundFactor = this._smooth01((Math.max(0, Number(phi) || 0) - landHeight) / (groundH - landHeight));
                target *= groundFactor;
            }
            target *= poseK;
        }

        this._pitchTarget = target;

        const targetAbs = Math.abs(target);
        const currentAbs = Math.abs(this.pitch);
        const signFlip = target !== 0
            && this.pitch !== 0
            && Math.sign(target) !== Math.sign(this.pitch);
        const entering = targetAbs > currentAbs && !signFlip;
        const responseTime = entering ? pose.x_in : pose.x_out;
        const blend = 1 - Math.exp(-safeDelta / Math.max(0.001, responseTime));
        this.pitch += (this._pitchTarget - this.pitch) * blend;
        if (Math.abs(this.pitch) < 0.000001 && Math.abs(this._pitchTarget) < 0.000001) {
            this.pitch = 0;
        }

        this._pitchGroundFactor = groundFactor;
        this._frame.pitchK = v01 * poseK;
    }

    private _getMotionPoseK(conf: HeroMotionConfig, phi: number, landHeight: number) {
        if (!conf.can_fly) return 1;
        const poseH = Math.max(landHeight + 0.001, Number(conf.surface?.align_h) || landHeight + 0.001);
        return this._smooth01((Math.max(0, Number(phi) || 0) - landHeight) / (poseH - landHeight));
    }

    private _getMotionYawK(conf: HeroMotionConfig, phi: number, landHeight: number) {
        if (!conf.can_fly) return 1;
        return Math.max(0, Number(phi) || 0) >= landHeight ? 1 : 0;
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
        this._frame.yawSpeed = this._yawSource === "velocity" ? this._yawSpeed : 0;
        this._frame.yawSource = this._yawSource;
        this._frame.yawK = this._yawK;
        this._frame.bank = this.bank;
        this._frame.turnBank = this._turnBank;
        this._frame.rollHoldNow = this._rollHoldPeak;
        this._frame.rollHoldRawX = this._rollHoldSign;
        this._frame.rollHoldSign = this._rollHoldSign;
        this._frame.rollHoldOn = this._rollHoldApplied ? 1 : 0;
        this._frame.pitch = this.pitch;
        this._frame.pitchTarget = this._pitchTarget;
        this._frame.pitchGroundK = this._pitchGroundFactor;
        this._frame.poseK = this._poseK;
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
