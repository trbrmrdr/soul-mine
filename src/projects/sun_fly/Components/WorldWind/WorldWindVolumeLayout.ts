import { Vector2, Vector3 } from "three";

import type { WorldField } from "../WorldField/WorldField";
import type { WorldWindHeightReference } from "./WorldWindConfig";

export type WorldWindVolumeLayoutInput = {
    windowChunks: number;
    verticalCells: number;
    minHeight: number;
    maxHeight: number;
    heightReference?: WorldWindHeightReference;
};

const normalizeOdd = (value: number, min: number, max: number) => {
    let result = Math.max(min, Math.min(max, Math.floor(Number(value) || min)));
    if (result % 2 === 0) result = Math.min(max, result + 1);
    return result;
};

/**
 * Логическое XYZ-окно без кадровых аллокаций, общее для частиц и их trace.
 * Это только clipmap визуализации: World Wind остаётся глобальным аналитическим
 * полем и не стримит production-объекты по ячейкам.
 */
export class WorldWindVolumeLayout {
    readonly anchorCell = new Vector3();
    readonly centerCell = new Vector3();
    readonly centerWorld = new Vector3();
    readonly anchorField = new Vector2();

    chunkSize = 1;
    windowChunks = 1;
    verticalCells = 1;
    verticalCellSize = 1;
    heightSpan = 1;
    minWorldY = 0;
    maxWorldY = 1;
    heightReference: WorldWindHeightReference = "world_field";
    activeColumns = 1;
    activeVolumeCells = 1;

    update(
        worldField: WorldField | null,
        anchorWorld: Vector3,
        input: WorldWindVolumeLayoutInput,
    ) {
        this.chunkSize = worldField
            ? Math.max(0.01, Number(worldField.chunkConfig.chunkSize) || 1)
            : 1;
        this.windowChunks = normalizeOdd(input.windowChunks, 1, 31);
        this.verticalCells = normalizeOdd(input.verticalCells, 1, 15);
        this.heightSpan = Math.max(0.001, input.maxHeight - input.minHeight);
        this.verticalCellSize = this.heightSpan / this.verticalCells;
        this.activeColumns = this.windowChunks * this.windowChunks;
        this.activeVolumeCells = this.activeColumns * this.verticalCells;

        if (worldField) {
            worldField.worldToLayoutFieldXZ(anchorWorld.x, anchorWorld.z, this.anchorField);
        }
        else this.anchorField.set(anchorWorld.x, anchorWorld.z);

        this.heightReference = input.heightReference === "anchor_legacy"
            ? "anchor_legacy"
            : "world_field";
        const originY = worldField?.origin.y ?? 0;
        const logicalAnchorY = anchorWorld.y - originY;
        const configuredMidY = (input.minHeight + input.maxHeight) * 0.5;
        const logicalMidY = this.heightReference === "anchor_legacy"
            ? logicalAnchorY + configuredMidY
            : configuredMidY;
        this.anchorCell.set(
            this.anchorField.x / this.chunkSize,
            logicalMidY / this.verticalCellSize,
            this.anchorField.y / this.chunkSize,
        );
        this.centerCell.set(
            Math.floor(this.anchorCell.x + 0.5),
            Math.floor(this.anchorCell.y + 0.5),
            Math.floor(this.anchorCell.z + 0.5),
        );
        if (this.heightReference === "world_field") {
            // The configured world-field slab is fixed, so its Y-entry fade
            // must be symmetric around the discrete layer stack rather than a
            // fractional anchor value derived from min/max.
            this.anchorCell.y = this.centerCell.y;
        }

        // World-field height is an exact configured slab relative to field Y=0.
        // Legacy mode preserves the old snapped slab following Hero/Camera.
        const centerY = this.heightReference === "anchor_legacy"
            ? originY + this.centerCell.y * this.verticalCellSize
            : originY + logicalMidY;
        this.minWorldY = centerY - this.heightSpan * 0.5;
        this.maxWorldY = centerY + this.heightSpan * 0.5;
        if (worldField) {
            worldField.layoutFieldToWorldPosition(
                this.centerCell.x * this.chunkSize,
                this.centerCell.z * this.chunkSize,
                centerY,
                this.centerWorld,
            );
        } else {
            this.centerWorld.set(
                this.centerCell.x * this.chunkSize,
                centerY,
                this.centerCell.z * this.chunkSize,
            );
        }
        return this;
    }
}

export default WorldWindVolumeLayout;
