import * as THREE from "three";
import type { CorridorCameraPose } from "./CorridorCameraTypes";

export type CorridorChaseCameraFrame = {
    position: THREE.Vector3;
    tangent: THREE.Vector3;
    up: THREE.Vector3;
    right: THREE.Vector3;
};

export type CorridorChaseCameraProfile = {
    distance: number;
    height: number;
    lateral: number;
    lookAhead: number;
    fov: number;
};

/**
 * Прямая hero-relative камера для поверхности, tunnel и открытого космоса.
 * Не решает visibility всей сцены: safety-коррекция остаётся ответственностью
 * camera director. Все переданные буферы обновляются in-place без аллокаций.
 */
export class CorridorChaseCameraRig {
    writePose(
        frame: CorridorChaseCameraFrame,
        profile: CorridorChaseCameraProfile,
        target: CorridorCameraPose,
    ) {
        target.position.copy(frame.position)
            .addScaledVector(frame.tangent, -profile.distance)
            .addScaledVector(frame.up, profile.height)
            .addScaledVector(frame.right, profile.lateral);
        target.lookAt.copy(frame.position).addScaledVector(frame.tangent, profile.lookAhead);
        target.up.copy(frame.up);
        if (target.up.lengthSq() > 1e-8) target.up.normalize();
        else target.up.set(0, 1, 0);
        target.fov = profile.fov;
        return target;
    }

    blendPoses(
        from: CorridorCameraPose,
        to: CorridorCameraPose,
        weight: number,
        target: CorridorCameraPose,
    ) {
        const t = THREE.MathUtils.clamp(weight, 0, 1);
        const fromPositionX = from.position.x;
        const fromPositionY = from.position.y;
        const fromPositionZ = from.position.z;
        const toPositionX = to.position.x;
        const toPositionY = to.position.y;
        const toPositionZ = to.position.z;
        const fromLookAtX = from.lookAt.x;
        const fromLookAtY = from.lookAt.y;
        const fromLookAtZ = from.lookAt.z;
        const toLookAtX = to.lookAt.x;
        const toLookAtY = to.lookAt.y;
        const toLookAtZ = to.lookAt.z;
        const fromUpX = from.up.x;
        const fromUpY = from.up.y;
        const fromUpZ = from.up.z;
        const toUpX = to.up.x;
        const toUpY = to.up.y;
        const toUpZ = to.up.z;
        const fromFov = from.fov;
        const toFov = to.fov;

        target.position.set(
            THREE.MathUtils.lerp(fromPositionX, toPositionX, t),
            THREE.MathUtils.lerp(fromPositionY, toPositionY, t),
            THREE.MathUtils.lerp(fromPositionZ, toPositionZ, t),
        );
        target.lookAt.set(
            THREE.MathUtils.lerp(fromLookAtX, toLookAtX, t),
            THREE.MathUtils.lerp(fromLookAtY, toLookAtY, t),
            THREE.MathUtils.lerp(fromLookAtZ, toLookAtZ, t),
        );
        target.up.set(
            THREE.MathUtils.lerp(fromUpX, toUpX, t),
            THREE.MathUtils.lerp(fromUpY, toUpY, t),
            THREE.MathUtils.lerp(fromUpZ, toUpZ, t),
        );
        if (target.up.lengthSq() > 1e-8) target.up.normalize();
        else if (fromUpX * fromUpX + fromUpY * fromUpY + fromUpZ * fromUpZ > 1e-8) {
            target.up.set(fromUpX, fromUpY, fromUpZ).normalize();
        } else if (toUpX * toUpX + toUpY * toUpY + toUpZ * toUpZ > 1e-8) {
            target.up.set(toUpX, toUpY, toUpZ).normalize();
        } else {
            target.up.set(0, 1, 0);
        }
        target.fov = THREE.MathUtils.lerp(fromFov, toFov, t);
        return target;
    }
}
