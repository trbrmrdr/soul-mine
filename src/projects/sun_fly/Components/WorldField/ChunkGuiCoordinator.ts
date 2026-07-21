import type { FolderApi } from "tweakpane";
import type { FieldDebugSystem } from "../../Physics/FieldDebugSystem";

import {
    addTweakpaneFolderCapabilityAction,
    addTweakpaneFolderLink,
    addTweakpaneFolderNavigationButton,
    decorateTweakpaneFolder,
} from "../../../../base/tweakpane/TweakpaneTools";
import type Grass from "../Grass/Grass";
import { GRASS_GUI } from "../Grass/GrassGuiMeta";
import type { IslandField } from "../IslandField/IslandField";
import { ISLAND_FIELD_GUI } from "../IslandField/IslandFieldGuiMeta";
import type { MorphMesh } from "../MorphMesh/MorphMesh";
import { MORPH_MESH_GUI, MORPH_MESH_SCATTER_GUI } from "../MorphMesh/MorphMeshGuiMeta";
import type { WorldVisualLab } from "../WorldVisualLab/WorldVisualLab";
import { WORLD_VISUAL_LAB_TREE_GUI } from "../WorldVisualLab/WorldVisualLabGuiMeta";
import type { WorldWind } from "../WorldWind/WorldWind";
import { WORLD_WIND_GUI } from "../WorldWind/WorldWindGuiMeta";
import {
    registerSunFlyQuickControlTarget,
    SUNFLY_QUICK_CONTROL_TARGETS,
} from "../QuickControls/SunFlyQuickControlNavigation";
import type { SunFlyQuickControlTargetId } from "../QuickControls/SunFlyQuickControlNavigation";

export const CHUNK_GUI_COLORS = {
    world: "#c8d8e8",
    morph: MORPH_MESH_GUI.accent,
    grass: GRASS_GUI.accent,
    objects: MORPH_MESH_SCATTER_GUI.accent,
    trees: WORLD_VISUAL_LAB_TREE_GUI.accent,
    wind: WORLD_WIND_GUI.accent,
    islands: ISLAND_FIELD_GUI.accent,
    field: "#ffad66",
} as const;

export type ChunkGuiOwnerId =
    | "morph"
    | "grass"
    | "objects"
    | "trees"
    | "wind"
    | "islands"
    | "field";

const CHUNK_NAVIGATION_LABELS: Record<ChunkGuiOwnerId, string> = {
    morph: "Morph",
    grass: "Grass",
    objects: "Objects",
    trees: "Trees",
    wind: "Wind",
    islands: "Islands",
    field: "Field",
};

/**
 * Дополнительная navigation-only команда уже существующего production owner-а.
 * Она не монтирует config и не создаёт mirror-проекцию. Map Document сюда не
 * входит: его страничные чанки принадлежат локальной панели Map.
 */
export type ChunkGuiOwnerHeaderCapability = {
    ownerId: ChunkGuiOwnerId;
    id: string;
    label: string;
    tooltip: string;
    onActivate: () => void;
};

export type ChunkGuiInput = {
    folder: FolderApi;
    morphMesh: MorphMesh | null;
    morphFolder: FolderApi | null;
    morphInlineChunkFolder?: FolderApi | null;
    morphAncestors?: FolderApi[];
    grass: Grass | null;
    grassFolder: FolderApi | null;
    grassInlineChunkFolder?: FolderApi | null;
    grassAncestors?: FolderApi[];
    surfaceObjectsFolder?: FolderApi | null;
    surfaceObjectsInlineChunkFolder?: FolderApi | null;
    surfaceObjectsAncestors?: FolderApi[];
    worldVisualLab: WorldVisualLab | null;
    treesFolder?: FolderApi | null;
    treesInlineChunkFolder?: FolderApi | null;
    treesAncestors?: FolderApi[];
    worldWind?: WorldWind | null;
    windParticlesFolder?: FolderApi | null;
    windParticlesAncestors?: FolderApi[];
    islandField?: IslandField | null;
    islandFolder?: FolderApi | null;
    islandInlineChunkFolder?: FolderApi | null;
    islandAncestors?: FolderApi[];
    fieldDebug?: FieldDebugSystem | null;
    fieldFolder?: FolderApi | null;
    fieldInlineChunkFolder?: FolderApi | null;
    fieldAncestors?: FolderApi[];
    ownerHeaderCapabilities?: readonly ChunkGuiOwnerHeaderCapability[];
};

function linkObjectToChunkPage({
    chunksRoot,
    page,
    layout,
    objectFolder,
    inlineChunkFolder = null,
    objectAncestors = [],
    ownerId,
    accent,
    objectTitle,
    chunkPath,
    ownerHeaderCapabilities,
    navigationDisposers,
}: {
    chunksRoot: FolderApi;
    page: { selected: boolean };
    layout: FolderApi;
    objectFolder: FolderApi | null | undefined;
    inlineChunkFolder?: FolderApi | null;
    objectAncestors?: FolderApi[];
    ownerId: ChunkGuiOwnerId;
    accent: string;
    objectTitle: string;
    chunkPath: string;
    ownerHeaderCapabilities: readonly ChunkGuiOwnerHeaderCapability[];
    navigationDisposers: Array<() => void>;
}) {
    decorateTweakpaneFolder(layout, accent);
    if (!objectFolder) return;
    decorateTweakpaneFolder(objectFolder, accent);
    if (inlineChunkFolder) {
        const chunkLink = addTweakpaneFolderNavigationButton({
            folder: inlineChunkFolder,
            target: layout,
            targetAncestors: [chunksRoot],
            beforeReveal: () => { page.selected = true; },
            title: `↗ Чанк · ${CHUNK_NAVIGATION_LABELS[ownerId]}`,
            placement: "first",
            compact: true,
        });
        navigationDisposers.push(() => chunkLink.dispose());
    } else {
        // Compatibility path for owners not yet migrated to the inline drawer.
        const chunkLink = addTweakpaneFolderLink({
            folder: objectFolder,
            target: layout,
            targetAncestors: [chunksRoot],
            beforeReveal: () => { page.selected = true; },
            title: "▦",
            tooltip: `Открыть Chunks → ${chunkPath}`,
            linkId: `chunks:${ownerId}`,
            capability: true,
        });
        if (chunkLink) navigationDisposers.push(() => chunkLink.dispose());
    }

    ownerHeaderCapabilities.forEach((capability) => {
        if (capability.ownerId !== ownerId || capability.id.trim().length === 0) return;
        const action = addTweakpaneFolderCapabilityAction({
            folder: objectFolder,
            id: `chunk-owner:${ownerId}:${capability.id}`,
            label: capability.label,
            tooltip: capability.tooltip,
            onActivate: capability.onActivate,
        });
        if (action) navigationDisposers.push(() => action.dispose());
    });

    const ownerLink = addTweakpaneFolderLink({
        folder: layout,
        target: objectFolder,
        targetAncestors: objectAncestors,
        tooltip: `Open ${objectTitle} visual settings`,
        linkId: `owner:${ownerId}`,
    });
    if (ownerLink) navigationDisposers.push(() => ownerLink.dispose());
}

export function initChunkControlPanel({
    folder,
    morphMesh,
    morphFolder,
    morphInlineChunkFolder = null,
    morphAncestors = [],
    grass,
    grassFolder,
    grassInlineChunkFolder = null,
    grassAncestors = [],
    surfaceObjectsFolder = null,
    surfaceObjectsInlineChunkFolder = null,
    surfaceObjectsAncestors = [],
    worldVisualLab,
    treesFolder = null,
    treesInlineChunkFolder = null,
    treesAncestors = [],
    worldWind = null,
    windParticlesFolder = null,
    windParticlesAncestors = [],
    islandField = null,
    islandFolder = null,
    islandInlineChunkFolder = null,
    islandAncestors = [],
    fieldDebug = null,
    fieldFolder = null,
    fieldInlineChunkFolder = null,
    fieldAncestors = [],
    ownerHeaderCapabilities = [],
}: ChunkGuiInput) {
    decorateTweakpaneFolder(folder, CHUNK_GUI_COLORS.world);

    const targetDisposers: Array<() => void> = [];
    const navigationDisposers: Array<() => void> = [];
    const registerTarget = (...args: Parameters<typeof registerSunFlyQuickControlTarget>) => {
        targetDisposers.push(registerSunFlyQuickControlTarget(...args));
    };

    const tabs = folder.addTab({
        pages: [
            { title: "Morph" },
            { title: "Grass" },
            { title: "Objects" },
            { title: "Trees" },
            { title: "Wind" },
            { title: "Islands" },
            { title: "Field" },
        ],
    });
    const [morphPage, grassPage, objectsPage, treesPage, windPage, islandsPage, fieldPage] = tabs.pages;
    registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.chunksRoot, {
        root: folder,
        ancestors: [folder],
        target: folder,
    });

    if (morphMesh) {
        const layout = morphPage.addFolder({ title: "Surface Layout", expanded: true });
        morphMesh.addChunkLayoutGui(layout);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.chunksMorph, {
            root: folder,
            ancestors: [folder, layout],
            pages: [morphPage],
            target: layout,
        });
        linkObjectToChunkPage({
            chunksRoot: folder,
            page: morphPage,
            layout,
            objectFolder: morphFolder,
            inlineChunkFolder: morphInlineChunkFolder,
            objectAncestors: morphAncestors,
            ownerId: "morph",
            accent: CHUNK_GUI_COLORS.morph,
            objectTitle: "MorphMesh",
            chunkPath: "Morph / Surface Layout",
            ownerHeaderCapabilities,
            navigationDisposers,
        });
    }

    if (grass) {
        const layout = grassPage.addFolder({ title: "Grass Layout", expanded: true });
        grass.addChunkLayoutGui(layout);
        const grassControl = grass.getChunkLayerControl();
        const registerGrassLayoutTarget = (
            id: SunFlyQuickControlTargetId,
            fieldId: string,
        ) => {
            const mounted = grassControl.getMountedFieldTarget(fieldId, layout);
            if (!mounted) return;
            registerTarget(id, {
                root: folder,
                ancestors: [folder, layout, ...mounted.ancestors],
                pages: [grassPage],
                target: mounted.binding,
            });
        };
        registerGrassLayoutTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.chunksGrassIslandEnabled,
            "island_grass_enabled",
        );
        registerGrassLayoutTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.chunksGrassIslandDensity,
            "island_density_scale",
        );
        registerGrassLayoutTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.chunksGrassIslandMaxInstances,
            "island_max_instances",
        );
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.chunksGrass, {
            root: folder,
            ancestors: [folder, layout],
            pages: [grassPage],
            target: layout,
        });
        linkObjectToChunkPage({
            chunksRoot: folder,
            page: grassPage,
            layout,
            objectFolder: grassFolder,
            inlineChunkFolder: grassInlineChunkFolder,
            objectAncestors: grassAncestors,
            ownerId: "grass",
            accent: CHUNK_GUI_COLORS.grass,
            objectTitle: "Grass",
            chunkPath: "Grass / Grass Layout",
            ownerHeaderCapabilities,
            navigationDisposers,
        });
    }

    if (morphMesh) {
        const layout = objectsPage.addFolder({ title: "Surface Object Layout", expanded: true });
        morphMesh.addSurfaceObjectChunkLayoutGui(layout);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.chunksObjects, {
            root: folder,
            ancestors: [folder, layout],
            pages: [objectsPage],
            target: layout,
        });
        linkObjectToChunkPage({
            chunksRoot: folder,
            page: objectsPage,
            layout,
            objectFolder: surfaceObjectsFolder,
            inlineChunkFolder: surfaceObjectsInlineChunkFolder,
            objectAncestors: surfaceObjectsAncestors,
            // Только GUI navigation-id; runtime owner scatter остаётся `morph_mesh`.
            ownerId: "objects",
            accent: CHUNK_GUI_COLORS.objects,
            objectTitle: "Surface Objects",
            chunkPath: "Objects / Surface Object Layout",
            ownerHeaderCapabilities,
            navigationDisposers,
        });
        const surfaceObjectsHostAvailable = surfaceObjectsFolder != null
            && surfaceObjectsInlineChunkFolder != null;
        morphMesh.setSurfaceObjectChunkHostAvailability(
            surfaceObjectsHostAvailable,
            "Центральная страница Chunks → Objects не подключена",
        );
        if (surfaceObjectsHostAvailable) {
            navigationDisposers.push(() => morphMesh.setSurfaceObjectChunkHostAvailability(
                false,
                "Центральная страница Chunks → Objects отключена",
            ));
        }
    }

    if (worldVisualLab) {
        const layout = treesPage.addFolder({ title: "Tree Layout", expanded: true });
        worldVisualLab.addTreeChunkLayoutGui(layout);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.chunksTrees, {
            root: folder,
            ancestors: [folder, layout],
            pages: [treesPage],
            target: layout,
        });
        linkObjectToChunkPage({
            chunksRoot: folder,
            page: treesPage,
            layout,
            objectFolder: treesFolder,
            inlineChunkFolder: treesInlineChunkFolder,
            objectAncestors: treesAncestors,
            ownerId: "trees",
            accent: CHUNK_GUI_COLORS.trees,
            objectTitle: "Trees",
            chunkPath: "Trees / Tree Layout",
            ownerHeaderCapabilities,
            navigationDisposers,
        });
        const treesHostAvailable = treesFolder != null && treesInlineChunkFolder != null;
        worldVisualLab.setTreeChunkDrawerAvailability(
            treesHostAvailable,
            "Центральная страница Chunks → Trees не подключена",
        );
        if (treesHostAvailable) {
            navigationDisposers.push(() => worldVisualLab.setTreeChunkDrawerAvailability(
                false,
                "Центральная страница Chunks → Trees отключена",
            ));
        }
    }

    if (worldWind) {
        const layout = windPage.addFolder({ title: "Wind Particle Layout", expanded: true });
        worldWind.getParticleChunkLayerControl().mount(layout);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.chunksWind, {
            root: folder,
            ancestors: [folder, layout],
            pages: [windPage],
            target: layout,
        });
        linkObjectToChunkPage({
            chunksRoot: folder,
            page: windPage,
            layout,
            objectFolder: windParticlesFolder,
            objectAncestors: windParticlesAncestors,
            ownerId: "wind",
            accent: CHUNK_GUI_COLORS.wind,
            objectTitle: "Wind Particles",
            chunkPath: "Wind / Wind Particle Layout",
            ownerHeaderCapabilities,
            navigationDisposers,
        });
    }

    if (islandField) {
        const layout = islandsPage.addFolder({ title: "Island Layout", expanded: true });
        islandField.addChunkLayoutGui(layout);
        const islandControl = islandField.getChunkLayerControl();
        const registerIslandLayoutTarget = (
            id: SunFlyQuickControlTargetId,
            mounted: ReturnType<typeof islandControl.getMountedFieldTarget>,
        ) => {
            if (!mounted) return;
            registerTarget(id, {
                root: folder,
                ancestors: [folder, layout, ...mounted.ancestors],
                pages: [islandsPage],
                target: mounted.binding,
            });
        };
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.chunksIslands, {
            root: folder,
            ancestors: [folder, layout],
            pages: [islandsPage],
            target: layout,
        });
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandDebug, {
            root: folder,
            ancestors: [folder, layout],
            pages: [islandsPage],
            target: layout,
        });
        registerIslandLayoutTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandNearWindow,
            islandControl.getMountedWindowTarget("near", layout),
        );
        registerIslandLayoutTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandMidWindow,
            islandControl.getMountedWindowTarget("mid", layout),
        );
        registerIslandLayoutTarget(
            SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandFarWindow,
            islandControl.getMountedWindowTarget("far", layout),
        );
        [
            [SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandType, "island_type"],
            [SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandDensity, "density"],
            [SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandSpacing, "spacing_cells"],
            [SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandRecordBudget, "max_records"],
            [SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandSmoothStreaming, "transition_enabled"],
            [SUNFLY_QUICK_CONTROL_TARGETS.chunksIslandSolid, "physics_enabled"],
        ].forEach(([id, fieldId]) => registerIslandLayoutTarget(
            id as SunFlyQuickControlTargetId,
            islandControl.getMountedFieldTarget(fieldId, layout),
        ));
        linkObjectToChunkPage({
            chunksRoot: folder,
            page: islandsPage,
            layout,
            objectFolder: islandFolder ?? islandField.guiFolder,
            inlineChunkFolder: islandInlineChunkFolder,
            objectAncestors: islandAncestors,
            ownerId: "islands",
            accent: CHUNK_GUI_COLORS.islands,
            objectTitle: "IslandField",
            chunkPath: "Islands / Island Layout",
            ownerHeaderCapabilities,
            navigationDisposers,
        });
    }

    if (fieldDebug) {
        const layout = fieldPage.addFolder({ title: "Diagnostic Layout", expanded: true });
        fieldDebug.addChunkLayoutGui(layout);
        linkObjectToChunkPage({
            chunksRoot: folder,
            page: fieldPage,
            layout,
            objectFolder: fieldFolder,
            inlineChunkFolder: fieldInlineChunkFolder,
            objectAncestors: fieldAncestors,
            ownerId: "field",
            accent: CHUNK_GUI_COLORS.field,
            objectTitle: "Space Field diagnostics",
            chunkPath: "Field / Diagnostic Layout",
            ownerHeaderCapabilities,
            navigationDisposers,
        });
    }

    let disposed = false;
    return () => {
        if (disposed) return;
        disposed = true;
        navigationDisposers.splice(0).reverse().forEach((dispose) => dispose());
        targetDisposers.splice(0).reverse().forEach((dispose) => dispose());
    };
}
