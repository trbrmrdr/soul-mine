import * as THREE from "three";
import type { CorridorCameraPose } from "./CorridorCameraTypes";
import { CorridorCameraDirector } from "./CorridorCameraDirector";
import {
    CorridorCameraDirectorInput,
    CorridorCameraFrame,
    CorridorCameraPathBuffer,
    CorridorCameraPathBuild,
    CorridorCameraShotSnapshot,
} from "./CorridorCameraDirectorTypes";

const EPSILON = 1e-8;
const DEFAULT_PROFILE = {
    distance: 10,
    height: 2,
    lateral: 0,
    lookAhead: 4,
    fov: 55,
    damping: 5,
};

const FRUSTUM_NDC = [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
] as const;

/**
 * Виртуальная PerspectiveCamera только для preview/frustum. Она не добавляется
 * в scene и никогда не становится второй игровой или свободной камерой.
 */
export class CorridorCameraPreview {
    readonly camera = new THREE.PerspectiveCamera(55, 1, 0.1, 20000);
    readonly frustumCorners = Array.from({ length: 8 }, () => new THREE.Vector3());

    applyPose(pose: CorridorCameraPose, aspect: number, near = 0.1, far = 20000) {
        this.camera.position.copy(pose.position);
        this.camera.up.copy(pose.up);
        if (this.camera.up.lengthSq() < EPSILON) this.camera.up.set(0, 1, 0);
        else this.camera.up.normalize();
        this.camera.fov = THREE.MathUtils.clamp(finite(pose.fov, 55), 10, 150);
        this.camera.aspect = Math.max(0.01, finite(aspect, 1));
        this.camera.near = Math.max(0.001, finite(near, 0.1));
        this.camera.far = Math.max(this.camera.near + 0.001, finite(far, 20000));
        this.camera.lookAt(pose.lookAt);
        this.camera.updateProjectionMatrix();
        this.camera.updateMatrixWorld(true);
        for (let index = 0; index < this.frustumCorners.length; index += 1) {
            const ndc = FRUSTUM_NDC[index];
            this.frustumCorners[index].set(ndc[0], ndc[1], ndc[2]).unproject(this.camera);
        }
        return this;
    }

    applySnapshot(snapshot: CorridorCameraShotSnapshot, aspect: number, near = 0.1, far = 20000) {
        return this.applyPose(snapshot.final, aspect, near, far);
    }
}

/**
 * Детерминированно семплирует raw/safety/final rail тем же Director/Evaluator,
 * что используется в runtime. Preview не имеет отдельной camera math.
 */
export class CorridorCameraPathSampler {
    readonly director: CorridorCameraDirector;

    private readonly _frame: CorridorCameraFrame = {
        position: new THREE.Vector3(),
        tangent: new THREE.Vector3(0, 0, 1),
        up: new THREE.Vector3(0, 1, 0),
        right: new THREE.Vector3(1, 0, 0),
    };
    private readonly _input: CorridorCameraDirectorInput = {
        mode: "transfer",
        frame: this._frame,
        profile: DEFAULT_PROFILE,
        aspect: 1,
        framingWeight: 0.68,
    };

    constructor(director = new CorridorCameraDirector()) {
        this.director = director;
    }

    sample(build: CorridorCameraPathBuild, target: CorridorCameraPathBuffer) {
        const count = Math.min(
            target.capacity,
            Math.max(2, Math.floor(finite(build.sampleCount, target.capacity))),
        );
        const duration = Math.max(0.001, finite(build.duration, 1));
        const fixedStep = THREE.MathUtils.clamp(finite(build.fixedStep, 1 / 120), 1 / 1000, 0.1);
        const segmentDuration = duration / (count - 1);
        this.director.resetDynamics();
        target.count = count;

        this._prepareInput(build, 0);
        this._input.snap = true;
        this.director.update(this._input, 0);
        this._input.snap = false;
        this._writeSample(target, 0, this.director.snapshot);

        for (let index = 1; index < count; index += 1) {
            const fromProgress = (index - 1) / (count - 1);
            const toProgress = index / (count - 1);
            let elapsed = 0;
            while (elapsed < segmentDuration - 1e-9) {
                const step = Math.min(fixedStep, segmentDuration - elapsed);
                elapsed += step;
                const local = elapsed / segmentDuration;
                const progress = THREE.MathUtils.lerp(fromProgress, toProgress, local);
                this._prepareInput(build, progress);
                this.director.update(this._input, step);
            }
            this._writeSample(target, index, this.director.snapshot);
        }
        return target;
    }

    private _prepareInput(build: CorridorCameraPathBuild, progress: number) {
        build.route.getPoint(progress, this._frame.position);
        build.route.getTangent(progress, this._frame.tangent);
        if (this._frame.tangent.lengthSq() < EPSILON) this._frame.tangent.set(0, 0, 1);
        else this._frame.tangent.normalize();
        build.route.getUp(progress, this._frame.up);
        this._frame.up.addScaledVector(this._frame.tangent, -this._frame.up.dot(this._frame.tangent));
        if (this._frame.up.lengthSq() < EPSILON) this._frame.up.set(0, 1, 0);
        this._frame.up.normalize();
        (this._frame.right as THREE.Vector3).crossVectors(this._frame.up, this._frame.tangent);
        if ((this._frame.right as THREE.Vector3).lengthSq() < EPSILON) {
            (this._frame.right as THREE.Vector3).set(1, 0, 0);
        } else {
            (this._frame.right as THREE.Vector3).normalize();
        }
        this._frame.up.crossVectors(this._frame.tangent, this._frame.right as THREE.Vector3).normalize();

        this._input.mode = build.modeAt ? build.modeAt(progress) : build.mode;
        this._input.profile = build.profileAt ? build.profileAt(progress) : build.profile;
        this._input.aspect = build.aspect;
        this._input.sourcePlanet = build.sourcePlanet;
        this._input.targetPlanet = build.targetPlanet;
        this._input.safety = build.safety;
        this._input.transitionDuration = build.transitionDuration;
        this._input.framingWeight = build.framingWeightAt
            ? build.framingWeightAt(progress)
            : build.framingWeight;
    }

    private _writeSample(
        target: CorridorCameraPathBuffer,
        index: number,
        snapshot: CorridorCameraShotSnapshot,
    ) {
        writeVector(target.rawPositions, index, snapshot.raw.position);
        writeVector(target.safetyPositions, index, snapshot.safety.position);
        writeVector(target.finalPositions, index, snapshot.final.position);
        writeVector(target.focusPositions, index, snapshot.final.lookAt);
        writeVector(target.finalUps, index, snapshot.final.up);
        target.finalFovs[index] = snapshot.final.fov;
    }
}

function writeVector(target: Float32Array, index: number, source: THREE.Vector3) {
    const offset = index * 3;
    target[offset] = source.x;
    target[offset + 1] = source.y;
    target[offset + 2] = source.z;
}

function finite(value: unknown, fallback: number) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}
