import { Euler, Group, Quaternion, Vector3 } from "three";

import {
    createEditableTransformFrame,
    createFramedLocalOffsetCodec,
    createLocalEulerCodec,
    createUniformRadiusCodec,
    createWorldPositionCodec,
    createXyzExtentsCodec,
} from "./EditableTransformCodecs";

const EPSILON = 0.000001;

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > EPSILON) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function assertVector(actual: Vector3, expected: Vector3, label: string) {
    assertNear(actual.x, expected.x, `${label}.x`);
    assertNear(actual.y, expected.y, `${label}.y`);
    assertNear(actual.z, expected.z, `${label}.z`);
}

function assertQuaternion(actual: Quaternion, expected: Quaternion, label: string) {
    const alignment = Math.abs(actual.dot(expected));
    assertNear(alignment, 1, label);
}

function createParentedObject() {
    const parent = new Group();
    parent.position.set(4, -2, 7);
    parent.quaternion.setFromEuler(new Euler(0.2, -0.4, 0.15, "XYZ"));
    parent.scale.setScalar(2);
    const object = new Group();
    parent.add(object);
    parent.updateMatrixWorld(true);
    return object;
}

function testWorldPosition() {
    const codec = createWorldPositionCodec();
    const frame = createEditableTransformFrame();
    frame.quaternion.setFromEuler(new Euler(0.1, 0.5, -0.2, "XYZ"));
    const object = createParentedObject();
    const expected = new Vector3(-3, 5, 8);
    codec.write(object, frame, expected);
    assertVector(object.getWorldPosition(new Vector3()), expected, "world position write");
    assertVector(codec.read(object, frame, new Vector3()), expected, "world position read");
    assertQuaternion(
        object.getWorldQuaternion(new Quaternion()),
        frame.quaternion,
        "world position oriented frame",
    );
}

function testFramedLocalOffset() {
    const codec = createFramedLocalOffsetCodec();
    const frame = createEditableTransformFrame();
    frame.origin.set(2, 3, -4);
    frame.quaternion.setFromEuler(new Euler(-0.25, 0.7, 0.3, "XYZ"));
    const object = createParentedObject();
    const offset = new Vector3(0.4, -1.2, 2.5);
    const expectedWorld = offset.clone().applyQuaternion(frame.quaternion).add(frame.origin);
    codec.write(object, frame, offset);
    assertVector(
        object.getWorldPosition(new Vector3()),
        expectedWorld,
        "framed offset world position",
    );
    assertVector(codec.read(object, frame, new Vector3()), offset, "framed offset inverse");
}

function testLocalEuler() {
    const codec = createLocalEulerCodec();
    const frame = createEditableTransformFrame();
    frame.origin.set(-1, 0.5, 6);
    frame.quaternion.setFromEuler(new Euler(0.3, -0.2, 0.4, "XYZ"));
    const object = createParentedObject();
    const value = new Vector3(-0.35, 0.45, 0.2);
    codec.write(object, frame, value);
    const roundTrip = codec.read(object, frame, new Vector3());
    const expected = new Quaternion().setFromEuler(new Euler(value.x, value.y, value.z, "XYZ"));
    const actual = new Quaternion().setFromEuler(
        new Euler(roundTrip.x, roundTrip.y, roundTrip.z, "XYZ"),
    );
    assertQuaternion(actual, expected, "local Euler inverse");
    assertVector(object.getWorldPosition(new Vector3()), frame.origin, "local Euler anchor");
}

function testUniformRadius() {
    const codec = createUniformRadiusCodec();
    const frame = createEditableTransformFrame();
    frame.origin.set(1, 2, 3);
    const object = createParentedObject();
    codec.write(object, frame, 1.75);
    assertVector(
        object.getWorldScale(new Vector3()),
        new Vector3(1.75, 1.75, 1.75),
        "uniform radius write",
    );
    object.scale.x *= 2;
    object.updateMatrixWorld(true);
    const radius = codec.read(object, frame, "X");
    assertNear(radius, 3.5, "uniform radius active axis");
    codec.write(object, frame, radius);
    assertVector(
        object.getWorldScale(new Vector3()),
        new Vector3(3.5, 3.5, 3.5),
        "uniform radius normalization",
    );
}

function testXyzExtents() {
    const codec = createXyzExtentsCodec();
    const frame = createEditableTransformFrame();
    frame.origin.set(3, -1, 2);
    frame.quaternion.setFromEuler(new Euler(0, 0.8, 0, "XYZ"));
    const object = createParentedObject();
    const extents = new Vector3(0.4, 1.6, 2.2);
    codec.write(object, frame, extents);
    assertVector(object.getWorldScale(new Vector3()), extents, "XYZ extents write");
    assertVector(codec.read(object, frame, new Vector3()), extents, "XYZ extents read");
    assertQuaternion(
        object.getWorldQuaternion(new Quaternion()),
        frame.quaternion,
        "XYZ extents oriented frame",
    );
}

testWorldPosition();
testFramedLocalOffset();
testLocalEuler();
testUniformRadius();
testXyzExtents();

console.log("EditableTransformCodecs tests passed");

