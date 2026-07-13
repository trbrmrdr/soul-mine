import * as THREE from "three";

export type FlightCorridorMissReason =
    | "outsideRadius"
    | "badApproachAngle"
    | "excessLateralSpeed";

export type FlightCorridorCaptureResult = {
    eligible: boolean;
    distance: number;
    lateralError: number;
    approachAngle: number;
    lateralSpeed: number;
    reason: FlightCorridorMissReason | null;
};

export type FlightCorridorCaptureTest = {
    position: Readonly<THREE.Vector3>;
    velocity: Readonly<THREE.Vector3>;
    tangent: Readonly<THREE.Vector3>;
    landingPosition: Readonly<THREE.Vector3>;
    landingTangent: Readonly<THREE.Vector3>;
    captureRadius: number;
    maxApproachAngle: number;
    maxLateralSpeed: number;
};

/** Проверяет фактический world frame, а не progress маршрута. */
export class FlightCorridorCaptureResolver {
    readonly result: FlightCorridorCaptureResult = {
        eligible: false,
        distance: Infinity,
        lateralError: Infinity,
        approachAngle: 180,
        lateralSpeed: Infinity,
        reason: "outsideRadius",
    };

    private readonly _toLanding = new THREE.Vector3();
    private readonly _landingTangent = new THREE.Vector3(1, 0, 0);
    private readonly _velocity = new THREE.Vector3();
    private readonly _lateral = new THREE.Vector3();

    evaluate(test: FlightCorridorCaptureTest) {
        this._landingTangent.copy(test.landingTangent).normalize();
        if (this._landingTangent.lengthSq() < 0.000001) {
            this._landingTangent.copy(test.tangent).normalize();
        }
        this._toLanding.copy(test.landingPosition).sub(test.position);
        const along = this._toLanding.dot(this._landingTangent);
        this._lateral.copy(this._toLanding).addScaledVector(this._landingTangent, -along);

        this._velocity.copy(test.velocity);
        const speed = this._velocity.length();
        if (speed > 0.000001) this._velocity.multiplyScalar(1 / speed);
        else this._velocity.copy(test.tangent).normalize();
        const approachDot = THREE.MathUtils.clamp(this._velocity.dot(this._landingTangent), -1, 1);
        const approachAngle = THREE.MathUtils.radToDeg(Math.acos(approachDot));

        this._lateral.copy(test.velocity)
            .addScaledVector(this._landingTangent, -test.velocity.dot(this._landingTangent));
        const lateralSpeed = this._lateral.length();
        const lateralError = this._toLanding
            .addScaledVector(this._landingTangent, -along)
            .length();
        const captureRadius = Math.max(0, test.captureRadius);
        const maxApproachAngle = THREE.MathUtils.clamp(test.maxApproachAngle, 0, 180);
        const maxLateralSpeed = Math.max(0, test.maxLateralSpeed);

        let reason: FlightCorridorMissReason | null = null;
        if (lateralError > captureRadius) reason = "outsideRadius";
        else if (approachAngle > maxApproachAngle) reason = "badApproachAngle";
        else if (lateralSpeed > maxLateralSpeed) reason = "excessLateralSpeed";

        this.result.eligible = reason === null;
        this.result.distance = test.position.distanceTo(test.landingPosition);
        this.result.lateralError = lateralError;
        this.result.approachAngle = approachAngle;
        this.result.lateralSpeed = lateralSpeed;
        this.result.reason = reason;
        return this.result;
    }
}
