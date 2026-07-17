import * as THREE from "three";
import { WorldFlowMotionState } from "../../../../../base/world-flow";
import { MovementRoute } from "./MovementRoute";
import {
    AssistedKinematicSettings,
    clampFinite,
    DEFAULT_ASSISTED_KINEMATIC_SETTINGS,
    MOVEMENT_DOMAIN,
    MovementBoundaryState,
    MovementRouteSample,
    MovementSteerFrame,
    WorldFlowMovementIntent,
} from "./WorldFlowMovementTypes";

const EPSILON = 0.000000001;
const MAX_DELTA_SECONDS = 0.1;

/** Kinematic route assist with soft local/screen-space steering. */
export class AssistedKinematicController {
    readonly state: WorldFlowMotionState;
    readonly steerFrame = new MovementSteerFrame();
    private _settings: AssistedKinematicSettings = { ...DEFAULT_ASSISTED_KINEMATIC_SETTINGS };
    private _route: MovementRoute | null = null;
    private _cruiseSpeed = DEFAULT_ASSISTED_KINEMATIC_SETTINGS.cruiseSpeed;
    private _externalSteerFrame = false;
    private readonly _routeSample = new MovementRouteSample();
    private readonly _lookAheadSample = new MovementRouteSample();
    private readonly _desiredPosition = new THREE.Vector3();
    private readonly _desiredVelocity = new THREE.Vector3();
    private readonly _previousVelocity = new THREE.Vector3();
    private readonly _positionError = new THREE.Vector3();

    constructor(
        state: WorldFlowMotionState = new WorldFlowMotionState(),
        settings: Partial<AssistedKinematicSettings> = {},
    ) {
        this.state = state;
        this.applySettings(settings);
    }

    get route() { return this._route; }
    get cruiseSpeed() { return this._cruiseSpeed; }
    get settings(): Readonly<AssistedKinematicSettings> { return this._settings; }

    applySettings(settings: Partial<AssistedKinematicSettings>) {
        this._settings = sanitizeSettings({ ...this._settings, ...settings });
        if (!Number.isFinite(this._cruiseSpeed) || this._cruiseSpeed <= 0) {
            this._cruiseSpeed = this._settings.cruiseSpeed;
        }
        return this;
    }

    setCruiseSpeed(speed: number) {
        this._cruiseSpeed = Math.max(
            this._settings.minimumSpeed,
            Math.min(this._settings.maximumSpeed, Number.isFinite(speed) ? speed : this._settings.cruiseSpeed),
        );
        return this;
    }

    setRoute(route: MovementRoute | null, routeDistance = this.state.routeDistance) {
        this._route = route;
        this.state.routeDistance = route
            ? Math.max(0, Math.min(route.length, Number.isFinite(routeDistance) ? routeDistance : 0))
            : 0;
        return this;
    }

    setSteerFrame(right: THREE.Vector3, up: THREE.Vector3) {
        this.steerFrame.set(right, up);
        this._externalSteerFrame = true;
        return this;
    }

    clearSteerFrame() {
        this._externalSteerFrame = false;
        return this;
    }

    resetFromBoundary(boundary: Readonly<MovementBoundaryState>, routeDistance = 0) {
        this.state.position.copy(boundary.position);
        this.state.velocity.copy(boundary.velocity);
        this.state.acceleration.copy(boundary.acceleration);
        this.state.up.copy(boundary.up);
        this.state.tangent.copy(boundary.velocity);
        if (this.state.tangent.lengthSq() <= EPSILON) this.state.tangent.set(0, 0, 1);
        else this.state.tangent.normalize();
        this.state.orthonormalizeFrame(true);
        this.state.localOffset.set(0, 0, 0);
        this.state.localVelocity.set(0, 0, 0);
        this.state.routeDistance = Math.max(0, routeDistance);
        this.state.updateSpeedFromVelocity();
        return this;
    }

    update(deltaSeconds: number, intent: Readonly<WorldFlowMovementIntent> = {}) {
        const delta = Math.max(0, Math.min(
            MAX_DELTA_SECONDS,
            Number.isFinite(deltaSeconds) ? deltaSeconds : 0,
        ));
        if (delta <= 0) return this.state;

        const steerX = clampFinite(intent.steerX, -1, 1, 0);
        const steerY = clampFinite(intent.steerY, -1, 1, 0);
        const throttle = clampFinite(intent.throttle, -1, 1, 0);
        const throttleSpeed = throttle >= 0
            ? THREE.MathUtils.lerp(this._cruiseSpeed, this._settings.maximumSpeed, throttle)
            : THREE.MathUtils.lerp(this._cruiseSpeed, this._settings.minimumSpeed, -throttle);
        const boostedSpeed = intent.boost
            ? Math.min(this._settings.maximumSpeed, throttleSpeed * 1.35)
            : throttleSpeed;
        const speedAlpha = exponentialAlpha(this._settings.speedResponse, delta);
        this.state.speed += (boostedSpeed - this.state.speed) * speedAlpha;
        this.state.speed = Math.max(
            this._settings.minimumSpeed,
            Math.min(this._settings.maximumSpeed, this.state.speed),
        );

        if (!this._route || this._route.empty) {
            this._integrateFree(delta, steerX, steerY);
            return this.state;
        }

        const previousDistance = this.state.routeDistance;
        this.state.routeDistance = Math.min(
            this._route.length,
            previousDistance + this.state.speed * delta,
        );
        this._route.sampleDistance(this.state.routeDistance, this._routeSample);
        const lookAheadDistance = this.state.routeDistance + this._settings.lookAheadDistance;
        const wrappedLookAheadDistance = this._route.domain === MOVEMENT_DOMAIN.PLANET_SURFACE
            && this._route.length > EPSILON
            ? lookAheadDistance % this._route.length
            : Math.min(this._route.length, lookAheadDistance);
        this._route.sampleDistance(wrappedLookAheadDistance, this._lookAheadSample);
        this.state.domain = this._routeSample.domain;

        if (!this._externalSteerFrame) {
            this.steerFrame.right.copy(this._routeSample.right);
            this.steerFrame.up.copy(this._routeSample.up);
        }
        const localSteerX = steerX * this.steerFrame.right.dot(this._routeSample.right)
            + steerY * this.steerFrame.up.dot(this._routeSample.right);
        const localSteerY = steerX * this.steerFrame.right.dot(this._routeSample.up)
            + steerY * this.steerFrame.up.dot(this._routeSample.up);
        this._updateLocalSteer(delta, localSteerX, localSteerY);

        this._desiredPosition.copy(this._routeSample.position)
            .addScaledVector(this._routeSample.right, this.state.localOffset.x)
            .addScaledVector(this._routeSample.up, this.state.localOffset.y);
        this._positionError.copy(this._desiredPosition).sub(this.state.position);
        // A spherical surface must follow the tangent at the current sample.
        // Using a far look-ahead velocity points along a chord and pulls the
        // actor through small planets. Other domains keep their forward assist.
        this._desiredVelocity.copy(
            this._route.domain === MOVEMENT_DOMAIN.PLANET_SURFACE
                ? this._routeSample.velocity
                : this._lookAheadSample.velocity,
        )
            .addScaledVector(this._routeSample.right, this.state.localVelocity.x)
            .addScaledVector(this._routeSample.up, this.state.localVelocity.y)
            .addScaledVector(this._positionError, this._settings.routePositionResponse);
        this._previousVelocity.copy(this.state.velocity);
        this.state.velocity.lerp(
            this._desiredVelocity,
            exponentialAlpha(this._settings.routeVelocityResponse, delta),
        );
        this.state.position.addScaledVector(this.state.velocity, delta);
        this.state.acceleration.copy(this.state.velocity)
            .sub(this._previousVelocity)
            .divideScalar(delta);
        this.state.tangent.copy(this.state.velocity);
        if (this.state.tangent.lengthSq() <= EPSILON) this.state.tangent.copy(this._routeSample.tangent);
        else this.state.tangent.normalize();
        this.state.up.copy(this._routeSample.up);
        this.state.orthonormalizeFrame(true);
        this.state.elapsedTime += delta;
        this.state.updateSpeedFromVelocity();
        return this.state;
    }

    private _updateLocalSteer(delta: number, steerX: number, steerY: number) {
        const maximum = this._settings.maximumSteerOffset;
        const targetX = steerX * maximum;
        const targetY = steerY * maximum;
        const inputMagnitude = Math.hypot(steerX, steerY);
        const accelerationResponse = Math.sqrt(
            Math.max(0.001, this._settings.steerAcceleration) / Math.max(0.001, maximum),
        ) * 2;
        const response = inputMagnitude > 0.001
            ? Math.max(0.5, accelerationResponse)
            : this._settings.steerReleaseResponse;
        this._stepLocalSpring("x", targetX, response, delta);
        this._stepLocalSpring("y", targetY, response, delta);

        // This remains a numerical safety net. The spring approaches the
        // sector boundary asymptotically, so normal play no longer hits a hard
        // positional clamp or loses velocity in one frame.
        const offsetLengthSq = this.state.localOffset.x * this.state.localOffset.x
            + this.state.localOffset.y * this.state.localOffset.y;
        if (offsetLengthSq > maximum * maximum) {
            const scale = maximum / Math.sqrt(offsetLengthSq);
            this.state.localOffset.x *= scale;
            this.state.localOffset.y *= scale;
            const outwardVelocity = this.state.localVelocity.x * this.state.localOffset.x
                + this.state.localVelocity.y * this.state.localOffset.y;
            if (outwardVelocity > 0) {
                const inverseLengthSq = 1 / Math.max(EPSILON, maximum * maximum);
                this.state.localVelocity.x -= outwardVelocity * this.state.localOffset.x * inverseLengthSq;
                this.state.localVelocity.y -= outwardVelocity * this.state.localOffset.y * inverseLengthSq;
            }
        }
    }

    private _stepLocalSpring(
        axis: "x" | "y",
        target: number,
        response: number,
        delta: number,
    ) {
        const omega = Math.max(0.1, response) * Math.PI;
        const f = 1 + 2 * delta * omega;
        const hoo = delta * omega * omega;
        const hhoo = delta * hoo;
        const inverse = 1 / (f + hhoo);
        const position = this.state.localOffset[axis];
        const velocity = this.state.localVelocity[axis];
        this.state.localOffset[axis] = (
            f * position + delta * velocity + hhoo * target
        ) * inverse;
        this.state.localVelocity[axis] = (
            velocity + hoo * (target - position)
        ) * inverse;
    }

    private _integrateFree(delta: number, steerX: number, steerY: number) {
        this._previousVelocity.copy(this.state.velocity);
        this.state.velocity.addScaledVector(this.steerFrame.right, steerX * this._settings.steerAcceleration * delta);
        this.state.velocity.addScaledVector(this.steerFrame.up, steerY * this._settings.steerAcceleration * delta);
        if (this.state.velocity.lengthSq() <= EPSILON) this.state.velocity.set(0, 0, this.state.speed);
        else this.state.velocity.setLength(this.state.speed);
        this.state.position.addScaledVector(this.state.velocity, delta);
        this.state.acceleration.copy(this.state.velocity).sub(this._previousVelocity).divideScalar(delta);
        this.state.tangent.copy(this.state.velocity).normalize();
        this.state.orthonormalizeFrame(true);
        this.state.elapsedTime += delta;
    }
}

function sanitizeSettings(settings: AssistedKinematicSettings): AssistedKinematicSettings {
    const minimumSpeed = positive(settings.minimumSpeed, 1);
    const maximumSpeed = Math.max(minimumSpeed, positive(settings.maximumSpeed, minimumSpeed));
    return {
        cruiseSpeed: clamp(positive(settings.cruiseSpeed, minimumSpeed), minimumSpeed, maximumSpeed),
        minimumSpeed,
        maximumSpeed,
        speedResponse: positive(settings.speedResponse, 1),
        routePositionResponse: positive(settings.routePositionResponse, 1),
        routeVelocityResponse: positive(settings.routeVelocityResponse, 1),
        steerAcceleration: Math.max(0, finite(settings.steerAcceleration, 0)),
        steerReleaseResponse: positive(settings.steerReleaseResponse, 1),
        maximumSteerOffset: Math.max(0.001, finite(settings.maximumSteerOffset, 1)),
        lookAheadDistance: Math.max(0, finite(settings.lookAheadDistance, 0)),
    };
}

function exponentialAlpha(response: number, delta: number) {
    return 1 - Math.exp(-Math.max(0, response) * delta);
}

function finite(value: number, fallback: number) {
    return Number.isFinite(value) ? value : fallback;
}

function positive(value: number, fallback: number) {
    const normalized = finite(value, fallback);
    return normalized > EPSILON ? normalized : fallback;
}

function clamp(value: number, minimum: number, maximum: number) {
    return Math.max(minimum, Math.min(maximum, value));
}
