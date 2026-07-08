import * as THREE from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils";

import { IntroTargetSet } from "./IntroCharacterTargetSampler";
import { clamp01 } from "./IntroLabConfig";

export type IntroRevealPoseOptions = {
    animations: THREE.AnimationClip[];
    clipName: string;
    poseTime01: number;
};

export class IntroModelReveal extends THREE.Group {
    private _inner: THREE.Group | null = null;
    private _modelRoot: THREE.Object3D | null = null;
    private _mixer: THREE.AnimationMixer | null = null;
    private _clonedMaterials: THREE.Material[] = [];
    private _animationWarning = "";

    get animationWarning() {
        return this._animationWarning;
    }

    setModel(source: THREE.Object3D, targetSet: IntroTargetSet, poseOptions: IntroRevealPoseOptions) {
        this.clearModel();
        this._animationWarning = "";

        let model: THREE.Object3D;
        try {
            model = cloneSkeleton(source);
        } catch (err) {
            console.warn("[IntroLab] SkeletonUtils.clone failed, fallback to plain clone", err);
            model = source.clone(true);
            this._animationWarning = "SkeletonUtils.clone failed; reveal uses plain clone";
        }

        this._applyAnimationPose(model, poseOptions);

        model.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!(mesh as any).isMesh || !mesh.material) return;
            mesh.frustumCulled = false;
            const src = mesh.material;
            if (Array.isArray(src)) {
                mesh.material = src.map((mat) => this._makeGhostMaterial(mat));
            } else {
                mesh.material = this._makeGhostMaterial(src);
            }
        });

        const inner = new THREE.Group();
        inner.matrixAutoUpdate = false;
        inner.matrix.copy(targetSet.pose.modelMatrix);
        inner.matrixWorldNeedsUpdate = true;
        inner.add(model);
        this.add(inner);
        this._inner = inner;
        this._modelRoot = model;
        this.visible = false;
    }

    setGhostOpacity(opacity: number) {
        const safe = Math.max(0, Math.min(1, Number(opacity) || 0));
        for (let i = 0; i < this._clonedMaterials.length; i++) {
            this._clonedMaterials[i].opacity = safe;
        }
        this.visible = this._inner != null && safe > 0.004;
    }

    clearModel() {
        if (this._mixer && this._modelRoot) {
            this._mixer.stopAllAction();
            this._mixer.uncacheRoot(this._modelRoot);
        }
        this._mixer = null;
        this._modelRoot = null;

        if (this._inner) {
            this.remove(this._inner);
            this._inner = null;
        }
        this._clonedMaterials.forEach((mat) => mat.dispose());
        this._clonedMaterials = [];
        this.visible = false;
    }

    dispose() {
        this.clearModel();
    }

    private _applyAnimationPose(model: THREE.Object3D, poseOptions: IntroRevealPoseOptions) {
        const clip = poseOptions.animations.find((item) => item.name === poseOptions.clipName) ?? null;
        if (!clip) {
            this._animationWarning = poseOptions.clipName
                ? `reveal clip not found: ${poseOptions.clipName}`
                : "reveal clip not selected";
            model.updateMatrixWorld(true);
            return;
        }

        this._mixer = new THREE.AnimationMixer(model);
        const action = this._mixer.clipAction(clip);
        action.enabled = true;
        action.reset();
        action.play();
        this._mixer.setTime(clip.duration * clamp01(poseOptions.poseTime01));
        model.updateMatrixWorld(true);
    }

    private _makeGhostMaterial(sourceMaterial: THREE.Material): THREE.Material {
        const ghost = sourceMaterial.clone();
        ghost.transparent = true;
        ghost.opacity = 0;
        ghost.depthWrite = false;
        this._clonedMaterials.push(ghost);
        return ghost;
    }
}
