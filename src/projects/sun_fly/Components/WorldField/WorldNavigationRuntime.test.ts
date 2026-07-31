import { Vector2, Vector3 } from "three";

import {
    WORLD_TRAVEL_REVISION_REASON,
    WorldNavigationRuntime,
} from "./WorldNavigationRuntime";

const EPSILON = 1e-6;

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > EPSILON) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function assertVector2(actual: Readonly<Vector2>, x: number, y: number, label: string) {
    assertNear(actual.x, x, `${label}.x`);
    assertNear(actual.y, y, `${label}.y`);
}

function assertVector3(actual: Readonly<Vector3>, x: number, y: number, z: number, label: string) {
    assertNear(actual.x, x, `${label}.x`);
    assertNear(actual.y, y, `${label}.y`);
    assertNear(actual.z, z, `${label}.z`);
}

function testModeConversionPreservesCanonicalLocalRebaseTriplet() {
    const runtime = new WorldNavigationRuntime();
    const local = new Vector3(3, 12, -7);
    runtime.applyWorldScroll(new Vector3(37, 0, -23));
    const canonical = local.clone().add(runtime.renderRebaseOffset);
    runtime.setFramePositions(canonical, local);

    const beforeCanonical = runtime.canonicalWorldPosition.clone();
    const beforeLocal = runtime.localRenderPosition.clone();
    const beforeRebase = runtime.renderRebaseOffset.clone();
    const beforeLayout = runtime.layoutScrollOffset.clone();

    assert(runtime.convertMode("WORLD_SCROLL", "HERO_MOVE"), "WORLD_SCROLL → HERO_MOVE converts");
    assertVector3(runtime.canonicalWorldPosition, beforeCanonical.x, beforeCanonical.y, beforeCanonical.z, "canonical preserved");
    assertVector3(runtime.localRenderPosition, beforeLocal.x, beforeLocal.y, beforeLocal.z, "local preserved");
    assertVector3(runtime.renderRebaseOffset, beforeRebase.x, beforeRebase.y, beforeRebase.z, "rebase preserved");
    assertVector2(runtime.layoutScrollOffset, beforeLayout.x, beforeLayout.y, "layout offset preserved");
    assertVector3(runtime.activeWorldScrollOffset, 0, 0, 0, "active folded");
    assertVector3(runtime.frozenRenderRebaseOffset, 37, 0, -23, "frozen rebase");
    assertVector3(runtime.invariantError, 0, 0, 0, "C/L/R invariant");
    assertVector3(
        runtime.localRenderToCanonicalWorldPosition(local),
        canonical.x,
        canonical.y,
        canonical.z,
        "local → canonical world",
    );
    assert(
        (runtime.lastRevisionReasonFlags & WORLD_TRAVEL_REVISION_REASON.MODE_CONVERSION) !== 0
        && (runtime.lastRevisionReasonFlags & WORLD_TRAVEL_REVISION_REASON.RENDER_REBASE) !== 0,
        "mode conversion and render rebase share one revision",
    );

    const revision = runtime.travelRevision;
    assert(runtime.convertMode("HERO_MOVE", "WORLD_SCROLL"), "HERO_MOVE → WORLD_SCROLL converts");
    assert(runtime.travelRevision === revision + 1, "reverse conversion increments revision once");
    assertVector3(runtime.renderRebaseOffset, 37, 0, -23, "reverse keeps frozen frame");

    runtime.applyWorldScroll(new Vector3(5, 0, 4));
    assertVector3(runtime.renderRebaseOffset, 42, 0, -19, "next scroll applies exactly once");
    const absoluteCanonicalTarget = new Vector3(-31, 17, 44);
    assertVector3(
        runtime.canonicalWorldToLocalRenderPosition(absoluteCanonicalTarget),
        -73,
        17,
        63,
        "absolute canonical-world target removes rebase exactly once",
    );
}

function testWrappedScrollDoesNotChangeAutonomousDataAddress() {
    const runtime = new WorldNavigationRuntime();
    const period = 289;
    runtime.updateAutonomousSamplingOffset(0, 0, period);
    runtime.applyWorldScroll(new Vector3(period * 3 + 17, 0, -(period * 2 + 9)));

    // Wrapped raw shader phase after the same scroll.
    const wrappedX = 17;
    const wrappedZ = -9;
    runtime.updateAutonomousSamplingOffset(wrappedX, wrappedZ, period);
    assertVector2(runtime.autonomousSamplingOffset, 0, 0, "travel removed from autonomous phase");

    const focusData = runtime.projectLayoutToDataField(period * 3 + 17, -(period * 2 + 9));
    assertVector2(
        focusData,
        period * 3 + 17,
        -(period * 2 + 9),
        "canonical focus remains unwrapped",
    );

    const origin = new Vector3(1, 2, 3);
    const localHero = new Vector3(1, 20, 3);
    const dataHero = runtime.worldToDataFieldXZ(localHero.x, localHero.z, origin);
    assertVector2(dataHero, focusData.x, focusData.y, "WORLD_SCROLL and HERO_MOVE data address parity");

    const heroMoveRuntime = new WorldNavigationRuntime();
    heroMoveRuntime.updateAutonomousSamplingOffset(0, 0, period);
    const heroMoveFocus = heroMoveRuntime.projectLayoutToDataField(focusData.x, focusData.y);
    assertVector2(heroMoveFocus, focusData.x, focusData.y, "independent HERO_MOVE data focus");
    assert(
        Math.round(heroMoveFocus.x / 5) === Math.round(focusData.x / 5)
        && Math.round(heroMoveFocus.y / 5) === Math.round(focusData.y / 5),
        "large travel keeps identical XZ cell IDs",
    );

    const beforeY = focusData.clone();
    runtime.setFramePositions(
        new Vector3(focusData.x, 500, focusData.y),
        new Vector3(localHero.x, 500, localHero.z),
    );
    assertVector2(focusData, beforeY.x, beforeY.y, "Y-only frame change keeps XZ data identity");
}

function testRevisionEventsAndReset() {
    const runtime = new WorldNavigationRuntime();
    runtime.markTeleport();
    assert(runtime.travelRevision === 1, "teleport revision");
    assert(runtime.lastRevisionReasonFlags === WORLD_TRAVEL_REVISION_REASON.TELEPORT, "teleport reason");
    runtime.markDataWindowRelocation();
    assert(runtime.travelRevision === 2, "data relocation revision");
    runtime.applyWorldScroll(new Vector3(4, 0, 6));
    runtime.resetFrame();
    assert(runtime.travelRevision === 3, "reset revision");
    assert(
        (runtime.lastRevisionReasonFlags & WORLD_TRAVEL_REVISION_REASON.RESET) !== 0
        && (runtime.lastRevisionReasonFlags & WORLD_TRAVEL_REVISION_REASON.RENDER_REBASE) !== 0,
        "reset records collapsed rebase",
    );
    assertVector2(runtime.layoutScrollOffset, 0, 0, "reset layout");
    assertVector3(runtime.renderRebaseOffset, 0, 0, 0, "reset rebase");
}

testModeConversionPreservesCanonicalLocalRebaseTriplet();
testWrappedScrollDoesNotChangeAutonomousDataAddress();
testRevisionEventsAndReset();

console.log("WorldNavigationRuntime tests passed");
