import { Camera, Group, Object3D, PerspectiveCamera, Vector2, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import { options } from "../../options";
import { objV3Get } from "../../../../helper/ThreeHelper";
import { easeInOutSine } from "../../../../helper/Easing";
import { MorphMesh } from "../MorphMesh/MorphMesh";

type HeroCameraGuiContext = {
    getSceneCamera: () => PerspectiveCamera;
    getFocusPoint: () => Vector3;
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
            minGroundDistance: 0.18,
            obstacleMargin: 0.12,
            raySamples: 20,
            approachTime: 0.12,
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
    orbitPosPhys: Vector3 | null = null;

    private readonly _debugGroup = new Group();
    private readonly _cameraDragPoint = new Vector2();
    private readonly _tmpFollowCamera = new Vector3();
    private readonly _tmpCollisionPoint = new Vector3();
    private readonly _tmpOcclusionProbe = new Vector3();
    private _cameraIsDragging = false;
    private _isWheelBound = false;
    private _rootDebugVisible = false;
    private _cameraFolder: FolderApi | null = null;
    private _liftTween = {
        active: false,
        fromY: 0,
        toY: 0,
        elapsed: 0,
    };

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
        this._clearDebugGroup();
        this._debugGroup.removeFromParent();
    }

    initRootGUI(rootFolder: FolderApi, context: HeroCameraGuiContext) {
        rootFolder.addButton({ title: "setCamero to Hero" }).on("click", () => {
            this.snapSceneCamera(context.getSceneCamera(), context.getFocusPoint());
        });
    }

    initGUI(rootFolder: FolderApi, context: HeroCameraGuiContext) {
        const cameraFolder = this._cameraFolder = rootFolder.addFolder({
            title: "Camera",
            expanded: false
        }).on("fold", () => {
            this.setDebugVisible(this._rootDebugVisible);
        });

        const onCameraChange = () => {
            this.refresh({
                save: true,
                focus: context.getFocusPoint(),
                targetOffset: this.conf.target,
                debugVisible: rootFolder.expanded,
            });
        };

        cameraFolder.addInput(this.conf, "enable").on("change", onCameraChange);
        cameraFolder.addInput(this.conf, "radius", {
            min: this.confConst.radiusMin,
            max: this.confConst.radiusMax,
            step: 0.01
        }).on("change", onCameraChange);

        const cameraCollisionFolder = cameraFolder.addFolder({
            title: "Collision",
            expanded: false
        });
        cameraCollisionFolder.addInput(this.conf.collision, "enable").on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "surfaceOffset", { min: 0.001, max: 2, step: 0.001 }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "minGroundDistance", { min: 0.001, max: 4, step: 0.001 }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "obstacleMargin", { min: 0, max: 3, step: 0.001 }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "raySamples", { min: 2, max: 64, step: 1 }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "approachTime", { min: 0.001, max: 2, step: 0.001 }).on("change", onCameraChange);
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
            this._saveConfig();
        }

        this._rootDebugVisible = debugVisible;

        if (!this.conf.enable) {
            this._cameraIsDragging = false;
            this._resetLiftTween();
        }

        const showDebug = this._isDebugVisible(debugVisible);
        if (focus) {
            this._syncDebugPreview(focus, showDebug);
        } else {
            this._debugGroup.visible = showDebug;
            if (!showDebug) {
                this._clearDebugGroup();
            }
        }
    }

    setDebugVisible(show: boolean) {
        this._rootDebugVisible = show;
        const visible = this._isDebugVisible(show);
        this._debugGroup.visible = visible;
        if (!visible) {
            this._clearDebugGroup();
        }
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
        if (!this.orbitPosPhys) {
            this.orbitPosPhys = desiredCameraPos.clone();
        }
        if (!this.posPhys) {
            this.posPhys = desiredCameraPos.clone();
        }

        const followT = this._getFollowT(delta);
        this._tmpFollowCamera.copy(this.orbitPosPhys).lerp(desiredCameraPos, followT);
        this.orbitPosPhys.copy(this._tmpFollowCamera);

        if (this.conf.enable && this.conf.collision.enable) {
            const groundMinY = this._getGroundMinY(mesh, this.orbitPosPhys);
            const baseY = Math.max(this.orbitPosPhys.y, groundMinY);
            this._tmpOcclusionProbe.copy(this.orbitPosPhys);
            this._tmpOcclusionProbe.y = baseY;
            const occlusionMinY = this._getOcclusionMinY(mesh, focus, this._tmpOcclusionProbe);
            const hasRayCollision = occlusionMinY > baseY + 0.00001;

            this.posPhys.x = this.orbitPosPhys.x;
            this.posPhys.z = this.orbitPosPhys.z;

            if (hasRayCollision) {
                const startY = Math.max(this.posPhys.y, baseY);
                this.posPhys.y = Math.max(baseY, this._updateLiftTween(startY, occlusionMinY, delta));
            } else {
                this._resetLiftTween();
                const nextY = this.posPhys.y + (baseY - this.posPhys.y) * followT;
                this.posPhys.y = nextY < baseY ? baseY : nextY;
            }
        } else {
            this._resetLiftTween();
            this.posPhys.copy(this.orbitPosPhys);
        }

        this.pos.copy(this.posPhys);

        this._syncDebugPreview(focus, debugVisible, this.posPhys, desiredCameraPos);

        if (!this.conf.enable) return;
        camera.position.copy(this.posPhys);
        camera.lookAt(focus);
    }

    private _normalizeConfig() {
        this.conf.radius = Math.min(this.confConst.radiusMax, Math.max(this.confConst.radiusMin, Number(this.conf.radius) || 1.2));
        this.conf.target.copy(objV3Get(this.conf.target));
        if (!this.conf.param) {
            this.conf.param = { yaw: Math.PI * 0.2, pitch: 0.18 };
        }
        this.conf.param.yaw = Number.isFinite(Number(this.conf?.param?.yaw)) ? Number(this.conf.param.yaw) : Math.PI * 0.2;
        this.conf.param.pitch = Number.isFinite(Number(this.conf?.param?.pitch)) ? Number(this.conf.param.pitch) : 0.18;
        if (!this.conf.collision) {
            this.conf.collision = {
                enable: false,
                surfaceOffset: 0.08,
                minGroundDistance: 0.18,
                obstacleMargin: 0.12,
                raySamples: 20,
                approachTime: 0.12,
            };
        }
        this.conf.collision.enable = !!this.conf?.collision?.enable;
        this.conf.collision.surfaceOffset = Math.max(0.001, Number(this.conf?.collision?.surfaceOffset) || 0.08);
        this.conf.collision.minGroundDistance = Math.max(0.001, Number(this.conf?.collision?.minGroundDistance) || 0.18);
        this.conf.collision.obstacleMargin = Math.max(0, Number(this.conf?.collision?.obstacleMargin) || 0.12);
        this.conf.collision.raySamples = Math.max(2, Math.round(Number(this.conf?.collision?.raySamples) || 20));
        this.conf.collision.approachTime = Math.max(0.001, Number(this.conf?.collision?.approachTime) || 0.12);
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

    private _syncDebugPreview(
        focus: Vector3,
        show: boolean,
        cameraPosCurrent: Vector3 | null = null,
        cameraPosOrbit: Vector3 | null = null,
    ) {
        this._debugGroup.visible = show;
        if (!show) return;

        const cameraPos = (cameraPosCurrent ?? this.posPhys ?? this.pos ?? this._calcOrbitCameraPos(focus)).clone();
        const orbitPos = (cameraPosOrbit ?? this._calcOrbitCameraPos(focus)).clone();
        this._clearDebugGroup();
        this._debugGroup.add(this._debugFactory.makeLine(focus, cameraPos, "#55ff44", 0.01));
        this._debugGroup.add(this._debugFactory.makeSphere(focus, 0.015, "#3afc78"));
        this._debugGroup.add(this._debugFactory.makeSphere(cameraPos, 0.02, "#b744ff"));
        if (orbitPos.distanceToSquared(cameraPos) > 0.000001) {
            this._debugGroup.add(this._debugFactory.makeLine(cameraPos, orbitPos, "#ffd047", 0.006));
            this._debugGroup.add(this._debugFactory.makeSphere(orbitPos, 0.014, "#ffd047"));
        }
    }

    private _isDebugVisible(rootVisible = this._rootDebugVisible) {
        return !!rootVisible && !!this._cameraFolder?.expanded;
    }

    private _clearDebugGroup() {
        while (this._debugGroup.children.length) {
            const child = this._debugGroup.children[this._debugGroup.children.length - 1];
            this._debugGroup.remove(child);
            this._disposeDebugObject(child);
        }
    }

    private _disposeDebugObject(obj: Object3D | null) {
        if (!obj) return;

        obj.traverse((it: Object3D) => {
            //@ts-ignore
            it.geometry?.dispose?.();

            //@ts-ignore
            const mat = it.material;
            if (!mat) return;

            if (Array.isArray(mat)) {
                mat.forEach((material) => material?.dispose?.());
                return;
            }

            mat.dispose?.();
        });

        obj.clear();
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

    private _getGroundMinY(mesh: MorphMesh, cameraPos: Vector3) {
        const minGroundDistance = Math.max(
            0.001,
            Number(this.conf.collision.minGroundDistance) || 0.18,
        );
        return mesh.sampleHeight(cameraPos) + minGroundDistance;
    }

    private _getOcclusionMinY(mesh: MorphMesh, focus: Vector3, cameraPos: Vector3) {
        if (cameraPos.distanceToSquared(focus) <= 0.000001) {
            return focus.y;
        }

        const surfaceOffset = Math.max(0.001, Number(this.conf.collision.surfaceOffset) || 0.08);
        const obstacleMargin = Math.max(0, Number(this.conf.collision.obstacleMargin) || 0.12);
        const raySamples = Math.max(2, Math.round(Number(this.conf.collision.raySamples) || 20));
        let occlusionMinY = focus.y;

        for (let i = 1; i < raySamples; i++) {
            const t = i / raySamples;
            this._tmpCollisionPoint.lerpVectors(focus, cameraPos, t);

            const surfaceY = mesh.sampleHeight(this._tmpCollisionPoint) + surfaceOffset + obstacleMargin;
            const requiredEndY = focus.y + (surfaceY - focus.y) / Math.max(t, 0.0001);
            if (requiredEndY > occlusionMinY) {
                occlusionMinY = requiredEndY;
            }
        }

        return occlusionMinY;
    }

    private _updateLiftTween(currentY: number, targetY: number, delta: number) {
        if (targetY <= currentY + 0.00001) {
            this._resetLiftTween();
            return currentY;
        }

        const needRestart =
            !this._liftTween.active ||
            targetY > this._liftTween.toY + 0.00001 ||
            currentY < this._liftTween.fromY - 0.00001;

        if (needRestart) {
            this._liftTween.active = true;
            this._liftTween.fromY = currentY;
            this._liftTween.toY = targetY;
            this._liftTween.elapsed = 0;
        }

        const duration = Math.max(0.001, Number(this.conf.collision.approachTime) || 0.12);
        this._liftTween.elapsed = Math.min(duration, this._liftTween.elapsed + delta);
        const t = easeInOutSine(this._liftTween.elapsed / duration);
        const y = this._liftTween.fromY + (this._liftTween.toY - this._liftTween.fromY) * t;

        if (this._liftTween.elapsed >= duration - 0.000001) {
            this._liftTween.active = false;
        }

        return y;
    }

    private _resetLiftTween() {
        this._liftTween.active = false;
        this._liftTween.elapsed = 0;
    }

    private _saveConfig() {
        options.Set("confCamera", this.conf);
    }

    private _getFollowT(delta: number) {
        return easeInOutSine(Math.min(1, delta * this.confConst.followSpeed));
    }
}
