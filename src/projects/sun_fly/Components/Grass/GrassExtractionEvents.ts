export const GRASS_EXTRACTION_EVENT_CAPACITY = 256;

export type GrassExtractionEventBatch = {
    readonly count: number;
    readonly fieldX: Float32Array;
    readonly fieldZ: Float32Array;
    readonly amountArea: Float32Array;
    readonly colorR: number;
    readonly colorG: number;
    readonly colorB: number;
    readonly overflowMerged: number;
};

const finiteOr = (value: number, fallback = 0) => Number.isFinite(value) ? value : fallback;

export const shouldEmitGrassExtraction = (
    previousStrength: number,
    nextStrength: number,
    threshold: number,
) => {
    const edge = Math.max(0, Math.min(1, finiteOr(threshold)));
    return finiteOr(previousStrength) < edge && finiteOr(nextStrength) >= edge;
};

/**
 * Frame-local extraction-буфер фиксированной ёмкости принадлежит Grass.
 * Overflow сливается в последнюю запись: amount сохраняется без безграничного
 * списка событий при плотном контакте.
 */
export class GrassExtractionEventBuffer implements GrassExtractionEventBatch {
    readonly fieldX: Float32Array;
    readonly fieldZ: Float32Array;
    readonly amountArea: Float32Array;
    count = 0;
    colorR = 1;
    colorG = 1;
    colorB = 1;
    overflowMerged = 0;

    constructor(readonly capacity = GRASS_EXTRACTION_EVENT_CAPACITY) {
        const safeCapacity = Math.max(1, Math.floor(Number(capacity) || 1));
        this.fieldX = new Float32Array(safeCapacity);
        this.fieldZ = new Float32Array(safeCapacity);
        this.amountArea = new Float32Array(safeCapacity);
    }

    beginFrame(colorR: number, colorG: number, colorB: number) {
        this.count = 0;
        this.overflowMerged = 0;
        this.colorR = Math.max(0, finiteOr(colorR, 1));
        this.colorG = Math.max(0, finiteOr(colorG, 1));
        this.colorB = Math.max(0, finiteOr(colorB, 1));
    }

    push(fieldX: number, fieldZ: number, amountArea: number) {
        const amount = Math.max(0, finiteOr(amountArea));
        if (amount <= 0) return false;

        if (this.count < this.fieldX.length) {
            const index = this.count++;
            this.fieldX[index] = finiteOr(fieldX);
            this.fieldZ[index] = finiteOr(fieldZ);
            this.amountArea[index] = amount;
            return true;
        }

        const index = this.fieldX.length - 1;
        const previousAmount = Math.max(0, this.amountArea[index]);
        const combinedAmount = previousAmount + amount;
        if (combinedAmount > 0) {
            this.fieldX[index] = (
                this.fieldX[index] * previousAmount + finiteOr(fieldX) * amount
            ) / combinedAmount;
            this.fieldZ[index] = (
                this.fieldZ[index] * previousAmount + finiteOr(fieldZ) * amount
            ) / combinedAmount;
            this.amountArea[index] = combinedAmount;
        }
        this.overflowMerged += 1;
        return true;
    }
}
