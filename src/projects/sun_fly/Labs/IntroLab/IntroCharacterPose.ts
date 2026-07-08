import * as THREE from "three";

export type IntroHeroMountConfig = {
    position: THREE.Vector3;
    rotation: THREE.Vector3;
    scale: number;
};

export type IntroCharacterPose = {
    mount: IntroHeroMountConfig;
    rootYaw: number;
    mountPosition: THREE.Vector3;
    mountRotation: THREE.Vector3;
    mountScale: number;
    heroMatrix: THREE.Matrix4;
    normalizationMatrix: THREE.Matrix4;
    modelMatrix: THREE.Matrix4;
    sourceBox: THREE.Box3;
    sourceCenter: THREE.Vector3;
    normalizedBox: THREE.Box3;
    normalizedScale: number;
    boundsRadius: number;
};

type SamplableMesh = THREE.Mesh & {
    geometry: THREE.BufferGeometry;
};

const PI_HALF = Math.PI * 0.5;

export function introVector3FromLike(value: any, fallback = new THREE.Vector3()) {
    const x = Number(value?.x);
    const y = Number(value?.y);
    const z = Number(value?.z);
    return new THREE.Vector3(
        Number.isFinite(x) ? x : fallback.x,
        Number.isFinite(y) ? y : fallback.y,
        Number.isFinite(z) ? z : fallback.z,
    );
}

export function normalizeIntroHeroMount(source: any): IntroHeroMountConfig {
    const mount = source?.mount ?? source ?? {};
    return {
        position: introVector3FromLike(mount.position ?? source?.position, new THREE.Vector3(0, 0.5, 0)),
        rotation: introVector3FromLike(mount.rotation ?? source?.rotation, new THREE.Vector3(0, PI_HALF, 0)),
        scale: Math.max(0.001, Number(mount.scale ?? source?.scale) || 4),
    };
}

export function cloneIntroHeroMount(source: IntroHeroMountConfig): IntroHeroMountConfig {
    return {
        position: source.position.clone(),
        rotation: source.rotation.clone(),
        scale: Math.max(0.001, Number(source.scale) || 1),
    };
}

export function collectIntroSamplableMeshes(source: THREE.Object3D): SamplableMesh[] {
    const meshes: SamplableMesh[] = [];
    source.updateWorldMatrix(true, true);
    source.traverse((obj) => {
        const mesh = obj as SamplableMesh;
        if ((mesh as any).isMesh && mesh.geometry?.attributes?.position) {
            meshes.push(mesh);
        }
    });
    return meshes;
}

export function makeIntroHeroMatrix(mount: IntroHeroMountConfig) {
    const yawMatrix = new THREE.Matrix4().makeRotationY(mount.rotation.y);
    const mountMatrix = new THREE.Matrix4().makeTranslation(
        mount.position.x,
        mount.position.y,
        mount.position.z,
    );
    const baseRotationMatrix = new THREE.Matrix4().makeRotationFromEuler(
        new THREE.Euler(mount.rotation.x, 0, mount.rotation.z, "XYZ"),
    );
    const scaleMatrix = new THREE.Matrix4().makeScale(mount.scale, mount.scale, mount.scale);
    const heroMatrix = new THREE.Matrix4();
    heroMatrix.multiplyMatrices(yawMatrix, mountMatrix);
    heroMatrix.multiply(baseRotationMatrix);
    heroMatrix.multiply(scaleMatrix);
    return heroMatrix;
}

export function makeIntroMeshPoseMatrix(pose: IntroCharacterPose, mesh: THREE.Object3D) {
    return new THREE.Matrix4().multiplyMatrices(pose.modelMatrix, mesh.matrixWorld);
}

export function readIntroMeshVertex(mesh: SamplableMesh, index: number, target: THREE.Vector3) {
    const position = mesh.geometry.attributes.position as THREE.BufferAttribute;
    target.fromBufferAttribute(position, index);
    if ((mesh as any).isSkinnedMesh && typeof (mesh as any).boneTransform === "function") {
        (mesh as any).boneTransform(index, target);
    }
    return target;
}

export function createIntroCharacterPose(
    source: THREE.Object3D,
    mountSource: IntroHeroMountConfig,
    normalizedSize: number,
    centerMode: "heroRoot" | "boundsCenter" = "heroRoot",
): IntroCharacterPose | null {
    const mount = cloneIntroHeroMount(mountSource);
    const meshes = collectIntroSamplableMeshes(source);
    if (!meshes.length) return null;

    const heroMatrix = makeIntroHeroMatrix(mount);
    const sourceBox = new THREE.Box3();
    const tmpPos = new THREE.Vector3();
    const tmpMatrix = new THREE.Matrix4();

    meshes.forEach((mesh) => {
        tmpMatrix.multiplyMatrices(heroMatrix, mesh.matrixWorld);
        const position = mesh.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < position.count; i++) {
            readIntroMeshVertex(mesh, i, tmpPos).applyMatrix4(tmpMatrix);
            sourceBox.expandByPoint(tmpPos);
        }
    });

    if (sourceBox.isEmpty()) return null;

    const sourceCenter = sourceBox.getCenter(new THREE.Vector3());
    const sourceSize = sourceBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(sourceSize.x, sourceSize.y, sourceSize.z, 1e-5);
    const normalizedScale = Math.max(0.001, normalizedSize) / maxDim;
    const normalizeTranslate = centerMode === "boundsCenter"
        ? new THREE.Matrix4().makeTranslation(-sourceCenter.x, -sourceCenter.y, -sourceCenter.z)
        : new THREE.Matrix4().identity();
    const normalizeScale = new THREE.Matrix4().makeScale(normalizedScale, normalizedScale, normalizedScale);
    const normalizationMatrix = new THREE.Matrix4().multiplyMatrices(normalizeScale, normalizeTranslate);
    const modelMatrix = new THREE.Matrix4().multiplyMatrices(normalizationMatrix, heroMatrix);
    const normalizedBox = sourceBox.clone().applyMatrix4(normalizationMatrix);

    let boundsRadius = 0;
    const min = normalizedBox.min;
    const max = normalizedBox.max;
    for (let ix = 0; ix <= 1; ix++) {
        for (let iy = 0; iy <= 1; iy++) {
            for (let iz = 0; iz <= 1; iz++) {
                tmpPos.set(ix ? max.x : min.x, iy ? max.y : min.y, iz ? max.z : min.z);
                boundsRadius = Math.max(boundsRadius, tmpPos.length());
            }
        }
    }

    return {
        mount,
        rootYaw: mount.rotation.y,
        mountPosition: mount.position.clone(),
        mountRotation: mount.rotation.clone(),
        mountScale: mount.scale,
        heroMatrix,
        normalizationMatrix,
        modelMatrix,
        sourceBox,
        sourceCenter,
        normalizedBox,
        normalizedScale,
        boundsRadius: Math.max(boundsRadius, 0.1),
    };
}
