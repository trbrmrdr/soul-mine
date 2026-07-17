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

export type ClosedSolidRegion = "top" | "side" | "bottom";

export type ClosedSolidSample = {
    hit: boolean;
    phi: number;
    boundaryPoint: Vector3;
    normal: Vector3;
    region: ClosedSolidRegion;
    recordKey: string | null;
};

export interface ClosedSolidFieldSource {
    sampleSolidWorld(position: Vector3, out: ClosedSolidSample): boolean;
    isSolidFieldActive?(): boolean;
    getCollisionSampleSpacing?(): number;
}

export function createClosedSolidSample(): ClosedSolidSample {
    return {
        hit: false,
        phi: Number.POSITIVE_INFINITY,
        boundaryPoint: new Vector3(),
        normal: new Vector3(0, 1, 0),
        region: "top",
        recordKey: null,
    };
}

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
    out.distance_mode = "height";
    out.boundary_kind = "height";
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

/**
 * Composes an optional closed solid with the height-field as a union: min(phi).
 * Side/bottom are boundary-only; only a top face may participate in support.
 */
export function composeClosedSolidField(
    source: ClosedSolidFieldSource | null,
    posWorld: Vector3,
    profile: FieldProfile,
    out: FieldSample,
    solid: ClosedSolidSample,
) {
    if (!source || source.isSolidFieldActive?.() === false) return false;
    if (!source.sampleSolidWorld(posWorld, solid)) return false;
    if (solid.phi >= out.phi - 0.000001) return false;

    out.phi = solid.phi;
    out.distance_mode = "euclidean";
    out.boundary_kind = solid.region === "top"
        ? "solid_top"
        : solid.region === "side"
            ? "solid_side"
            : "solid_bottom";
    out.boundary_point.copy(solid.boundaryPoint);
    out.normal.copy(solid.normal);
    // IslandField records are stable in layout-field space. Never inherit the
    // ground WorldField scroll velocity from the sample that lost this union.
    out.flow_v.set(0, 0, 0);
    out.gravity_v.copy(profile.gravity_v);
    out.field_h = Math.max(0.0001, Number(profile.field_h ?? profile.near_h) || profile.near_h || 0.0001);
    out.field_curve_mode = profile.field_curve_mode ?? "CURVE";
    out.field_curve = profile.field_curve;
    out.near_h = Math.max(0.0001, Number(profile.near_h ?? out.field_h) || out.field_h);
    out.boundary_w = computeNearFieldWeight(out.phi, out.near_h);
    const supportsBody = solid.region === "top" && out.normal.y > 0.35;
    out.field_w = supportsBody
        ? computeFieldHeightWeight(
            out.phi - (profile.hold_target_phi ?? 0),
            out.field_h,
            out.field_curve,
            out.field_curve_mode,
        )
        : 0;
    out.hold_k = supportsBody ? profile.hold_k : 0;
    out.hold_target_phi = supportsBody ? profile.hold_target_phi : 0;
    out.flow_k = supportsBody ? profile.flow_k : 0;
    out.block_k = profile.block_k;
    out.soft_depth = profile.soft_depth;
    out.stick_k = supportsBody ? profile.stick_k : 0;
    out.drag_k = supportsBody ? profile.drag_k : 0;
    out.friction_k = supportsBody ? profile.friction_k : 0;
    return true;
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
