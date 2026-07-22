export type WorldMapPoint3 = {
    readonly x: number;
    readonly y: number;
    readonly z: number;
};

export type WorldMapAabb = {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
    readonly minZ: number;
    readonly maxZ: number;
};

export type WorldMapGridReference = {
    readonly originWorld: WorldMapPoint3;
    readonly baseCellSize: number;
    /** Canonical physical calibration owned by World Scale, not by Map. */
    readonly metersPerWorldUnit: number;
};

export interface WorldMapDocumentGridSource {
    getWorldMapGridReference(): Readonly<WorldMapGridReference> | null;
}

export type WorldMapDocumentConfig = {
    /** Индекс первой canonical cell по X, а не произвольная world-coordinate. */
    min_cell_x: number;
    /** Индекс первой canonical cell по Z, а не произвольная world-coordinate. */
    min_cell_z: number;
    /** Индекс первой canonical cell по Y для volume owners. */
    min_cell_y: number;
    /** Квадратная страница содержит это число canonical cells на сторону. */
    page_cells: number;
    /** Высота volume-page в canonical cells. */
    page_cells_y: number;
    pages_x: number;
    pages_y: number;
    pages_z: number;
    selected_page_x: number;
    selected_page_y: number;
    selected_page_z: number;
};

export type WorldMapBounds = WorldMapAabb & {
    readonly centerX: number;
    readonly centerY: number;
    readonly centerZ: number;
    readonly sizeX: number;
    readonly sizeY: number;
    readonly sizeZ: number;
};

export type WorldMapPageLayout = {
    readonly pageX: number;
    readonly pageY: number;
    readonly pageZ: number;
    readonly minCellX: number;
    readonly minCellY: number;
    readonly minCellZ: number;
    readonly bounds: WorldMapBounds;
};

export type WorldMapDocumentLayout = {
    readonly reference: WorldMapGridReference;
    readonly bounds: WorldMapBounds;
    readonly selectedPage: WorldMapPageLayout;
    readonly minCellX: number;
    readonly minCellY: number;
    readonly minCellZ: number;
    readonly pageCellsX: number;
    readonly pageCellsY: number;
    readonly pageCellsZ: number;
    readonly pagesX: number;
    readonly pagesY: number;
    readonly pagesZ: number;
    readonly totalCellsX: number;
    readonly totalCellsY: number;
    readonly totalCellsZ: number;
    readonly pageCount: number;
};

export type WorldMapPageAddress = {
    readonly pageX: number;
    readonly pageY: number;
    readonly pageZ: number;
    readonly minCellX: number;
    readonly minCellY: number;
    readonly minCellZ: number;
};

export type WorldMapCellAddress = {
    readonly cellX: number;
    readonly cellY: number;
    readonly cellZ: number;
    readonly localCellX: number;
    readonly localCellY: number;
    readonly localCellZ: number;
    readonly page: WorldMapPageAddress;
};

export type WorldMapPointMembershipSubject = {
    readonly kind: "point";
    readonly point: WorldMapPoint3;
};

export type WorldMapAabbMembershipSubject = {
    readonly kind: "aabb";
    readonly bounds: WorldMapAabb;
};

export type WorldMapPageMembershipSubject =
    | WorldMapPointMembershipSubject
    | WorldMapAabbMembershipSubject;

export type WorldMapPageMembershipUnavailableReason =
    | "invalid_layout"
    | "non_finite_input"
    | "invalid_aabb"
    | "outside_document";

export type WorldMapPointPageMembership = {
    readonly kind: "point";
    readonly intersectsDocument: boolean;
    readonly fullyInsideDocument: boolean;
    readonly pages: ReadonlyArray<WorldMapPageAddress>;
    readonly cell: WorldMapCellAddress | null;
    readonly unavailableReason: WorldMapPageMembershipUnavailableReason | null;
};

export type WorldMapAabbPageMembership = {
    readonly kind: "aabb";
    readonly intersectsDocument: boolean;
    readonly fullyInsideDocument: boolean;
    readonly pages: ReadonlyArray<WorldMapPageAddress>;
    readonly clippedBounds: WorldMapAabb | null;
    readonly unavailableReason: WorldMapPageMembershipUnavailableReason | null;
};

export type WorldMapPageMembership =
    | WorldMapPointPageMembership
    | WorldMapAabbPageMembership;

export function createWorldMapDocumentConfig(): WorldMapDocumentConfig {
    return {
        min_cell_x: -20,
        min_cell_y: -10,
        min_cell_z: -20,
        page_cells: 8,
        page_cells_y: 4,
        pages_x: 5,
        pages_y: 5,
        pages_z: 5,
        selected_page_x: 2,
        selected_page_y: 2,
        selected_page_z: 2,
    };
}

function createBounds(
    reference: Readonly<WorldMapGridReference>,
    minCellX: number,
    minCellY: number,
    minCellZ: number,
    cellsX: number,
    cellsY: number,
    cellsZ: number,
): WorldMapBounds {
    // CHUNK_SYSTEM center-index contract: cell i owns
    // [(i - 0.5) * size, (i + 0.5) * size].
    const size = reference.baseCellSize;
    const minX = reference.originWorld.x + (minCellX - 0.5) * size;
    const minZ = reference.originWorld.z + (minCellZ - 0.5) * size;
    const minY = reference.originWorld.y + (minCellY - 0.5) * size;
    const maxX = minX + cellsX * size;
    const maxZ = minZ + cellsZ * size;
    const maxY = minY + cellsY * size;
    return {
        minX,
        maxX,
        minZ,
        maxZ,
        minY,
        maxY,
        centerX: (minX + maxX) * 0.5,
        centerY: (minY + maxY) * 0.5,
        centerZ: (minZ + maxZ) * 0.5,
        sizeX: maxX - minX,
        sizeY: maxY - minY,
        sizeZ: maxZ - minZ,
    };
}

const EMPTY_WORLD_MAP_PAGE_ADDRESSES: ReadonlyArray<WorldMapPageAddress> = Object.freeze([]);

function isFinitePoint(point: Readonly<WorldMapPoint3>): boolean {
    return Number.isFinite(point.x)
        && Number.isFinite(point.y)
        && Number.isFinite(point.z);
}

function isFiniteAabb(bounds: Readonly<WorldMapAabb>): boolean {
    return Number.isFinite(bounds.minX)
        && Number.isFinite(bounds.maxX)
        && Number.isFinite(bounds.minY)
        && Number.isFinite(bounds.maxY)
        && Number.isFinite(bounds.minZ)
        && Number.isFinite(bounds.maxZ);
}

function isValidMembershipLayout(layout: Readonly<WorldMapDocumentLayout>): boolean {
    return Number.isFinite(layout.reference.baseCellSize)
        && layout.reference.baseCellSize > 0
        && isFinitePoint(layout.reference.originWorld)
        && isFiniteAabb(layout.bounds)
        && Number.isInteger(layout.minCellX)
        && Number.isInteger(layout.minCellY)
        && Number.isInteger(layout.minCellZ)
        && Number.isInteger(layout.pageCellsX)
        && Number.isInteger(layout.pageCellsY)
        && Number.isInteger(layout.pageCellsZ)
        && layout.pageCellsX > 0
        && layout.pageCellsY > 0
        && layout.pageCellsZ > 0
        && Number.isInteger(layout.pagesX)
        && Number.isInteger(layout.pagesY)
        && Number.isInteger(layout.pagesZ)
        && layout.pagesX > 0
        && layout.pagesY > 0
        && layout.pagesZ > 0
        && Number.isInteger(layout.totalCellsX)
        && Number.isInteger(layout.totalCellsY)
        && Number.isInteger(layout.totalCellsZ)
        && layout.totalCellsX === layout.pageCellsX * layout.pagesX
        && layout.totalCellsY === layout.pageCellsY * layout.pagesY
        && layout.totalCellsZ === layout.pageCellsZ * layout.pagesZ;
}

function createPageAddress(
    layout: Readonly<WorldMapDocumentLayout>,
    pageX: number,
    pageY: number,
    pageZ: number,
): WorldMapPageAddress {
    return {
        pageX,
        pageY,
        pageZ,
        minCellX: layout.minCellX + pageX * layout.pageCellsX,
        minCellY: layout.minCellY + pageY * layout.pageCellsY,
        minCellZ: layout.minCellZ + pageZ * layout.pageCellsZ,
    };
}

function createUnavailableMembership(
    kind: "point",
    unavailableReason: WorldMapPageMembershipUnavailableReason,
): WorldMapPointPageMembership;
function createUnavailableMembership(
    kind: "aabb",
    unavailableReason: WorldMapPageMembershipUnavailableReason,
): WorldMapAabbPageMembership;
function createUnavailableMembership(
    kind: "point" | "aabb",
    unavailableReason: WorldMapPageMembershipUnavailableReason,
): WorldMapPageMembership {
    if (kind === "point") {
        return {
            kind,
            intersectsDocument: false,
            fullyInsideDocument: false,
            pages: EMPTY_WORLD_MAP_PAGE_ADDRESSES,
            cell: null,
            unavailableReason,
        };
    }
    return {
        kind,
        intersectsDocument: false,
        fullyInsideDocument: false,
        pages: EMPTY_WORLD_MAP_PAGE_ADDRESSES,
        clippedBounds: null,
        unavailableReason,
    };
}

function resolvePointMembership(
    layout: Readonly<WorldMapDocumentLayout>,
    point: Readonly<WorldMapPoint3>,
): WorldMapPointPageMembership {
    if (!isFinitePoint(point)) {
        return createUnavailableMembership("point", "non_finite_input");
    }
    const size = layout.reference.baseCellSize;
    const cellX = Math.floor((point.x - layout.reference.originWorld.x) / size + 0.5);
    const cellY = Math.floor((point.y - layout.reference.originWorld.y) / size + 0.5);
    const cellZ = Math.floor((point.z - layout.reference.originWorld.z) / size + 0.5);
    if (
        cellX < layout.minCellX
        || cellX >= layout.minCellX + layout.totalCellsX
        || cellY < layout.minCellY
        || cellY >= layout.minCellY + layout.totalCellsY
        || cellZ < layout.minCellZ
        || cellZ >= layout.minCellZ + layout.totalCellsZ
    ) {
        return createUnavailableMembership("point", "outside_document");
    }
    const localDocumentCellX = cellX - layout.minCellX;
    const localDocumentCellY = cellY - layout.minCellY;
    const localDocumentCellZ = cellZ - layout.minCellZ;
    const pageX = Math.floor(localDocumentCellX / layout.pageCellsX);
    const pageY = Math.floor(localDocumentCellY / layout.pageCellsY);
    const pageZ = Math.floor(localDocumentCellZ / layout.pageCellsZ);
    const page = createPageAddress(layout, pageX, pageY, pageZ);
    return {
        kind: "point",
        intersectsDocument: true,
        fullyInsideDocument: true,
        pages: [page],
        cell: {
            cellX,
            cellY,
            cellZ,
            localCellX: localDocumentCellX - pageX * layout.pageCellsX,
            localCellY: localDocumentCellY - pageY * layout.pageCellsY,
            localCellZ: localDocumentCellZ - pageZ * layout.pageCellsZ,
            page,
        },
        unavailableReason: null,
    };
}

type AabbAxisPageRange = {
    readonly firstPage: number;
    readonly lastPage: number;
    readonly clippedMin: number;
    readonly clippedMax: number;
    readonly fullyInside: boolean;
};

function resolveAabbAxisPageRange(
    min: number,
    max: number,
    documentMin: number,
    documentMax: number,
    pageSize: number,
    pageCount: number,
): AabbAxisPageRange | null {
    if (min === max) {
        if (min < documentMin || min >= documentMax) return null;
        const page = Math.min(pageCount - 1, Math.floor((min - documentMin) / pageSize));
        return {
            firstPage: page,
            lastPage: page,
            clippedMin: min,
            clippedMax: max,
            fullyInside: true,
        };
    }
    if (max <= documentMin || min >= documentMax) return null;
    const clippedMin = Math.max(min, documentMin);
    const clippedMax = Math.min(max, documentMax);
    const firstPage = Math.max(0, Math.floor((clippedMin - documentMin) / pageSize));
    const lastPage = Math.min(
        pageCount - 1,
        Math.ceil((clippedMax - documentMin) / pageSize) - 1,
    );
    return {
        firstPage,
        lastPage,
        clippedMin,
        clippedMax,
        fullyInside: min >= documentMin && max <= documentMax,
    };
}

function resolveAabbMembership(
    layout: Readonly<WorldMapDocumentLayout>,
    bounds: Readonly<WorldMapAabb>,
): WorldMapAabbPageMembership {
    if (!isFiniteAabb(bounds)) {
        return createUnavailableMembership("aabb", "non_finite_input");
    }
    if (
        bounds.minX > bounds.maxX
        || bounds.minY > bounds.maxY
        || bounds.minZ > bounds.maxZ
    ) {
        return createUnavailableMembership("aabb", "invalid_aabb");
    }
    const xRange = resolveAabbAxisPageRange(
        bounds.minX,
        bounds.maxX,
        layout.bounds.minX,
        layout.bounds.maxX,
        layout.pageCellsX * layout.reference.baseCellSize,
        layout.pagesX,
    );
    const yRange = resolveAabbAxisPageRange(
        bounds.minY,
        bounds.maxY,
        layout.bounds.minY,
        layout.bounds.maxY,
        layout.pageCellsY * layout.reference.baseCellSize,
        layout.pagesY,
    );
    const zRange = resolveAabbAxisPageRange(
        bounds.minZ,
        bounds.maxZ,
        layout.bounds.minZ,
        layout.bounds.maxZ,
        layout.pageCellsZ * layout.reference.baseCellSize,
        layout.pagesZ,
    );
    if (!xRange || !yRange || !zRange) {
        return createUnavailableMembership("aabb", "outside_document");
    }
    const pages: WorldMapPageAddress[] = [];
    for (let pageY = yRange.firstPage; pageY <= yRange.lastPage; pageY += 1) {
        for (let pageZ = zRange.firstPage; pageZ <= zRange.lastPage; pageZ += 1) {
            for (let pageX = xRange.firstPage; pageX <= xRange.lastPage; pageX += 1) {
                pages.push(createPageAddress(layout, pageX, pageY, pageZ));
            }
        }
    }
    return {
        kind: "aabb",
        intersectsDocument: true,
        fullyInsideDocument: xRange.fullyInside
            && yRange.fullyInside
            && zRange.fullyInside,
        pages,
        clippedBounds: {
            minX: xRange.clippedMin,
            maxX: xRange.clippedMax,
            minY: yRange.clippedMin,
            maxY: yRange.clippedMax,
            minZ: zRange.clippedMin,
            maxZ: zRange.clippedMax,
        },
        unavailableReason: null,
    };
}

/**
 * Адресует authored-точку либо authored AABB в фиксированном Map Document.
 *
 * Граница базовой клетки следует center-index контракту. Общая граница относится
 * к клетке/странице с большим индексом; внешний max документа остаётся снаружи.
 * Ненулевые AABB трактуются как half-open интервалы: касание соседней страницы
 * собственной max-гранью не добавляет эту страницу. Нулевой интервал по оси
 * адресуется как точка. Вне документа возвращаются пустые pages и точная причина.
 */
export function resolveWorldMapPageMembership(
    layout: Readonly<WorldMapDocumentLayout>,
    subject: Readonly<WorldMapPointMembershipSubject>,
): WorldMapPointPageMembership;
export function resolveWorldMapPageMembership(
    layout: Readonly<WorldMapDocumentLayout>,
    subject: Readonly<WorldMapAabbMembershipSubject>,
): WorldMapAabbPageMembership;
export function resolveWorldMapPageMembership(
    layout: Readonly<WorldMapDocumentLayout>,
    subject: Readonly<WorldMapPageMembershipSubject>,
): WorldMapPageMembership;
export function resolveWorldMapPageMembership(
    layout: Readonly<WorldMapDocumentLayout>,
    subject: Readonly<WorldMapPageMembershipSubject>,
): WorldMapPageMembership {
    if (!isValidMembershipLayout(layout)) {
        return subject.kind === "point"
            ? createUnavailableMembership("point", "invalid_layout")
            : createUnavailableMembership("aabb", "invalid_layout");
    }
    if (subject.kind === "point") {
        return resolvePointMembership(layout, subject.point);
    }
    return resolveAabbMembership(layout, subject.bounds);
}

/**
 * Pure document resolver. It never reads Hero focus or runtime Near/Mid/Far
 * windows, so the returned page remains fixed while the world is simulated.
 */
export function resolveWorldMapDocumentLayout(
    document: Readonly<WorldMapDocumentConfig>,
    reference: Readonly<WorldMapGridReference>,
): WorldMapDocumentLayout {
    const totalCellsX = document.page_cells * document.pages_x;
    const totalCellsY = document.page_cells_y * document.pages_y;
    const totalCellsZ = document.page_cells * document.pages_z;
    const selectedMinCellX = document.min_cell_x
        + document.selected_page_x * document.page_cells;
    const selectedMinCellZ = document.min_cell_z
        + document.selected_page_z * document.page_cells;
    const selectedMinCellY = document.min_cell_y
        + document.selected_page_y * document.page_cells_y;
    const stableReference: WorldMapGridReference = {
        originWorld: {
            x: reference.originWorld.x,
            y: reference.originWorld.y,
            z: reference.originWorld.z,
        },
        baseCellSize: reference.baseCellSize,
        metersPerWorldUnit: reference.metersPerWorldUnit,
    };
    return {
        reference: stableReference,
        bounds: createBounds(
            stableReference,
            document.min_cell_x,
            document.min_cell_y,
            document.min_cell_z,
            totalCellsX,
            totalCellsY,
            totalCellsZ,
        ),
        selectedPage: {
            pageX: document.selected_page_x,
            pageY: document.selected_page_y,
            pageZ: document.selected_page_z,
            minCellX: selectedMinCellX,
            minCellY: selectedMinCellY,
            minCellZ: selectedMinCellZ,
            bounds: createBounds(
                stableReference,
                selectedMinCellX,
                selectedMinCellY,
                selectedMinCellZ,
                document.page_cells,
                document.page_cells_y,
                document.page_cells,
            ),
        },
        minCellX: document.min_cell_x,
        minCellY: document.min_cell_y,
        minCellZ: document.min_cell_z,
        pageCellsX: document.page_cells,
        pageCellsY: document.page_cells_y,
        pageCellsZ: document.page_cells,
        pagesX: document.pages_x,
        pagesY: document.pages_y,
        pagesZ: document.pages_z,
        totalCellsX,
        totalCellsY,
        totalCellsZ,
        pageCount: document.pages_x * document.pages_y * document.pages_z,
    };
}
