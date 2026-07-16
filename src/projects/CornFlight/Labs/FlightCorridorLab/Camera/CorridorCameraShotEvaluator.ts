import * as THREE from "three";
import type { CorridorCameraPose, CorridorCameraSphere } from "./CorridorCameraTypes";
import {
    CorridorCameraDirectorInput,
    CorridorCameraSafetyResult,
} from "./CorridorCameraDirectorTypes";
import type { CorridorCameraPoseKinematics } from "./CorridorCameraPoseTransition";

const EPSILON = 1e-8;
const DEFAULT_ANGULAR_STEP = THREE.MathUtils.degToRad(12);
const DEFAULT_MAX_ANGLE = THREE.MathUtils.degToRad(96);

/**
 * Allocation-free evaluator одной виртуальной игровой камеры. Он не знает о
 * render-camera и Development Camera: обе являются только потребителями pose.
 */
export class CorridorCameraShotEvaluator {
    private _selectedSide: -1 | 0 | 1 = 0;

    private readonly _tangent = new THREE.Vector3(0, 0, 1);
    private readonly _up = new THREE.Vector3(0, 1, 0);
    private readonly _right = new THREE.Vector3(1, 0, 0);
    private readonly _planetAxis = new THREE.Vector3(0, 0, 1);
    private readonly _interestCenter = new THREE.Vector3();
    private _interestRadius = 1;
    private readonly _overviewPosition = new THREE.Vector3();
    private readonly _overviewLookAt = new THREE.Vector3();
    private readonly _overviewUp = new THREE.Vector3();
    private readonly _overviewRadial = new THREE.Vector3();
    private readonly _sphereDelta = new THREE.Vector3();
    private readonly _heroDelta = new THREE.Vector3();
    private readonly _beforeSafety = new THREE.Vector3();
    private readonly _rotationCenter = new THREE.Vector3();
    private readonly _baseOffset = new THREE.Vector3();
    private readonly _candidateOffset = new THREE.Vector3();
    private readonly _candidatePosition = new THREE.Vector3();
    private readonly _bestPosition = new THREE.Vector3();
    private readonly _segment = new THREE.Vector3();
    private readonly _toCenter = new THREE.Vector3();
    private readonly _closest = new THREE.Vector3();

    private readonly _scratchResult = new CorridorCameraSafetyResult();

    resetContinuity() {
        this._selectedSide = 0;
    }

    evaluate(
        input: CorridorCameraDirectorInput,
        rawTarget: CorridorCameraPose,
        safetyTarget: CorridorCameraPose,
        result: CorridorCameraSafetyResult,
    ) {
        this._readFrame(input);
        this._buildInterestSphere(input);
        this._buildRawPose(input, rawTarget);
        this.enforceHeroBounds(input, rawTarget);
        this.enforceSafety(input, rawTarget, safetyTarget, result);
        return safetyTarget;
    }

    /**
     * Последний жёсткий guard одной virtual camera. Он ограничивает и корпус,
     * и focus относительно героя, а на границе удаляет только направленные
     * наружу производные. Метод не создаёт временных объектов.
     */
    enforceHeroBounds(
        input: CorridorCameraDirectorInput,
        target: CorridorCameraPose,
        kinematics?: CorridorCameraPoseKinematics,
        maxHeroRadiusOverride?: number,
        maxFocusRadiusOverride?: number,
    ) {
        this._constrainHeroPoint(
            target.position,
            input.frame.position,
            this.resolveMaxHeroRadius(input, maxHeroRadiusOverride),
            kinematics?.positionVelocity,
            kinematics?.positionAcceleration,
        );
        this._constrainHeroPoint(
            target.lookAt,
            input.frame.position,
            this.resolveMaxFocusRadius(input, maxFocusRadiusOverride),
            kinematics?.lookAtVelocity,
            kinematics?.lookAtAcceleration,
        );
        return target;
    }

    /**
     * Применяет тот же safety solver к уже сглаженной pose. Это оставляет
     * collision/planet clearance последним этапом camera pipeline.
     */
    enforceSafety(
        input: CorridorCameraDirectorInput,
        source: CorridorCameraPose,
        target: CorridorCameraPose,
        result: CorridorCameraSafetyResult = this._scratchResult,
        maxHeroRadiusOverride?: number,
        maxFocusRadiusOverride?: number,
    ) {
        this._copyPose(source, target);
        result.blocked = false;
        result.corrected = false;
        result.selectedSide = this._selectedSide;
        result.selectedAngle = 0;
        result.selectedRadialScale = 1;

        const maxHeroRadius = this.resolveMaxHeroRadius(input, maxHeroRadiusOverride);
        this._beforeSafety.copy(target.position);
        this._constrainHeroPoint(target.position, input.frame.position, maxHeroRadius);
        const settings = input.safety;
        result.corrected = target.position.distanceToSquared(this._beforeSafety) > EPSILON;
        if (!settings || settings.enabled === false) {
            this.enforceHeroBounds(
                input,
                target,
                undefined,
                maxHeroRadius,
                maxFocusRadiusOverride,
            );
            return target;
        }

        this._pushOutsidePlanets(target.position, input, settings.spherePadding);
        this._constrainHeroPoint(target.position, input.frame.position, maxHeroRadius);
        result.corrected = result.corrected
            || target.position.distanceToSquared(this._beforeSafety) > EPSILON;
        result.blocked = this._isViewBlocked(
            target.position,
            input.frame.position,
            input,
            settings.spherePadding,
            settings.heroEndpointAllowance,
        );
        if (!result.blocked) {
            this.enforceHeroBounds(
                input,
                target,
                undefined,
                maxHeroRadius,
                maxFocusRadiusOverride,
            );
            return target;
        }

        this._resolvePlanetAxis(input);
        this._resolveRotationCenter(input);
        this._baseOffset.copy(target.position).sub(this._rotationCenter);
        if (this._baseOffset.lengthSq() < EPSILON) {
            this._baseOffset.copy(this._right).multiplyScalar(Math.max(1, input.profile.distance));
        }

        const angularStep = Math.max(1e-4, finite(settings.angularStep, DEFAULT_ANGULAR_STEP));
        const maxAngle = Math.max(angularStep, finite(settings.maxAngle, DEFAULT_MAX_ANGLE));
        const angularSteps = Math.max(1, Math.ceil(maxAngle / angularStep));
        const radialGrowth = Math.max(1, finite(settings.radialGrowth, 1.22));
        const radialAttempts = Math.max(1, Math.floor(finite(settings.radialAttempts, 3)));
        let bestScore = Infinity;
        let bestSide: -1 | 0 | 1 = this._selectedSide;
        let bestAngle = 0;
        let bestRadialScale = 1;

        for (let radialAttempt = 0; radialAttempt < radialAttempts; radialAttempt += 1) {
            const radialScale = Math.pow(radialGrowth, radialAttempt);
            for (let angularIndex = 1; angularIndex <= angularSteps; angularIndex += 1) {
                const angle = Math.min(maxAngle, angularStep * angularIndex);
                for (let directionIndex = 0; directionIndex < 2; directionIndex += 1) {
                    const side = (directionIndex === 0 ? 1 : -1) as -1 | 1;
                    this._candidateOffset.copy(this._baseOffset)
                        .applyAxisAngle(this._planetAxis, angle * side)
                        .multiplyScalar(radialScale);
                    this._candidatePosition.copy(this._rotationCenter).add(this._candidateOffset);
                    this._pushOutsidePlanets(this._candidatePosition, input, settings.spherePadding);
                    this._constrainHeroPoint(
                        this._candidatePosition,
                        input.frame.position,
                        maxHeroRadius,
                    );
                    if (this._isViewBlocked(
                        this._candidatePosition,
                        input.frame.position,
                        input,
                        settings.spherePadding,
                        settings.heroEndpointAllowance,
                    )) continue;

                    let score = this._candidatePosition.distanceToSquared(this._beforeSafety);
                    if (this._selectedSide !== 0 && side !== this._selectedSide) {
                        score *= 1
                            + Math.max(0, finite(settings.sideHysteresis, 0))
                            + Math.max(0, finite(settings.sideSwitchImprovement, 0));
                    }
                    if (score >= bestScore) continue;
                    bestScore = score;
                    bestSide = side;
                    bestAngle = angle * side;
                    bestRadialScale = radialScale;
                    this._bestPosition.copy(this._candidatePosition);
                }
            }
            if (Number.isFinite(bestScore)) break;
        }

        if (Number.isFinite(bestScore)) {
            target.position.copy(this._bestPosition);
            this._selectedSide = bestSide;
            result.corrected = true;
            result.blocked = false;
            result.selectedSide = bestSide;
            result.selectedAngle = bestAngle;
            result.selectedRadialScale = bestRadialScale;
        }
        this.enforceHeroBounds(
            input,
            target,
            undefined,
            maxHeroRadius,
            maxFocusRadiusOverride,
        );
        return target;
    }

    private _readFrame(input: CorridorCameraDirectorInput) {
        this._tangent.copy(input.frame.tangent);
        if (this._tangent.lengthSq() < EPSILON) this._tangent.set(0, 0, 1);
        else this._tangent.normalize();

        this._up.copy(input.frame.up).addScaledVector(
            this._tangent,
            -input.frame.up.dot(this._tangent),
        );
        if (this._up.lengthSq() < EPSILON) {
            this._up.set(0, 1, 0).addScaledVector(this._tangent, -this._tangent.y);
        }
        if (this._up.lengthSq() < EPSILON) this._up.set(1, 0, 0);
        this._up.normalize();
        this._right.crossVectors(this._up, this._tangent);
        if (this._right.lengthSq() < EPSILON) this._right.set(1, 0, 0);
        else this._right.normalize();
        this._up.crossVectors(this._tangent, this._right).normalize();
    }

    private _buildRawPose(input: CorridorCameraDirectorInput, target: CorridorCameraPose) {
        const profile = input.profile;
        target.position.copy(input.frame.position)
            .addScaledVector(this._tangent, -finite(profile.distance, 1))
            .addScaledVector(this._up, finite(profile.height, 0))
            .addScaledVector(this._right, finite(profile.lateral, 0));
        target.lookAt.copy(input.frame.position)
            .addScaledVector(this._tangent, finite(profile.lookAhead, 0));
        target.up.copy(this._up);
        target.fov = THREE.MathUtils.clamp(finite(profile.fov, 55), 10, 150);

        const framingWeight = this._framingWeight(input);
        if (framingWeight <= 1e-5) return;

        this._resolvePlanetAxis(input);
        this._overviewRadial.copy(target.position).sub(this._interestCenter)
            .addScaledVector(
                this._planetAxis,
                -this._overviewRadial.dot(this._planetAxis),
            );
        if (this._overviewRadial.lengthSq() < EPSILON) this._overviewRadial.copy(this._right);
        this._overviewRadial.normalize();

        const halfVerticalFov = THREE.MathUtils.degToRad(target.fov * 0.5);
        const halfHorizontalFov = Math.atan(
            Math.tan(halfVerticalFov) * Math.max(0.1, finite(input.aspect, 1)),
        );
        const limitingHalfFov = Math.max(0.05, Math.min(halfVerticalFov, halfHorizontalFov));
        const fitDistance = this._interestRadius
            / Math.sin(limitingHalfFov)
            * Math.max(1, finite(profile.framingPadding, 1.08));
        const overviewDistance = Math.max(Math.abs(finite(profile.distance, 1)), fitDistance);

        this._overviewPosition.copy(this._interestCenter)
            .addScaledVector(this._overviewRadial, overviewDistance)
            .addScaledVector(this._up, finite(profile.height, 0) * 0.35)
            .addScaledVector(this._planetAxis, finite(profile.lateral, 0));
        // Overview меняет положение/угол/FOV, но focus остаётся привязан к
        // герою, а не к удалённой середине между планетами.
        this._overviewLookAt.copy(input.frame.position)
            .addScaledVector(this._tangent, finite(profile.lookAhead, 0));
        this._overviewUp.copy(this._up);

        target.position.lerp(this._overviewPosition, framingWeight);
        target.lookAt.lerp(this._overviewLookAt, framingWeight);
        target.up.lerp(this._overviewUp, framingWeight).normalize();
    }

    private _framingWeight(input: CorridorCameraDirectorInput) {
        const fallback = input.mode === "aim" ? 1 : input.mode === "transfer" ? 0.68 : 0;
        return THREE.MathUtils.clamp(finite(input.framingWeight, fallback), 0, 1);
    }

    private _buildInterestSphere(input: CorridorCameraDirectorInput) {
        this._interestCenter.copy(input.frame.position);
        this._interestRadius = Math.max(1, finite(input.profile.heroFramingRadius, 18));
        if (this._sphereEnabled(input.sourcePlanet)) this._expandInterest(input.sourcePlanet as CorridorCameraSphere);
        if (this._sphereEnabled(input.targetPlanet)) this._expandInterest(input.targetPlanet as CorridorCameraSphere);
    }

    private _expandInterest(sphere: CorridorCameraSphere) {
        const radius = Math.max(0, finite(sphere.radius, 0));
        this._sphereDelta.copy(sphere.center).sub(this._interestCenter);
        const distance = this._sphereDelta.length();
        if (distance + radius <= this._interestRadius) return;
        if (distance + this._interestRadius <= radius) {
            this._interestCenter.copy(sphere.center);
            this._interestRadius = radius;
            return;
        }
        if (distance < EPSILON) {
            this._interestRadius = Math.max(this._interestRadius, radius);
            return;
        }
        const nextRadius = (distance + this._interestRadius + radius) * 0.5;
        this._interestCenter.addScaledVector(
            this._sphereDelta,
            (nextRadius - this._interestRadius) / distance,
        );
        this._interestRadius = nextRadius;
    }

    private _resolvePlanetAxis(input: CorridorCameraDirectorInput) {
        if (this._sphereEnabled(input.sourcePlanet) && this._sphereEnabled(input.targetPlanet)) {
            this._planetAxis.copy((input.targetPlanet as CorridorCameraSphere).center)
                .sub((input.sourcePlanet as CorridorCameraSphere).center);
        } else {
            this._planetAxis.copy(this._tangent);
        }
        if (this._planetAxis.lengthSq() < EPSILON) this._planetAxis.copy(this._tangent);
        this._planetAxis.normalize();
    }

    private _resolveRotationCenter(input: CorridorCameraDirectorInput) {
        if (this._sphereEnabled(input.sourcePlanet) && this._sphereEnabled(input.targetPlanet)) {
            this._rotationCenter.copy((input.sourcePlanet as CorridorCameraSphere).center)
                .add((input.targetPlanet as CorridorCameraSphere).center)
                .multiplyScalar(0.5);
            return;
        }
        this._rotationCenter.copy(this._interestCenter);
    }

    private _pushOutsidePlanets(
        position: THREE.Vector3,
        input: CorridorCameraDirectorInput,
        paddingValue: number,
    ) {
        const padding = Math.max(0, finite(paddingValue, 0));
        if (this._sphereEnabled(input.sourcePlanet)) {
            this._pushOutsideSphere(position, input.sourcePlanet as CorridorCameraSphere, padding);
        }
        if (this._sphereEnabled(input.targetPlanet)) {
            this._pushOutsideSphere(position, input.targetPlanet as CorridorCameraSphere, padding);
        }
    }

    private _pushOutsideSphere(position: THREE.Vector3, sphere: CorridorCameraSphere, padding: number) {
        const radius = Math.max(0, finite(sphere.radius, 0) + padding);
        this._sphereDelta.copy(position).sub(sphere.center);
        const lengthSq = this._sphereDelta.lengthSq();
        if (lengthSq >= radius * radius) return;
        if (lengthSq < EPSILON) this._sphereDelta.copy(this._up);
        position.copy(sphere.center).add(this._sphereDelta.setLength(radius + 0.001));
    }

    private _isViewBlocked(
        cameraPosition: THREE.Vector3,
        heroPosition: THREE.Vector3,
        input: CorridorCameraDirectorInput,
        padding: number,
        endpointAllowance: number,
    ) {
        if (this._sphereEnabled(input.sourcePlanet) && this._sphereBlocksSegment(
            cameraPosition,
            heroPosition,
            input.sourcePlanet as CorridorCameraSphere,
            padding,
            endpointAllowance,
        )) return true;
        return this._sphereEnabled(input.targetPlanet) && this._sphereBlocksSegment(
            cameraPosition,
            heroPosition,
            input.targetPlanet as CorridorCameraSphere,
            padding,
            endpointAllowance,
        );
    }

    private _sphereBlocksSegment(
        from: THREE.Vector3,
        to: THREE.Vector3,
        sphere: CorridorCameraSphere,
        paddingValue: number,
        endpointAllowanceValue: number,
    ) {
        this._segment.copy(to).sub(from);
        const lengthSq = this._segment.lengthSq();
        if (lengthSq < EPSILON) return false;
        const length = Math.sqrt(lengthSq);
        this._toCenter.copy(sphere.center).sub(from);
        const projected = THREE.MathUtils.clamp(this._toCenter.dot(this._segment) / lengthSq, 0, 1);
        const endpointAllowance = Math.max(0, finite(endpointAllowanceValue, 0));
        if ((1 - projected) * length <= endpointAllowance) return false;
        this._closest.copy(from).addScaledVector(this._segment, projected);
        const radius = Math.max(0, finite(sphere.radius, 0) + Math.max(0, finite(paddingValue, 0)));
        return this._closest.distanceToSquared(sphere.center) < radius * radius;
    }

    private _sphereEnabled(sphere?: CorridorCameraSphere) {
        return !!sphere && sphere.enabled !== false && finite(sphere.radius, 0) > 0;
    }

    resolveMaxHeroRadius(input: CorridorCameraDirectorInput, override?: number) {
        const overridden = Number(override);
        if (Number.isFinite(overridden) && overridden > 0.001) return overridden;
        const requested = Number(input.profile.maxHeroRadius);
        if (Number.isFinite(requested) && requested > 0.001) return requested;
        const distance = finite(input.profile.distance, 1);
        const height = finite(input.profile.height, 0);
        const lateral = finite(input.profile.lateral, 0);
        return Math.max(1, Math.hypot(distance, height, lateral) * 1.25);
    }

    resolveMaxFocusRadius(input: CorridorCameraDirectorInput, override?: number) {
        const overridden = Number(override);
        if (Number.isFinite(overridden) && overridden > 0.001) return overridden;
        return Math.max(
            1,
            Math.abs(finite(input.profile.lookAhead, 0))
                + Math.max(1, finite(input.profile.heroFramingRadius, 18)),
        );
    }

    private _constrainHeroPoint(
        point: THREE.Vector3,
        heroPosition: THREE.Vector3,
        radiusValue: number,
        velocity?: THREE.Vector3,
        acceleration?: THREE.Vector3,
    ) {
        const radius = Math.max(0.001, finite(radiusValue, 1));
        this._heroDelta.copy(point).sub(heroPosition);
        const distanceSq = this._heroDelta.lengthSq();
        if (!Number.isFinite(distanceSq)) {
            point.copy(heroPosition);
            if (velocity) velocity.set(0, 0, 0);
            if (acceleration) acceleration.set(0, 0, 0);
            return true;
        }
        if (distanceSq < EPSILON) return false;

        const distance = Math.sqrt(distanceSq);
        const outside = distance > radius;
        if (outside) {
            this._heroDelta.multiplyScalar(1 / distance);
            point.copy(heroPosition).addScaledVector(this._heroDelta, radius);
        } else if (distance < radius - 1e-6) {
            return false;
        } else {
            this._heroDelta.multiplyScalar(1 / distance);
        }

        if (velocity) {
            const outwardVelocity = velocity.dot(this._heroDelta);
            if (outwardVelocity > 0) {
                velocity.addScaledVector(this._heroDelta, -outwardVelocity);
            }
        }
        if (acceleration) {
            const outwardAcceleration = acceleration.dot(this._heroDelta);
            if (outwardAcceleration > 0) {
                acceleration.addScaledVector(this._heroDelta, -outwardAcceleration);
            }
        }
        return outside;
    }

    private _copyPose(source: CorridorCameraPose, target: CorridorCameraPose) {
        target.position.copy(source.position);
        target.lookAt.copy(source.lookAt);
        target.up.copy(source.up);
        if (target.up.lengthSq() < EPSILON) target.up.set(0, 1, 0);
        else target.up.normalize();
        target.fov = source.fov;
    }
}

function finite(value: unknown, fallback: number) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}
