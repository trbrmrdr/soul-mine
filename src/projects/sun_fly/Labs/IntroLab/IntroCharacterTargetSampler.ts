import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler";

import {
    IntroCharacterPose,
    collectIntroSamplableMeshes,
    makeIntroMeshPoseMatrix,
    readIntroMeshVertex,
} from "./IntroCharacterPose";

export type IntroTargetSet = {
    characterId: string;
    count: number;
    targets: Float32Array;
    box: THREE.Box3;
    boundsRadius: number;
    pose: IntroCharacterPose;
    samplingWarning: string;
};

export function hashStringToInt(str: string): number {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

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
    readonly normalizedSize = 3.2;

    private readonly _tmpPos = new THREE.Vector3();
    private readonly _tmpMatrix = new THREE.Matrix4();

    sample(source: THREE.Object3D, characterId: string, count: number, pose: IntroCharacterPose): IntroTargetSet | null {
        const meshes = collectIntroSamplableMeshes(source);
        if (!meshes.length || count < 1) return null;

        const rng = createSeededRandom(hashStringToInt(characterId) ^ Math.imul(count, 2654435761));
        const targets = new Float32Array(count * 3);
        const warnings = new Set<string>();

        const triCounts = meshes.map((mesh) => {
            const index = mesh.geometry.index;
            return Math.max(1, Math.floor((index ? index.count : mesh.geometry.attributes.position.count) / 3));
        });
        const triTotal = triCounts.reduce((acc, v) => acc + v, 0);

        let written = 0;
        const pushPoint = (p: THREE.Vector3) => {
            targets[written * 3] = p.x;
            targets[written * 3 + 1] = p.y;
            targets[written * 3 + 2] = p.z;
            written++;
        };

        meshes.forEach((mesh, meshIndex) => {
            if (written >= count) return;
            const isLast = meshIndex === meshes.length - 1;
            const quota = isLast
                ? count - written
                : Math.min(count - written, Math.max(1, Math.round(count * triCounts[meshIndex] / triTotal)));
            if (quota < 1) return;

            this._tmpMatrix.copy(makeIntroMeshPoseMatrix(pose, mesh));
            const isSkinned = (mesh as any).isSkinnedMesh === true;
            if (isSkinned) {
                warnings.add("skinned vertex fallback: MeshSurfaceSampler не семплит деформированную skin-поверхность");
                this._sampleMeshVertices(mesh, quota, rng, pushPoint);
                return;
            }

            let sampled = false;
            try {
                const sampler = new MeshSurfaceSampler(mesh);
                (sampler as any).setRandomGenerator?.(rng);
                sampler.build();
                for (let i = 0; i < quota; i++) {
                    sampler.sample(this._tmpPos);
                    this._tmpPos.applyMatrix4(this._tmpMatrix);
                    pushPoint(this._tmpPos);
                }
                sampled = true;
            } catch (err) {
                warnings.add(`surface sampler fallback: ${mesh.name || "mesh"}`);
                console.warn(`[IntroLab] surface sampler failed for mesh "${mesh.name}", fallback to vertices`, err);
            }

            if (!sampled) {
                this._sampleMeshVertices(mesh, quota, rng, pushPoint);
            }
        });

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
            boundsRadius: Math.max(boundsRadius, pose.boundsRadius, 0.1),
            pose,
            samplingWarning: Array.from(warnings).join(" | "),
        };
    }

    private _sampleMeshVertices(
        mesh: SamplableMesh,
        quota: number,
        rng: () => number,
        pushPoint: (p: THREE.Vector3) => void,
    ) {
        const position = mesh.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < quota; i++) {
            const idx = Math.min(position.count - 1, Math.floor(rng() * position.count));
            readIntroMeshVertex(mesh, idx, this._tmpPos).applyMatrix4(this._tmpMatrix);
            pushPoint(this._tmpPos);
        }
    }
}
