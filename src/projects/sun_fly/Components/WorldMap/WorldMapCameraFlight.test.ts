import { PerspectiveCamera, Quaternion, Vector3 } from "three";

import {
    WorldMapCameraFlight,
    type WorldMapCameraFlightDestination,
} from "./WorldMapCameraFlight";
import type { WorldMapRuntime } from "./WorldMapRuntime";

const EPSILON = 0.000001;

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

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
    assertNear(Math.abs(actual.dot(expected)), 1, label);
}

function createCamera(position: Vector3, target: Vector3) {
    const camera = new PerspectiveCamera(50, 1, 0.01, 200);
    camera.position.copy(position);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    return camera;
}

function createMap(
    position = new Vector3(24, 32, 18),
    target = new Vector3(4, 0, -3),
) {
    return {
        config: {
            editor: {
                map_camera: {
                    x: position.x,
                    y: position.y,
                    z: position.z,
                    tx: target.x,
                    ty: target.y,
                    tz: target.z,
                },
            },
        },
        getDocumentLayout: () => null,
    } as unknown as WorldMapRuntime;
}

function runToCompletion(
    flight: WorldMapCameraFlight,
    map: WorldMapRuntime,
    camera: PerspectiveCamera,
    target: Vector3,
    dynamicReturn: WorldMapCameraFlightDestination | null = null,
) {
    let frames = 0;
    while (frames < 20) {
        frames += 1;
        const frame = flight.prepareFrame(map, camera, target, 0.1, dynamicReturn);
        if (frame.completed) return { frames, completed: frame.completed };
    }
    throw new Error("flight did not complete");
}

function testSymmetricEnterExit() {
    const returnPosition = new Vector3(1, 3, 9);
    const returnTarget = new Vector3(-2, 1, 0);
    const mapPosition = new Vector3(24, 32, 18);
    const mapTarget = new Vector3(4, 0, -3);
    const camera = createCamera(returnPosition, returnTarget);
    const orbitTarget = returnTarget.clone();
    const map = createMap(mapPosition, mapTarget);
    const flight = new WorldMapCameraFlight();
    const returnQuaternion = camera.quaternion.clone();

    flight.captureReturnPose(camera, orbitTarget);
    flight.requestEnter();
    const firstEnter = flight.prepareFrame(map, camera, orbitTarget, 0.1);
    assert(firstEnter.updated, "enter updates first frame");
    assert(
        camera.position.distanceTo(mapPosition) > EPSILON,
        "enter does not teleport to Map pose on first frame",
    );
    let enterFrames = 1;
    while (!firstEnter.completed && flight.phase !== "idle") {
        enterFrames += 1;
        const frame = flight.prepareFrame(map, camera, orbitTarget, 0.1);
        if (frame.completed) break;
    }
    assertVector(camera.position, mapPosition, "enter final position");
    assertVector(orbitTarget, mapTarget, "enter final target");
    assert(flight.hasEstablishedMapPose, "Map pose established after enter");

    flight.requestExit();
    assertVector(camera.position, mapPosition, "exit request keeps current pose");
    const firstExit = flight.prepareFrame(map, camera, orbitTarget, 0.1);
    assert(firstExit.updated, "exit updates first frame");
    assert(
        camera.position.distanceTo(returnPosition) > EPSILON,
        "exit does not teleport to return pose on first frame",
    );
    let exitFrames = 1;
    while (!firstExit.completed && flight.phase !== "idle") {
        exitFrames += 1;
        const frame = flight.prepareFrame(map, camera, orbitTarget, 0.1);
        if (frame.completed) break;
    }
    assertVector(camera.position, returnPosition, "exit final position");
    assertVector(orbitTarget, returnTarget, "exit final target");
    assertQuaternion(camera.quaternion, returnQuaternion, "exit final quaternion");
    assertNear(exitFrames, enterFrames, "symmetric frame count");
}

function testRapidRetargetUsesInterpolatedPose() {
    const returnPosition = new Vector3(0, 2, 8);
    const returnTarget = new Vector3(0, 1, 0);
    const camera = createCamera(returnPosition, returnTarget);
    const orbitTarget = returnTarget.clone();
    const map = createMap();
    const flight = new WorldMapCameraFlight();
    flight.captureReturnPose(camera, orbitTarget);

    flight.requestEnter();
    flight.prepareFrame(map, camera, orbitTarget, 0.3);
    const enterMidPosition = camera.position.clone();
    const enterMidTarget = orbitTarget.clone();
    const enterMidQuaternion = camera.quaternion.clone();

    flight.requestExit();
    flight.prepareFrame(map, camera, orbitTarget, 0);
    assertVector(camera.position, enterMidPosition, "On→Off position continuity");
    assertVector(orbitTarget, enterMidTarget, "On→Off target continuity");
    assertQuaternion(camera.quaternion, enterMidQuaternion, "On→Off quaternion continuity");

    flight.prepareFrame(map, camera, orbitTarget, 0.2);
    const exitMidPosition = camera.position.clone();
    const exitMidTarget = orbitTarget.clone();
    const exitMidQuaternion = camera.quaternion.clone();
    flight.requestEnter();
    flight.prepareFrame(map, camera, orbitTarget, 0);
    assertVector(camera.position, exitMidPosition, "Off→On position continuity");
    assertVector(orbitTarget, exitMidTarget, "Off→On target continuity");
    assertQuaternion(camera.quaternion, exitMidQuaternion, "Off→On quaternion continuity");
}

function testEnterCanFocusCanonicalHeroWithoutMovingMapDocument() {
    const returnPosition = new Vector3(0, 2, 8);
    const returnTarget = new Vector3(0, 1, 0);
    const mapPosition = new Vector3(24, 32, 18);
    const mapTarget = new Vector3(4, 0, -3);
    const canonicalHero = new Vector3(1002, 3, -746);
    const camera = createCamera(returnPosition, returnTarget);
    const orbitTarget = returnTarget.clone();
    const map = createMap(mapPosition, mapTarget);
    const mapPoseBefore = { ...map.config.editor.map_camera! };
    const expectedPosition = mapPosition.clone().add(
        canonicalHero.clone().sub(mapTarget),
    );
    const flight = new WorldMapCameraFlight();

    flight.requestEnter(canonicalHero);
    const firstFrame = flight.prepareFrame(map, camera, orbitTarget, 0.1);
    assert(firstFrame.updated, "focused enter starts as a flight");
    assert(
        camera.position.distanceTo(expectedPosition) > EPSILON,
        "focused enter does not teleport on its first frame",
    );
    const result = runToCompletion(flight, map, camera, orbitTarget);

    assert(result.completed === "entering", "focused enter completes");
    assertVector(camera.position, expectedPosition, "Map framing offset follows canonical Hero");
    assertVector(orbitTarget, canonicalHero, "Map camera targets canonical Hero proxy");
    const mapPoseAfter = map.config.editor.map_camera!;
    assertNear(mapPoseAfter.x, mapPoseBefore.x, "focused enter keeps persisted camera x");
    assertNear(mapPoseAfter.y, mapPoseBefore.y, "focused enter keeps persisted camera y");
    assertNear(mapPoseAfter.z, mapPoseBefore.z, "focused enter keeps persisted camera z");
    assertNear(mapPoseAfter.tx, mapPoseBefore.tx, "focused enter keeps persisted target x");
    assertNear(mapPoseAfter.ty, mapPoseBefore.ty, "focused enter keeps persisted target y");
    assertNear(mapPoseAfter.tz, mapPoseBefore.tz, "focused enter keeps persisted target z");
}

function testDynamicHeroReturnRetargetsUntilCompletion() {
    const returnPosition = new Vector3(0, 2, 8);
    const returnTarget = new Vector3(0, 1, 0);
    const mapPosition = new Vector3(24, 32, 18);
    const mapTarget = new Vector3(4, 0, -3);
    const camera = createCamera(returnPosition, returnTarget);
    const orbitTarget = returnTarget.clone();
    const map = createMap(mapPosition, mapTarget);
    const flight = new WorldMapCameraFlight();
    flight.captureReturnPose(camera, orbitTarget);
    flight.restoreMapPose(map.config.editor.map_camera!, camera, orbitTarget);

    const destination = {
        position: new Vector3(2, 4, 10),
        target: new Vector3(1, 2, 0),
        up: new Vector3(0, 1, 0),
        zoom: 1,
    };
    flight.requestExit();
    flight.prepareFrame(map, camera, orbitTarget, 0.45, destination);
    destination.position.set(7, 5, 12);
    destination.target.set(6, 2, 1);
    const result = runToCompletion(flight, map, camera, orbitTarget, destination);

    assert(result.completed === "exiting", "dynamic return completes exit");
    assertVector(camera.position, destination.position, "latest Hero position wins");
    assertVector(orbitTarget, destination.target, "latest Hero target wins");
}

function testLargeResumeDeltaCannotTeleport() {
    const returnPosition = new Vector3(0, 2, 8);
    const returnTarget = new Vector3(0, 1, 0);
    const mapPosition = new Vector3(24, 32, 18);
    const mapTarget = new Vector3(4, 0, -3);
    const camera = createCamera(returnPosition, returnTarget);
    const orbitTarget = returnTarget.clone();
    const map = createMap(mapPosition, mapTarget);
    const flight = new WorldMapCameraFlight();
    flight.captureReturnPose(camera, orbitTarget);
    flight.restoreMapPose(map.config.editor.map_camera!, camera, orbitTarget);

    flight.requestExit();
    const firstFrame = flight.prepareFrame(map, camera, orbitTarget, 10);
    assert(firstFrame.updated, "resume frame updates flight");
    assert(firstFrame.completed === null, "resume frame does not complete flight");
    assert(
        camera.position.distanceTo(returnPosition) > EPSILON,
        "large resume delta does not teleport to return pose",
    );
}

testSymmetricEnterExit();
testRapidRetargetUsesInterpolatedPose();
testEnterCanFocusCanonicalHeroWithoutMovingMapDocument();
testDynamicHeroReturnRetargetsUntilCompletion();
testLargeResumeDeltaCannotTeleport();

console.log("WorldMapCameraFlight tests passed");
