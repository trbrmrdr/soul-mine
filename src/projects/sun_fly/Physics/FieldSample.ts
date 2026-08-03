import { Vector3 } from "three";
import {
    Curve4,
    CURVE_PRESETS,
    evalCurve,
} from "@soulmine/tp-menu/tweakpane/MotionCurve";

export type FieldCurveMode = "CONSTANT" | "CURVE";
export type FieldDistanceMode = "height" | "euclidean";
export type FieldBoundaryKind = "height" | "solid_top" | "solid_side" | "solid_bottom";

export type FieldProfile = {
    gravity_v: Vector3;
    field_h: number;
    field_curve_mode: FieldCurveMode;
    field_curve: Curve4;
    near_h: number;
    hold_k: number;
    hold_target_phi: number;
    flow_k: number;
    block_k: number;
    soft_depth: number;
    stick_k: number;
    drag_k: number;
    friction_k: number;
};

export type FieldSample = {
    phi: number;
    distance_mode: FieldDistanceMode;
    boundary_kind: FieldBoundaryKind;
    boundary_point: Vector3;
    normal: Vector3;
    flow_v: Vector3;
    gravity_v: Vector3;
    field_h: number;
    field_curve_mode: FieldCurveMode;
    field_curve: Curve4;
    field_w: number;
    near_h: number;
    boundary_w: number;
    hold_k: number;
    hold_target_phi: number;
    flow_k: number;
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

export function computeFieldHeightWeight(
    phi: number,
    field_h: number,
    curve: Curve4 = CURVE_PRESETS.linear,
    mode: FieldCurveMode = "CURVE",
) {
    const safeHeight = Math.max(0.0001, Number(field_h) || 0.0001);
    const t = clamp01(1 - Math.abs(phi) / safeHeight);
    if (mode === "CONSTANT") return t > 0 ? 1 : 0;
    return evalCurve(curve, t);
}

export function createFieldSample(): FieldSample {
    return {
        phi: 0,
        distance_mode: "height",
        boundary_kind: "height",
        boundary_point: new Vector3(),
        normal: new Vector3(0, 1, 0),
        flow_v: new Vector3(),
        gravity_v: new Vector3(0, -1, 0),
        field_h: 0.4,
        field_curve_mode: "CURVE",
        field_curve: [0, 0, 1, 1],
        field_w: 1,
        near_h: 0.4,
        boundary_w: 1,
        hold_k: 0,
        hold_target_phi: 0,
        flow_k: 0,
        block_k: 1,
        soft_depth: 0,
        stick_k: 0,
        drag_k: 0,
        friction_k: 0,
    };
}
