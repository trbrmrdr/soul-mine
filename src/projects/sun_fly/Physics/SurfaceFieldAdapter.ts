import { Vector3 } from "three";

import { WorldField } from "../Components/WorldField/WorldField";
import { computeNearFieldWeight, createFieldSample, FieldProfile, FieldSample } from "./FieldSample";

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
