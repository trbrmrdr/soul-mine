import { FolderApi } from "tweakpane";

import {
    decorateTweakpaneFolder,
    linkTweakpaneFolders,
} from "../../../../base/tweakpane/TweakpaneTools";
import type { CloudField } from "../CloudField/CloudField";
import { CLOUD_FIELD_GUI } from "../CloudField/CloudFieldGuiMeta";
import type Grass from "../Grass/Grass";
import { GRASS_GUI } from "../Grass/GrassGuiMeta";
import type { MorphMesh } from "../MorphMesh/MorphMesh";
import { MORPH_MESH_GUI } from "../MorphMesh/MorphMeshGuiMeta";
import type { FieldDebugSystem } from "../../Physics/FieldDebugSystem";
import { FIELD_DEBUG_GUI } from "../../Physics/FieldDebugGuiMeta";

export const CHUNK_GUI_COLORS = {
    world: "#c8d8e8",
    morph: MORPH_MESH_GUI.accent,
    grass: GRASS_GUI.accent,
    cloud: CLOUD_FIELD_GUI.accent,
    fieldDebug: FIELD_DEBUG_GUI.accent,
} as const;

type ChunkGuiInput = {
    folder: FolderApi;
    morphMesh: MorphMesh | null;
    morphFolder: FolderApi | null;
    grass: Grass | null;
    grassFolder: FolderApi | null;
    cloudField: CloudField | null;
    cloudFolder: FolderApi | null;
    fieldDebug: FieldDebugSystem | null;
    fieldDebugFolder: FolderApi | null;
};

function addCanonicalMirror({
    chunksRoot,
    title,
    canonical,
    canonicalAncestors = [],
    accent,
    sectionName,
    build,
}: {
    chunksRoot: FolderApi;
    title: string;
    canonical: FolderApi | null;
    canonicalAncestors?: FolderApi[];
    accent: string;
    sectionName: string;
    build: (folder: FolderApi) => void;
}) {
    if (!canonical) return null;

    canonicalAncestors.forEach((ancestor) => decorateTweakpaneFolder(ancestor, accent));
    const mirror = chunksRoot.addFolder({ title, expanded: false });
    linkTweakpaneFolders({
        canonical,
        canonicalAncestors,
        mirror,
        mirrorAncestors: [chunksRoot],
        accent,
        canonicalTooltip: `Open ${title} controls in Chunks`,
        mirrorTooltip: `Open ${title} / ${sectionName}`,
    });
    build(mirror);
    return mirror;
}

export function initChunkControlPanel({
    folder,
    morphMesh,
    morphFolder,
    grass,
    grassFolder,
    cloudField,
    cloudFolder,
    fieldDebug,
    fieldDebugFolder,
}: ChunkGuiInput) {
    decorateTweakpaneFolder(folder, CHUNK_GUI_COLORS.world);

    if (morphMesh) {
        const canonical = morphMesh.surfaceLayoutGuiFolder ?? morphFolder;
        addCanonicalMirror({
            chunksRoot: folder,
            title: MORPH_MESH_GUI.folder,
            canonical,
            canonicalAncestors: canonical === morphMesh.surfaceLayoutGuiFolder && morphFolder
                ? [morphFolder]
                : [],
            accent: CHUNK_GUI_COLORS.morph,
            sectionName: MORPH_MESH_GUI.surfaceFolder,
            build: (mirror) => morphMesh.addSurfaceLayoutGui(mirror),
        });
    }

    if (grass) {
        const canonical = grass.surfaceLayoutGuiFolder ?? grassFolder;
        addCanonicalMirror({
            chunksRoot: folder,
            title: GRASS_GUI.folder,
            canonical,
            canonicalAncestors: canonical === grass.surfaceLayoutGuiFolder && grassFolder
                ? [grassFolder]
                : [],
            accent: CHUNK_GUI_COLORS.grass,
            sectionName: GRASS_GUI.surfaceLayoutFolder,
            build: (mirror) => grass.addSurfaceLayoutGui(mirror),
        });
    }

    if (cloudField) {
        const canonical = cloudField.chunkLayoutGuiFolder ?? cloudFolder;
        addCanonicalMirror({
            chunksRoot: folder,
            title: CLOUD_FIELD_GUI.folder,
            canonical,
            canonicalAncestors: canonical === cloudField.chunkLayoutGuiFolder && cloudFolder
                ? [cloudFolder]
                : [],
            accent: CHUNK_GUI_COLORS.cloud,
            sectionName: CLOUD_FIELD_GUI.chunkLayoutFolder,
            build: (mirror) => cloudField.addChunkLayoutGui(mirror),
        });
    }

    if (fieldDebug) {
        const canonical = fieldDebug.chunkLayoutGuiFolder ?? fieldDebugFolder;
        addCanonicalMirror({
            chunksRoot: folder,
            title: FIELD_DEBUG_GUI.folder,
            canonical,
            canonicalAncestors: canonical === fieldDebug.chunkLayoutGuiFolder && fieldDebugFolder
                ? [fieldDebugFolder]
                : [],
            accent: CHUNK_GUI_COLORS.fieldDebug,
            sectionName: FIELD_DEBUG_GUI.chunkLayoutFolder,
            build: (mirror) => fieldDebug.addChunkLayoutGui(mirror),
        });
    }

    return folder;
}
