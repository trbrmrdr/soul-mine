import { MathUtils, Vector3 } from "three";

import type { FieldProfile } from "../../Physics/FieldSample";
import {
    createSurfaceBoundarySample,
    sampleSurfaceBoundary,
    SurfaceBoundarySample,
} from "../../Physics/SurfaceFieldAdapter";
import type {
    HeroCameraCollisionStrategy,
    HeroCameraConfig,
} from "./HeroCameraConfig";
import {
    HeroCameraActorVolumeProjector,
    type HeroCameraResolvedActorVolume,
} from "./HeroCameraActorExclusion";
import type { HeroWorldMotionContext } from "./HeroWorldContext";

const HYBRID_SEARCH_SAMPLE_LIMIT = 8;
const HYBRID_SEARCH_ITERATION_LIMIT = 8;

export function getActiveHeroCameraCollisionStrategy(
    enabled: boolean,
    strategy: HeroCameraCollisionStrategy,
): HeroCameraCollisionStrategy | null {
    return enabled ? strategy : null;
}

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

export type HeroCameraPullInResolveResult = {
    constrained: boolean;
    actorConstrained: boolean;
    safeT: number;
    hitT: number;
    depth: number;
};

export type HeroCameraHybridResolveResult = {
    constrained: boolean;
    hasGroundClamp: boolean;
    hasRayCollision: boolean;
    hasLift: boolean;
    hasPull: boolean;
    actorConstrained: boolean;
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
    private readonly _tmpHybridCandidate = new Vector3();
    private readonly _tmpHybridTest = new Vector3();
    private readonly _tmpHybridFullSafe = new Vector3();
    private readonly _tmpHybridDirection = new Vector3();
    private readonly _tmpActorDirection = new Vector3();
    private readonly _actorVolumeProjector = new HeroCameraActorVolumeProjector();
    private readonly _tmpSurfaceDelta = new Vector3();
    private readonly _pullInResult: HeroCameraPullInResolveResult = {
        constrained: false,
        actorConstrained: false,
        safeT: 1,
        hitT: 1,
        depth: 0,
    };
    private readonly _hybridResult: HeroCameraHybridResolveResult = {
        constrained: false,
        hasGroundClamp: false,
        hasRayCollision: false,
        hasLift: false,
        hasPull: false,
        actorConstrained: false,
    };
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

    getGroundMinY(mesh: HeroWorldMotionContext, cameraPos: Vector3) {
        const worldField = mesh.surface.worldField;
        return worldField
            ? worldField.sampleHeightWorld(cameraPos) + this.getCollisionMargin()
            : Number.NEGATIVE_INFINITY;
    }

    getSurfaceY(mesh: HeroWorldMotionContext, cameraPos: Vector3) {
        const worldField = mesh.surface.worldField;
        return worldField
            ? worldField.sampleHeightWorld(cameraPos)
            : Number.NEGATIVE_INFINITY;
    }

    getCollisionMargin() {
        return Math.max(0.001, this._readNumber(this._conf.collision.margin, 0.18));
    }

    /**
     * Rider collision pipeline. Orbit остаётся пользовательским, а solver
     * проецирует camera endpoint в ближайшую безопасную позицию:
     * preserve distance by lift -> shorten arm -> safety fallback. Проверка
     * видимости идёт от фактического socket, а не от запаздывающего anchor.
     */
    resolveRiderHybridTarget(
        mesh: HeroWorldMotionContext,
        orbitFocus: Vector3,
        visibilityFocus: Vector3,
        desiredCameraPos: Vector3,
        actorVolume: HeroCameraResolvedActorVolume | null,
        out: Vector3,
        captureSamples: boolean,
    ): HeroCameraHybridResolveResult {
        const result = this._hybridResult;
        result.constrained = false;
        result.hasGroundClamp = false;
        result.hasRayCollision = false;
        result.hasLift = false;
        result.hasPull = false;
        result.actorConstrained = false;
        this.resetRayDebug();

        out.copy(desiredCameraPos);
        const direct = this._prepareHybridCandidate(
            mesh,
            orbitFocus,
            out,
            actorVolume,
        );
        result.hasGroundClamp = direct.groundClamp;
        result.actorConstrained = direct.actorConstrained;
        const directBlock = this._conf.collision.ray_enable
            ? this._findRayBlock(mesh, visibilityFocus, out, captureSamples)
            : null;
        result.hasRayCollision = !!directBlock;
        if (directBlock) {
            this.metrics.ray_hit_t = Number(directBlock.blockedT.toFixed(4));
            this.metrics.ray_safe_t = Number(directBlock.lastSafeT.toFixed(4));
            this.metrics.ray_depth = Number(directBlock.blockedDepth.toFixed(4));
        }

        if (!directBlock && this._isHybridEndpointSafe(mesh, out)) {
            result.constrained = out.distanceToSquared(desiredCameraPos) > 0.000001;
            return result;
        }

        if (this._resolveHybridLiftTarget(
            mesh,
            orbitFocus,
            visibilityFocus,
            desiredCameraPos,
            actorVolume,
            this._tmpHybridCandidate,
        )) {
            out.copy(this._tmpHybridCandidate);
            result.constrained = true;
            result.hasLift = true;
            result.actorConstrained = result.actorConstrained
                || this._isActorAtLimit(out, actorVolume);
            return result;
        }

        if (this._resolveHybridPullTarget(
            mesh,
            orbitFocus,
            visibilityFocus,
            desiredCameraPos,
            actorVolume,
            this._tmpHybridCandidate,
        )) {
            out.copy(this._tmpHybridCandidate);
            result.constrained = true;
            result.hasPull = true;
            result.actorConstrained = result.actorConstrained
                || this._isActorAtLimit(out, actorVolume);
            return result;
        }

        // Impossible geometry fallback: safety wins over the requested orbit.
        // Endpoint поднимается над heightfield и выталкивается из actor volume;
        // пользовательские yaw/pitch/radius при этом не переписываются.
        out.copy(desiredCameraPos);
        if (this._conf.collision.surface_enable) {
            out.y = Math.max(out.y, this.getGroundMinY(mesh, out));
        }
        result.actorConstrained = this._projectActorExclusion(
            out,
            actorVolume,
            this._tmpActorDirection.copy(out).sub(orbitFocus),
        )
            || result.actorConstrained;
        if (this._conf.collision.surface_enable) {
            out.y = Math.max(out.y, this.getGroundMinY(mesh, out));
        }
        result.constrained = true;
        result.hasGroundClamp = true;
        return result;
    }

    private _prepareHybridCandidate(
        mesh: HeroWorldMotionContext,
        orbitFocus: Vector3,
        candidate: Vector3,
        actorVolume: HeroCameraResolvedActorVolume | null,
    ) {
        // Подземный endpoint является причиной collision, а не готовой
        // позицией камеры. Если здесь вертикально clamp-ить raw candidate,
        // Hybrid может принять его как safe и на следующем кадре снова начать
        // расчёт из точки под землёй. Это переключает constrained/free и даёт
        // дрожание. Оставляем candidate на исходном плече: следующая стадия
        // найдёт lift с сохранённым radius либо безопасный pull-in.
        let groundClamp = this._conf.collision.surface_enable
            && !this._isHybridEndpointSafe(mesh, candidate);
        const actorConstrained = this._projectActorExclusion(
            candidate,
            actorVolume,
            this._tmpActorDirection.copy(candidate).sub(orbitFocus),
        );
        if (this._conf.collision.surface_enable) {
            groundClamp = !this._isHybridEndpointSafe(mesh, candidate) || groundClamp;
        }
        return { groundClamp, actorConstrained };
    }

    private _resolveHybridLiftTarget(
        mesh: HeroWorldMotionContext,
        orbitFocus: Vector3,
        visibilityFocus: Vector3,
        desiredCameraPos: Vector3,
        actorVolume: HeroCameraResolvedActorVolume | null,
        out: Vector3,
    ) {
        const toCamera = this._tmpHybridDirection.copy(desiredCameraPos).sub(orbitFocus);
        // Сохраняем фактическую длину после Operator Spring. User zoom bounds
        // уже применены к requested orbit и не должны повторно обрезать lag.
        const radius = toCamera.length();
        if (radius <= 0.000001) return false;

        const yaw = Math.atan2(toCamera.z, toCamera.x);
        const startPitch = MathUtils.clamp(
            Math.asin(MathUtils.clamp(toCamera.y / radius, -1, 1)),
            this._confConst.pitchMin,
            this._confConst.pitchMax,
        );
        const highPitch = this._confConst.pitchMax;
        if (highPitch <= startPitch + 0.000001) return false;

        const fullRaySamples = this._getConfiguredRaySamples();
        const searchRaySamples = Math.min(fullRaySamples, HYBRID_SEARCH_SAMPLE_LIMIT);
        const isSafeAtPitch = (pitch: number, target: Vector3, raySamples: number) => {
            this.calcOrbitCameraPos(orbitFocus, pitch, yaw, radius, target);
            this._prepareHybridCandidate(
                mesh,
                orbitFocus,
                target,
                actorVolume,
            );
            return this._isHybridEndpointSafe(mesh, target)
                && (!this._conf.collision.ray_enable
                    || !this._findRayBlock(mesh, visibilityFocus, target, false, raySamples));
        };

        // The highest pitch is the guaranteed full-resolution fallback. The
        // internal search can then use a bounded probe budget without ever
        // returning a point that skipped a thin obstacle.
        if (!isSafeAtPitch(highPitch, out, fullRaySamples)) return false;
        this._tmpHybridFullSafe.copy(out);

        let low = startPitch;
        let high = highPitch;
        const iterations = Math.min(
            this._confConst.collisionSolveIterations,
            HYBRID_SEARCH_ITERATION_LIMIT,
        );
        for (let i = 0; i < iterations; i++) {
            const mid = (low + high) * 0.5;
            if (isSafeAtPitch(mid, this._tmpHybridTest, searchRaySamples)) {
                high = mid;
                out.copy(this._tmpHybridTest);
            } else {
                low = mid;
            }
        }

        if (
            this._conf.collision.ray_enable
            && this._findRayBlock(mesh, visibilityFocus, out, false, fullRaySamples)
        ) {
            out.copy(this._tmpHybridFullSafe);
        }
        return true;
    }

    private _resolveHybridPullTarget(
        mesh: HeroWorldMotionContext,
        orbitFocus: Vector3,
        visibilityFocus: Vector3,
        desiredCameraPos: Vector3,
        actorVolume: HeroCameraResolvedActorVolume | null,
        out: Vector3,
    ) {
        const fullRaySamples = this._getConfiguredRaySamples();
        const searchRaySamples = Math.min(fullRaySamples, HYBRID_SEARCH_SAMPLE_LIMIT);
        const iterations = Math.min(
            this._confConst.collisionSolveIterations,
            HYBRID_SEARCH_ITERATION_LIMIT,
        );
        const found = this._searchHybridPullTarget(
            mesh,
            orbitFocus,
            visibilityFocus,
            desiredCameraPos,
            actorVolume,
            searchRaySamples,
            HYBRID_SEARCH_SAMPLE_LIMIT,
            iterations,
            out,
        );
        if (!found) return false;

        const fullRayBlocked = this._conf.collision.ray_enable
            && !!this._findRayBlock(mesh, visibilityFocus, out, false, fullRaySamples);
        if (!fullRayBlocked && this._isHybridEndpointSafe(mesh, out)) return true;

        // Rare fallback for a thin obstacle missed by the coarse search. It
        // still has a bounded number of radius probes, but every probe uses
        // the user's full ray resolution.
        return this._searchHybridPullTarget(
            mesh,
            orbitFocus,
            visibilityFocus,
            desiredCameraPos,
            actorVolume,
            fullRaySamples,
            HYBRID_SEARCH_SAMPLE_LIMIT,
            iterations,
            out,
        );
    }

    private _searchHybridPullTarget(
        mesh: HeroWorldMotionContext,
        orbitFocus: Vector3,
        visibilityFocus: Vector3,
        desiredCameraPos: Vector3,
        actorVolume: HeroCameraResolvedActorVolume | null,
        raySamples: number,
        steps: number,
        iterations: number,
        out: Vector3,
    ) {
        const toCamera = this._tmpHybridDirection.copy(desiredCameraPos).sub(orbitFocus);
        const desiredRadius = toCamera.length();
        if (desiredRadius <= 0.000001) return false;
        toCamera.multiplyScalar(1 / desiredRadius);

        // radius_min ограничивает только пользовательский zoom. Collision arm
        // имеет право стать короче, пока camera endpoint остаётся снаружи
        // Actor Exclusion. Иначе RIDER_HYBRID не может обойти препятствие рядом
        // с героем и ошибочно переходит в fallback.
        let lastBlockedRadius = desiredRadius;

        const safeSteps = Math.max(2, Math.round(steps));
        for (let i = 1; i <= safeSteps; i++) {
            const radius = desiredRadius * (1 - i / safeSteps);
            if (!this._isHybridPullRadiusSafe(
                mesh,
                orbitFocus,
                visibilityFocus,
                toCamera,
                radius,
                actorVolume,
                this._tmpHybridTest,
                raySamples,
            )) {
                lastBlockedRadius = radius;
                continue;
            }

            out.copy(this._tmpHybridTest);
            let safeRadius = radius;
            let blockedRadius = lastBlockedRadius;
            for (let j = 0; j < iterations; j++) {
                const midRadius = (safeRadius + blockedRadius) * 0.5;
                if (this._isHybridPullRadiusSafe(
                    mesh,
                    orbitFocus,
                    visibilityFocus,
                    toCamera,
                    midRadius,
                    actorVolume,
                    this._tmpHybridTest,
                    raySamples,
                )) {
                    safeRadius = midRadius;
                    out.copy(this._tmpHybridTest);
                } else {
                    blockedRadius = midRadius;
                }
            }
            return true;
        }
        return false;
    }

    private _isHybridPullRadiusSafe(
        mesh: HeroWorldMotionContext,
        orbitFocus: Vector3,
        visibilityFocus: Vector3,
        armDirection: Vector3,
        radius: number,
        actorVolume: HeroCameraResolvedActorVolume | null,
        out: Vector3,
        raySamples: number,
    ) {
        out.copy(orbitFocus).addScaledVector(armDirection, Math.max(0, radius));
        this._projectActorExclusion(
            out,
            actorVolume,
            armDirection,
        );
        // Lift уже был отдельной предыдущей стадией. Pull обязан только
        // сокращать плечо; вертикальный ground-clamp здесь превратил бы короткий
        // endpoint в далёкую точку над горой и снова изменил бы композицию.
        if (!this._isHybridEndpointSafe(mesh, out)) return false;
        const rayBlocked = this._conf.collision.ray_enable
            && !!this._findRayBlock(mesh, visibilityFocus, out, false, raySamples);
        return !rayBlocked;
    }

    private _isHybridEndpointSafe(mesh: HeroWorldMotionContext, point: Vector3) {
        if (!this._conf.collision.surface_enable) return true;
        // Финальный Hybrid endpoint использует тот же вертикальный контракт,
        // что render safety: heightfield + collision margin. Ray slack нужен
        // для поиска пересечения луча, но не должен разрешать endpoint даже
        // немного ниже этой границы.
        return point.y + 0.000001 >= this.getGroundMinY(mesh, point);
    }

    private _projectActorExclusion(
        point: Vector3,
        actorVolume: HeroCameraResolvedActorVolume | null,
        preferredDirection: Vector3 | null = null,
    ) {
        return this._actorVolumeProjector.projectPoint(
            point,
            actorVolume,
            preferredDirection,
        );
    }

    // Публичная проекция для финального render-clamp координатора: тот же
    // эллипсоид, но точка — уже готовая render-позиция (posPhys + rig offset).
    projectActorExclusionPoint(
        point: Vector3,
        actorVolume: HeroCameraResolvedActorVolume | null,
        preferredDirection: Vector3 | null = null,
    ) {
        return this._projectActorExclusion(point, actorVolume, preferredDirection);
    }

    private _isActorAtLimit(
        point: Vector3,
        actorVolume: HeroCameraResolvedActorVolume | null,
    ) {
        return this._actorVolumeProjector.isAtLimit(point, actorVolume);
    }

    /**
     * Spring-arm collision: сохраняет yaw/pitch и может только сократить
     * расстояние от focus до камеры. radius_min относится к пользовательскому
     * zoom и намеренно не ограничивает collision arm.
     */
    resolvePullInTarget(
        mesh: HeroWorldMotionContext,
        focus: Vector3,
        desiredCameraPos: Vector3,
        out: Vector3,
        captureSamples: boolean,
        actorVolume: HeroCameraResolvedActorVolume | null = null,
    ): HeroCameraPullInResolveResult {
        const result = this._pullInResult;
        result.constrained = false;
        result.actorConstrained = false;
        result.safeT = 1;
        result.hitT = 1;
        result.depth = 0;
        out.copy(desiredCameraPos);
        this.samples.length = 0;

        if (!this._conf.collision.surface_enable && !this._conf.collision.ray_enable) {
            return this._completePullInResult(
                mesh,
                focus,
                out,
                result,
                actorVolume,
            );
        }

        const armLength = focus.distanceTo(desiredCameraPos);
        if (armLength <= 0.000001) {
            return this._completePullInResult(
                mesh,
                focus,
                out,
                result,
                actorVolume,
            );
        }

        const sampleCount = Math.max(3, Math.round(this._readNumber(this._conf.collision.raySamples, 20)));
        // Небольшой участок внутри rider socket игнорируется: pivot может быть
        // ближе margin к земле, но это не означает, что всё плечо заблокировано.
        const pivotIgnoreDistance = Math.min(armLength * 0.2, this.getCollisionMargin() * 0.35);
        const minT = MathUtils.clamp(pivotIgnoreDistance / armLength, 0, 0.2);
        const hitSlack = this._getRayHitSlack();

        // Surface-only проверяет конечную позицию. Если она безопасна, нет
        // причины искать промежуточную гору; если нет — тот же scan находит,
        // насколько нужно укоротить плечо.
        if (!this._conf.collision.ray_enable && this._conf.collision.surface_enable) {
            const endpoint = this._sampleBoundary(mesh, desiredCameraPos, this._rayBoundary);
            if (this._getPullInProbeDepth(endpoint, desiredCameraPos) <= hitSlack) {
                return this._completePullInResult(
                    mesh,
                    focus,
                    out,
                    result,
                    actorVolume,
                );
            }
        }

        let lastSafeT = minT;

        this._tmpCollisionPoint.lerpVectors(focus, desiredCameraPos, minT);
        const firstBoundary = this._sampleBoundary(mesh, this._tmpCollisionPoint, this._rayBoundary);
        let hasSafePoint = this._getPullInProbeDepth(firstBoundary, this._tmpCollisionPoint) <= hitSlack;
        if (!hasSafePoint) {
            lastSafeT = 0;
        }

        for (let i = 1; i <= sampleCount; i++) {
            const t = minT + (1 - minT) * (i / sampleCount);
            this._tmpCollisionPoint.lerpVectors(focus, desiredCameraPos, t);
            const boundary = this._sampleBoundary(mesh, this._tmpCollisionPoint, this._rayBoundary);
            const groundY = boundary.field.boundary_point.y;
            const depth = this._getPullInProbeDepth(boundary, this._tmpCollisionPoint);
            const blocksRay = depth > hitSlack;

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
                // Target socket может начинаться внутри probe margin. Пока arm
                // ещё не вышел в safe-space, это overlap самого pivot, а не
                // препятствие камеры. Если safe-space нет до самого конца,
                // единственная корректная позиция — socket (safeT=0).
                if (!hasSafePoint && i < sampleCount) {
                    continue;
                }
                const lowStart = hasSafePoint ? lastSafeT : 0;
                const safeT = this._refinePullInSafeT(mesh, focus, desiredCameraPos, lowStart, t, hitSlack);
                // Малый запас вдоль плеча не даёт следующему sample снова
                // попасть ровно на поверхность из-за float/heightfield шума.
                const safePaddingT = Math.min(0.01, 0.002 / armLength);
                result.constrained = true;
                result.safeT = Math.max(0, safeT - safePaddingT);
                result.hitT = t;
                result.depth = Math.max(0, depth);
                out.lerpVectors(focus, desiredCameraPos, result.safeT);
                return this._completePullInResult(
                    mesh,
                    focus,
                    out,
                    result,
                    actorVolume,
                );
            }

            hasSafePoint = true;
            lastSafeT = t;

        }

        return this._completePullInResult(
            mesh,
            focus,
            out,
            result,
            actorVolume,
        );
    }

    private _completePullInResult(
        mesh: HeroWorldMotionContext,
        focus: Vector3,
        out: Vector3,
        result: HeroCameraPullInResolveResult,
        actorVolume: HeroCameraResolvedActorVolume | null,
    ) {
        let actorConstrained = this._projectActorExclusion(
            out,
            actorVolume,
            this._tmpActorDirection.copy(out).sub(focus),
        );
        if (actorConstrained && this._conf.collision.surface_enable) {
            out.y = Math.max(out.y, this.getGroundMinY(mesh, out));
            const reprojected = this._projectActorExclusion(
                out,
                actorVolume,
                this._tmpActorDirection.copy(out).sub(focus),
            );
            if (reprojected) {
                // Повторный вынос сменил XZ — ground перепроверяется в новой
                // точке, иначе вынос в сторону склона оставлял камеру под ним.
                out.y = Math.max(out.y, this.getGroundMinY(mesh, out));
            }
            actorConstrained = reprojected || actorConstrained;
        }
        result.actorConstrained = actorConstrained;
        result.constrained = result.constrained || actorConstrained;
        this._writePullInMetrics(result);
        return result;
    }

    private _findRayBlock(
        mesh: HeroWorldMotionContext,
        focus: Vector3,
        desiredCameraPos: Vector3,
        captureSamples: boolean,
        sampleLimit?: number,
    ): HeroCameraRayBlockInfo | null {
        const rayLength = focus.distanceTo(desiredCameraPos);
        if (rayLength <= 0.000001) return null;

        const configuredSamples = this._getConfiguredRaySamples();
        const samples = Math.max(2, Math.min(
            configuredSamples,
            Math.round(this._readNumber(sampleLimit, configuredSamples)),
        ));
        // Socket может быть ближе collision margin к поверхности. Игнорируем
        // только короткий участок у pivot, но не пользовательский radius_min:
        // zoom bounds не должны скрывать препятствие от collision solver-а.
        const pivotIgnoreDistance = Math.min(rayLength * 0.2, this.getCollisionMargin() * 0.35);
        const minT = MathUtils.clamp(pivotIgnoreDistance / rayLength, 0, 0.2);
        const hitEpsilon = this._getRayHitSlack();
        let lastSafeT = minT;

        for (let i = 1; i <= samples; i++) {
            const t = minT + (1 - minT) * (i / samples);
            this._tmpCollisionPoint.lerpVectors(focus, desiredCameraPos, t);
            // A ray block only needs terrain height. Sampling a full boundary
            // also computes a normal (three extra height reads and temporary
            // vectors), which multiplied the Rider Hybrid startup cost.
            const groundY = mesh.surface.worldField!.sampleHeightWorld(this._tmpCollisionPoint);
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

    private _getConfiguredRaySamples() {
        return Math.max(2, Math.round(this._readNumber(this._conf.collision.raySamples, 20)));
    }

    private _refinePullInSafeT(
        mesh: HeroWorldMotionContext,
        focus: Vector3,
        desiredCameraPos: Vector3,
        lowStart: number,
        highStart: number,
        hitSlack: number,
    ) {
        let low = MathUtils.clamp(lowStart, 0, 1);
        let high = MathUtils.clamp(highStart, low, 1);
        for (let i = 0; i < this._confConst.collisionSolveIterations; i++) {
            const mid = (low + high) * 0.5;
            this._tmpCollisionPoint.lerpVectors(focus, desiredCameraPos, mid);
            const boundary = this._sampleBoundary(mesh, this._tmpCollisionPoint, this._rayBoundary);
            if (this._getPullInProbeDepth(boundary, this._tmpCollisionPoint) > hitSlack) {
                high = mid;
            } else {
                low = mid;
            }
        }
        return low;
    }

    private _writePullInMetrics(result: HeroCameraPullInResolveResult) {
        this.metrics.ray_hit_t = Number(result.hitT.toFixed(4));
        this.metrics.ray_safe_t = Number(result.safeT.toFixed(4));
        this.metrics.ray_depth = Number(result.depth.toFixed(4));
    }

    private _getPullInProbeDepth(boundary: SurfaceBoundarySample, point: Vector3) {
        const normal = boundary.field.normal;
        if (normal.lengthSq() <= 0.000001) {
            return boundary.depth;
        }

        const signedSurfaceDistance = this._tmpSurfaceDelta
            .copy(point)
            .sub(boundary.field.boundary_point)
            .dot(normal) / Math.sqrt(normal.lengthSq());
        return this.getCollisionMargin() - signedSurfaceDistance;
    }

    private _readNumber(value: unknown, fallback: number) {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }

    // Допуск обязан быть заметно меньше margin: иначе точка под поверхностью
    // может ошибочно пройти как безопасная.
    private _getRayHitSlack() {
        const margin = this.getCollisionMargin();
        return MathUtils.clamp(margin * 0.04, 0.0005, Math.max(0.0005, Math.min(0.012, margin * 0.5)));
    }

    private _sampleBoundary(mesh: HeroWorldMotionContext, posWorld: Vector3, out: SurfaceBoundarySample) {
        this._surfaceProfile.field_h = Math.max(this.getCollisionMargin(), 0.0001);
        this._surfaceProfile.near_h = this._surfaceProfile.field_h;
        return sampleSurfaceBoundary(
            mesh.surface.worldField!,
            posWorld,
            this._surfaceProfile,
            this.getCollisionMargin(),
            out,
        );
    }
}
