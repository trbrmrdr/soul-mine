import type {
    SurfaceVerticalLod,
    SurfaceVerticalLodConfig,
} from "./WorldTransitionTypes";

const SURFACE_VERTICAL_LODS: readonly SurfaceVerticalLod[] = ["near", "fit", "far", "off"];

export const clamp01 = (value: number) => Math.max(0, Math.min(1, Number(value) || 0));

export const smootherstep01 = (value: number) => {
    const t = clamp01(value);
    return t * t * t * (t * (t * 6 - 15) + 10);
};

const normalizedDistance = (value: number) => Math.max(0, Math.abs(Number(value) || 0));

const lodIndex = (lod: SurfaceVerticalLod) => {
    const index = SURFACE_VERTICAL_LODS.indexOf(lod);
    return index >= 0 ? index : 0;
};

const lodBoundaryAfter = (index: number, config: SurfaceVerticalLodConfig) => {
    if (index === 0) return config.near_end_cells;
    if (index === 1) return config.fit_end_cells;
    return config.far_end_cells;
};

export const classifySurfaceVerticalLod = (
    distanceCells: number,
    config: SurfaceVerticalLodConfig,
): SurfaceVerticalLod => {
    const distance = normalizedDistance(distanceCells);
    if (distance <= config.near_end_cells) return "near";
    if (distance <= config.fit_end_cells) return "fit";
    if (distance <= config.far_end_cells) return "far";
    return "off";
};

/**
 * Переключатель tier с гистерезисом Шмитта. Большой скачок высоты может пройти
 * несколько tier за один детерминированный update, а малые колебания внутри
 * мёртвой зоны не меняют tier.
 */
export const resolveSurfaceVerticalLod = (
    distanceCells: number,
    previous: SurfaceVerticalLod,
    config: SurfaceVerticalLodConfig,
): SurfaceVerticalLod => {
    const distance = normalizedDistance(distanceCells);
    const hysteresis = Math.max(0, Number(config.hysteresis_cells) || 0);
    let index = lodIndex(previous);

    while (index < SURFACE_VERTICAL_LODS.length - 1
        && distance > lodBoundaryAfter(index, config) + hysteresis) {
        index += 1;
    }
    while (index > 0 && distance < lodBoundaryAfter(index - 1, config) - hysteresis) {
        index -= 1;
    }
    return SURFACE_VERTICAL_LODS[index];
};

/** Непрерывный visibility-порт для будущего потребителя surface-shell. */
export const computeSurfaceRepresentationWeight = (
    distanceCells: number,
    config: SurfaceVerticalLodConfig,
) => {
    const distance = normalizedDistance(distanceCells);
    const span = Math.max(0.0001, config.far_end_cells - config.fit_end_cells);
    return 1 - smootherstep01((distance - config.fit_end_cells) / span);
};

/**
 * Оценка screen-space error одного интервала height-sample. Функция не выбирает
 * tier рендера, а даёт будущим владельцам terrain одну общую метрику.
 */
export const computeProjectedSampleErrorPx = ({
    baseCellSize,
    samplesPerCell,
    distance,
    viewportHeight,
    verticalFovRadians,
}: {
    baseCellSize: number;
    samplesPerCell: number;
    distance: number;
    viewportHeight: number;
    verticalFovRadians: number;
}) => {
    const safeCellSize = Math.max(0.0001, Number(baseCellSize) || 1);
    const safeSamples = Math.max(1, Number(samplesPerCell) || 1);
    const safeDistance = Math.max(0.0001, Number(distance) || 1);
    const safeHeight = Math.max(1, Number(viewportHeight) || 1);
    const safeFov = Math.max(0.001, Math.min(Math.PI - 0.001, Number(verticalFovRadians) || Math.PI / 3));
    const pixelsPerWorldUnit = safeHeight / (2 * Math.tan(safeFov * 0.5) * safeDistance);
    return (safeCellSize / safeSamples) * pixelsPerWorldUnit;
};
