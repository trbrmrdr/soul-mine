import { Vector3 } from "three";

type DampedNumberResult = {
    value: number;
    velocity: number;
};

const NUMBER_RESULT: DampedNumberResult = {
    value: 0,
    velocity: 0,
};

function smoothDampNumber(
    current: number,
    target: number,
    velocity: number,
    smoothTime: number,
    delta: number,
    maxSpeed = Infinity,
    snapToTarget = false,
    out = NUMBER_RESULT,
) {
    const time = Math.max(0.0001, smoothTime);
    const dt = Math.max(0, delta);
    if (dt <= 0) {
        out.value = current;
        out.velocity = velocity;
        return out;
    }

    const omega = 2 / time;
    const x = omega * dt;
    const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);

    const originalTarget = target;
    const maxChange = Number.isFinite(maxSpeed)
        ? Math.max(0, maxSpeed) * time
        : Infinity;
    let change = current - target;
    if (Number.isFinite(maxChange)) {
        change = Math.max(-maxChange, Math.min(maxChange, change));
    }
    target = current - change;

    const temp = (velocity + omega * change) * dt;
    let nextVelocity = (velocity - omega * temp) * exp;
    let value = target + (change + temp) * exp;

    if (snapToTarget && (originalTarget - current > 0) === (value > originalTarget)) {
        value = originalTarget;
        nextVelocity = dt > 0 ? (value - originalTarget) / dt : 0;
    }

    out.value = value;
    out.velocity = nextVelocity;
    return out;
}

export function smoothDampVector3(
    current: Vector3,
    target: Vector3,
    velocity: Vector3,
    smoothTime: number,
    delta: number,
    maxSpeed = Infinity,
    snapToTarget = false,
) {
    const x = smoothDampNumber(current.x, target.x, velocity.x, smoothTime, delta, maxSpeed, snapToTarget);
    const nextX = x.value;
    const velocityX = x.velocity;
    const y = smoothDampNumber(current.y, target.y, velocity.y, smoothTime, delta, maxSpeed, snapToTarget);
    const nextY = y.value;
    const velocityY = y.velocity;
    const z = smoothDampNumber(current.z, target.z, velocity.z, smoothTime, delta, maxSpeed, snapToTarget);
    const nextZ = z.value;
    const velocityZ = z.velocity;

    current.set(nextX, nextY, nextZ);
    velocity.set(velocityX, velocityY, velocityZ);
    return current;
}

export class DampedVector3 {
    readonly value = new Vector3();
    readonly velocity = new Vector3();

    reset(value: Vector3) {
        this.value.copy(value);
        this.velocity.set(0, 0, 0);
        return this;
    }

    update(target: Vector3, smoothTime: number, delta: number, maxSpeed = Infinity, snapToTarget = false) {
        smoothDampVector3(this.value, target, this.velocity, smoothTime, delta, maxSpeed, snapToTarget);
        return this.value;
    }
}
