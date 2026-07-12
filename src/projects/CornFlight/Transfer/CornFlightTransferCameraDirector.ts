import * as THREE from "three";
import type { CornFlightConfig } from "../CornFlightConfig";
import type { CornFlightPlanetEntryFrame } from "../Objects/Planet";
import type { CornFlightTransferRoutePlan } from "./CornFlightTransferRoutePlan";

export type CornFlightCameraPose = {
    position: THREE.Vector3;
    lookAt: THREE.Vector3;
    up: THREE.Vector3;
    fov: number;
};

export type CornFlightCameraDirectorBuild = {
    startPosition: THREE.Vector3;
    startLookAt: THREE.Vector3;
    startUp: THREE.Vector3;
    startFov: number;
    currentCenter: THREE.Vector3;
    nextCenter: THREE.Vector3;
    currentRadius: number;
    nextRadius: number;
    entryFrame: CornFlightPlanetEntryFrame;
    route: CornFlightTransferRoutePlan;
    landingPosition: THREE.Vector3;
    landingLookAt: THREE.Vector3;
    landingUp: THREE.Vector3;
    gameplayFov: number;
};

export class CornFlightTransferCameraDirector {
    private _curve: THREE.Curve<THREE.Vector3> = new THREE.CatmullRomCurve3();
    private readonly _startLookAt = new THREE.Vector3();
    private readonly _landingLookAt = new THREE.Vector3();
    private readonly _startUp = new THREE.Vector3(0, 1, 0);
    private readonly _landingUp = new THREE.Vector3(0, 1, 0);
    private readonly _baseLookAt = new THREE.Vector3();
    private readonly _planeLookAt = new THREE.Vector3();
    private readonly _overviewLookAt = new THREE.Vector3();
    private readonly _pairLookAt = new THREE.Vector3();
    private readonly _routePoint = new THREE.Vector3();
    private readonly _routeTangent = new THREE.Vector3();
    private readonly _routeUp = new THREE.Vector3(0, 1, 0);
    private readonly _routeRight = new THREE.Vector3(0, 0, 1);
    private readonly _followPoint = new THREE.Vector3();
    private readonly _cameraOffset = new THREE.Vector3();
    private _startFov = 50;
    private _landingFov = 50;
    private _built = false;

    constructor(private readonly _config: CornFlightConfig) {}

    get built() { return this._built; }

    build(params: CornFlightCameraDirectorBuild) {
        const pairMidpoint = params.currentCenter.clone().lerp(params.nextCenter, 0.5);
        const routeUp = params.route.getUp(0.5);
        if (routeUp.lengthSq() < 0.0001) routeUp.copy(params.entryFrame.normal);
        routeUp.normalize();
        const routeSide = params.route.getTangent(0.5).cross(routeUp).normalize();
        if (routeSide.lengthSq() < 0.0001) routeSide.copy(params.entryFrame.right);

        const separation = params.currentCenter.distanceTo(params.nextCenter);
        const maxRadius = Math.max(params.currentRadius, params.nextRadius);
        const halfFov = THREE.MathUtils.degToRad(this._config.camera.cinematicFov * 0.5);
        const fitRadius = separation * 0.5 + maxRadius;
        const fitDistance = THREE.MathUtils.clamp(
            fitRadius / Math.max(0.1, Math.tan(halfFov)) * this._config.camera.transferFitPadding,
            this._config.camera.transferMinDistance,
            this._config.camera.transferMaxDistance,
        );
        const overview = pairMidpoint.clone()
            .addScaledVector(routeUp, maxRadius * this._config.camera.transferOverviewHeight)
            .addScaledVector(routeSide, fitDistance);

        const landingPosition = params.landingPosition.clone();
        this._landingLookAt.copy(params.landingLookAt);

        const points: THREE.Vector3[] = [];
        const samples = [0, 0.1, 0.22, 0.38, 0.5, 0.62, 0.78, 0.9, 1];
        samples.forEach((progress) => {
            if (progress === 0) {
                points.push(params.startPosition.clone());
                return;
            }
            if (progress === 1) {
                points.push(landingPosition.clone());
                return;
            }
            params.route.getPoint(progress, this._routePoint);
            params.route.getTangent(progress, this._routeTangent);
            params.route.getUp(progress, this._routeUp);
            this._routeRight.crossVectors(this._routeTangent, this._routeUp).normalize();
            if (this._routeRight.lengthSq() < 0.0001) this._routeRight.copy(routeSide);
            const followDistance = THREE.MathUtils.clamp(
                this._config.camera.followDistance,
                this._config.camera.transferMinDistance,
                this._config.camera.transferMaxDistance,
            );
            this._followPoint.copy(this._routePoint)
                .addScaledVector(this._routeUp, this._config.camera.followHeight)
                .addScaledVector(this._routeRight, followDistance);
            const overviewWeight = this._overviewWeight(progress);
            const point = this._followPoint.clone().lerp(overview, overviewWeight);
            this._cameraOffset.copy(point).sub(this._routePoint);
            const offsetLength = this._cameraOffset.length();
            if (offsetLength > 0.0001) {
                this._cameraOffset.multiplyScalar(
                    THREE.MathUtils.clamp(
                        offsetLength,
                        this._config.camera.transferMinDistance,
                        this._config.camera.transferMaxDistance,
                    ) / offsetLength,
                );
                point.copy(this._routePoint).add(this._cameraOffset);
            }
            points.push(point);
        });
        this._curve = new THREE.CatmullRomCurve3(
            points,
            false,
            "catmullrom",
            this._config.camera.transferPathTension,
        );

        this._startLookAt.copy(params.startLookAt);
        this._pairLookAt.copy(pairMidpoint);
        this._startUp.copy(params.startUp).normalize();
        this._landingUp.copy(params.landingUp).normalize();
        this._startFov = params.startFov;
        this._landingFov = params.gameplayFov;
        this._built = true;
    }

    sample(
        timeProgress: number,
        routeProgress: number,
        planePosition: THREE.Vector3,
        planeTangent: THREE.Vector3,
        target: CornFlightCameraPose,
    ) {
        void timeProgress;
        const route = THREE.MathUtils.clamp(routeProgress, 0, 1);
        const cameraProgress = route;
        const overviewWeight = this._overviewWeight(route);

        this._curve.getPointAt(cameraProgress, target.position);
        this._baseLookAt.copy(this._startLookAt).lerp(this._landingLookAt, cameraProgress);
        this._planeLookAt.copy(planePosition).addScaledVector(
            planeTangent,
            this._config.camera.lookAhead * this._config.camera.transferLookAheadScale,
        );
        this._overviewLookAt.copy(this._pairLookAt).lerp(
            this._planeLookAt,
            this._config.camera.transferPlaneFramingWeight,
        );
        target.lookAt.copy(this._baseLookAt).lerp(this._overviewLookAt, overviewWeight);
        target.up.copy(this._startUp)
            .lerp(this._landingUp, THREE.MathUtils.smootherstep(route, 0, 1))
            .normalize();
        const baseFov = THREE.MathUtils.lerp(this._startFov, this._landingFov, cameraProgress);
        target.fov = THREE.MathUtils.lerp(baseFov, this._config.camera.cinematicFov, overviewWeight);
        return target;
    }

    getPoint(progress: number, target = new THREE.Vector3()) {
        return this._curve.getPointAt(THREE.MathUtils.clamp(progress, 0, 1), target);
    }

    private _overviewWeight(progress: number) {
        const value = THREE.MathUtils.clamp(progress, 0, 1);
        if (value <= 0.5) {
            return THREE.MathUtils.smootherstep(
                value,
                this._config.camera.transferOverviewStart,
                0.5,
            );
        }
        return 1 - THREE.MathUtils.smootherstep(
            value,
            0.5,
            this._config.camera.transferOverviewEnd,
        );
    }
}
