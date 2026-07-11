import * as THREE from "three";
import type { CornFlightConfig } from "../CornFlightConfig";
import type { CornFlightPlanetEntryFrame } from "../Objects/Planet";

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
    gameplayFov: number;
};

export class CornFlightTransferCameraDirector {
    private _curve = new THREE.CurvePath<THREE.Vector3>();
    private readonly _startLookAt = new THREE.Vector3();
    private readonly _landingLookAt = new THREE.Vector3();
    private readonly _startUp = new THREE.Vector3(0, 1, 0);
    private readonly _landingUp = new THREE.Vector3(0, 1, 0);
    private readonly _baseLookAt = new THREE.Vector3();
    private readonly _planeLookAt = new THREE.Vector3();
    private _startFov = 50;
    private _landingFov = 50;
    private _built = false;

    constructor(private readonly _config: CornFlightConfig) {}

    get built() { return this._built; }

    build(params: CornFlightCameraDirectorBuild) {
        const routeMidpoint = params.currentCenter.clone().lerp(params.nextCenter, 0.5);
        const routeDirection = params.nextCenter.clone().sub(params.currentCenter).normalize();
        const routeUp = params.startUp.clone().add(params.entryFrame.normal);
        if (routeUp.lengthSq() < 0.0001) routeUp.copy(params.entryFrame.normal);
        routeUp.normalize();
        const routeSide = routeDirection.clone().cross(routeUp).normalize();
        if (routeSide.lengthSq() < 0.0001) routeSide.copy(params.entryFrame.right);

        const separation = params.currentCenter.distanceTo(params.nextCenter);
        const maxRadius = Math.max(params.currentRadius, params.nextRadius);
        const halfFov = THREE.MathUtils.degToRad(this._config.camera.cinematicFov * 0.5);
        const fitRadius = separation * 0.5 + maxRadius;
        const fitDistance = fitRadius / Math.max(0.1, Math.tan(halfFov))
            * this._config.camera.transferFitPadding;
        const overview = routeMidpoint.clone()
            .addScaledVector(routeUp, maxRadius * this._config.camera.transferOverviewHeight)
            .addScaledVector(routeSide, fitDistance);

        const landingPosition = params.entryFrame.point.clone()
            .addScaledVector(params.entryFrame.normal, this._config.camera.followHeight)
            .addScaledVector(params.entryFrame.right, this._config.camera.followDistance);
        this._landingLookAt.copy(params.entryFrame.point)
            .addScaledVector(params.entryFrame.forward, this._config.camera.lookAhead);

        const firstDirection = overview.clone().sub(params.startPosition);
        const secondDirection = landingPosition.clone().sub(overview);
        const firstHandle = Math.max(1, firstDirection.length() * 0.34);
        const secondHandle = Math.max(1, secondDirection.length() * 0.34);
        firstDirection.normalize();
        secondDirection.normalize();

        this._curve = new THREE.CurvePath<THREE.Vector3>();
        this._curve.add(new THREE.CubicBezierCurve3(
            params.startPosition.clone(),
            params.startPosition.clone().addScaledVector(firstDirection, firstHandle),
            overview.clone().addScaledVector(firstDirection, -firstHandle),
            overview.clone(),
        ));
        this._curve.add(new THREE.CubicBezierCurve3(
            overview.clone(),
            overview.clone().addScaledVector(secondDirection, secondHandle),
            landingPosition.clone().addScaledVector(secondDirection, -secondHandle),
            landingPosition,
        ));

        this._startLookAt.copy(params.startLookAt);
        this._startUp.copy(params.startUp).normalize();
        this._landingUp.copy(params.entryFrame.normal).normalize();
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
        const time = THREE.MathUtils.clamp(timeProgress, 0, 1);
        const route = THREE.MathUtils.clamp(routeProgress, 0, 1);
        const cameraProgress = THREE.MathUtils.smootherstep(time, 0, 1);
        const wave = Math.sin(time * Math.PI);
        const overviewWeight = wave * wave;

        this._curve.getPointAt(cameraProgress, target.position);
        this._baseLookAt.copy(this._startLookAt).lerp(this._landingLookAt, cameraProgress);
        this._planeLookAt.copy(planePosition).addScaledVector(
            planeTangent,
            this._config.camera.lookAhead * this._config.camera.transferLookAheadScale,
        );
        target.lookAt.copy(this._baseLookAt).lerp(this._planeLookAt, overviewWeight);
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
}
