import { SUN_FLY_STORAGE_KEYS } from "../../RuntimeConfig/SunFlyStorageKeys";

export const WORLD_RECIPE_STORAGE_KEY = SUN_FLY_STORAGE_KEYS.worldRecipe;

export type WorldRecipeIslandType = "balanced" | "plateau" | "spire";

/**
 * WorldRecipe (W2.4): документ-рецепт мира. Хранит ПАРАМЕТРЫ детерминированных
 * функций (seeds, плотности, старт героя), а не пиксели; и карта, и игра читают
 * один и тот же рецепт. Применение идёт только через публичные apply-пути
 * владельцев; owner без такого пути честно попадает в skipped с причиной.
 */
export type WorldRecipeConfig = {
    schemaVersion: 1;
    name: string;
    /** Live-режим: изменение поля сразу применяет рецепт к миру (на event.last). */
    live_apply: boolean;
    seeds: {
        terrain: number;
        grass_density: number;
        tree_density: number;
        island: number;
    };
    island: {
        density: number;
        spacing_cells: number;
        island_type: WorldRecipeIslandType;
    };
    hero_start: {
        x: number;
        y: number;
        z: number;
        yaw_deg: number;
    };
};

export function createWorldRecipeConfig(): WorldRecipeConfig {
    return {
        schemaVersion: 1,
        name: "world-01",
        live_apply: false,
        seeds: {
            terrain: 1737,
            grass_density: 37,
            tree_density: 731,
            island: 1337,
        },
        island: {
            density: 0.22,
            spacing_cells: 3,
            island_type: "balanced",
        },
        hero_start: { x: 0, y: 2, z: 0, yaw_deg: 0 },
    };
}

const finite = (value: unknown, fallback: number) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
};

const int = (value: unknown, fallback: number, min: number, max: number) => (
    Math.max(min, Math.min(max, Math.round(finite(value, fallback))))
);

export function normalizeWorldRecipeConfigInPlace(config: WorldRecipeConfig) {
    const defaults = createWorldRecipeConfig();
    config.schemaVersion = 1;
    config.name = String(config.name ?? defaults.name).slice(0, 48) || defaults.name;
    config.live_apply = config.live_apply === true;
    if (!config.seeds || typeof config.seeds !== "object") config.seeds = { ...defaults.seeds };
    config.seeds.terrain = int(config.seeds.terrain, defaults.seeds.terrain, 1, 999999);
    config.seeds.grass_density = int(config.seeds.grass_density, defaults.seeds.grass_density, 0, 9999);
    config.seeds.tree_density = int(config.seeds.tree_density, defaults.seeds.tree_density, 0, 999999);
    config.seeds.island = int(config.seeds.island, defaults.seeds.island, -2147483648, 2147483647);
    if (!config.island || typeof config.island !== "object") config.island = { ...defaults.island };
    config.island.density = Math.max(0, Math.min(1, finite(config.island.density, defaults.island.density)));
    config.island.spacing_cells = int(config.island.spacing_cells, defaults.island.spacing_cells, 1, 12);
    config.island.island_type = config.island.island_type === "plateau" || config.island.island_type === "spire"
        ? config.island.island_type
        : "balanced";
    if (!config.hero_start || typeof config.hero_start !== "object") {
        config.hero_start = { ...defaults.hero_start };
    }
    config.hero_start.x = finite(config.hero_start.x, defaults.hero_start.x);
    config.hero_start.y = finite(config.hero_start.y, defaults.hero_start.y);
    config.hero_start.z = finite(config.hero_start.z, defaults.hero_start.z);
    config.hero_start.yaw_deg = finite(config.hero_start.yaw_deg, defaults.hero_start.yaw_deg);
    return config;
}

/**
 * Узкие структурные порты мира: рецепт не импортирует классы владельцев.
 * Отсутствующий порт означает честный skip соответствующего поля.
 */
export type WorldRecipeWorldPorts = {
    readTerrainSeed?: () => number;
    applyTerrainSeed?: (seed: number) => void;
    readGrassDensitySeed?: () => number;
    readTreeDensitySeed?: () => number;
    readIsland?: () => {
        seed: number;
        density: number;
        spacing_cells: number;
        island_type: string;
    };
    applyIsland?: (patch: {
        seed: number;
        density: number;
        spacingCells: number;
        islandType: WorldRecipeIslandType;
    }) => void;
    readHeroStart?: () => { x: number; y: number; z: number; yaw_deg: number } | null;
};

export type WorldRecipeActionReport = {
    applied: string[];
    skipped: string[];
};

/** Считывает текущие значения мира в рецепт; возвращает список захваченного. */
export function captureWorldRecipe(
    config: WorldRecipeConfig,
    ports: WorldRecipeWorldPorts,
): WorldRecipeActionReport {
    const applied: string[] = [];
    const skipped: string[] = [];
    if (ports.readTerrainSeed) {
        config.seeds.terrain = ports.readTerrainSeed();
        applied.push("terrain seed");
    } else skipped.push("terrain seed");
    if (ports.readGrassDensitySeed) {
        config.seeds.grass_density = ports.readGrassDensitySeed();
        applied.push("grass seed");
    } else skipped.push("grass seed");
    if (ports.readTreeDensitySeed) {
        config.seeds.tree_density = ports.readTreeDensitySeed();
        applied.push("tree seed");
    } else skipped.push("tree seed");
    if (ports.readIsland) {
        const island = ports.readIsland();
        config.seeds.island = island.seed;
        config.island.density = island.density;
        config.island.spacing_cells = island.spacing_cells;
        config.island.island_type = island.island_type === "plateau" || island.island_type === "spire"
            ? island.island_type
            : "balanced";
        applied.push("island");
    } else skipped.push("island");
    if (ports.readHeroStart) {
        const start = ports.readHeroStart();
        if (start) {
            config.hero_start.x = start.x;
            config.hero_start.y = start.y;
            config.hero_start.z = start.z;
            // Порт может не знать курс (NaN) — тогда прежний yaw сохраняется.
            if (Number.isFinite(start.yaw_deg)) config.hero_start.yaw_deg = start.yaw_deg;
            applied.push("hero start");
        }
    }
    normalizeWorldRecipeConfigInPlace(config);
    return { applied, skipped };
}

/**
 * Применяет рецепт к миру через публичные патчи владельцев. v1 применяет
 * IslandField (applyQuickPatch); seeds Morph/Grass/Trees ждут owner-патчей
 * своих паспортов. hero_start не является live-патчем Apply: его применяет
 * только явная canonical-команда Move Hero to start / Move Hero in World.
 */
export function applyWorldRecipe(
    config: WorldRecipeConfig,
    ports: WorldRecipeWorldPorts,
): WorldRecipeActionReport {
    const applied: string[] = [];
    const skipped: string[] = [];
    if (ports.applyTerrainSeed) {
        ports.applyTerrainSeed(config.seeds.terrain);
        applied.push("terrain seed");
    } else skipped.push("terrain seed (owner patch недоступен)");
    if (ports.applyIsland) {
        ports.applyIsland({
            seed: config.seeds.island,
            density: config.island.density,
            spacingCells: config.island.spacing_cells,
            islandType: config.island.island_type,
        });
        applied.push("island");
    } else skipped.push("island (owner patch недоступен)");
    skipped.push("grass/tree seeds (owner seed-патчи появятся их паспортами)");
    skipped.push("hero start (только явная Move Hero to start)");
    return { applied, skipped };
}
