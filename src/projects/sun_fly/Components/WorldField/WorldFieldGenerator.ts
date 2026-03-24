import { Vector2 } from "three";
import { heightValueStatic } from "../MorphMesh/heightField";
import { WorldFieldChunk } from "./WorldFieldChunk";
import { WorldChunkConfig, WorldChunkWindowMode } from "./WorldFieldTypes";

export class WorldFieldGenerator {
    private _revision = 0;

    buildWindow(centerField: Vector2, amplitude: number, frequency: number, config: WorldChunkConfig) {
        const windowSize = this.getWindowSize(config.windowMode);
        const radius = Math.floor(windowSize * 0.5);
        const centerChunkX = this.getChunkIndex(centerField.x, config.chunkSize);
        const centerChunkZ = this.getChunkIndex(centerField.y, config.chunkSize);
        const chunks: WorldFieldChunk[] = [];

        for (let z = -radius; z <= radius; z++) {
            for (let x = -radius; x <= radius; x++) {
                chunks.push(
                    this.buildChunk(
                        centerChunkX + x,
                        centerChunkZ + z,
                        amplitude,
                        frequency,
                        config,
                    )
                );
            }
        }

        return {
            centerChunkX,
            centerChunkZ,
            windowSize,
            chunks,
        };
    }

    buildChunk(chunkX: number, chunkZ: number, amplitude: number, frequency: number, config: WorldChunkConfig) {
        const size = Math.max(1, Number(config.chunkSize) || 1);
        const resolution = Math.max(2, Math.floor(Number(config.chunkResolution) || 2));
        const px = size / resolution;
        const centerX = chunkX * size;
        const centerZ = chunkZ * size;
        const half = size * 0.5;
        const heights = new Float32Array((resolution + 1) * (resolution + 1));

        for (let iz = 0; iz <= resolution; iz++) {
            const fieldZ = centerZ - half + iz * px;
            for (let ix = 0; ix <= resolution; ix++) {
                const fieldX = centerX - half + ix * px;
                heights[iz * (resolution + 1) + ix] = heightValueStatic(fieldX, fieldZ, amplitude, frequency);
            }
        }

        return new WorldFieldChunk({
            key: this.getChunkKey(chunkX, chunkZ),
            chunkX,
            chunkZ,
            centerX,
            centerZ,
            size,
            resolution,
            px,
            heights,
            ready: true,
            revision: ++this._revision,
        });
    }

    getChunkKey(chunkX: number, chunkZ: number) {
        return `${chunkX}:${chunkZ}`;
    }

    getWindowSize(mode: WorldChunkWindowMode) {
        if (mode === "3x3") return 3;
        if (mode === "5x5") return 5;
        return 1;
    }

    getChunkIndex(worldAxis: number, chunkSize: number) {
        return Math.round(worldAxis / chunkSize);
    }
}
