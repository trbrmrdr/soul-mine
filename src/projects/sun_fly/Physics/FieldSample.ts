import { Vector3 } from "three";

export type FieldProfile = {
    gravity_v: Vector3;
    near_h: number;
    block_k: number;
    soft_depth: number;
    stick_k: number;
    drag_k: number;
    friction_k: number;
};

export type FieldSample = {
    phi: number;
    boundary_point: Vector3;
    normal: Vector3;
    flow_v: Vector3;
    gravity_v: Vector3;
    near_h: number;
    boundary_w: number;
    block_k: number;
    soft_depth: number;
    stick_k: number;
    drag_k: number;
    friction_k: number;
};

function clamp01(v: number) {
    return Math.min(1, Math.max(0, v));
}

export function computeNearFieldWeight(phi: number, near_h: number) {
    const safeNear = Math.max(0.0001, Number(near_h) || 0.0001);
    if (phi <= 0) return 1;
    return clamp01(1 - phi / safeNear);
}

export function createFieldSample(): FieldSample {
    return {
        phi: 0,
        boundary_point: new Vector3(),
        normal: new Vector3(0, 1, 0),
        flow_v: new Vector3(),
        gravity_v: new Vector3(0, -1, 0),
        near_h: 0.4,
        boundary_w: 1,
        block_k: 1,
        soft_depth: 0,
        stick_k: 0,
        drag_k: 0,
        friction_k: 0,
    };
}
