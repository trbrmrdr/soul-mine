import type { MorphMeshEnvironmentBiome } from "./MorphMeshEnvironmentConfig";

export type MorphMeshTerrainTheme =
    | "temperate_meadow"
    | "temperate_slate"
    | "temperate_mossy"
    | "temperate_limestone"
    | "temperate_basalt"
    | "desert_mojave"
    | "desert_sandstone"
    | "desert_scree";

export type MorphMeshTerrainThemeDefinition = {
    id: MorphMeshTerrainTheme;
    label: string;
    biome: MorphMeshEnvironmentBiome;
    ground: string;
    transition: string;
    rock: string;
    description: string;
};

export const MORPH_MESH_TERRAIN_THEMES: Record<MorphMeshTerrainTheme, MorphMeshTerrainThemeDefinition> = {
    temperate_meadow: {
        id: "temperate_meadow",
        label: "Meadow / granite",
        biome: "temperate",
        ground: "grass",
        transition: "gravel",
        rock: "rock",
        description: "Green meadow with gravel seams and neutral granite slopes.",
    },
    temperate_slate: {
        id: "temperate_slate",
        label: "Slate ridge",
        biome: "temperate",
        ground: "grass",
        transition: "gravel",
        rock: "rock2",
        description: "Dark layered slate for sharper mountain ridges.",
    },
    temperate_mossy: {
        id: "temperate_mossy",
        label: "Mossy mountain",
        biome: "temperate",
        ground: "grass",
        transition: "rock3",
        rock: "rock",
        description: "Moss-covered fieldstone between meadow and granite.",
    },
    temperate_limestone: {
        id: "temperate_limestone",
        label: "Limestone ridge",
        biome: "temperate",
        ground: "grass",
        transition: "rock3",
        rock: "rock4",
        description: "Pale limestone faces with mossy transition islands.",
    },
    temperate_basalt: {
        id: "temperate_basalt",
        label: "Dark basalt",
        biome: "temperate",
        ground: "grass",
        transition: "gravel",
        rock: "rock5",
        description: "High-contrast dark volcanic rock on steep terrain.",
    },
    desert_mojave: {
        id: "desert_mojave",
        label: "Mojave gravel",
        biome: "desert",
        ground: "desert_ground",
        transition: "desert_sandstone",
        rock: "desert_rock",
        description: "Warm gravel floor, sandstone seams and desert boulders.",
    },
    desert_sandstone: {
        id: "desert_sandstone",
        label: "Sandstone desert",
        biome: "desert",
        ground: "desert_ground",
        transition: "desert_sandstone",
        rock: "desert_rock4",
        description: "Sandstone dominates the transition and pale ridge faces.",
    },
    desert_scree: {
        id: "desert_scree",
        label: "Desert scree",
        biome: "desert",
        ground: "desert_ground",
        transition: "desert_rock3",
        rock: "desert_rock2",
        description: "Rockier desert with broken scree and darker outcrops.",
    },
};

export function getDefaultMorphMeshTerrainTheme(biome: MorphMeshEnvironmentBiome): MorphMeshTerrainTheme {
    return biome === "desert" ? "desert_mojave" : "temperate_meadow";
}

export function normalizeMorphMeshTerrainTheme(value: unknown, biome: MorphMeshEnvironmentBiome) {
    const theme = typeof value === "string"
        ? MORPH_MESH_TERRAIN_THEMES[value as MorphMeshTerrainTheme]
        : null;
    return theme?.biome === biome ? theme.id : getDefaultMorphMeshTerrainTheme(biome);
}

export function getMorphMeshTerrainThemeOptions(biome: MorphMeshEnvironmentBiome) {
    return Object.values(MORPH_MESH_TERRAIN_THEMES)
        .filter(theme => theme.biome === biome)
        .reduce<Record<string, MorphMeshTerrainTheme>>((options, theme) => {
            options[theme.label] = theme.id;
            return options;
        }, {});
}

export const MORPH_MESH_TERRAIN_ASSET_ROOT = "assets/sun_fly/environment/seedthree/ground";

export function getMorphMeshTerrainThemePreviewUrls(themeId: MorphMeshTerrainTheme) {
    const theme = MORPH_MESH_TERRAIN_THEMES[themeId];
    return [
        { label: "Ground", base: theme.ground },
        { label: "Transition", base: theme.transition },
        { label: "Rock", base: theme.rock },
    ].map(layer => ({
        ...layer,
        albedo: `${MORPH_MESH_TERRAIN_ASSET_ROOT}/${layer.base}_albedo.png`,
        normal: `${MORPH_MESH_TERRAIN_ASSET_ROOT}/${layer.base}_normal.png`,
        roughness: `${MORPH_MESH_TERRAIN_ASSET_ROOT}/${layer.base}_roughness.png`,
        height: `${MORPH_MESH_TERRAIN_ASSET_ROOT}/${layer.base}_height.png`,
    }));
}
