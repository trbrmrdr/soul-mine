export type WorldMapGridReference = {
    readonly originWorld: { x: number; y: number; z: number };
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

export type WorldMapBounds = {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
    readonly minY: number;
    readonly maxY: number;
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
    readonly totalCellsX: number;
    readonly totalCellsY: number;
    readonly totalCellsZ: number;
    readonly pageCount: number;
};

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
        totalCellsX,
        totalCellsY,
        totalCellsZ,
        pageCount: document.pages_x * document.pages_y * document.pages_z,
    };
}
