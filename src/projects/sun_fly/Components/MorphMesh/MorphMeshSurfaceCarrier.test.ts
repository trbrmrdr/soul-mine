import { Vector2, Vector3 } from "three";

import { MorphMeshSurfaceCarrier } from "./MorphMeshSurfaceCarrier";

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

const carrier = new MorphMeshSurfaceCarrier();
const childIdentity = { id: "surface-sector" };
(carrier as any).userData.identityProbe = childIdentity;
carrier.setProductionFocus({
    valid: true,
    localRenderPosition: new Vector3(47, 12, -31),
    origin: new Vector3(2, -0.02, 3),
} as any);
assert(carrier.position.x === 45 && carrier.position.y === 0 && carrier.position.z === -34, "carrier follows local XZ only");
assert((carrier as any).userData.identityProbe === childIdentity, "carrier movement retains content identity");

const out = new Vector2();
carrier.resolveHeightTextureOffset({
    getDataWindowCenterField: (target: Vector2) => target.set(120.5, -79.25),
    getHeightTextureCenterField: (target: Vector2) => target.set(120, -80),
} as any, out);
assert(out.x === 0.5 && out.y === 0.75, "Morph texture offset is F-T");

console.log("MorphMesh surface carrier tests passed");
