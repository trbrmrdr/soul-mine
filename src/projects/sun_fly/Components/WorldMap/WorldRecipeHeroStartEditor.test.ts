import { Group, PerspectiveCamera, Vector3 } from "three";

import type {
    EditableTransformAdapter,
    EditableTransformHost,
    EditableTransformInteractionState,
} from "../../../../base/debug/EditableTransformHost";
import { WorldNavigationRuntime } from "../WorldField/WorldNavigationRuntime";
import {
    WORLD_RECIPE_HERO_START_TRANSFORM_ID,
    WorldRecipeHeroStartEditor,
} from "./WorldRecipeHeroStartEditor";

const EPSILON = 1e-6;

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string) {
    if (Math.abs(actual - expected) > EPSILON) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function assertVector(actual: Readonly<Vector3>, expected: Readonly<Vector3>, label: string) {
    assertNear(actual.x, expected.x, `${label}.x`);
    assertNear(actual.y, expected.y, `${label}.y`);
    assertNear(actual.z, expected.z, `${label}.z`);
}

class FakeEditableHost {
    activeId: string | null = null;
    dragging = false;
    readonly adapters = new Map<string, EditableTransformAdapter>();
    readonly listeners = new Set<(state: EditableTransformInteractionState) => void>();

    registerAdapter(adapter: EditableTransformAdapter) {
        this.adapters.set(adapter.metadata.id, adapter);
        return () => this.adapters.delete(adapter.metadata.id);
    }

    subscribeInteraction(listener: (state: EditableTransformInteractionState) => void) {
        this.listeners.add(listener);
        listener(this._state());
        return () => this.listeners.delete(listener);
    }

    activate(id: string) {
        this.activeId = id;
        this._emit();
        return true;
    }

    deactivate(id: string | null = null) {
        if (id === null || this.activeId === id) {
            this.activeId = null;
            this._emit();
        }
    }

    prepareRender() {}

    private _state(): EditableTransformInteractionState {
        return {
            activeId: this.activeId,
            axis: null,
            dragging: this.dragging,
            interacting: this.dragging,
        };
    }

    private _emit() {
        const state = this._state();
        this.listeners.forEach((listener) => listener(state));
    }
}

function testAuthoredStartUsesOneHostAndOneCommit() {
    const host = new FakeEditableHost();
    const owner = new Group();
    const camera = new PerspectiveCamera();
    const navigation = new WorldNavigationRuntime();
    navigation.applyWorldScroll(new Vector3(10, 0, -5));
    const recipeStart = new Vector3(100, 5, -40);
    let mapMode = false;
    let inputCount = 0;
    let saveCount = 0;

    const editor = new WorldRecipeHeroStartEditor({
        owner,
        host: host as unknown as EditableTransformHost,
        getCanonicalPosition: (out) => {
            out.copy(recipeStart);
            return true;
        },
        onInput: (canonical) => {
            recipeStart.copy(canonical);
            inputCount++;
        },
        onCommit: (canonical) => {
            recipeStart.copy(canonical);
            saveCount++;
        },
        localRenderToCanonicalWorldPosition: (local, out) => (
            navigation.localRenderToCanonicalWorldPosition(local, out)
        ),
        canonicalWorldToLocalRenderPosition: (canonical, out) => (
            navigation.canonicalWorldToLocalRenderPosition(canonical, out)
        ),
        isMapMode: () => mapMode,
    });

    editor.setRequested(true);
    editor.update(camera);
    const adapter = host.adapters.get(WORLD_RECIPE_HERO_START_TRANSFORM_ID)!;
    assert(host.activeId === WORLD_RECIPE_HERO_START_TRANSFORM_ID, "START owns the shared host");
    assert(adapter.metadata.axes.join("") === "xyz", "START exposes XYZ");
    assertVector(adapter.object.position, new Vector3(90, 5, -35), "scene proxy is local/render");

    mapMode = true;
    editor.update(camera);
    assert(editor.requested, "requested survives Map On");
    assert(host.activeId === WORLD_RECIPE_HERO_START_TRANSFORM_ID, "START reactivates in Map frame");
    assertVector(adapter.object.position, recipeStart, "Map proxy is canonical without jump");

    host.dragging = true;
    adapter.object.position.set(120, 42, -90);
    adapter.onInput?.("y");
    assertVector(recipeStart, new Vector3(120, 42, -90), "live input updates authored XYZ");
    assert(inputCount === 1, "live input runs once");
    assert(saveCount === 0, "live input does not save");
    adapter.onCommit?.();
    host.dragging = false;
    assert(saveCount === 1, "drag-end saves exactly once");

    mapMode = false;
    editor.update(camera);
    assert(editor.requested, "requested survives Map Off");
    assertVector(adapter.object.position, new Vector3(110, 42, -85), "scene proxy keeps canonical target");

    host.activate("foreign.editor");
    assert(!editor.requested, "foreign adapter wins exclusive selection");
    editor.dispose();
}

testAuthoredStartUsesOneHostAndOneCommit();

console.log("WorldRecipeHeroStartEditor tests passed");
