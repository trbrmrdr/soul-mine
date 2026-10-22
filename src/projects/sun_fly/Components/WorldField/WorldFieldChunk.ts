import { Vector3 } from "three";
import type { WorldFieldChunkChannel, WorldFieldChunkChannelId } from "./WorldFieldChunkChannels";

/**
 * Immutable носитель данных одной canonical cell: матрица каналов над одной
 * XZ-клеткой. `heights` остаётся прямым alias-ом канала `height` (его читают
 * atlas и триангулярный sampler); остальные каналы читаются bilinear по своей
 * решётке. Все каналы одного чанка разделяют один content fingerprint.
 */
export class WorldFieldChunk {
    readonly key: string
    readonly chunkX: number
    readonly chunkZ: number
    readonly centerX: number
    readonly centerZ: number
    readonly size: number
    readonly resolution: number
    readonly px: number
    readonly heights: Float32Array
    /** Все каналы, включая `height`; порядок стабилен (layouts рецепта). */
    readonly channels: readonly WorldFieldChunkChannel[]
    /** Минимальная локальная высота, уже округлённая тем же Float32Array. */
    readonly minHeight: number
    /** Максимальная локальная высота, уже округлённая тем же Float32Array. */
    readonly maxHeight: number
    readonly revision: number
    private readonly _byteLength: number

    constructor(data: {
        key: string;
        chunkX: number;
        chunkZ: number;
        centerX: number;
        centerZ: number;
        size: number;
        resolution: number;
        px: number;
        heights: Float32Array;
        /** Дополнительные каналы; `height` добавляется автоматически из `heights`. */
        channels?: readonly WorldFieldChunkChannel[];
        minHeight: number;
        maxHeight: number;
        revision: number;
    }) {
        this.key = data.key;
        this.chunkX = data.chunkX;
        this.chunkZ = data.chunkZ;
        this.centerX = data.centerX;
        this.centerZ = data.centerZ;
        this.size = data.size;
        this.resolution = data.resolution;
        this.px = data.px;
        this.heights = data.heights;
        this.minHeight = data.minHeight;
        this.maxHeight = data.maxHeight;
        this.revision = data.revision;
        const extra = (data.channels ?? []).filter(channel => channel.id !== "height");
        this.channels = [
            { id: "height", resolution: data.resolution, values: data.heights },
            ...extra,
        ];
        let bytes = 0;
        for (const channel of this.channels) bytes += channel.values.byteLength;
        this._byteLength = bytes;
    }

    /** Суммарный объём всех каналов; height — только часть. */
    get byteLength() {
        return this._byteLength;
    }

    getChannel(id: WorldFieldChunkChannelId): WorldFieldChunkChannel | null {
        for (const channel of this.channels) {
            if (channel.id === id) return channel;
        }
        return null;
    }

    hasChannel(id: WorldFieldChunkChannelId) {
        return this.getChannel(id) !== null;
    }

    containsWorld(x: number, z: number) {
        const half = this.size * 0.5;
        return (
            x >= this.centerX - half &&
            x <= this.centerX + half &&
            z >= this.centerZ - half &&
            z <= this.centerZ + half
        );
    }

    sampleHeightWorld(x: number, z: number) {
        if (this.heights.length === 0) return 0;

        const half = this.size * 0.5;
        const localX = x - (this.centerX - half);
        const localZ = z - (this.centerZ - half);
        const clampedX = Math.max(0, Math.min(this.size, localX));
        const clampedZ = Math.max(0, Math.min(this.size, localZ));
        const gridX = clampedX / this.px;
        const gridZ = clampedZ / this.px;

        const aIndexX = Math.min(this.resolution - 1, Math.floor(gridX));
        const aIndexZ = Math.min(this.resolution - 1, Math.floor(gridZ));
        const xRatio = Math.max(0, Math.min(1, gridX - aIndexX));
        const zRatio = Math.max(0, Math.min(1, gridZ - aIndexZ));

        const cIndexX = aIndexX + 1;
        const cIndexZ = aIndexZ + 1;

        const bIndexX = xRatio < zRatio ? aIndexX : aIndexX + 1;
        const bIndexZ = xRatio < zRatio ? aIndexZ + 1 : aIndexZ;

        const aHeight = this._heightAt(aIndexX, aIndexZ);
        const bHeight = this._heightAt(bIndexX, bIndexZ);
        const cHeight = this._heightAt(cIndexX, cIndexZ);

        const weightA = xRatio < zRatio ? 1 - zRatio : 1 - xRatio;
        const weightB = xRatio < zRatio ? zRatio - xRatio : xRatio - zRatio;
        const weightC = 1 - weightA - weightB;

        return aHeight * weightA + bHeight * weightB + cHeight * weightC;
    }

    sampleNormalWorld(x: number, z: number, eps = this.px) {
        const safeEps = Math.max(this.px, eps);
        const h = this.sampleHeightWorld(x, z);
        const hx = this.sampleHeightWorld(x + safeEps, z);
        const hz = this.sampleHeightWorld(x, z + safeEps);
        return new Vector3(-(hx - h), safeEps, -(hz - h)).normalize();
    }

    /**
     * Bilinear-выборка любого канала в тех же координатах, что `sampleHeightWorld`.
     * `height` намеренно идёт через триангулярный sampler, чтобы физика и
     * производные каналы читали одну и ту же поверхность. `null` — канала нет.
     */
    sampleChannelAt(id: WorldFieldChunkChannelId, x: number, z: number): number | null {
        if (id === "height") return this.sampleHeightWorld(x, z);
        const channel = this.getChannel(id);
        if (!channel || channel.values.length === 0) return null;

        const resolution = channel.resolution;
        const stride = resolution + 1;
        const half = this.size * 0.5;
        const px = this.size / resolution;
        const localX = Math.max(0, Math.min(this.size, x - (this.centerX - half)));
        const localZ = Math.max(0, Math.min(this.size, z - (this.centerZ - half)));
        const gridX = localX / px;
        const gridZ = localZ / px;
        const x0 = Math.min(resolution - 1, Math.max(0, Math.floor(gridX)));
        const z0 = Math.min(resolution - 1, Math.max(0, Math.floor(gridZ)));
        const tx = Math.max(0, Math.min(1, gridX - x0));
        const tz = Math.max(0, Math.min(1, gridZ - z0));
        const values = channel.values;
        const a = values[z0 * stride + x0];
        const b = values[z0 * stride + x0 + 1];
        const c = values[(z0 + 1) * stride + x0];
        const d = values[(z0 + 1) * stride + x0 + 1];
        const top = a + (b - a) * tx;
        const bottom = c + (d - c) * tx;
        return top + (bottom - top) * tz;
    }

    private _heightAt(x: number, z: number) {
        const width = this.resolution + 1;
        const ix = Math.max(0, Math.min(this.resolution, x));
        const iz = Math.max(0, Math.min(this.resolution, z));
        return this.heights[iz * width + ix] ?? 0;
    }
}
