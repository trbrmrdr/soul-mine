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
    SRGBColorSpace,
    SkinnedMesh,
    Texture,
    Vector2,
    Vector3,
} from "three";

import { Hero } from "../Hero/Hero";
import { HeroSpiritConfig } from "./HeroSpiritConfig";

type SurfaceAnchor = {
    mesh: Mesh;
    a: number;
    b: number;
    c: number;
    baryA: number;
    baryB: number;
    baryC: number;
    normalSign: number;
    flowDu1: number;
    flowDv1: number;
    flowDu2: number;
    flowDv2: number;
    flowUseV: boolean;
    baseTriangleArea: number;
    basePatchRadius: number;
};

type SurfaceTriangle = {
    mesh: Mesh;
    material: Material;
    a: number;
    b: number;
    c: number;
    area: number;
    baseArea: number;
    cumulativeArea: number;
    mapUv: BufferAttribute | null;
    alphaUv: BufferAttribute | null;
    flowUv: BufferAttribute | null;
    flowUseV: boolean;
};

type SurfaceMeshTriangles = {
    mesh: Mesh;
    triangles: SurfaceTriangle[];
    area: number;
    baseArea: number;
    quota: number;
    remainder: number;
};

type TexturePixels = {
    data: ArrayLike<number>;
    width: number;
    height: number;
    channels: number;
    scale: number;
    alphaVaries: boolean;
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
    tangentTexture: DataTexture | null = null;
    colorTexture: DataTexture | null = null;
    count = 0;

    private readonly _meshes: Mesh[] = [];
    private readonly _emissionMeshes: Mesh[] = [];
    private readonly _anchors: SurfaceAnchor[] = [];
    private readonly _materialRecords = new Map<Mesh, BirdMaterialRecord>();
    private readonly _position = new Vector3();
    private readonly _normal = new Vector3();
    private readonly _tangent = new Vector3();
    private readonly _edge1 = new Vector3();
    private readonly _edge2 = new Vector3();
    private readonly _vertexA = new Vector3();
    private readonly _vertexB = new Vector3();
    private readonly _vertexC = new Vector3();
    private readonly _localA = new Vector3();
    private readonly _localB = new Vector3();
    private readonly _localC = new Vector3();
    private readonly _faceNormal = new Vector3();
    private readonly _smoothNormal = new Vector3();
    private readonly _uv = new Vector2();
    private readonly _sampleColor = new Color();
    private readonly _mapSample = new Float32Array(4);
    private readonly _alphaSample = new Float32Array(4);
    private readonly _worldToSpirit = new Matrix4();
    private _positionData: Float32Array | null = null;
    private _normalData: Float32Array | null = null;
    private _tangentData: Float32Array | null = null;
    private _colorData: Float32Array | null = null;
    private _signature = "";

    update(
        hero: Hero,
        spiritRoot: Object3D,
        config: HeroSpiritConfig,
        materialActive = true,
        sampleSurface = true,
        materialActivation = 1,
    ) {
        hero.getSpiritSurfaceMeshes(this._meshes);
        this.syncBirdMaterial(this._meshes, config, materialActive, materialActivation);
        if (!sampleSurface) {
            this._emissionMeshes.length = 0;
            if (this.count > 0 || this._signature) this._clearSurfaceData();
            return false;
        }
        this._emissionMeshes.length = 0;
        this._meshes.forEach((mesh) => {
            if (isEmissionSurface(mesh)) this._emissionMeshes.push(mesh);
        });
        if (!this._emissionMeshes.length) {
            this._clearSurfaceData();
            return false;
        }

        const configuredSamples = config.mode === "surface_dissolve"
            ? config.surface_flow.coverage_samples
            : config.emitter.surface_anchors;
        const wanted = Math.max(256, Math.min(8192, Math.round(configuredSamples)));
        const signature = `${wanted}|${this._emissionMeshes.map((mesh) => this._meshSignature(mesh)).join("|")}`;
        if (signature !== this._signature) this._rebuildAnchors(wanted, signature);
        if (!this.count || !this._positionData || !this._normalData || !this._tangentData || !this._colorData) return false;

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
            anchor.mesh.getVertexPosition(anchor.a, this._vertexA);
            anchor.mesh.getVertexPosition(anchor.b, this._vertexB);
            anchor.mesh.getVertexPosition(anchor.c, this._vertexC);
            this._vertexA.applyMatrix4(anchor.mesh.matrixWorld).applyMatrix4(this._worldToSpirit);
            this._vertexB.applyMatrix4(anchor.mesh.matrixWorld).applyMatrix4(this._worldToSpirit);
            this._vertexC.applyMatrix4(anchor.mesh.matrixWorld).applyMatrix4(this._worldToSpirit);

            this._position.copy(this._vertexA).multiplyScalar(anchor.baryA)
                .addScaledVector(this._vertexB, anchor.baryB)
                .addScaledVector(this._vertexC, anchor.baryC);
            this._edge1.copy(this._vertexB).sub(this._vertexA);
            this._edge2.copy(this._vertexC).sub(this._vertexA);
            this._normal.crossVectors(this._edge1, this._edge2);
            const doubledArea = this._normal.length();
            if (doubledArea > 1e-10) {
                this._normal.multiplyScalar(anchor.normalSign / doubledArea);
            } else {
                const previousOffset = index * 4;
                this._normal.set(
                    this._normalData[previousOffset] || 0,
                    this._normalData[previousOffset + 1] || 1,
                    this._normalData[previousOffset + 2] || 0,
                ).normalize();
            }

            this._resolveAnimatedTangent(anchor, this._normal, this._tangent);
            const deformationScale = Math.sqrt(
                Math.max(1e-12, doubledArea * 0.5) / Math.max(1e-12, anchor.baseTriangleArea),
            );
            const patchRadius = Math.max(1e-5, anchor.basePatchRadius * deformationScale);

            const offset = index * 4;
            this._positionData[offset] = this._position.x;
            this._positionData[offset + 1] = this._position.y;
            this._positionData[offset + 2] = this._position.z;
            this._positionData[offset + 3] = patchRadius;
            this._normalData[offset] = this._normal.x;
            this._normalData[offset + 1] = this._normal.y;
            this._normalData[offset + 2] = this._normal.z;
            this._normalData[offset + 3] = 1;
            this._tangentData[offset] = this._tangent.x;
            this._tangentData[offset + 1] = this._tangent.y;
            this._tangentData[offset + 2] = this._tangent.z;
            this._tangentData[offset + 3] = 1;
        }
        if (this.positionTexture) this.positionTexture.needsUpdate = true;
        if (this.normalTexture) this.normalTexture.needsUpdate = true;
        if (this.tangentTexture) this.tangentTexture.needsUpdate = true;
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

    copyTangent(index: number, out: Vector3) {
        if (!this._tangentData || this.count <= 0) return false;
        const safeIndex = Math.max(0, Math.min(this.count - 1, Math.floor(index)));
        const offset = safeIndex * 4;
        out.set(
            this._tangentData[offset],
            this._tangentData[offset + 1],
            this._tangentData[offset + 2],
        ).normalize();
        return true;
    }

    copyColor(index: number, out: Color) {
        if (!this._colorData || this.count <= 0) return false;
        const safeIndex = Math.max(0, Math.min(this.count - 1, Math.floor(index)));
        const offset = safeIndex * 4;
        out.setRGB(
            this._colorData[offset],
            this._colorData[offset + 1],
            this._colorData[offset + 2],
        );
        return true;
    }

    syncBirdMaterial(meshes: Mesh[], config: HeroSpiritConfig, active: boolean, activation = 1) {
        const activationK = Math.max(0, Math.min(1, Number(activation) || 0));
        const enabled = active
            && activationK > 0.0001
            && config.enabled
            && config.bird_material.mode === "spirit_dither";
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
                    ? original.map((material) => this._cloneSpiritMaterial(material, config, activationK))
                    : this._cloneSpiritMaterial(original, config, activationK);
                record = { original, spirit };
                this._materialRecords.set(mesh, record);
                mesh.material = spirit;
            }
            this._updateSpiritMaterial(record.spirit, config, activationK);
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
        this._clearSurfaceData();
        this._meshes.length = 0;
        this._emissionMeshes.length = 0;
        this._signature = "";
    }

    private _rebuildAnchors(wanted: number, signature: string) {
        this._clearSurfaceData();
        this._signature = signature;

        const meshTriangles = this._buildTriangleSets();
        if (!meshTriangles.length) return;
        this._assignMeshQuotas(meshTriangles, wanted);

        const texturePixels = new Map<Texture, TexturePixels | null>();
        const colors: Array<{ r: number; g: number; b: number; a: number }> = [];
        let globalIndex = 0;
        meshTriangles.forEach((entry) => {
            const patchRadius = Math.sqrt(Math.max(1e-12, entry.baseArea / Math.max(1, entry.quota)) / Math.PI);
            for (let localIndex = 0; localIndex < entry.quota; localIndex++) {
                const sampled = this._sampleAnchor(
                    entry,
                    localIndex,
                    globalIndex,
                    patchRadius,
                    texturePixels,
                );
                if (!sampled) continue;
                this._anchors.push(sampled.anchor);
                colors.push(sampled.color);
                globalIndex++;
            }
        });

        if (!this._anchors.length) return;

        const width = Math.ceil(Math.sqrt(this._anchors.length));
        const height = Math.ceil(this._anchors.length / width);
        this.size.set(width, height);
        this.count = this._anchors.length;
        this._positionData = new Float32Array(width * height * 4);
        this._normalData = new Float32Array(width * height * 4);
        this._tangentData = new Float32Array(width * height * 4);
        this._colorData = new Float32Array(width * height * 4);
        colors.forEach((color, index) => {
            const offset = index * 4;
            this._colorData![offset] = color.r;
            this._colorData![offset + 1] = color.g;
            this._colorData![offset + 2] = color.b;
            this._colorData![offset + 3] = color.a;
        });
        this.positionTexture = this._makeTexture(this._positionData, width, height, "hero_spirit_surface_position");
        this.normalTexture = this._makeTexture(this._normalData, width, height, "hero_spirit_surface_normal");
        this.tangentTexture = this._makeTexture(this._tangentData, width, height, "hero_spirit_surface_tangent");
        this.colorTexture = this._makeTexture(this._colorData, width, height, "hero_spirit_surface_color");
    }

    private _clearSurfaceData() {
        this.positionTexture?.dispose();
        this.normalTexture?.dispose();
        this.tangentTexture?.dispose();
        this.colorTexture?.dispose();
        this.positionTexture = null;
        this.normalTexture = null;
        this.tangentTexture = null;
        this.colorTexture = null;
        this._positionData = null;
        this._normalData = null;
        this._tangentData = null;
        this._colorData = null;
        this._anchors.length = 0;
        this.size.set(1, 1);
        this.count = 0;
        this._signature = "";
    }

    private _meshSignature(mesh: Mesh) {
        const geometry = mesh.geometry;
        const attributes = ["position", "normal", "uv", "uv1", "uv2", "uv3"]
            .map((name) => {
                const attribute = geometry.getAttribute(name) as BufferAttribute | undefined;
                return `${name}:${attribute?.count ?? 0}:${(attribute as any)?.version ?? 0}`;
            })
            .join(",");
        const index = geometry.getIndex();
        const groups = geometry.groups.map((group) => `${group.start}:${group.count}:${group.materialIndex ?? 0}`).join(",");
        const sourceMaterial = this._materialRecords.get(mesh)?.original ?? mesh.material;
        const materials = (Array.isArray(sourceMaterial) ? sourceMaterial : [sourceMaterial])
            .map((material) => this._materialSignature(material))
            .join(",");
        return [
            mesh.uuid,
            geometry.uuid,
            attributes,
            `index:${index?.count ?? 0}:${(index as any)?.version ?? 0}`,
            `draw:${geometry.drawRange.start}:${geometry.drawRange.count}`,
            `groups:${groups}`,
            `materials:${materials}`,
        ].join(";");
    }

    private _materialSignature(material: Material) {
        const value = material as any;
        const color = value.color as Color | undefined;
        return [
            material.uuid,
            material.name,
            color ? `${color.r}:${color.g}:${color.b}` : "",
            Number(value.opacity ?? 1),
            Number(value.alphaTest ?? 0),
            this._textureSignature(value.map as Texture | null),
            this._textureSignature(value.alphaMap as Texture | null),
        ].join(":");
    }

    private _textureSignature(texture: Texture | null | undefined) {
        if (!texture) return "none";
        if (texture.matrixAutoUpdate) texture.updateMatrix();
        const image: any = texture.image;
        return [
            texture.uuid,
            texture.version,
            (texture as any).channel ?? 0,
            texture.colorSpace,
            texture.flipY ? 1 : 0,
            texture.wrapS,
            texture.wrapT,
            texture.matrix.elements.join(","),
            image?.width ?? image?.videoWidth ?? 0,
            image?.height ?? image?.videoHeight ?? 0,
        ].join("/");
    }

    private _buildTriangleSets() {
        const result: SurfaceMeshTriangles[] = [];
        this._emissionMeshes.forEach((mesh) => {
            const geometry = mesh.geometry;
            const position = geometry.getAttribute("position") as BufferAttribute | undefined;
            if (!position || position.count < 3) return;
            mesh.updateWorldMatrix(true, false);

            const index = geometry.getIndex();
            const elementCount = index?.count ?? position.count;
            const drawStart = Math.max(0, Math.floor(geometry.drawRange.start || 0));
            const drawCount = Number.isFinite(geometry.drawRange.count)
                ? Math.max(0, Math.floor(geometry.drawRange.count))
                : elementCount - drawStart;
            const drawEnd = Math.min(elementCount, drawStart + drawCount);
            const triangles: SurfaceTriangle[] = [];
            let cumulativeArea = 0;
            let baseAreaSum = 0;

            const firstElement = drawStart + (3 - drawStart % 3) % 3;
            for (let element = firstElement; element + 2 < drawEnd; element += 3) {
                const a = index ? Math.round(index.getX(element)) : element;
                const b = index ? Math.round(index.getX(element + 1)) : element + 1;
                const c = index ? Math.round(index.getX(element + 2)) : element + 2;
                if (a < 0 || b < 0 || c < 0 || a >= position.count || b >= position.count || c >= position.count) continue;

                this._localA.fromBufferAttribute(position, a);
                this._localB.fromBufferAttribute(position, b);
                this._localC.fromBufferAttribute(position, c);
                this._edge1.copy(this._localB).sub(this._localA);
                this._edge2.copy(this._localC).sub(this._localA);
                const baseArea = this._faceNormal.crossVectors(this._edge1, this._edge2).length() * 0.5;
                if (!Number.isFinite(baseArea) || baseArea <= 1e-12) continue;

                this._vertexA.copy(this._localA).applyMatrix4(mesh.matrixWorld);
                this._vertexB.copy(this._localB).applyMatrix4(mesh.matrixWorld);
                this._vertexC.copy(this._localC).applyMatrix4(mesh.matrixWorld);
                this._edge1.copy(this._vertexB).sub(this._vertexA);
                this._edge2.copy(this._vertexC).sub(this._vertexA);
                const worldArea = this._faceNormal.crossVectors(this._edge1, this._edge2).length() * 0.5;
                const area = Number.isFinite(worldArea) && worldArea > 1e-12 ? worldArea : baseArea;
                const material = this._resolveTriangleMaterial(mesh, element);
                if (!material) continue;
                const materialValue = material as any;
                const mapUv = this._textureUvAttribute(geometry, materialValue.map as Texture | null);
                const alphaUv = this._textureUvAttribute(geometry, materialValue.alphaMap as Texture | null);
                const flowUv = alphaUv
                    ?? mapUv
                    ?? geometry.getAttribute("uv1") as BufferAttribute | undefined
                    ?? geometry.getAttribute("uv") as BufferAttribute | undefined
                    ?? null;
                const surfaceName = `${mesh.name} ${material.name}`.toLowerCase();
                cumulativeArea += area;
                baseAreaSum += baseArea;
                triangles.push({
                    mesh,
                    material,
                    a,
                    b,
                    c,
                    area,
                    baseArea,
                    cumulativeArea,
                    mapUv,
                    alphaUv,
                    flowUv,
                    flowUseV: /feather|wing|tail/.test(surfaceName),
                });
            }

            if (!triangles.length || cumulativeArea <= 0) return;
            result.push({
                mesh,
                triangles,
                area: cumulativeArea,
                baseArea: baseAreaSum,
                quota: 0,
                remainder: 0,
            });
        });
        return result;
    }

    private _resolveTriangleMaterial(mesh: Mesh, element: number) {
        if (!Array.isArray(mesh.material)) return mesh.material;
        const group = mesh.geometry.groups.find((entry) => (
            element >= entry.start && element < entry.start + entry.count
        ));
        return mesh.material[group?.materialIndex ?? 0] ?? mesh.material[0] ?? null;
    }

    private _textureUvAttribute(geometry: Mesh["geometry"], texture: Texture | null | undefined) {
        if (!texture) return null;
        const channel = Math.max(0, Math.min(3, Math.round(Number((texture as any).channel) || 0)));
        const name = channel === 0 ? "uv" : `uv${channel}`;
        return (geometry.getAttribute(name) ?? geometry.getAttribute("uv")) as BufferAttribute | undefined ?? null;
    }

    private _assignMeshQuotas(entries: SurfaceMeshTriangles[], wanted: number) {
        const totalArea = entries.reduce((sum, entry) => sum + entry.area, 0);
        const uniformBudget = Math.min(
            wanted,
            Math.max(entries.length, Math.round(wanted * 0.35)),
        );
        const uniformPerMesh = Math.floor(uniformBudget / entries.length);
        const uniformLeftover = uniformBudget - uniformPerMesh * entries.length;
        entries.forEach((entry, index) => {
            entry.quota = uniformPerMesh + (index < uniformLeftover ? 1 : 0);
            entry.remainder = 0;
        });
        const remaining = Math.max(0, wanted - uniformBudget);
        let assigned = 0;
        entries.forEach((entry) => {
            const exact = remaining * (entry.area / Math.max(1e-12, totalArea));
            const whole = Math.floor(exact);
            entry.quota += whole;
            entry.remainder = exact - whole;
            assigned += whole;
        });
        const leftover = remaining - assigned;
        const byRemainder = entries.slice().sort((left, right) => right.remainder - left.remainder);
        for (let index = 0; index < leftover; index++) {
            byRemainder[index % byRemainder.length].quota++;
        }
    }

    private _sampleAnchor(
        entry: SurfaceMeshTriangles,
        localIndex: number,
        globalIndex: number,
        basePatchRadius: number,
        texturePixels: Map<Texture, TexturePixels | null>,
    ) {
        const baseFraction = (localIndex + 0.5) / Math.max(1, entry.quota);
        for (let attempt = 0; attempt < 64; attempt++) {
            const rotation = attempt === 0
                ? 0
                : this._hash01(globalIndex * 131 + attempt * 977 + 17);
            const fraction = (baseFraction + rotation + attempt * 0.618033988749895) % 1;
            const triangle = this._findTriangle(entry.triangles, fraction * entry.area);
            const first = Math.sqrt(this._hash01(globalIndex * 193 + attempt * 1543 + 31));
            const second = this._hash01(globalIndex * 389 + attempt * 1877 + 73);
            const baryA = 1 - first;
            const baryB = first * (1 - second);
            const baryC = first * second;
            const color = this._sampleMaterial(triangle, baryA, baryB, baryC, texturePixels);
            if (!color) continue;
            return {
                anchor: this._makeAnchor(triangle, baryA, baryB, baryC, basePatchRadius),
                color,
            };
        }
        return null;
    }

    private _findTriangle(triangles: SurfaceTriangle[], area: number) {
        let low = 0;
        let high = triangles.length - 1;
        while (low < high) {
            const middle = (low + high) >>> 1;
            if (area <= triangles[middle].cumulativeArea) high = middle;
            else low = middle + 1;
        }
        return triangles[low];
    }

    private _makeAnchor(
        triangle: SurfaceTriangle,
        baryA: number,
        baryB: number,
        baryC: number,
        basePatchRadius: number,
    ): SurfaceAnchor {
        const position = triangle.mesh.geometry.getAttribute("position") as BufferAttribute;
        this._localA.fromBufferAttribute(position, triangle.a);
        this._localB.fromBufferAttribute(position, triangle.b);
        this._localC.fromBufferAttribute(position, triangle.c);
        this._edge1.copy(this._localB).sub(this._localA);
        this._edge2.copy(this._localC).sub(this._localA);
        this._faceNormal.crossVectors(this._edge1, this._edge2).normalize();

        let normalSign = 1;
        const normals = triangle.mesh.geometry.getAttribute("normal") as BufferAttribute | undefined;
        if (normals) {
            this._smoothNormal.fromBufferAttribute(normals, triangle.a).multiplyScalar(baryA);
            this._normal.fromBufferAttribute(normals, triangle.b);
            this._smoothNormal.addScaledVector(this._normal, baryB);
            this._normal.fromBufferAttribute(normals, triangle.c);
            this._smoothNormal.addScaledVector(this._normal, baryC).normalize();
            if (this._faceNormal.dot(this._smoothNormal) < 0) normalSign = -1;
        }

        let flowDu1 = 0;
        let flowDv1 = 0;
        let flowDu2 = 0;
        let flowDv2 = 0;
        if (triangle.flowUv) {
            const ua = triangle.flowUv.getX(triangle.a);
            const va = triangle.flowUv.getY(triangle.a);
            flowDu1 = triangle.flowUv.getX(triangle.b) - ua;
            flowDv1 = triangle.flowUv.getY(triangle.b) - va;
            flowDu2 = triangle.flowUv.getX(triangle.c) - ua;
            flowDv2 = triangle.flowUv.getY(triangle.c) - va;
        }

        return {
            mesh: triangle.mesh,
            a: triangle.a,
            b: triangle.b,
            c: triangle.c,
            baryA,
            baryB,
            baryC,
            normalSign,
            flowDu1,
            flowDv1,
            flowDu2,
            flowDv2,
            flowUseV: triangle.flowUseV,
            baseTriangleArea: triangle.baseArea,
            basePatchRadius,
        };
    }

    private _resolveAnimatedTangent(anchor: SurfaceAnchor, normal: Vector3, out: Vector3) {
        const determinant = anchor.flowDu1 * anchor.flowDv2 - anchor.flowDv1 * anchor.flowDu2;
        if (Math.abs(determinant) > 1e-8) {
            if (anchor.flowUseV) {
                out.copy(this._edge2).multiplyScalar(anchor.flowDu1)
                    .addScaledVector(this._edge1, -anchor.flowDu2)
                    .multiplyScalar(1 / determinant);
            } else {
                out.copy(this._edge1).multiplyScalar(anchor.flowDv2)
                    .addScaledVector(this._edge2, -anchor.flowDv1)
                    .multiplyScalar(1 / determinant);
            }
        } else if (this._edge1.lengthSq() >= this._edge2.lengthSq()) {
            out.copy(this._edge1);
        } else {
            out.copy(this._edge2);
        }
        out.addScaledVector(normal, -out.dot(normal));
        if (out.lengthSq() <= 1e-10) {
            out.set(1, 0, 0).cross(normal);
            if (out.lengthSq() <= 1e-10) out.set(0, 0, 1).cross(normal);
        }
        out.normalize();
    }

    private _sampleMaterial(
        triangle: SurfaceTriangle,
        baryA: number,
        baryB: number,
        baryC: number,
        texturePixels: Map<Texture, TexturePixels | null>,
    ) {
        const material = triangle.material as any;
        this._mapSample.set([1, 1, 1, 1]);
        this._alphaSample.set([1, 1, 1, 1]);
        const map = material.map as Texture | null;
        const alphaMap = material.alphaMap as Texture | null;
        const mapPixels = map
            ? this._sampleTexture(map, triangle.mapUv, triangle, baryA, baryB, baryC, texturePixels, this._mapSample)
            : null;
        const alphaPixels = alphaMap
            ? this._sampleTexture(alphaMap, triangle.alphaUv, triangle, baryA, baryB, baryC, texturePixels, this._alphaSample)
            : null;
        const mapAlpha = mapPixels ? this._mapSample[3] : 1;
        const alphaMapValue = alphaPixels
            ? (alphaPixels.alphaVaries ? this._alphaSample[3] : this._alphaSample[1])
            : 1;
        // BirdPerformanceDetails intentionally resets map alpha before applying
        // its UV-selectable alphaMap. Mirror that shader contract here instead
        // of squaring the feather cutout and losing the translucent edges.
        const isBirdRuntimeMaterial = material.userData?.birdRuntimeMaterial === true;
        const sampledAlpha = alphaMap && isBirdRuntimeMaterial
            ? alphaMapValue
            : mapAlpha * alphaMapValue;
        const coverage = Math.max(0, Math.min(1, Number(material.opacity ?? 1) * sampledAlpha));
        const alphaTest = Math.max(0, Number(material.alphaTest ?? 0));
        const threshold = alphaTest > 0 ? alphaTest : (material.transparent ? 0.01 : 0);
        if (coverage + 1e-6 < threshold) return null;

        if (mapPixels && map) {
            if (map.colorSpace === SRGBColorSpace) {
                this._sampleColor.setRGB(this._mapSample[0], this._mapSample[1], this._mapSample[2], SRGBColorSpace);
            } else {
                this._sampleColor.setRGB(this._mapSample[0], this._mapSample[1], this._mapSample[2]);
            }
        } else {
            this._sampleColor.set(0xffffff);
        }
        const materialColor = material.color as Color | undefined;
        if (materialColor) this._sampleColor.multiply(materialColor);
        return {
            r: this._sampleColor.r,
            g: this._sampleColor.g,
            b: this._sampleColor.b,
            // Alpha in the color atlas is a validity bit, not feather
            // coverage. Coverage has already rejected cutout samples above.
            // If a mapped texture cannot be read on CPU, the render shader
            // falls back to the selected Spirit palette instead of flashing
            // the old white fallback along the whole trail.
            a: !map || !!mapPixels ? 1 : 0,
        };
    }

    private _sampleTexture(
        texture: Texture,
        uvAttribute: BufferAttribute | null,
        triangle: SurfaceTriangle,
        baryA: number,
        baryB: number,
        baryC: number,
        texturePixels: Map<Texture, TexturePixels | null>,
        out: Float32Array,
    ) {
        if (!uvAttribute) return null;
        let pixels = texturePixels.get(texture);
        if (pixels === undefined) {
            pixels = this._readTexturePixels(texture);
            texturePixels.set(texture, pixels);
        }
        if (!pixels) return null;
        this._uv.set(
            uvAttribute.getX(triangle.a) * baryA
                + uvAttribute.getX(triangle.b) * baryB
                + uvAttribute.getX(triangle.c) * baryC,
            uvAttribute.getY(triangle.a) * baryA
                + uvAttribute.getY(triangle.b) * baryB
                + uvAttribute.getY(triangle.c) * baryC,
        );
        if (texture.matrixAutoUpdate) texture.updateMatrix();
        texture.transformUv(this._uv);
        this._samplePixels(pixels, this._uv.x, this._uv.y, out);
        return pixels;
    }

    private _readTexturePixels(texture: Texture): TexturePixels | null {
        const image: any = texture.image;
        const width = Math.max(0, Math.floor(image?.width ?? image?.videoWidth ?? 0));
        const height = Math.max(0, Math.floor(image?.height ?? image?.videoHeight ?? 0));
        if (!image || !width || !height) return null;

        const direct = image.data as ArrayLike<number> | undefined;
        if (direct && typeof direct.length === "number" && direct.length >= width * height) {
            const channels = Math.max(1, Math.min(4, Math.floor(direct.length / (width * height))));
            const scale = direct instanceof Uint16Array ? 1 / 65535
                : direct instanceof Uint32Array ? 1 / 4294967295
                    : direct instanceof Uint8Array || direct instanceof Uint8ClampedArray ? 1 / 255
                        : 1;
            return {
                data: direct,
                width,
                height,
                channels,
                scale,
                alphaVaries: this._pixelAlphaVaries(direct, width, height, channels, scale),
            };
        }

        if (typeof document === "undefined") return null;
        try {
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext("2d", { willReadFrequently: true });
            if (!context) return null;
            context.drawImage(image, 0, 0, width, height);
            const data = context.getImageData(0, 0, width, height).data;
            return {
                data,
                width,
                height,
                channels: 4,
                scale: 1 / 255,
                alphaVaries: this._pixelAlphaVaries(data, width, height, 4, 1 / 255),
            };
        } catch (_error) {
            return null;
        }
    }

    private _pixelAlphaVaries(
        data: ArrayLike<number>,
        width: number,
        height: number,
        channels: number,
        scale: number,
    ) {
        if (channels < 4) return false;
        const count = width * height;
        for (let pixel = 0; pixel < count; pixel++) {
            if (Number(data[pixel * channels + 3]) * scale < 0.999) return true;
        }
        return false;
    }

    private _samplePixels(pixels: TexturePixels, u: number, v: number, out: Float32Array) {
        const x = Math.max(0, Math.min(pixels.width - 1, u * (pixels.width - 1)));
        const y = Math.max(0, Math.min(pixels.height - 1, v * (pixels.height - 1)));
        const x0 = Math.floor(x);
        const y0 = Math.floor(y);
        const x1 = Math.min(pixels.width - 1, x0 + 1);
        const y1 = Math.min(pixels.height - 1, y0 + 1);
        const tx = x - x0;
        const ty = y - y0;
        for (let channel = 0; channel < 4; channel++) {
            const top = this._pixelChannel(pixels, x0, y0, channel) * (1 - tx)
                + this._pixelChannel(pixels, x1, y0, channel) * tx;
            const bottom = this._pixelChannel(pixels, x0, y1, channel) * (1 - tx)
                + this._pixelChannel(pixels, x1, y1, channel) * tx;
            out[channel] = top * (1 - ty) + bottom * ty;
        }
    }

    private _pixelChannel(pixels: TexturePixels, x: number, y: number, channel: number) {
        const offset = (y * pixels.width + x) * pixels.channels;
        if (channel === 3) {
            if (pixels.channels === 2) return Number(pixels.data[offset + 1]) * pixels.scale;
            if (pixels.channels < 4) return 1;
            return Number(pixels.data[offset + 3]) * pixels.scale;
        }
        const sourceChannel = pixels.channels === 1 || pixels.channels === 2
            ? 0
            : Math.min(channel, pixels.channels - 1);
        return Number(pixels.data[offset + sourceChannel]) * pixels.scale;
    }

    private _hash01(value: number) {
        let hash = value | 0;
        hash = Math.imul(hash ^ hash >>> 16, 0x21f0aaad);
        hash = Math.imul(hash ^ hash >>> 15, 0x735a2d97);
        hash ^= hash >>> 15;
        return (hash >>> 0) / 4294967296;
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

    private _cloneSpiritMaterial(source: Material, config: HeroSpiritConfig, activation: number) {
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
            shader.uniforms.heroSpiritActivation = { value: activation };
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
uniform float heroSpiritActivation;
varying vec3 vHeroSpiritPosition;
float heroSpiritHash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
}`)
                .replace("#include <opaque_fragment>", `#include <opaque_fragment>
float heroSpiritNoise = heroSpiritHash(floor(vHeroSpiritPosition * heroSpiritDitherScale));
float heroSpiritEffectiveOpacity = mix(1.0, heroSpiritOpacity, heroSpiritActivation);
if (heroSpiritNoise > heroSpiritEffectiveOpacity) discard;
gl_FragColor.rgb = mix(gl_FragColor.rgb, heroSpiritTint, heroSpiritTintMix * heroSpiritActivation);
gl_FragColor.rgb += heroSpiritTint * heroSpiritGlow * heroSpiritActivation;`);
            material.userData.heroSpiritShader = shader;
        };
        material.customProgramCacheKey = () => `${baseKey?.call(source) ?? source.type}|hero-spirit-dither-v2`;
        material.userData = { ...(material.userData || {}), heroSpiritOwned: true };
        material.needsUpdate = true;
        return material;
    }

    private _updateSpiritMaterial(value: MaterialValue, config: HeroSpiritConfig, activation: number) {
        (Array.isArray(value) ? value : [value]).forEach((material) => {
            const shader = material.userData.heroSpiritShader as CompiledShader | undefined;
            if (!shader) return;
            shader.uniforms.heroSpiritOpacity.value = config.bird_material.opacity;
            shader.uniforms.heroSpiritTint.value.set(config.bird_material.tint);
            shader.uniforms.heroSpiritTintMix.value = config.bird_material.tint_mix;
            shader.uniforms.heroSpiritGlow.value = config.bird_material.glow;
            shader.uniforms.heroSpiritDitherScale.value = config.bird_material.dither_scale;
            shader.uniforms.heroSpiritActivation.value = activation;
        });
    }
}
