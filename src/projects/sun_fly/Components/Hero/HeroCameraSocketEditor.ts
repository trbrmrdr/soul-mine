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
import { TransformControls } from "three/examples/jsm/controls/TransformControls";

import { HERO_CAMERA_DEBUG_COLORS } from "./HeroCameraDebugColors";

export type HeroCameraTransformEditorMode =
    | "OFF"
    | "SOCKET"
    | "ACTOR_MOVE"
    | "ACTOR_ROTATE"
    | "ACTOR_SCALE";

type ActorTransformKind = "center" | "rotation" | "radius";

type HeroCameraTransformEditorOptions = {
    owner: Group;
    domElement: HTMLElement;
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
};

/**
 * Единственный editable-owner камеры героя. Один TransformControls по режиму
 * редактирует либо Socket, либо proxy Actor Volume; bone/skin не мутируются.
 * Live drag пишет canonical local config, persist выполняется один раз.
 */
export class HeroCameraSocketEditor {
    private _root: Group | null = null;
    private _socketProxy: Group | null = null;
    private _actorProxy: Group | null = null;
    private _originPoint: Mesh | null = null;
    private _socketPoint: Mesh | null = null;
    private _actorShell: Mesh | null = null;
    private _offsetLine: Line | null = null;
    private _controls: TransformControls | null = null;
    private _activeCamera: Camera | null = null;
    private _frozenCamera: Camera | null = null;
    private _mode: HeroCameraTransformEditorMode = "OFF";
    private _dragging = false;
    private _changedDuringDrag = false;
    private _activeKind: ActorTransformKind | "socket" = "socket";

    private readonly _frameOrigin = new Vector3();
    private readonly _frameQuaternion = new Quaternion();
    private readonly _inverseFrameQuaternion = new Quaternion();
    private readonly _targetWorld = new Vector3();
    private readonly _rootLocalOrigin = new Vector3();
    private readonly _rootLocalTarget = new Vector3();
    private readonly _rootWorldQuaternion = new Quaternion();
    private readonly _proxyLocalQuaternion = new Quaternion();
    private readonly _proxyWorldQuaternion = new Quaternion();
    private readonly _rotationQuaternion = new Quaternion();
    private readonly _rotationEuler = new Euler(0, 0, 0, "XYZ");
    private readonly _value = new Vector3();
    private readonly _frozenCameraPosition = new Vector3();
    private readonly _frozenCameraQuaternion = new Quaternion();
    private readonly _frozenCameraUp = new Vector3();
    private _frozenCameraZoom = 1;

    constructor(private readonly _options: HeroCameraTransformEditorOptions) {}

    get dragging() {
        return this._dragging;
    }

    get interacting() {
        return this._dragging || this._controls?.axis != null;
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

        this._ensureObjects(camera);
        this._setCamera(camera);
        this._setMode(mode);
        if (this._dragging) {
            this.holdCamera(camera);
            return;
        }
        this._syncFromConfig();
    }

    /** Последний writer непосредственно перед render. */
    holdCamera(camera: Camera) {
        if (!this._dragging || this._frozenCamera !== camera) return false;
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
        if (this._dragging) this._finishDrag(true);

        const controls = this._controls;
        if (controls) {
            controls.removeEventListener("dragging-changed", this._onDraggingChanged);
            controls.removeEventListener("objectChange", this._onObjectChange);
            const helper = controls.getHelper();
            controls.detach();
            (controls as any).disconnect?.();
            this._disposeObjectTree(helper);
            helper.removeFromParent();
        }
        this._controls = null;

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
        this._activeCamera = null;
        this._frozenCamera = null;
        this._mode = "OFF";
    }

    private _ensureObjects(camera: Camera) {
        if (this._controls) return;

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

        const controls = new TransformControls(camera, this._options.domElement);
        controls.setSize(0.62);
        controls.setSpace("local");
        controls.addEventListener("dragging-changed", this._onDraggingChanged);
        controls.addEventListener("objectChange", this._onObjectChange);
        const helper = controls.getHelper();
        helper.name = "hero_camera_transform_controls";
        helper.traverse((child) => {
            child.renderOrder = 10003;
        });
        this._options.owner.add(helper);

        this._root = root;
        this._socketProxy = socketProxy;
        this._actorProxy = actorProxy;
        this._originPoint = originPoint;
        this._socketPoint = socketPoint;
        this._actorShell = actorShell;
        this._offsetLine = offsetLine;
        this._controls = controls;
        this._activeCamera = camera;
        root.visible = false;
        socketProxy.visible = false;
        actorProxy.visible = false;
        controls.enabled = false;
        helper.visible = false;
        this._mode = "OFF";
    }

    private _setMode(mode: HeroCameraTransformEditorMode) {
        if (!this._root || !this._controls || !this._socketProxy || !this._actorProxy) return;
        if (this._mode === mode) return;
        if (this._dragging) this._finishDrag(true);

        this._mode = mode;
        const enabled = mode !== "OFF";
        const socketMode = mode === "SOCKET";
        this._root.visible = enabled;
        this._socketProxy.visible = socketMode;
        this._actorProxy.visible = enabled && !socketMode;
        this._controls.enabled = enabled;
        this._controls.detach();

        const helper = this._controls.getHelper();
        helper.visible = enabled;
        if (!enabled) return;

        const proxy = socketMode ? this._socketProxy : this._actorProxy;
        const controlMode = mode === "ACTOR_ROTATE"
            ? "rotate"
            : mode === "ACTOR_SCALE"
                ? "scale"
                : "translate";
        this._controls.setMode(controlMode);
        this._controls.setSpace("local");
        this._controls.attach(proxy);
        this._syncFromConfig();
    }

    private _setCamera(camera: Camera) {
        if (!this._controls || this._activeCamera === camera) return;
        this._activeCamera = camera;
        this._controls.camera = camera;
    }

    private _syncFromConfig() {
        if (this._mode === "SOCKET") this._syncSocketFromConfig();
        else if (this._mode !== "OFF") this._syncActorFromConfig();
    }

    private _syncSocketFromConfig() {
        const root = this._root;
        const proxy = this._socketProxy;
        if (!root || !proxy) return;
        this._options.resolveSocketFrame(this._frameOrigin, this._frameQuaternion);
        this._targetWorld
            .copy(this._options.getSocketOffset())
            .applyQuaternion(this._frameQuaternion)
            .add(this._frameOrigin);
        this._writeProxyFromWorldFrame(proxy, this._targetWorld, this._frameQuaternion, null);
    }

    private _syncActorFromConfig() {
        const root = this._root;
        const proxy = this._actorProxy;
        if (!root || !proxy) return;
        this._options.resolveActorFrame(this._frameOrigin, this._frameQuaternion);
        this._targetWorld
            .copy(this._options.getActorCenterOffset())
            .applyQuaternion(this._frameQuaternion)
            .add(this._frameOrigin);
        this._rotationEuler.set(
            this._options.getActorRotationOffset().x,
            this._options.getActorRotationOffset().y,
            this._options.getActorRotationOffset().z,
            "XYZ",
        );
        this._rotationQuaternion
            .setFromEuler(this._rotationEuler)
            .premultiply(this._frameQuaternion);
        this._writeProxyFromWorldFrame(
            proxy,
            this._targetWorld,
            this._rotationQuaternion,
            this._options.getActorRadius(),
        );
    }

    private _writeProxyFromWorldFrame(
        proxy: Group,
        worldPosition: Vector3,
        worldQuaternion: Quaternion,
        scale: Vector3 | null,
    ) {
        const root = this._root!;
        root.updateWorldMatrix(true, false);
        this._rootLocalOrigin.copy(this._frameOrigin);
        root.worldToLocal(this._rootLocalOrigin);
        this._rootLocalTarget.copy(worldPosition);
        root.worldToLocal(this._rootLocalTarget);
        root.getWorldQuaternion(this._rootWorldQuaternion);
        this._proxyLocalQuaternion
            .copy(this._rootWorldQuaternion)
            .invert()
            .multiply(worldQuaternion);

        this._originPoint!.position.copy(this._rootLocalOrigin);
        proxy.position.copy(this._rootLocalTarget);
        proxy.quaternion.copy(this._proxyLocalQuaternion);
        if (scale) {
            proxy.scale.set(
                Math.max(0.001, scale.x),
                Math.max(0.001, scale.y),
                Math.max(0.001, scale.z),
            );
        } else {
            proxy.scale.set(1, 1, 1);
        }
        proxy.updateMatrixWorld(true);
        this._syncLine(this._rootLocalOrigin, this._rootLocalTarget);
    }

    private readonly _onDraggingChanged = (event: { value?: unknown }) => {
        const dragging = event.value === true;
        if (dragging === this._dragging) return;
        if (dragging) this._beginDrag();
        else this._finishDrag(true);
    };

    private readonly _onObjectChange = () => {
        if (!this._dragging) return;
        this._changedDuringDrag = true;
        if (this._activeCamera) this.holdCamera(this._activeCamera);
        this._readActiveValue(this._value);
        if (this._activeKind === "socket") {
            this._options.onSocketOffsetInput(this._value);
        } else {
            this._options.onActorTransformInput(this._activeKind, this._value);
        }

        const proxy = this._getActiveProxy();
        if (proxy && this._root) {
            proxy.getWorldPosition(this._targetWorld);
            this._rootLocalTarget.copy(this._targetWorld);
            this._root.worldToLocal(this._rootLocalTarget);
            this._syncLine(this._rootLocalOrigin, this._rootLocalTarget);
        }
    };

    private _beginDrag() {
        const proxy = this._getActiveProxy();
        if (!this._activeCamera || !proxy || this._mode === "OFF") return;
        this._dragging = true;
        this._changedDuringDrag = false;
        this._activeKind = this._mode === "SOCKET"
            ? "socket"
            : this._mode === "ACTOR_ROTATE"
                ? "rotation"
                : this._mode === "ACTOR_SCALE"
                    ? "radius"
                    : "center";
        this._options.onDraggingChange(true);
        // Callback заморозил visual pose; frame фиксируется на весь drag.
        if (this._activeKind === "socket") {
            this._options.resolveSocketFrame(this._frameOrigin, this._frameQuaternion);
        } else {
            this._options.resolveActorFrame(this._frameOrigin, this._frameQuaternion);
        }
        this._inverseFrameQuaternion.copy(this._frameQuaternion).invert();
        this._captureCamera(this._activeCamera);
        this._readActiveValue(this._value);
    }

    private _finishDrag(commit: boolean) {
        if (!this._dragging) return;
        if (this._changedDuringDrag) this._readActiveValue(this._value);
        if (this._frozenCamera ?? this._activeCamera) {
            this.holdCamera((this._frozenCamera ?? this._activeCamera)!);
        }
        this._dragging = false;
        if (commit && this._changedDuringDrag) {
            if (this._activeKind === "socket") {
                this._options.onSocketOffsetCommit(this._value);
            } else {
                this._options.onActorTransformCommit(this._activeKind, this._value);
            }
        }
        this._changedDuringDrag = false;
        this._options.onDraggingChange(false);
        this._frozenCamera = null;
    }

    private _readActiveValue(out: Vector3) {
        const proxy = this._getActiveProxy();
        if (!proxy) return out.set(0, 0, 0);
        if (this._activeKind === "radius") {
            return out.set(
                Math.max(0.001, proxy.scale.x),
                Math.max(0.001, proxy.scale.y),
                Math.max(0.001, proxy.scale.z),
            );
        }
        if (this._activeKind === "rotation") {
            proxy.getWorldQuaternion(this._proxyWorldQuaternion);
            this._rotationQuaternion
                .copy(this._inverseFrameQuaternion)
                .multiply(this._proxyWorldQuaternion)
                .normalize();
            this._rotationEuler.setFromQuaternion(this._rotationQuaternion, "XYZ");
            return out.set(
                this._rotationEuler.x,
                this._rotationEuler.y,
                this._rotationEuler.z,
            );
        }
        proxy.getWorldPosition(this._targetWorld);
        return out
            .copy(this._targetWorld)
            .sub(this._frameOrigin)
            .applyQuaternion(this._inverseFrameQuaternion);
    }

    private _getActiveProxy() {
        return this._mode === "SOCKET" ? this._socketProxy : this._actorProxy;
    }

    private _captureCamera(camera: Camera) {
        this._frozenCamera = camera;
        this._frozenCameraPosition.copy(camera.position);
        this._frozenCameraQuaternion.copy(camera.quaternion);
        this._frozenCameraUp.copy(camera.up);
        this._frozenCameraZoom = Number((camera as any).zoom) || 1;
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
