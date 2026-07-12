export type TreeSpeciesCatalogItem = {
    id: string;
    label: string;
    nativeHeight: number;
};

/**
 * Native model-space heights are measured from the checked-in GLTF accessors.
 * They are metadata only: runtime scale is still derived from the saved target
 * height and the project's meters-per-world-unit calibration.
 */
export const TREE_SPECIES_CATALOG: readonly TreeSpeciesCatalogItem[] = [
    { id: "dreamweaver_tree-yellow", label: "Dreamweaver · Yellow", nativeHeight: 12.241 },
    { id: "nimbus_willow_tree-green2", label: "Nimbus Willow · Green", nativeHeight: 5.620 },
    { id: "riverwood_tree-red", label: "Riverwood · Red", nativeHeight: 3.740 },
    { id: "violet_elm_tree-blue-p", label: "Violet Elm · Blue", nativeHeight: 5.045 },
    { id: "pale_radiance_tree-white", label: "Pale Radiance · White", nativeHeight: 4.173 },
    { id: "ghostleaf_tree-white", label: "Ghostleaf · White", nativeHeight: 6.344 },
    { id: "moonlight_ash_tree-pink", label: "Moonlight Ash · Pink", nativeHeight: 4.073 },
    { id: "nimbus_willow_2_tree-green", label: "Nimbus Willow 2 · Green", nativeHeight: 5.162 },
    { id: "scarlet_maple_tree-red", label: "Scarlet Maple · Red", nativeHeight: 17.026 },
    { id: "whispering_elm_tree-blue-p", label: "Whispering Elm · Blue", nativeHeight: 2.939 },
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

