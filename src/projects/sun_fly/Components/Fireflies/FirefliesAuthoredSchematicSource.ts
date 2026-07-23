import type {
    WorldAuthoredSchematicChannel,
    WorldAuthoredSchematicPoint,
    WorldAuthoredSchematicQuery,
    WorldAuthoredSchematicScalar,
    WorldAuthoredSchematicSnapshot,
    WorldAuthoredSchematicSource,
    WorldAuthoredSchematicVisitor,
} from "../WorldField/WorldAuthoredSchematicSource";
import {
    FIREFLY_MEADOW_LAYOUT_HARD_BUDGET,
    FireflyMeadowLayout,
} from "./FireflyMeadowLayout";
import {
    FIREFLY_MEADOW_LAYER_ID,
    FIREFLY_MEADOW_OWNER_ID,
    type FireflyMeadowLayoutConfig,
    type FireflyMeadowWorldHabitatPort,
} from "./FireflyMeadowTypes";

export const FIREFLIES_AUTHORED_SCHEMATIC_COLORS = {
    meadowDensityLow: "#12251f",
    meadowDensityHigh: "#8fe8a6",
    clusters: "#e8ff8f",
} as const;

export const FIREFLIES_MEADOW_DENSITY_CHANNEL_ID = "meadow_density" as const;
export const FIREFLIES_CLUSTERS_CHANNEL_ID = "clusters" as const;

export const FIREFLIES_AUTHORED_SCHEMATIC_CHANNELS:
readonly WorldAuthoredSchematicChannel[] = [
    {
        id: FIREFLIES_MEADOW_DENSITY_CHANNEL_ID,
        label: "Meadow Density",
        description: "Authored meadow noise × neutral habitat в canonical base cells; production particles не читаются.",
        color: FIREFLIES_AUTHORED_SCHEMATIC_COLORS.meadowDensityHigh,
        palette: {
            low: FIREFLIES_AUTHORED_SCHEMATIC_COLORS.meadowDensityLow,
            high: FIREFLIES_AUTHORED_SCHEMATIC_COLORS.meadowDensityHigh,
        },
        shape: "area",
        defaultEnabled: true,
        surfaceStackOrder: 3,
    },
    {
        id: FIREFLIES_CLUSTERS_CHANNEL_ID,
        label: "Clusters",
        description: "Стабильные логические cluster slots выбранной detail page, не отдельные визуальные частицы.",
        color: FIREFLIES_AUTHORED_SCHEMATIC_COLORS.clusters,
        shape: "point",
        defaultEnabled: true,
    },
] as const;

export type FirefliesAuthoredSchematicSourceInput = {
    readonly getLayoutConfig: () => Readonly<FireflyMeadowLayoutConfig>;
    readonly worldHabitat: FireflyMeadowWorldHabitatPort;
};

type MutableSnapshot = {
    -readonly [Key in keyof WorldAuthoredSchematicSnapshot]: WorldAuthoredSchematicSnapshot[Key];
};

type MutableScalar = {
    -readonly [Key in keyof WorldAuthoredSchematicScalar]: WorldAuthoredSchematicScalar[Key];
};

type MutablePoint = {
    -readonly [Key in keyof WorldAuthoredSchematicPoint]: WorldAuthoredSchematicPoint[Key];
};

const finiteBudget = (value: number) => {
    const normalized = Math.floor(Number(value));
    return Number.isFinite(normalized)
        ? Math.max(0, Math.min(FIREFLY_MEADOW_LAYOUT_HARD_BUDGET, normalized))
        : 0;
};

/**
 * Owner-side read-only capability authored-каталога Fireflies.
 * Здесь нет импорта WorldMap, runtime residency и production renderer-а.
 */
export class FirefliesAuthoredSchematicSource implements WorldAuthoredSchematicSource {
    readonly ownerId = FIREFLY_MEADOW_OWNER_ID;
    readonly layerId = FIREFLY_MEADOW_LAYER_ID;
    readonly channels = FIREFLIES_AUTHORED_SCHEMATIC_CHANNELS;

    private readonly _layout: FireflyMeadowLayout;
    private readonly _snapshot: WorldAuthoredSchematicSnapshot = {
        ownerId: FIREFLY_MEADOW_OWNER_ID,
        layerId: FIREFLY_MEADOW_LAYER_ID,
        available: false,
        unavailableReason: "Canonical Fireflies world/habitat port ещё не проверен.",
        authoredRevision: "unavailable",
    };
    private readonly _scalar: MutableScalar = {
        id: "",
        channelId: FIREFLIES_MEADOW_DENSITY_CHANNEL_ID,
        kind: "scalar",
        centerX: 0,
        centerY: 0,
        centerZ: 0,
        sizeX: 1,
        sizeZ: 1,
        value: 0,
        surface: true,
    };
    private readonly _point: MutablePoint = {
        id: "",
        channelId: FIREFLIES_CLUSTERS_CHANNEL_ID,
        kind: "point",
        centerX: 0,
        centerY: 0,
        centerZ: 0,
        sizeX: 1,
        sizeY: 1,
        sizeZ: 1,
        glyph: "point",
        value: 0,
        surface: true,
    };
    private readonly _clusterBounds = {
        minX: 0,
        minZ: 0,
        maxX: 0,
        maxZ: 0,
    };

    constructor(private readonly _input: FirefliesAuthoredSchematicSourceInput) {
        this._layout = new FireflyMeadowLayout(
            _input.getLayoutConfig,
            _input.worldHabitat,
        );
    }

    getWorldAuthoredSchematicSnapshot(): Readonly<WorldAuthoredSchematicSnapshot> {
        const port = this._input.worldHabitat;
        const snapshot = this._snapshot as MutableSnapshot;
        const originAvailable = Number.isFinite(port.originX)
            && Number.isFinite(port.originY)
            && Number.isFinite(port.originZ);
        snapshot.available = port.available && originAvailable;
        snapshot.unavailableReason = snapshot.available
            ? ""
            : !port.available
                ? port.unavailableReason
                    || "Canonical Fireflies world/habitat port недоступен."
                : "Canonical Fireflies world origin содержит нечисловые координаты.";
        snapshot.authoredRevision = snapshot.available
            ? this._layout.getAuthoredRevision()
            : `unavailable|${port.authoredRevision}|${snapshot.unavailableReason}`;
        return this._snapshot;
    }

    forEachWorldAuthoredSchematicDatum(
        query: Readonly<WorldAuthoredSchematicQuery>,
        visitor: WorldAuthoredSchematicVisitor,
    ) {
        const densityEnabled = query.isChannelEnabled(
            FIREFLIES_MEADOW_DENSITY_CHANNEL_ID,
        );
        const clustersEnabled = query.isChannelEnabled(FIREFLIES_CLUSTERS_CHANNEL_ID);
        // Channel guards стоят до snapshot/layout: disabled source имеет нулевой sampling cost.
        if (!densityEnabled && !clustersEnabled) return;
        if (!this.getWorldAuthoredSchematicSnapshot().available) return;

        const totalBudget = finiteBudget(query.budget.maxTotal);
        const scalarTypeBudget = densityEnabled
            ? finiteBudget(query.budget.maxScalars)
            : 0;
        const pointTypeBudget = clustersEnabled
            ? finiteBudget(query.budget.maxPoints)
            : 0;
        const baseCellSize = Number(query.baseCellSize);
        if (totalBudget <= 0 || !Number.isFinite(baseCellSize) || baseCellSize <= 0) return;

        let totalCount = 0;
        let accepting = true;
        let densityBudget = Math.min(totalBudget, scalarTypeBudget);
        // При двух активных каналах оставляем часть total budget для detail points.
        if (clustersEnabled && pointTypeBudget > 0 && totalBudget > 1) {
            densityBudget = Math.min(densityBudget, Math.ceil(totalBudget * 0.5));
        }

        if (densityBudget > 0) {
            const scalar = this._scalar;
            scalar.sizeX = baseCellSize * 0.88;
            scalar.sizeZ = baseCellSize * 0.88;
            this._layout.forEachMeadowCell(
                query.bounds,
                baseCellSize,
                densityBudget,
                (sample) => {
                    scalar.id = sample.id;
                    scalar.centerX = sample.centerX;
                    scalar.centerY = sample.centerY;
                    scalar.centerZ = sample.centerZ;
                    scalar.value = sample.density;
                    totalCount++;
                    accepting = visitor(scalar);
                    return accepting && totalCount < totalBudget;
                },
            );
            if (!accepting || totalCount >= totalBudget) return;
        }

        const pointBudget = Math.min(pointTypeBudget, totalBudget - totalCount);
        if (!clustersEnabled || pointBudget <= 0) return;

        const detail = query.detailBounds;
        const clusterBounds = this._clusterBounds;
        // detailBounds уже представляет selected page и разрешённый Map page ring.
        clusterBounds.minX = detail.minX;
        clusterBounds.minZ = detail.minZ;
        clusterBounds.maxX = detail.maxX;
        clusterBounds.maxZ = detail.maxZ;
        if (clusterBounds.maxX < clusterBounds.minX
            || clusterBounds.maxZ < clusterBounds.minZ) return;

        const point = this._point;
        point.sizeX = baseCellSize * 0.12;
        point.sizeY = baseCellSize * 0.18;
        point.sizeZ = baseCellSize * 0.12;
        this._layout.forEachCluster(
            clusterBounds,
            baseCellSize,
            pointBudget,
            (sample) => {
                point.id = sample.id;
                point.centerX = sample.centerX;
                point.centerY = sample.centerY;
                point.centerZ = sample.centerZ;
                point.value = sample.density;
                totalCount++;
                accepting = visitor(point);
                return accepting && totalCount < totalBudget;
            },
        );
    }
}
