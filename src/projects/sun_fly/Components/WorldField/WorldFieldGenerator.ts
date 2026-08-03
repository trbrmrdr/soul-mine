import { Vector2 } from "three";
import type { MorphMeshTerrainHeightConfig } from "../MorphMesh/MorphMeshEnvironmentConfig";
import { morphMeshTerrainConfigKey } from "../MorphMesh/MorphMeshEnvironmentConfig";
import { WorldFieldChunk } from "./WorldFieldChunk";
import { WorldFieldChunkBuildJob } from "./WorldFieldChunkBuildJob";
import {
    createWorldFieldChunkCacheKey,
    createWorldFieldGenerationFingerprint,
} from "./WorldFieldGenerationKey";
import type { WorldFieldGenerationConfig } from "./WorldFieldGenerationConfig";
import { normalizeWorldDataWindowSize } from "../../config";


export interface WorldChunkConfig {
    ch_size: number;
    chunkSize: number;
    chunkResolution: number;
    /** Runtime scheduler/cache tuning; не входит в fingerprint данных chunk. */
    generation: WorldFieldGenerationConfig;

    enabled: boolean;
    debugShowGrid: boolean;
    debugShowCenterChunk: boolean;
    debugShowLocalBounds: boolean;
    debugShowSamples: boolean;
    debugShowStartPoints: boolean;
    debugShowTexture: boolean;
}

export type WorldFieldChunkBuildMetadata = {
    readonly requestRevision?: number;
    readonly generationRevision?: number;
    readonly generationFingerprint?: string;
};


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
        // Синхронный путь остаётся эталоном/tests и полностью дренирует тот же
        // resumable job. Production integration не должна вызывать его в кадре.
        const job = this.createChunkBuildJob(
            chunkX,
            chunkZ,
            amplitude,
            frequency,
            config,
            terrain,
        );
        job.stepSamples(job.remainingSamples);
        const chunk = job.finish();
        if (!chunk) throw new Error("WorldField chunk build did not finish");
        return chunk;
    }

    createChunkBuildJob(
        chunkX: number,
        chunkZ: number,
        amplitude: number,
        frequency: number,
        config: WorldChunkConfig,
        terrain: MorphMeshTerrainHeightConfig | null = null,
        metadata: WorldFieldChunkBuildMetadata = {},
    ) {
        const size = Math.max(1, Number(config.chunkSize) || 1);
        const resolution = Math.max(2, Math.floor(Number(config.chunkResolution) || 2));
        const safeAmplitude = Number.isFinite(amplitude) ? amplitude : 0;
        const safeFrequency = Number.isFinite(frequency) ? frequency : 1;
        const terrainSnapshot = terrain?.enabled ? { ...terrain } : null;
        const generationFingerprint = metadata.generationFingerprint
            || this.getGenerationFingerprint(
                safeAmplitude,
                safeFrequency,
                config,
                terrainSnapshot,
            );
        return new WorldFieldChunkBuildJob({
            chunkKey: this.getChunkKey(chunkX, chunkZ),
            cacheKey: createWorldFieldChunkCacheKey(generationFingerprint, chunkX, chunkZ),
            generationFingerprint,
            requestRevision: metadata.requestRevision ?? 0,
            generationRevision: metadata.generationRevision ?? 0,
            chunkRevision: ++this._revision,
            chunkX,
            chunkZ,
            size,
            resolution,
            amplitude: safeAmplitude,
            frequency: safeFrequency,
            terrain: terrainSnapshot,
        });
    }

    getGenerationFingerprint(
        amplitude: number,
        frequency: number,
        config: Pick<WorldChunkConfig, "chunkSize" | "chunkResolution">,
        terrain: MorphMeshTerrainHeightConfig | null = null,
    ) {
        return createWorldFieldGenerationFingerprint({
            chunkSize: config.chunkSize,
            chunkResolution: config.chunkResolution,
            amplitude,
            frequency,
            terrainKey: morphMeshTerrainConfigKey(terrain),
        });
    }

    getChunkKey(chunkX: number, chunkZ: number) {
        return `${chunkX}:${chunkZ}`;
    }

    
    getChunkIndex(worldAxis: number, chunkSize: number) {
        return Math.round(worldAxis / chunkSize);
    }
}
