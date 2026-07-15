export type DebugMapOwnerId =
    | "morph"
    | "surface-objects"
    | "grass"
    | "trees"
    | "world-wind"
    | "cloud"
    | "hero-camera";

export type DebugMapPanelKind = "cpu" | "gpu";

export type DebugMapDockActive =
    | "world"
    | "ground"
    | "surface-objects"
    | "grass"
    | "grass-lod"
    | "grass-pulse"
    | "tree-density"
    | "tree-lod"
    | "wind-density"
    | "wind-vectors"
    | "wind-surface"
    | "wind-grass"
    | "wind-cloud"
    | "wind-trees"
    | "cloud"
    | "camera";

export type DebugMapWorldOverlayChannel =
    | "all"
    | "density"
    | "vectors"
    | "surface"
    | "grass"
    | "cloud"
    | "trees";

export type DebugMapDefinition = {
    id: DebugMapDockActive;
    owner: DebugMapOwnerId;
    title: string;
    shortTitle: string;
    kind: DebugMapPanelKind;
    order: number;
    channel?: Exclude<DebugMapWorldOverlayChannel, "all">;
};

export const DEBUG_MAP_OWNER_TITLES: Readonly<Record<DebugMapOwnerId, string>> = {
    morph: "MorphMesh",
    "surface-objects": "Surface Objects",
    grass: "Grass",
    trees: "Trees",
    "world-wind": "World Wind",
    cloud: "Cloud",
    "hero-camera": "Hero Camera",
};

export const DEBUG_MAP_OWNER_COLORS: Readonly<Record<DebugMapOwnerId, string>> = {
    morph: "#79b8ff",
    "surface-objects": "#f4bd6a",
    grass: "#78d89b",
    trees: "#55bea8",
    "world-wind": "#8fd7ff",
    cloud: "#c2a7ff",
    "hero-camera": "#ff98bd",
};

export const DEBUG_MAP_DEFINITIONS: readonly DebugMapDefinition[] = [
    { id: "world", owner: "morph", title: "World / Morph", shortTitle: "World", kind: "cpu", order: 10 },
    { id: "ground", owner: "morph", title: "Ground Height", shortTitle: "Height", kind: "cpu", order: 20 },
    { id: "surface-objects", owner: "surface-objects", title: "Surface Object Records", shortTitle: "Records", kind: "cpu", order: 30 },
    { id: "wind-surface", owner: "surface-objects", title: "Surface Resolved Wind", shortTitle: "Wind", kind: "cpu", order: 40, channel: "surface" },
    { id: "grass", owner: "grass", title: "Grass Density", shortTitle: "Density", kind: "cpu", order: 50 },
    { id: "grass-lod", owner: "grass", title: "Grass LOD Transition", shortTitle: "LOD", kind: "cpu", order: 55 },
    { id: "grass-pulse", owner: "grass", title: "Grass Island Influence", shortTitle: "Island", kind: "cpu", order: 58 },
    { id: "wind-grass", owner: "grass", title: "Grass Resolved Wind", shortTitle: "Wind", kind: "cpu", order: 60, channel: "grass" },
    { id: "tree-density", owner: "trees", title: "Tree Density", shortTitle: "Density", kind: "cpu", order: 70 },
    { id: "tree-lod", owner: "trees", title: "Tree LOD Records", shortTitle: "LOD", kind: "cpu", order: 80 },
    { id: "wind-trees", owner: "trees", title: "Trees Resolved Wind", shortTitle: "Wind", kind: "cpu", order: 90, channel: "trees" },
    { id: "wind-density", owner: "world-wind", title: "World Wind Density", shortTitle: "Density", kind: "cpu", order: 100, channel: "density" },
    { id: "wind-vectors", owner: "world-wind", title: "World Wind Vectors", shortTitle: "Vectors", kind: "cpu", order: 110, channel: "vectors" },
    { id: "wind-cloud", owner: "cloud", title: "Cloud Resolved Wind", shortTitle: "Wind", kind: "cpu", order: 120, channel: "cloud" },
    { id: "cloud", owner: "cloud", title: "Cloud State", shortTitle: "State", kind: "gpu", order: 130 },
    { id: "camera", owner: "hero-camera", title: "Hero Camera", shortTitle: "Preview", kind: "gpu", order: 140 },
];

export const DEBUG_MAP_IDS = new Set<DebugMapDockActive>(
    DEBUG_MAP_DEFINITIONS.map(definition => definition.id),
);
