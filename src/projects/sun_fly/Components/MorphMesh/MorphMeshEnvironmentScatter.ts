import * as THREE from "three";

import type { WorldField } from "../WorldField/WorldField";
import type { MorphMeshEnvironmentConfig } from "./MorphMeshEnvironmentConfig";
import {
    MORPH_MESH_TERRAIN_ASSET_ROOT,
    MORPH_MESH_TERRAIN_THEMES,
} from "./MorphMeshTerrainCatalog";

const COVER_ASSET_ROOT = "assets/sun_fly/environment/seedthree/ground-cover";
const UP = new THREE.Vector3(0, 1, 0);

type MatrixEntry = {
    matrix: THREE.Matrix4;
    variant: number;
};

type ScatterMaterial = THREE.MeshStandardMaterial & {
    userData: {
        scatterWind?: {
            time: { value: number };
            direction: { value: THREE.Vector2 };
            strength: { value: number };
            speed: { value: number };
            scale: { value: number };
        };
    };
};

function hash01(x: number, z: number, seed: number, salt = 0) {
    let h = Math.imul((x | 0) ^ seed, 0x45d9f3b);
    h = Math.imul(h ^ (z | 0), 0x45d9f3b);
    h = Math.imul(h ^ salt, 0x45d9f3b);
    h ^= h >>> 16;
    return (h >>> 0) / 0xffffffff;
}

function createCrossCardGeometry() {
    const geometry = new THREE.BufferGeometry();
    const positions = [
        -0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0,
        0, 0, -0.5, 0, 0, 0.5, 0, 1, 0.5, 0, 1, -0.5,
    ];
    const uvs = [
        0, 0, 1, 0, 1, 1, 0, 1,
        0, 0, 1, 0, 1, 1, 0, 1,
    ];
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    // SeedThree's ground-cover trick: vertical cards light like the terrain,
    // avoiding dark left/right planes in a crossed tuft.
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute([
        0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
        0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
    ], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    geometry.computeBoundingSphere();
    return geometry;
}

export class MorphMeshEnvironmentScatter extends THREE.Group {
    private readonly _loader = new THREE.TextureLoader();
    private readonly _normal = new THREE.Vector3();
    private readonly _position = new THREE.Vector3();
    private readonly _scale = new THREE.Vector3();
    private readonly _rotation = new THREE.Quaternion();
    private readonly _tilt = new THREE.Quaternion();
    private readonly _yaw = new THREE.Quaternion();
    private readonly _matrix = new THREE.Matrix4();
    private readonly _fieldShift = new THREE.Vector3();
    private _stateKey = "";
    private _materials: ScatterMaterial[] = [];
    private _textures: THREE.Texture[] = [];

    constructor() {
        super();
        this.name = "MorphMeshEnvironmentScatter";
        this.matrixAutoUpdate = true;
        this.visible = false;
    }

    update(elapsed: number, worldField: WorldField, environment: MorphMeshEnvironmentConfig, morphEnabled: boolean) {
        const config = environment.scatter;
        const enabled = morphEnabled && environment.enabled && config.enabled;
        this.visible = enabled;
        if (!enabled) {
            if (this.children.length > 0) this._clearRenderResources();
            this._stateKey = "";
            return;
        }

        this.position.copy(worldField.getFieldShiftWorld(1, this._fieldShift));
        const stateKey = this._createStateKey(worldField, environment);
        if (stateKey !== this._stateKey) {
            this._rebuild(worldField, environment);
            this._stateKey = stateKey;
        }
        this._updateWind(elapsed, environment);
    }

    invalidate() {
        this._stateKey = "";
    }

    dispose() {
        this._clearRenderResources();
        this._stateKey = "";
    }

    private _createStateKey(worldField: WorldField, environment: MorphMeshEnvironmentConfig) {
        const scatter = environment.scatter;
        const chunks = Array.from(worldField.activeChunks.values())
            .filter(chunk => {
                const dx = Math.abs(chunk.chunkX - worldField.chunkDebug.centerChunkX);
                const dz = Math.abs(chunk.chunkZ - worldField.chunkDebug.centerChunkZ);
                return Math.max(dx, dz) <= scatter.mid_chunks;
            })
            .sort((a, b) => a.key.localeCompare(b.key))
            .map(chunk => `${chunk.key}:${chunk.revision}`)
            .join(",");
        return [
            environment.biome,
            environment.material.theme,
            scatter.seed,
            Number(scatter.rocks),
            Number(scatter.scrub),
            Number(scatter.ground_cover),
            scatter.near_chunks,
            scatter.mid_chunks,
            scatter.rock_per_chunk,
            scatter.scrub_per_chunk,
            scatter.cover_per_chunk,
            scatter.mid_density.toFixed(3),
            scatter.max_slope.toFixed(3),
            Number(scatter.cast_shadows),
            chunks,
        ].join("|");
    }

    private _rebuild(worldField: WorldField, environment: MorphMeshEnvironmentConfig) {
        this._clearRenderResources();
        const config = environment.scatter;
        const rocks: MatrixEntry[] = [];
        const scrub: MatrixEntry[][] = [[], [], []];
        const cover: MatrixEntry[] = [];
        const centerX = worldField.chunkDebug.centerChunkX;
        const centerZ = worldField.chunkDebug.centerChunkZ;

        worldField.activeChunks.forEach(chunk => {
            const distance = Math.max(Math.abs(chunk.chunkX - centerX), Math.abs(chunk.chunkZ - centerZ));
            if (distance > config.mid_chunks) return;
            const density = distance <= config.near_chunks ? 1 : config.mid_density;
            const baseSeed = config.seed ^ Math.imul(chunk.chunkX, 73856093) ^ Math.imul(chunk.chunkZ, 19349663);

            if (config.rocks) {
                this._populateChunk(rocks, worldField, chunk.centerX, chunk.centerZ, chunk.size,
                    Math.round(config.rock_per_chunk * density), baseSeed, 101, config.max_slope, "rock");
            }
            if (config.scrub && environment.biome === "desert") {
                const entries: MatrixEntry[] = [];
                this._populateChunk(entries, worldField, chunk.centerX, chunk.centerZ, chunk.size,
                    Math.round(config.scrub_per_chunk * density), baseSeed, 211, config.max_slope, "scrub");
                entries.forEach(entry => scrub[entry.variant % scrub.length].push(entry));
            }
            if (config.ground_cover && environment.biome === "temperate") {
                this._populateChunk(cover, worldField, chunk.centerX, chunk.centerZ, chunk.size,
                    Math.round(config.cover_per_chunk * density), baseSeed, 307, config.max_slope, "cover");
            }
        });

        if (rocks.length > 0) this._addRocks(rocks, environment);
        if (environment.biome === "desert") {
            ["sagebrush", "blackbrush", "creosote"].forEach((species, index) => {
                if (scrub[index].length > 0) this._addCards(scrub[index], species, config.cast_shadows);
            });
        }
        if (cover.length > 0) this._addCards(cover, "grass_tuft", config.cast_shadows);
    }

    private _populateChunk(
        target: MatrixEntry[],
        worldField: WorldField,
        centerX: number,
        centerZ: number,
        size: number,
        count: number,
        seed: number,
        salt: number,
        maxSlope: number,
        kind: "rock" | "scrub" | "cover",
    ) {
        for (let index = 0; index < count; index++) {
            const px = hash01(index, salt, seed, 1);
            const pz = hash01(index, salt, seed, 2);
            const fieldX = centerX + (px - 0.5) * size * 0.92;
            const fieldZ = centerZ + (pz - 0.5) * size * 0.92;
            worldField.sampleNormalField(fieldX, fieldZ, 0.45, this._normal);
            if (1 - this._normal.y > maxSlope) continue;

            const y = worldField.sampleHeightField(fieldX, fieldZ);
            const yaw = hash01(index, salt, seed, 3) * Math.PI * 2;
            const scaleNoise = 0.72 + hash01(index, salt, seed, 4) * 0.68;
            const variant = Math.floor(hash01(index, salt, seed, 5) * 3);
            this._position.set(fieldX, y, fieldZ);
            this._yaw.setFromAxisAngle(UP, yaw);

            if (kind === "rock") {
                this._tilt.setFromUnitVectors(UP, this._normal);
                this._rotation.copy(this._tilt).multiply(this._yaw);
                this._scale.set(0.72 + scaleNoise, 0.45 + scaleNoise * 0.65, 0.68 + scaleNoise * 0.9);
            } else {
                this._rotation.copy(this._yaw);
                const base = kind === "cover" ? 0.72 : 1.15;
                this._scale.set(base * scaleNoise, base * scaleNoise, base * scaleNoise);
            }
            this._matrix.compose(this._position, this._rotation, this._scale);
            target.push({ matrix: this._matrix.clone(), variant });
        }
    }

    private _addRocks(entries: MatrixEntry[], environment: MorphMeshEnvironmentConfig) {
        const theme = MORPH_MESH_TERRAIN_THEMES[environment.material.theme];
        const geometry = new THREE.IcosahedronGeometry(0.72, 1);
        geometry.name = "MorphScatterRockGeometry";
        const material = this._createStandardMaterial(
            `${MORPH_MESH_TERRAIN_ASSET_ROOT}/${theme.rock}`,
            false,
            "MorphScatterRockMaterial",
        );
        const mesh = this._createInstancedMesh(geometry, material, entries);
        mesh.name = "MorphScatterRocks";
        mesh.castShadow = environment.scatter.cast_shadows;
        mesh.receiveShadow = true;
        this.add(mesh);
    }

    private _addCards(entries: MatrixEntry[], species: string, castShadow: boolean) {
        const geometry = createCrossCardGeometry();
        geometry.name = `MorphScatterCardGeometry:${species}`;
        const base = `${COVER_ASSET_ROOT}/${species}`;
        const material = this._createStandardMaterial(base, true, `MorphScatterCardMaterial:${species}`);
        const mesh = this._createInstancedMesh(geometry, material, entries);
        mesh.name = `MorphScatterCards:${species}`;
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        this.add(mesh);
    }

    private _createInstancedMesh(geometry: THREE.BufferGeometry, material: ScatterMaterial, entries: MatrixEntry[]) {
        const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
        mesh.frustumCulled = true;
        entries.forEach((entry, index) => mesh.setMatrixAt(index, entry.matrix));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        return mesh;
    }

    private _loadTexture(url: string, srgb = false) {
        const texture = this._loader.load(url, loaded => {
            if (srgb) loaded.colorSpace = THREE.SRGBColorSpace;
            loaded.needsUpdate = true;
        });
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = 4;
        this._textures.push(texture);
        return texture;
    }

    private _createStandardMaterial(base: string, card: boolean, name: string): ScatterMaterial {
        const albedoUrl = card && base.endsWith("grass_tuft") ? `${base}.png` : `${base}_albedo.png`;
        const material = new THREE.MeshStandardMaterial({
            map: this._loadTexture(albedoUrl, true),
            normalMap: this._loadTexture(`${base}_normal.png`),
            roughnessMap: this._loadTexture(`${base}_roughness.png`),
            roughness: 1,
            metalness: 0,
            side: card ? THREE.DoubleSide : THREE.FrontSide,
            alphaTest: card ? 0.42 : 0,
        }) as ScatterMaterial;
        material.name = name;
        if (card) this._applyWindShader(material);
        this._materials.push(material);
        return material;
    }

    private _applyWindShader(material: ScatterMaterial) {
        const wind = {
            time: { value: 0 },
            direction: { value: new THREE.Vector2(1, 0) },
            strength: { value: 0 },
            speed: { value: 0 },
            scale: { value: 1 },
        };
        material.userData.scatterWind = wind;
        material.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, {
                uScatterTime: wind.time,
                uScatterWindDirection: wind.direction,
                uScatterWindStrength: wind.strength,
                uScatterWindSpeed: wind.speed,
                uScatterWindScale: wind.scale,
            });
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", `#include <common>\n                  uniform float uScatterTime;\n                  uniform vec2 uScatterWindDirection;\n                  uniform float uScatterWindStrength;\n                  uniform float uScatterWindSpeed;\n                  uniform float uScatterWindScale;`)
                .replace("#include <begin_vertex>", `#include <begin_vertex>\n                  float scatterPhase = uScatterTime * (0.7 + uScatterWindSpeed * 1.8)\n                    + (instanceMatrix[3].x + instanceMatrix[3].z) * 0.13 * uScatterWindScale;\n                  float scatterSway = sin(scatterPhase) * uScatterWindStrength * position.y * 0.32;\n                  transformed.xz += uScatterWindDirection * scatterSway;`);
        };
        material.customProgramCacheKey = () => "morph-scatter-wind-v1";
    }

    private _updateWind(elapsed: number, environment: MorphMeshEnvironmentConfig) {
        const wind = environment.wind;
        const angle = THREE.MathUtils.degToRad(wind.direction);
        this._materials.forEach(material => {
            const uniforms = material.userData.scatterWind;
            if (!uniforms) return;
            uniforms.time.value = elapsed;
            uniforms.direction.value.set(Math.cos(angle), Math.sin(angle));
            uniforms.strength.value = wind.enabled ? wind.strength : 0;
            uniforms.speed.value = wind.speed;
            uniforms.scale.value = wind.wave_scale;
        });
    }

    private _clearRenderResources() {
        this.children.slice().forEach(child => {
            this.remove(child);
            const mesh = child as THREE.Mesh;
            mesh.geometry?.dispose();
        });
        this._materials.forEach(material => material.dispose());
        this._textures.forEach(texture => texture.dispose());
        this._materials.length = 0;
        this._textures.length = 0;
    }
}
