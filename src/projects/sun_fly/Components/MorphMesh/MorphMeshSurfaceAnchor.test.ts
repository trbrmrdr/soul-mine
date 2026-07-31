import { Vector3 } from "three";

import { resolveMorphSurfaceAnchor } from "./MorphMeshSurfaceAnchor";

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertVector(
    actual: Readonly<Vector3>,
    x: number,
    y: number,
    z: number,
    label: string,
) {
    assert(
        actual.x === x && actual.y === y && actual.z === z,
        `${label}: expected (${x}, ${y}, ${z}), got (${actual.x}, ${actual.y}, ${actual.z})`,
    );
}

const ownerPosition = new Vector3(2, -7, 3);
const localFocus = new Vector3(42, 80, -31);
const out = new Vector3();

assert(
    resolveMorphSurfaceAnchor(out, localFocus, ownerPosition) === out,
    "surface anchor reuses caller output",
);
assertVector(out, 42, -7, -31, "surface anchor follows focus XZ with stable owner Y");

localFocus.set(65, 130, -45);
assertVector(
    resolveMorphSurfaceAnchor(out, localFocus, ownerPosition),
    65,
    -7,
    -45,
    "surface anchor ignores Hero Y while retaining focus XZ",
);

assertVector(
    resolveMorphSurfaceAnchor(out, null, ownerPosition),
    2,
    -7,
    3,
    "missing focus falls back to the owner transform",
);

console.log("MorphMesh surface anchor tests passed");
