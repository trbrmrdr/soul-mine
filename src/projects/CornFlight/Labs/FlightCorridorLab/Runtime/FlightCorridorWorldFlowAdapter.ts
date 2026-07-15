import * as THREE from "three";
import {
    WORLD_FLOW_DOMAIN,
    WorldFlowMotionState,
    type WorldFlowDomain,
} from "../../../../../base/world-flow";
import type { CorridorMotionController } from "../Corridor/CorridorMotionController";
import type { PlanetSurfaceNavigator } from "../Corridor/PlanetSurfaceNavigator";

const EPSILON = 1e-8;

/**
 * Единственный publisher world-space кинематики CornFlight.
 * Surface и corridor controllers остаются domain-solvers, но camera, render,
 * debug и gameplay читают только стабильные ссылки `state`.
 */
export class FlightCorridorWorldFlowAdapter {
    readonly state = new WorldFlowMotionState();

    private readonly _previousVelocity = new THREE.Vector3();
    private readonly _previousOrientation = new THREE.Quaternion();
    private readonly _inversePreviousOrientation = new THREE.Quaternion();
    private readonly _orientationDelta = new THREE.Quaternion();
    private readonly _rotationAxis = new THREE.Vector3();
    private _initialized = false;

    reset() {
        this.state.reset();
        this._previousVelocity.set(0, 0, 0);
        this._previousOrientation.identity();
        this._initialized = false;
        return this.state;
    }

    publishSurface(
        surface: PlanetSurfaceNavigator,
        regionId: string,
        deltaSeconds: number,
    ) {
        const state = this.state;
        this._beginPublish(deltaSeconds, surface.velocity, surface.orientation);
        state.setRegion(WORLD_FLOW_DOMAIN.SURFACE, regionId);
        state.position.copy(surface.position);
        state.velocity.copy(surface.velocity);
        state.tangent.copy(surface.forward);
        state.up.copy(surface.up);
        state.right.copy(surface.right);
        state.orientation.copy(surface.orientation);
        state.localOffset.set(0, surface.altitude, surface.travelled);
        state.localVelocity.set(0, surface.altitudeVelocity, surface.speed);
        state.speed = surface.speed;
        state.routeDistance = surface.travelled;
        state.orthonormalizeFrame(false);
        this._finishPublish(deltaSeconds);
        return state;
    }

    publishCorridor(
        motion: CorridorMotionController,
        domain: WorldFlowDomain,
        regionId: string,
        deltaSeconds: number,
    ) {
        const source = motion.state;
        const state = this.state;
        this._beginPublish(deltaSeconds, source.velocity, source.orientation);
        state.setRegion(domain, regionId);
        state.position.copy(source.position);
        state.velocity.copy(source.velocity);
        state.tangent.copy(source.sample.tangent);
        state.up.copy(source.sample.up);
        state.right.copy(source.sample.right);
        state.orientation.copy(source.orientation);
        state.localOffset.set(source.u, source.v, source.distance);
        state.localVelocity.set(source.uVelocity, source.vVelocity, source.speed);
        state.speed = source.speed;
        state.routeDistance = source.distance;
        state.orthonormalizeFrame(false);
        this._finishPublish(deltaSeconds);
        return state;
    }

    private _beginPublish(
        deltaSeconds: number,
        velocity: THREE.Vector3,
        orientation: THREE.Quaternion,
    ) {
        const delta = safeDelta(deltaSeconds);
        if (!this._initialized) {
            this.state.acceleration.set(0, 0, 0);
            this.state.angularVelocity.set(0, 0, 0);
            return;
        }
        // A zero-delta publish is a transition-boundary refresh inside the same
        // simulation frame. P/V/frame change to the latest solver values while
        // the already measured derivatives remain valid.
        if (delta <= 0) return;
        this.state.acceleration.copy(velocity)
            .sub(this._previousVelocity)
            .multiplyScalar(1 / delta);
        this._inversePreviousOrientation.copy(this._previousOrientation).invert();
        this._orientationDelta.copy(orientation).multiply(this._inversePreviousOrientation).normalize();
        if (this._orientationDelta.w < 0) {
            this._orientationDelta.x *= -1;
            this._orientationDelta.y *= -1;
            this._orientationDelta.z *= -1;
            this._orientationDelta.w *= -1;
        }
        const halfAngleSin = Math.hypot(
            this._orientationDelta.x,
            this._orientationDelta.y,
            this._orientationDelta.z,
        );
        if (halfAngleSin <= EPSILON) {
            this.state.angularVelocity.set(0, 0, 0);
        } else {
            const angle = 2 * Math.atan2(halfAngleSin, THREE.MathUtils.clamp(this._orientationDelta.w, -1, 1));
            this._rotationAxis.set(
                this._orientationDelta.x,
                this._orientationDelta.y,
                this._orientationDelta.z,
            ).multiplyScalar(1 / halfAngleSin);
            this.state.angularVelocity.copy(this._rotationAxis).multiplyScalar(angle / delta);
        }
    }

    private _finishPublish(deltaSeconds: number) {
        const delta = safeDelta(deltaSeconds);
        this.state.elapsedTime += delta;
        this._previousVelocity.copy(this.state.velocity);
        this._previousOrientation.copy(this.state.orientation);
        this._initialized = true;
    }
}

function safeDelta(value: number) {
    if (!Number.isFinite(value) || value <= 0) return 0;
    return THREE.MathUtils.clamp(value, 0, 0.1);
}
