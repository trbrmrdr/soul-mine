import {
    ArrowHelper,
    BufferGeometry,
    Camera,
    Group,
    Line,
    LineBasicMaterial,
    MathUtils,
    Mesh,
    MeshBasicMaterial,
    SphereGeometry,
    Vector3,
} from "three";

import type { MorphMesh } from "../../Components/MorphMesh/MorphMesh";
import { cloneCurve, curveFromUnknown, CURVE_PRESETS, evalCurve, type CurvePresetName } from "../../../../base/tweakpane/MotionCurve";
import type { SkyBoxMotionSource } from "../../Components/SkyBox";
import { SKY_BOX_LAB_DEBUG_COLORS } from "./SkyBoxLabDebugColors";

type NumberInterval = {
    min: number;
    max: number;
};

export type SkyBoxLabProbeConfig = {
    auto: boolean;
    worldScroll: boolean;
    speed: number;
    speedRange: NumberInterval;
    accelTime: number;
    decelTime: number;
    turnTimeRange: NumberInterval;
    speedCurve: [number, number, number, number];
    speedCurvePreset: CurvePresetName;
    acceleration: number;
    height: number;
    verticalSpeed: number;
    radius: number;
    showVectors: boolean;
    vectorScale: number;
    autoStrafe: number;
    autoTurnSpeed: number;
};

export type SkyBoxLabProbeState = {
    position: {
        x: number;
        z: number;
    };
};

export function createSkyBoxLabProbeDefaults(): SkyBoxLabProbeConfig {
    return {
        auto: false,
        worldScroll: false,
        speed: 1.2,
        speedRange: { min: 0.18, max: 1.2 },
        accelTime: 1.2,
        decelTime: 0.75,
        turnTimeRange: { min: 0.18, max: 0.95 },
        speedCurve: cloneCurve(CURVE_PRESETS.ease_in_out),
        speedCurvePreset: "ease_in_out",
        acceleration: 10.0,
        height: 0.55,
        verticalSpeed: 0.8,
        radius: 0.18,
        showVectors: true,
        vectorScale: 3.2,
        autoStrafe: 0.0,
        autoTurnSpeed: 0.0,
    };
}

const isEditableTarget = (target: EventTarget | null) => {
    const el = target instanceof HTMLElement ? target : null;
    if (!el) return false;
    if (el.isContentEditable) return true;
    if (el instanceof HTMLTextAreaElement) return true;
    if (el instanceof HTMLSelectElement) return true;
    if (el instanceof HTMLInputElement) {
        const type = (el.type || "text").toLowerCase();
        return !["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"].includes(type);
    }
    return false;
};

export class SkyBoxLabProbe extends Group implements SkyBoxMotionSource {
    readonly config: SkyBoxLabProbeConfig;
    readonly velocity = new Vector3();

    private readonly _keys = new Set<string>();
    private readonly _desiredVelocity = new Vector3();
    private readonly _input = new Vector3();
    private readonly _tmpForward = new Vector3(0, 0, 1);
    private readonly _tmpRight = new Vector3(1, 0, 0);
    private readonly _tmpStep = new Vector3();
    private readonly _targetMoveDirection = new Vector3(0, 0, 1);
    private readonly _moveDirection = new Vector3(0, 0, 1);
    private readonly _skyVelocity = new Vector3();
    private readonly _forward = new Vector3(0, 0, 1);
    private readonly _up = new Vector3(0, 1, 0);
    private readonly _heightLineGeometry = new BufferGeometry();
    private readonly _inputArrow: ArrowHelper;
    private readonly _velocityArrow: ArrowHelper;
    private readonly _skyArrow: ArrowHelper;
    private readonly _inputArrowOrigin = new Vector3(0, 0.20, 0);
    private readonly _velocityArrowOrigin = new Vector3(0, 0.34, 0);
    private readonly _skyArrowOrigin = new Vector3(0, 0.48, 0);
    private readonly _tmpArrowDir = new Vector3();

    private readonly _body: Mesh;
    private readonly _heightLine: Line;
    private _groundY = 0;
    private _speedT = 0;
    private _targetSpeed = 0;
    private _turnTime = 0;
    private _hadMoveInput = false;
    private _decelStartSpeed = 0;
    private _decelStartK = 1;
    readonly posHero = this.position;
    readonly debug = {
        input_x: 0,
        input_z: 0,
        speed_t: 0,
        target_speed: 0,
        turn_t: 0,
        speed: 0,
        sky_speed: 0,
    };

    constructor(config: Partial<SkyBoxLabProbeConfig> = {}, state: Partial<SkyBoxLabProbeState> = {}) {
        super();
        this.config = {
            ...createSkyBoxLabProbeDefaults(),
            ...config,
        };
        this.normalizeConfigInPlace();

        this.name = "skybox_lab_probe";
        this.applyPersistentState(state);

        this._body = new Mesh(
            new SphereGeometry(1, 18, 12),
            new MeshBasicMaterial({ color: "#fff3b0", depthTest: false, depthWrite: false }),
        );
        this._body.frustumCulled = false;
        this._body.renderOrder = 40;
        this.add(this._body);

        this._heightLineGeometry.setFromPoints([new Vector3(), new Vector3(0, -1, 0)]);
        this._heightLine = new Line(
            this._heightLineGeometry,
            new LineBasicMaterial({ color: "#4ee8ff", transparent: true, opacity: 0.82, depthTest: false, depthWrite: false }),
        );
        this._heightLine.frustumCulled = false;
        this._heightLine.renderOrder = 39;
        this.add(this._heightLine);

        this._inputArrow = this._createArrow(SKY_BOX_LAB_DEBUG_COLORS.input);
        this._velocityArrow = this._createArrow(SKY_BOX_LAB_DEBUG_COLORS.velocity);
        this._skyArrow = this._createArrow(SKY_BOX_LAB_DEBUG_COLORS.skyVelocity);
        this.add(this._inputArrow, this._velocityArrow, this._skyArrow);

        window.addEventListener("keydown", this._onKeyDown);
        window.addEventListener("keyup", this._onKeyUp);
    }

    getSkyMotionVelocity(out: Vector3 = new Vector3()) {
        return out.copy(this._skyVelocity);
    }

    getSkyMotionLimits(out = { cruiseSpeed: 0, boostSpeed: 0 }) {
        const cruiseSpeed = Math.max(0, Number(this.config.speedRange.max) || 0);
        out.cruiseSpeed = cruiseSpeed;
        out.boostSpeed = cruiseSpeed;
        return out;
    }

    getPersistentState(): SkyBoxLabProbeState {
        return {
            position: {
                x: this.position.x,
                z: this.position.z,
            },
        };
    }

    applyPersistentState(state: Partial<SkyBoxLabProbeState> = {}) {
        const x = Number(state.position?.x);
        const z = Number(state.position?.z);
        this.position.x = Number.isFinite(x) ? x : 0;
        this.position.z = Number.isFinite(z) ? z : 0;
    }

    normalizeConfigInPlace() {
        const readFinite = (value: unknown, fallback: number) => {
            const next = Number(value);
            return Number.isFinite(next) ? next : fallback;
        };
        const legacySpeed = Math.max(0, readFinite(this.config.speed, 1.2));
        const rangeSource = this.config.speedRange ?? { min: 0.18, max: legacySpeed };
        const min = MathUtils.clamp(readFinite(rangeSource.min, 0.18), 0, 12);
        const max = MathUtils.clamp(readFinite(rangeSource.max, legacySpeed), 0, 12);
        this.config.speedRange = {
            min: Math.min(min, max),
            max: Math.max(min, max),
        };
        const turnRangeSource = this.config.turnTimeRange ?? { min: 0.18, max: 0.95 };
        const turnMin = MathUtils.clamp(readFinite(turnRangeSource.min, 0.18), 0.01, 8);
        const turnMax = MathUtils.clamp(readFinite(turnRangeSource.max, 0.95), 0.01, 8);
        this.config.turnTimeRange = {
            min: Math.min(turnMin, turnMax),
            max: Math.max(turnMin, turnMax),
        };
        this.config.speed = this.config.speedRange.max;
        this.config.accelTime = MathUtils.clamp(readFinite(this.config.accelTime, 1.2), 0.001, 12);
        this.config.decelTime = MathUtils.clamp(readFinite(this.config.decelTime, 0.75), 0.001, 12);
        this.config.speedCurve = curveFromUnknown(this.config.speedCurve, CURVE_PRESETS.ease_in_out);
        const preset = String(this.config.speedCurvePreset || "ease_in_out");
        this.config.speedCurvePreset = (
            preset === "custom" || Object.prototype.hasOwnProperty.call(CURVE_PRESETS, preset)
                ? preset
                : "ease_in_out"
        ) as CurvePresetName;
        if (this.config.speedCurvePreset !== "custom") {
            const presetCurve = CURVE_PRESETS[this.config.speedCurvePreset];
            if (presetCurve) {
                this.config.speedCurve = cloneCurve(presetCurve);
            }
        }
    }

    dispose() {
        window.removeEventListener("keydown", this._onKeyDown);
        window.removeEventListener("keyup", this._onKeyUp);
        this._body.geometry.dispose();
        (this._body.material as MeshBasicMaterial).dispose();
        this._heightLineGeometry.dispose();
        (this._heightLine.material as LineBasicMaterial).dispose();
        this._disposeArrow(this._inputArrow);
        this._disposeArrow(this._velocityArrow);
        this._disposeArrow(this._skyArrow);
        this.removeFromParent();
    }

    update(delta: number, elapsed: number, camera: Camera, morphMesh: MorphMesh | null) {
        const dt = Math.min(Math.max(delta, 0), 0.1);
        this._readInput(elapsed, dt);
        this._resolveCameraFrame(camera);

        this._desiredVelocity.set(0, 0, 0);
        const inputLen = Math.min(1, Math.hypot(this._input.x, this._input.z));
        const hasMoveInput = inputLen > 0.0001;
        if (!hasMoveInput && this._hadMoveInput) {
            this._decelStartSpeed = Math.max(this.velocity.length(), this._targetSpeed);
            this._decelStartK = Math.max(0.0001, evalCurve(this.config.speedCurve, this._speedT));
        }
        this._hadMoveInput = hasMoveInput;

        const targetSpeedT = hasMoveInput ? 1 : 0;
        const speedTime = targetSpeedT > this._speedT ? this.config.accelTime : this.config.decelTime;
        const speedStep = dt / Math.max(0.001, speedTime);
        this._speedT = targetSpeedT > this._speedT
            ? Math.min(targetSpeedT, this._speedT + speedStep)
            : Math.max(targetSpeedT, this._speedT - speedStep);
        const speedK = evalCurve(this.config.speedCurve, this._speedT);

        if (hasMoveInput) {
            this._targetSpeed = MathUtils.lerp(this.config.speedRange.min, this.config.speedRange.max, speedK) * inputLen;
            this._targetMoveDirection
                .set(0, 0, 0)
                .addScaledVector(this._tmpRight, this._input.x)
                .addScaledVector(this._tmpForward, this._input.z)
                .normalize();

            this._turnTime = MathUtils.lerp(this.config.turnTimeRange.min, this.config.turnTimeRange.max, this._speedT);
            const turnBlend = 1 - Math.exp(-dt / Math.max(0.001, this._turnTime));
            if (this.velocity.lengthSq() <= 0.000001 && this._speedT <= 0.02) {
                this._moveDirection.copy(this._targetMoveDirection);
            } else {
                this._moveDirection.lerp(this._targetMoveDirection, MathUtils.clamp(turnBlend, 0, 1)).normalize();
            }
            this._desiredVelocity.copy(this._moveDirection).multiplyScalar(this._targetSpeed);
        } else {
            const decelK = MathUtils.clamp(speedK / this._decelStartK, 0, 1);
            this._targetSpeed = this._decelStartSpeed * decelK;
            this._turnTime = MathUtils.lerp(this.config.turnTimeRange.min, this.config.turnTimeRange.max, this._speedT);
            if (this._speedT > 0.0001 && this._moveDirection.lengthSq() > 0.000001) {
                this._desiredVelocity.copy(this._moveDirection).multiplyScalar(this._targetSpeed);
            }
        }

        const blend = 1 - Math.exp(-Math.max(0.001, this.config.acceleration) * dt);
        this.velocity.lerp(this._desiredVelocity, blend);

        this._tmpStep.copy(this.velocity).multiplyScalar(dt);
        if (morphMesh && this.config.worldScroll) {
            morphMesh.applyScroll(this._tmpStep);
            this.position.x = 0;
            this.position.z = 0;
        } else {
            this.position.add(this._tmpStep);
        }

        if (this.velocity.lengthSq() > 0.000001) {
            this._forward.copy(this.velocity).setY(0).normalize();
        } else {
            this._forward.copy(this._tmpForward);
        }

        this._groundY = morphMesh ? morphMesh.sampleHeight(this.position) : 0;
        this.position.y = this._groundY + Math.max(0, this.config.height);
        this._body.scale.setScalar(Math.max(0.01, this.config.radius));

        this._heightLine.scale.set(1, Math.max(0.001, this.config.height), 1);
        this._heightLine.position.set(0, 0, 0);

        this._skyVelocity.copy(this.velocity);
        const flow = morphMesh?.worldField?.speed;
        if (flow) {
            this._skyVelocity.x += Number(flow.x) || 0;
            this._skyVelocity.z += Number(flow.y) || 0;
        }
        this._syncDebug(inputLen);
        this._syncArrows();
    }

    getDebugText() {
        return [
            `speed ${this._skyVelocity.length().toFixed(3)}`,
            `speed_t ${this._speedT.toFixed(2)}`,
            `turn_t ${this._turnTime.toFixed(2)}`,
            `height ${this.config.height.toFixed(2)}`,
            `mode ${this.config.worldScroll ? "WORLD_SCROLL" : "PROBE_MOVE"}`,
            `auto ${this.config.auto ? "on" : "off"}`,
            `input ${this.debug.input_x.toFixed(1)},${this.debug.input_z.toFixed(1)}`,
        ].join(" | ");
    }

    private _createArrow(color: string) {
        const arrow = new ArrowHelper(new Vector3(0, 0, 1), new Vector3(), 1, color, 0.18, 0.09);
        arrow.frustumCulled = false;
        arrow.renderOrder = 41;
        arrow.visible = false;
        arrow.traverse((obj) => {
            obj.frustumCulled = false;
            obj.renderOrder = 41;
            const mat = (obj as any).material;
            if (Array.isArray(mat)) {
                mat.forEach((item) => {
                    item.depthTest = false;
                    item.depthWrite = false;
                });
            } else if (mat) {
                mat.depthTest = false;
                mat.depthWrite = false;
            }
        });
        return arrow;
    }

    private _disposeArrow(arrow: ArrowHelper) {
        arrow.traverse((obj: any) => {
            obj.geometry?.dispose?.();
            if (Array.isArray(obj.material)) {
                obj.material.forEach((mat: any) => mat?.dispose?.());
            } else {
                obj.material?.dispose?.();
            }
        });
    }

    private _setArrow(arrow: ArrowHelper, origin: Vector3, vector: Vector3, minLength = 0.001) {
        const length = vector.length();
        const visible = this.config.showVectors === true && length > minLength;
        arrow.visible = visible;
        if (!visible) return;

        this._tmpArrowDir.copy(vector).normalize();
        arrow.position.copy(origin);
        arrow.setDirection(this._tmpArrowDir);
        const nextLength = Math.max(0.16, length * Math.max(0.05, this.config.vectorScale));
        arrow.setLength(
            nextLength,
            Math.min(0.24, nextLength * 0.28),
            Math.min(0.13, nextLength * 0.14),
        );
    }

    private _syncArrows() {
        this._setArrow(this._inputArrow, this._inputArrowOrigin, this._desiredVelocity, 0.001);
        this._setArrow(this._velocityArrow, this._velocityArrowOrigin, this.velocity, 0.001);
        this._setArrow(this._skyArrow, this._skyArrowOrigin, this._skyVelocity, 0.001);
    }

    private _syncDebug(inputLen: number) {
        this.debug.input_x = inputLen > 0.0001 ? this._input.x : 0;
        this.debug.input_z = inputLen > 0.0001 ? this._input.z : 0;
        this.debug.speed_t = this._speedT;
        this.debug.target_speed = this._targetSpeed;
        this.debug.turn_t = this._turnTime;
        this.debug.speed = this.velocity.length();
        this.debug.sky_speed = this._skyVelocity.length();
    }

    private _readInput(elapsed: number, delta: number) {
        this._input.set(0, 0, 0);

        if (this.config.auto) {
            this._input.z += 1;
            this._input.x += Math.sin(elapsed * this.config.autoTurnSpeed) * this.config.autoStrafe;
        }

        if (this._keys.has("KeyW") || this._keys.has("ArrowUp")) this._input.z += 1;
        if (this._keys.has("KeyS") || this._keys.has("ArrowDown")) this._input.z -= 1;
        if (this._keys.has("KeyD") || this._keys.has("ArrowRight")) this._input.x += 1;
        if (this._keys.has("KeyA") || this._keys.has("ArrowLeft")) this._input.x -= 1;

        const heightStep = Math.max(0, this.config.verticalSpeed) * delta;
        if (this._keys.has("KeyE")) this.config.height += heightStep;
        if (this._keys.has("KeyQ")) this.config.height -= heightStep;
        this.config.height = MathUtils.clamp(this.config.height, 0, 8);
    }

    private _resolveCameraFrame(camera: Camera) {
        this._tmpRight.setFromMatrixColumn(camera.matrix, 0).setY(0);
        if (this._tmpRight.lengthSq() <= 0.000001) {
            this._tmpRight.set(1, 0, 0);
        } else {
            this._tmpRight.normalize();
        }

        this._tmpForward.crossVectors(this._up, this._tmpRight).setY(0);
        if (this._tmpForward.lengthSq() <= 0.000001) {
            this._tmpForward.set(0, 0, 1);
        } else {
            this._tmpForward.normalize();
        }
    }

    private _onKeyDown = (event: KeyboardEvent) => {
        if (isEditableTarget(event.target)) return;
        if (event.code === "Space" && !event.repeat) {
            event.preventDefault();
            this.config.auto = !this.config.auto;
            return;
        }
        this._keys.add(event.code);
    };

    private _onKeyUp = (event: KeyboardEvent) => {
        this._keys.delete(event.code);
    };
}
