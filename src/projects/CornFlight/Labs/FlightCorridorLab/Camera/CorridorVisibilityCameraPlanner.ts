import * as THREE from "three";
import type {
    CorridorCameraMode,
    CorridorCameraPlanBuild,
    CorridorCameraPlannerSettings,
    CorridorCameraPlannerStats,
    CorridorCameraPose,
    CorridorCameraProfile,
    CorridorCameraSphere,
} from "./CorridorCameraTypes";

const EPSILON = 1e-8;
const OCCLUSION_PENALTY = 1e6;

type CandidateResult = {
    score: number;
    occlusions: number;
    angle: number;
    sign: -1 | 0 | 1;
};

/**
 * Строит camera-path после hero-route. Планировщик не знает о config/state приложения:
 * все режимы и ограничения приходят обычными settings и sampler-интерфейсом.
 */
export class CorridorVisibilityCameraPlanner {
    readonly stats: CorridorCameraPlannerStats = {
        sampleCount: 0,
        occludedCandidateCount: 0,
        forcedOcclusionCount: 0,
        sideSwitchCount: 0,
        selectedSide: 0,
    };

    private readonly _positions: THREE.Vector3[] = [];
    private readonly _lookAts: THREE.Vector3[] = [];
    private readonly _ups: THREE.Vector3[] = [];
    private readonly _fovs: number[] = [];
    private _count = 0;
    private _settings: CorridorCameraPlannerSettings | null = null;
    private _sourcePlanet?: CorridorCameraSphere;
    private _targetPlanet?: CorridorCameraSphere;
    private _selectedSide: -1 | 0 | 1 = 0;
    private _selectedAngle = 0;

    private readonly _hero = new THREE.Vector3();
    private readonly _tangent = new THREE.Vector3();
    private readonly _up = new THREE.Vector3();
    private readonly _right = new THREE.Vector3();
    private readonly _planetAxis = new THREE.Vector3();
    private readonly _framingCenter = new THREE.Vector3();
    private readonly _baseOffset = new THREE.Vector3();
    private readonly _axialOffset = new THREE.Vector3();
    private readonly _radialOffset = new THREE.Vector3();
    private readonly _candidateRadial = new THREE.Vector3();
    private readonly _candidatePosition = new THREE.Vector3();
    private readonly _bestPosition = new THREE.Vector3();
    private readonly _line = new THREE.Vector3();
    private readonly _toCenter = new THREE.Vector3();
    private readonly _closest = new THREE.Vector3();
    private readonly _tmpA = new THREE.Vector3();
    private readonly _tmpB = new THREE.Vector3();
    private readonly _tmpC = new THREE.Vector3();
    private readonly _candidate: CandidateResult = { score: Infinity, occlusions: 0, angle: 0, sign: 0 };
    private readonly _best: CandidateResult = { score: Infinity, occlusions: 0, angle: 0, sign: 0 };
    private readonly _sameSideBest: CandidateResult = { score: Infinity, occlusions: 0, angle: 0, sign: 0 };

    build(params: CorridorCameraPlanBuild) {
        this._settings = params.settings;
        this._sourcePlanet = this._isEnabled(params.sourcePlanet) ? params.sourcePlanet : undefined;
        this._targetPlanet = this._isEnabled(params.targetPlanet) ? params.targetPlanet : undefined;
        this._count = Math.max(2, Math.floor(params.settings.sampleCount));
        this._ensureCapacity(this._count);
        this._resetStats();

        if (this._sourcePlanet && this._targetPlanet) {
            this._planetAxis.copy(this._targetPlanet.center).sub(this._sourcePlanet.center);
        } else {
            this._planetAxis.set(0, 0, 0);
        }

        for (let index = 0; index < this._count; index++) {
            const progress = index / (this._count - 1);
            const mode = params.modeAt ? params.modeAt(progress) : params.mode;
            const profile = params.settings.profiles[mode];
            params.route.getPoint(progress, this._hero);
            params.route.getTangent(progress, this._tangent).normalize();
            params.route.getUp(progress, this._up).normalize();
            this._stabilizeFrame();
            this._planSample(mode, profile, params.settings, index);
        }

        if (params.startPose) this._copyPoseToIndex(params.startPose, 0);
        if (params.endPose) this._copyPoseToIndex(params.endPose, this._count - 1);
        this.stats.sampleCount = this._count;
        this.stats.selectedSide = this._selectedSide;
        return this;
    }

    sample(progress: number, target: CorridorCameraPose) {
        if (this._count < 2 || !this._settings) return target;
        const value = THREE.MathUtils.clamp(progress, 0, 1);
        if (value <= 0) return this._copyIndexToPose(0, target);
        if (value >= 1) return this._copyIndexToPose(this._count - 1, target);

        const scaled = value * (this._count - 1);
        const index = Math.min(this._count - 2, Math.floor(scaled));
        const local = scaled - index;
        const tension = THREE.MathUtils.clamp(this._settings.smoothing.tension, 0, 1);
        this._sampleVector(this._positions, index, local, tension, target.position);
        this._sampleVector(this._lookAts, index, local, tension, target.lookAt);
        this._sampleVector(this._ups, index, local, tension, target.up).normalize();
        target.fov = this._sampleScalar(this._fovs, index, local, tension);
        return target;
    }

    private _planSample(
        mode: CorridorCameraMode,
        profile: CorridorCameraProfile,
        settings: CorridorCameraPlannerSettings,
        index: number,
    ) {
        const includeBothPlanets = mode !== "planetSide" && mode !== "capture";
        const frameSourcePlanet = mode !== "planetSide" && mode !== "capture";
        const frameTargetPlanet = includeBothPlanets || mode === "capture";
        let framingRadius = this._buildFramingSphere(
            settings.heroFramingRadius,
            frameSourcePlanet,
            frameTargetPlanet,
        );
        framingRadius += Math.abs(profile.lookAhead);
        const halfVerticalFov = THREE.MathUtils.degToRad(profile.fov * 0.5);
        const halfHorizontalFov = Math.atan(Math.tan(halfVerticalFov) * Math.max(0.1, settings.aspect));
        const limitingHalfFov = Math.max(0.05, Math.min(halfVerticalFov, halfHorizontalFov));
        const framingDistance = framingRadius > 0
            ? framingRadius / Math.sin(limitingHalfFov) * profile.framingPadding
            : 0;

        this._baseOffset.copy(this._tangent).multiplyScalar(-profile.distance)
            .addScaledVector(this._up, profile.height)
            .addScaledVector(this._right, profile.lateral);
        if (mode === "planetSide" || mode === "planetAim") {
            this._baseOffset.addScaledVector(this._right, profile.distance * 0.65);
            this._baseOffset.addScaledVector(this._tangent, profile.distance * 0.72);
        }
        const requiredDistance = Math.max(profile.distance, framingDistance);
        if (this._baseOffset.lengthSq() < EPSILON) this._baseOffset.copy(this._right);
        this._baseOffset.setLength(Math.max(requiredDistance, this._baseOffset.length()));

        this._lookAts[index].copy(this._framingCenter).addScaledVector(this._tangent, profile.lookAhead);
        this._chooseVisiblePosition(settings, this._lookAts[index], index, includeBothPlanets);
        this._positions[index].copy(this._bestPosition);
        this._ups[index].copy(this._up);
        this._fovs[index] = profile.fov;
    }

    private _chooseVisiblePosition(
        settings: CorridorCameraPlannerSettings,
        lookAt: THREE.Vector3,
        index: number,
        includeBothPlanets: boolean,
    ) {
        const axisAvailable = this._planetAxis.lengthSq() > EPSILON;
        if (axisAvailable) this._planetAxis.normalize();
        else this._planetAxis.copy(this._tangent);

        this._axialOffset.copy(this._planetAxis).multiplyScalar(this._baseOffset.dot(this._planetAxis));
        this._radialOffset.copy(this._baseOffset).sub(this._axialOffset);
        if (this._radialOffset.lengthSq() < EPSILON) {
            this._radialOffset.copy(this._up).addScaledVector(this._right, 0.35)
                .addScaledVector(this._planetAxis, -this._up.dot(this._planetAxis));
        }
        if (this._radialOffset.lengthSq() < EPSILON) {
            this._radialOffset.copy(this._right)
                .addScaledVector(this._planetAxis, -this._right.dot(this._planetAxis));
        }
        this._radialOffset.normalize().multiplyScalar(Math.max(
            this._baseOffset.length() * 0.42,
            this._radialOffset.length(),
        ));
        this._best.score = Infinity;
        this._sameSideBest.score = Infinity;
        const angularStep = Math.max(1e-4, settings.occlusion.angularStep);
        const maxSteps = Math.max(0, Math.ceil(settings.occlusion.maxAngle / angularStep));
        const attempts = Math.max(1, Math.floor(settings.occlusion.radialAttempts));
        const previousSide = this._selectedSide;

        for (let radialAttempt = 0; radialAttempt < attempts; radialAttempt++) {
            const radialScale = Math.pow(Math.max(1, settings.occlusion.radialGrowth), radialAttempt);
            for (let step = 0; step <= maxSteps; step++) {
                if (step === 0) {
                    this._evaluateCandidate(0, 0, radialScale, settings, lookAt, index, includeBothPlanets);
                    this._considerCandidate(previousSide);
                    continue;
                }
                const angle = Math.min(settings.occlusion.maxAngle, angularStep * step);
                this._evaluateCandidate(angle, 1, radialScale, settings, lookAt, index, includeBothPlanets);
                this._considerCandidate(previousSide);
                this._evaluateCandidate(-angle, -1, radialScale, settings, lookAt, index, includeBothPlanets);
                this._considerCandidate(previousSide);
            }
            if (this._best.occlusions === 0) break;
        }

        if (
            previousSide !== 0
            && this._best.sign !== previousSide
            && this._sameSideBest.score < Infinity
            && this._sameSideBest.occlusions === 0
            && this._sameSideBest.score <= this._best.score * (1 + settings.occlusion.sideSwitchImprovement)
        ) {
            this._copyCandidate(this._sameSideBest, this._best);
            this._bestPosition.copy(this._tmpC);
        }

        if (this._best.occlusions > 0) this.stats.forcedOcclusionCount++;
        if (this._best.sign !== 0 && previousSide !== 0 && this._best.sign !== previousSide) {
            this.stats.sideSwitchCount++;
        }
        if (this._best.sign !== 0) this._selectedSide = this._best.sign;
        this._selectedAngle = this._best.angle;
    }

    private _evaluateCandidate(
        angle: number,
        sign: -1 | 0 | 1,
        radialScale: number,
        settings: CorridorCameraPlannerSettings,
        lookAt: THREE.Vector3,
        index: number,
        includeBothPlanets: boolean,
    ) {
        this._candidateRadial.copy(this._radialOffset)
            .multiplyScalar(radialScale)
            .applyAxisAngle(this._planetAxis, angle);
        this._candidatePosition.copy(lookAt).add(this._axialOffset).add(this._candidateRadial);
        const occlusions = this._countOcclusions(
            this._candidatePosition,
            this._hero,
            settings,
            includeBothPlanets,
        );
        if (occlusions > 0) this.stats.occludedCandidateCount++;

        let score = Math.abs(angle) + (radialScale - 1) * 0.22 + occlusions * OCCLUSION_PENALTY;
        if (index > 0) {
            score += this._candidatePosition.distanceToSquared(this._positions[index - 1])
                / Math.max(1, this._baseOffset.lengthSq()) * 0.18;
        }
        if (this._selectedSide !== 0 && sign !== 0 && sign !== this._selectedSide) {
            score += settings.occlusion.sideHysteresis;
        }
        score += Math.abs(angle - this._selectedAngle) * 0.08;
        this._candidate.score = score;
        this._candidate.occlusions = occlusions;
        this._candidate.angle = angle;
        this._candidate.sign = sign;
    }

    private _considerCandidate(previousSide: -1 | 0 | 1) {
        if (this._candidate.score < this._best.score) {
            this._copyCandidate(this._candidate, this._best);
            this._bestPosition.copy(this._candidatePosition);
        }
        if (previousSide !== 0 && this._candidate.sign === previousSide && this._candidate.score < this._sameSideBest.score) {
            this._copyCandidate(this._candidate, this._sameSideBest);
            this._tmpC.copy(this._candidatePosition);
        }
    }

    private _countOcclusions(
        cameraPosition: THREE.Vector3,
        heroPosition: THREE.Vector3,
        settings: CorridorCameraPlannerSettings,
        includeBothPlanets: boolean,
    ) {
        let count = 0;
        if (this._sphereOccludes(cameraPosition, heroPosition, this._sourcePlanet, settings)) count++;
        if (this._sphereOccludes(cameraPosition, heroPosition, this._targetPlanet, settings)) count++;
        if (this._cameraInsideSphere(cameraPosition, this._sourcePlanet, settings.occlusion.spherePadding)) count++;
        if (this._cameraInsideSphere(cameraPosition, this._targetPlanet, settings.occlusion.spherePadding)) count++;
        if (includeBothPlanets && this._sourcePlanet && this._targetPlanet) {
            if (this._sphereHidesSphere(cameraPosition, this._targetPlanet, this._sourcePlanet, settings)) count++;
            if (this._sphereHidesSphere(cameraPosition, this._sourcePlanet, this._targetPlanet, settings)) count++;
        }
        return count;
    }

    private _sphereHidesSphere(
        origin: THREE.Vector3,
        target: CorridorCameraSphere,
        blocker: CorridorCameraSphere,
        settings: CorridorCameraPlannerSettings,
    ) {
        this._line.copy(target.center).sub(origin);
        const segmentLength = this._line.length();
        if (segmentLength < EPSILON) return false;
        this._line.multiplyScalar(1 / segmentLength);
        this._toCenter.copy(blocker.center).sub(origin);
        const projection = THREE.MathUtils.clamp(this._toCenter.dot(this._line), 0, segmentLength);
        if (projection >= segmentLength - target.radius) return false;
        this._closest.copy(origin).addScaledVector(this._line, projection);
        const clearance = blocker.radius + settings.occlusion.spherePadding;
        return this._closest.distanceToSquared(blocker.center) < clearance * clearance;
    }

    private _sphereOccludes(
        origin: THREE.Vector3,
        target: THREE.Vector3,
        sphere: CorridorCameraSphere | undefined,
        settings: CorridorCameraPlannerSettings,
    ) {
        if (!sphere) return false;
        this._line.copy(target).sub(origin);
        const segmentLength = this._line.length();
        if (segmentLength < EPSILON) return false;
        this._line.multiplyScalar(1 / segmentLength);
        this._toCenter.copy(sphere.center).sub(origin);
        const projection = THREE.MathUtils.clamp(this._toCenter.dot(this._line), 0, segmentLength);
        this._closest.copy(origin).addScaledVector(this._line, projection);
        const clearance = Math.max(0, sphere.radius + settings.occlusion.spherePadding);
        if (this._closest.distanceToSquared(sphere.center) >= clearance * clearance) return false;
        return projection < segmentLength - Math.max(
            settings.occlusion.heroEndpointAllowance,
            settings.heroFramingRadius,
        );
    }

    private _cameraInsideSphere(
        position: THREE.Vector3,
        sphere: CorridorCameraSphere | undefined,
        padding: number,
    ) {
        if (!sphere) return false;
        const radius = Math.max(0, sphere.radius + padding);
        return position.distanceToSquared(sphere.center) < radius * radius;
    }

    private _buildFramingSphere(
        heroRadius: number,
        includeSourcePlanet: boolean,
        includeTargetPlanet: boolean,
    ) {
        this._framingCenter.copy(this._hero);
        let radius = Math.max(0, heroRadius);
        if (includeSourcePlanet && this._sourcePlanet) radius = this._mergeFramingSphere(this._sourcePlanet, radius);
        if (includeTargetPlanet && this._targetPlanet) radius = this._mergeFramingSphere(this._targetPlanet, radius);
        return radius;
    }

    private _mergeFramingSphere(sphere: CorridorCameraSphere, currentRadius: number) {
        this._tmpA.copy(sphere.center).sub(this._framingCenter);
        const distance = this._tmpA.length();
        const incomingRadius = Math.max(0, sphere.radius);
        if (distance + incomingRadius <= currentRadius) return currentRadius;
        if (distance + currentRadius <= incomingRadius) {
            this._framingCenter.copy(sphere.center);
            return incomingRadius;
        }
        if (distance < EPSILON) return Math.max(currentRadius, incomingRadius);
        const mergedRadius = (currentRadius + distance + incomingRadius) * 0.5;
        this._framingCenter.addScaledVector(this._tmpA, (mergedRadius - currentRadius) / distance);
        return mergedRadius;
    }

    private _stabilizeFrame() {
        if (this._tangent.lengthSq() < EPSILON) this._tangent.set(0, 0, -1);
        if (this._up.lengthSq() < EPSILON) this._up.set(0, 1, 0);
        this._up.addScaledVector(this._tangent, -this._up.dot(this._tangent));
        if (this._up.lengthSq() < EPSILON) {
            this._up.set(0, 1, 0).addScaledVector(this._tangent, -this._tangent.y);
        }
        if (this._up.lengthSq() < EPSILON) {
            this._up.set(1, 0, 0).addScaledVector(this._tangent, -this._tangent.x);
        }
        this._up.normalize();
        this._right.crossVectors(this._tangent, this._up).normalize();
        this._up.crossVectors(this._right, this._tangent).normalize();
    }

    private _sampleVector(
        values: THREE.Vector3[],
        index: number,
        t: number,
        tension: number,
        target: THREE.Vector3,
    ) {
        const p0 = values[index];
        const p1 = values[index + 1];
        const previous = values[Math.max(0, index - 1)];
        const next = values[Math.min(this._count - 1, index + 2)];
        const scale = (1 - tension) * 0.5;
        this._tmpA.copy(p1).sub(previous).multiplyScalar(scale);
        this._tmpB.copy(next).sub(p0).multiplyScalar(scale);
        const t2 = t * t;
        const t3 = t2 * t;
        return target.copy(p0).multiplyScalar(2 * t3 - 3 * t2 + 1)
            .addScaledVector(this._tmpA, t3 - 2 * t2 + t)
            .addScaledVector(p1, -2 * t3 + 3 * t2)
            .addScaledVector(this._tmpB, t3 - t2);
    }

    private _sampleScalar(values: number[], index: number, t: number, tension: number) {
        const p0 = values[index];
        const p1 = values[index + 1];
        const previous = values[Math.max(0, index - 1)];
        const next = values[Math.min(this._count - 1, index + 2)];
        const scale = (1 - tension) * 0.5;
        const m0 = (p1 - previous) * scale;
        const m1 = (next - p0) * scale;
        const t2 = t * t;
        const t3 = t2 * t;
        return p0 * (2 * t3 - 3 * t2 + 1)
            + m0 * (t3 - 2 * t2 + t)
            + p1 * (-2 * t3 + 3 * t2)
            + m1 * (t3 - t2);
    }

    private _copyPoseToIndex(pose: CorridorCameraPose, index: number) {
        this._positions[index].copy(pose.position);
        this._lookAts[index].copy(pose.lookAt);
        this._ups[index].copy(pose.up).normalize();
        this._fovs[index] = pose.fov;
    }

    private _copyIndexToPose(index: number, target: CorridorCameraPose) {
        target.position.copy(this._positions[index]);
        target.lookAt.copy(this._lookAts[index]);
        target.up.copy(this._ups[index]);
        target.fov = this._fovs[index];
        return target;
    }

    private _ensureCapacity(count: number) {
        while (this._positions.length < count) {
            this._positions.push(new THREE.Vector3());
            this._lookAts.push(new THREE.Vector3());
            this._ups.push(new THREE.Vector3(0, 1, 0));
            this._fovs.push(50);
        }
    }

    private _isEnabled(sphere: CorridorCameraSphere | undefined): sphere is CorridorCameraSphere {
        return Boolean(sphere && sphere.enabled !== false && sphere.radius > 0);
    }

    private _copyCandidate(source: CandidateResult, target: CandidateResult) {
        target.score = source.score;
        target.occlusions = source.occlusions;
        target.angle = source.angle;
        target.sign = source.sign;
    }

    private _resetStats() {
        this.stats.sampleCount = 0;
        this.stats.occludedCandidateCount = 0;
        this.stats.forcedOcclusionCount = 0;
        this.stats.sideSwitchCount = 0;
        this.stats.selectedSide = 0;
    }
}
