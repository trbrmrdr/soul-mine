import { Vector3 } from "three";

import { WorldField } from "../Components/WorldField/WorldField";
import { computeFieldHeightWeight, computeNearFieldWeight, createFieldSample, FieldProfile, FieldSample } from "./FieldSample";

export type SurfaceBoundarySample = {
    field: FieldSample;
    margin: number;
    margin_y: number;
    depth: number;
    inside_margin: boolean;
};

export function createSurfaceBoundarySample(): SurfaceBoundarySample {
    return {
        field: createFieldSample(),
        margin: 0,
        margin_y: 0,
        depth: 0,
        inside_margin: false,
    };
}

export function sampleSurfaceField(
    worldField: WorldField,
    posWorld: Vector3,
    profile: FieldProfile,
    out: FieldSample = createFieldSample(),
    boundaryYOverride?: number,
    normalOverride?: Vector3,
) {
    const boundaryY = Number.isFinite(boundaryYOverride)
        ? boundaryYOverride as number
        : worldField.sampleHeightWorld(posWorld);

    out.phi = posWorld.y - boundaryY;
    out.boundary_point.set(posWorld.x, boundaryY, posWorld.z);
    if (normalOverride) {
        out.normal.copy(normalOverride);
    } else {
        out.normal.copy(worldField.sampleNormalWorld(posWorld));
    }
    out.flow_v.set(worldField.speed.x, 0, worldField.speed.y);
    out.gravity_v.copy(profile.gravity_v);
    out.field_h = Math.max(0.0001, Number(profile.field_h ?? profile.near_h) || profile.near_h || 0.0001);
    out.field_curve_mode = profile.field_curve_mode ?? "CURVE";
    out.field_curve = profile.field_curve;
    out.field_w = computeFieldHeightWeight(
        out.phi - (profile.hold_target_phi ?? 0),
        out.field_h,
        out.field_curve,
        out.field_curve_mode,
    );
    out.near_h = Math.max(0.0001, Number(profile.near_h ?? out.field_h) || out.field_h);
    out.boundary_w = computeNearFieldWeight(out.phi, out.near_h);
    out.hold_k = profile.hold_k;
    out.hold_target_phi = profile.hold_target_phi;
    out.flow_k = profile.flow_k;
    out.block_k = profile.block_k;
    out.soft_depth = profile.soft_depth;
    out.stick_k = profile.stick_k;
    out.drag_k = profile.drag_k;
    out.friction_k = profile.friction_k;
    return out;
}

/** Reuses the sampled boundary/normal after Hero changed only its Y position. */
export function refreshSurfaceFieldDistance(out: FieldSample, worldY: number) {
    out.phi = worldY - out.boundary_point.y;
    out.field_w = computeFieldHeightWeight(
        out.phi - (out.hold_target_phi ?? 0),
        out.field_h,
        out.field_curve,
        out.field_curve_mode,
    );
    out.boundary_w = computeNearFieldWeight(out.phi, out.near_h);
    return out;
}

export function sampleSurfaceBoundary(
    worldField: WorldField,
    posWorld: Vector3,
    profile: FieldProfile,
    margin = 0,
    out: SurfaceBoundarySample = createSurfaceBoundarySample(),
) {
    sampleSurfaceField(worldField, posWorld, profile, out.field);
    out.margin = Math.max(0, Number(margin) || 0);
    out.margin_y = out.field.boundary_point.y + out.margin;
    out.depth = out.margin_y - posWorld.y;
    out.inside_margin = out.depth > 0;
    return out;
}
