export const SUN_FLY_STORAGE_KEYS = {
    cloudField: "cloud_field_config",
    debugMapDock: "debug_map_dock_config",
    energyFlow: "energy_flow_config",
    falseEarthSky: "false_earth_sky_config",
    grass: "gras_config",
    grassReference: "grass_reference_config",
    heroSpirit: "hero_spirit_config",
    islandField: "island_field_config",
    roses: "roses_config",
    worldMap: "world_map_config",
    worldRecipe: "world_recipe",
    worldWind: "world_wind_config",
} as const;

export function getSunFlyCharacterStorageKey(characterId: string, key: string) {
    return `character-${String(characterId || "").trim()}-${String(key || "").trim()}`;
}

type SunFlyStorageKeyMigration = {
    key: string;
    legacyKeys: readonly string[];
};

/** Последний alias идёт первым, чтобы старое значение без суффикса не перекрыло актуальные данные. */
export const SUN_FLY_STORAGE_KEY_MIGRATIONS: readonly SunFlyStorageKeyMigration[] = [
    {
        key: SUN_FLY_STORAGE_KEYS.cloudField,
        legacyKeys: ["cloud_field_config_v2"],
    },
    {
        key: SUN_FLY_STORAGE_KEYS.debugMapDock,
        legacyKeys: ["debug_map_dock_config_v1"],
    },
    {
        key: SUN_FLY_STORAGE_KEYS.energyFlow,
        legacyKeys: ["energy_flow_config_v1"],
    },
    {
        key: SUN_FLY_STORAGE_KEYS.heroSpirit,
        legacyKeys: [
            "hero_spirit_config_v5",
            "hero_spirit_config_v4",
            "hero_spirit_config_v3",
            "hero_spirit_config_v2",
            "hero_spirit_config_v1",
        ],
    },
    {
        key: SUN_FLY_STORAGE_KEYS.islandField,
        legacyKeys: ["island_field_config_v1"],
    },
    {
        key: SUN_FLY_STORAGE_KEYS.worldMap,
        legacyKeys: ["world_map_config_v1"],
    },
    {
        key: SUN_FLY_STORAGE_KEYS.worldRecipe,
        legacyKeys: ["world_recipe_v1"],
    },
    {
        key: SUN_FLY_STORAGE_KEYS.worldWind,
        legacyKeys: ["world_wind_config_v1"],
    },
];

export const SUN_FLY_REMOVED_STORAGE_KEYS = [
    "color_energy_config_v1",
    "hero_lab_base_camera_v1",
    "sky_layers_lab_base_camera_v1",
    "space_flight_field_config_v2",
    "space_flight_field_config_v3",
    "world_transition_config_v1",
] as const;

export function normalizeSunFlyStorageKeys<T>(snapshot: Record<string, T>) {
    const normalized: Record<string, T> = { ...snapshot };
    const hasOwn = (key: string) => Object.prototype.hasOwnProperty.call(normalized, key);

    SUN_FLY_STORAGE_KEY_MIGRATIONS.forEach(({ key, legacyKeys }) => {
        const latestKey = legacyKeys.find(hasOwn);
        if (latestKey) normalized[key] = normalized[latestKey];
        legacyKeys.forEach((legacyKey) => delete normalized[legacyKey]);
    });
    SUN_FLY_REMOVED_STORAGE_KEYS.forEach((key) => delete normalized[key]);

    return normalized;
}

export function migrateSunFlyLocalStorageNamespace(namespace: string) {
    if (typeof localStorage === "undefined" || !namespace) return false;
    const prefix = `${namespace}-`;
    let changed = false;
    SUN_FLY_STORAGE_KEY_MIGRATIONS.forEach(({ key, legacyKeys }) => {
        const sourceKey = legacyKeys.find((legacyKey) => (
            localStorage.getItem(`${prefix}${legacyKey}`) != null
        ));
        if (sourceKey) {
            const value = localStorage.getItem(`${prefix}${sourceKey}`);
            try {
                if (value != null) localStorage.setItem(`${prefix}${key}`, value);
            } catch (error) {
                console.warn(`[SunFly storage] Не удалось перенести ${sourceKey} в ${key}`, error);
                return;
            }
        }
        legacyKeys.forEach((legacyKey) => {
            const fullKey = `${prefix}${legacyKey}`;
            if (localStorage.getItem(fullKey) == null) return;
            localStorage.removeItem(fullKey);
            changed = true;
        });
    });
    SUN_FLY_REMOVED_STORAGE_KEYS.forEach((key) => {
        const fullKey = `${prefix}${key}`;
        if (localStorage.getItem(fullKey) == null) return;
        localStorage.removeItem(fullKey);
        changed = true;
    });
    return changed;
}
