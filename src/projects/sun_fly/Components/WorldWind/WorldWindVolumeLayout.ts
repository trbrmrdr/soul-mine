import { Vector2, Vector3 } from "three";

import type { WorldField } from "../WorldField/WorldField";

export type WorldWindVolumeLayoutInput = {
    windowChunks: number;
    verticalCells: number;
    minHeight: number;
    maxHeight: number;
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

        if (worldField) worldField.worldToFieldPosition(anchorWorld, this.anchorField);
        else this.anchorField.set(anchorWorld.x, anchorWorld.z);

        const logicalAnchorY = anchorWorld.y - (worldField?.origin.y ?? 0);
        const logicalMidY = logicalAnchorY + (input.minHeight + input.maxHeight) * 0.5;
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

        const centerY = (worldField?.origin.y ?? 0)
            + this.centerCell.y * this.verticalCellSize;
        if (worldField) {
            worldField.fieldToWorldPosition(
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
