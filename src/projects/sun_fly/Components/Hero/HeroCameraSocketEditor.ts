import {
    BufferAttribute,
    BufferGeometry,
    Camera,
    Euler,
    Group,
    Line,
    LineBasicMaterial,
    Mesh,
    MeshBasicMaterial,
    Object3D,
    Quaternion,
    SphereGeometry,
    Vector3,
} from "three";

import {
    createEditableTransformFrame,
    createFramedLocalOffsetCodec,
    createLocalEulerCodec,
    createXyzExtentsCodec,
} from "../../../../base/debug/EditableTransformCodecs";
import {
    EditableTransformHost,
    type EditableTransformAdapter,
    type EditableTransformMetadata,
} from "../../../../base/debug/EditableTransformHost";
import { HERO_CAMERA_DEBUG_COLORS } from "./HeroCameraDebugColors";
import { HERO_CAMERA_EDITABLE_TRANSFORMS } from "./HeroCameraEditableTransforms";

export type HeroCameraTransformEditorMode =
    | "OFF"
    | "SOCKET"
    | "ACTOR_MOVE"
    | "ACTOR_ROTATE"
    | "ACTOR_SCALE";

type ActorTransformKind = "center" | "rotation" | "radius";
type EditableKind = ActorTransformKind | "socket";

type HeroCameraTransformEditorOptions = {
    owner: Group;
    host: EditableTransformHost;
    getMode: () => HeroCameraTransformEditorMode;
    getSocketOffset: () => Vector3;
    resolveSocketFrame: (outOrigin: Vector3, outQuaternion: Quaternion) => void;
    onSocketOffsetInput: (offset: Vector3) => void;
    onSocketOffsetCommit: (offset: Vector3) => void;
    getActorCenterOffset: () => Vector3;
    getActorRotationOffset: () => Vector3;
    getActorRadius: () => Vector3;
    resolveActorFrame: (outOrigin: Vector3, outQuaternion: Quaternion) => void;
    onActorTransformInput: (kind: ActorTransformKind, value: Vector3) => void;
    onActorTransformCommit: (kind: ActorTransformKind, value: Vector3) => void;
    onDraggingChange: (dragging: boolean) => void;
    onInteractionChange: (interacting: boolean) => void;
    onSelectionEnd: (mode: Exclude<HeroCameraTransformEditorMode, "OFF">) => void;
};

const OWN_ADAPTER_IDS = new Set<string>([
    HERO_CAMERA_EDITABLE_TRANSFORMS.socket.id,
    HERO_CAMERA_EDITABLE_TRANSFORMS.actorCenter.id,
    HERO_CAMERA_EDITABLE_TRANSFORMS.actorRotation.id,
    HERO_CAMERA_EDITABLE_TRANSFORMS.actorRadius.id,
]);

/**
 * Первый owner-adapter общего editable contract. Он редактирует только proxy и
 * переводит его transform обратно в canonical camera config.
 */
export class HeroCameraSocketEditor {
    private _root: Group | null = null;
    private _socketProxy: Group | null = null;
    private _actorProxy: Group | null = null;
    private _originPoint: Mesh | null = null;
    private _socketPoint: Mesh | null = null;
    private _actorShell: Mesh | null = null;
    private _offsetLine: Line | null = null;
    private readonly _host: EditableTransformHost;
    private readonly _adapters = new Map<HeroCameraTransformEditorMode, EditableTransformAdapter>();
    private readonly _releaseAdapters: Array<() => void> = [];
    private readonly _releaseInteraction: () => void;
    private _activeCamera: Camera | null = null;
    private _mode: HeroCameraTransformEditorMode = "OFF";
    private _ownInteraction = false;

    private readonly _frame = createEditableTransformFrame();
    private readonly _baseFrame = createEditableTransformFrame();
    private readonly _offsetCodec = createFramedLocalOffsetCodec();
    private readonly _rotationCodec = createLocalEulerCodec();
    private readonly _extentsCodec = createXyzExtentsCodec();
    private readonly _rootLocalOrigin = new Vector3();
    private readonly _rootLocalTarget = new Vector3();
    private readonly _proxyWorldPosition = new Vector3();
    private readonly _shellRotation = new Quaternion();
    private readonly _rotationEuler = new Euler(0, 0, 0, "XYZ");
    private readonly _value = new Vector3();
    private readonly _frozenCameraPosition = new Vector3();
    private readonly _frozenCameraQuaternion = new Quaternion();
    private readonly _frozenCameraUp = new Vector3();
    private _frozenCameraZoom = 1;
    private _hasFrozenCamera = false;

    constructor(private readonly _options: HeroCameraTransformEditorOptions) {
        this._host = _options.host;
        this._releaseInteraction = this._host.subscribeInteraction((state) => {
            if (
                this._mode !== "OFF"
                && (state.activeId === null || !OWN_ADAPTER_IDS.has(state.activeId))
            ) {
                this._options.onSelectionEnd(this._mode);
            }
            const interacting = state.interacting
                && state.activeId !== null
                && OWN_ADAPTER_IDS.has(state.activeId);
            if (interacting === this._ownInteraction) return;
            this._ownInteraction = interacting;
            this._options.onInteractionChange(interacting);
        });
    }

    get dragging() {
        return this._host.dragging
            && this._host.activeId !== null
            && OWN_ADAPTER_IDS.has(this._host.activeId);
    }

    get interacting() {
        return this._ownInteraction;
    }

    get visible() {
        return this._mode !== "OFF";
    }

    update(camera: Camera) {
        const mode = this._options.getMode();
        if (mode === "OFF") {
            if (this._mode !== "OFF") this._setMode("OFF");
            return;
        }

        this._ensureObjects();
        this._setCamera(camera);
        this._setMode(mode);
        if (this.dragging) {
            this.holdCamera(camera);
            return;
        }
        this._syncFromConfig();
    }

    /** Последний writer непосредственно перед render. */
    holdCamera(camera: Camera) {
        if (!this.dragging || !this._hasFrozenCamera) return false;
        camera.position.copy(this._frozenCameraPosition);
        camera.quaternion.copy(this._frozenCameraQuaternion);
        camera.up.copy(this._frozenCameraUp);
        if ("zoom" in camera && Number((camera as any).zoom) !== this._frozenCameraZoom) {
            (camera as any).zoom = this._frozenCameraZoom;
            (camera as any).updateProjectionMatrix?.();
        }
        camera.updateMatrixWorld(true);
        return true;
    }

    dispose() {
        if (this._host.activeId && OWN_ADAPTER_IDS.has(this._host.activeId)) {
            this._host.deactivate(this._host.activeId, true);
        }
        this._releaseAdapters.splice(0).forEach((release) => release());
        this._releaseInteraction();

        if (this._root) {
            this._disposeObjectTree(this._root);
            this._root.removeFromParent();
        }
        this._root = null;
        this._socketProxy = null;
        this._actorProxy = null;
        this._originPoint = null;
        this._socketPoint = null;
        this._actorShell = null;
        this._offsetLine = null;
        this._adapters.clear();
        this._activeCamera = null;
        this._mode = "OFF";
        this._ownInteraction = false;
        this._hasFrozenCamera = false;
    }

    private _ensureObjects() {
        if (this._root) return;

        const colors = HERO_CAMERA_DEBUG_COLORS;
        const root = new Group();
        root.name = "hero_camera_transform_editor";

        const socketProxy = new Group();
        socketProxy.name = "hero_camera_socket_proxy";
        const socketPoint = new Mesh(
            new SphereGeometry(0.024, 12, 8),
            new MeshBasicMaterial({
                color: colors.socket.point,
                depthTest: false,
                depthWrite: false,
                transparent: true,
                opacity: 0.95,
            }),
        );
        socketPoint.name = "hero_camera_socket_point";
        socketPoint.frustumCulled = false;
        socketPoint.renderOrder = 10002;
        socketProxy.add(socketPoint);

        const actorProxy = new Group();
        actorProxy.name = "hero_camera_actor_volume_proxy";
        const actorShell = new Mesh(
            new SphereGeometry(1, 24, 14),
            new MeshBasicMaterial({
                color: colors.springArm.actorExclusion,
                depthTest: false,
                depthWrite: false,
                transparent: true,
                opacity: 0.3,
                wireframe: true,
            }),
        );
        actorShell.name = "hero_camera_actor_volume_shell";
        actorShell.frustumCulled = false;
        actorShell.renderOrder = 10002;
        actorProxy.add(actorShell);

        const originPoint = new Mesh(
            new SphereGeometry(0.018, 12, 8),
            new MeshBasicMaterial({
                color: colors.socket.boneOrigin,
                depthTest: false,
                depthWrite: false,
                transparent: true,
                opacity: 0.9,
            }),
        );
        originPoint.name = "hero_camera_editor_source_origin";
        originPoint.frustumCulled = false;
        originPoint.renderOrder = 10001;

        const offsetGeometry = new BufferGeometry();
        offsetGeometry.setAttribute("position", new BufferAttribute(new Float32Array(6), 3));
        const offsetLine = new Line(
            offsetGeometry,
            new LineBasicMaterial({
                color: colors.socket.offsetLink,
                depthTest: false,
                depthWrite: false,
                transparent: true,
                opacity: 0.9,
            }),
        );
        offsetLine.name = "hero_camera_editor_local_link";
        offsetLine.frustumCulled = false;
        offsetLine.renderOrder = 10000;

        root.add(originPoint, offsetLine, socketProxy, actorProxy);
        this._options.owner.add(root);

        this._root = root;
        this._socketProxy = socketProxy;
        this._actorProxy = actorProxy;
        this._originPoint = originPoint;
        this._socketPoint = socketPoint;
        this._actorShell = actorShell;
        this._offsetLine = offsetLine;
        this._registerAdapter("SOCKET", socketProxy, HERO_CAMERA_EDITABLE_TRANSFORMS.socket, "socket");
        this._registerAdapter("ACTOR_MOVE", actorProxy, HERO_CAMERA_EDITABLE_TRANSFORMS.actorCenter, "center");
        this._registerAdapter("ACTOR_ROTATE", actorProxy, HERO_CAMERA_EDITABLE_TRANSFORMS.actorRotation, "rotation");
        this._registerAdapter("ACTOR_SCALE", actorProxy, HERO_CAMERA_EDITABLE_TRANSFORMS.actorRadius, "radius");
        root.visible = false;
        socketProxy.visible = false;
        actorProxy.visible = false;
        this._mode = "OFF";
    }

    private _registerAdapter(
        mode: Exclude<HeroCameraTransformEditorMode, "OFF">,
        object: Object3D,
        metadata: EditableTransformMetadata,
        kind: EditableKind,
    ) {
        const adapter: EditableTransformAdapter = {
            metadata,
            object,
            onBegin: () => this._beginDrag(kind),
            onInput: (axis) => this._applyDragInput(kind, axis),
            onCommit: () => this._commitDrag(kind),
            onEnd: () => this._endDrag(),
        };
        this._adapters.set(mode, adapter);
        this._releaseAdapters.push(this._host.registerAdapter(adapter));
    }

    private _setMode(mode: HeroCameraTransformEditorMode) {
        if (!this._root || !this._socketProxy || !this._actorProxy || !this._activeCamera) return;
        const adapter = mode === "OFF" ? null : this._adapters.get(mode) ?? null;
        const alreadyActive = this._mode === mode
            && (adapter === null || this._host.activeId === adapter.metadata.id);
        if (alreadyActive) return;

        const previous = this._adapters.get(this._mode);
        this._mode = mode;
        const enabled = mode !== "OFF";
        const socketMode = mode === "SOCKET";
        this._root.visible = enabled;
        this._socketProxy.visible = socketMode;
        this._actorProxy.visible = enabled && !socketMode;
        if (!enabled) {
            if (previous) this._host.deactivate(previous.metadata.id, true);
            return;
        }
        if (!adapter) return;
        this._syncFromConfig();
        this._host.activate(adapter.metadata.id, this._activeCamera);
    }

    private _setCamera(camera: Camera) {
        this._activeCamera = camera;
        this._host.prepareRender(camera);
    }

    private _syncFromConfig() {
        const proxy = this._mode === "SOCKET" ? this._socketProxy : this._actorProxy;
        if (!proxy || this._mode === "OFF") return;
        this._resolveFrame(this._kindForMode(this._mode));

        if (this._mode === "SOCKET") {
            this._offsetCodec.write(proxy, this._frame, this._options.getSocketOffset());
        } else if (this._mode === "ACTOR_MOVE") {
            this._offsetCodec.write(proxy, this._frame, this._options.getActorCenterOffset());
            this._syncActorShellForMove();
        } else if (this._mode === "ACTOR_ROTATE") {
            this._rotationCodec.write(proxy, this._frame, this._options.getActorRotationOffset());
            this._syncActorShellForRotation();
        } else {
            this._extentsCodec.write(proxy, this._frame, this._options.getActorRadius());
            this._syncActorShellForScale();
        }
        this._syncOriginAndLine(proxy);
    }

    private _resolveFrame(kind: EditableKind) {
        if (kind === "socket") {
            this._options.resolveSocketFrame(this._baseFrame.origin, this._baseFrame.quaternion);
        } else {
            this._options.resolveActorFrame(this._baseFrame.origin, this._baseFrame.quaternion);
        }
        this._frame.origin.copy(this._baseFrame.origin);
        this._frame.quaternion.copy(this._baseFrame.quaternion);
        if (kind === "socket" || kind === "center") return;

        this._frame.origin
            .add(this._value.copy(this._options.getActorCenterOffset())
                .applyQuaternion(this._baseFrame.quaternion));
        if (kind === "radius") {
            this._rotationEuler.set(
                this._options.getActorRotationOffset().x,
                this._options.getActorRotationOffset().y,
                this._options.getActorRotationOffset().z,
                "XYZ",
            );
            this._frame.quaternion
                .multiply(this._shellRotation.setFromEuler(this._rotationEuler))
                .normalize();
        }
    }

    private _syncActorShellForMove() {
        if (!this._actorShell) return;
        const rotation = this._options.getActorRotationOffset();
        this._rotationEuler.set(rotation.x, rotation.y, rotation.z, "XYZ");
        this._actorShell.quaternion.setFromEuler(this._rotationEuler);
        this._actorShell.scale.copy(this._options.getActorRadius());
    }

    private _syncActorShellForRotation() {
        if (!this._actorShell) return;
        this._actorShell.quaternion.identity();
        this._actorShell.scale.copy(this._options.getActorRadius());
    }

    private _syncActorShellForScale() {
        if (!this._actorShell) return;
        this._actorShell.quaternion.identity();
        this._actorShell.scale.set(1, 1, 1);
    }

    private _syncOriginAndLine(proxy: Object3D) {
        const root = this._root;
        if (!root || !this._originPoint) return;
        root.updateWorldMatrix(true, false);
        this._rootLocalOrigin.copy(this._baseFrame.origin);
        root.worldToLocal(this._rootLocalOrigin);
        proxy.getWorldPosition(this._proxyWorldPosition);
        this._rootLocalTarget.copy(this._proxyWorldPosition);
        root.worldToLocal(this._rootLocalTarget);
        this._originPoint.position.copy(this._rootLocalOrigin);
        this._syncLine(this._rootLocalOrigin, this._rootLocalTarget);
    }

    private _applyDragInput(kind: EditableKind, axis: string | null) {
        const proxy = this._getProxy(kind);
        if (!proxy) return;
        if (this._activeCamera) this.holdCamera(this._activeCamera);
        this._readActiveValue(kind, proxy, axis);
        if (kind === "socket") {
            this._options.onSocketOffsetInput(this._value);
        } else {
            this._options.onActorTransformInput(kind, this._value);
        }
        if (kind === "radius") {
            this._extentsCodec.write(proxy, this._frame, this._value);
        }
        this._syncOriginAndLine(proxy);
    }

    private _beginDrag(kind: EditableKind) {
        const proxy = this._getProxy(kind);
        if (!this._activeCamera || !proxy || this._mode === "OFF") return;
        this._options.onDraggingChange(true);
        // Callback фиксирует visual pose; frame после него остаётся неизменным весь drag.
        this._resolveFrame(kind);
        this._captureCamera(this._activeCamera);
    }

    private _commitDrag(kind: EditableKind) {
        const proxy = this._getProxy(kind);
        if (!proxy) return;
        this._readActiveValue(kind, proxy, this._host.axis);
        if (this._activeCamera) this.holdCamera(this._activeCamera);
        if (kind === "socket") {
            this._options.onSocketOffsetCommit(this._value);
        } else {
            this._options.onActorTransformCommit(kind, this._value);
        }
    }

    private _endDrag() {
        this._options.onDraggingChange(false);
        this._hasFrozenCamera = false;
    }

    private _readActiveValue(kind: EditableKind, proxy: Object3D, axis: string | null) {
        if (kind === "rotation") {
            return this._rotationCodec.read(proxy, this._frame, this._value, axis);
        }
        if (kind === "radius") {
            return this._extentsCodec.read(proxy, this._frame, this._value, axis);
        }
        return this._offsetCodec.read(proxy, this._frame, this._value, axis);
    }

    private _kindForMode(mode: Exclude<HeroCameraTransformEditorMode, "OFF">): EditableKind {
        if (mode === "SOCKET") return "socket";
        if (mode === "ACTOR_ROTATE") return "rotation";
        if (mode === "ACTOR_SCALE") return "radius";
        return "center";
    }

    private _getProxy(kind: EditableKind) {
        return kind === "socket" ? this._socketProxy : this._actorProxy;
    }

    private _captureCamera(camera: Camera) {
        this._frozenCameraPosition.copy(camera.position);
        this._frozenCameraQuaternion.copy(camera.quaternion);
        this._frozenCameraUp.copy(camera.up);
        this._frozenCameraZoom = Number((camera as any).zoom) || 1;
        this._hasFrozenCamera = true;
    }

    private _syncLine(from: Vector3, to: Vector3) {
        const position = this._offsetLine?.geometry.getAttribute("position") as BufferAttribute | undefined;
        if (!position) return;
        position.setXYZ(0, from.x, from.y, from.z);
        position.setXYZ(1, to.x, to.y, to.z);
        position.needsUpdate = true;
        this._offsetLine!.geometry.computeBoundingSphere();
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
