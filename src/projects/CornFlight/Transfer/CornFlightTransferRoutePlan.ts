import * as THREE from "three";
import type { CornFlightConfig } from "../CornFlightConfig";
import type { CornFlightPlanetEntryFrame } from "../Objects/Planet";

class PlanetSurfaceArcCurve extends THREE.Curve<THREE.Vector3> {
    private readonly _center: THREE.Vector3;
    private readonly _startNormal: THREE.Vector3;
    private readonly _axis: THREE.Vector3;
    private readonly _normal = new THREE.Vector3();

    constructor(
        center: THREE.Vector3,
        startNormal: THREE.Vector3,
        axis: THREE.Vector3,
        private readonly _angle: number,
        private readonly _radius: number,
        private readonly _startAltitude: number,
        private readonly _endAltitude: number,
    ) {
        super();
        this._center = center.clone();
        this._startNormal = startNormal.clone().normalize();
        this._axis = axis.clone().normalize();
    }

    override getPoint(t: number, target = new THREE.Vector3()) {
        const value = THREE.MathUtils.clamp(t, 0, 1);
        const heightProgress = THREE.MathUtils.smootherstep(value, 0, 1);
        const altitude = THREE.MathUtils.lerp(this._startAltitude, this._endAltitude, heightProgress);
        this._normal.copy(this._startNormal).applyAxisAngle(this._axis, this._angle * value).normalize();
        return target.copy(this._center).addScaledVector(this._normal, this._radius + altitude);
    }
}

export type CornFlightTransferRouteBuild = {
    start: THREE.Vector3;
    startForward: THREE.Vector3;
    sourceCenter: THREE.Vector3;
    sourceRadius: number;
    targetCenter: THREE.Vector3;
    targetRadius: number;
    entryFrame: CornFlightPlanetEntryFrame;
};

export type CornFlightTransferRouteDebugData = {
    guidePoints: readonly THREE.Vector3[];
    handleLines: readonly (readonly [THREE.Vector3, THREE.Vector3])[];
    sourceCenter: THREE.Vector3;
    targetCenter: THREE.Vector3;
    sourceClearanceRadius: number;
    targetClearanceRadius: number;
    departureEndProgress: number;
    arrivalStartProgress: number;
};

export class CornFlightTransferRoutePlan {
    private _curve = new THREE.CurvePath<THREE.Vector3>();
    private readonly _sourceCenter = new THREE.Vector3();
    private readonly _targetCenter = new THREE.Vector3();
    private readonly _sourceExitNormal = new THREE.Vector3(0, 1, 0);
    private readonly _targetApproachNormal = new THREE.Vector3(0, 1, 0);
    private readonly _bridgeUp = new THREE.Vector3(0, 1, 0);
    private readonly _position = new THREE.Vector3();
    private readonly _up = new THREE.Vector3(0, 1, 0);
    private readonly _guidePoints: THREE.Vector3[] = [];
    private readonly _handleLines: [THREE.Vector3, THREE.Vector3][] = [];
    private _sourceClearanceRadius = 1;
    private _targetClearanceRadius = 1;
    private _departureEndProgress = 0;
    private _arrivalStartProgress = 1;
    private _length = 1;

    constructor(private readonly _config: CornFlightConfig) {}

    get length() { return this._length; }
    get departureEndProgress() { return this._departureEndProgress; }
    get arrivalStartProgress() { return this._arrivalStartProgress; }

    build(params: CornFlightTransferRouteBuild) {
        this._sourceCenter.copy(params.sourceCenter);
        this._targetCenter.copy(params.targetCenter);

        const startNormal = params.start.clone().sub(params.sourceCenter).normalize();
        const startForward = params.startForward.clone()
            .addScaledVector(startNormal, -params.startForward.dot(startNormal))
            .normalize();
        const sourceAxis = startNormal.clone().cross(startForward).normalize();
        if (sourceAxis.lengthSq() < 0.0001) sourceAxis.copy(params.entryFrame.right).normalize();

        const targetNormal = params.entryFrame.normal.clone().normalize();
        const targetForward = params.entryFrame.forward.clone()
            .addScaledVector(targetNormal, -params.entryFrame.forward.dot(targetNormal))
            .normalize();
        const targetAxis = targetNormal.clone().cross(targetForward).normalize();
        if (targetAxis.lengthSq() < 0.0001) targetAxis.copy(params.entryFrame.right).normalize();

        const startAltitude = Math.max(0, params.start.distanceTo(params.sourceCenter) - params.sourceRadius);
        const landingAltitude = Math.max(0, params.entryFrame.point.distanceTo(params.targetCenter) - params.targetRadius);
        const departureAltitude = Math.max(startAltitude, landingAltitude) + this._config.transfer.departureLift;
        const arrivalAltitude = Math.max(landingAltitude, this._config.transfer.arrivalClearance);
        const departureAngle = THREE.MathUtils.degToRad(this._config.transfer.departureArcAngle);
        const arrivalAngle = THREE.MathUtils.degToRad(this._config.transfer.arrivalArcAngle);

        const departureArc = new PlanetSurfaceArcCurve(
            params.sourceCenter,
            startNormal,
            sourceAxis,
            departureAngle,
            params.sourceRadius,
            startAltitude,
            departureAltitude,
        );
        const arrivalStartNormal = targetNormal.clone().applyAxisAngle(targetAxis, -arrivalAngle).normalize();
        const arrivalArc = new PlanetSurfaceArcCurve(
            params.targetCenter,
            arrivalStartNormal,
            targetAxis,
            arrivalAngle,
            params.targetRadius,
            arrivalAltitude,
            landingAltitude,
        );

        const departureExit = departureArc.getPoint(1);
        const departureTangent = departureArc.getTangent(1).normalize();
        const arrivalStart = arrivalArc.getPoint(0);
        const arrivalTangent = arrivalArc.getTangent(0).normalize();
        this._sourceExitNormal.copy(departureExit).sub(params.sourceCenter).normalize();
        this._targetApproachNormal.copy(arrivalStart).sub(params.targetCenter).normalize();
        this._bridgeUp.copy(this._sourceExitNormal).add(this._targetApproachNormal);
        if (this._bridgeUp.lengthSq() < 0.0001) this._bridgeUp.copy(startNormal);
        this._bridgeUp.normalize();

        const bridgeTravel = arrivalStart.clone().sub(departureExit);
        const bridgeDistance = Math.max(1, bridgeTravel.length());
        const bridgeDirection = bridgeTravel.clone().normalize();
        const bridgeSide = departureTangent.clone().cross(bridgeDirection).normalize();
        if (bridgeSide.lengthSq() < 0.0001) bridgeSide.copy(params.entryFrame.right);
        const midpoint = departureExit.clone().lerp(arrivalStart, 0.5)
            .addScaledVector(this._bridgeUp, this._config.transfer.arcHeight)
            .addScaledVector(bridgeSide, this._config.transfer.lateralArc);
        const endpointHandle = bridgeDistance * this._config.transfer.endpointHandle;
        const midpointHandle = bridgeDistance * this._config.transfer.midpointHandle;
        const departureControl = departureExit.clone().addScaledVector(departureTangent, endpointHandle);
        const firstMidControl = midpoint.clone().addScaledVector(bridgeDirection, -midpointHandle);
        const secondMidControl = midpoint.clone().addScaledVector(bridgeDirection, midpointHandle);
        const arrivalControl = arrivalStart.clone().addScaledVector(arrivalTangent, -endpointHandle);
        const bridgeFirst = new THREE.CubicBezierCurve3(
            departureExit.clone(),
            departureControl,
            firstMidControl,
            midpoint.clone(),
        );
        const bridgeSecond = new THREE.CubicBezierCurve3(
            midpoint.clone(),
            secondMidControl,
            arrivalControl,
            arrivalStart.clone(),
        );

        this._curve = new THREE.CurvePath<THREE.Vector3>();
        this._curve.add(departureArc);
        this._curve.add(bridgeFirst);
        this._curve.add(bridgeSecond);
        this._curve.add(arrivalArc);
        const lengths = [
            departureArc.getLength(),
            bridgeFirst.getLength(),
            bridgeSecond.getLength(),
            arrivalArc.getLength(),
        ];
        this._length = Math.max(1, lengths.reduce((sum, value) => sum + value, 0));
        this._departureEndProgress = lengths[0] / this._length;
        this._arrivalStartProgress = (lengths[0] + lengths[1] + lengths[2]) / this._length;
        this._sourceClearanceRadius = params.sourceRadius + departureAltitude;
        this._targetClearanceRadius = params.targetRadius + arrivalAltitude;

        this._guidePoints.length = 0;
        this._guidePoints.push(
            departureArc.getPoint(0),
            departureArc.getPoint(0.5),
            departureExit.clone(),
            midpoint.clone(),
            arrivalStart.clone(),
            arrivalArc.getPoint(0.5),
            arrivalArc.getPoint(1),
        );
        this._handleLines.length = 0;
        this._handleLines.push(
            [departureExit.clone(), departureControl.clone()],
            [midpoint.clone(), firstMidControl.clone()],
            [midpoint.clone(), secondMidControl.clone()],
            [arrivalStart.clone(), arrivalControl.clone()],
        );
        return this;
    }

    getPoint(progress: number, target = new THREE.Vector3()) {
        return this._curve.getPointAt(THREE.MathUtils.clamp(progress, 0, 1), target);
    }

    getTangent(progress: number, target = new THREE.Vector3()) {
        return this._curve.getTangentAt(THREE.MathUtils.clamp(progress, 0, 1), target).normalize();
    }

    getUp(progress: number, target = new THREE.Vector3()) {
        const value = THREE.MathUtils.clamp(progress, 0, 1);
        this.getPoint(value, this._position);
        if (value <= this._departureEndProgress) {
            return target.copy(this._position).sub(this._sourceCenter).normalize();
        }
        if (value >= this._arrivalStartProgress) {
            return target.copy(this._position).sub(this._targetCenter).normalize();
        }
        const bridgeProgress = THREE.MathUtils.inverseLerp(
            this._departureEndProgress,
            this._arrivalStartProgress,
            value,
        );
        this._up.copy(this._sourceExitNormal).lerp(this._targetApproachNormal, bridgeProgress);
        if (this._up.lengthSq() < 0.0001) this._up.copy(this._bridgeUp);
        return target.copy(this._up).normalize();
    }

    getDebugData(): CornFlightTransferRouteDebugData {
        return {
            guidePoints: this._guidePoints,
            handleLines: this._handleLines,
            sourceCenter: this._sourceCenter,
            targetCenter: this._targetCenter,
            sourceClearanceRadius: this._sourceClearanceRadius,
            targetClearanceRadius: this._targetClearanceRadius,
            departureEndProgress: this._departureEndProgress,
            arrivalStartProgress: this._arrivalStartProgress,
        };
    }
}
