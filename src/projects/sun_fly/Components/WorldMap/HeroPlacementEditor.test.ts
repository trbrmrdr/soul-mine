import { Group, PerspectiveCamera, Vector3 } from "three";

import type {
    EditableTransformAdapter,
    EditableTransformHost,
    EditableTransformInteractionState,
} from "../../../../base/debug/EditableTransformHost";
import { WorldNavigationRuntime } from "../WorldField/WorldNavigationRuntime";
import {
    HERO_PLACEMENT_TRANSFORM_ID,
    HeroPlacementEditor,
    resolveHeroPlacementDevelopmentAnchor,
    shouldUseHeroPlacementMapFrame,
    type HeroPlacementEditorEvent,
} from "./HeroPlacementEditor";

const EPSILON = 1e-6;

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > EPSILON) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function assertVector(
    actual: Readonly<Vector3>,
    expected: Readonly<Vector3>,
    label: string,
) {
    assertNear(actual.x, expected.x, `${label}.x`);
    assertNear(actual.y, expected.y, `${label}.y`);
    assertNear(actual.z, expected.z, `${label}.z`);
}

class FakeEditableHost {
    activeId: string | null = null;
    dragging = false;
    adapter: EditableTransformAdapter | null = null;

    registerAdapter(adapter: EditableTransformAdapter) {
        this.adapter = adapter;
        return () => {
            if (this.adapter === adapter) this.adapter = null;
        };
    }

    subscribeInteraction(listener: (state: EditableTransformInteractionState) => void) {
        listener({
            activeId: this.activeId,
            axis: null,
            dragging: this.dragging,
            interacting: this.dragging,
        });
        return () => undefined;
    }

    activate(id: string) {
        this.activeId = id;
        return true;
    }

    deactivate(id: string | null = null) {
        if (id === null || this.activeId === id) this.activeId = null;
    }

    prepareRender() {}
}

function testSceneAndMapUseOneAbsoluteCanonicalTarget() {
    const host = new FakeEditableHost();
    const owner = new Group();
    const camera = new PerspectiveCamera();
    const navigation = new WorldNavigationRuntime();
    navigation.applyWorldScroll(new Vector3(10, 0, -5));
    const localHero = new Vector3(2, 3, 4);
    let mapMode = false;
    const events: Array<{ target: Vector3; event: HeroPlacementEditorEvent }> = [];
    const editor = new HeroPlacementEditor({
        owner,
        host: host as unknown as EditableTransformHost,
        getHeroCanonicalPosition: (out) => {
            navigation.localRenderToCanonicalWorldPosition(localHero, out);
            return true;
        },
        localRenderToCanonicalWorldPosition: (local, out) => (
            navigation.localRenderToCanonicalWorldPosition(local, out)
        ),
        canonicalWorldToLocalRenderPosition: (canonical, out) => (
            navigation.canonicalWorldToLocalRenderPosition(canonical, out)
        ),
        isMapMode: () => mapMode,
        moveHeroInWorld: (target, event) => {
            events.push({ target: new Vector3().copy(target), event: { ...event } });
            navigation.canonicalWorldToLocalRenderPosition(target, localHero);
        },
    });

    editor.setRequested(true);
    editor.update(camera);
    assert(host.activeId === HERO_PLACEMENT_TRANSFORM_ID, "one placement adapter is active");
    assert(host.adapter?.metadata.axes.join("") === "xyz", "scene exposes XYZ axes");
    assertVector(host.adapter!.object.position, localHero, "scene proxy uses local/render frame");

    host.adapter!.onBegin?.();
    host.dragging = true;
    host.adapter!.object.position.set(50, 8, 70);
    host.adapter!.onInput?.("x");
    editor.tick(0);
    host.adapter!.onCommit?.();
    host.dragging = false;
    host.adapter!.onEnd?.();

    assertVector(events[1].target, new Vector3(60, 8, 65), "scene input resolves canonical C=L+R");
    assert(events.filter(({ event }) => event.phase === "commit").length === 1, "scene saves once");
    assert(events[events.length - 1]?.event.phase === "release", "release follows final commit");

    events.length = 0;
    mapMode = true;
    editor.update(camera);
    assert(editor.requested, "requested survives scene → Map frame switch");
    assert(host.adapter?.metadata.axes.join("") === "xyz", "Map exposes canonical XYZ axes");
    assertVector(
        host.adapter!.object.position,
        new Vector3(60, 8, 65),
        "Map proxy keeps the canonical target after frame switch",
    );
    host.adapter!.onBegin?.();
    host.dragging = true;
    host.adapter!.object.position.x = 120;
    host.adapter!.object.position.y = 42;
    host.adapter!.object.position.z = -90;
    host.adapter!.onInput?.("y");
    host.adapter!.onCommit?.();
    host.dragging = false;
    host.adapter!.onEnd?.();

    assertVector(events[1].target, new Vector3(120, 42, -90), "Map input is canonical XYZ");
    assert(events[1].event.mapMode, "Map event identifies canonical projection");
    assert(events.filter(({ event }) => event.phase === "commit").length === 1, "Map saves once");

    mapMode = false;
    editor.update(camera);
    assert(editor.requested, "requested survives Map → scene frame switch");
    assert(host.activeId === HERO_PLACEMENT_TRANSFORM_ID, "same adapter reactivates after frame switch");
    assert(host.adapter?.metadata.axes.join("") === "xyz", "scene remains XYZ after Map Off");
    assertVector(
        host.adapter!.object.position,
        new Vector3(110, 42, -85),
        "scene proxy keeps the same canonical target after Map Off",
    );
    editor.dispose();
}

function testMapFrameRequiresVisibleAuthoredProjection() {
    assert(
        shouldUseHeroPlacementMapFrame({
            hostActive: true,
            mapProjectionEnabled: true,
            view: "schematic",
            viewCamera: "development",
        }),
        "Schematic Map uses canonical frame",
    );
    assert(
        shouldUseHeroPlacementMapFrame({
            hostActive: true,
            mapProjectionEnabled: true,
            view: "mixed",
            viewCamera: "development",
        }),
        "Mixed Map uses canonical frame",
    );
    assert(
        !shouldUseHeroPlacementMapFrame({
            hostActive: true,
            mapProjectionEnabled: true,
            view: "production",
            viewCamera: "development",
        }),
        "Production-only Map keeps scene XYZ",
    );
    assert(
        !shouldUseHeroPlacementMapFrame({
            hostActive: true,
            mapProjectionEnabled: false,
            view: "schematic",
            viewCamera: "development",
        }),
        "Hidden Map projection keeps scene XYZ",
    );
    assert(
        !shouldUseHeroPlacementMapFrame({
            hostActive: false,
            mapProjectionEnabled: true,
            view: "schematic",
            viewCamera: "development",
        }),
        "Inactive Map host keeps scene XYZ",
    );
    assert(
        !shouldUseHeroPlacementMapFrame({
            hostActive: true,
            mapProjectionEnabled: true,
            view: "schematic",
            viewCamera: "hero",
        }),
        "Hero Camera keeps scene XYZ even with authored Map visible",
    );
}

function testDevelopmentAnchorUsesThePlacementFrameAfterRebase() {
    const navigation = new WorldNavigationRuntime();
    navigation.applyWorldScroll(new Vector3(1000, 0, -750));
    const localHero = new Vector3(2, 3, 4);
    const out = new Vector3();
    const convert = (local: Readonly<Vector3>, target: Vector3) => (
        navigation.localRenderToCanonicalWorldPosition(local, target)
    );

    resolveHeroPlacementDevelopmentAnchor({
        localHeroPosition: localHero,
        useMapFrame: false,
        localRenderToCanonicalWorldPosition: convert,
        out,
    });
    assertVector(out, localHero, "scene camera anchor remains local");

    resolveHeroPlacementDevelopmentAnchor({
        localHeroPosition: localHero,
        useMapFrame: true,
        localRenderToCanonicalWorldPosition: convert,
        out,
    });
    assertVector(
        out,
        new Vector3(1002, 3, -746),
        "authored Map camera anchor matches canonical proxy",
    );
}

testSceneAndMapUseOneAbsoluteCanonicalTarget();
testMapFrameRequiresVisibleAuthoredProjection();
testDevelopmentAnchorUsesThePlacementFrameAfterRebase();

console.log("HeroPlacementEditor tests passed");
