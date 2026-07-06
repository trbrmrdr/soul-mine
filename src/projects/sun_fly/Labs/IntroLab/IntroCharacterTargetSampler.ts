import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler";

// Набор статичных целей на поверхности персонажа в нормализованном intro-пространстве.
export type IntroTargetSet = {
    characterId: string;
    count: number;
    targets: Float32Array;
    box: THREE.Box3;
    boundsRadius: number;
    center: THREE.Vector3;
    scale: number;
    yaw: number;
};

export function hashStringToInt(str: string): number {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

// Детерминированный PRNG: одинаковый seed всегда дает одинаковую последовательность.
export function createSeededRandom(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

type SamplableMesh = THREE.Mesh & {
    geometry: THREE.BufferGeometry;
};

export class IntroCharacterTargetSampler {
    // Целевой габарит нормализованной модели в юнитах сцены лаборатории.
    readonly normalizedSize = 3.2;

    private readonly _tmpPos = new THREE.Vector3();

    sample(source: THREE.Object3D, characterId: string, count: number, yaw = 0): IntroTargetSet | null {
        const meshes: SamplableMesh[] = [];
        source.updateWorldMatrix(true, true);
        source.traverse((obj) => {
            const mesh = obj as SamplableMesh;
            if ((mesh as any).isMesh && mesh.geometry?.attributes?.position) {
                meshes.push(mesh);
            }
        });
        if (!meshes.length || count < 1) return null;

        // Общий bounding box модели в мировых координатах исходной сцены.
        const rawBox = new THREE.Box3();
        meshes.forEach((mesh) => {
            const pos = mesh.geometry.attributes.position;
            for (let i = 0; i < pos.count; i++) {
                this._tmpPos.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(mesh.matrixWorld);
                rawBox.expandByPoint(this._tmpPos);
            }
        });
        if (rawBox.isEmpty()) return null;

        const center = rawBox.getCenter(new THREE.Vector3());
        const size = rawBox.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 1e-5);
        const scale = this.normalizedSize / maxDim;

        const rng = createSeededRandom(hashStringToInt(characterId) ^ Math.imul(count, 2654435761));
        const targets = new Float32Array(count * 3);

        // Квота точек на mesh пропорциональна числу треугольников.
        const triCounts = meshes.map((mesh) => {
            const index = mesh.geometry.index;
            return Math.max(1, Math.floor((index ? index.count : mesh.geometry.attributes.position.count) / 3));
        });
        const triTotal = triCounts.reduce((acc, v) => acc + v, 0);

        const cosYaw = Math.cos(yaw);
        const sinYaw = Math.sin(yaw);
        let written = 0;
        const pushPoint = (p: THREE.Vector3) => {
            const x = (p.x - center.x) * scale;
            const y = (p.y - center.y) * scale;
            const z = (p.z - center.z) * scale;
            targets[written * 3] = cosYaw * x + sinYaw * z;
            targets[written * 3 + 1] = y;
            targets[written * 3 + 2] = -sinYaw * x + cosYaw * z;
            written++;
        };

        meshes.forEach((mesh, meshIndex) => {
            if (written >= count) return;
            const isLast = meshIndex === meshes.length - 1;
            const quota = isLast
                ? count - written
                : Math.min(count - written, Math.max(1, Math.round(count * triCounts[meshIndex] / triTotal)));
            if (quota < 1) return;

            let sampled = false;
            try {
                const sampler = new MeshSurfaceSampler(mesh);
                (sampler as any).setRandomGenerator?.(rng);
                sampler.build();
                for (let i = 0; i < quota; i++) {
                    sampler.sample(this._tmpPos);
                    this._tmpPos.applyMatrix4(mesh.matrixWorld);
                    pushPoint(this._tmpPos);
                }
                sampled = true;
            } catch (err) {
                console.warn(`[IntroLab] surface sampler failed for mesh "${mesh.name}", fallback to vertices`, err);
            }

            if (!sampled) {
                // Fallback: детерминированный выбор вершин bind-pose geometry.
                const pos = mesh.geometry.attributes.position;
                for (let i = 0; i < quota; i++) {
                    const idx = Math.min(pos.count - 1, Math.floor(rng() * pos.count));
                    this._tmpPos.fromBufferAttribute(pos as THREE.BufferAttribute, idx).applyMatrix4(mesh.matrixWorld);
                    pushPoint(this._tmpPos);
                }
            }
        });

        // Если из-за округления квот не добрали точки, дублируем уже готовые.
        while (written < count && written > 0) {
            const src = Math.floor(rng() * written) * 3;
            targets[written * 3] = targets[src];
            targets[written * 3 + 1] = targets[src + 1];
            targets[written * 3 + 2] = targets[src + 2];
            written++;
        }

        const box = new THREE.Box3();
        let boundsRadius = 0;
        for (let i = 0; i < count; i++) {
            this._tmpPos.set(targets[i * 3], targets[i * 3 + 1], targets[i * 3 + 2]);
            box.expandByPoint(this._tmpPos);
            boundsRadius = Math.max(boundsRadius, this._tmpPos.length());
        }

        return {
            characterId,
            count,
            targets,
            box,
            boundsRadius: Math.max(boundsRadius, 0.1),
            center,
            scale,
            yaw,
        };
    }
}
