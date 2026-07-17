export type GrassNumericInterval = {
    min: number;
    max: number;
};

export const evaluateGrassPressure = (value: number, range: GrassNumericInterval) => {
    const min = Math.min(range.min, range.max);
    const max = Math.max(range.min, range.max);
    if (max - min <= 0.00001) return value >= max ? 1 : 0;
    const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
    return t * t * (3 - 2 * t);
};
