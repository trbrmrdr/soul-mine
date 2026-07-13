import * as THREE from "three";
import type {
    CorridorCameraMode,
    CorridorCameraPlanBuild,
    CorridorCameraPlannerSettings,
    CorridorCameraPlannerStats,
    CorridorCameraPose,
    CorridorCameraProfile,
    CorridorCameraRouteSampler,
    CorridorCameraSphere,
} from "./CorridorCameraTypes";

const EPSILON = 1e-8;
const OCCLUSION_PENALTY = 1e6;
const REVERSED_AXIS_DOT = -0.5;

type ShotCandidate = {
    score: number;
    occlusions: number;
    angle: number;
    radialScale: number;
    sign: -1 | 0 | 1;
};

/**
 * Строит единый camera-shot после hero-route. Сторона оси планет выбирается
 * интегрально для всего пути, а не отдельным greedy-решением для каждого sample.
 */
export class CorridorVisibilityCameraPlanner {
    readonly stats: CorridorCameraPlannerStats = {
        sampleCount: 0,
        occludedCandidateCount: 0,
        forcedOcclusionCount: 0,
        sideSwitchCount: 0,
        selectedSide: 0,
        selectedAngle: 0,
        selectedRadialScale: 1,
        safetyCorrectionCount: 0,
    };

    private readonly _positions: THREE.Vector3[] = [];
    private readonly _lookAts: THREE.Vector3[] = [];
    private readonly _ups: THREE.Vector3[] = [];
    private readonly _fovs: number[] = [];
    private readonly _railLookAts: THREE.Vector3[] = [];
    private readonly _railUps: THREE.Vector3[] = [];
    private readonly _railFovs: number[] = [];
    private readonly _surfacePositions: THREE.Vector3[] = [];
    private readonly _surfaceLookAts: THREE.Vector3[] = [];
    private readonly _surfaceUps: THREE.Vector3[] = [];
    private readonly _surfaceFovs: number[] = [];
    private readonly _captureWeights: number[] = [];
    private readonly _startBlendWeights: number[] = [];
    private readonly _heroes: THREE.Vector3[] = [];
    private readonly _preferredOffsets: THREE.Vector3[] = [];
    private readonly _axialOffsets: number[] = [];
    private readonly _radialLengths: number[] = [];
    private readonly _includeBothPlanets: boolean[] = [];

    private _count = 0;
    private _settings: CorridorCameraPlannerSettings | null = null;
    private _sourcePlanet?: CorridorCameraSphere;
    private _targetPlanet?: CorridorCameraSphere;
    private _selectedSide: -1 | 0 | 1 = 0;
    private _selectedAngle = 0;
    private _selectedRadialScale = 1;
    private _hasWorldRadialDirection = false;

    private readonly _hero = new THREE.Vector3();
    private readonly _tangent = new THREE.Vector3();
    private readonly _up = new THREE.Vector3();
    private readonly _right = new THREE.Vector3();
    private readonly _planetAxis = new THREE.Vector3();
    private readonly _previousAxis = new THREE.Vector3();
    private readonly _worldRadialDirection = new THREE.Vector3();
    private readonly _initialRadialDirection = new THREE.Vector3();
    private readonly _selectedRadialDirection = new THREE.Vector3();
    private readonly _framingCenter = new THREE.Vector3();
    private readonly _pairFramingCenter = new THREE.Vector3();
    private readonly _targetFramingCenter = new THREE.Vector3();
    private readonly _baseOffset = new THREE.Vector3();
    private readonly _candidatePosition = new THREE.Vector3();
    private readonly _candidateRadial = new THREE.Vector3();
    private readonly _preferredRadial = new THREE.Vector3();
    private readonly _line = new THREE.Vector3();
    private readonly _toCenter = new THREE.Vector3();
    private readonly _closest = new THREE.Vector3();
    private readonly _previousCandidatePosition = new THREE.Vector3();
    private readonly _previousCandidateDelta = new THREE.Vector3();
    private readonly _candidateDelta = new THREE.Vector3();
    private readonly _tmpA = new THREE.Vector3();
    private readonly _tmpB = new THREE.Vector3();
    private readonly _tmpC = new THREE.Vector3();
    private readonly _candidate: ShotCandidate = {
        score: Infinity,
        occlusions: 0,
        angle: 0,
        radialScale: 1,
        sign: 0,
    };
    private readonly _best: ShotCandidate = {
        score: Infinity,
        occlusions: 0,
        angle: 0,
        radialScale: 1,
        sign: 0,
    };

    build(params: CorridorCameraPlanBuild) {
        this._settings = params.settings;
        this._sourcePlanet = this._isEnabled(params.sourcePlanet) ? params.sourcePlanet : undefined;
        this._targetPlanet = this._isEnabled(params.targetPlanet) ? params.targetPlanet : undefined;
        this._count = Math.max(2, Math.floor(params.settings.sampleCount));
        this._ensureCapacity(this._count);
        this._resetStats();
        this._resolvePlanetAxis(params.route);
        this._prepareContinuityForAxis();
        this._prepareStartBlendWeights(params.settings);

        for (let index = 0; index < this._count; index++) {
            const progress = index / (this._count - 1);
            const mode = params.modeAt ? params.modeAt(progress) : params.mode;
            const captureWeight = this._captureWeightAt(params, progress, mode);
            const profile = params.settings.profiles[mode];
            params.route.getPoint(progress, this._hero);
            params.route.getTangent(progress, this._tangent).normalize();
            params.route.getUp(progress, this._up).normalize();
            this._stabilizeFrame();
            this._planFramingSample(mode, captureWeight, profile, params.settings, index);
            this._buildLocalSurfacePose(params.settings.profiles.capture, index);
        }

        this._composePoseChannels(params.startPose, params.endPose);
        this._resolveInitialRadialDirection(params.startPose);
        const previousSide = this._selectedSide;
        this._selectShotCandidate(params.settings, params.startPose, params.endPose);
        this._writeSelectedRail(params.startPose, params.endPose);
        this._storeContinuityAtEnd(params.endPose);
        this._previousAxis.copy(this._planetAxis);

        if (
            previousSide !== 0
            && this._selectedSide !== 0
            && previousSide !== this._selectedSide
        ) {
            this.stats.sideSwitchCount = 1;
        }
        this.stats.sampleCount = this._count;
        this.stats.selectedSide = this._selectedSide;
        this.stats.selectedAngle = this._selectedAngle;
        this.stats.selectedRadialScale = this._selectedRadialScale;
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
        this._ensureOutsideSafetySpheres(target.position, false);
        this._sampleVector(this._lookAts, index, local, tension, target.lookAt);
        this._sampleVector(this._ups, index, local, tension, target.up).normalize();
        target.fov = this._sampleScalar(this._fovs, index, local, tension);
        return target;
    }

    /** Сбрасывает только route-level continuity, не затрагивая уже построенный shot. */
    resetContinuity() {
        this._hasWorldRadialDirection = false;
        this._worldRadialDirection.set(0, 0, 0);
        this._previousAxis.set(0, 0, 0);
        this._selectedSide = 0;
        this._selectedAngle = 0;
        this._selectedRadialScale = 1;
    }

    private _planFramingSample(
        mode: CorridorCameraMode,
        captureWeight: number,
        profile: CorridorCameraProfile,
        settings: CorridorCameraPlannerSettings,
        index: number,
    ) {
        const inSurfaceHandoff = captureWeight >= 1 - 1e-5 || mode === "planetSide";
        const includeBothPlanets = !inSurfaceHandoff;
        const sourceInterestWeight = mode === "planetSide" ? 0 : 1 - captureWeight;
        const targetInterestWeight = mode === "planetSide" ? captureWeight : 1;
        let framingRadius = this._buildFramingSphere(
            settings.heroFramingRadius,
            sourceInterestWeight,
            targetInterestWeight,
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

        this._heroes[index].copy(this._hero);
        this._railLookAts[index].copy(this._framingCenter).addScaledVector(this._tangent, profile.lookAhead);
        this._railUps[index].copy(this._up);
        this._railFovs[index] = profile.fov;
        this._captureWeights[index] = captureWeight;
        this._preferredOffsets[index].copy(this._baseOffset);
        this._includeBothPlanets[index] = includeBothPlanets;

        // Framing distance expands the stable radial rail, not the local tangent
        // component. Scaling the entire artistic offset made axial flip sign and
        // jump by thousands of units when the hero turned around a planet.
        const axialLimit = Math.max(1, profile.distance * 0.9);
        const axial = THREE.MathUtils.clamp(
            this._baseOffset.dot(this._planetAxis),
            -axialLimit,
            axialLimit,
        );
        this._axialOffsets[index] = axial;
        this._preferredRadial.copy(this._baseOffset).addScaledVector(this._planetAxis, -axial);
        const preferredRadialLength = this._preferredRadial.length();
        const framingRadialLength = Math.sqrt(Math.max(
            1,
            requiredDistance * requiredDistance - axial * axial,
        ));
        this._radialLengths[index] = Math.max(
            framingRadialLength,
            preferredRadialLength,
            1,
        );
    }

    private _buildLocalSurfacePose(profile: CorridorCameraProfile, index: number) {
        this._surfacePositions[index].copy(this._hero)
            .addScaledVector(this._tangent, -profile.distance)
            .addScaledVector(this._up, profile.height)
            .addScaledVector(this._right, profile.lateral);
        this._surfaceLookAts[index].copy(this._hero).addScaledVector(this._tangent, profile.lookAhead);
        this._surfaceUps[index].copy(this._up);
        this._surfaceFovs[index] = profile.fov;
    }

    private _composePoseChannels(startPose?: CorridorCameraPose, endPose?: CorridorCameraPose) {
        for (let index = 0; index < this._count; index++) {
            const captureWeight = this._captureWeights[index];
            this._lookAts[index].copy(this._railLookAts[index])
                .lerp(this._surfaceLookAts[index], captureWeight);
            this._ups[index].copy(this._railUps[index]).lerp(this._surfaceUps[index], captureWeight);
            if (this._ups[index].lengthSq() < EPSILON) this._ups[index].copy(this._surfaceUps[index]);
            this._ups[index].normalize();
            this._fovs[index] = THREE.MathUtils.lerp(
                this._railFovs[index],
                this._surfaceFovs[index],
                captureWeight,
            );

            if (startPose) {
                const startBlendWeight = this._startBlendWeights[index];
                this._lookAts[index].lerpVectors(startPose.lookAt, this._lookAts[index], startBlendWeight);
                this._ups[index].lerpVectors(startPose.up, this._ups[index], startBlendWeight);
                if (this._ups[index].lengthSq() < EPSILON) this._ups[index].copy(startPose.up);
                this._ups[index].normalize();
                this._fovs[index] = THREE.MathUtils.lerp(startPose.fov, this._fovs[index], startBlendWeight);
            }
        }
        if (startPose) this._copyPoseChannelsToIndex(startPose, 0);
        if (endPose) this._copyPoseChannelsToIndex(endPose, this._count - 1);
    }

    private _selectShotCandidate(
        settings: CorridorCameraPlannerSettings,
        startPose?: CorridorCameraPose,
        endPose?: CorridorCameraPose,
    ) {
        this._best.score = Infinity;
        const angularStep = Math.max(1e-4, settings.occlusion.angularStep);
        const maxSteps = Math.max(0, Math.ceil(settings.occlusion.maxAngle / angularStep));
        const attempts = Math.max(1, Math.floor(settings.occlusion.radialAttempts));

        for (let radialAttempt = 0; radialAttempt < attempts; radialAttempt++) {
            const radialScale = Math.pow(Math.max(1, settings.occlusion.radialGrowth), radialAttempt);
            this._evaluateShotCandidate(0, 0, radialScale, settings, startPose, endPose);
            this._considerShotCandidate();
            for (let step = 1; step <= maxSteps; step++) {
                const angle = Math.min(settings.occlusion.maxAngle, angularStep * step);
                this._evaluateShotCandidate(angle, 1, radialScale, settings, startPose, endPose);
                this._considerShotCandidate();
                this._evaluateShotCandidate(-angle, -1, radialScale, settings, startPose, endPose);
                this._considerShotCandidate();
            }
            if (this._best.occlusions === 0) break;
        }

        this._selectedSide = this._best.sign !== 0 ? this._best.sign : this._selectedSide;
        this._selectedAngle = this._best.angle;
        this._selectedRadialScale = this._best.radialScale;
        this._selectedRadialDirection.copy(this._initialRadialDirection)
            .applyAxisAngle(this._planetAxis, this._selectedAngle)
            .normalize();
        this.stats.forcedOcclusionCount = this._best.occlusions;
    }

    private _evaluateShotCandidate(
        angle: number,
        sign: -1 | 0 | 1,
        radialScale: number,
        settings: CorridorCameraPlannerSettings,
        startPose?: CorridorCameraPose,
        endPose?: CorridorCameraPose,
    ) {
        this._candidateRadial.copy(this._initialRadialDirection)
            .applyAxisAngle(this._planetAxis, angle)
            .normalize();
        let occlusions = 0;
        let preferredDirectionCost = 0;
        let pathLength = 0;
        let curvatureCost = 0;
        let averageDistance = 0;
        this._previousCandidateDelta.set(0, 0, 0);

        for (let index = 0; index < this._count; index++) {
            this._candidatePositionFor(
                index,
                this._candidateRadial,
                radialScale,
                this._candidatePosition,
                startPose,
                endPose,
            );
            occlusions += this._countOcclusions(
                this._candidatePosition,
                this._heroes[index],
                settings,
                this._includeBothPlanets[index],
            );

            this._preferredRadial.copy(this._preferredOffsets[index])
                .addScaledVector(this._planetAxis, -this._preferredOffsets[index].dot(this._planetAxis));
            if (this._preferredRadial.lengthSq() > EPSILON) {
                this._preferredRadial.normalize();
                preferredDirectionCost += (
                    1 - THREE.MathUtils.clamp(this._preferredRadial.dot(this._candidateRadial), -1, 1)
                ) * (1 - this._captureWeights[index]);
            }
            averageDistance += this._preferredOffsets[index].length();

            if (index > 0) {
                this._candidateDelta.copy(this._candidatePosition).sub(this._previousCandidatePosition);
                pathLength += this._candidateDelta.length();
                if (
                    index > 1
                    && this._candidateDelta.lengthSq() > EPSILON
                    && this._previousCandidateDelta.lengthSq() > EPSILON
                ) {
                    this._tmpA.copy(this._candidateDelta).normalize();
                    this._tmpB.copy(this._previousCandidateDelta).normalize();
                    curvatureCost += 1 - THREE.MathUtils.clamp(this._tmpA.dot(this._tmpB), -1, 1);
                }
                this._previousCandidateDelta.copy(this._candidateDelta);
            }
            this._previousCandidatePosition.copy(this._candidatePosition);
        }

        if (occlusions > 0) this.stats.occludedCandidateCount++;
        const count = Math.max(1, this._count);
        averageDistance = Math.max(1, averageDistance / count);
        let score = occlusions * OCCLUSION_PENALTY
            + Math.abs(angle) * 0.8
            + (radialScale - 1) * 0.35
            + preferredDirectionCost / count * 0.24
            + curvatureCost / count * 0.16
            + pathLength / (averageDistance * count) * 0.03;

        if (this._hasWorldRadialDirection) {
            this._tmpA.copy(this._worldRadialDirection)
                .addScaledVector(this._planetAxis, -this._worldRadialDirection.dot(this._planetAxis));
            if (this._tmpA.lengthSq() > EPSILON) {
                this._tmpA.normalize();
                score += (1 - THREE.MathUtils.clamp(this._tmpA.dot(this._candidateRadial), -1, 1))
                    * settings.occlusion.sideHysteresis;
            }
        }
        if (this._selectedSide !== 0 && sign !== 0 && sign !== this._selectedSide) {
            score += settings.occlusion.sideHysteresis + settings.occlusion.sideSwitchImprovement;
        }

        this._candidate.score = score;
        this._candidate.occlusions = occlusions;
        this._candidate.angle = angle;
        this._candidate.radialScale = radialScale;
        this._candidate.sign = sign;
    }

    private _considerShotCandidate() {
        if (this._candidate.score >= this._best.score) return;
        this._copyCandidate(this._candidate, this._best);
    }

    private _writeSelectedRail(startPose?: CorridorCameraPose, endPose?: CorridorCameraPose) {
        for (let index = 0; index < this._count; index++) {
            this._candidatePositionFor(
                index,
                this._selectedRadialDirection,
                this._selectedRadialScale,
                this._positions[index],
                startPose,
                endPose,
            );
            if (!(index === 0 && startPose) && !(index === this._count - 1 && endPose)) {
                this._ensureOutsideSafetySpheres(this._positions[index], true);
            }
        }
        if (startPose) this._copyPoseToIndex(startPose, 0);
        if (endPose) this._copyPoseToIndex(endPose, this._count - 1);
    }

    private _candidatePositionFor(
        index: number,
        radialDirection: THREE.Vector3,
        radialScale: number,
        target: THREE.Vector3,
        startPose?: CorridorCameraPose,
        endPose?: CorridorCameraPose,
    ) {
        target.copy(this._railLookAts[index])
            .addScaledVector(this._planetAxis, this._axialOffsets[index])
            .addScaledVector(radialDirection, this._radialLengths[index] * radialScale);
        target.lerp(this._surfacePositions[index], this._captureWeights[index]);
        if (startPose) target.lerpVectors(startPose.position, target, this._startBlendWeights[index]);
        if (index === this._count - 1 && endPose) target.copy(endPose.position);
        return target;
    }

    private _captureWeightAt(
        params: CorridorCameraPlanBuild,
        progress: number,
        mode: CorridorCameraMode,
    ) {
        if (params.captureWeight === undefined) return mode === "capture" ? 1 : 0;
        const raw = typeof params.captureWeight === "function"
            ? params.captureWeight(progress)
            : params.captureWeight;
        return Number.isFinite(raw) ? THREE.MathUtils.clamp(raw, 0, 1) : 0;
    }

    private _prepareStartBlendWeights(settings: CorridorCameraPlannerSettings) {
        const configuredFraction = settings.smoothing.startPoseBlendFraction;
        const fraction = Number.isFinite(configuredFraction)
            ? THREE.MathUtils.clamp(configuredFraction as number, 0, 0.5)
            : 0.12;
        const blendNodeCount = Math.min(
            this._count - 1,
            Math.max(2, Math.round((this._count - 1) * fraction)),
        );
        for (let index = 0; index < this._count; index++) {
            const linearWeight = THREE.MathUtils.clamp(index / blendNodeCount, 0, 1);
            this._startBlendWeights[index] = linearWeight * linearWeight * (3 - 2 * linearWeight);
        }
    }

    private _resolvePlanetAxis(route: CorridorCameraRouteSampler) {
        if (this._sourcePlanet && this._targetPlanet) {
            this._planetAxis.copy(this._targetPlanet.center).sub(this._sourcePlanet.center);
        } else {
            route.getTangent(0, this._planetAxis);
        }
        if (this._planetAxis.lengthSq() < EPSILON) this._planetAxis.set(0, 0, -1);
        this._planetAxis.normalize();
    }

    private _prepareContinuityForAxis() {
        if (this._previousAxis.lengthSq() < EPSILON) return;
        const axisDot = this._previousAxis.dot(this._planetAxis);
        if (axisDot <= REVERSED_AXIS_DOT) {
            this._hasWorldRadialDirection = false;
            this._worldRadialDirection.set(0, 0, 0);
            this._selectedSide = 0;
            this._selectedAngle = 0;
            this._selectedRadialScale = 1;
            return;
        }
        if (!this._hasWorldRadialDirection) return;
        this._tmpA.copy(this._worldRadialDirection)
            .addScaledVector(this._planetAxis, -this._worldRadialDirection.dot(this._planetAxis));
        if (this._tmpA.lengthSq() < EPSILON) {
            this._hasWorldRadialDirection = false;
            this._worldRadialDirection.set(0, 0, 0);
        } else {
            this._worldRadialDirection.copy(this._tmpA).normalize();
        }
    }

    private _resolveInitialRadialDirection(startPose?: CorridorCameraPose) {
        if (startPose && this._radialFromPose(startPose, true, this._initialRadialDirection)) return;
        if (this._hasWorldRadialDirection) {
            this._initialRadialDirection.copy(this._worldRadialDirection)
                .addScaledVector(this._planetAxis, -this._worldRadialDirection.dot(this._planetAxis));
            if (this._initialRadialDirection.lengthSq() > EPSILON) {
                this._initialRadialDirection.normalize();
                return;
            }
        }
        this._initialRadialDirection.copy(this._preferredOffsets[0])
            .addScaledVector(this._planetAxis, -this._preferredOffsets[0].dot(this._planetAxis));
        if (this._initialRadialDirection.lengthSq() < EPSILON) {
            this._initialRadialDirection.copy(this._ups[0])
                .addScaledVector(this._planetAxis, -this._ups[0].dot(this._planetAxis));
        }
        if (this._initialRadialDirection.lengthSq() < EPSILON) {
            this._initialRadialDirection.set(1, 0, 0)
                .addScaledVector(this._planetAxis, -this._planetAxis.x);
        }
        if (this._initialRadialDirection.lengthSq() < EPSILON) {
            this._initialRadialDirection.set(0, 1, 0)
                .addScaledVector(this._planetAxis, -this._planetAxis.y);
        }
        this._initialRadialDirection.normalize();
    }

    private _storeContinuityAtEnd(endPose?: CorridorCameraPose) {
        if (endPose && this._radialFromPose(endPose, false, this._worldRadialDirection)) {
            this._hasWorldRadialDirection = true;
            return;
        }
        this._worldRadialDirection.copy(this._selectedRadialDirection);
        this._hasWorldRadialDirection = this._worldRadialDirection.lengthSq() > EPSILON;
    }

    private _radialFromPose(
        pose: CorridorCameraPose,
        useSource: boolean,
        target: THREE.Vector3,
    ) {
        const sphere = useSource ? this._sourcePlanet : this._targetPlanet;
        if (sphere) target.copy(pose.position).sub(sphere.center);
        else target.copy(pose.position).sub(useSource ? this._lookAts[0] : this._lookAts[this._count - 1]);
        target.addScaledVector(this._planetAxis, -target.dot(this._planetAxis));
        if (target.lengthSq() < EPSILON) return false;
        target.normalize();
        return true;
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

    private _ensureOutsideSafetySpheres(position: THREE.Vector3, trackCorrection: boolean) {
        if (!this._settings) return;
        let corrected = false;
        for (let pass = 0; pass < 6; pass++) {
            let changed = false;
            changed = this._pushOutsideSphere(
                position,
                this._sourcePlanet,
                this._settings.occlusion.spherePadding,
            ) || changed;
            changed = this._pushOutsideSphere(
                position,
                this._targetPlanet,
                this._settings.occlusion.spherePadding,
            ) || changed;
            corrected = corrected || changed;
            if (!changed) break;
        }
        if (
            this._cameraInsideSphere(position, this._sourcePlanet, this._settings.occlusion.spherePadding)
            || this._cameraInsideSphere(position, this._targetPlanet, this._settings.occlusion.spherePadding)
        ) {
            this._pushOutsideOverlappingSafetySpheres(position, this._settings.occlusion.spherePadding);
            corrected = true;
        }
        if (trackCorrection && corrected) {
            this.stats.safetyCorrectionCount = (this.stats.safetyCorrectionCount || 0) + 1;
        }
    }

    private _pushOutsideOverlappingSafetySpheres(position: THREE.Vector3, padding: number) {
        if (!this._sourcePlanet || !this._targetPlanet) {
            this._pushOutsideSphere(position, this._sourcePlanet || this._targetPlanet, padding);
            return;
        }
        this._tmpA.copy(this._sourcePlanet.center).add(this._targetPlanet.center).multiplyScalar(0.5);
        const sourceClearance = this._tmpA.distanceTo(this._sourcePlanet.center)
            + this._sourcePlanet.radius + padding;
        const targetClearance = this._tmpA.distanceTo(this._targetPlanet.center)
            + this._targetPlanet.radius + padding;
        this._tmpB.copy(this._selectedRadialDirection)
            .addScaledVector(this._planetAxis, -this._selectedRadialDirection.dot(this._planetAxis));
        if (this._tmpB.lengthSq() < EPSILON) this._tmpB.copy(this._initialRadialDirection);
        if (this._tmpB.lengthSq() < EPSILON) this._tmpB.set(0, 1, 0);
        position.copy(this._tmpA).add(this._tmpB.setLength(Math.max(sourceClearance, targetClearance) + 1e-4));
    }

    private _pushOutsideSphere(
        position: THREE.Vector3,
        sphere: CorridorCameraSphere | undefined,
        padding: number,
    ) {
        if (!sphere) return false;
        const radius = Math.max(0, sphere.radius + padding);
        this._tmpC.copy(position).sub(sphere.center);
        if (this._tmpC.lengthSq() >= radius * radius) return false;
        if (this._tmpC.lengthSq() < EPSILON) this._tmpC.copy(this._selectedRadialDirection);
        if (this._tmpC.lengthSq() < EPSILON) this._tmpC.set(0, 1, 0);
        position.copy(sphere.center).add(this._tmpC.setLength(radius + 1e-4));
        return true;
    }

    private _buildFramingSphere(
        heroRadius: number,
        sourcePlanetWeight: number,
        targetPlanetWeight: number,
    ) {
        const sourceWeight = THREE.MathUtils.clamp(sourcePlanetWeight, 0, 1);
        const targetWeight = THREE.MathUtils.clamp(targetPlanetWeight, 0, 1);
        if (!this._sourcePlanet && !this._targetPlanet) {
            this._framingCenter.copy(this._hero);
            return Math.max(0, heroRadius);
        }

        let pairRadius = Math.max(0, heroRadius);
        this._framingCenter.copy(this._hero);
        if (this._sourcePlanet) {
            pairRadius = this._mergeFramingValues(
                this._sourcePlanet.center,
                Math.max(0, this._sourcePlanet.radius),
                pairRadius,
            );
        }
        if (this._targetPlanet) {
            pairRadius = this._mergeFramingValues(
                this._targetPlanet.center,
                Math.max(0, this._targetPlanet.radius),
                pairRadius,
            );
        }
        this._pairFramingCenter.copy(this._framingCenter);

        let targetRadius = Math.max(0, heroRadius);
        this._framingCenter.copy(this._hero);
        if (targetWeight > 0 && this._targetPlanet) {
            targetRadius = this._mergeFramingValues(
                this._targetPlanet.center,
                Math.max(0, this._targetPlanet.radius),
                targetRadius,
            );
        }
        this._targetFramingCenter.copy(this._framingCenter);

        const handoff = THREE.MathUtils.smoothstep(1 - sourceWeight, 0, 1);
        this._framingCenter.copy(this._pairFramingCenter).lerp(this._targetFramingCenter, handoff);
        return THREE.MathUtils.lerp(pairRadius, targetRadius, handoff);
    }

    private _mergeWeightedFramingSphere(
        sphere: CorridorCameraSphere,
        currentRadius: number,
        rawWeight: number,
    ) {
        const weight = THREE.MathUtils.clamp(rawWeight, 0, 1);
        this._tmpC.copy(this._hero).lerp(sphere.center, weight);
        return this._mergeFramingValues(this._tmpC, Math.max(0, sphere.radius) * weight, currentRadius);
    }

    private _mergeFramingValues(
        center: THREE.Vector3,
        incomingRadius: number,
        currentRadius: number,
    ) {
        this._tmpA.copy(center).sub(this._framingCenter);
        const distance = this._tmpA.length();
        if (distance + incomingRadius <= currentRadius) return currentRadius;
        if (distance + currentRadius <= incomingRadius) {
            this._framingCenter.copy(center);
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
        this._right.crossVectors(this._up, this._tangent).normalize();
        this._up.crossVectors(this._tangent, this._right).normalize();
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
        this._copyPoseChannelsToIndex(pose, index);
    }

    private _copyPoseChannelsToIndex(pose: CorridorCameraPose, index: number) {
        this._lookAts[index].copy(pose.lookAt);
        this._ups[index].copy(pose.up);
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
            this._railLookAts.push(new THREE.Vector3());
            this._railUps.push(new THREE.Vector3(0, 1, 0));
            this._railFovs.push(50);
            this._surfacePositions.push(new THREE.Vector3());
            this._surfaceLookAts.push(new THREE.Vector3());
            this._surfaceUps.push(new THREE.Vector3(0, 1, 0));
            this._surfaceFovs.push(50);
            this._captureWeights.push(0);
            this._startBlendWeights.push(1);
            this._heroes.push(new THREE.Vector3());
            this._preferredOffsets.push(new THREE.Vector3());
            this._axialOffsets.push(0);
            this._radialLengths.push(1);
            this._includeBothPlanets.push(false);
        }
    }

    private _isEnabled(sphere: CorridorCameraSphere | undefined): sphere is CorridorCameraSphere {
        return Boolean(sphere && sphere.enabled !== false && sphere.radius > 0);
    }

    private _copyCandidate(source: ShotCandidate, target: ShotCandidate) {
        target.score = source.score;
        target.occlusions = source.occlusions;
        target.angle = source.angle;
        target.radialScale = source.radialScale;
        target.sign = source.sign;
    }

    private _resetStats() {
        this.stats.sampleCount = 0;
        this.stats.occludedCandidateCount = 0;
        this.stats.forcedOcclusionCount = 0;
        this.stats.sideSwitchCount = 0;
        this.stats.selectedSide = 0;
        this.stats.selectedAngle = 0;
        this.stats.selectedRadialScale = 1;
        this.stats.safetyCorrectionCount = 0;
    }
}
