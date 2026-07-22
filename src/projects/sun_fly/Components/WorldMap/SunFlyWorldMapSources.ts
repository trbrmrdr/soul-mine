import { Vector2 } from "three";

import type { CloudField } from "../CloudField/CloudField";
import type Grass from "../Grass/Grass";
import type { IslandField } from "../IslandField/IslandField";
import { forEachIslandFieldPreviewVolume } from "../IslandField/IslandFieldWorldLayerAdapter";
import type { MorphMesh } from "../MorphMesh/MorphMesh";
import type { WorldField } from "../WorldField/WorldField";
import type { WorldVisualLab } from "../WorldVisualLab/WorldVisualLab";
import type WorldWind from "../WorldWind/WorldWind";
import { WORLD_WIND_REGION_COLORS } from "../WorldWind/WorldWindGuiMeta";
import type { WorldWindResolvedRegionRange } from "../WorldWind/WorldWindRegionLayout";
import { WORLD_MAP_COLORS } from "./WorldMapGuiMeta";
import type {
    WorldMapSchematicLayerDescriptor,
    WorldMapSchematicPrimitive,
    WorldMapSchematicPrimitiveVisitor,
    WorldMapSchematicSourceContext,
} from "./WorldMapSchematicLayers";

export const WORLD_MAP_CLOUD_SCHEMATIC_UNAVAILABLE_REASON =
    "CloudField remains fullscreen_field; bounded Map schematic source is deferred";

export type SunFlyWorldMapOwnerSources = {
    readonly worldField: WorldField | null | undefined;
    readonly morph: MorphMesh | null | undefined;
    readonly grass: Grass | null | undefined;
    readonly trees: WorldVisualLab | null | undefined;
    readonly wind: WorldWind | null | undefined;
    readonly islands: IslandField | null | undefined;
    readonly cloud: CloudField | null | undefined;
};

const overlapsDocument = (
    primitive: Readonly<WorldMapSchematicPrimitive>,
    context: Readonly<WorldMapSchematicSourceContext>,
) => {
    const halfX = Math.abs(primitive.sizeX) * 0.5;
    const halfY = Math.abs(primitive.sizeY) * 0.5;
    const halfZ = Math.abs(primitive.sizeZ) * 0.5;
    const bounds = context.bounds;
    const overlapsY = primitive.surface === true
        || (primitive.centerY + halfY >= bounds.minY
            && primitive.centerY - halfY <= bounds.maxY);
    return primitive.centerX + halfX >= bounds.minX
        && primitive.centerX - halfX <= bounds.maxX
        && overlapsY
        && primitive.centerZ + halfZ >= bounds.minZ
        && primitive.centerZ - halfZ <= bounds.maxZ;
};

const emitIfInsideDocument = (
    primitive: Readonly<WorldMapSchematicPrimitive>,
    context: Readonly<WorldMapSchematicSourceContext>,
    visit: WorldMapSchematicPrimitiveVisitor,
) => !overlapsDocument(primitive, context) || visit(primitive);

const clipRangeToDocument = (
    range: Readonly<WorldWindResolvedRegionRange>,
    context: Readonly<WorldMapSchematicSourceContext>,
    color: string,
    presence: number,
): WorldMapSchematicPrimitive | null => {
    if (range.cellCount <= 0) return null;
    const bounds = context.bounds;
    const minX = Math.max(bounds.minX, range.minWorld.x);
    const maxX = Math.min(bounds.maxX, range.maxWorld.x);
    const minY = Math.max(bounds.minY, range.minWorld.y);
    const maxY = Math.min(bounds.maxY, range.maxWorld.y);
    const minZ = Math.max(bounds.minZ, range.minWorld.z);
    const maxZ = Math.min(bounds.maxZ, range.maxWorld.z);
    if (maxX <= minX || maxY <= minY || maxZ <= minZ) return null;
    return {
        kind: "region",
        centerX: (minX + maxX) * 0.5,
        centerY: (minY + maxY) * 0.5,
        centerZ: (minZ + maxZ) * 0.5,
        sizeX: maxX - minX,
        sizeY: maxY - minY,
        sizeZ: maxZ - minZ,
        presence,
        color,
    };
};

/**
 * Единственная SunFly composition-проекция owner schematic sources в World Map.
 * Она создаёт только descriptor callbacks: config, records, residency и owner
 * renderers остаются у владельцев, а Map владеет одним bounded pooled renderer.
 */
export function createSunFlyWorldMapSchematicLayers(
    sources: Readonly<SunFlyWorldMapOwnerSources>,
): readonly WorldMapSchematicLayerDescriptor[] {
    const result: WorldMapSchematicLayerDescriptor[] = [];
    const field = sources.worldField;
    const authoredField = new Vector2();

    if (sources.morph) {
        result.push({
            key: "morph_mesh/surface",
            label: "Morph · Surface",
            color: WORLD_MAP_COLORS.surface,
            representation: sources.morph.chunkRepresentationProvider,
            source: { type: "morph_overview" },
        });
        result.push({
            key: "morph_mesh/environment_scatter",
            label: "Surface Objects",
            color: WORLD_MAP_COLORS.previewObjects,
            representation: sources.morph.surfaceObjectChunkRepresentationProvider,
            source: field
                ? {
                    type: "primitives",
                    forEachPrimitive: (context, visit) => {
                        let accepting = true;
                        sources.morph!.surfaceObjectChunkRepresentationProvider.forEachSchematicPoint(
                            (fieldX, fieldY, fieldZ, kind, _band, presence) => {
                                if (!accepting) return;
                                const primitiveKind = kind === "scrub"
                                    ? "shrub"
                                    : kind === "record"
                                        ? "point"
                                        : kind;
                                accepting = emitIfInsideDocument({
                                    kind: primitiveKind,
                                    centerX: field.origin.x + fieldX,
                                    centerY: field.origin.y + fieldY,
                                    centerZ: field.origin.z + fieldZ,
                                    sizeX: context.baseCellSize * 0.16,
                                    sizeY: context.baseCellSize * 0.24,
                                    sizeZ: context.baseCellSize * 0.16,
                                    surface: true,
                                    presence,
                                }, context, visit);
                            },
                        );
                    },
                }
                : { type: "unavailable", reason: "WorldField authored grid is unavailable" },
        });
    }

    if (sources.grass) {
        result.push({
            key: "grass/ground_tiles",
            label: "Grass",
            color: WORLD_MAP_COLORS.previewGrass,
            representation: sources.grass.chunkRepresentationProvider,
            source: field
                ? {
                    type: "document_density",
                    shape: "grass",
                    sampleDensity: (worldX, worldZ, baseCellSize) => {
                        field.worldToAuthoredFieldXZ(worldX, worldZ, authoredField);
                        return sources.grass!.chunkRepresentationProvider.sampleSchematicDensity(
                            authoredField.x,
                            authoredField.y,
                            baseCellSize,
                        );
                    },
                }
                : { type: "unavailable", reason: "WorldField authored grid is unavailable" },
        });
    }

    if (sources.trees) {
        result.push({
            key: "world_visual_lab_trees/ground",
            label: "Trees",
            color: WORLD_MAP_COLORS.previewTree,
            representation: sources.trees.chunkRepresentationProvider,
            source: field
                ? {
                    type: "primitives",
                    forEachPrimitive: (context, visit) => {
                        let accepting = true;
                        sources.trees!.chunkRepresentationProvider.forEachSchematicPoint(
                            (fieldX, fieldY, fieldZ, _band, presence, density) => {
                                if (!accepting) return;
                                const footprint = context.baseCellSize * (0.12 + density * 0.12);
                                accepting = emitIfInsideDocument({
                                    kind: "tree",
                                    centerX: field.origin.x + fieldX,
                                    centerY: field.origin.y + fieldY,
                                    centerZ: field.origin.z + fieldZ,
                                    sizeX: footprint,
                                    sizeY: context.baseCellSize * (0.35 + density * 0.65),
                                    sizeZ: footprint,
                                    surface: true,
                                    presence,
                                }, context, visit);
                            },
                        );
                    },
                }
                : { type: "unavailable", reason: "WorldField authored grid is unavailable" },
        });
    }

    if (sources.wind) {
        result.push({
            key: "world_wind/region_grid_particles",
            label: "Wind · XYZ Region Grid",
            color: WORLD_MAP_COLORS.previewWind,
            representation: sources.wind.chunkRepresentationProvider,
            source: {
                type: "primitives",
                forEachPrimitive: (context, visit) => {
                    const layout = sources.wind!.particleRenderer.regionLayout;
                    const residencyRanges = [
                        ["near", WORLD_WIND_REGION_COLORS.near],
                        ["mid", WORLD_WIND_REGION_COLORS.midResidency],
                        ["far", WORLD_WIND_REGION_COLORS.far],
                        ["preload", WORLD_WIND_REGION_COLORS.preload],
                    ] as const;
                    for (const region of layout.regions) {
                        if (!region.enabled) continue;
                        const planned = clipRangeToDocument(
                            region.planned,
                            context,
                            WORLD_WIND_REGION_COLORS[region.id],
                            0.28,
                        );
                        if (planned && !visit(planned)) return;
                        for (const [rangeId, color] of residencyRanges) {
                            const primitive = clipRangeToDocument(region[rangeId], context, color, 0.62);
                            if (primitive && !visit(primitive)) return;
                        }
                    }
                },
            },
        });
    }

    if (sources.islands) {
        result.push({
            key: "island_field/islands",
            label: "Islands",
            color: WORLD_MAP_COLORS.previewIsland,
            representation: sources.islands.chunkRepresentationProvider,
            source: {
                type: "primitives",
                forEachPrimitive: (context, visit) => {
                    const bounds = context.bounds;
                    forEachIslandFieldPreviewVolume(
                        sources.islands!,
                        bounds.minX,
                        bounds.minY,
                        bounds.minZ,
                        bounds.maxX,
                        bounds.maxY,
                        bounds.maxZ,
                        (volume) => visit({
                            kind: "island",
                            centerX: volume.centerX,
                            centerY: volume.centerY,
                            centerZ: volume.centerZ,
                            sizeX: volume.sizeX,
                            sizeY: volume.sizeY,
                            sizeZ: volume.sizeZ,
                        }),
                    );
                },
            },
        });
    }

    if (sources.cloud) {
        result.push({
            key: "cloud_field/screen_intervals",
            label: "CloudField · Intervals",
            color: WORLD_MAP_COLORS.previewCloud,
            representation: sources.cloud.chunkRepresentationProvider,
            source: {
                type: "unavailable",
                reason: WORLD_MAP_CLOUD_SCHEMATIC_UNAVAILABLE_REASON,
            },
        });
    }

    return result;
}

/** Host presence only; it never applies, saves or changes an owner mode. */
export function setSunFlyWorldMapSchematicHostAvailability(
    sources: Readonly<SunFlyWorldMapOwnerSources>,
    attached: boolean,
    unavailableReason = "World Map schematic host is not attached",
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
