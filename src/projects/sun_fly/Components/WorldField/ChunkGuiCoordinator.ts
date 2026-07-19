import type { FolderApi } from "tweakpane";
import type { FieldDebugSystem } from "../../Physics/FieldDebugSystem";

import {
    addTweakpaneFolderLink,
    decorateTweakpaneFolder,
} from "../../../../base/tweakpane/TweakpaneTools";
import type Grass from "../Grass/Grass";
import { GRASS_GUI } from "../Grass/GrassGuiMeta";
import type { IslandField } from "../IslandField/IslandField";
import { ISLAND_FIELD_GUI } from "../IslandField/IslandFieldGuiMeta";
import type { MorphMesh } from "../MorphMesh/MorphMesh";
import { MORPH_MESH_GUI } from "../MorphMesh/MorphMeshGuiMeta";
import type { WorldVisualLab } from "../WorldVisualLab/WorldVisualLab";
import type { WorldWind } from "../WorldWind/WorldWind";
import {
    registerSunFlyQuickControlTarget,
    SUNFLY_QUICK_CONTROL_TARGETS,
} from "../QuickControls/SunFlyQuickControlNavigation";
import type { SunFlyQuickControlTargetId } from "../QuickControls/SunFlyQuickControlNavigation";

export const CHUNK_GUI_COLORS = {
    world: "#c8d8e8",
    morph: MORPH_MESH_GUI.accent,
    grass: GRASS_GUI.accent,
    objects: "#b892ff",
    trees: "#79d78d",
    wind: "#63c9ff",
    islands: ISLAND_FIELD_GUI.accent,
    field: "#ffad66",
} as const;

type ChunkGuiInput = {
    folder: FolderApi;
    morphMesh: MorphMesh | null;
    morphFolder: FolderApi | null;
    morphAncestors?: FolderApi[];
    grass: Grass | null;
    grassFolder: FolderApi | null;
    grassAncestors?: FolderApi[];
    surfaceObjectsFolder?: FolderApi | null;
    surfaceObjectsAncestors?: FolderApi[];
    worldVisualLab: WorldVisualLab | null;
    treesFolder?: FolderApi | null;
    treesAncestors?: FolderApi[];
    worldWind?: WorldWind | null;
    windParticlesFolder?: FolderApi | null;
    windParticlesAncestors?: FolderApi[];
    islandField?: IslandField | null;
    islandFolder?: FolderApi | null;
    islandAncestors?: FolderApi[];
    fieldDebug?: FieldDebugSystem | null;
    fieldFolder?: FolderApi | null;
    fieldAncestors?: FolderApi[];
};

function linkObjectToChunkPage({
    chunksRoot,
    page,
    layout,
    objectFolder,
    objectAncestors = [],
    accent,
    objectTitle,
}: {
    chunksRoot: FolderApi;
    page: { selected: boolean };
    layout: FolderApi;
    objectFolder: FolderApi | null | undefined;
    objectAncestors?: FolderApi[];
    accent: string;
    objectTitle: string;
}) {
    decorateTweakpaneFolder(layout, accent);
    if (!objectFolder) return;
    decorateTweakpaneFolder(objectFolder, accent);
    addTweakpaneFolderLink({
        folder: objectFolder,
        target: layout,
        targetAncestors: [chunksRoot],
        beforeReveal: () => { page.selected = true; },
        tooltip: `Open ${objectTitle} chunk layout`,
    });
    addTweakpaneFolderLink({
        folder: layout,
        target: objectFolder,
        targetAncestors: objectAncestors,
        tooltip: `Open ${objectTitle} visual settings`,
    });
}

export function initChunkControlPanel({
    folder,
    morphMesh,
    morphFolder,
    morphAncestors = [],
    grass,
    grassFolder,
    grassAncestors = [],
    surfaceObjectsFolder = null,
    surfaceObjectsAncestors = [],
    worldVisualLab,
    treesFolder = null,
    treesAncestors = [],
    worldWind = null,
    windParticlesFolder = null,
    windParticlesAncestors = [],
    islandField = null,
    islandFolder = null,
    islandAncestors = [],
    fieldDebug = null,
    fieldFolder = null,
    fieldAncestors = [],
}: ChunkGuiInput) {
    decorateTweakpaneFolder(folder, CHUNK_GUI_COLORS.world);

    const targetDisposers: Array<() => void> = [];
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
            objectAncestors: morphAncestors,
            accent: CHUNK_GUI_COLORS.morph,
            objectTitle: "MorphMesh",
        });
    }

    if (grass) {
        const localGrassLayout = grass.localChunkLayoutGuiFolder;
        if (grassFolder && localGrassLayout) {
            decorateTweakpaneFolder(grassFolder, CHUNK_GUI_COLORS.grass);
        }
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
            objectFolder: localGrassLayout ?? grassFolder,
            objectAncestors: localGrassLayout && grassFolder
                ? [...grassAncestors, grassFolder]
                : grassAncestors,
            accent: CHUNK_GUI_COLORS.grass,
            objectTitle: "Grass Chunk Layout",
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
            objectAncestors: surfaceObjectsAncestors,
            accent: CHUNK_GUI_COLORS.objects,
            objectTitle: "Surface Objects",
        });
    }

    if (worldVisualLab) {
        const layout = treesPage.addFolder({ title: "Tree Layout", expanded: true });
        worldVisualLab.addTreeChunkLayoutGui(layout, [folder, layout], [treesPage]);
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
            objectAncestors: treesAncestors,
            accent: CHUNK_GUI_COLORS.trees,
            objectTitle: "Trees",
        });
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
            accent: CHUNK_GUI_COLORS.wind,
            objectTitle: "Wind Particles",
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
            objectAncestors: islandAncestors,
            accent: CHUNK_GUI_COLORS.islands,
            objectTitle: "IslandField",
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
            objectAncestors: fieldAncestors,
            accent: CHUNK_GUI_COLORS.field,
            objectTitle: "Space Field diagnostics",
        });
    }

    let disposed = false;
    return () => {
        if (disposed) return;
        disposed = true;
        targetDisposers.splice(0).reverse().forEach((dispose) => dispose());
    };
}
