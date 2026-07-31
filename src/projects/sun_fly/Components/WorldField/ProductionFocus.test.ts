import { Vector2, Vector3 } from "three";

import { ProductionFocus } from "./ProductionFocus";
import type { WorldVolumeGridWorldField } from "../WorldWind/WorldVolumeGrid";
import { worldVolumeCenteredCellIndex } from "../WorldWind/WorldVolumeGrid";

const EPSILON = 1e-6;

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string, eps = EPSILON) {
    if (Math.abs(actual - expected) > eps) {
        throw new Error(`${label}: expected ~${expected}, got ${actual}`);
    }
}

/**
 * Fake WorldField повторяет формулы WorldField.worldToLayoutFieldXZ /
 * layoutFieldToWorldPosition: layout вычитает origin и unwrapped scroll, world их
 * возвращает. scroll = (-travel) моделирует WORLD_SCROLL, scroll = 0 — HERO_MOVE.
 */
function makeWorld(
    originX: number,
    originY: number,
    originZ: number,
    scrollX: number,
    scrollZ: number,
    chunkSize: number,
): WorldVolumeGridWorldField {
    const origin = new Vector3(originX, originY, originZ);
    return {
        chunkConfig: { chunkSize },
        origin,
        worldToLayoutFieldXZ: (x: number, z: number, out: Vector2) =>
            out.set(x - origin.x - scrollX, z - origin.z - scrollZ),
        layoutFieldToWorldPosition: (fx: number, fz: number, y: number, out: Vector3) =>
            out.set(origin.x + fx + scrollX, y, origin.z + fz + scrollZ),
    };
}

// ─── Canonical focus cell = center-index общей решётки WorldField ─────────────
function testFocusCellMatchesGridContract() {
    const cell = 5;
    const world = makeWorld(0, 0, 0, 0, 0, cell);
    const pf = new ProductionFocus();
    const samples: Array<[number, number, number]> = [
        [0, 0, 0], [2.4, 3.1, -2.4], [-2.6, 12.9, 2.6], [37, 30, -23], [-14.9, -0.1, 7.5],
    ];
    for (const [x, y, z] of samples) {
        const focus = pf.sample(world, { worldPosition: { x, y, z } });
        assert(focus.focusCell.x === worldVolumeCenteredCellIndex(x, cell), `focusCell.x @${x}`);
        assert(focus.focusCell.y === worldVolumeCenteredCellIndex(y, cell), `focusCell.y @${y}`);
        assert(focus.focusCell.z === worldVolumeCenteredCellIndex(z, cell), `focusCell.z @${z}`);
    }
}

// ─── Canonical layout снимает origin и unwrapped WORLD_SCROLL ────────────────
function testCanonicalLayoutRemovesOriginAndScroll() {
    const cell = 5;
    const world = makeWorld(10, 4, -6, 12, -8, cell);
    const pf = new ProductionFocus();
    const focus = pf.sample(world, { worldPosition: { x: 30, y: 25, z: 15 } });
    // layout = world - origin - scroll (XZ); Y относительно origin.y.
    assertNear(focus.canonicalLayoutPosition.x, 30 - 10 - 12, "layout X removes origin+scroll");
    assertNear(focus.canonicalLayoutPosition.y, 25 - 4, "layout Y removes origin.y");
    assertNear(focus.canonicalLayoutPosition.z, 15 - (-6) - (-8), "layout Z removes origin+scroll");
    // layoutScrollOffset восстанавливается из позиции (Y миром не скроллится).
    assertNear(focus.layoutScrollOffset.x, 12, "recovered scroll X");
    assertNear(focus.layoutScrollOffset.y, 0, "scroll Y is always 0");
    assertNear(focus.layoutScrollOffset.z, -8, "recovered scroll Z");
    assert(focus.localRenderPosition === focus.heroWorldPosition, "local render alias shares snapshot vector");
    assertNear(focus.canonicalWorldPosition.x, 18, "canonical world X");
    assertNear(focus.canonicalWorldPosition.y, 25, "canonical world Y");
    assertNear(focus.canonicalWorldPosition.z, 23, "canonical world Z");
    assertNear(focus.renderRebaseOffset.x, -12, "render rebase X");
    assertNear(focus.renderRebaseOffset.z, 8, "render rebase Z");
    assertNear(
        focus.canonicalWorldPosition.x - focus.renderRebaseOffset.x,
        focus.localRenderPosition.x,
        "C/L/R invariant X",
    );
    assertNear(
        focus.canonicalWorldPosition.z - focus.renderRebaseOffset.z,
        focus.localRenderPosition.z,
        "C/L/R invariant Z",
    );
    // Passthrough полей.
    assertNear(focus.origin.x, 10, "origin passthrough X");
    assertNear(focus.origin.y, 4, "origin passthrough Y");
    assertNear(focus.origin.z, -6, "origin passthrough Z");
    assert(focus.cellSize === cell, "cellSize passthrough");
    assertNear(focus.heroWorldPosition.x, 30, "hero world passthrough X");
}

// ─── Acceptance #4: HERO_MOVE и WORLD_SCROLL дают один canonical focus ────────
function testHeroMoveWorldScrollParity() {
    const cell = 5;
    const spawn = new Vector3(3, 30, -7);
    const travels: Array<[number, number, number]> = [
        [37, 0, -23], [-52, 6, 41], [5, -5, 5], [0, 0, 0], [128, 3, -99],
    ];
    for (const [tx, ty, tz] of travels) {
        // HERO_MOVE: scroll = 0, Hero сдвинут на travel.
        const worldMove = makeWorld(1, 2, -3, 0, 0, cell);
        const focusMove = new ProductionFocus().sample(worldMove, {
            worldPosition: { x: spawn.x + tx, y: spawn.y + ty, z: spawn.z + tz },
        });
        // WORLD_SCROLL: scroll = -travel, Hero остаётся в spawn.
        const worldScroll = makeWorld(1, 2, -3, -tx, -tz, cell);
        const focusScroll = new ProductionFocus().sample(worldScroll, {
            worldPosition: { x: spawn.x, y: spawn.y + ty, z: spawn.z },
        });
        assert(focusMove.focusCell.x === focusScroll.focusCell.x
            && focusMove.focusCell.y === focusScroll.focusCell.y
            && focusMove.focusCell.z === focusScroll.focusCell.z,
            `parity focus cell @travel(${tx},${ty},${tz})`);
        assertNear(focusMove.canonicalLayoutPosition.x, focusScroll.canonicalLayoutPosition.x, "parity layout X");
        assertNear(focusMove.canonicalLayoutPosition.y, focusScroll.canonicalLayoutPosition.y, "parity layout Y");
        assertNear(focusMove.canonicalLayoutPosition.z, focusScroll.canonicalLayoutPosition.z, "parity layout Z");
    }
}

// ─── Velocity и travelRevision ──────────────────────────────────────────────
function testVelocityAndTravelRevision() {
    const world = makeWorld(0, 0, 0, 0, 0, 5);
    const pf = new ProductionFocus();
    const withVel = pf.sample(world, { worldPosition: { x: 0, y: 0, z: 0 }, velocity: { x: 1, y: -2, z: 3 } });
    assertNear(withVel.heroVelocity.x, 1, "velocity X");
    assertNear(withVel.heroVelocity.y, -2, "velocity Y");
    assertNear(withVel.heroVelocity.z, 3, "velocity Z");
    assert(withVel.travelRevision === 0, "travelRevision defaults to 0");
    // Отсутствие velocity => нулевой вектор; travelRevision передаётся как есть.
    const noVel = new ProductionFocus().sample(world, { worldPosition: { x: 0, y: 0, z: 0 }, travelRevision: 7 });
    assert(noVel.heroVelocity.lengthSq() === 0, "missing velocity is zero vector");
    assert(noVel.travelRevision === 7, "travelRevision passthrough");
    noVel.setTravelRevision(8);
    assert(noVel.travelRevision === 8, "post-relocation revision update");
    assert(noVel.valid, "snapshot valid after sample");
}

testFocusCellMatchesGridContract();
testCanonicalLayoutRemovesOriginAndScroll();
testHeroMoveWorldScrollParity();
testVelocityAndTravelRevision();

console.log("ProductionFocus tests passed");
