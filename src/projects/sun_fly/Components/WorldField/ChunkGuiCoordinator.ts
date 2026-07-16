import type { FolderApi } from "tweakpane";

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

export const CHUNK_GUI_COLORS = {
    world: "#c8d8e8",
    morph: MORPH_MESH_GUI.accent,
    grass: GRASS_GUI.accent,
    objects: "#b892ff",
    trees: "#79d78d",
    wind: "#63c9ff",
    islands: ISLAND_FIELD_GUI.accent,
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
        ],
    });
    const [morphPage, grassPage, objectsPage, treesPage, windPage, islandsPage] = tabs.pages;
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
        const layout = grassPage.addFolder({ title: "Grass Layout", expanded: true });
        grass.addChunkLayoutGui(layout);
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
            objectAncestors: grassAncestors,
            accent: CHUNK_GUI_COLORS.grass,
            objectTitle: "Grass",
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
        const chunkTargetIds = [
            SUNFLY_QUICK_CONTROL_TARGETS.chunksIslands,
            SUNFLY_QUICK_CONTROL_TARGETS.islandNearWindow,
            SUNFLY_QUICK_CONTROL_TARGETS.islandMidWindow,
            SUNFLY_QUICK_CONTROL_TARGETS.islandFarWindow,
            SUNFLY_QUICK_CONTROL_TARGETS.islandDebug,
        ] as const;
        chunkTargetIds.forEach((id) => registerTarget(id, {
            root: folder,
            ancestors: [folder, layout],
            pages: [islandsPage],
            target: layout,
        }));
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

    let disposed = false;
    return () => {
        if (disposed) return;
        disposed = true;
        targetDisposers.splice(0).reverse().forEach((dispose) => dispose());
    };
}
