import {
    Camera,
    DoubleSide,
    Group,
    MathUtils,
    Mesh,
    MeshBasicMaterial,
    Object3D,
    PerspectiveCamera,
    Quaternion,
    SphereGeometry,
    Vector3,
} from "three";

import {
    HeroCameraConfig,
    type HeroCameraDebugChannelId,
} from "./HeroCameraConfig";
import { HeroCameraCollisionDebugSample } from "./HeroCameraCollision";
import { HERO_CAMERA_DEBUG_COLORS } from "./HeroCameraDebugColors";
import type { HeroCameraResolvedActorVolume } from "./HeroCameraActorExclusion";
import { computeDebugScreenScale } from "../../../../base/debug/DebugScreenScale";

const COLORS = HERO_CAMERA_DEBUG_COLORS;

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
    rayPullCamera: Vector3 | null;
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
    riderVolume: {
        forward: number;
        back: number;
        side: number;
        up: number;
        down: number;
        hardScale: number;
    } | null;
    riderMode: number;
    riderInside: boolean;
    heroYaw: number;
    actorVolume: HeroCameraResolvedActorVolume | null;
    springRig: {
        focusTarget: Vector3;
        focusPoint: Vector3;
        focusRadius: number;
        operatorTarget: Vector3;
        operatorPoint: Vector3;
        operatorRadius: number;
    } | null;
};

type HeroCameraDebugRendererSyncArgs = {
    show: boolean;
    preview: boolean;
    conf: HeroCameraConfig;
    collisionDebugVisible: boolean;
    radiusMin: number;
    radiusMax: number;
    motionVectorDrawScale: number;
    lineScale: number;
    pointScale: number;
    lastScenePerspective: PerspectiveCamera | null;
};

export class HeroCameraDebugRenderer {
    readonly group = new Group();
    readonly previewCamera = new PerspectiveCamera(50, 1, 0.01, 200);

    private readonly _debugForward = new Vector3();
    private readonly _debugRight = new Vector3();
    private readonly _debugUp = new Vector3();
    private readonly _poolOrigin = new Vector3();
    private readonly _poolUnitY = new Vector3(0, 1, 0);
    private readonly _poolLineDirection = new Vector3();
    private readonly _poolLineMid = new Vector3();
    private readonly _actorAxisX = new Vector3();
    private readonly _actorAxisY = new Vector3();
    private readonly _actorAxisZ = new Vector3();
    private readonly _observerPosition = new Vector3();
    private readonly _linePool: Object3D[] = [];
    private readonly _spherePool: Object3D[] = [];
    private readonly _shellPool: Mesh[] = [];
    private readonly _debugFactory: HeroCameraDebugFactory;
    private _lineCursor = 0;
    private _sphereCursor = 0;
    private _shellCursor = 0;
    private _lineScale = 1;
    private _pointScale = 1;

    constructor(private readonly _sourceDebugFactory: HeroCameraDebugFactory) {
        // Existing draw code keeps the small factory interface, while these
        // adapters reuse world-debug objects instead of allocating geometry and
        // materials every frame.
        this._debugFactory = {
            makeLine: (from, to, color, radius = 0.01) => this._takeLine(from, to, color, radius),
            makeSphere: (pos, radius, color) => this._takeSphere(pos, radius, color),
        };
    }

    setVisible(show: boolean) {
        this.group.visible = show;
        if (!show) {
            this._hideFrameObjects();
        }
    }

    dispose() {
        this._disposePools();
        this.group.removeFromParent();
    }

    sync(state: HeroCameraDebugState, {
        show,
        preview,
        conf,
        collisionDebugVisible,
        radiusMin,
        radiusMax,
        motionVectorDrawScale,
        lineScale,
        pointScale,
        lastScenePerspective,
    }: HeroCameraDebugRendererSyncArgs) {
        this.group.visible = show;
        const focus = state.focus;
        const rawFocus = state.rawFocus;
        const visualFocus = state.visualFocus;
        const lookAtFocus = state.lookAtFocus;
        const cameraPos = state.finalCamera;
        const camera0 = state.camera0;
        const camera1 = state.camera1;
        const rayLiftCamera = state.rayLiftCamera;
        const rayPullCamera = state.rayPullCamera;
        const rayRawCamera = state.rayRawCamera;
        const camera2 = state.camera2;
        const baseDesired = state.baseDesired;
        const collisionOrbit = state.collisionOrbit;
        const orbitFollow = state.orbitFollow;
        const showCamera = conf.debug.camera === true;
        const showFollow = conf.debug.follow === true;
        const showFocus = !conf.spring_rig.enable && conf.debug.focus === true;
        const showCollision = collisionDebugVisible;
        const showFinal = showCamera || showFollow || showFocus || showCollision;
        state.sceneCamera.getWorldPosition(this._observerPosition);
        const observerDistance = this._observerPosition.distanceTo(focus);
        const screenScale = computeDebugScreenScale(
            state.sceneCamera,
            observerDistance,
        );
        this._lineScale = Math.max(0.05, Number(lineScale) || 1) * screenScale;
        this._pointScale = Math.max(0.05, Number(pointScale) || 1) * screenScale;

        if (preview || (show && showFinal)) {
            this._syncPreviewCamera(state, lastScenePerspective);
        }
        if (!show) {
            this._hideFrameObjects();
            return;
        }

        this._beginFrame();

        if (state.springRig) {
            if (conf.spring_rig.focus.debug === true) {
                if (this._channel(conf, "focus_spring_volume")) {
                    this.group.add(this._makeRadiusShell(
                        state.springRig.focusTarget,
                        state.springRig.focusRadius,
                        COLORS.springRig.focusVolume,
                        0.12,
                    ));
                }
                if (this._channel(conf, "focus_spring_target")) {
                    this.group.add(this._debugFactory.makeSphere(
                        state.springRig.focusTarget,
                        0.011,
                        COLORS.springRig.focusTarget,
                    ));
                }
                if (this._channel(conf, "focus_spring_point")) {
                    this.group.add(this._debugFactory.makeSphere(
                        state.springRig.focusPoint,
                        0.015,
                        COLORS.springRig.focusPoint,
                    ));
                }
                if (this._channel(conf, "focus_spring_link")) {
                    this.group.add(this._debugFactory.makeLine(
                        state.springRig.focusTarget,
                        state.springRig.focusPoint,
                        COLORS.springRig.focusLink,
                        0.003,
                    ));
                }
            }
            if (conf.spring_rig.operator.debug === true) {
                if (this._channel(conf, "operator_spring_volume")) {
                    this.group.add(this._makeRadiusShell(
                        state.springRig.operatorTarget,
                        state.springRig.operatorRadius,
                        COLORS.springRig.operatorVolume,
                        0.1,
                    ));
                }
                if (this._channel(conf, "operator_spring_target")) {
                    this.group.add(this._debugFactory.makeSphere(
                        state.springRig.operatorTarget,
                        0.012,
                        COLORS.springRig.operatorTarget,
                    ));
                }
                if (this._channel(conf, "operator_spring_point")) {
                    this.group.add(this._debugFactory.makeSphere(
                        state.springRig.operatorPoint,
                        0.018,
                        COLORS.springRig.operatorPoint,
                    ));
                }
                if (this._channel(conf, "operator_spring_link")) {
                    this.group.add(this._debugFactory.makeLine(
                        state.springRig.operatorTarget,
                        state.springRig.operatorPoint,
                        COLORS.springRig.operatorLink,
                        0.004,
                    ));
                }
            }
        }

        if (showFocus) {
            if (this._channel(conf, "focus_raw")) {
                this.group.add(this._debugFactory.makeSphere(rawFocus, 0.013, COLORS.focus.raw));
            }
            if (this._channel(conf, "focus_visual")) {
                this.group.add(this._debugFactory.makeSphere(visualFocus, 0.017, COLORS.focus.visual));
                this.group.add(this._debugFactory.makeLine(rawFocus, visualFocus, COLORS.focus.visual, 0.0035));
            }
            if (this._channel(conf, "focus_look")) {
                this.group.add(this._debugFactory.makeSphere(lookAtFocus, 0.014, COLORS.focus.lookAt));
                this.group.add(this._debugFactory.makeLine(visualFocus, lookAtFocus, COLORS.focus.lookAt, 0.0035));
            }
            if (motionVectorDrawScale > 0) {
                if (this._channel(conf, "focus_self")) this._drawDebugVector(rawFocus, state.motionSelf, COLORS.focus.motionSelf, motionVectorDrawScale, 0.0035);
                if (this._channel(conf, "focus_world")) this._drawDebugVector(rawFocus, state.motionWorld, COLORS.focus.motionWorld, motionVectorDrawScale, 0.0035);
                if (this._channel(conf, "focus_total")) this._drawDebugVector(rawFocus, state.motionTotal, COLORS.focus.motionTotal, motionVectorDrawScale, 0.004);
            }
        }
        if (showFinal) {
            if (this._channel(conf, "camera_final")) {
                this.group.add(this._debugFactory.makeSphere(cameraPos, 0.02, COLORS.camera.final));
            }
            if (this._channel(conf, "camera_view_arm")) {
                this.group.add(this._debugFactory.makeLine(lookAtFocus, cameraPos, COLORS.camera.viewArm, 0.01));
            }
        }

        // Rider Frame: raw socket → anchor (gap/escape), comfort volume и
        // локальные оси птицы. Цвет anchor кодирует режим: зелёный frozen,
        // жёлтый controlled, голубой external (текст фабрика не умеет).
        if (conf.rider_anchor.debug === true && state.riderAnchor && state.riderVolume) {
            this._drawRiderAnchor(state, rawFocus, conf);
        }

        if (showFollow) {
            if (this._channel(conf, "spring_desired")) {
                this.group.add(this._debugFactory.makeSphere(camera0, 0.014, COLORS.camera.desired));
                this.group.add(this._debugFactory.makeLine(focus, camera0, COLORS.camera.desired, 0.006));
            }
        }
        if (showFollow || showCollision) {
            this._drawRadiusBounds(focus, camera0, radiusMin, radiusMax, conf);
        }
        if (
            conf.collision.actor_exclusion.debug === true
            && this._channel(conf, "actor_exclusion")
            && state.actorVolume
        ) {
            const volume = state.actorVolume;
            this.group.add(this._makeRadiusShell(
                volume.center,
                volume.radius.x,
                COLORS.springArm.actorExclusion,
                0.32,
                volume.radius.y,
                volume.radius.z,
                volume.quaternion,
            ));
            if (volume.hasBoneEndpoints) {
                this.group.add(this._debugFactory.makeSphere(
                    volume.startPoint,
                    0.014,
                    COLORS.socket.boneOrigin,
                ));
                this.group.add(this._debugFactory.makeSphere(
                    volume.endPoint,
                    0.014,
                    COLORS.socket.point,
                ));
                this.group.add(this._debugFactory.makeLine(
                    volume.startPoint,
                    volume.endPoint,
                    COLORS.socket.offsetLink,
                    0.003,
                ));
            }
            const axisScale = Math.max(volume.radius.x, volume.radius.y, volume.radius.z) * 1.15;
            this._actorAxisX.set(axisScale, 0, 0).applyQuaternion(volume.quaternion).add(volume.center);
            this._actorAxisY.set(0, axisScale, 0).applyQuaternion(volume.quaternion).add(volume.center);
            this._actorAxisZ.set(0, 0, axisScale).applyQuaternion(volume.quaternion).add(volume.center);
            this.group.add(this._debugFactory.makeLine(volume.center, this._actorAxisX, COLORS.frustum.right, 0.0025));
            this.group.add(this._debugFactory.makeLine(volume.center, this._actorAxisY, COLORS.frustum.up, 0.0025));
            this.group.add(this._debugFactory.makeLine(volume.center, this._actorAxisZ, COLORS.frustum.forward, 0.0025));
        }

        if (showCollision) {
            if (!showFollow && this._channel(conf, "collision_desired")) {
                this.group.add(this._debugFactory.makeSphere(camera0, 0.012, COLORS.camera.desired));
                this.group.add(this._debugFactory.makeLine(focus, camera0, COLORS.camera.desired, 0.0045));
            }
            if (this._channel(conf, "collision_resolved")) {
                this.group.add(this._debugFactory.makeSphere(camera1, 0.013, COLORS.camera.resolved));
                this.group.add(this._debugFactory.makeLine(camera0, camera1, COLORS.camera.resolved, 0.0045));
            }
            if (rayLiftCamera && this._channel(conf, "collision_lift")) {
                this.group.add(this._debugFactory.makeSphere(rayLiftCamera, 0.0115, COLORS.camera.lifted));
                this.group.add(this._debugFactory.makeLine(camera1, rayLiftCamera, COLORS.camera.lifted, 0.0035));
            }
            if (rayPullCamera && this._channel(conf, "collision_pull")) {
                this.group.add(this._debugFactory.makeSphere(rayPullCamera, 0.0115, COLORS.camera.pulled));
                this.group.add(this._debugFactory.makeLine(camera1, rayPullCamera, COLORS.camera.pulled, 0.0035));
            }
            if (
                this._channel(conf, "collision_ray")
                && (rayRawCamera.distanceToSquared(camera1) > 0.000001 || state.hasRayCollision)
            ) {
                this.group.add(this._debugFactory.makeSphere(rayRawCamera, 0.012, COLORS.camera.rayRaw));
                this.group.add(this._debugFactory.makeLine(camera1, rayRawCamera, COLORS.camera.rayRaw, 0.004));
            }
            if (this._channel(conf, "collision_safe")) {
                this.group.add(this._debugFactory.makeSphere(camera2, 0.014, COLORS.camera.safe));
                this.group.add(this._debugFactory.makeLine(rayRawCamera, camera2, COLORS.camera.safe, 0.004));
            }
        }

        if (
            showCollision
            && this._channel(conf, "collision_constrained")
            && collisionOrbit.distanceToSquared(baseDesired) > 0.000001
        ) {
            this.group.add(this._debugFactory.makeSphere(collisionOrbit, 0.0105, COLORS.camera.constrained));
            this.group.add(this._debugFactory.makeLine(baseDesired, collisionOrbit, COLORS.camera.constrained, 0.0035));
        }

        if ((showFollow || showCollision) && orbitFollow.distanceToSquared(collisionOrbit) > 0.000001) {
            this.group.add(this._debugFactory.makeSphere(orbitFollow, 0.012, COLORS.camera.resolved));
            this.group.add(this._debugFactory.makeLine(orbitFollow, collisionOrbit, COLORS.camera.resolved, 0.004));
        }

        if (showFinal) {
            const viewDir = lookAtFocus.clone().sub(cameraPos);
            const viewLen = Math.max(0.2, viewDir.length() * 0.25);
            if (viewDir.lengthSq() > 0.000001) {
                this.previewCamera.getWorldDirection(this._debugForward).normalize();
                this._debugRight.setFromMatrixColumn(this.previewCamera.matrixWorld, 0).normalize();
                this._debugUp.setFromMatrixColumn(this.previewCamera.matrixWorld, 1).normalize();

                this._drawDebugFrustum(cameraPos, lookAtFocus, conf.radius, conf);

                if (this._channel(conf, "camera_axis_forward")) {
                    this.group.add(this._debugFactory.makeLine(cameraPos, cameraPos.clone().add(this._debugForward.clone().multiplyScalar(viewLen)), COLORS.frustum.forward, 0.006));
                }
                if (this._channel(conf, "camera_axis_right")) {
                    this.group.add(this._debugFactory.makeLine(cameraPos, cameraPos.clone().add(this._debugRight.clone().multiplyScalar(viewLen * 0.5)), COLORS.frustum.right, 0.004));
                }
                if (this._channel(conf, "camera_axis_up")) {
                    this.group.add(this._debugFactory.makeLine(cameraPos, cameraPos.clone().add(this._debugUp.clone().multiplyScalar(viewLen * 0.5)), COLORS.frustum.up, 0.004));
                }
            }
        }

        if (!state.collisionEnabled || !showCollision) {
            return;
        }

        if (state.groundClampPoint && this._channel(conf, "collision_ground")) {
            this.group.add(this._debugFactory.makeSphere(state.groundClampPoint, 0.012, state.hasGroundClamp ? COLORS.collision.groundClamp : COLORS.collision.groundIdle));
            this.group.add(this._debugFactory.makeLine(orbitFollow, state.groundClampPoint, COLORS.collision.groundClamp, 0.0035));
        }

        state.samples.forEach((sample) => {
            const sampleChannel = sample.blocksRay ? "collision_ray_block" : "collision_ray_safe";
            if (!this._channel(conf, sampleChannel)) return;
            const color = sample.blocksRay ? COLORS.collision.rayBlocked : COLORS.collision.raySafe;
            const rayColor = sample.blocksRay ? COLORS.collision.rayPoint : COLORS.rider.insideGap;
            this.group.add(this._debugFactory.makeSphere(sample.rayPoint, sample.blocksRay ? 0.008 : 0.0055, rayColor));
            this.group.add(this._debugFactory.makeSphere(sample.groundPoint, sample.blocksRay ? 0.009 : 0.006, color));
            this.group.add(this._debugFactory.makeLine(sample.rayPoint, sample.groundPoint, color, sample.blocksRay ? 0.0028 : 0.0018));

            if (sample.blocksRay && this._channel(conf, "collision_required")) {
                this.group.add(this._debugFactory.makeSphere(sample.requiredCameraPoint, 0.0075, COLORS.collision.required));
                this.group.add(this._debugFactory.makeLine(sample.groundPoint, sample.requiredCameraPoint, COLORS.collision.required, 0.0018));
            }
        });
    }

    private _drawRiderAnchor(state: HeroCameraDebugState, rawFocus: Vector3, conf: HeroCameraConfig) {
        const anchor = state.riderAnchor;
        const volume = state.riderVolume;
        if (!anchor || !volume) return;

        const modeChannel: HeroCameraDebugChannelId = state.riderMode === 1
            ? "rider_controlled"
            : state.riderMode === 2
                ? "rider_external"
                : "rider_rest";
        const modeColor = state.riderMode === 1
            ? COLORS.rider.controlled
            : state.riderMode === 2
                ? COLORS.rider.external
                : COLORS.rider.rest;

        // raw socket + anchor + gap-вектор (escape = насколько вышли из зоны).
        if (this._channel(conf, "rider_socket")) {
            this.group.add(this._debugFactory.makeSphere(rawFocus, 0.012, COLORS.focus.raw));
        }
        if (this._channel(conf, modeChannel)) {
            this.group.add(this._debugFactory.makeSphere(anchor, 0.016, modeColor));
        }
        if (
            this._channel(conf, "rider_gap")
            && state.riderGap
            && state.riderGap.lengthSq() > 0.0000001
        ) {
            this.group.add(this._debugFactory.makeLine(anchor, rawFocus, state.riderInside ? COLORS.rider.insideGap : modeColor, 0.0032));
        }

        // Внешняя красная оболочка — Hard Zone, внутренняя цветная — Dead
        // Zone. Пространство между ними является Soft Zone.
        if (this._channel(conf, "rider_hard")) {
            this._drawRiderVolume(
                anchor,
                volume,
                Math.max(1.01, volume.hardScale),
                COLORS.rider.hard,
                0.0016,
                state.heroYaw,
            );
        }
        if (this._channel(conf, modeChannel)) {
            this._drawRiderVolume(anchor, volume, 1, modeColor, 0.0022, state.heroYaw);
        }

        // Локальные оси птицы (yaw позы): forward/right/up от raw socket.
        const yaw = state.heroYaw;
        const forward = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        const right = new Vector3(forward.z, 0, -forward.x);
        const axisLen = Math.max(0.1, Math.max(volume.forward, volume.back, volume.side) * 1.35);
        if (this._channel(conf, "rider_forward")) {
            this.group.add(this._debugFactory.makeLine(rawFocus, rawFocus.clone().add(forward.multiplyScalar(axisLen)), COLORS.rider.forward, 0.0035));
        }
        if (this._channel(conf, "rider_right")) {
            this.group.add(this._debugFactory.makeLine(rawFocus, rawFocus.clone().add(right.multiplyScalar(axisLen * 0.6)), COLORS.rider.right, 0.0028));
        }
        if (this._channel(conf, "rider_up")) {
            this.group.add(this._debugFactory.makeLine(rawFocus, rawFocus.clone().add(new Vector3(0, axisLen * 0.6, 0)), COLORS.rider.up, 0.0028));
        }
    }

    private _drawRiderVolume(
        anchor: Vector3,
        volume: NonNullable<HeroCameraDebugState["riderVolume"]>,
        scale: number,
        color: string,
        lineRadius: number,
        yaw: number,
    ) {
        const segments = 16;
        const forward = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        const right = new Vector3(forward.z, 0, -forward.x);
        const up = new Vector3(0, 1, 0);
        const frontCenter = anchor.clone().addScaledVector(forward, Math.max(0, volume.forward) * scale);
        const backCenter = anchor.clone().addScaledVector(forward, -Math.max(0, volume.back) * scale);
        const sideRadius = Math.max(0.001, volume.side * scale);
        const ringPoints: Vector3[][] = [];

        [backCenter, frontCenter].forEach((center) => {
            const points: Vector3[] = [];
            let prev: Vector3 | null = null;
            for (let i = 0; i <= segments; i++) {
                const a = (i / segments) * Math.PI * 2;
                const sin = Math.sin(a);
                const verticalRadius = sin >= 0
                    ? Math.max(0.001, volume.up * scale)
                    : Math.max(0.001, volume.down * scale);
                const point = center.clone()
                    .addScaledVector(right, Math.cos(a) * sideRadius)
                    .addScaledVector(up, sin * verticalRadius);
                points.push(point);
                if (prev) {
                    this.group.add(this._debugFactory.makeLine(prev, point, color, lineRadius));
                }
                prev = point;
            }
            ringPoints.push(points);
        });
        for (let i = 0; i < 4; i++) {
            const index = Math.round((i / 4) * segments);
            this.group.add(this._debugFactory.makeLine(ringPoints[0][index], ringPoints[1][index], color, lineRadius));
        }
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

    private _drawRadiusBounds(
        focus: Vector3,
        camera0: Vector3,
        radiusMin: number,
        radiusMax: number,
        conf: HeroCameraConfig,
    ) {
        const dir = camera0.clone().sub(focus);
        if (dir.lengthSq() <= 0.000001) {
            return;
        }

        dir.normalize();
        const minPoint = focus.clone().add(dir.clone().multiplyScalar(radiusMin));
        const maxPoint = focus.clone().add(dir.clone().multiplyScalar(radiusMax));

        if (this._channel(conf, "spring_radius_min")) {
            this.group.add(this._makeRadiusShell(focus, radiusMin, COLORS.springArm.minRadius, 0.055));
            this.group.add(this._debugFactory.makeSphere(minPoint, 0.009, COLORS.springArm.minPoint));
        }
        if (this._channel(conf, "spring_radius_max")) {
            this.group.add(this._makeRadiusShell(focus, radiusMax, COLORS.springArm.maxRadius, 0.035));
            this.group.add(this._debugFactory.makeSphere(maxPoint, 0.011, COLORS.springArm.maxRadius));
        }
        if (
            this._channel(conf, "spring_radius_min")
            || this._channel(conf, "spring_radius_max")
        ) {
            this.group.add(this._debugFactory.makeLine(minPoint, maxPoint, COLORS.springArm.maxRadius, 0.0022));
        }
    }

    private _syncPreviewCamera(state: HeroCameraDebugState, lastScenePerspective: PerspectiveCamera | null) {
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
        this.previewCamera.position.copy(state.finalCamera);
        this.previewCamera.up.set(0, 1, 0);
        this.previewCamera.lookAt(state.lookAtFocus);
        this.previewCamera.updateProjectionMatrix();
        this.previewCamera.updateMatrixWorld(true);
    }

    private _channel(conf: HeroCameraConfig, id: HeroCameraDebugChannelId) {
        return conf.debug.channels[id] !== false;
    }

    private _makeRadiusShell(
        focus: Vector3,
        radius: number,
        color: string,
        opacity: number,
        radiusY = radius,
        radiusZ = radius,
        quaternion: Quaternion | null = null,
    ) {
        let shell = this._shellPool[this._shellCursor++];
        if (!shell) {
            shell = new Mesh(
                new SphereGeometry(1, 32, 16),
                new MeshBasicMaterial({
                    color,
                    transparent: true,
                    opacity,
                    depthWrite: false,
                    depthTest: false,
                    wireframe: true,
                    side: DoubleSide,
                }),
            );
            this._shellPool.push(shell);
        }
        const material = shell.material as MeshBasicMaterial;
        material.color.set(color);
        material.opacity = opacity;
        shell.position.copy(focus);
        if (quaternion) shell.quaternion.copy(quaternion);
        else shell.quaternion.identity();
        shell.scale.set(
            Math.max(0.001, radius),
            Math.max(0.001, radiusY),
            Math.max(0.001, radiusZ),
        );
        shell.renderOrder = 1000;
        shell.visible = true;
        return shell;
    }

    private _beginFrame() {
        this._hideFrameObjects();
        this._lineCursor = 0;
        this._sphereCursor = 0;
        this._shellCursor = 0;
    }

    private _hideFrameObjects() {
        this._linePool.forEach((object) => {
            object.visible = false;
        });
        this._spherePool.forEach((object) => {
            object.visible = false;
        });
        this._shellPool.forEach((object) => {
            object.visible = false;
        });
    }

    private _takeLine(from: Vector3, to: Vector3, color: string, radius: number) {
        let line = this._linePool[this._lineCursor++];
        if (!line) {
            line = this._sourceDebugFactory.makeLine(
                this._poolOrigin,
                this._poolUnitY,
                color,
                1,
            );
            this._linePool.push(line);
        }

        const direction = this._poolLineDirection.copy(to).sub(from);
        const length = direction.length();
        line.visible = length > 0.000001;
        line.position.copy(this._poolLineMid.copy(from).add(to).multiplyScalar(0.5));
        const displayRadius = Math.max(0.0001, radius * this._lineScale);
        line.scale.set(displayRadius, Math.max(0.0001, length), displayRadius);
        if (length > 0.000001) {
            direction.multiplyScalar(1 / length);
            line.quaternion.setFromUnitVectors(this._poolUnitY, direction);
        }
        this._setObjectColor(line, color);
        return line;
    }

    private _takeSphere(pos: Vector3, radius: number, color: string) {
        let sphere = this._spherePool[this._sphereCursor++];
        if (!sphere) {
            sphere = this._sourceDebugFactory.makeSphere(this._poolOrigin, 1, color);
            this._spherePool.push(sphere);
        }
        sphere.position.copy(pos);
        sphere.scale.setScalar(Math.max(0.0001, radius * this._pointScale));
        sphere.visible = true;
        this._setObjectColor(sphere, color);
        return sphere;
    }

    private _setObjectColor(object: Object3D, color: string) {
        object.traverse((child: Object3D) => {
            const material = (child as Mesh).material as MeshBasicMaterial | MeshBasicMaterial[] | undefined;
            if (!material) return;
            const materials = Array.isArray(material) ? material : [material];
            materials.forEach((item) => item.color?.set(color));
        });
    }

    private _disposePools() {
        while (this.group.children.length) {
            const child = this.group.children[this.group.children.length - 1];
            this.group.remove(child);
            this._disposeDebugObject(child);
        }
        this._linePool.length = 0;
        this._spherePool.length = 0;
        this._shellPool.length = 0;
        this._lineCursor = 0;
        this._sphereCursor = 0;
        this._shellCursor = 0;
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

    private _drawDebugFrustum(
        cameraPos: Vector3,
        focus: Vector3,
        confRadius: number,
        conf: HeroCameraConfig,
    ) {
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

        if (this._channel(conf, "camera_frustum_near")) {
            this.group.add(this._debugFactory.makeLine(near.lt, near.rt, COLORS.frustum.near, 0.0028));
            this.group.add(this._debugFactory.makeLine(near.rt, near.rb, COLORS.frustum.near, 0.0028));
            this.group.add(this._debugFactory.makeLine(near.rb, near.lb, COLORS.frustum.near, 0.0028));
            this.group.add(this._debugFactory.makeLine(near.lb, near.lt, COLORS.frustum.near, 0.0028));
        }

        if (this._channel(conf, "camera_frustum_far")) {
            this.group.add(this._debugFactory.makeLine(far.lt, far.rt, COLORS.frustum.far, 0.0022));
            this.group.add(this._debugFactory.makeLine(far.rt, far.rb, COLORS.frustum.far, 0.0022));
            this.group.add(this._debugFactory.makeLine(far.rb, far.lb, COLORS.frustum.far, 0.0022));
            this.group.add(this._debugFactory.makeLine(far.lb, far.lt, COLORS.frustum.far, 0.0022));
            this.group.add(this._debugFactory.makeLine(cameraPos, far.lt, COLORS.frustum.edge, 0.0022));
            this.group.add(this._debugFactory.makeLine(cameraPos, far.rt, COLORS.frustum.edge, 0.0022));
            this.group.add(this._debugFactory.makeLine(cameraPos, far.rb, COLORS.frustum.edge, 0.0022));
            this.group.add(this._debugFactory.makeLine(cameraPos, far.lb, COLORS.frustum.edge, 0.0022));
        }
        if (
            this._channel(conf, "camera_frustum_near")
            || this._channel(conf, "camera_frustum_far")
        ) {
            this.group.add(this._debugFactory.makeLine(near.center, far.center, COLORS.frustum.center, 0.0024));
        }
    }
}
