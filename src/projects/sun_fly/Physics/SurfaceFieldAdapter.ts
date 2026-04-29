import { Vector3 } from "three";

import { WorldField } from "../Components/WorldField/WorldField";
import { computeNearFieldWeight, createFieldSample, FieldProfile, FieldSample } from "./FieldSample";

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
) {
    const boundaryY = worldField.sampleHeightWorld(posWorld);

    out.phi = posWorld.y - boundaryY;
    out.boundary_point.set(posWorld.x, boundaryY, posWorld.z);
    out.normal.copy(worldField.sampleNormalWorld(posWorld));
    out.flow_v.set(worldField.speed.x, 0, worldField.speed.y);
    out.gravity_v.copy(profile.gravity_v);
    out.near_h = profile.near_h;
    out.boundary_w = computeNearFieldWeight(out.phi, out.near_h);
    out.block_k = profile.block_k;
    out.soft_depth = profile.soft_depth;
    out.stick_k = profile.stick_k;
    out.drag_k = profile.drag_k;
    out.friction_k = profile.friction_k;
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
