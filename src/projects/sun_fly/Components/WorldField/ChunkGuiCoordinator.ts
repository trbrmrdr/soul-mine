import type { FolderApi } from "tweakpane";

import {
    addTweakpaneFolderLink,
    decorateTweakpaneFolder,
} from "../../../../base/tweakpane/TweakpaneTools";
import type Grass from "../Grass/Grass";
import { GRASS_GUI } from "../Grass/GrassGuiMeta";
import type { MorphMesh } from "../MorphMesh/MorphMesh";
import { MORPH_MESH_GUI } from "../MorphMesh/MorphMeshGuiMeta";
import type { WorldVisualLab } from "../WorldVisualLab/WorldVisualLab";

export const CHUNK_GUI_COLORS = {
    world: "#c8d8e8",
    morph: MORPH_MESH_GUI.accent,
    grass: GRASS_GUI.accent,
    objects: "#b892ff",
    trees: "#79d78d",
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
}: ChunkGuiInput) {
    decorateTweakpaneFolder(folder, CHUNK_GUI_COLORS.world);

    const tabs = folder.addTab({
        pages: [
            { title: "Morph" },
            { title: "Grass" },
            { title: "Objects" },
            { title: "Trees" },
        ],
    });
    const [morphPage, grassPage, objectsPage, treesPage] = tabs.pages;

    if (morphMesh) {
        const layout = morphPage.addFolder({ title: "Surface Layout", expanded: true });
        morphMesh.addChunkLayoutGui(layout);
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

    return folder;
}
