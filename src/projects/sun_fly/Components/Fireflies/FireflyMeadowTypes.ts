export const FIREFLY_MEADOW_OWNER_ID = "fireflies" as const;
export const FIREFLY_MEADOW_LAYER_ID = "meadows" as const;

/**
 * Каноническая authored-конфигурация каталога лугов. Здесь намеренно нет
 * production Enable, Camera/LOD, времени и параметров GPU-частиц.
 */
export type FireflyMeadowLayoutConfig = {
    readonly seed: number;
    /** Размер крупных пятен луга в единицах canonical base cells. */
    readonly noiseScaleCells: number;
    /** Доля поля, занимаемая лугами: 0 — пусто, 1 — почти всё поле. */
    readonly coverage: number;
    /** Мягкость границы authored-пятен. */
    readonly softness: number;
    /** Число логических cluster slots, а не число визуальных светлячков. */
    readonly clustersPerCell: number;
    /** Безопасный отступ стабильной точки кластера от края ячейки, 0..0.49. */
    readonly clusterInset: number;
    /** Нижняя authored-высота кластера над surface в долях base cell. */
    readonly clusterHeightMinCells: number;
    /** Верхняя authored-высота кластера над surface в долях base cell. */
    readonly clusterHeightMaxCells: number;
};

/** Стабильная identity canonical surface cell. */
export type FireflyMeadowCellId = {
    readonly cellX: number;
    readonly cellZ: number;
};

/** Стабильная identity логического кластера внутри canonical surface cell. */
export type FireflyClusterId = FireflyMeadowCellId & {
    readonly clusterSlot: number;
};

export type FireflyMeadowBounds = {
    readonly minX: number;
    readonly minZ: number;
    readonly maxX: number;
    readonly maxZ: number;
};

/** Caller-owned scratch, который нейтральный habitat port заполняет без allocation. */
export type FireflyMeadowHabitatSample = {
    habitat: number;
    surfaceY: number;
};

/**
 * Нейтральный read-only порт authored-мира и habitat.
 *
 * Fireflies не знает о production Grass records, retained chunks или renderer-е.
 * Реальный composition root позднее может адаптировать любой канонический habitat
 * к этому минимальному контракту. Метод пишет только в caller-owned scratch.
 */
export interface FireflyMeadowWorldHabitatPort {
    readonly available: boolean;
    readonly unavailableReason: string;
    readonly authoredRevision: string | number;
    readonly originX: number;
    readonly originY: number;
    readonly originZ: number;
    sampleAuthoredHabitat(
        cellX: number,
        cellZ: number,
        centerX: number,
        centerZ: number,
        target: FireflyMeadowHabitatSample,
    ): boolean;
}

type MutableFireflyMeadowCellId = {
    -readonly [Key in keyof FireflyMeadowCellId]: FireflyMeadowCellId[Key];
};

type MutableFireflyClusterId = {
    -readonly [Key in keyof FireflyClusterId]: FireflyClusterId[Key];
};

/** Переиспользуемый mutable scratch; наружу visitors получают его как Readonly. */
export type FireflyMeadowCellSample = MutableFireflyMeadowCellId & {
    id: string;
    centerX: number;
    centerY: number;
    centerZ: number;
    meadowNoise: number;
    habitat: number;
    density: number;
};

/** Переиспользуемый mutable scratch; это не retained production record. */
export type FireflyClusterSample = MutableFireflyClusterId & {
    id: string;
    centerX: number;
    centerY: number;
    centerZ: number;
    density: number;
};

export const UNAVAILABLE_FIREFLY_MEADOW_WORLD_HABITAT_PORT: FireflyMeadowWorldHabitatPort =
    Object.freeze({
        available: false,
        unavailableReason: "Canonical Fireflies world/habitat port не подключён.",
        authoredRevision: "unavailable",
        originX: 0,
        originY: 0,
        originZ: 0,
        sampleAuthoredHabitat: () => false,
    });
