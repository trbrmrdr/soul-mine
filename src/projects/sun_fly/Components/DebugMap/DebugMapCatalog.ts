import {
    SUNFLY_QUICK_CONTROL_TARGETS,
    type SunFlyQuickControlTargetId,
} from "../QuickControls/SunFlyQuickControlNavigation";

export type DebugMapOwnerId =
    | "morph"
    | "surface-objects"
    | "grass"
    | "trees"
    | "world-wind"
    | "cloud"
    | "hero-camera";

export type DebugMapPanelKind = "cpu" | "gpu";
export type DebugMapCoordinateSpace = "world-xz" | "screen-preview";

export type DebugMapDockActive =
    | "world"
    | "ground"
    | "surface-objects"
    | "grass"
    | "grass-lod"
    | "grass-contact"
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
    coordinateSpace: DebugMapCoordinateSpace;
    order: number;
    channel?: Exclude<DebugMapWorldOverlayChannel, "all">;
    settingsTarget: SunFlyQuickControlTargetId;
};

/**
 * World Map принимает только Canvas2D-карты в общем field XZ. GPU viewport и
 * screen preview остаются самостоятельными видами DebugMapDock.
 */
export function isDebugMapWorldMapOverlayCompatible(
    definition: Pick<DebugMapDefinition, "kind" | "coordinateSpace">,
) {
    return definition.kind === "cpu" && definition.coordinateSpace === "world-xz";
}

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
    { id: "world", owner: "morph", title: "World / Morph", shortTitle: "World", kind: "cpu", coordinateSpace: "world-xz", order: 10, settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.debugWorld },
    { id: "ground", owner: "morph", title: "Ground Height", shortTitle: "Height", kind: "cpu", coordinateSpace: "world-xz", order: 20, settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.debugGround },
    { id: "surface-objects", owner: "surface-objects", title: "Surface Object Records", shortTitle: "Records", kind: "cpu", coordinateSpace: "world-xz", order: 30, settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.morphScatterMapDebug },
    { id: "wind-surface", owner: "surface-objects", title: "Surface Resolved Wind", shortTitle: "Wind", kind: "cpu", coordinateSpace: "world-xz", order: 40, channel: "surface", settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapSurface },
    { id: "grass", owner: "grass", title: "Grass Density", shortTitle: "Density", kind: "cpu", coordinateSpace: "world-xz", order: 50, settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.debugGrass },
    { id: "grass-lod", owner: "grass", title: "Grass LOD Transition", shortTitle: "LOD", kind: "cpu", coordinateSpace: "world-xz", order: 55, settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.debugGrassLod },
    { id: "grass-contact", owner: "grass", title: "Grass Contact Trail", shortTitle: "Contact", kind: "cpu", coordinateSpace: "world-xz", order: 57, settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.grassPressurePulseDebugMap },
    { id: "grass-pulse", owner: "grass", title: "Grass Island Influence", shortTitle: "Island", kind: "cpu", coordinateSpace: "world-xz", order: 58, settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.grassIslandInfluenceDebugMap },
    { id: "wind-grass", owner: "grass", title: "Grass Resolved Wind", shortTitle: "Wind", kind: "cpu", coordinateSpace: "world-xz", order: 60, channel: "grass", settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapGrass },
    { id: "tree-density", owner: "trees", title: "Tree Density", shortTitle: "Density", kind: "cpu", coordinateSpace: "world-xz", order: 70, settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.debugTreeDensity },
    { id: "tree-lod", owner: "trees", title: "Tree LOD Records", shortTitle: "LOD", kind: "cpu", coordinateSpace: "world-xz", order: 80, settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.debugTreeLod },
    { id: "wind-trees", owner: "trees", title: "Trees Resolved Wind", shortTitle: "Wind", kind: "cpu", coordinateSpace: "world-xz", order: 90, channel: "trees", settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapTrees },
    { id: "wind-density", owner: "world-wind", title: "World Wind Density", shortTitle: "Density", kind: "cpu", coordinateSpace: "world-xz", order: 100, channel: "density", settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapDensity },
    { id: "wind-vectors", owner: "world-wind", title: "World Wind Vectors", shortTitle: "Vectors", kind: "cpu", coordinateSpace: "world-xz", order: 110, channel: "vectors", settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapVectors },
    { id: "wind-cloud", owner: "cloud", title: "Cloud Resolved Wind", shortTitle: "Wind", kind: "cpu", coordinateSpace: "world-xz", order: 120, channel: "cloud", settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.windDebugMapCloud },
    { id: "cloud", owner: "cloud", title: "Cloud State", shortTitle: "State", kind: "gpu", coordinateSpace: "world-xz", order: 130, settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.cloudStateMap },
    { id: "camera", owner: "hero-camera", title: "Hero Camera", shortTitle: "Preview", kind: "gpu", coordinateSpace: "screen-preview", order: 140, settingsTarget: SUNFLY_QUICK_CONTROL_TARGETS.cameraPreview },
];

export const DEBUG_MAP_IDS = new Set<DebugMapDockActive>(
    DEBUG_MAP_DEFINITIONS.map(definition => definition.id),
);
