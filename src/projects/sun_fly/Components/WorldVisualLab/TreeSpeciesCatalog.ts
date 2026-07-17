export type TreeSpeciesCatalogItem = {
    id: string;
    label: string;
    nativeHeight: number;
    provider: "soulmine" | "seedthree";
    biomes: readonly ("temperate" | "desert")[];
    defaultRootOffsetM?: number;
};

/**
 * Native model-space heights are measured from the checked-in GLTF accessors.
 * They are metadata only: runtime scale is still derived from the saved target
 * height and the project's meters-per-world-unit calibration.
 */
export const TREE_SPECIES_CATALOG: readonly TreeSpeciesCatalogItem[] = [
    { id: "dreamweaver_tree-yellow", label: "Soulmine · Dreamweaver Yellow", nativeHeight: 12.241, provider: "soulmine", biomes: ["temperate", "desert"] },
    { id: "nimbus_willow_tree-green2", label: "Soulmine · Nimbus Willow Green", nativeHeight: 5.620, provider: "soulmine", biomes: ["temperate", "desert"] },
    { id: "riverwood_tree-red", label: "Soulmine · Riverwood Red", nativeHeight: 3.740, provider: "soulmine", biomes: ["temperate", "desert"] },
    { id: "violet_elm_tree-blue-p", label: "Soulmine · Violet Elm Blue", nativeHeight: 5.045, provider: "soulmine", biomes: ["temperate", "desert"] },
    { id: "pale_radiance_tree-white", label: "Soulmine · Pale Radiance White", nativeHeight: 4.173, provider: "soulmine", biomes: ["temperate", "desert"] },
    { id: "ghostleaf_tree-white", label: "Soulmine · Ghostleaf White", nativeHeight: 6.344, provider: "soulmine", biomes: ["temperate", "desert"] },
    { id: "moonlight_ash_tree-pink", label: "Soulmine · Moonlight Ash Pink", nativeHeight: 4.073, provider: "soulmine", biomes: ["temperate", "desert"] },
    { id: "nimbus_willow_2_tree-green", label: "Soulmine · Nimbus Willow 2 Green", nativeHeight: 5.162, provider: "soulmine", biomes: ["temperate", "desert"] },
    { id: "scarlet_maple_tree-red", label: "Soulmine · Scarlet Maple Red", nativeHeight: 17.026, provider: "soulmine", biomes: ["temperate", "desert"] },
    { id: "whispering_elm_tree-blue-p", label: "Soulmine · Whispering Elm Blue", nativeHeight: 2.939, provider: "soulmine", biomes: ["temperate", "desert"] },
    { id: "seedthree-white-oak", label: "SeedThree · White Oak", nativeHeight: 15.805, provider: "seedthree", biomes: ["temperate"] },
    { id: "seedthree-red-maple", label: "SeedThree · Red Maple", nativeHeight: 15.140, provider: "seedthree", biomes: ["temperate"] },
    { id: "seedthree-tulip-poplar", label: "SeedThree · Tulip Poplar", nativeHeight: 28.732, provider: "seedthree", biomes: ["temperate"] },
    { id: "seedthree-sweetgum", label: "SeedThree · Sweetgum", nativeHeight: 18.929, provider: "seedthree", biomes: ["temperate"] },
    { id: "seedthree-american-beech", label: "SeedThree · American Beech", nativeHeight: 15.024, provider: "seedthree", biomes: ["temperate"] },
    { id: "seedthree-ponderosa-pine", label: "SeedThree · Ponderosa Pine", nativeHeight: 32.921, provider: "seedthree", biomes: ["temperate"] },
    { id: "seedthree-loblolly-pine", label: "SeedThree · Loblolly Pine", nativeHeight: 30.072, provider: "seedthree", biomes: ["temperate"] },
    { id: "seedthree-douglas-fir", label: "SeedThree · Douglas Fir", nativeHeight: 37.055, provider: "seedthree", biomes: ["temperate"] },
    { id: "seedthree-joshua-tree", label: "SeedThree · Joshua Tree", nativeHeight: 6.770, provider: "seedthree", biomes: ["desert"], defaultRootOffsetM: -0.15 },
    { id: "seedthree-saguaro", label: "SeedThree · Saguaro", nativeHeight: 7.708, provider: "seedthree", biomes: ["desert"], defaultRootOffsetM: -0.1 },
] as const;

export const DEFAULT_TREE_SPECIES_ID = TREE_SPECIES_CATALOG[0].id;

export function getTreeSpeciesCatalogItem(id: string) {
    return TREE_SPECIES_CATALOG.find((item) => item.id === id) ?? TREE_SPECIES_CATALOG[0];
}

export function getTreeSpeciesOptions() {
    return Object.fromEntries(TREE_SPECIES_CATALOG.map((item) => [item.label, item.id]));
}

export function getTreeSpeciesIndex(id: string) {
    const index = TREE_SPECIES_CATALOG.findIndex((item) => item.id === id);
    return index >= 0 ? index : 0;
}

export function isTreeSpeciesAvailable(
    item: TreeSpeciesCatalogItem,
    providers: { soulmine: boolean; seedthree: boolean },
    biome: "temperate" | "desert" | "all",
) {
    if (!providers[item.provider]) return false;
    return biome === "all" || item.biomes.includes(biome);
}
