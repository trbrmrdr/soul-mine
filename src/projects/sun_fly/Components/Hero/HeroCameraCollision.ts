import { MathUtils, Vector3 } from "three";

import { MorphMesh } from "../MorphMesh/MorphMesh";
import { FieldProfile } from "../../Physics/FieldSample";
import {
    createSurfaceBoundarySample,
    sampleSurfaceBoundary,
} from "../../Physics/SurfaceFieldAdapter";
import { HeroCameraConfig } from "./HeroCameraConfig";

export type HeroCameraCollisionConst = {
    pitchMin: number;
    pitchMax: number;
    radiusMin: number;
    radiusMax: number;
    collisionSolveIterations: number;
};

export type HeroCameraCollisionDebugSample = {
    t: number;
    rayPoint: Vector3;
    groundPoint: Vector3;
    requiredCameraPoint: Vector3;
    blocksRay: boolean;
};

export type HeroCameraRayResolveResult = {
    hasCollision: boolean;
    hasLift: boolean;
};

type HeroCameraRayBlockInfo = {
    blockedT: number;
    lastSafeT: number;
    blockedDepth: number;
};

export class HeroCameraCollisionSolver {
    readonly samples: HeroCameraCollisionDebugSample[] = [];

    readonly metrics = {
        ray_hit_t: 0,
        ray_safe_t: 1,
        ray_depth: 0,
    };

    private readonly _tmpCollisionPoint = new Vector3();
    private readonly _tmpCollisionTarget = new Vector3();
    private readonly _tmpRayLiftCamera = new Vector3();
    private readonly _tmpRayLiftTest = new Vector3();
    // Скратч короткоживущий: полностью потребляется до любого вложенного вызова
    private readonly _tmpToCamera = new Vector3();
    // Скратч applyCollisionToOrbit: живёт один кадр, метод вызывается раз за кадр
    private readonly _safeOrbitPos = new Vector3();
    private readonly _surfaceProfile: FieldProfile = {
        gravity_v: new Vector3(0, -1, 0),
        field_h: 0.4,
        field_curve_mode: "CONSTANT",
        field_curve: [0, 0, 1, 1],
        near_h: 0.4,
        hold_k: 0,
        hold_target_phi: 0,
        flow_k: 0,
        block_k: 1,
        soft_depth: 0,
        stick_k: 0,
        drag_k: 0,
        friction_k: 0,
    };
    private readonly _surfaceBoundary = createSurfaceBoundarySample();
    private readonly _rayBoundary = createSurfaceBoundarySample();

    constructor(
        private readonly _conf: HeroCameraConfig,
        private readonly _confConst: HeroCameraCollisionConst,
    ) {}

    resetRayDebug() {
        this.samples.length = 0;
        this.metrics.ray_hit_t = 0;
        this.metrics.ray_safe_t = 1;
        this.metrics.ray_depth = 0;
    }

    calcOrbitCameraPos(
        focus: Vector3,
        pitch = this._conf.param.pitch,
        yaw = this._conf.param.yaw,
        radius = this._conf.radius,
        out = new Vector3(),
    ) {
        const safeRadius = this.clampRadiusValue(radius);
        const cosPitch = Math.cos(pitch);
        const sinPitch = Math.sin(pitch);
        const cosYaw = Math.cos(yaw);
        const sinYaw = Math.sin(yaw);

        return out.set(
            focus.x + cosYaw * cosPitch * safeRadius,
            focus.y + sinPitch * safeRadius,
            focus.z + sinYaw * cosPitch * safeRadius,
        );
    }

    clampRadiusValue(radius: number) {
        return MathUtils.clamp(radius, this.getRadiusMin(), this.getRadiusMax());
    }

    getRadiusMin() {
        return MathUtils.clamp(
            this._readNumber(this._conf.radius_min, 0.35),
            this._confConst.radiusMin,
            this._confConst.radiusMax,
        );
    }

    getRadiusMax() {
        return MathUtils.clamp(
            this._readNumber(this._conf.radius_max, this._confConst.radiusMax),
            this.getRadiusMin(),
            this._confConst.radiusMax,
        );
    }

    clampCameraRadius(focus: Vector3, cameraPos: Vector3) {
        const toCamera = this._tmpToCamera.copy(cameraPos).sub(focus);
        const len = toCamera.length();
        const minRadius = this.getRadiusMin();
        const maxRadius = this.getRadiusMax();

        if (len <= 0.000001) {
            return this.calcOrbitCameraPos(focus, this._conf.param.pitch, this._conf.param.yaw, minRadius, cameraPos);
        }

        const clamped = MathUtils.clamp(len, minRadius, maxRadius);
        if (Math.abs(clamped - len) > 0.000001) {
            toCamera.multiplyScalar(clamped / len);
        }
        cameraPos.copy(focus).add(toCamera);
        return cameraPos;
    }

    applyCollisionToOrbit(mesh: MorphMesh, focus: Vector3, desiredCameraPos: Vector3, heightReference: Vector3 = focus) {
        if (!this._conf.collision.enable) {
            return desiredCameraPos;
        }

        const safePos = this._safeOrbitPos.copy(desiredCameraPos);
        let changed = false;

        if (this._conf.collision.surface_enable) {
            changed = this.resolveGroundCollisionTarget(mesh, focus, desiredCameraPos, safePos, heightReference) || changed;
        }

        if (this._conf.collision.ray_enable) {
            const rayTarget = this._tmpCollisionTarget.copy(safePos);
            const rayResult = this.resolveRayCollisionTarget(mesh, focus, safePos, rayTarget, false, heightReference);
            if (rayResult.hasCollision && rayResult.hasLift) {
                safePos.copy(rayTarget);
                changed = true;
            }
        }

        this.clampCameraRadius(focus, safePos);
        if (this._conf.collision.surface_enable) {
            changed = this.resolveGroundCollisionTarget(mesh, focus, safePos, safePos, heightReference) || changed;
        }

        return changed || safePos.distanceToSquared(desiredCameraPos) > 0.000001
            ? safePos
            : desiredCameraPos;
    }

    applyCollisionToOrbitState(mesh: MorphMesh, focus: Vector3, orbitPos: Vector3, heightReference: Vector3 = focus) {
        if (!this._conf.collision.enable || !this._conf.collision.surface_enable) {
            return;
        }

        this.resolveGroundCollisionTarget(mesh, focus, orbitPos, orbitPos, heightReference);
    }

    getGroundMinY(mesh: MorphMesh, cameraPos: Vector3) {
        return this._sampleBoundary(mesh, cameraPos, this._surfaceBoundary).margin_y;
    }

    getSurfaceY(mesh: MorphMesh, cameraPos: Vector3) {
        return this._sampleBoundary(mesh, cameraPos, this._surfaceBoundary).field.boundary_point.y;
    }

    getCollisionMargin() {
        return Math.max(0.001, this._readNumber(this._conf.collision.margin, 0.18));
    }

    resolveGroundCollisionTarget(
        mesh: MorphMesh,
        focus: Vector3,
        desiredCameraPos: Vector3,
        out: Vector3,
        _heightReference: Vector3 = desiredCameraPos,
    ) {
        const toCamera = this._tmpToCamera.copy(desiredCameraPos).sub(focus);
        const rawRadius = toCamera.length();
        const radius = this.clampRadiusValue(rawRadius);
        if (rawRadius <= 0.000001) {
            this.calcOrbitCameraPos(focus, this._conf.param.pitch, this._conf.param.yaw, radius, out);
            return true;
        }

        const yaw = Math.atan2(toCamera.z, toCamera.x);
        let pitch = Math.asin(MathUtils.clamp(toCamera.y / Math.max(radius, 0.000001), -1, 1));
        pitch = MathUtils.clamp(pitch, this._confConst.pitchMin, this._confConst.pitchMax);
        // Через скратч: out может совпадать с desiredCameraPos, тогда сравнение
        // ниже даёт 0 — как и в исходной версии с промежуточным clone.
        this.calcOrbitCameraPos(focus, pitch, yaw, radius, this._tmpCollisionTarget);
        out.copy(this._tmpCollisionTarget);
        let changed = false;

        if (out.distanceToSquared(desiredCameraPos) > 0.000001) {
            changed = true;
        }

        const groundSlack = this._getSurfaceClampSlack();
        for (let i = 0; i < 4; i++) {
            const groundMinY = this.getGroundMinY(mesh, out);
            const safeMinY = groundMinY - groundSlack;
            if (out.y >= safeMinY) {
                return changed;
            }

            const safeRatio = MathUtils.clamp((safeMinY - focus.y) / Math.max(radius, 0.000001), -1, 1);
            const safePitch = MathUtils.clamp(Math.max(pitch, Math.asin(safeRatio)), this._confConst.pitchMin, this._confConst.pitchMax);
            if (Math.abs(safePitch - pitch) <= 0.000001) {
                return true;
            }

            pitch = safePitch;
            this.calcOrbitCameraPos(focus, pitch, yaw, radius, out);
            changed = true;
        }

        return changed;
    }

    resolveRayCollisionTarget(
        mesh: MorphMesh,
        focus: Vector3,
        desiredCameraPos: Vector3,
        out: Vector3,
        captureSamples: boolean,
        cameraHeightReference: Vector3 = focus,
    ): HeroCameraRayResolveResult {
        out.copy(desiredCameraPos);
        this.samples.length = 0;

        const block = this._findRayBlock(mesh, focus, desiredCameraPos, captureSamples);
        if (!block) {
            return { hasCollision: false, hasLift: false };
        }

        const hasLift = this._resolveRayLiftTarget(mesh, focus, desiredCameraPos, this._tmpRayLiftCamera, cameraHeightReference);
        if (hasLift) {
            out.copy(this._tmpRayLiftCamera);
        } else {
            out.copy(desiredCameraPos);
        }

        this.metrics.ray_hit_t = Number(block.blockedT.toFixed(4));
        this.metrics.ray_safe_t = Number(block.lastSafeT.toFixed(4));
        this.metrics.ray_depth = Number(block.blockedDepth.toFixed(4));
        return { hasCollision: true, hasLift };
    }

    getRayLiftCamera() {
        return this._tmpRayLiftCamera;
    }

    private _findRayBlock(
        mesh: MorphMesh,
        focus: Vector3,
        desiredCameraPos: Vector3,
        captureSamples: boolean,
    ): HeroCameraRayBlockInfo | null {
        const rayLength = focus.distanceTo(desiredCameraPos);
        const radiusMin = this.getRadiusMin();
        if (rayLength <= radiusMin + 0.000001) {
            return null;
        }

        const samples = Math.max(2, Math.round(this._readNumber(this._conf.collision.raySamples, 20)));
        const minT = Math.max(0.25, radiusMin / rayLength);
        const hitEpsilon = this._getRayHitSlack();
        let lastSafeT = minT;

        for (let i = 1; i <= samples; i++) {
            const t = minT + (1 - minT) * (i / samples);
            this._tmpCollisionPoint.lerpVectors(focus, desiredCameraPos, t);
            const boundary = this._sampleBoundary(mesh, this._tmpCollisionPoint, this._rayBoundary);
            const groundY = boundary.field.boundary_point.y;
            const depth = groundY - this._tmpCollisionPoint.y;
            const blocksRay = depth > hitEpsilon;

            if (captureSamples) {
                this.samples.push({
                    t,
                    rayPoint: this._tmpCollisionPoint.clone(),
                    groundPoint: new Vector3(this._tmpCollisionPoint.x, groundY, this._tmpCollisionPoint.z),
                    requiredCameraPoint: focus.clone().lerp(desiredCameraPos, lastSafeT),
                    blocksRay,
                });
            }

            if (blocksRay) {
                return {
                    blockedT: t,
                    lastSafeT,
                    blockedDepth: depth,
                };
            }

            lastSafeT = t;
        }

        return null;
    }

    private _resolveRayLiftTarget(
        mesh: MorphMesh,
        focus: Vector3,
        desiredCameraPos: Vector3,
        out: Vector3,
        cameraHeightReference: Vector3 = focus,
    ) {
        const toCamera = this._tmpToCamera.copy(desiredCameraPos).sub(focus);
        const rawRadius = toCamera.length();
        const radius = this.clampRadiusValue(rawRadius);
        if (rawRadius <= 0.000001) {
            return false;
        }

        const yaw = Math.atan2(toCamera.z, toCamera.x);
        const startPitch = MathUtils.clamp(
            Math.asin(MathUtils.clamp(toCamera.y / Math.max(radius, 0.000001), -1, 1)),
            this._confConst.pitchMin,
            this._confConst.pitchMax,
        );
        const highPitch = this._confConst.pitchMax;
        if (highPitch <= startPitch + 0.000001) {
            return false;
        }

        const buildCandidate = (pitch: number, target: Vector3) => {
            this.calcOrbitCameraPos(focus, pitch, yaw, radius, target);
            if (this._conf.collision.surface_enable) {
                this.resolveGroundCollisionTarget(mesh, focus, target, target, cameraHeightReference);
            }
            return target;
        };

        buildCandidate(highPitch, out);
        if (this._findRayBlock(mesh, focus, out, false)) {
            return false;
        }

        let low: number = startPitch;
        let high: number = highPitch;
        for (let i = 0; i < this._confConst.collisionSolveIterations; i++) {
            const mid = (low + high) * 0.5;
            buildCandidate(mid, this._tmpRayLiftTest);

            if (this._findRayBlock(mesh, focus, this._tmpRayLiftTest, false)) {
                low = mid;
            } else {
                high = mid;
                out.copy(this._tmpRayLiftTest);
            }
        }

        return true;
    }

    private _readNumber(value: unknown, fallback: number) {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }

    private _getSurfaceClampSlack() {
        return MathUtils.clamp(this.getCollisionMargin() * 0.08, 0.006, 0.025);
    }

    private _getRayHitSlack() {
        return MathUtils.clamp(this.getCollisionMargin() * 0.04, 0.003, 0.012);
    }

    private _sampleBoundary(mesh: MorphMesh, posWorld: Vector3, out = this._surfaceBoundary) {
        this._surfaceProfile.field_h = Math.max(this.getCollisionMargin(), 0.0001);
        this._surfaceProfile.near_h = this._surfaceProfile.field_h;
        return sampleSurfaceBoundary(
            mesh.worldField,
            posWorld,
            this._surfaceProfile,
            this.getCollisionMargin(),
            out,
        );
    }
}
