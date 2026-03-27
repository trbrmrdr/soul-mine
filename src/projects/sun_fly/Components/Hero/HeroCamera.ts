import { Camera, Group, Object3D, PerspectiveCamera, Vector2, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import { options } from "../../options";
import { objV3Get } from "../../../../helper/ThreeHelper";
import { MorphMesh } from "../MorphMesh/MorphMesh";

type HeroCameraGuiContext = {
    getSceneCamera: () => PerspectiveCamera;
    modelConfig: {
        focusOffset: Vector3;
    };
    getFocusPoint: () => Vector3;
    onModelChange: () => void;
};

type HeroCameraDebugFactory = {
    makeLine: (from: Vector3, to: Vector3, color: string, radius?: number) => Object3D;
    makeSphere: (pos: Vector3, radius: number, color: string) => Object3D;
};

export class HeroCamera {
    conf = {
        enable: false,
        radius: 1.2,
        // Техническое поле для совместимости с MorphMesh.uniforms.confCamera_target.
        target: new Vector3(),
        param: {
            yaw: Math.PI * 0.2,
            pitch: 0.18,
        },
        collision: {
            enable: false,
            surfaceOffset: 0.08,
            obstacleMargin: 0.12,
            raySamples: 20,
        }
    };

    readonly confConst = {
        rotateSpeed: 2.2,
        pitchMin: -0.7,
        pitchMax: 1.2,
        followSpeed: 10,
        radiusStep: 0.15,
        radiusMin: 0.1,
        radiusMax: 24,
    } as const;

    readonly pos = new Vector3();
    posPhys: Vector3 | null = null;

    private readonly _debugGroup = new Group();
    private readonly _cameraDragPoint = new Vector2();
    private readonly _tmpResolvedCamera = new Vector3();
    private readonly _tmpCollisionDir = new Vector3();
    private readonly _tmpCollisionPoint = new Vector3();
    private _cameraIsDragging = false;
    private _isWheelBound = false;

    constructor(
        owner: Group,
        private readonly _debugFactory: HeroCameraDebugFactory,
    ) {
        this.conf = options.Read("confCamera", this.conf, true);
        this._normalizeConfig();
        this._debugGroup.visible = false;
        owner.add(this._debugGroup);
    }

    init() {
        this._bindWheel();
    }

    dispose() {
        this._unbindWheel();
        this._debugGroup.removeFromParent();
        this._debugGroup.clear();
    }

    initRootGUI(rootFolder: FolderApi, context: HeroCameraGuiContext) {
        rootFolder.addButton({ title: "setCamero to Hero" }).on("click", () => {
            this.snapSceneCamera(context.getSceneCamera(), context.getFocusPoint());
        });
    }

    initGUI(rootFolder: FolderApi, context: HeroCameraGuiContext) {
        const cameraFolder = rootFolder.addFolder({
            title: "Camera",
            expanded: false
        });

        const onCameraChange = () => {
            this.refresh({
                save: true,
                focus: context.getFocusPoint(),
                targetOffset: context.modelConfig.focusOffset,
                debugVisible: rootFolder.expanded,
            });
        };

        cameraFolder.addInput(this.conf, "enable").on("change", onCameraChange);
        cameraFolder.addInput(this.conf, "radius", {
            min: this.confConst.radiusMin,
            max: this.confConst.radiusMax,
            step: 0.01
        }).on("change", onCameraChange);
        cameraFolder.addInput(context.modelConfig, "focusOffset", { step: 0.01 }).on("change", context.onModelChange);

        const cameraCollisionFolder = cameraFolder.addFolder({
            title: "Collision",
            expanded: false
        });
        cameraCollisionFolder.addInput(this.conf.collision, "enable").on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "surfaceOffset", { min: 0.001, max: 2, step: 0.001 }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "obstacleMargin", { min: 0, max: 3, step: 0.001 }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "raySamples", { min: 2, max: 64, step: 1 }).on("change", onCameraChange);
    }

    refresh({
        save = true,
        focus = null,
        targetOffset = null,
        debugVisible = false,
    }: {
        save?: boolean;
        focus?: Vector3 | null;
        targetOffset?: Vector3 | null;
        debugVisible?: boolean;
    } = {}) {
        this._normalizeConfig();

        if (targetOffset) {
            this.conf.target.copy(objV3Get(targetOffset));
        }

        if (save) {
            this.conf = options.Set("confCamera", this.conf);
            this._normalizeConfig();
        }

        if (!this.conf.enable) {
            this._cameraIsDragging = false;
        }

        if (focus) {
            this._syncDebugPreview(focus, debugVisible);
        } else {
            this._debugGroup.visible = debugVisible;
        }
    }

    setDebugVisible(show: boolean) {
        this._debugGroup.visible = show;
    }

    onDown(point: Vector2) {
        if (!this.conf.enable) return;
        this._cameraIsDragging = true;
        this._cameraDragPoint.copy(point);
    }

    onUp() {
        if (!this._cameraIsDragging) return;
        this._cameraIsDragging = false;
        this.refresh({ save: true });
    }

    onMove(point: Vector2) {
        if (!this.conf.enable || !this._cameraIsDragging) return;

        const delta = point.clone().sub(this._cameraDragPoint);
        this._cameraDragPoint.copy(point);

        // Вращение камеры по орбите вокруг героя при зажатой ЛКМ.
        this.conf.param.yaw += delta.x * Math.PI * this.confConst.rotateSpeed;
        this.conf.param.pitch += delta.y * Math.PI * this.confConst.rotateSpeed;
        this.conf.param.pitch = Math.min(
            this.confConst.pitchMax,
            Math.max(this.confConst.pitchMin, this.conf.param.pitch)
        );
    }

    snapSceneCamera(camera: PerspectiveCamera, focus: Vector3) {
        camera.zoom = 1;
        const posCamera = this.posPhys ?? this.pos ?? this._calcOrbitCameraPos(focus);
        camera.position.copy(posCamera);
        camera.lookAt(focus);
    }

    update(
        mesh: MorphMesh,
        camera: Camera,
        delta: number,
        focus: Vector3,
        focusOffset: Vector3,
        debugVisible: boolean
    ) {
        this.conf.target.copy(objV3Get(focusOffset));

        const desiredCameraPos = this._calcOrbitCameraPos(focus);
        const cameraPosTarget = this._resolveCameraCollision(mesh, focus, desiredCameraPos);
        this.pos.copy(cameraPosTarget);

        if (!this.posPhys) {
            this.posPhys = cameraPosTarget.clone();
        }

        const lerpK = Math.min(1, delta * this.confConst.followSpeed);
        this.posPhys.lerp(cameraPosTarget, lerpK);
        const cameraSafePos = this._resolveCameraCollision(mesh, focus, this.posPhys);
        if (cameraSafePos.y > this.posPhys.y) {
            this.posPhys.y = cameraSafePos.y;
        }
        if (cameraSafePos.distanceToSquared(focus) < this.posPhys.distanceToSquared(focus)) {
            this.posPhys.copy(cameraSafePos);
        }

        this._syncDebugPreview(focus, debugVisible);

        if (!this.conf.enable) return;
        camera.position.copy(this.posPhys);
        camera.lookAt(focus);
    }

    private _normalizeConfig() {
        this.conf.radius = Math.min(this.confConst.radiusMax, Math.max(this.confConst.radiusMin, Number(this.conf.radius) || 1.2));
        this.conf.target = objV3Get(this.conf.target);
        this.conf.param = {
            yaw: Number.isFinite(Number(this.conf?.param?.yaw)) ? Number(this.conf.param.yaw) : Math.PI * 0.2,
            pitch: Number.isFinite(Number(this.conf?.param?.pitch)) ? Number(this.conf.param.pitch) : 0.18,
        };
        this.conf.collision = {
            enable: !!this.conf?.collision?.enable,
            surfaceOffset: Math.max(0.001, Number(this.conf?.collision?.surfaceOffset) || 0.08),
            obstacleMargin: Math.max(0, Number(this.conf?.collision?.obstacleMargin) || 0.12),
            raySamples: Math.max(2, Math.round(Number(this.conf?.collision?.raySamples) || 20)),
        };
        this.conf.param.pitch = Math.min(
            this.confConst.pitchMax,
            Math.max(this.confConst.pitchMin, this.conf.param.pitch)
        );
    }

    private _bindWheel() {
        if (this._isWheelBound) return;
        this._isWheelBound = true;
        window.addEventListener("wheel", this._onWheelCamera, { passive: false });
    }

    private _unbindWheel() {
        if (!this._isWheelBound) return;
        this._isWheelBound = false;
        window.removeEventListener("wheel", this._onWheelCamera);
    }

    private _isGuiWheelEvent(event: WheelEvent) {
        const guiRoot = options.gui?.element;
        if (!guiRoot) return false;

        if (event.target instanceof Node && guiRoot.contains(event.target)) {
            return true;
        }

        const activeElement = document.activeElement;
        return activeElement instanceof Node && guiRoot.contains(activeElement);
    }

    private readonly _onWheelCamera = (event: WheelEvent) => {
        if (!this.conf.enable) return;
        if (this._isGuiWheelEvent(event)) return;

        // Во время движения герой удерживает Shift, и часть браузеров
        // перекидывает wheel из deltaY в deltaX. Берём доминирующую ось,
        // чтобы zoom камеры продолжал работать в движении.
        const rawDelta = Math.abs(event.deltaY) >= Math.abs(event.deltaX)
            ? event.deltaY
            : event.deltaX;
        const delta = Math.sign(rawDelta);
        if (delta === 0) return;

        const next = this.conf.radius + delta * this.confConst.radiusStep;
        this.conf.radius = Math.min(this.confConst.radiusMax, Math.max(this.confConst.radiusMin, next));
        this.refresh({ save: true });
        event.preventDefault();
    };

    private _syncDebugPreview(focus: Vector3, show: boolean) {
        this._debugGroup.visible = show;
        if (!show) return;

        const cameraPos = this._calcOrbitCameraPos(focus);
        this.pos.copy(cameraPos);
        this._debugGroup.clear();
        this._debugGroup.add(this._debugFactory.makeLine(focus, cameraPos, "#55ff44", 0.01));
        this._debugGroup.add(this._debugFactory.makeSphere(focus, 0.015, "#3afc78"));
        this._debugGroup.add(this._debugFactory.makeSphere(cameraPos, 0.02, "#b744ff"));
    }

    private _calcOrbitCameraPos(focus: Vector3) {
        const radius = Math.max(this.confConst.radiusMin, this.conf.radius);
        const cosPitch = Math.cos(this.conf.param.pitch);
        const sinPitch = Math.sin(this.conf.param.pitch);
        const cosYaw = Math.cos(this.conf.param.yaw);
        const sinYaw = Math.sin(this.conf.param.yaw);

        return focus.clone().add(
            new Vector3(
                cosYaw * cosPitch * radius,
                sinPitch * radius,
                sinYaw * cosPitch * radius
            )
        );
    }

    private _resolveCameraCollision(mesh: MorphMesh, focus: Vector3, cameraPos: Vector3) {
        if (!this.conf.enable || !this.conf.collision.enable) {
            return cameraPos.clone();
        }

        const resolved = this._tmpResolvedCamera.copy(cameraPos);
        const surfaceOffset = Math.max(0.001, Number(this.conf.collision.surfaceOffset) || 0.08);
        const obstacleMargin = Math.max(0, Number(this.conf.collision.obstacleMargin) || 0.12);
        const raySamples = Math.max(2, Math.round(Number(this.conf.collision.raySamples) || 20));

        const toCamera = this._tmpCollisionDir.copy(resolved).sub(focus);
        const fullDistance = toCamera.length();
        if (fullDistance <= 0.000001) {
            resolved.y = Math.max(resolved.y, mesh.sampleHeight(resolved) + surfaceOffset);
            return resolved.clone();
        }

        toCamera.normalize();

        let safeDistance = fullDistance;
        for (let i = 1; i <= raySamples; i++) {
            const t = i / raySamples;
            this._tmpCollisionPoint.copy(focus).addScaledVector(toCamera, fullDistance * t);
            const surfaceY = mesh.sampleHeight(this._tmpCollisionPoint) + surfaceOffset;
            if (this._tmpCollisionPoint.y < surfaceY) {
                safeDistance = Math.max(0.001, fullDistance * t - obstacleMargin);
                break;
            }
        }

        if (safeDistance < fullDistance) {
            resolved.copy(focus).addScaledVector(toCamera, safeDistance);
        }

        const minSurfaceY = mesh.sampleHeight(resolved) + surfaceOffset;
        if (resolved.y < minSurfaceY) {
            resolved.y = minSurfaceY;
        }

        return resolved.clone();
    }
}
