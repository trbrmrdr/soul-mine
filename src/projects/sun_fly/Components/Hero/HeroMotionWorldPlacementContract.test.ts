import { Vector3 } from "three";

import { createArcadeFlowResponseDebugState } from "../../Physics/ArcadeFlowResponse";
import { createFieldSample } from "../../Physics/FieldSample";
import { createNearFieldResponseState } from "../../Physics/NearFieldResponse";
import { createHeroMotionDefaultConfig } from "./HeroMotionConfig";
import { HeroDebugTravelQueue } from "./HeroDebugTravelQueue";
import { HeroWorldPlacementState } from "./HeroWorldPlacementState";

const EPSILON = 1e-6;

function assert(condition: unknown, label: string): asserts condition {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > EPSILON) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function assertVectorZero(actual: Readonly<Vector3>, label: string) {
    assertNear(actual.x, 0, `${label}.x`);
    assertNear(actual.y, 0, `${label}.y`);
    assertNear(actual.z, 0, `${label}.z`);
}

/*
 * HeroMotion imports browser-only GUI modules, but this contract test exercises
 * only its runtime prototype. Replace those composition dependencies while the
 * class is loaded, then restore Node's loader immediately.
 */
const nodeModule = require("node:module") as {
    _load: (request: string, parent: { filename?: string } | null, isMain: boolean) => unknown;
};
const originalLoad = nodeModule._load;
const optionsStub = {
    base: { debugDraw: { vec_scale: 1 } },
    gui: null,
    Get: () => null,
    Set: () => undefined,
};

let HeroMotion: typeof import("./HeroMotion").HeroMotion;
try {
    nodeModule._load = function (
        request: string,
        parent: { filename?: string } | null,
        isMain: boolean,
    ) {
        if (parent?.filename?.endsWith("/HeroMotion.ts")) {
            if (request === "../../options") {
                return { default: optionsStub, options: optionsStub };
            }
            if (request === "@soulmine/tp-menu/tweakpane/TweakpaneTools") {
                return { CustomBezierControl: class {} };
            }
            if (request === "./HeroMotionGui") {
                return {
                    initHeroMotionGui: () => {
                        throw new Error("HeroMotion GUI is outside this runtime contract test");
                    },
                };
            }
            if (request === "../QuickControls/SunFlyQuickControlNavigation") {
                return {
                    registerSunFlyQuickControlTarget: () => () => undefined,
                    SUNFLY_QUICK_CONTROL_TARGETS: {},
                };
            }
        }
        return originalLoad.call(this, request, parent, isMain);
    };
    HeroMotion = require("./HeroMotion").HeroMotion;
} finally {
    nodeModule._load = originalLoad;
}

type MotionInternals = Record<string, any>;

function makeBareMotion(cameraModel: "LEGACY" | "DIRECTIONAL" = "LEGACY") {
    const motion = Object.create(HeroMotion.prototype) as MotionInternals;
    const conf = createHeroMotionDefaultConfig();
    conf.air_capability = "POWERED_FLIGHT";
    conf.motion.control.mode = "CAMERA_3D";
    conf.motion.control.camera_3d_model = cameraModel;
    conf.field.enabled = true;
    conf.field.controller = "NEAR_FIELD";
    conf.move.world_motion = "WORLD_SCROLL";

    Object.assign(motion, {
        conf,
        _debugTravelQueue: new HeroDebugTravelQueue(),
        _worldPlacement: new HeroWorldPlacementState(),

        _desiredMoveVelocity: new Vector3(),
        _directionalDesiredVelocity: new Vector3(),
        _moveVelocity: new Vector3(),
        _inertiaVelocity: new Vector3(),
        _appliedMoveVelocity: new Vector3(),
        _effectiveMoveVelocity: new Vector3(),
        _surfaceFlowVelocity: new Vector3(),
        _environmentVelocity: new Vector3(),
        _totalVelocity: new Vector3(),

        _tmpVelocity: new Vector3(),
        _tmpZero: new Vector3(),
        _tmpRight: new Vector3(),
        _preContactPosition: new Vector3(),
        _contactPositionCorrection: new Vector3(),
        _postFieldAppliedHorizontal: new Vector3(),
        _postFieldInertia: new Vector3(),

        _contactState: createNearFieldResponseState(),
        _arcadeFlowDebug: createArcadeFlowResponseDebugState(),
        _fieldInfoRuntime: {},
        _lastPenetrationAccel: new Vector3(),
        _lastHoldAccel: new Vector3(),
        _lastFieldFlowAccel: new Vector3(),
        _lastFieldNormalAccel: new Vector3(),
        _lastBoundaryAccel: new Vector3(),
        _lastStickAccel: new Vector3(),
        _lastSlopeAccel: new Vector3(),
        _lastContactNormalAccel: new Vector3(),
        _lastContactTangentAccel: new Vector3(),

        _directionalSteeringForward: new Vector3(),
        _directionalViewForward: new Vector3(),
        _directionalSteeringSample: {
            viewPitch: 0,
            inputK: 0,
            flightPitch: 0,
        },

        _flightImpulses: [],
        _terrainApproachPlanner: { reset: () => undefined },
        _prevResolvedVelocity: new Vector3(),
        _cameraMotionState: {
            resolvedVelocity: new Vector3(),
            resolvedAcceleration: new Vector3(),
        },

        _surfaceFieldUsesClosedSolid: false,
        _verticalVelocity: 0,
        _preContactVerticalVelocity: 0,
        _lastJumpLiftV: 0,
        _lastAirLiftV: 0,
        _lastAirLiftTotalV: 0,
        _jumpMotionK: 0,
        _jumpPhaseK: 0,
        _doubleJumpPhaseK: 0,
        _divePhaseK: 0,
        _fallPhaseK: 0,
        _diveHeld: false,
        _manualDiveHeld: false,
        _landingCommand: false,
        _landAssistActive: false,
        _cameraControlViewY: 0,
        _cameraControlInputY: 0,
        _cameraControlInputZ: 0,
        _cameraControlTargetVertical: 0,
        _cameraControlFallGuardK: 0,
        _cameraPitchIntent: 0,
        _verticalIntent: 0,
        _directionalControlActive: false,
        _directionalTargetSpeed: 0,
        _directionalTargetVerticalVelocity: 0,
        _directionalAppliedVerticalVelocity: 0,
        _directionalVerticalActive: false,
        _takeoffCruiseActive: false,
        _startTime: Infinity,
        _cruiseT: 0,
        _cruiseHasInput: false,
        _boostElapsed: Infinity,
        _boostCurveK: 0,
        _boostReleaseElapsed: Infinity,
        _boostReleaseStartK: 0,
        _terrainApproachPlanPending: false,
        _terrainApproachFrameDelta: 0,
        _terrainApproachEnergyError: 0,
        _airLiftSeedActive: false,
        _airLiftSeedGraceT: 0,
        _airLiftActive: false,
        _airLiftHeld: false,
        _airLiftKeepAliveT: 0,
        _airLiftElapsed: 0,
        _airLiftCurveK: 0,
        _airLiftVisualK: 0,
        _airLiftReleaseElapsed: Infinity,
        _airLiftReleaseFrom: 0,
        _airLiftCameraHoldV: 0,
        _airLiftBridgeV: 0,
        _isGrounded: false,
        _launchContactLocked: false,
        _hasPrevResolvedVelocity: false,
        _airMobilityConsumedSinceLanding: false,
    });

    return motion;
}

function beginPlacement(motion: MotionInternals) {
    motion._worldPlacement.update({
        target: new Vector3(),
        editorDelta: 0,
        sampleVelocity: false,
        cruiseSpeed: 2,
        boostMultiplier: 3,
    });
}

function testPinnedEuclideanContactNeverBecomesWorldScroll() {
    const motion = makeBareMotion();
    beginPlacement(motion);

    const field = createFieldSample();
    field.phi = -0.5;
    field.distance_mode = "euclidean";
    field.boundary_kind = "solid_side";
    field.normal.set(1, 0, 0);
    field.gravity_v.set(0, 0, 0);
    field.block_k = 1;
    field.soft_depth = 0;

    const appliedScrolls: Vector3[] = [];
    const world = {
        applyWorldScroll: (delta: Readonly<Vector3>) => {
            appliedScrolls.push(new Vector3(delta.x, delta.y, delta.z));
        },
    };

    const runPinnedContact = (label: string) => {
        const heroPosition = new Vector3();
        motion._resolveFieldContact(heroPosition, world, field, 1 / 60);
        assert(
            motion._contactState.correction_depth > 0,
            `${label}: harness must produce a real euclidean position correction`,
        );
        motion._applyPlacementPin(heroPosition);
        assertVectorZero(heroPosition, `${label}: placement restores exact target`);
        assert(appliedScrolls.length === 0, `${label}: placement must not call WORLD_SCROLL`);
    };

    runPinnedContact("active pin");
    motion._worldPlacement.finish();
    assert(motion._worldPlacement.releasePinPending, "release creates a terminal pin");
    runPinnedContact("terminal release pin");

    // Negative control: once the terminal pin is complete, the same legacy
    // contact is allowed to use the existing WORLD_SCROLL compatibility path.
    motion._worldPlacement.completeFrame(1 / 60);
    motion._resolveFieldContact(new Vector3(), world, field, 1 / 60);
    assert(appliedScrolls.length === 1, "unpinned control must reach legacy WORLD_SCROLL");
    assert(appliedScrolls[0].x > 0, "unpinned control scrolls along the euclidean correction");
}

function testTerminalPinRejectsLegacyTravelRefill() {
    const motion = makeBareMotion();
    beginPlacement(motion);
    motion.finishWorldPlacement();

    assert(
        motion.placementConstraintActive,
        "terminal release pin remains visible to the app-level placement guard",
    );
    motion.setDebugTravelFrame(new Vector3(40, 0, -25), true);
    const terminalSnapshot = motion._debugTravelQueue.getSnapshot();
    assertNear(terminalSnapshot.pendingDistance, 0, "terminal pin rejects legacy pending distance");
    assert(!terminalSnapshot.pointerActive, "terminal pin rejects legacy pointer activity");
    assert(!terminalSnapshot.frameActive, "terminal pin keeps legacy frame inactive");

    const heroPosition = new Vector3(7, 8, 9);
    motion._worldPlacement.pin(heroPosition);
    assertVectorZero(heroPosition, "terminal pin keeps the exact placement target");

    motion._worldPlacement.completeFrame(1 / 60);
    assert(
        !motion.placementConstraintActive,
        "constraint ends only after the terminal live frame completes",
    );
    motion.setDebugTravelFrame(new Vector3(1, 0, 0), true);
    assert(
        motion._debugTravelQueue.getSnapshot().pendingDistance > 0,
        "negative control accepts legacy travel after the placement constraint ends",
    );
}

function seedCameraDerivedMotion(motion: MotionInternals, model: "LEGACY" | "DIRECTIONAL") {
    motion._cameraPitchIntent = 0.8;
    motion._verticalIntent = 0.8;
    motion._cameraControlTargetVertical = 0.8;
    motion._directionalControlActive = true;
    motion._directionalTargetSpeed = 5;
    motion._directionalTargetVerticalVelocity = 4;
    motion._directionalAppliedVerticalVelocity = 4;
    motion._directionalVerticalActive = true;
    motion._directionalDesiredVelocity.set(3, 4, 0);
    motion._directionalSteeringForward.set(0, 0.8, 0.6);
    motion._directionalViewForward.set(0, 0.8, 0.6);
    motion._directionalSteeringSample.viewPitch = 0.8;
    motion._directionalSteeringSample.inputK = 1;
    motion._directionalSteeringSample.flightPitch = 0.8;

    const beforeRelease = motion._applyCameraVerticalVelocity(0, 1 / 60);
    assert(
        Math.abs(beforeRelease) > 0.0001,
        `${model}: harness must expose camera-derived physical Y before release`,
    );
}

function testReleaseClearsCameraDerivedVerticalState(model: "LEGACY" | "DIRECTIONAL") {
    const motion = makeBareMotion(model);
    beginPlacement(motion);
    seedCameraDerivedMotion(motion, model);

    motion._desiredMoveVelocity.set(1, 2, 3);
    motion._moveVelocity.set(4, 0, 5);
    motion._inertiaVelocity.set(6, 0, 7);
    motion._appliedMoveVelocity.set(8, 0, 9);
    motion._effectiveMoveVelocity.set(10, 11, 12);
    motion._verticalVelocity = 13;
    motion._totalVelocity.set(14, 15, 16);
    motion._debugTravelQueue.setFrame(new Vector3(17, 0, 18), true);
    motion._hasPrevResolvedVelocity = true;
    motion._prevResolvedVelocity.set(19, 20, 21);
    motion._cameraMotionState.resolvedVelocity.set(22, 23, 24);
    motion._cameraMotionState.resolvedAcceleration.set(25, 26, 27);
    motion._flightImpulses.push({ kind: "test-placement-release" });

    motion.finishWorldPlacement();

    assertNear(motion._cameraPitchIntent, 0, `${model}: legacy camera pitch intent`);
    assertNear(motion._verticalIntent, 0, `${model}: legacy vertical intent`);
    assertNear(motion._cameraControlTargetVertical, 0, `${model}: camera target Y`);
    assert(!motion._directionalControlActive, `${model}: directional control inactive`);
    assertNear(motion._directionalTargetVerticalVelocity, 0, `${model}: directional target Y`);
    assertNear(motion._directionalAppliedVerticalVelocity, 0, `${model}: directional applied Y`);
    assert(!motion._directionalVerticalActive, `${model}: directional vertical state inactive`);
    assertVectorZero(motion._directionalDesiredVelocity, `${model}: directional desired velocity`);
    assertVectorZero(motion._directionalSteeringForward, `${model}: directional steering`);
    assertVectorZero(motion._directionalViewForward, `${model}: directional view`);
    assertNear(motion._directionalSteeringSample.viewPitch, 0, `${model}: directional view pitch`);
    assertNear(motion._directionalSteeringSample.inputK, 0, `${model}: directional input`);
    assertNear(motion._directionalSteeringSample.flightPitch, 0, `${model}: directional flight pitch`);
    assertVectorZero(motion._desiredMoveVelocity, `${model}: physical desired velocity`);
    assertVectorZero(motion._moveVelocity, `${model}: physical move velocity`);
    assertVectorZero(motion._appliedMoveVelocity, `${model}: physical applied velocity`);
    assertVectorZero(motion._inertiaVelocity, `${model}: physical inertia`);
    assertVectorZero(motion._effectiveMoveVelocity, `${model}: physical effective velocity`);
    assertVectorZero(motion._totalVelocity, `${model}: published release velocity`);
    assertNear(motion._verticalVelocity, 0, `${model}: physical vertical velocity`);
    assert(motion._flightImpulses.length === 0, `${model}: release clears flight impulses`);
    assert(!motion._hasPrevResolvedVelocity, `${model}: release clears resolved-velocity history`);
    assertVectorZero(motion._prevResolvedVelocity, `${model}: previous resolved velocity`);
    assertVectorZero(motion._cameraMotionState.resolvedVelocity, `${model}: camera resolved velocity`);
    assertVectorZero(
        motion._cameraMotionState.resolvedAcceleration,
        `${model}: camera resolved acceleration`,
    );
    assert(
        motion._debugTravelQueue.getSnapshot().pendingDistance === 0,
        `${model}: release clears legacy travel remainder`,
    );
    assert(motion._worldPlacement.releasePinPending, `${model}: release keeps exact terminal target`);

    const afterRelease = motion._applyCameraVerticalVelocity(0, 1 / 60);
    assertNear(afterRelease, 0, `${model}: camera-derived Y cannot resume after release`);
}

testPinnedEuclideanContactNeverBecomesWorldScroll();
testTerminalPinRejectsLegacyTravelRefill();
testReleaseClearsCameraDerivedVerticalState("LEGACY");
testReleaseClearsCameraDerivedVerticalState("DIRECTIONAL");

console.log("HeroMotion world-placement contract tests passed");
