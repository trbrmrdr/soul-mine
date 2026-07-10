import {
    Camera,
    DoubleSide,
    Group,
    MathUtils,
    Mesh,
    MeshBasicMaterial,
    Object3D,
    PerspectiveCamera,
    SphereGeometry,
    Vector3,
} from "three";

import { HeroCameraConfig } from "./HeroCameraConfig";
import { HeroCameraCollisionDebugSample } from "./HeroCameraCollision";

export type HeroCameraDebugFactory = {
    makeLine: (from: Vector3, to: Vector3, color: string, radius?: number) => Object3D;
    makeSphere: (pos: Vector3, radius: number, color: string) => Object3D;
};

export type HeroCameraDebugState = {
    rawFocus: Vector3;
    visualFocus: Vector3;
    lookAtFocus: Vector3;
    focus: Vector3;
    camera0: Vector3;
    camera1: Vector3;
    rayLiftCamera: Vector3 | null;
    rayRawCamera: Vector3;
    camera2: Vector3;
    baseDesired: Vector3;
    collisionOrbit: Vector3;
    orbitFollow: Vector3;
    finalCamera: Vector3;
    groundMinY: number | null;
    groundClampPoint: Vector3 | null;
    hasGroundClamp: boolean;
    hasRayCollision: boolean;
    collisionEnabled: boolean;
    samples: HeroCameraCollisionDebugSample[];
    sceneCamera: Camera;
    motionSelf: Vector3;
    motionWorld: Vector3;
    motionTotal: Vector3;
    // Rider Frame debug (null = не рисовать): ориентированный volume, gap и оси.
    riderAnchor: Vector3 | null;
    riderGap: Vector3 | null;
    riderVolume: { forward: number; back: number; side: number; up: number; down: number } | null;
    riderMode: number;
    riderInside: boolean;
    heroYaw: number;
};

type HeroCameraDebugRendererSyncArgs = {
    show: boolean;
    conf: HeroCameraConfig;
    collisionDebugVisible: boolean;
    radiusMin: number;
    radiusMax: number;
    motionVectorDrawScale: number;
    lastScenePerspective: PerspectiveCamera | null;
};

export class HeroCameraDebugRenderer {
    readonly group = new Group();
    readonly previewCamera = new PerspectiveCamera(50, 1, 0.01, 200);

    private readonly _debugForward = new Vector3();
    private readonly _debugRight = new Vector3();
    private readonly _debugUp = new Vector3();

    constructor(private readonly _debugFactory: HeroCameraDebugFactory) {}

    setVisible(show: boolean) {
        this.group.visible = show;
        if (!show) {
            this.clear();
        }
    }

    dispose() {
        this.clear();
        this.group.removeFromParent();
    }

    sync(state: HeroCameraDebugState, {
        show,
        conf,
        collisionDebugVisible,
        radiusMin,
        radiusMax,
        motionVectorDrawScale,
        lastScenePerspective,
    }: HeroCameraDebugRendererSyncArgs) {
        this.group.visible = show;
        if (!show) {
            this.clear();
            return;
        }

        const focus = state.focus;
        const rawFocus = state.rawFocus;
        const visualFocus = state.visualFocus;
        const lookAtFocus = state.lookAtFocus;
        const cameraPos = state.finalCamera;
        const camera0 = state.camera0;
        const camera1 = state.camera1;
        const rayLiftCamera = state.rayLiftCamera;
        const rayRawCamera = state.rayRawCamera;
        const camera2 = state.camera2;
        const baseDesired = state.baseDesired;
        const collisionOrbit = state.collisionOrbit;
        const orbitFollow = state.orbitFollow;
        const showCamera = conf.debug.camera === true;
        const showFollow = conf.debug.follow === true;
        const showFocus = conf.debug.focus === true;
        const showCollision = collisionDebugVisible;
        const showFinal = showCamera || showFollow || showFocus || showCollision;

        this.clear();

        this.group.add(this._debugFactory.makeSphere(focus, 0.016, "#3afc78"));
        if (showFocus) {
            this.group.add(this._debugFactory.makeSphere(rawFocus, 0.013, "#ff0059"));
            this.group.add(this._debugFactory.makeSphere(visualFocus, 0.017, "#3afc78"));
            this.group.add(this._debugFactory.makeSphere(lookAtFocus, 0.014, "#fff06a"));
            this.group.add(this._debugFactory.makeLine(rawFocus, visualFocus, "#3afc78", 0.0035));
            this.group.add(this._debugFactory.makeLine(visualFocus, lookAtFocus, "#fff06a", 0.0035));
            if (motionVectorDrawScale > 0) {
                this._drawDebugVector(rawFocus, state.motionSelf, "#30e3ff", motionVectorDrawScale, 0.0035);
                this._drawDebugVector(rawFocus, state.motionWorld, "#7dd3fc", motionVectorDrawScale, 0.0035);
                this._drawDebugVector(rawFocus, state.motionTotal, "#ffffff", motionVectorDrawScale, 0.004);
            }
        }
        if (showFinal) {
            this.group.add(this._debugFactory.makeSphere(cameraPos, 0.02, "#b744ff"));
            this.group.add(this._debugFactory.makeLine(lookAtFocus, cameraPos, "#55ff44", 0.01));
        }

        // Rider Frame: raw socket → anchor (gap/escape), comfort volume и
        // локальные оси птицы. Цвет anchor кодирует режим: зелёный frozen,
        // жёлтый controlled, голубой external (текст фабрика не умеет).
        if (conf.rider_anchor.debug === true && state.riderAnchor && state.riderVolume) {
            this._drawRiderAnchor(state, rawFocus);
        }

        if (showFollow) {
            this.group.add(this._debugFactory.makeSphere(camera0, 0.014, "#ffd047"));
            this.group.add(this._debugFactory.makeLine(focus, camera0, "#ffd047", 0.006));
            this._drawRadiusBounds(focus, camera0, radiusMin, radiusMax);
        }

        if (showCollision) {
            if (!showFollow) {
                this.group.add(this._debugFactory.makeSphere(camera0, 0.012, "#ffd047"));
                this.group.add(this._debugFactory.makeLine(focus, camera0, "#ffd047", 0.0045));
            }
            this.group.add(this._debugFactory.makeSphere(camera1, 0.013, "#ff9a2f"));
            this.group.add(this._debugFactory.makeLine(camera0, camera1, "#ff9a2f", 0.0045));
            if (rayLiftCamera) {
                this.group.add(this._debugFactory.makeSphere(rayLiftCamera, 0.0115, "#2df7a3"));
                this.group.add(this._debugFactory.makeLine(camera1, rayLiftCamera, "#2df7a3", 0.0035));
            }
            if (rayRawCamera.distanceToSquared(camera1) > 0.000001 || state.hasRayCollision) {
                this.group.add(this._debugFactory.makeSphere(rayRawCamera, 0.012, "#ffffff"));
                this.group.add(this._debugFactory.makeLine(camera1, rayRawCamera, "#ffffff", 0.004));
            }
            this.group.add(this._debugFactory.makeSphere(camera2, 0.014, "#7dd3fc"));
            this.group.add(this._debugFactory.makeLine(rayRawCamera, camera2, "#7dd3fc", 0.004));
        }

        if (showCollision && collisionOrbit.distanceToSquared(baseDesired) > 0.000001) {
            this.group.add(this._debugFactory.makeSphere(collisionOrbit, 0.0105, "#ff69d4"));
            this.group.add(this._debugFactory.makeLine(baseDesired, collisionOrbit, "#ff69d4", 0.0035));
        }

        if ((showFollow || showCollision) && orbitFollow.distanceToSquared(collisionOrbit) > 0.000001) {
            this.group.add(this._debugFactory.makeSphere(orbitFollow, 0.012, "#ff9a2f"));
            this.group.add(this._debugFactory.makeLine(orbitFollow, collisionOrbit, "#ff9a2f", 0.004));
        }

        if (showFinal) {
            const lensSource = state.sceneCamera instanceof PerspectiveCamera
                ? state.sceneCamera
                : lastScenePerspective;
            if (lensSource instanceof PerspectiveCamera) {
                this.previewCamera.fov = lensSource.fov;
                this.previewCamera.aspect = lensSource.aspect;
                this.previewCamera.near = lensSource.near;
                this.previewCamera.far = lensSource.far;
                this.previewCamera.zoom = lensSource.zoom;
            }
            this.previewCamera.position.copy(cameraPos);
            this.previewCamera.up.set(0, 1, 0);
            this.previewCamera.lookAt(lookAtFocus);
            this.previewCamera.updateProjectionMatrix();
            this.previewCamera.updateMatrixWorld(true);

            const viewDir = lookAtFocus.clone().sub(cameraPos);
            const viewLen = Math.max(0.2, viewDir.length() * 0.25);
            if (viewDir.lengthSq() > 0.000001) {
                this.previewCamera.getWorldDirection(this._debugForward).normalize();
                this._debugRight.setFromMatrixColumn(this.previewCamera.matrixWorld, 0).normalize();
                this._debugUp.setFromMatrixColumn(this.previewCamera.matrixWorld, 1).normalize();

                this._drawDebugFrustum(cameraPos, lookAtFocus, conf.radius);

                this.group.add(this._debugFactory.makeLine(cameraPos, cameraPos.clone().add(this._debugForward.clone().multiplyScalar(viewLen)), "#ff6bf2", 0.006));
                this.group.add(this._debugFactory.makeLine(cameraPos, cameraPos.clone().add(this._debugRight.clone().multiplyScalar(viewLen * 0.5)), "#30e3ff", 0.004));
                this.group.add(this._debugFactory.makeLine(cameraPos, cameraPos.clone().add(this._debugUp.clone().multiplyScalar(viewLen * 0.5)), "#3afc78", 0.004));
            }
        }

        if (!state.collisionEnabled || !showCollision) {
            return;
        }

        if (state.groundClampPoint) {
            this.group.add(this._debugFactory.makeSphere(state.groundClampPoint, 0.012, state.hasGroundClamp ? "#ff8a2b" : "#8c6b52"));
            this.group.add(this._debugFactory.makeLine(orbitFollow, state.groundClampPoint, "#ff8a2b", 0.0035));
        }

        state.samples.forEach((sample) => {
            const color = sample.blocksRay ? "#ff5c5c" : "#2ad4ff";
            const rayColor = sample.blocksRay ? "#ffffff" : "#8894aa";
            this.group.add(this._debugFactory.makeSphere(sample.rayPoint, sample.blocksRay ? 0.008 : 0.0055, rayColor));
            this.group.add(this._debugFactory.makeSphere(sample.groundPoint, sample.blocksRay ? 0.009 : 0.006, color));
            this.group.add(this._debugFactory.makeLine(sample.rayPoint, sample.groundPoint, color, sample.blocksRay ? 0.0028 : 0.0018));

            if (sample.blocksRay) {
                this.group.add(this._debugFactory.makeSphere(sample.requiredCameraPoint, 0.0075, "#ffb347"));
                this.group.add(this._debugFactory.makeLine(sample.groundPoint, sample.requiredCameraPoint, "#ffb347", 0.0018));
            }
        });
    }

    private _drawRiderAnchor(state: HeroCameraDebugState, rawFocus: Vector3) {
        const anchor = state.riderAnchor;
        const volume = state.riderVolume;
        if (!anchor || !volume) return;

        const modeColor = state.riderMode === 1
            ? "#ffd047" // controlled
            : state.riderMode === 2
                ? "#2ad4ff" // external
                : "#3afc78"; // rest/frozen

        // raw socket + anchor + gap-вектор (escape = насколько вышли из зоны).
        this.group.add(this._debugFactory.makeSphere(rawFocus, 0.012, "#ff0059"));
        this.group.add(this._debugFactory.makeSphere(anchor, 0.016, modeColor));
        if (state.riderGap && state.riderGap.lengthSq() > 0.0000001) {
            this.group.add(this._debugFactory.makeLine(anchor, rawFocus, state.riderInside ? "#8894aa" : modeColor, 0.0032));
        }

        // Comfort volume — труба вдоль forward птицы, а не мировой Y.
        const segments = 16;
        const yaw = state.heroYaw;
        const forward = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        const right = new Vector3(forward.z, 0, -forward.x);
        const up = new Vector3(0, 1, 0);
        const frontCenter = anchor.clone().addScaledVector(forward, Math.max(0, volume.forward));
        const backCenter = anchor.clone().addScaledVector(forward, -Math.max(0, volume.back));
        const sideRadius = Math.max(0.001, volume.side);
        const ringPoints: Vector3[][] = [];

        [backCenter, frontCenter].forEach((center) => {
            const points: Vector3[] = [];
            let prev: Vector3 | null = null;
            for (let i = 0; i <= segments; i++) {
                const a = (i / segments) * Math.PI * 2;
                const sin = Math.sin(a);
                const verticalRadius = sin >= 0 ? Math.max(0.001, volume.up) : Math.max(0.001, volume.down);
                const point = center.clone()
                    .addScaledVector(right, Math.cos(a) * sideRadius)
                    .addScaledVector(up, sin * verticalRadius);
                points.push(point);
                if (prev) {
                    this.group.add(this._debugFactory.makeLine(prev, point, modeColor, 0.0022));
                }
                prev = point;
            }
            ringPoints.push(points);
        });
        for (let i = 0; i < 4; i++) {
            const index = Math.round((i / 4) * segments);
            this.group.add(this._debugFactory.makeLine(ringPoints[0][index], ringPoints[1][index], modeColor, 0.0018));
        }

        // Локальные оси птицы (yaw позы): forward/right/up от raw socket.
        const axisLen = Math.max(0.1, Math.max(volume.forward, volume.back, volume.side) * 1.35);
        this.group.add(this._debugFactory.makeLine(rawFocus, rawFocus.clone().add(forward.multiplyScalar(axisLen)), "#ff6bf2", 0.0035));
        this.group.add(this._debugFactory.makeLine(rawFocus, rawFocus.clone().add(right.multiplyScalar(axisLen * 0.6)), "#30e3ff", 0.0028));
        this.group.add(this._debugFactory.makeLine(rawFocus, rawFocus.clone().add(new Vector3(0, axisLen * 0.6, 0)), "#3afc78", 0.0028));
    }

    private _drawDebugVector(origin: Vector3, vector: Vector3, color: string, scale: number, radius = 0.004) {
        if (scale <= 0 || vector.lengthSq() <= 0.0000001) {
            return;
        }

        const target = origin.clone().add(vector.clone().multiplyScalar(scale));
        if (target.distanceToSquared(origin) <= 0.0000001) {
            return;
        }

        this.group.add(this._debugFactory.makeLine(origin, target, color, radius));
        this.group.add(this._debugFactory.makeSphere(target, Math.max(0.008, radius * 1.8), color));
    }

    private _drawRadiusBounds(focus: Vector3, camera0: Vector3, radiusMin: number, radiusMax: number) {
        const dir = camera0.clone().sub(focus);
        if (dir.lengthSq() <= 0.000001) {
            return;
        }

        dir.normalize();
        const minPoint = focus.clone().add(dir.clone().multiplyScalar(radiusMin));
        const maxPoint = focus.clone().add(dir.clone().multiplyScalar(radiusMax));

        this.group.add(this._makeRadiusShell(focus, radiusMin, "#30e3ff", 0.055));
        this.group.add(this._makeRadiusShell(focus, radiusMax, "#ffd047", 0.035));
        this.group.add(this._debugFactory.makeSphere(minPoint, 0.009, "#8c6b52"));
        this.group.add(this._debugFactory.makeSphere(maxPoint, 0.011, "#ffd047"));
        this.group.add(this._debugFactory.makeLine(minPoint, maxPoint, "#ffd047", 0.0022));
    }

    private _makeRadiusShell(focus: Vector3, radius: number, color: string, opacity: number) {
        const shell = new Mesh(
            new SphereGeometry(Math.max(0.001, radius), 32, 16),
            new MeshBasicMaterial({
                color,
                transparent: true,
                opacity,
                depthWrite: false,
                side: DoubleSide,
            }),
        );
        shell.position.copy(focus);
        shell.renderOrder = -10;
        return shell;
    }

    private clear() {
        while (this.group.children.length) {
            const child = this.group.children[this.group.children.length - 1];
            this.group.remove(child);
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
            } else {
                mat.dispose?.();
            }
        });
    }

    private _drawDebugFrustum(cameraPos: Vector3, focus: Vector3, confRadius: number) {
        const aspect = Math.max(0.0001, this.previewCamera.aspect || 1);
        const effectiveFov = MathUtils.degToRad(
            typeof this.previewCamera.getEffectiveFOV === "function"
                ? this.previewCamera.getEffectiveFOV()
                : this.previewCamera.fov
        );
        const tanHalfFov = Math.tan(effectiveFov * 0.5);
        const focusDistance = Math.max(0.08, cameraPos.distanceTo(focus));
        const previewNear = Math.max(0.05, Math.min(0.18, focusDistance * 0.18));
        const previewFar = Math.max(
            previewNear + 0.18,
            Math.min(focusDistance, Math.max(confRadius * 0.9, 1.25))
        );

        const makeCorners = (distance: number) => {
            const halfHeight = tanHalfFov * distance;
            const halfWidth = halfHeight * aspect;
            const center = cameraPos.clone().add(this._debugForward.clone().multiplyScalar(distance));

            return {
                center,
                rt: center.clone().add(this._debugUp.clone().multiplyScalar(halfHeight)).add(this._debugRight.clone().multiplyScalar(halfWidth)),
                lt: center.clone().add(this._debugUp.clone().multiplyScalar(halfHeight)).add(this._debugRight.clone().multiplyScalar(-halfWidth)),
                rb: center.clone().add(this._debugUp.clone().multiplyScalar(-halfHeight)).add(this._debugRight.clone().multiplyScalar(halfWidth)),
                lb: center.clone().add(this._debugUp.clone().multiplyScalar(-halfHeight)).add(this._debugRight.clone().multiplyScalar(-halfWidth)),
            };
        };

        const near = makeCorners(previewNear);
        const far = makeCorners(previewFar);

        this.group.add(this._debugFactory.makeLine(near.lt, near.rt, "#7cf7ff", 0.0028));
        this.group.add(this._debugFactory.makeLine(near.rt, near.rb, "#7cf7ff", 0.0028));
        this.group.add(this._debugFactory.makeLine(near.rb, near.lb, "#7cf7ff", 0.0028));
        this.group.add(this._debugFactory.makeLine(near.lb, near.lt, "#7cf7ff", 0.0028));

        this.group.add(this._debugFactory.makeLine(far.lt, far.rt, "#3b7bff", 0.0022));
        this.group.add(this._debugFactory.makeLine(far.rt, far.rb, "#3b7bff", 0.0022));
        this.group.add(this._debugFactory.makeLine(far.rb, far.lb, "#3b7bff", 0.0022));
        this.group.add(this._debugFactory.makeLine(far.lb, far.lt, "#3b7bff", 0.0022));

        this.group.add(this._debugFactory.makeLine(cameraPos, far.lt, "#b0c7ff", 0.0022));
        this.group.add(this._debugFactory.makeLine(cameraPos, far.rt, "#b0c7ff", 0.0022));
        this.group.add(this._debugFactory.makeLine(cameraPos, far.rb, "#b0c7ff", 0.0022));
        this.group.add(this._debugFactory.makeLine(cameraPos, far.lb, "#b0c7ff", 0.0022));
        this.group.add(this._debugFactory.makeLine(near.center, far.center, "#4da9ff", 0.0024));
    }
}
