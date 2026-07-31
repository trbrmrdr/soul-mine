import { Vector2, Vector3 } from "three";

import { ProductionFocus } from "../WorldField/ProductionFocus";
import type { WorldVolumeGridWorldField } from "../WorldWind/WorldVolumeGrid";
import { worldVolumeCenteredCellIndex } from "../WorldWind/WorldVolumeGrid";
import {
    createWorldMapDocumentConfig,
    resolveWorldMapDocumentLayout,
    resolveWorldMapPageMembership,
    type WorldMapGridReference,
} from "./WorldMapDocument";

const EPSILON = 1e-6;

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string, eps = EPSILON) {
    if (Math.abs(actual - expected) > eps) {
        throw new Error(`${label}: expected ~${expected}, got ${actual}`);
    }
}

/** Тот же fake WorldField, что в ProductionFocus.test: layout = world − origin − scroll. */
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

const CELL = 5;
const ORIGIN = { x: 0, y: 0, z: 0 };

function makeLayout() {
    const reference: WorldMapGridReference = {
        originWorld: ORIGIN,
        baseCellSize: CELL,
        metersPerWorldUnit: 1,
    };
    const document = createWorldMapDocumentConfig();
    return resolveWorldMapDocumentLayout(document, reference);
}

/** Canonical marker point Map: scene → canonical (origin + canonicalLayout). */
function markerPoint(focus: ProductionFocus) {
    return {
        x: focus.heroWorldPosition.x - focus.layoutScrollOffset.x,
        y: focus.heroWorldPosition.y,
        z: focus.heroWorldPosition.z - focus.layoutScrollOffset.z,
    };
}

// ─── Acceptance A (WORLD_SCROLL): scene-Hero стоит, marker движется по карте ──
function testMarkerMovesOnFixedDocumentWhileSceneHeroIdle() {
    const layout = makeLayout();
    const spawn = { x: 2, y: 6, z: -3 };
    let previousPageKey = "";
    let pageChanges = 0;
    const travels: Array<[number, number]> = [[0, 0], [12, -7], [26, 14], [-31, 42]];
    for (const [tx, tz] of travels) {
        // WORLD_SCROLL: мир уехал на -travel, сцена героя неподвижна.
        const world = makeWorld(ORIGIN.x, ORIGIN.y, ORIGIN.z, -tx, -tz, CELL);
        const focus = new ProductionFocus().sample(world, { worldPosition: spawn });
        const point = markerPoint(focus);
        // Canonical marker = origin + canonicalLayout (одна формула).
        assertNear(point.x, focus.origin.x + focus.canonicalLayoutPosition.x, "marker == origin+layout X");
        assertNear(point.z, focus.origin.z + focus.canonicalLayoutPosition.z, "marker == origin+layout Z");
        // Маркер движется по неподвижному документу вместе с travel.
        assertNear(point.x, spawn.x + tx, "marker follows canonical travel X");
        assertNear(point.z, spawn.z + tz, "marker follows canonical travel Z");
        // Membership по canonical-точке согласован с focus cell (одна решётка).
        const membership = resolveWorldMapPageMembership(layout, {
            kind: "point",
            point,
        });
        if (membership.pages.length > 0) {
            const page = membership.pages[0];
            const cellX = worldVolumeCenteredCellIndex(point.x - ORIGIN.x, CELL);
            const cellZ = worldVolumeCenteredCellIndex(point.z - ORIGIN.z, CELL);
            assert(focus.focusCell.x === cellX, `focus cell x == document cell @${tx}`);
            assert(focus.focusCell.z === cellZ, `focus cell z == document cell @${tz}`);
            const pageKey = `${page.pageX}/${page.pageY}/${page.pageZ}`;
            if (previousPageKey && pageKey !== previousPageKey) pageChanges += 1;
            previousPageKey = pageKey;
        }
    }
    assert(pageChanges > 0, "marker must cross page boundaries while scene hero is idle");
}

// ─── Паритет адресации: HERO_MOVE и WORLD_SCROLL дают один marker point ──────
function testMarkerParityBetweenTravelModes() {
    const spawn = { x: 3, y: 12, z: -7 };
    const travels: Array<[number, number]> = [[37, -23], [-52, 41], [5, 5], [128, -99]];
    for (const [tx, tz] of travels) {
        const moveWorld = makeWorld(1, 2, -3, 0, 0, CELL);
        const moveFocus = new ProductionFocus().sample(moveWorld, {
            worldPosition: { x: spawn.x + tx, y: spawn.y, z: spawn.z + tz },
        });
        const scrollWorld = makeWorld(1, 2, -3, -tx, -tz, CELL);
        const scrollFocus = new ProductionFocus().sample(scrollWorld, {
            worldPosition: spawn,
        });
        const movePoint = markerPoint(moveFocus);
        const scrollPoint = markerPoint(scrollFocus);
        assertNear(movePoint.x, scrollPoint.x, `marker parity X @${tx}`);
        assertNear(movePoint.z, scrollPoint.z, `marker parity Z @${tz}`);
    }
}

// ─── Placement commit: scene(XYZ) и map(XZ) пишут один canonical hero_start ──
function testPlacementCommitCanonicalRoundTrip() {
    const placementOrigin = { x: 1.5, y: -2.25, z: 7 };
    const scroll = { x: -44, z: 31 };
    const world = makeWorld(
        placementOrigin.x,
        placementOrigin.y,
        placementOrigin.z,
        scroll.x,
        scroll.z,
        CELL,
    );
    const heroScene = { x: 8, y: 11, z: -14 };
    const focus = new ProductionFocus().sample(world, { worldPosition: heroScene });

    // Scene-режим: proxy в scene-координатах; commit canonical = proxy − scroll.
    const sceneProxy = new Vector3(heroScene.x, heroScene.y, heroScene.z);
    const sceneCommit = sceneProxy.clone().sub(focus.layoutScrollOffset);

    // Map-режим: proxy уже canonical (heroScene − scroll); commit = proxy как есть.
    const mapProxy = new Vector3(heroScene.x, heroScene.y, heroScene.z)
        .sub(focus.layoutScrollOffset);
    assertNear(sceneCommit.x, mapProxy.x, "commit parity scene/map X");
    assertNear(sceneCommit.y, heroScene.y, "canonical world Y ignores non-zero origin");
    assertNear(sceneCommit.z, mapProxy.z, "commit parity scene/map Z");

    // Constraint target из map-proxy обязан вернуться в те же scene-координаты.
    const target = mapProxy.clone().add(focus.layoutScrollOffset);
    assertNear(target.x, heroScene.x, "constraint target X back to scene");
    assertNear(target.z, heroScene.z, "constraint target Z back to scene");

    // Телепорт: delta = start − canonical(hero); применение travel в ОБОИХ
    // режимах приводит canonical-адрес ровно в start.
    const start = { x: 100, z: -60 };
    const canonical = markerPoint(focus);
    const delta = { x: start.x - canonical.x, z: start.z - canonical.z };
    // HERO_MOVE: hero сдвигается на delta при том же scroll.
    const afterMove = new ProductionFocus().sample(world, {
        worldPosition: { x: heroScene.x + delta.x, y: heroScene.y, z: heroScene.z + delta.z },
    });
    assertNear(markerPoint(afterMove).x, start.x, "teleport HERO_MOVE lands X");
    assertNear(markerPoint(afterMove).z, start.z, "teleport HERO_MOVE lands Z");
    // WORLD_SCROLL: мир уезжает на −delta, сцена героя неподвижна.
    const scrollWorld = makeWorld(
        placementOrigin.x, placementOrigin.y, placementOrigin.z,
        scroll.x - delta.x,
        scroll.z - delta.z,
        CELL,
    );
    const afterScroll = new ProductionFocus().sample(scrollWorld, { worldPosition: heroScene });
    assertNear(markerPoint(afterScroll).x, start.x, "teleport WORLD_SCROLL lands X");
    assertNear(markerPoint(afterScroll).z, start.z, "teleport WORLD_SCROLL lands Z");
}

testMarkerMovesOnFixedDocumentWhileSceneHeroIdle();
testMarkerParityBetweenTravelModes();
testPlacementCommitCanonicalRoundTrip();

console.log("WorldMapHeroAddressing tests passed");
