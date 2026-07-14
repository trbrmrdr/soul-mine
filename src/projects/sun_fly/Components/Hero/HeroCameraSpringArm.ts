import { MathUtils, Vector2, Vector3 } from "three";

import { options } from "../../options";
import { smoothDampVector3 } from "../../Physics/DampedVector3";
import { HeroCameraCollisionSolver } from "./HeroCameraCollision";
import { HeroCameraConfig } from "./HeroCameraConfig";

// SpringArm — "штанга" операторского подвеса: внутренний orbit anchor
// (yaw/pitch/radius), сглаживание ручного ввода (zoom wheel/pinch, orbit
// yaw/pitch) и camera lag (final camera flow через smoothDamp). Anchor —
// runtime-состояние пользовательской орбиты. PULL_IN хранит временную длину
// collision arm отдельно и никогда не пишет её сюда; только Legacy adopt может
// принять safe orientation.

export type HeroCameraSpringArmConst = {
    pitchMin: number;
    pitchMax: number;
};

// Хост-хуки координатора: input-guard, сброс drag при pinch и refresh
// GUI-папки Follow после wheel/pinch-изменения радиуса.
export type HeroCameraSpringArmHost = {
    canUseInput: () => boolean;
    cancelDrag: () => void;
    onZoomRadiusApplied: () => void;
};

// Подмножество collisionDiag, куда camera lag пишет свои мониторы.
type HeroCameraFinalFlowDiag = {
    final_v: number;
    target_step: number;
    final_dist: number;
};

export class HeroCameraSpringArm {
    readonly zoomInputDebug = {
        radius_target: 0,
        radius_anchor: 0,
        wheel_step: 0,
        pinch_step: 0,
        touch_device: 0,
    };
    readonly orbitInputDebug = {
        yaw_target: 0,
        yaw_anchor: 0,
        yaw_error: 0,
        pitch_target: 0,
        pitch_anchor: 0,
        pitch_error: 0,
    };
    // Скорость final camera flow: координатор обнуляет её вертикаль при
    // выходе из collision constraint (см. HeroCamera.ru.md, Damping).
    readonly finalCameraVelocity = new Vector3();

    private readonly _tmpOrbitRead = new Vector3();
    private readonly _lastFinalCameraTarget = new Vector3();
    private _hasLastFinalCameraTarget = false;
    private _orbitAnchorRadius = 0;
    private _orbitAnchorYaw = 0;
    private _orbitAnchorPitch = 0;
    private _zoomAnchorRadiusTarget: number | null = null;
    private _pinchZoomActive = false;
    private _pinchZoomStartDistance = 0;
    private _pinchZoomStartRadius = 0;
    private readonly _pinchPointers = new Map<number, Vector2>();
    private _touchPinchEnabled = true;
    private _hasOrbitAnchor = false;
    private _isWheelBound = false;

    constructor(
        private readonly conf: HeroCameraConfig,
        private readonly confConst: HeroCameraSpringArmConst,
        private readonly _collisionSolver: HeroCameraCollisionSolver,
        private readonly _finalFlowDiag: HeroCameraFinalFlowDiag,
        private readonly _host: HeroCameraSpringArmHost,
    ) {}

    get anchorRadius() {
        return this._orbitAnchorRadius;
    }

    get anchorYaw() {
        return this._orbitAnchorYaw;
    }

    get anchorPitch() {
        return this._orbitAnchorPitch;
    }

    // Collision/adopt меняет runtime anchor, а не пользовательский conf.
    // Conf синхронизируется с anchor только перед явным ручным вводом камеры.
    syncAnchorFromConfig() {
        this._orbitAnchorRadius = this._clampRadiusValue(this.conf.radius);
        this._orbitAnchorYaw = this.conf.param.yaw;
        this._orbitAnchorPitch = MathUtils.clamp(
            this.conf.param.pitch,
            this.confConst.pitchMin,
            this.confConst.pitchMax,
        );
        this._zoomAnchorRadiusTarget = null;
        this._hasOrbitAnchor = true;
    }

    ensureAnchor() {
        if (!this._hasOrbitAnchor) {
            this.syncAnchorFromConfig();
        }
    }

    syncConfigFromAnchor() {
        this.ensureAnchor();
        this.conf.radius = this._orbitAnchorRadius;
        this.conf.param.yaw = this._orbitAnchorYaw;
        this.conf.param.pitch = this._orbitAnchorPitch;
    }

    // Orientation-only: берёт yaw/pitch из позиции, НО НЕ трогает радиус.
    // Радиус штанги принадлежит пользователю/zoom; collision/adopt/drag-sync
    // не записывают временный PULL_IN radius. Лерп по хорде сферы давал ложное
    // укорочение и запекал его в anchor.
    setAnchorOrientationFromPosition(focus: Vector3, cameraPos: Vector3) {
        const toCamera = this._tmpOrbitRead.copy(cameraPos).sub(focus);
        const radius = this._clampRadiusValue(toCamera.length());
        if (radius <= 0.000001) {
            return;
        }

        // Радиус (и anchor целиком) инициализируется от конфига ДО записи
        // ориентации, иначе syncAnchorFromConfig затёр бы yaw/pitch.
        this.ensureAnchor();
        const horizontal = Math.hypot(toCamera.x, toCamera.z);
        this._orbitAnchorYaw = Math.atan2(toCamera.z, toCamera.x);
        this._orbitAnchorPitch = MathUtils.clamp(
            Math.atan2(toCamera.y, Math.max(0.000001, horizontal)),
            this.confConst.pitchMin,
            this.confConst.pitchMax,
        );
    }

    calcAnchorCameraPos(focus: Vector3, out: Vector3) {
        this.ensureAnchor();
        const radius = this._clampRadiusValue(this._orbitAnchorRadius);
        return this._collisionSolver.calcOrbitCameraPos(
            focus,
            this._orbitAnchorPitch,
            this._orbitAnchorYaw,
            radius,
            out,
        );
    }

    updateOrbitInputSmoothing(delta: number, allowSmoothing = true) {
        this.ensureAnchor();
        if (!allowSmoothing) {
            this._orbitAnchorYaw = this.conf.param.yaw;
            this._orbitAnchorPitch = MathUtils.clamp(
                this.conf.param.pitch,
                this.confConst.pitchMin,
                this.confConst.pitchMax,
            );
            this._updateOrbitInputDebug();
            return;
        }
        if (!this.isOrbitInputSmoothingActive()) {
            this._updateOrbitInputDebug();
            return;
        }

        this._orbitAnchorYaw = this._smoothAngle(
            this._orbitAnchorYaw,
            this.conf.param.yaw,
            Math.max(0, delta),
            this.conf.orbit_input.yaw_t,
            this.conf.orbit_input.yaw_max_speed,
        );
        this._orbitAnchorPitch = this._smoothScalar(
            this._orbitAnchorPitch,
            MathUtils.clamp(this.conf.param.pitch, this.confConst.pitchMin, this.confConst.pitchMax),
            Math.max(0, delta),
            this.conf.orbit_input.pitch_t,
            this.conf.orbit_input.pitch_max_speed,
        );
        this._updateOrbitInputDebug();
    }

    isOrbitInputSmoothingActive() {
        if (!this.conf.orbit_input.enable) {
            return false;
        }

        const touchDevice = this._isTouchDevice();
        const mode = this.conf.orbit_input.mode;
        if (mode === "TOUCH_ONLY") return touchDevice;
        if (mode === "DESKTOP_ONLY") return !touchDevice;
        return true;
    }

    private _isTouchDevice() {
        if (typeof navigator !== "undefined" && Number(navigator.maxTouchPoints) > 0) {
            return true;
        }
        if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
            return window.matchMedia("(pointer: coarse)").matches;
        }
        return false;
    }

    private _updateOrbitInputDebug() {
        this.orbitInputDebug.yaw_target = this.conf.param.yaw;
        this.orbitInputDebug.yaw_anchor = this._orbitAnchorYaw;
        this.orbitInputDebug.yaw_error = this._angleDiff(this.conf.param.yaw, this._orbitAnchorYaw);
        this.orbitInputDebug.pitch_target = this.conf.param.pitch;
        this.orbitInputDebug.pitch_anchor = this._orbitAnchorPitch;
        this.orbitInputDebug.pitch_error = this.conf.param.pitch - this._orbitAnchorPitch;
    }

    private _smoothAngle(current: number, target: number, delta: number, followTime: number, maxSpeed: number) {
        const diff = this._angleDiff(target, current);
        return current + this._smoothDelta(diff, delta, followTime, maxSpeed);
    }

    private _angleDiff(target: number, current: number) {
        let diff = target - current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        return diff;
    }

    private _smoothScalar(current: number, target: number, delta: number, followTime: number, maxSpeed: number) {
        return current + this._smoothDelta(target - current, delta, followTime, maxSpeed);
    }

    private _smoothDelta(diff: number, delta: number, followTime: number, maxSpeed: number) {
        if (Math.abs(diff) <= 0.000001) {
            return 0;
        }

        const safeDelta = Math.max(0, delta);
        const t = Math.max(0, this._readNumber(followTime, 0));
        let step = t <= 0.000001
            ? diff
            : diff * (1 - Math.exp(-safeDelta / Math.max(0.001, t)));
        const speed = Math.max(0, this._readNumber(maxSpeed, 0));
        if (speed > 0 && safeDelta > 0) {
            const maxStep = speed * safeDelta;
            step = MathUtils.clamp(step, -maxStep, maxStep);
        }
        return step;
    }

    // Zoom: wheel/pinch меняют target радиуса, фактический anchor мягко
    // догоняет его через zoom_t.
    updateZoomRadius(delta: number, allowSmoothing = true) {
        this.ensureAnchor();
        if (!allowSmoothing) {
            this._orbitAnchorRadius = this._clampRadiusValue(
                this._zoomAnchorRadiusTarget ?? this.conf.radius,
            );
            this._zoomAnchorRadiusTarget = null;
            this._updateZoomInputDebug();
            return;
        }
        this._updateZoomInputDebug();
        if (this._zoomAnchorRadiusTarget == null) {
            return;
        }

        const targetRadius = this._clampRadiusValue(this._zoomAnchorRadiusTarget);
        const zoomTime = Math.max(0, this._readNumber(this.conf.zoom_t, 0));
        if (zoomTime <= 0.000001) {
            this._orbitAnchorRadius = targetRadius;
            this._zoomAnchorRadiusTarget = null;
            return;
        }

        const blend = 1 - Math.exp(-Math.max(0, delta) / Math.max(0.001, zoomTime));
        this._orbitAnchorRadius += (targetRadius - this._orbitAnchorRadius) * MathUtils.clamp(blend, 0, 1);
        if (Math.abs(targetRadius - this._orbitAnchorRadius) <= 0.0001) {
            this._orbitAnchorRadius = targetRadius;
            this._zoomAnchorRadiusTarget = null;
        }
        this._updateZoomInputDebug();
    }

    private _setZoomRadiusTarget(radius: number) {
        this.ensureAnchor();
        const target = Math.min(this._getRadiusMax(), Math.max(this._getRadiusMin(), radius));
        this.conf.radius = target;
        this._zoomAnchorRadiusTarget = target;
        this._updateZoomInputDebug();
        this._host.onZoomRadiusApplied();
    }

    private _getZoomRadiusTarget() {
        return this._zoomAnchorRadiusTarget ?? this.conf.radius;
    }

    private _updateZoomInputDebug() {
        this.zoomInputDebug.radius_target = this._getZoomRadiusTarget();
        this.zoomInputDebug.radius_anchor = this._orbitAnchorRadius;
        this.zoomInputDebug.touch_device = this._isTouchDevice() ? 1 : 0;
    }

    bindInput() {
        if (this._isWheelBound) return;
        this._isWheelBound = true;
        window.addEventListener("wheel", this._onWheelCamera, { passive: false });
        window.addEventListener("pointerdown", this._onPointerDownCamera, true);
        window.addEventListener("pointermove", this._onPointerMoveCamera, true);
        window.addEventListener("pointerup", this._onPointerEndCamera, true);
        window.addEventListener("pointercancel", this._onPointerEndCamera, true);
        window.addEventListener("blur", this._resetPinchInput);
        window.addEventListener("pagehide", this._resetPinchInput);
        document.addEventListener("visibilitychange", this._onInputVisibilityChange);
    }

    setTouchPinchEnabled(enabled: boolean) {
        const next = enabled === true;
        if (this._touchPinchEnabled === next) return;
        this._touchPinchEnabled = next;
        if (!next) this._resetPinchInput();
    }

    unbindInput() {
        if (!this._isWheelBound) return;
        this._isWheelBound = false;
        window.removeEventListener("wheel", this._onWheelCamera);
        window.removeEventListener("pointerdown", this._onPointerDownCamera, true);
        window.removeEventListener("pointermove", this._onPointerMoveCamera, true);
        window.removeEventListener("pointerup", this._onPointerEndCamera, true);
        window.removeEventListener("pointercancel", this._onPointerEndCamera, true);
        window.removeEventListener("blur", this._resetPinchInput);
        window.removeEventListener("pagehide", this._resetPinchInput);
        document.removeEventListener("visibilitychange", this._onInputVisibilityChange);
        this._resetPinchInput();
    }

    private readonly _onWheelCamera = (event: WheelEvent) => {
        if (!this._host.canUseInput()) return;
        if (options.isGuiTarget(event.target)) return;

        // Во время движения герой удерживает Shift, и часть браузеров
        // перекидывает wheel из deltaY в deltaX. Берём доминирующую ось,
        // чтобы zoom камеры продолжал работать в движении.
        const rawDelta = Math.abs(event.deltaY) >= Math.abs(event.deltaX)
            ? event.deltaY
            : event.deltaX;
        const rawPixelDelta = rawDelta * this._getWheelDeltaPixelScale(event);
        const wheelStep = MathUtils.clamp(rawPixelDelta / 100, -1, 1);
        if (Math.abs(wheelStep) <= 0.000001) return;

        this.ensureAnchor();
        const next = this._getZoomRadiusTarget() + wheelStep * Math.max(0, this.conf.zoom_input.sensitivity);
        this.zoomInputDebug.wheel_step = Number(wheelStep.toFixed(4));
        this.zoomInputDebug.pinch_step = 0;
        this._setZoomRadiusTarget(next);
        event.preventDefault();
    };

    private readonly _onPointerDownCamera = (event: PointerEvent) => {
        if (!this._touchPinchEnabled) return;
        if (!this._host.canUseInput()) return;
        if (event.pointerType !== "touch") return;
        if (options.isGuiTarget(event.target)) return;
        if (!this._pinchPointers.has(event.pointerId) && this._pinchPointers.size >= 2) return;

        this._pinchPointers.set(event.pointerId, new Vector2(event.clientX, event.clientY));
        if (this._pinchPointers.size < 2) return;

        const distance = this._getPointerDistance();
        if (distance <= 1) return;
        this._beginPinchZoom(distance);
        this._consumePointerZoomEvent(event);
    };

    private readonly _onPointerMoveCamera = (event: PointerEvent) => {
        if (!this._touchPinchEnabled) return;
        if (!this._host.canUseInput()) return;
        const point = this._pinchPointers.get(event.pointerId);
        if (!point) return;
        point.set(event.clientX, event.clientY);
        if (this._pinchPointers.size < 2) return;

        const distance = this._getPointerDistance();
        if (distance <= 1) return;
        if (!this._pinchZoomActive) {
            this._beginPinchZoom(distance);
        }

        const ratio = distance / Math.max(1, this._pinchZoomStartDistance);
        const pinchStep = -Math.log(Math.max(0.001, ratio));
        const next = this._pinchZoomStartRadius
            + pinchStep
            * Math.max(0, this.conf.zoom_input.sensitivity)
            * Math.max(0, this.conf.zoom_input.pinch_k);
        this.zoomInputDebug.wheel_step = 0;
        this.zoomInputDebug.pinch_step = Number(pinchStep.toFixed(4));
        this._setZoomRadiusTarget(next);
        this._consumePointerZoomEvent(event);
    };

    private readonly _onPointerEndCamera = (event: PointerEvent) => {
        if (!this._pinchPointers.delete(event.pointerId)) return;
        if (this._pinchPointers.size < 2) this._endPinchZoom();
    };

    private readonly _onInputVisibilityChange = () => {
        if (document.hidden) this._resetPinchInput();
    };

    private readonly _resetPinchInput = () => {
        this._pinchPointers.clear();
        this._endPinchZoom();
    };

    private _beginPinchZoom(distance: number) {
        this.ensureAnchor();
        this._pinchZoomActive = true;
        this._pinchZoomStartDistance = distance;
        this._pinchZoomStartRadius = this._getZoomRadiusTarget();
        this._host.cancelDrag();
        this.zoomInputDebug.pinch_step = 0;
    }

    private _endPinchZoom() {
        this._pinchZoomActive = false;
        this._pinchZoomStartDistance = 0;
        this._pinchZoomStartRadius = 0;
    }

    private _getPointerDistance() {
        const points = Array.from(this._pinchPointers.values());
        const a = points[0];
        const b = points[1];
        if (!a || !b) return 0;
        return a.distanceTo(b);
    }

    private _consumePointerZoomEvent(event: PointerEvent) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
    }

    private _getWheelDeltaPixelScale(event: WheelEvent) {
        if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return 16;
        if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
            return typeof window !== "undefined" ? Math.max(1, window.innerHeight) : 800;
        }
        return 1;
    }

    // Camera lag свободного spring arm через smoothDamp. В PULL_IN collision
    // применяется после этого метода; Legacy может передавать сюда safe target.
    // maxLag > 0 ограничивает отставание от цели (Unreal max lag distance).
    applyFinalCameraFlow(posPhys: Vector3 | null, target: Vector3, followTime: number, delta: number, maxLag = 0): Vector3 {
        if (!posPhys) {
            const created = target.clone();
            this.finalCameraVelocity.set(0, 0, 0);
            this._lastFinalCameraTarget.copy(target);
            this._hasLastFinalCameraTarget = true;
            this._updateFinalCameraFlowDebug(created, target, 0);
            return created;
        }

        const targetStep = this._hasLastFinalCameraTarget
            ? target.distanceTo(this._lastFinalCameraTarget)
            : 0;
        if (followTime <= 0.000001) {
            posPhys.copy(target);
            this.finalCameraVelocity.set(0, 0, 0);
            this._lastFinalCameraTarget.copy(target);
            this._hasLastFinalCameraTarget = true;
            this._updateFinalCameraFlowDebug(posPhys, target, targetStep);
            return posPhys;
        }

        smoothDampVector3(posPhys, target, this.finalCameraVelocity, followTime, delta, Infinity, true);
        if (maxLag > 0.000001) {
            const lagDist = posPhys.distanceTo(target);
            if (lagDist > maxLag) {
                posPhys.lerp(target, 1 - maxLag / lagDist);
            }
        }
        this._settleFinalCameraFlow(posPhys, target, targetStep);
        this._lastFinalCameraTarget.copy(target);
        this._hasLastFinalCameraTarget = true;
        this._updateFinalCameraFlowDebug(posPhys, target, targetStep);
        return posPhys;
    }

    // Spawn/profile load is a coordinate-space change, not camera motion.
    // Reset the damp state so the next frame cannot inherit velocity or a
    // previous target from the old hero position.
    snapFinalCameraFlow(target: Vector3) {
        this.finalCameraVelocity.set(0, 0, 0);
        this._lastFinalCameraTarget.copy(target);
        this._hasLastFinalCameraTarget = true;
        this._updateFinalCameraFlowDebug(target, target, 0);
    }

    private _settleFinalCameraFlow(posPhys: Vector3, target: Vector3, targetStep: number) {
        const finalDist = posPhys.distanceTo(target);
        const finalVelocity = this.finalCameraVelocity.length();
        const targetStable = targetStep <= 0.0006;
        const almostAtTarget = finalDist <= 0.0015;
        const lowVelocity = finalVelocity <= 0.035;

        if (targetStable && almostAtTarget && lowVelocity) {
            posPhys.copy(target);
            this.finalCameraVelocity.set(0, 0, 0);
        }
    }

    private _updateFinalCameraFlowDebug(posPhys: Vector3, target: Vector3, targetStep: number) {
        this._finalFlowDiag.final_v = this._roundDiag(this.finalCameraVelocity.length());
        this._finalFlowDiag.target_step = this._roundDiag(targetStep);
        this._finalFlowDiag.final_dist = this._roundDiag(posPhys.distanceTo(target));
    }

    private _roundDiag(value: number) {
        return Number(value.toFixed(4));
    }

    private _readNumber(value: unknown, fallback: number) {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }

    private _clampRadiusValue(radius: number) {
        return this._collisionSolver.clampRadiusValue(radius);
    }

    private _getRadiusMin() {
        return this._collisionSolver.getRadiusMin();
    }

    private _getRadiusMax() {
        return this._collisionSolver.getRadiusMax();
    }
}
