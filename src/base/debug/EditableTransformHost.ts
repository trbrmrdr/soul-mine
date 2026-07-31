import type { Camera, Object3D } from "three";
import { TransformControls } from "three/examples/jsm/controls/TransformControls";

import type {
    EditableTransformAdapter,
    EditableTransformInteractionState,
    EditableTransformMetadata,
    EditableTransformOperation,
} from "./EditableTransformContracts";

export type {
    EditableTransformAdapter,
    EditableTransformAxis,
    EditableTransformInteractionState,
    EditableTransformMetadata,
    EditableTransformOperation,
    EditableTransformSpace,
    EditableTransformValueKind,
} from "./EditableTransformContracts";

export type EditableTransformHostOptions = {
    owner: Object3D;
    domElement: HTMLElement;
    size?: number;
    helperName?: string;
    onInteractionChange?: (state: EditableTransformInteractionState) => void;
};

function controlMode(operation: EditableTransformOperation) {
    if (operation === "rotate") return "rotate" as const;
    if (operation === "scale") return "scale" as const;
    return "translate" as const;
}

/** App/scene-scoped владелец lifecycle нового editable transform contract. */
export class EditableTransformHost {
    private readonly _adapters = new Map<string, EditableTransformAdapter>();
    private readonly _interactionListeners = new Set<(
        state: EditableTransformInteractionState,
    ) => void>();
    private readonly _interactionState: EditableTransformInteractionState = {
        activeId: null,
        axis: null,
        dragging: false,
        interacting: false,
    };
    private _controls: TransformControls | null = null;
    private _active: EditableTransformAdapter | null = null;
    private _activeCamera: Camera | null = null;
    private _dragging = false;
    private _changedDuringDrag = false;
    private _lastInteractionKey = "";
    private _disposed = false;

    constructor(private readonly _options: EditableTransformHostOptions) {}

    get activeId() {
        return this._active?.metadata.id ?? null;
    }

    get axis() {
        return this._controls?.axis ?? null;
    }

    get dragging() {
        return this._dragging;
    }

    get interacting() {
        return this._dragging || this._controls?.axis != null;
    }

    get hasCreatedControls() {
        return this._controls !== null;
    }

    registerAdapter(adapter: EditableTransformAdapter) {
        this._assertAdapter(adapter);
        const id = adapter.metadata.id;
        if (this._adapters.has(id)) {
            throw new Error(`Editable transform adapter already registered: ${id}`);
        }
        this._adapters.set(id, adapter);
        return () => {
            if (this._adapters.get(id) === adapter) this.unregisterAdapter(id);
        };
    }

    unregisterAdapter(id: string) {
        const adapter = this._adapters.get(id);
        if (!adapter) return;
        if (this._active === adapter) this.deactivate(id, true);
        this._adapters.delete(id);
    }

    subscribeInteraction(listener: (state: EditableTransformInteractionState) => void) {
        if (this._disposed) return () => {};
        this._interactionListeners.add(listener);
        listener(this._interactionState);
        return () => this._interactionListeners.delete(listener);
    }

    /** Camera-specific подготовка; сама по себе не создаёт controls. */
    prepareRender(camera: Camera) {
        if (!this._controls || !this._active) return;
        this._activeCamera = camera;
        if (this._controls.camera !== camera) {
            this._controls.camera = camera;
        }
        // A preview pass is allowed to reuse the same TransformControls with
        // another camera. Reassigning `controls.camera` alone leaves the root,
        // gizmo and invisible picker matrices from the last rendered pass
        // until the next scene render. Recompute them now so pointer input
        // immediately after a preview is raycast against the restored main
        // frame camera rather than the preview camera.
        this._controls.getHelper().updateMatrixWorld(true);
    }

    activate(id: string, camera: Camera) {
        if (this._disposed) return false;
        const adapter = this._adapters.get(id);
        if (!adapter) throw new Error(`Editable transform adapter is not registered: ${id}`);
        this._activeCamera = camera;
        const controls = this._ensureControls(camera);
        if (controls.camera !== camera) controls.camera = camera;
        if (this._active === adapter && controls.object === adapter.object) return true;
        if (this._dragging) this._finishDrag(true);

        // TransformControls emits `change` while detach/mode/space are being
        // configured. Publish the new logical owner first so subscribers do
        // not mistake those setup events for an external deselection.
        this._active = adapter;
        controls.detach();
        controls.axis = null;
        controls.enabled = true;
        controls.setMode(controlMode(adapter.metadata.operation));
        controls.setSpace(adapter.metadata.space);
        controls.showX = adapter.metadata.axes.includes("x");
        controls.showY = adapter.metadata.axes.includes("y");
        controls.showZ = adapter.metadata.axes.includes("z");
        controls.attach(adapter.object);
        controls.getHelper().visible = true;
        this._syncInteractionState();
        return true;
    }

    deactivate(id: string | null = null, commit = true) {
        if (id !== null && this._active?.metadata.id !== id) return;
        if (this._dragging) this._finishDrag(commit);
        if (!this._controls) {
            this._active = null;
            this._syncInteractionState();
            return;
        }
        this._controls.detach();
        this._controls.axis = null;
        this._controls.enabled = false;
        this._controls.getHelper().visible = false;
        this._active = null;
        this._activeCamera = null;
        this._syncInteractionState();
    }

    dispose() {
        if (this._disposed) return;
        this.deactivate(null, true);
        const controls = this._controls;
        if (controls) {
            controls.removeEventListener("change", this._onControlsChange);
            controls.removeEventListener("dragging-changed", this._onDraggingChanged);
            controls.removeEventListener("objectChange", this._onObjectChange);
            this._options.domElement.removeEventListener("pointerleave", this._onSurfacePointerLeave);
            this._options.domElement.removeEventListener("lostpointercapture", this._onPointerCaptureLost);
            window.removeEventListener("pointerup", this._onWindowPointerEnd, true);
            window.removeEventListener("pointercancel", this._onWindowPointerCancel, true);
            window.removeEventListener("blur", this._onWindowBlur);
            const helper = controls.getHelper();
            (controls as any).disconnect?.();
            this._disposeObjectTree(helper);
            helper.removeFromParent();
        }
        this._controls = null;
        this._activeCamera = null;
        this._adapters.clear();
        this._interactionListeners.clear();
        this._disposed = true;
    }

    private _ensureControls(camera: Camera) {
        if (this._controls) return this._controls;
        const controls = new TransformControls(camera, this._options.domElement);
        controls.setSize(this._options.size ?? 0.62);
        controls.addEventListener("change", this._onControlsChange);
        controls.addEventListener("dragging-changed", this._onDraggingChanged);
        controls.addEventListener("objectChange", this._onObjectChange);
        // TransformControls может не получить собственный pointerup, если
        // capture потерян за пределами canvas. Общий host завершает drag
        // идемпотентно и не оставляет camera/gameplay gate навсегда активным.
        this._options.domElement.addEventListener("pointerleave", this._onSurfacePointerLeave);
        this._options.domElement.addEventListener("lostpointercapture", this._onPointerCaptureLost);
        window.addEventListener("pointerup", this._onWindowPointerEnd, true);
        window.addEventListener("pointercancel", this._onWindowPointerCancel, true);
        window.addEventListener("blur", this._onWindowBlur);
        controls.enabled = false;
        const helper = controls.getHelper();
        helper.name = this._options.helperName ?? "editable_transform_controls";
        helper.visible = false;
        helper.traverse((child) => {
            child.renderOrder = 10003;
        });
        this._options.owner.add(helper);
        this._controls = controls;
        return controls;
    }

    private readonly _onControlsChange = () => {
        this._syncInteractionState();
    };

    private readonly _onDraggingChanged = (event: { value?: unknown }) => {
        const dragging = event.value === true;
        if (dragging === this._dragging) return;
        if (dragging) this._beginDrag();
        else this._finishDrag(true);
    };

    private readonly _onObjectChange = () => {
        if (!this._dragging || !this._active) return;
        this._changedDuringDrag = true;
        this._active.onInput?.(this.axis);
    };

    private readonly _onWindowPointerEnd = () => {
        this._finishControlsPointer(true);
        this._clearHoverAxis();
    };

    // Requested visibility управляется UI-проекциями одного owner-state;
    // cancel/blur/lost-capture завершают только активный drag, не снимая attach.
    private readonly _onWindowPointerCancel = () => {
        this._finishControlsPointer(true);
        this._clearHoverAxis();
    };

    private readonly _onPointerCaptureLost = () => {
        if (!this._dragging) return;
        this._finishControlsPointer(true);
    };

    private readonly _onWindowBlur = () => {
        if (!this._active) return;
        this._finishControlsPointer(true);
        this._clearHoverAxis();
    };

    private readonly _onSurfacePointerLeave = () => {
        if (!this._dragging) this._clearHoverAxis();
    };

    /** Завершает только активный drag (один commit); attach и видимость не меняются. */
    finishActiveDrag(commit = true) {
        this._finishControlsPointer(commit);
        this._clearHoverAxis();
    }

    private _beginDrag() {
        if (!this._active || !this._activeCamera) return;
        this._dragging = true;
        this._changedDuringDrag = false;
        this._active.onBegin?.();
        this._syncInteractionState();
    }

    private _finishDrag(commit: boolean) {
        if (!this._dragging) return;
        const active = this._active;
        if (commit && this._changedDuringDrag) active?.onCommit?.();
        active?.onEnd?.();
        this._dragging = false;
        this._changedDuringDrag = false;
        this._syncInteractionState();
    }

    private _finishControlsPointer(commit: boolean) {
        const controls = this._controls as (TransformControls & {
            dragging?: boolean;
            pointerUp?: (pointer: null) => void;
        }) | null;
        if (controls?.dragging && typeof controls.pointerUp === "function") {
            // Clear TransformControls' own dragging/axis state as well as the
            // host gate. This is the important fallback when the canvas never
            // receives its captured pointerup.
            controls.pointerUp(null);
        }
        if (this._dragging) this._finishDrag(commit);
    }

    private _clearHoverAxis() {
        if (!this._controls || this._dragging || this._controls.axis == null) return;
        this._controls.axis = null;
        this._syncInteractionState();
    }

    private _syncInteractionState() {
        const activeId = this.activeId;
        const axis = this.axis;
        const interacting = this.interacting;
        const key = `${activeId ?? ""}|${axis ?? ""}|${this._dragging ? 1 : 0}|${interacting ? 1 : 0}`;
        if (key === this._lastInteractionKey) return;
        this._lastInteractionKey = key;
        const state = this._interactionState as {
            activeId: string | null;
            axis: string | null;
            dragging: boolean;
            interacting: boolean;
        };
        state.activeId = activeId;
        state.axis = axis;
        state.dragging = this._dragging;
        state.interacting = interacting;
        this._options.onInteractionChange?.(this._interactionState);
        this._interactionListeners.forEach((listener) => listener(this._interactionState));
    }

    private _assertAdapter(adapter: EditableTransformAdapter) {
        const metadata: EditableTransformMetadata = adapter?.metadata;
        if (!metadata?.id) throw new Error("Editable transform adapter id is required");
        if (!adapter.object) throw new Error(`Editable transform object is required: ${metadata.id}`);
        if (metadata.axes.length === 0) {
            throw new Error(`Editable transform axes are required: ${metadata.id}`);
        }
    }

    private _disposeObjectTree(root: Object3D) {
        const geometries = new Set<{ dispose?: () => void }>();
        const materials = new Set<{ dispose?: () => void }>();
        root.traverse((child: Object3D & {
            geometry?: { dispose?: () => void };
            material?: { dispose?: () => void } | { dispose?: () => void }[];
        }) => {
            if (child.geometry) geometries.add(child.geometry);
            const material = child.material;
            if (Array.isArray(material)) material.forEach((entry) => materials.add(entry));
            else if (material) materials.add(material);
        });
        geometries.forEach((geometry) => geometry.dispose?.());
        materials.forEach((material) => material.dispose?.());
    }
}
