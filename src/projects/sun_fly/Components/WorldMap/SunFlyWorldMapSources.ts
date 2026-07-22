import type { CloudField } from "../CloudField/CloudField";
import type Grass from "../Grass/Grass";
import type { IslandField } from "../IslandField/IslandField";
import type { MorphMesh } from "../MorphMesh/MorphMesh";
import {
    UnavailableWorldAuthoredSchematicSource,
    type WorldAuthoredSchematicSource,
} from "../WorldField/WorldAuthoredSchematicSource";
import type { WorldField } from "../WorldField/WorldField";
import type { WorldVisualLab } from "../WorldVisualLab/WorldVisualLab";
import type WorldWind from "../WorldWind/WorldWind";
import { WORLD_MAP_REPRESENTATION_LAYER_KEYS } from "./WorldMapConfig";
import type { WorldMapSchematicLayerDescriptor } from "./WorldMapSchematicLayers";

export const WORLD_MAP_OBJECTS_SCHEMATIC_UNAVAILABLE_REASON =
    "Objects пока не публикует bounded authored source. Runtime records Surface Objects не используются как Map preview.";

export const WORLD_MAP_TREES_SCHEMATIC_UNAVAILABLE_REASON =
    "Trees пока не публикует bounded authored source. Runtime retained records деревьев не используются как Map preview.";

export const WORLD_MAP_CLOUD_SCHEMATIC_UNAVAILABLE_REASON =
    "CloudField остаётся fullscreen_field: bounded authored source для Map пока отсутствует, поэтому карта не создаёт fake Cloud chunks.";

export type SunFlyWorldMapOwnerSources = {
    /** Compatibility/integration reference; neutral sources own their transforms. */
    readonly worldField: WorldField | null | undefined;
    readonly morph: MorphMesh | null | undefined;
    readonly grass: Grass | null | undefined;
    readonly trees: WorldVisualLab | null | undefined;
    readonly wind: WorldWind | null | undefined;
    readonly islands: IslandField | null | undefined;
    readonly cloud: CloudField | null | undefined;
};

const createUnavailableSource = (
    key: string,
    reason: string,
): WorldAuthoredSchematicSource => {
    const separator = key.indexOf("/");
    const ownerId = separator >= 0 ? key.slice(0, separator) : key;
    const layerId = separator >= 0 ? key.slice(separator + 1) : "unknown";
    return new UnavailableWorldAuthoredSchematicSource(ownerId, layerId, reason);
};

/**
 * Единственная SunFly composition-точка. Она только соединяет owner-owned
 * providers с Map-owned renderer: config, generation, records и lifecycle
 * остаются у владельцев.
 */
export function createSunFlyWorldMapSchematicLayers(
    sources: Readonly<SunFlyWorldMapOwnerSources>,
): readonly WorldMapSchematicLayerDescriptor[] {
    const result: WorldMapSchematicLayerDescriptor[] = [];

    if (sources.morph) {
        result.push({
            key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.morph,
            groupId: "morph",
            label: "Morph · Surface",
            representation: sources.morph.chunkRepresentationProvider,
            source: sources.morph.authoredSchematicSource,
        });
        result.push({
            key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.objects,
            groupId: "objects",
            label: "Objects",
            representation: sources.morph.surfaceObjectChunkRepresentationProvider,
            source: createUnavailableSource(
                WORLD_MAP_REPRESENTATION_LAYER_KEYS.objects,
                WORLD_MAP_OBJECTS_SCHEMATIC_UNAVAILABLE_REASON,
            ),
        });
    }

    if (sources.grass) {
        result.push({
            key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.grass,
            groupId: "grass",
            label: "Grass",
            representation: sources.grass.chunkRepresentationProvider,
            source: sources.grass.authoredSchematicSource,
        });
    }

    if (sources.trees) {
        result.push({
            key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.trees,
            groupId: "trees",
            label: "Trees",
            representation: sources.trees.chunkRepresentationProvider,
            source: createUnavailableSource(
                WORLD_MAP_REPRESENTATION_LAYER_KEYS.trees,
                WORLD_MAP_TREES_SCHEMATIC_UNAVAILABLE_REASON,
            ),
        });
    }

    if (sources.wind) {
        result.push({
            key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.wind,
            groupId: "wind",
            label: "Wind · XYZ Region Grid",
            representation: sources.wind.chunkRepresentationProvider,
            source: sources.wind.authoredSchematicSource,
        });
    }

    if (sources.islands) {
        result.push({
            key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.islands,
            groupId: "islands",
            label: "Islands",
            representation: sources.islands.chunkRepresentationProvider,
            source: sources.islands.authoredSchematicSource,
        });
    }

    if (sources.cloud) {
        result.push({
            key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.cloud,
            groupId: "cloud",
            label: "CloudField · Intervals",
            representation: sources.cloud.chunkRepresentationProvider,
            source: createUnavailableSource(
                WORLD_MAP_REPRESENTATION_LAYER_KEYS.cloud,
                WORLD_MAP_CLOUD_SCHEMATIC_UNAVAILABLE_REASON,
            ),
        });
    }

    return result;
}

/** Host presence only; it never applies, saves or changes an owner mode. */
export function setSunFlyWorldMapSchematicHostAvailability(
    sources: Readonly<SunFlyWorldMapOwnerSources>,
    attached: boolean,
    unavailableReason = "World Map schematic host is not connected.",
) {
    sources.morph?.chunkRepresentationProvider.setSchematicHostAvailability(
        attached,
        unavailableReason,
    );
    sources.morph?.setSurfaceObjectSchematicHostAvailability(attached, unavailableReason);
    sources.grass?.setGrassSchematicHostAvailability(attached, unavailableReason);
    sources.trees?.setTreeSchematicHostAvailability(attached, unavailableReason);
    sources.islands?.chunkRepresentationProvider.setSchematicHostAvailability(
        attached,
        unavailableReason,
    );
    sources.cloud?.chunkRepresentationProvider.setSchematicHostAvailability(
        false,
        WORLD_MAP_CLOUD_SCHEMATIC_UNAVAILABLE_REASON,
    );
}
