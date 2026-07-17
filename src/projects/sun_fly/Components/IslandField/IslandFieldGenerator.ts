import {
    BufferGeometry,
    Float32BufferAttribute,
} from "three";

import type {
    IslandFieldConfig,
    IslandFieldIslandType,
} from "./IslandFieldConfig";

export interface IslandFieldRecordShape {
    offsetXCells: number;
    offsetYCells: number;
    offsetZCells: number;
    radiusXCells: number;
    radiusZCells: number;
    rotation: number;
    topReliefCells: number;
    edgeDepthCells: number;
    coreDepthCells: number;
    undersidePower: number;
    boundaryIrregularity: number;
    boundarySmoothness: number;
    contourSegments: number;
    phaseA: number;
    phaseB: number;
    detailPhase: number;
    islandType: IslandFieldIslandType;
}

export interface IslandFieldGeometryBuildResult {
    geometry: BufferGeometry;
    triangles: number;
    bytes: number;
    occupiedCells: number;
}

const UINT32_RANGE = 4294967296;
const TAU = Math.PI * 2;

const mixUint32 = (value: number) => {
    let mixed = value >>> 0;
    mixed ^= mixed >>> 16;
    mixed = Math.imul(mixed, 0x7feb352d);
    mixed ^= mixed >>> 15;
    mixed = Math.imul(mixed, 0x846ca68b);
    mixed ^= mixed >>> 16;
    return mixed >>> 0;
};

/** Stable hash for signed global cell coordinates and independent channels. */
export function hashIslandFieldCell(
    cellX: number,
    cellY: number,
    cellZ: number,
    seed: number,
    channel = 0,
) {
    let hash = mixUint32(Math.round(seed) ^ Math.imul(Math.round(channel) + 1, 0x9e3779b1));
    hash = mixUint32(hash ^ Math.imul(Math.round(cellX), 0x85ebca6b));
    hash = mixUint32(hash ^ Math.imul(Math.round(cellY), 0xc2b2ae35));
    hash = mixUint32(hash ^ Math.imul(Math.round(cellZ), 0x27d4eb2f));
    return hash / UINT32_RANGE;
}

export function islandFieldRecordKey(cellX: number, cellY: number, cellZ: number) {
    return `${Math.round(cellX)}:${Math.round(cellY)}:${Math.round(cellZ)}`;
}

export function shouldGenerateIslandFieldRecord(
    cellX: number,
    cellY: number,
    cellZ: number,
    config: IslandFieldConfig,
) {
    const generation = config.generation;
    if (cellY < generation.min_cell_y || cellY > generation.max_cell_y) return false;
    const spacing = Math.max(1, Math.round(generation.spacing_cells));
    if (cellX % spacing !== 0 || cellY % spacing !== 0 || cellZ % spacing !== 0) return false;
    return hashIslandFieldCell(cellX, cellY, cellZ, generation.seed, 0) < generation.density;
}

export function createIslandFieldRecordShape(
    cellX: number,
    cellY: number,
    cellZ: number,
    config: IslandFieldConfig,
): IslandFieldRecordShape {
    const generation = config.generation;
    const shape = config.shape;
    const radiusT = hashIslandFieldCell(cellX, cellY, cellZ, generation.seed, 1);
    const aspectT = hashIslandFieldCell(cellX, cellY, cellZ, generation.seed, 2);
    const radius = shape.radius_min_cells
        + (shape.radius_max_cells - shape.radius_min_cells) * radiusT;
    const aspect = 0.72 + aspectT * 0.56;

    let typeRadiusScale = 1;
    let typeReliefScale = 1;
    let typeDepthScale = 1;
    let typePowerOffset = 0;
    if (generation.island_type === "plateau") {
        typeRadiusScale = 1.16;
        typeReliefScale = 0.58;
        typeDepthScale = 0.72;
        typePowerOffset = -0.2;
    } else if (generation.island_type === "spire") {
        typeRadiusScale = 0.88;
        typeReliefScale = 0.82;
        typeDepthScale = 1.65;
        typePowerOffset = 0.55;
    }

    const horizontalJitter = generation.horizontal_jitter_cells;
    const verticalJitter = generation.vertical_jitter_cells;
    return {
        offsetXCells: (hashIslandFieldCell(cellX, cellY, cellZ, generation.seed, 3) * 2 - 1)
            * horizontalJitter,
        offsetYCells: (hashIslandFieldCell(cellX, cellY, cellZ, generation.seed, 4) * 2 - 1)
            * verticalJitter,
        offsetZCells: (hashIslandFieldCell(cellX, cellY, cellZ, generation.seed, 5) * 2 - 1)
            * horizontalJitter,
        radiusXCells: radius * typeRadiusScale * aspect,
        radiusZCells: radius * typeRadiusScale / aspect,
        rotation: hashIslandFieldCell(cellX, cellY, cellZ, generation.seed, 6) * TAU,
        topReliefCells: shape.top_relief_cells * typeReliefScale
            * (0.72 + hashIslandFieldCell(cellX, cellY, cellZ, generation.seed, 7) * 0.56),
        edgeDepthCells: shape.edge_depth_cells,
        coreDepthCells: shape.core_depth_cells * typeDepthScale
            * (0.78 + hashIslandFieldCell(cellX, cellY, cellZ, generation.seed, 8) * 0.5),
        undersidePower: Math.max(0.2, shape.underside_power + typePowerOffset),
        boundaryIrregularity: shape.boundary_irregularity
            * (0.7 + hashIslandFieldCell(cellX, cellY, cellZ, generation.seed, 9) * 0.6),
        boundarySmoothness: shape.boundary_smoothness,
        contourSegments: shape.contour_segments,
        phaseA: hashIslandFieldCell(cellX, cellY, cellZ, generation.seed, 10) * TAU,
        phaseB: hashIslandFieldCell(cellX, cellY, cellZ, generation.seed, 11) * TAU,
        detailPhase: hashIslandFieldCell(cellX, cellY, cellZ, generation.seed, 12) * TAU,
        islandType: generation.island_type,
    };
}

export interface IslandFieldSurfaceSample {
    radial: number;
    inside: boolean;
    top: number;
    bottom: number;
    sideDistance: number;
}

export interface IslandFieldSurfaceBounds {
    /** Консервативный полуразмер вдоль повёрнутой локальной оси X острова. */
    radiusX: number;
    /** Консервативный полуразмер вдоль повёрнутой локальной оси Z острова. */
    radiusZ: number;
    /** Верхняя граница поверхности относительно anchor записи. */
    top: number;
    /** Нижняя граница поверхности относительно anchor записи. */
    bottom: number;
}

export const getIslandFieldBoundaryRadiusAtAngle = (
    angle: number,
    shape: IslandFieldRecordShape,
) => {
    const smoothness = Math.max(0, Math.min(1, shape.boundarySmoothness ?? 0));
    const lowFrequency = 1 - smoothness * 0.28;
    const highFrequency = 1 - smoothness * 0.92;
    return Math.max(
        0.55,
        1
            + Math.sin(angle * 3 + shape.phaseA)
                * shape.boundaryIrregularity * lowFrequency
            + Math.sin(angle * 5 + shape.phaseB)
                * shape.boundaryIrregularity * 0.42 * highFrequency,
    );
};

const getIslandFieldBoundaryMaximum = (shape: IslandFieldRecordShape) => {
    const smoothness = Math.max(0, Math.min(1, shape.boundarySmoothness ?? 0));
    const lowFrequency = 1 - smoothness * 0.28;
    const highFrequency = 1 - smoothness * 0.92;
    return Math.max(
        0.55,
        1 + Math.abs(shape.boundaryIrregularity)
            * (lowFrequency + 0.42 * highFrequency),
    );
};

/**
 * Дешёвые консервативные bounds из того же аналитического контракта, что читают
 * render, Grass и collision. Потребители не восстанавливают radius/depth сами.
 */
export const getIslandFieldSurfaceBounds = (
    shape: IslandFieldRecordShape,
    cellSize: number,
    out: IslandFieldSurfaceBounds,
) => {
    const safeCellSize = Math.max(0.01, Number.isFinite(cellSize) ? cellSize : 1);
    const boundaryMaximum = getIslandFieldBoundaryMaximum(shape);
    const topAmplitude = Math.max(0, shape.topReliefCells) * safeCellSize;
    const edgeDepth = Math.max(0, shape.edgeDepthCells) * safeCellSize;
    const coreDepth = Math.max(0, shape.coreDepthCells) * safeCellSize;
    const spireDepth = shape.islandType === "spire" ? coreDepth * 0.45 : 0;

    out.radiusX = Math.max(0.001, shape.radiusXCells * safeCellSize * boundaryMaximum);
    out.radiusZ = Math.max(0.001, shape.radiusZCells * safeCellSize * boundaryMaximum);
    // sampleIslandFieldSurface добавляет не более 14% signed-detail, а broad-term
    // неотрицателен: эта пара консервативно содержит все surface samples.
    out.top = topAmplitude * 1.14;
    out.bottom = -(topAmplitude * 0.14 + edgeDepth + coreDepth + spireDepth);
    return out;
};

/**
 * Conservative world-space X/Z radius for a rotated irregular island.
 *
 * The collision broadphase deliberately uses one symmetric radius: using
 * radiusX for world X and radiusZ for world Z misses rotated ellipses.
 */
export const getIslandFieldHorizontalExtent = (
    shape: IslandFieldRecordShape,
    cellSize: number,
) => {
    const boundaryMaximum = getIslandFieldBoundaryMaximum(shape);
    return Math.max(shape.radiusXCells, shape.radiusZCells)
        * Math.max(0.01, cellSize)
        * boundaryMaximum;
};

/**
 * Canonical allocation-free surface sampler shared by render, grass and
 * collision adapters. Coordinates are relative to the island record anchor.
 */
export const sampleIslandFieldSurface = (
    x: number,
    z: number,
    shape: IslandFieldRecordShape,
    cellSize: number,
    out: IslandFieldSurfaceSample,
) => {
    const cos = Math.cos(shape.rotation);
    const sin = Math.sin(shape.rotation);
    const rotatedX = cos * x + sin * z;
    const rotatedZ = -sin * x + cos * z;
    const normalizedX = rotatedX / Math.max(0.001, shape.radiusXCells * cellSize);
    const normalizedZ = rotatedZ / Math.max(0.001, shape.radiusZCells * cellSize);
    const angle = Math.atan2(normalizedZ, normalizedX);
    const radialBase = Math.sqrt(normalizedX * normalizedX + normalizedZ * normalizedZ);
    const boundary = getIslandFieldBoundaryRadiusAtAngle(angle, shape);
    const radial = radialBase / boundary;
    const core = Math.max(0, 1 - radial);
    const broadTop = Math.pow(core, shape.islandType === "plateau" ? 0.42 : 0.78);
    const detail = (
        Math.sin(normalizedX * 5.1 + shape.detailPhase)
        * Math.sin(normalizedZ * 4.3 - shape.detailPhase * 0.7)
    ) * core * 0.14;
    const top = shape.topReliefCells * cellSize * (broadTop + detail);
    const undersideCore = Math.pow(core, shape.undersidePower);
    const spire = shape.islandType === "spire"
        ? Math.pow(core, 3.2) * shape.coreDepthCells * cellSize * 0.45
        : 0;
    const thickness = shape.edgeDepthCells * cellSize
        + shape.coreDepthCells * cellSize * undersideCore
        + spire;

    out.radial = radial;
    out.inside = radial <= 1;
    out.top = top;
    out.bottom = top - thickness;
    out.sideDistance = (radial - 1)
        * Math.max(0.001, Math.min(shape.radiusXCells, shape.radiusZCells) * cellSize);
    return out;
};

const pushVertex = (
    positions: number[],
    uvs: number[],
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
) => {
    const index = positions.length / 3;
    positions.push(x, y, z);
    uvs.push(u, v);
    return index;
};

const makeSurfaceSample = (): IslandFieldSurfaceSample => ({
    radial: 0,
    inside: false,
    top: 0,
    bottom: 0,
    sideDistance: 0,
});

/**
 * Creates a compact closed polar shell. All LODs use the same smooth analytic
 * contour; resolution changes only the number of angular/radial samples.
 */
export function createIslandFieldGeometry(
    shape: IslandFieldRecordShape,
    resolution: number,
    cellSize: number,
): IslandFieldGeometryBuildResult {
    const resolutionLevel = Math.max(3, Math.min(64, Math.round(resolution)));
    const safeCellSize = Math.max(0.01, Number.isFinite(cellSize) ? cellSize : 1);
    // A fixed minimum contour prevents Far from becoming a square. Higher LOD
    // adds rings and contour detail without changing the analytic silhouette.
    const angularSegments = Math.max(16, Math.min(96, Math.round(shape.contourSegments)));
    const radialSegments = Math.max(2, Math.min(32, Math.round(resolutionLevel * 0.5)));
    const occupiedCells = angularSegments * radialSegments;

    const positions: number[] = [];
    const uvs: number[] = [];
    const topIndices: number[] = [];
    const bottomIndices: number[] = [];
    const sideIndices: number[] = [];
    const topRings: number[][] = [];
    const bottomRings: number[][] = [];
    const sample = makeSurfaceSample();
    const cosRotation = Math.cos(shape.rotation);
    const sinRotation = Math.sin(shape.rotation);
    const pointAt = (radialT: number, angularIndex: number) => {
        const angle = angularIndex / angularSegments * TAU;
        const boundary = getIslandFieldBoundaryRadiusAtAngle(angle, shape);
        const rotatedX = Math.cos(angle) * boundary * radialT
            * shape.radiusXCells * safeCellSize;
        const rotatedZ = Math.sin(angle) * boundary * radialT
            * shape.radiusZCells * safeCellSize;
        return {
            x: cosRotation * rotatedX - sinRotation * rotatedZ,
            z: sinRotation * rotatedX + cosRotation * rotatedZ,
        };
    };

    sampleIslandFieldSurface(0, 0, shape, safeCellSize, sample);
    const topCenter = pushVertex(positions, uvs, 0, sample.top, 0, 0.5, 0.5);
    const bottomCenter = pushVertex(positions, uvs, 0, sample.bottom, 0, 0.5, 0.5);

    for (let ring = 1; ring <= radialSegments; ring++) {
        const radialT = ring / radialSegments;
        const topRing: number[] = [];
        const bottomRing: number[] = [];
        for (let angular = 0; angular < angularSegments; angular++) {
            const point = pointAt(radialT, angular);
            sampleIslandFieldSurface(point.x, point.z, shape, safeCellSize, sample);
            const u = 0.5 + point.x / Math.max(0.001, shape.radiusXCells * safeCellSize * 2.8);
            const v = 0.5 + point.z / Math.max(0.001, shape.radiusZCells * safeCellSize * 2.8);
            topRing.push(pushVertex(positions, uvs, point.x, sample.top, point.z, u, v));
            bottomRing.push(pushVertex(positions, uvs, point.x, sample.bottom, point.z, u, v));
        }
        topRings.push(topRing);
        bottomRings.push(bottomRing);
    }

    const firstTopRing = topRings[0];
    const firstBottomRing = bottomRings[0];
    for (let angular = 0; angular < angularSegments; angular++) {
        const next = (angular + 1) % angularSegments;
        topIndices.push(topCenter, firstTopRing[next], firstTopRing[angular]);
        bottomIndices.push(bottomCenter, firstBottomRing[angular], firstBottomRing[next]);
    }

    for (let ring = 1; ring < radialSegments; ring++) {
        const innerTop = topRings[ring - 1];
        const outerTop = topRings[ring];
        const innerBottom = bottomRings[ring - 1];
        const outerBottom = bottomRings[ring];
        for (let angular = 0; angular < angularSegments; angular++) {
            const next = (angular + 1) % angularSegments;
            topIndices.push(
                innerTop[angular], innerTop[next], outerTop[next],
                innerTop[angular], outerTop[next], outerTop[angular],
            );
            bottomIndices.push(
                innerBottom[angular], outerBottom[next], innerBottom[next],
                innerBottom[angular], outerBottom[angular], outerBottom[next],
            );
        }
    }

    const sideTop: number[] = [];
    const sideBottom: number[] = [];
    for (let angular = 0; angular < angularSegments; angular++) {
        const point = pointAt(1, angular);
        sampleIslandFieldSurface(point.x, point.z, shape, safeCellSize, sample);
        const u = angular / angularSegments;
        sideTop.push(pushVertex(positions, uvs, point.x, sample.top, point.z, u, 1));
        sideBottom.push(pushVertex(positions, uvs, point.x, sample.bottom, point.z, u, 0));
    }
    for (let angular = 0; angular < angularSegments; angular++) {
        const next = (angular + 1) % angularSegments;
        // Keep separate side vertices for a clean material seam while sharing
        // vertices around the contour for smooth side normals.
        sideIndices.push(
            sideTop[angular], sideBottom[next], sideBottom[angular],
            sideTop[angular], sideTop[next], sideBottom[next],
        );
    }

    const indices = topIndices.concat(sideIndices, bottomIndices);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.clearGroups();
    geometry.addGroup(0, topIndices.length, 0);
    geometry.addGroup(topIndices.length, sideIndices.length, 1);
    geometry.addGroup(topIndices.length + sideIndices.length, bottomIndices.length, 2);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    const positionBytes = positions.length * Float32Array.BYTES_PER_ELEMENT;
    const uvBytes = uvs.length * Float32Array.BYTES_PER_ELEMENT;
    const normalBytes = positionBytes;
    const indexBytes = positions.length / 3 > 65535
        ? indices.length * Uint32Array.BYTES_PER_ELEMENT
        : indices.length * Uint16Array.BYTES_PER_ELEMENT;
    return {
        geometry,
        triangles: indices.length / 3,
        bytes: positionBytes + uvBytes + normalBytes + indexBytes,
        occupiedCells,
    };
}
