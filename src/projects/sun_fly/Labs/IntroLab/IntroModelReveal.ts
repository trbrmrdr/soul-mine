import * as THREE from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils";

import { IntroTargetSet } from "./IntroCharacterTargetSampler";

// Ghost-превью персонажа: клон GLTF-сцены с клонированными материалами.
// Geometry и текстуры остаются shared с кэшем AssetLoader_sf и здесь не dispose-ятся.
export class IntroModelReveal extends THREE.Group {
    private _inner: THREE.Group | null = null;
    private _clonedMaterials: THREE.Material[] = [];

    setModel(source: THREE.Object3D, targetSet: IntroTargetSet) {
        this.clearModel();

        let model: THREE.Object3D;
        try {
            model = cloneSkeleton(source);
        } catch (err) {
            console.warn("[IntroLab] SkeletonUtils.clone failed, fallback to plain clone", err);
            model = source.clone(true);
        }

        model.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!(mesh as any).isMesh || !mesh.material) return;
            // Bind-pose скиннед-мешей может выходить за исходный bounding box.
            mesh.frustumCulled = false;
            const src = mesh.material;
            if (Array.isArray(src)) {
                mesh.material = src.map((mat) => this._makeGhostMaterial(mat));
            } else {
                mesh.material = this._makeGhostMaterial(src);
            }
        });

        // Тот же transform, что и у target-точек: Ry(yaw) * ((p - center) * scale).
        const inner = new THREE.Group();
        inner.add(model);
        inner.scale.setScalar(targetSet.scale);
        inner.position.copy(targetSet.center).multiplyScalar(-targetSet.scale);
        this.rotation.y = targetSet.yaw;
        this.add(inner);
        this._inner = inner;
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
        if (this._inner) {
            this.remove(this._inner);
            this._inner = null;
        }
        // Чистим только созданные клоны материалов; shared geometry/текстуры не трогаем.
        this._clonedMaterials.forEach((mat) => mat.dispose());
        this._clonedMaterials = [];
        this.visible = false;
    }

    dispose() {
        this.clearModel();
    }

    private _makeGhostMaterial(sourceMaterial: THREE.Material): THREE.Material {
        const ghost = sourceMaterial.clone();
        ghost.transparent = true;
        ghost.opacity = 0;
        // depthWrite выключаем только у ghost-клона, оригинал не трогаем.
        ghost.depthWrite = false;
        this._clonedMaterials.push(ghost);
        return ghost;
    }
}
