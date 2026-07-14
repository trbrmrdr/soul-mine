import { Vector2 } from "three";
import { prepareHeightSampler } from "../MorphMesh/heightField";
import type { MorphMeshTerrainHeightConfig } from "../MorphMesh/MorphMeshEnvironmentConfig";
import { WorldFieldChunk } from "./WorldFieldChunk";
import { normalizeWorldDataWindowSize } from "../../config";


export interface WorldChunkConfig {
    ch_size: number;
    chunkSize: number;
    chunkResolution: number;

    enabled: boolean;
    debugShowGrid: boolean;
    debugShowCenterChunk: boolean;
    debugShowLocalBounds: boolean;
    debugShowSamples: boolean;
    debugShowStartPoints: boolean;
    debugShowTexture: boolean;
}


export class WorldFieldGenerator {
    private _revision = 0;

    getWindowLayout(centerField: Vector2, config: WorldChunkConfig) {
        const windowSize = normalizeWorldDataWindowSize(config.ch_size);
        const radius = Math.floor(windowSize * 0.5);
        const centerChunkX = this.getChunkIndex(centerField.x, config.chunkSize);
        const centerChunkZ = this.getChunkIndex(centerField.y, config.chunkSize);
        const coords: { chunkX: number; chunkZ: number; }[] = [];

        for (let z = -radius; z <= radius; z++) {
            for (let x = -radius; x <= radius; x++) {
                coords.push({
                    chunkX: centerChunkX + x,
                    chunkZ: centerChunkZ + z,
                });
            }
        }

        return {
            centerChunkX,
            centerChunkZ,
            windowSize,
            coords,
        };
    }

    buildWindow(centerField: Vector2, amplitude: number, frequency: number, config: WorldChunkConfig) {
        const layout = this.getWindowLayout(centerField, config);
        const chunks: WorldFieldChunk[] = [];

        layout.coords.forEach(coord => {
            chunks.push(
                this.buildChunk(
                    coord.chunkX,
                    coord.chunkZ,
                    amplitude,
                    frequency,
                    config,
                )
            );
        });

        return {
            centerChunkX: layout.centerChunkX,
            centerChunkZ: layout.centerChunkZ,
            windowSize: layout.windowSize,
            chunks,
        };
    }

    buildChunk(
        chunkX: number,
        chunkZ: number,
        amplitude: number,
        frequency: number,
        config: WorldChunkConfig,
        terrain: MorphMeshTerrainHeightConfig | null = null,
    ) {
        const size = Math.max(1, Number(config.chunkSize) || 1);
        const resolution = Math.max(2, Math.floor(Number(config.chunkResolution) || 2));
        const px = size / resolution;
        const centerX = chunkX * size;
        const centerZ = chunkZ * size;
        const half = size * 0.5;
        const heights = new Float32Array((resolution + 1) * (resolution + 1));

        // Все неизменные коэффициенты высоты готовятся один раз до циклов;
        // внутри циклов sample() не аллоцирует.
        const sampler = prepareHeightSampler(amplitude, frequency, terrain);

        for (let iz = 0; iz <= resolution; iz++) {
            const fieldZ = centerZ - half + iz * px;
            const row = iz * (resolution + 1);
            for (let ix = 0; ix <= resolution; ix++) {
                const fieldX = centerX - half + ix * px;
                heights[row + ix] = sampler.sample(fieldX, fieldZ);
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
            revision: ++this._revision,
        });
    }

    getChunkKey(chunkX: number, chunkZ: number) {
        return `${chunkX}:${chunkZ}`;
    }

    
    getChunkIndex(worldAxis: number, chunkSize: number) {
        return Math.round(worldAxis / chunkSize);
    }
}
