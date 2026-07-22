/**
 * Нейтральный read-only контракт authored-представления слоя мира.
 *
 * Этот файл намеренно не импортирует WorldMap: owner публикует только данные и
 * metadata, а конкретный consumer владеет config, channel mask и renderer-ом.
 */

export type WorldAuthoredSchematicDatumKind =
    | "scalar"
    | "point"
    | "volume"
    | "edge"
    | "vector";

export type WorldAuthoredSchematicLegendShape =
    | "line"
    | "point"
    | "area"
    | "volume"
    | "vector";

export type WorldAuthoredSchematicGlyph =
    | "point"
    | "rock"
    | "shrub"
    | "cover"
    | "tree"
    | "grass"
    | "island"
    | "landmark";

export type WorldAuthoredSchematicBounds = {
    readonly minX: number;
    readonly minY: number;
    readonly minZ: number;
    readonly maxX: number;
    readonly maxY: number;
    readonly maxZ: number;
};

export type WorldAuthoredSchematicChannel = {
    /** Stable owner-local id; display labels are not identities. */
    readonly id: string;
    readonly label: string;
    readonly description: string;
    readonly color: string | number;
    /** Optional owner-authored palette for scalar/surface presentation. */
    readonly palette?: {
        readonly low: string | number;
        readonly high: string | number;
        readonly empty?: string | number;
    };
    readonly shape: WorldAuthoredSchematicLegendShape;
    readonly defaultEnabled: boolean;
    /** Only surface channels participate in Map display spacing. */
    readonly surfaceStackOrder?: number;
};

export type WorldAuthoredSchematicBudget = {
    readonly maxTotal: number;
    readonly maxScalars: number;
    readonly maxPoints: number;
    readonly maxVolumes: number;
    readonly maxEdges: number;
    readonly maxVectors: number;
};

export type WorldAuthoredSchematicQuery = {
    readonly bounds: WorldAuthoredSchematicBounds;
    readonly selectedPageBounds: WorldAuthoredSchematicBounds;
    readonly detailBounds: WorldAuthoredSchematicBounds;
    readonly baseCellSize: number;
    readonly pageRing: number;
    readonly budget: WorldAuthoredSchematicBudget;
    /** Consumer-owned mask. The source must not cache or mutate it. */
    readonly isChannelEnabled: (channelId: string) => boolean;
};

type WorldAuthoredSchematicDatumBase = {
    /** Stable inside one authored revision and query bounds. */
    readonly id: string;
    readonly channelId: string;
    readonly kind: WorldAuthoredSchematicDatumKind;
};

export type WorldAuthoredSchematicScalar = WorldAuthoredSchematicDatumBase & {
    readonly kind: "scalar";
    readonly centerX: number;
    readonly centerY: number;
    readonly centerZ: number;
    readonly sizeX: number;
    readonly sizeZ: number;
    readonly value: number;
    readonly surface?: boolean;
};

export type WorldAuthoredSchematicPoint = WorldAuthoredSchematicDatumBase & {
    readonly kind: "point";
    readonly centerX: number;
    readonly centerY: number;
    readonly centerZ: number;
    readonly sizeX: number;
    readonly sizeY: number;
    readonly sizeZ: number;
    readonly glyph?: WorldAuthoredSchematicGlyph;
    readonly value?: number;
    readonly surface?: boolean;
};

export type WorldAuthoredSchematicVolume = WorldAuthoredSchematicDatumBase & {
    readonly kind: "volume";
    readonly centerX: number;
    readonly centerY: number;
    readonly centerZ: number;
    readonly sizeX: number;
    readonly sizeY: number;
    readonly sizeZ: number;
    readonly shape?: "box" | "ellipsoid";
    readonly value?: number;
};

export type WorldAuthoredSchematicEdge = WorldAuthoredSchematicDatumBase & {
    readonly kind: "edge";
    readonly startX: number;
    readonly startY: number;
    readonly startZ: number;
    readonly endX: number;
    readonly endY: number;
    readonly endZ: number;
    readonly thickness?: number;
};

export type WorldAuthoredSchematicVector = WorldAuthoredSchematicDatumBase & {
    readonly kind: "vector";
    readonly startX: number;
    readonly startY: number;
    readonly startZ: number;
    readonly vectorX: number;
    readonly vectorY: number;
    readonly vectorZ: number;
    readonly strength?: number;
    readonly thickness?: number;
};

export type WorldAuthoredSchematicDatum =
    | WorldAuthoredSchematicScalar
    | WorldAuthoredSchematicPoint
    | WorldAuthoredSchematicVolume
    | WorldAuthoredSchematicEdge
    | WorldAuthoredSchematicVector;

export type WorldAuthoredSchematicVisitor = (
    datum: Readonly<WorldAuthoredSchematicDatum>,
) => boolean;

export type WorldAuthoredSchematicSnapshot = {
    readonly ownerId: string;
    readonly layerId: string;
    readonly available: boolean;
    readonly unavailableReason: string;
    readonly authoredRevision: string | number;
};

export interface WorldAuthoredSchematicSource {
    readonly ownerId: string;
    readonly layerId: string;
    readonly channels: readonly WorldAuthoredSchematicChannel[];
    getWorldAuthoredSchematicSnapshot(): Readonly<WorldAuthoredSchematicSnapshot>;
    forEachWorldAuthoredSchematicDatum(
        query: Readonly<WorldAuthoredSchematicQuery>,
        visitor: WorldAuthoredSchematicVisitor,
    ): void;
}

/**
 * Честная capability-заглушка для владельца, который ещё не публикует bounded
 * authored source. Она не объявляет каналы и никогда не подменяет отсутствие
 * данных placeholder geometry.
 */
export class UnavailableWorldAuthoredSchematicSource implements WorldAuthoredSchematicSource {
    readonly channels: readonly WorldAuthoredSchematicChannel[] = [];
    private readonly _snapshot: WorldAuthoredSchematicSnapshot;

    constructor(
        readonly ownerId: string,
        readonly layerId: string,
        unavailableReason: string,
    ) {
        this._snapshot = {
            ownerId,
            layerId,
            available: false,
            unavailableReason,
            authoredRevision: `unavailable:${ownerId}/${layerId}`,
        };
    }

    getWorldAuthoredSchematicSnapshot() {
        return this._snapshot;
    }

    forEachWorldAuthoredSchematicDatum() {
        // Unavailable capability не перечисляет и не синтезирует fake данные.
    }
}

export function getWorldAuthoredSchematicChannelKey(
    ownerId: string,
    layerId: string,
    channelId: string,
) {
    return `${ownerId}/${layerId}/${channelId}`;
}
