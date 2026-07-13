import {
    BufferAttribute,
    Color,
    DataTexture,
    FloatType,
    Material,
    Matrix4,
    Mesh,
    NearestFilter,
    Object3D,
    RGBAFormat,
    SkinnedMesh,
    Vector2,
    Vector3,
} from "three";

import { Hero } from "../Hero/Hero";
import { HeroSpiritConfig } from "./HeroSpiritConfig";

type SurfaceAnchor = {
    mesh: Mesh;
    vertex: number;
};

type MaterialValue = Material | Material[];
type CompiledShader = {
    uniforms: Record<string, { value: any }>;
    vertexShader: string;
    fragmentShader: string;
};

type BirdMaterialRecord = {
    original: MaterialValue;
    spirit: MaterialValue;
};

const isEmissionSurface = (mesh: Mesh) => {
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const name = `${mesh.name} ${material?.name ?? ""}`.toLowerCase();
    if (/eye|lens|lid|leg|peck|beak|tongue/.test(name)) return false;
    return /feather|wing|body|tail|comkf/.test(name);
};

const disposeMaterialValue = (value: MaterialValue) => {
    (Array.isArray(value) ? value : [value]).forEach((material) => material.dispose());
};

export class HeroSpiritSurfaceSource {
    readonly size = new Vector2(1, 1);
    positionTexture: DataTexture | null = null;
    normalTexture: DataTexture | null = null;
    count = 0;

    private readonly _meshes: Mesh[] = [];
    private readonly _emissionMeshes: Mesh[] = [];
    private readonly _anchors: SurfaceAnchor[] = [];
    private readonly _materialRecords = new Map<Mesh, BirdMaterialRecord>();
    private readonly _position = new Vector3();
    private readonly _normalPoint = new Vector3();
    private readonly _normal = new Vector3();
    private readonly _worldToSpirit = new Matrix4();
    private _positionData: Float32Array | null = null;
    private _normalData: Float32Array | null = null;
    private _signature = "";

    update(hero: Hero, spiritRoot: Object3D, config: HeroSpiritConfig, materialActive = true) {
        hero.getSpiritSurfaceMeshes(this._meshes);
        this.syncBirdMaterial(this._meshes, config, materialActive);
        this._emissionMeshes.length = 0;
        this._meshes.forEach((mesh) => {
            if (isEmissionSurface(mesh)) this._emissionMeshes.push(mesh);
        });
        if (!this._emissionMeshes.length) {
            this.count = 0;
            return false;
        }

        const wanted = Math.max(256, Math.min(8192, Math.round(config.emitter.surface_anchors)));
        const signature = `${wanted}|${this._emissionMeshes.map((mesh) => `${mesh.uuid}:${mesh.geometry.uuid}:${mesh.geometry.getAttribute("position")?.count ?? 0}`).join("|")}`;
        if (signature !== this._signature) this._rebuildAnchors(wanted, signature);
        if (!this.count || !this._positionData || !this._normalData) return false;

        spiritRoot.updateWorldMatrix(true, false);
        this._worldToSpirit.copy(spiritRoot.matrixWorld).invert();
        const updatedSkeletons = new Set<unknown>();
        this._emissionMeshes.forEach((mesh) => {
            mesh.updateWorldMatrix(true, false);
            const skinned = mesh as SkinnedMesh;
            if ((skinned as any).isSkinnedMesh && !updatedSkeletons.has(skinned.skeleton)) {
                skinned.skeleton.update();
                updatedSkeletons.add(skinned.skeleton);
            }
        });

        for (let index = 0; index < this._anchors.length; index++) {
            const anchor = this._anchors[index];
            const positionAttribute = anchor.mesh.geometry.getAttribute("position") as BufferAttribute;
            const normalAttribute = anchor.mesh.geometry.getAttribute("normal") as BufferAttribute | undefined;
            this._position.fromBufferAttribute(positionAttribute, anchor.vertex);
            if (normalAttribute) {
                this._normal.fromBufferAttribute(normalAttribute, anchor.vertex).normalize();
            } else {
                this._normal.set(0, 1, 0);
            }
            this._normalPoint.copy(this._position).add(this._normal);

            const skinned = anchor.mesh as SkinnedMesh;
            if ((skinned as any).isSkinnedMesh) {
                skinned.applyBoneTransform(anchor.vertex, this._position);
                skinned.applyBoneTransform(anchor.vertex, this._normalPoint);
            }
            this._position.applyMatrix4(anchor.mesh.matrixWorld).applyMatrix4(this._worldToSpirit);
            this._normalPoint.applyMatrix4(anchor.mesh.matrixWorld).applyMatrix4(this._worldToSpirit);
            this._normal.copy(this._normalPoint).sub(this._position).normalize();

            const offset = index * 4;
            this._positionData[offset] = this._position.x;
            this._positionData[offset + 1] = this._position.y;
            this._positionData[offset + 2] = this._position.z;
            this._positionData[offset + 3] = 1;
            this._normalData[offset] = this._normal.x;
            this._normalData[offset + 1] = this._normal.y;
            this._normalData[offset + 2] = this._normal.z;
            this._normalData[offset + 3] = 1;
        }
        if (this.positionTexture) this.positionTexture.needsUpdate = true;
        if (this.normalTexture) this.normalTexture.needsUpdate = true;
        return true;
    }

    copyPosition(index: number, out: Vector3) {
        if (!this._positionData || this.count <= 0) return false;
        const safeIndex = Math.max(0, Math.min(this.count - 1, Math.floor(index)));
        const offset = safeIndex * 4;
        out.set(
            this._positionData[offset],
            this._positionData[offset + 1],
            this._positionData[offset + 2],
        );
        return true;
    }

    copyNormal(index: number, out: Vector3) {
        if (!this._normalData || this.count <= 0) return false;
        const safeIndex = Math.max(0, Math.min(this.count - 1, Math.floor(index)));
        const offset = safeIndex * 4;
        out.set(
            this._normalData[offset],
            this._normalData[offset + 1],
            this._normalData[offset + 2],
        ).normalize();
        return true;
    }

    syncBirdMaterial(meshes: Mesh[], config: HeroSpiritConfig, active: boolean) {
        const enabled = active && config.enabled && config.bird_material.mode === "spirit_dither";
        if (!enabled) {
            this.restoreBirdMaterials();
            return;
        }

        const alive = new Set(meshes);
        Array.from(this._materialRecords.entries()).forEach(([mesh, record]) => {
            if (!alive.has(mesh)) {
                if (mesh.material === record.spirit) mesh.material = record.original;
                disposeMaterialValue(record.spirit);
                this._materialRecords.delete(mesh);
            }
        });

        meshes.forEach((mesh) => {
            let record = this._materialRecords.get(mesh);
            if (record && mesh.material !== record.spirit) {
                disposeMaterialValue(record.spirit);
                this._materialRecords.delete(mesh);
                record = undefined;
            }
            if (!record) {
                const original = mesh.material;
                const spirit = Array.isArray(original)
                    ? original.map((material) => this._cloneSpiritMaterial(material, config))
                    : this._cloneSpiritMaterial(original, config);
                record = { original, spirit };
                this._materialRecords.set(mesh, record);
                mesh.material = spirit;
            }
            this._updateSpiritMaterial(record.spirit, config);
        });
    }

    restoreBirdMaterials() {
        this._materialRecords.forEach((record, mesh) => {
            if (mesh.material === record.spirit) mesh.material = record.original;
            disposeMaterialValue(record.spirit);
        });
        this._materialRecords.clear();
    }

    dispose() {
        this.restoreBirdMaterials();
        this.positionTexture?.dispose();
        this.normalTexture?.dispose();
        this.positionTexture = null;
        this.normalTexture = null;
        this._positionData = null;
        this._normalData = null;
        this._anchors.length = 0;
        this._meshes.length = 0;
        this._emissionMeshes.length = 0;
        this.count = 0;
        this._signature = "";
    }

    private _rebuildAnchors(wanted: number, signature: string) {
        this.positionTexture?.dispose();
        this.normalTexture?.dispose();
        this._anchors.length = 0;

        const weighted = this._emissionMeshes.map((mesh) => ({
            mesh,
            count: mesh.geometry.getAttribute("position").count,
        })).filter((entry) => entry.count > 0);
        const total = weighted.reduce((sum, entry) => sum + entry.count, 0);
        if (!total) {
            this.count = 0;
            return;
        }

        for (let index = 0; index < wanted; index++) {
            let pick = ((index * 2654435761) >>> 0) % total;
            let selected = weighted[0];
            for (const entry of weighted) {
                if (pick < entry.count) {
                    selected = entry;
                    break;
                }
                pick -= entry.count;
            }
            const vertex = ((index * 40503 + 7919) >>> 0) % selected.count;
            this._anchors.push({ mesh: selected.mesh, vertex });
        }

        const width = Math.ceil(Math.sqrt(wanted));
        const height = Math.ceil(wanted / width);
        this.size.set(width, height);
        this.count = wanted;
        this._positionData = new Float32Array(width * height * 4);
        this._normalData = new Float32Array(width * height * 4);
        this.positionTexture = this._makeTexture(this._positionData, width, height, "hero_spirit_surface_position");
        this.normalTexture = this._makeTexture(this._normalData, width, height, "hero_spirit_surface_normal");
        this._signature = signature;
    }

    private _makeTexture(data: Float32Array, width: number, height: number, name: string) {
        const texture = new DataTexture(data, width, height, RGBAFormat, FloatType);
        texture.minFilter = NearestFilter;
        texture.magFilter = NearestFilter;
        texture.generateMipmaps = false;
        texture.flipY = false;
        texture.name = name;
        texture.needsUpdate = true;
        return texture;
    }

    private _cloneSpiritMaterial(source: Material, config: HeroSpiritConfig) {
        const material = source.clone();
        const baseCompile = source.onBeforeCompile;
        const baseKey = source.customProgramCacheKey;
        material.name = `${source.name || source.type}_hero_spirit`;
        material.transparent = false;
        material.opacity = 1;
        material.depthWrite = true;
        material.onBeforeCompile = (shader: CompiledShader, renderer) => {
            baseCompile?.call(material, shader, renderer);
            shader.uniforms.heroSpiritOpacity = { value: config.bird_material.opacity };
            shader.uniforms.heroSpiritTint = { value: new Color(config.bird_material.tint) };
            shader.uniforms.heroSpiritTintMix = { value: config.bird_material.tint_mix };
            shader.uniforms.heroSpiritGlow = { value: config.bird_material.glow };
            shader.uniforms.heroSpiritDitherScale = { value: config.bird_material.dither_scale };
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", "#include <common>\nvarying vec3 vHeroSpiritPosition;")
                .replace("#include <project_vertex>", "#include <project_vertex>\nvHeroSpiritPosition = transformed;");
            shader.fragmentShader = shader.fragmentShader
                .replace("#include <common>", `#include <common>
uniform float heroSpiritOpacity;
uniform vec3 heroSpiritTint;
uniform float heroSpiritTintMix;
uniform float heroSpiritGlow;
uniform float heroSpiritDitherScale;
varying vec3 vHeroSpiritPosition;
float heroSpiritHash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
}`)
                .replace("#include <opaque_fragment>", `#include <opaque_fragment>
float heroSpiritNoise = heroSpiritHash(floor(vHeroSpiritPosition * heroSpiritDitherScale));
if (heroSpiritNoise > heroSpiritOpacity) discard;
gl_FragColor.rgb = mix(gl_FragColor.rgb, heroSpiritTint, heroSpiritTintMix);
gl_FragColor.rgb += heroSpiritTint * heroSpiritGlow;`);
            material.userData.heroSpiritShader = shader;
        };
        material.customProgramCacheKey = () => `${baseKey?.call(source) ?? source.type}|hero-spirit-dither-v1`;
        material.userData = { ...(material.userData || {}), heroSpiritOwned: true };
        material.needsUpdate = true;
        return material;
    }

    private _updateSpiritMaterial(value: MaterialValue, config: HeroSpiritConfig) {
        (Array.isArray(value) ? value : [value]).forEach((material) => {
            const shader = material.userData.heroSpiritShader as CompiledShader | undefined;
            if (!shader) return;
            shader.uniforms.heroSpiritOpacity.value = config.bird_material.opacity;
            shader.uniforms.heroSpiritTint.value.set(config.bird_material.tint);
            shader.uniforms.heroSpiritTintMix.value = config.bird_material.tint_mix;
            shader.uniforms.heroSpiritGlow.value = config.bird_material.glow;
            shader.uniforms.heroSpiritDitherScale.value = config.bird_material.dither_scale;
        });
    }
}
