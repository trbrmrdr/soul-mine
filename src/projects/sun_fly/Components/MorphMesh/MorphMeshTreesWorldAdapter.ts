import { Vector2 } from "three";
import type { Vector3 } from "three";

import { getChunkWindowWidth } from "../ChunkHelper";
import {
    normalizeWorldDataWindowSize,
    WORLD_DATA_WINDOW_LIMITS,
} from "../../config";
import type { ProductionFocusWorldField } from "../WorldField/ProductionFocus";
import {
    TREES_STATIC_WORLD_CONTEXT,
    type TreesAuthoredWorldPort,
    type TreesChunkWindowState,
    type TreesWorldChunkView,
    type TreesWorldContext,
} from "../WorldVisualLab/TreesWorldContext";
import type { MorphMesh } from "./MorphMesh";
import { morphMeshTerrainConfigKey } from "./MorphMeshEnvironmentConfig";
import { resolveMorphSurfaceAnchor } from "./MorphMeshSurfaceAnchor";

/** Production-мост MorphMesh/WorldField к узкому world-port деревьев. */
export class MorphMeshTreesWorldAdapter implements TreesWorldContext {
    readonly kind = "trees_world_context" as const;
    readonly authored: TreesAuthoredWorldPort;

    constructor(private readonly _source: MorphMesh) {
        const source = this._source;
        this.authored = {
            get available() {
                return source.worldField != null;
            },
            get unavailableReason() {
                return source.worldField ? null : "WorldField authored sampler недоступен";
            },
            get originX() {
                return source.worldField?.origin.x ?? 0;
            },
            get originY() {
                return source.worldField?.origin.y ?? 0;
            },
            get originZ() {
                return source.worldField?.origin.z ?? 0;
            },
            get canonicalChunkSize() {
                return Math.max(
                    1,
                    Number(source.worldField?.chunkConfig.chunkSize) || 1,
                );
            },
            get cameraIndependentRevision() {
                const worldField = source.worldField;
                if (!worldField) return "trees-authored-world:unavailable";
                const height = worldField.getAuthoredHeightParams();
                return [
                    "trees-authored-world-v1",
                    worldField.origin.x,
                    worldField.origin.y,
                    worldField.origin.z,
                    Math.max(1, Number(worldField.chunkConfig.chunkSize) || 1),
                    Number(height.amplitude).toFixed(6),
                    Number(height.frequency).toFixed(6),
                    morphMeshTerrainConfigKey(height.terrain),
                    worldField.getAuthoredGroundHeightMaskKey(),
                ].join("|");
            },
            sampleStaticHeightField: (fieldX, fieldZ) => (
                source.worldField?.sampleStaticHeightField(fieldX, fieldZ) ?? 0
            ),
            sampleStaticGroundHeightMaskAtField: (fieldX, fieldZ) => (
                source.worldField?.sampleStaticGroundHeightMaskAtField(fieldX, fieldZ) ?? 1
            ),
        };
    }

    get available() {
        return this._source.worldField != null;
    }

    get unavailableReason() {
        return this._source.worldField ? null : "WorldField недоступен";
    }

    getWindowWidth(chSize: number) {
        const worldField = this._source.worldField;
        return worldField
            ? getChunkWindowWidth(worldField, chSize, 1)
            : TREES_STATIC_WORLD_CONTEXT.getWindowWidth(chSize);
    }

    getChunkWindowState(out: TreesChunkWindowState) {
        const worldField = this._source.worldField;
        if (!worldField) return TREES_STATIC_WORLD_CONTEXT.getChunkWindowState(out);
        out.chunkSize = Math.max(1, Number(worldField.chunkConfig.chunkSize) || 1);
        out.windowSize = Math.max(1, Math.floor(Number(worldField.chunkDebug.windowSize) || 1));
        out.centerChunkX = Number(worldField.chunkDebug.centerChunkX) || 0;
        out.centerChunkZ = Number(worldField.chunkDebug.centerChunkZ) || 0;
        // Continuous production data center F = canonical Hero + autonomous
        // sampling phase. centerChunk остаётся snapped реально собранным окном.
        // chunkDebug.centerFieldX/Z обновляется только при rebuild (ступенькой
        // раз в клетку) и делал старый Grid Anchor hero ≡ world; кусочно-постоянный
        // центр также смещал до целого чанка Center Exclusion, edge fade и
        // baseY-сэмплинг. centerChunkX/Z намеренно остаются из chunkDebug: они
        // обязаны совпадать с реально собранным окном.
        worldField.getDataWindowCenterField(this._continuousCenterField);
        out.centerFieldX = Number(this._continuousCenterField.x) || 0;
        out.centerFieldZ = Number(this._continuousCenterField.y) || 0;
        return out;
    }

    private readonly _continuousCenterField = new Vector2();

    forEachChunk(visitor: (chunk: TreesWorldChunkView) => void) {
        const worldField = this._source.worldField;
        if (!worldField) {
            TREES_STATIC_WORLD_CONTEXT.forEachChunk(visitor);
            return;
        }
        worldField.activeChunks.forEach(visitor);
    }

    ensureMinimumChunkRadius(radius: number) {
        const worldField = this._source.worldField;
        const parsedRadius = Number(radius);
        if (!worldField || !Number.isFinite(parsedRadius)) return false;
        const safeRadius = Math.max(0, Math.floor(parsedRadius));
        const requestedWindow = Math.min(
            WORLD_DATA_WINDOW_LIMITS.max,
            safeRadius * 2 + 1,
        );
        const currentWindow = normalizeWorldDataWindowSize(worldField.chunkConfig.ch_size);
        const requiredWindow = normalizeWorldDataWindowSize(requestedWindow, currentWindow);
        if (currentWindow >= requiredWindow) return false;
        worldField.chunkConfig.ch_size = requiredWindow;
        worldField.saveWorldChunkConfig();
        worldField.rebuildChunkWindow();
        return true;
    }

    getOriginPosition(out: Vector3) {
        const worldField = this._source.worldField;
        return worldField
            ? out.copy(worldField.origin)
            : TREES_STATIC_WORLD_CONTEXT.getOriginPosition(out);
    }

    getAnchorPosition(out: Vector3) {
        const focus = this._source.worldField?.getProductionFocusLocalRenderPosition(out);
        // Surface-only anchor for legacy dust/cloud/surface and calibration.
        // Ground TreeChunkLodRenderer owns its separate stable origin + XZ flow.
        return resolveMorphSurfaceAnchor(out, focus, this._source.position);
    }

    getFlowOffset(out: Vector3) {
        const worldField = this._source.worldField;
        return worldField
            ? worldField.getDataFieldShiftWorld(1, out)
            : TREES_STATIC_WORLD_CONTEXT.getFlowOffset(out);
    }

    fieldToWorldPosition(fieldX: number, fieldZ: number, y: number, out: Vector3) {
        const worldField = this._source.worldField;
        return worldField
            ? worldField.dataFieldToWorldPosition(fieldX, fieldZ, y, out)
            : TREES_STATIC_WORLD_CONTEXT.fieldToWorldPosition(fieldX, fieldZ, y, out);
    }

    sampleHeightWorld(position: Vector3) {
        return this._source.worldField?.sampleHeightWorld(position) ?? 0;
    }

    sampleHeightField(fieldX: number, fieldZ: number) {
        return this._source.worldField?.sampleHeightField(fieldX, fieldZ) ?? 0;
    }

    sampleNormalField(
        fieldX: number,
        fieldZ: number,
        eps: number,
        out: Vector3,
    ) {
        const worldField = this._source.worldField;
        return worldField
            ? worldField.sampleNormalField(fieldX, fieldZ, eps, out)
            : TREES_STATIC_WORLD_CONTEXT.sampleNormalField(fieldX, fieldZ, eps, out);
    }

    isGroundHeightMaskAvailable() {
        return this._source.worldField?.isGroundHeightMaskEnabled() === true;
    }

    getGroundHeightMaskRevision() {
        return this._source.worldField?.getGroundHeightMaskKey() ?? "off";
    }

    // Trees переведены на каналы чанка (этап 1 матрицы слоёв): ground mask и
    // raw density читаются из опубликованного data snapshot, вне окна —
    // точечная аналитика того же рецепта. Grass остаётся на старом sampler.
    sampleGroundHeightMaskAtField(fieldX: number, fieldZ: number) {
        return this._source.worldField?.sampleGroundMaskChannelAtField(fieldX, fieldZ) ?? 1;
    }

    sampleTreeDensityRawAtField(fieldX: number, fieldZ: number) {
        return this._source.worldField?.sampleTreeDensityRawChannelAtField(fieldX, fieldZ) ?? null;
    }

    getBiome() {
        return this._source.config.environment.biome === "desert"
            ? "desert" as const
            : "temperate" as const;
    }

    getMetersPerWorldUnit() {
        return Math.max(
            0.001,
            Number(this._source.config.environment.scale.meters_per_unit) || 1,
        );
    }

    // Узкий WorldVolumeGrid-порт того же WorldField для canonical ProductionFocus.
    // Concrete WorldField в Trees не течёт: ProductionFocus.sample читает только
    // chunkConfig.chunkSize / origin / worldToLayoutFieldXZ. Камера не участвует.
    getProductionFocusWorldField(): ProductionFocusWorldField | null {
        return this._source.worldField ?? null;
    }
}

export function createMorphMeshTreesWorldContext(source: MorphMesh) {
    return new MorphMeshTreesWorldAdapter(source);
}
