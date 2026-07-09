import {
    Box3,
    DoubleSide,
    DynamicDrawUsage,
    Group,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    Mesh,
    RawShaderMaterial,
    Sphere,
    Vector2,
    Vector3,
} from "three";
import { EditsPlaneGeometry } from "../EditsPlaneGeometry";
import { VisualChunkRuntime, VisualLodBand } from "../WorldField/VisualChunkRuntime";
import type { AnyUniformMap } from "../WorldField/WorldFieldTypes";
import { perfMonitor } from "../PerfMonitor";

// Phase 3 (VisualChunkRuntime plan): per-chunk рендер травы за флагом.
//
// Вместо одного гигантского InstancedMesh с shader-wrap — пул chunk-мешей:
// - скаттер детерминирован seed'ом чанка (VisualChunkRuntime.hashChunkSeed):
//   чанк регенерируется ИДЕНТИЧНО при каждом входе в окно;
// - материалы шарят uniform-map с legacy green_mat (все цвета/ветер/interaction
//   обновляются одним существующим кодом Grass.update), per-chunk значения
//   (uChunkOffset/uChunkFade) подставляются в onBeforeRender перед каждым draw;
// - лезвия размещаются в chunk-local координатах, смещение чанка задаёт
//   mesh.position → bounding volume статичен и нативный frustum culling
//   отсекает невидимые чанки без нашего участия;
// - LOD: near/mid/far — три варианта материала (#define) + геометрия лезвия
//   с меньшим числом сегментов + множитель плотности.

const LOD_JOINTS: Record<VisualLodBand, number> = {
    near: 10,
    mid: 5,
    far: 2,
};

const LOD_DEFINES: Record<VisualLodBand, Record<string, string>> = {
    near: { PER_CHUNK: "" },
    mid: { PER_CHUNK: "", GRASS_LOD_NO_INTERACTION: "" },
    far: { PER_CHUNK: "", GRASS_LOD_NO_INTERACTION: "", GRASS_LOD_MINIMAL: "" },
};

// Детерминированный PRNG: один и тот же seed → один и тот же скаттер.
const mulberry32 = (seed: number) => {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

type GrassChunkEntry = {
    mesh: Mesh;
    geometry: InstancedBufferGeometry;
    lod: VisualLodBand;
    key: string;
    fillKey: string;
    chunkOffset: Vector2;
    fade: number;
};

export type GrassChunkRendererParams = {
    uniforms: AnyUniformMap;
    vertexShader: string;
    fragmentShader: string;
};

export type GrassChunkUpdateInput = {
    runtime: VisualChunkRuntime;
    chunkSize: number;
    meshFieldCenter: Vector2;
    amplitude: number;
    grassRadiusCh: number;
    centerRadiusCh: number;
    fadeCh: number;
    centerPerChunk: number;
    outerPerChunk: number;
    lodMidDensity: number;
    lodFarDensity: number;
    maxChunks: number;
    bladeW: number;
    bladeH: number;
};

export class GrassChunkRenderer extends Group {
    readonly monitors = {
        chunks: 0,
        instances: 0,
        pooled: 0,
        truncated: 0,
    };

    private readonly _materials = {} as Record<VisualLodBand, RawShaderMaterial>;
    private readonly _bladeGeometries = {} as Record<VisualLodBand, EditsPlaneGeometry>;
    private readonly _pools: Record<VisualLodBand, GrassChunkEntry[]> = { near: [], mid: [], far: [] };
    private readonly _active = new Map<string, GrassChunkEntry>();
    private readonly _wantedKeys = new Set<string>();
    private _bladeKey = "";
    private _capacity = 0;
    private _truncateWarned = false;

    constructor(params: GrassChunkRendererParams) {
        super();
        this.name = "GrassChunkRenderer";

        // uChunkOffset/uChunkFade добавляются в общий uniform-map (legacy-шейдер
        // их не использует, а chunk-материалы получают весь набор uniforms Grass).
        params.uniforms.uChunkOffset = params.uniforms.uChunkOffset ?? { value: new Vector2() };
        params.uniforms.uChunkFade = params.uniforms.uChunkFade ?? { value: 1 };

        (Object.keys(LOD_DEFINES) as VisualLodBand[]).forEach(lod => {
            this._materials[lod] = new RawShaderMaterial({
                side: DoubleSide,
                uniforms: params.uniforms,
                defines: { ...LOD_DEFINES[lod] },
                vertexShader: params.vertexShader,
                fragmentShader: params.fragmentShader,
            });
        });
    }

    update(input: GrassChunkUpdateInput) {
        this._ensureBladeGeometries(input.bladeW, input.bladeH, input.centerPerChunk, input.outerPerChunk);

        const chunkSize = Math.max(1, input.chunkSize);
        const half = chunkSize * 0.5;
        const outerRadius = input.grassRadiusCh + Math.max(0, input.fadeCh);

        // Кандидаты: чанки в окне травы + fade-полоса, ближние — первыми.
        const wanted: { key: string; chunkX: number; chunkZ: number; distanceCh: number; lod: VisualLodBand; seed: number; fade: number; count: number }[] = [];
        const chunks = input.runtime.getAllChunks();
        for (let i = 0; i < chunks.length; i++) {
            const info = chunks[i];
            if (info.distanceCh > outerRadius) continue;

            // Fade по окну ТРАВЫ (её ch_size), а не по глобальному конфигу runtime.
            let fade = 1;
            if (info.distanceCh > input.grassRadiusCh) {
                const t = (info.distanceCh - input.grassRadiusCh) / Math.max(1, input.fadeCh);
                fade = Math.max(0, Math.min(1, 1 - t));
                fade = fade * fade * (3 - 2 * fade);
            }
            if (fade <= 0) continue;

            const isCenter = info.distanceCh <= input.centerRadiusCh;
            const perChunk = isCenter ? input.centerPerChunk : input.outerPerChunk;
            const lod = info.lod;
            const lodScale = lod === "near" ? 1 : lod === "mid" ? input.lodMidDensity : input.lodFarDensity;
            const count = Math.min(this._capacity, Math.max(0, Math.round(perChunk * lodScale)));
            if (count <= 0) continue;

            wanted.push({
                key: info.key,
                chunkX: info.chunkX,
                chunkZ: info.chunkZ,
                distanceCh: info.distanceCh,
                lod,
                seed: info.seed,
                fade,
                count,
            });
        }

        wanted.sort((a, b) => a.distanceCh - b.distanceCh);
        this.monitors.truncated = Math.max(0, wanted.length - input.maxChunks);
        if (wanted.length > input.maxChunks) {
            wanted.length = input.maxChunks;
            if (!this._truncateWarned) {
                this._truncateWarned = true;
                console.warn("[GrassChunkRenderer] chunk budget exceeded, far chunks dropped", {
                    maxChunks: input.maxChunks,
                    dropped: this.monitors.truncated,
                });
            }
        }

        // Release: активные чанки, которых больше нет в списке.
        this._wantedKeys.clear();
        wanted.forEach(item => this._wantedKeys.add(item.key));
        this._active.forEach((entry, key) => {
            if (!this._wantedKeys.has(key)) {
                this._releaseEntry(entry);
                this._active.delete(key);
            }
        });

        // Acquire/refresh.
        let totalInstances = 0;
        for (let i = 0; i < wanted.length; i++) {
            const item = wanted[i];
            let entry = this._active.get(item.key);

            // Смена LOD-band = другой материал/геометрия → пересадка в другой пул.
            if (entry && entry.lod !== item.lod) {
                this._releaseEntry(entry);
                this._active.delete(item.key);
                entry = undefined;
            }
            if (!entry) {
                entry = this._acquireEntry(item.lod);
                this._active.set(item.key, entry);
            }

            const fillKey = `${item.key}|${item.count}|${this._bladeKey}`;
            if (entry.fillKey !== fillKey) {
                this._fillChunk(entry, item.seed, item.count, half, input.amplitude, input.bladeH);
                entry.fillKey = fillKey;
                entry.key = item.key;
            }

            // Позиция чанка в field-координатах относительно якоря группы травы.
            entry.chunkOffset.set(
                item.chunkX * chunkSize - input.meshFieldCenter.x,
                item.chunkZ * chunkSize - input.meshFieldCenter.y,
            );
            entry.mesh.position.set(entry.chunkOffset.x, 0, entry.chunkOffset.y);
            entry.fade = item.fade;
            entry.mesh.visible = true;
            totalInstances += entry.geometry.instanceCount;
        }

        this.monitors.chunks = this._active.size;
        this.monitors.instances = totalInstances;
        this.monitors.pooled = this._pools.near.length + this._pools.mid.length + this._pools.far.length;
        perfMonitor.gauge("grass_chunks", this.monitors.chunks);
        perfMonitor.gauge("grass_chunk_instances", totalInstances);
    }

    releaseAll() {
        this._active.forEach(entry => this._releaseEntry(entry));
        this._active.clear();
        this.monitors.chunks = 0;
        this.monitors.instances = 0;
    }

    dispose() {
        this.releaseAll();
        (Object.keys(this._pools) as VisualLodBand[]).forEach(lod => {
            this._pools[lod].forEach(entry => {
                entry.mesh.removeFromParent();
                entry.geometry.dispose();
            });
            this._pools[lod].length = 0;
            this._bladeGeometries[lod]?.dispose();
            this._materials[lod]?.dispose();
        });
        this.removeFromParent();
    }

    private _ensureBladeGeometries(w: number, h: number, centerPerChunk: number, outerPerChunk: number) {
        const capacity = Math.max(16, Math.ceil(Math.max(centerPerChunk, outerPerChunk) * 1.1));
        const bladeKey = `${w.toFixed(5)}|${h.toFixed(4)}|${capacity}`;
        if (bladeKey === this._bladeKey) return;

        // Смена геометрии лезвия/вместимости — полный сброс пула (редко: GUI-изменение).
        this.releaseAll();
        (Object.keys(this._pools) as VisualLodBand[]).forEach(lod => {
            this._pools[lod].forEach(entry => {
                entry.mesh.removeFromParent();
                entry.geometry.dispose();
            });
            this._pools[lod].length = 0;
            this._bladeGeometries[lod]?.dispose();
            this._bladeGeometries[lod] = new EditsPlaneGeometry(w, h, 1, LOD_JOINTS[lod]);
        });
        this._bladeKey = bladeKey;
        this._capacity = capacity;
    }

    private _acquireEntry(lod: VisualLodBand): GrassChunkEntry {
        const pooled = this._pools[lod].pop();
        if (pooled) return pooled;

        const capacity = this._capacity;
        const geometry = new InstancedBufferGeometry();
        const blade = this._bladeGeometries[lod];
        geometry.setIndex(blade.index);
        geometry.attributes.position = blade.attributes.position;
        geometry.attributes.uv = blade.attributes.uv;

        const offsetAttr = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
        const orientationAttr = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
        const stretchAttr = new InstancedBufferAttribute(new Float32Array(capacity), 1);
        const sinAttr = new InstancedBufferAttribute(new Float32Array(capacity), 1);
        const cosAttr = new InstancedBufferAttribute(new Float32Array(capacity), 1);
        offsetAttr.setUsage(DynamicDrawUsage);
        orientationAttr.setUsage(DynamicDrawUsage);
        stretchAttr.setUsage(DynamicDrawUsage);
        sinAttr.setUsage(DynamicDrawUsage);
        cosAttr.setUsage(DynamicDrawUsage);
        geometry.setAttribute("offset", offsetAttr);
        geometry.setAttribute("orientation", orientationAttr);
        geometry.setAttribute("stretch", stretchAttr);
        geometry.setAttribute("halfRootAngleSin", sinAttr);
        geometry.setAttribute("halfRootAngleCos", cosAttr);
        geometry.instanceCount = 0;

        const mesh = new Mesh(geometry, this._materials[lod]);
        const entry: GrassChunkEntry = {
            mesh,
            geometry,
            lod,
            key: "",
            fillKey: "",
            chunkOffset: new Vector2(),
            fade: 1,
        };
        // Per-draw uniforms: материал общий на все чанки одного LOD,
        // значения подставляются перед каждым draw (three.js докачивает
        // изменившиеся uniform-значения по кэшу программы).
        mesh.onBeforeRender = () => {
            const uniforms = (mesh.material as RawShaderMaterial).uniforms;
            (uniforms.uChunkOffset.value as Vector2).copy(entry.chunkOffset);
            uniforms.uChunkFade.value = entry.fade;
        };
        this.add(mesh);
        return entry;
    }

    private _releaseEntry(entry: GrassChunkEntry) {
        entry.mesh.visible = false;
        entry.fillKey = "";
        entry.key = "";
        this._pools[entry.lod].push(entry);
    }

    private _fillChunk(
        entry: GrassChunkEntry,
        seed: number,
        count: number,
        half: number,
        amplitude: number,
        bladeH: number,
    ) {
        const rnd = mulberry32(seed);
        const geometry = entry.geometry;
        const offsets = (geometry.getAttribute("offset") as InstancedBufferAttribute).array as Float32Array;
        const orientations = (geometry.getAttribute("orientation") as InstancedBufferAttribute).array as Float32Array;
        const stretches = (geometry.getAttribute("stretch") as InstancedBufferAttribute).array as Float32Array;
        const sins = (geometry.getAttribute("halfRootAngleSin") as InstancedBufferAttribute).array as Float32Array;
        const coss = (geometry.getAttribute("halfRootAngleCos") as InstancedBufferAttribute).array as Float32Array;

        const min = -0.35;
        const max = 0.35;
        for (let i = 0; i < count; i++) {
            offsets[i * 3] = (rnd() * 2 - 1) * half;
            offsets[i * 3 + 1] = 0;
            offsets[i * 3 + 2] = (rnd() * 2 - 1) * half;

            // Кватернионы как в legacy initWeed: rotY(random) * rotX(±0.35) * rotZ(±0.35),
            // но без аллокаций Vector3/Vector4 в цикле.
            const angleY = Math.PI - rnd() * (2 * Math.PI);
            sins[i] = Math.sin(0.5 * angleY);
            coss[i] = Math.cos(0.5 * angleY);

            let qx = 0, qy = Math.sin(angleY / 2), qz = 0, qw = Math.cos(angleY / 2);

            const angleX = rnd() * (max - min) + min;
            const sx = Math.sin(angleX / 2), cx = Math.cos(angleX / 2);
            // q = q * rotX
            let nx = qw * sx + qx * cx;
            let ny = qy * cx + qz * sx;
            let nz = qz * cx - qy * sx;
            let nw = qw * cx - qx * sx;
            qx = nx; qy = ny; qz = nz; qw = nw;

            const angleZ = rnd() * (max - min) + min;
            const sz = Math.sin(angleZ / 2), cz = Math.cos(angleZ / 2);
            // q = q * rotZ
            nx = qx * cz + qy * sz;
            ny = qy * cz - qx * sz;
            nz = qw * sz + qz * cz;
            nw = qw * cz - qz * sz;
            qx = nx; qy = ny; qz = nz; qw = nw;

            const invLen = 1 / Math.max(0.000001, Math.hypot(qx, qy, qz, qw));
            orientations[i * 4] = qx * invLen;
            orientations[i * 4 + 1] = qy * invLen;
            orientations[i * 4 + 2] = qz * invLen;
            orientations[i * 4 + 3] = qw * invLen;

            stretches[i] = rnd();
        }

        geometry.instanceCount = count;
        (geometry.getAttribute("offset") as InstancedBufferAttribute).needsUpdate = true;
        (geometry.getAttribute("orientation") as InstancedBufferAttribute).needsUpdate = true;
        (geometry.getAttribute("stretch") as InstancedBufferAttribute).needsUpdate = true;
        (geometry.getAttribute("halfRootAngleSin") as InstancedBufferAttribute).needsUpdate = true;
        (geometry.getAttribute("halfRootAngleCos") as InstancedBufferAttribute).needsUpdate = true;

        // Bounding volume в chunk-local координатах (mesh.position несёт смещение чанка):
        // статичен → нативный frustum culling работает без пересчётов.
        const pad = 0.5;
        const yMin = -Math.abs(amplitude) - pad;
        const yMax = Math.abs(amplitude) + bladeH * 2.5 + pad;
        geometry.boundingBox = geometry.boundingBox ?? new Box3();
        geometry.boundingBox.min.set(-half - pad, yMin, -half - pad);
        geometry.boundingBox.max.set(half + pad, yMax, half + pad);
        geometry.boundingSphere = geometry.boundingSphere ?? new Sphere();
        geometry.boundingBox.getBoundingSphere(geometry.boundingSphere);
    }
}
