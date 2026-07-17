import {
    getIslandFieldSurfaceBounds,
    type IslandFieldRecordShape,
    type IslandFieldSurfaceBounds,
} from "../IslandField/IslandFieldGenerator";
import type { CloudFieldStateObstacle } from "./CloudFieldState";

export interface CloudFieldIslandObstacleRecord {
    key: string;
    tier: "near" | "mid" | "far" | "preload" | "outside";
    localY: number;
    shape: IslandFieldRecordShape;
    renderFade: number;
    renderScale: number;
}

export interface CloudFieldIslandObstacleProjection {
    fieldCenterX: number;
    fieldCenterZ: number;
    stateCenterX: number;
    stateCenterZ: number;
    stateHalfWorld: number;
    rootWorldY: number;
    verticalBottom: number;
    verticalTop: number;
    cellSize: number;
    /** Outer tangent-flow band in normalized ellipse radii. */
    flowPadding?: number;
    /** Runtime scratch: CloudScreenPass passes one instance to avoid per-record GC. */
    surfaceBounds?: IslandFieldSurfaceBounds;
}

export interface CloudFieldIslandObstacleCandidate extends CloudFieldStateObstacle {
    recordKey: string;
    tierPriority: number;
    distanceSq: number;
}

const TIER_PRIORITY = {
    near: 0,
    mid: 1,
    far: 2,
    preload: 3,
} as const;

/**
 * Строит obstacle из production record. Mesh/frustum здесь намеренно не
 * участвуют: уже появившийся shell остаётся источником до fade=0, включая
 * Far -> Preload. Новый Preload всегда начинает с fade=0 и сюда не попадает.
 */
export function projectCloudFieldIslandObstacle(
    record: CloudFieldIslandObstacleRecord,
    input: CloudFieldIslandObstacleProjection,
    out?: CloudFieldIslandObstacleCandidate,
): CloudFieldIslandObstacleCandidate | null {
    if (record.tier !== "near"
        && record.tier !== "mid"
        && record.tier !== "far"
        && record.tier !== "preload") {
        return null;
    }
    const fade = Number.isFinite(record.renderFade)
        ? Math.max(0, Math.min(1, record.renderFade))
        : 0;
    if (fade <= 0) return null;
    const renderScale = Number.isFinite(record.renderScale) ? record.renderScale : 1;
    if (renderScale <= 0.0001) return null;

    const surfaceBounds: IslandFieldSurfaceBounds = input.surfaceBounds ?? {
        radiusX: 0,
        radiusZ: 0,
        top: 0,
        bottom: 0,
    };
    getIslandFieldSurfaceBounds(record.shape, input.cellSize, surfaceBounds);
    const centerY = input.rootWorldY + record.localY;
    const topY = centerY + surfaceBounds.top * renderScale;
    const bottomY = centerY + surfaceBounds.bottom * renderScale;
    if (topY < input.verticalBottom || bottomY > input.verticalTop) return null;

    const axisX = Math.cos(record.shape.rotation);
    const axisZ = Math.sin(record.shape.rotation);
    const radiusX = Math.max(0.001, surfaceBounds.radiusX * renderScale);
    const radiusZ = Math.max(0.001, surfaceBounds.radiusZ * renderScale);
    // AABB повёрнутой внешней flow-band нужен для state-window reject. Без
    // padding препятствие сразу за границей окна пропадало до того, как его
    // тангенциальная полоса действительно покидала State Field.
    const outerScale = 1 + Math.max(0, Number(input.flowPadding) || 0);
    const outerRadiusX = radiusX * outerScale;
    const outerRadiusZ = radiusZ * outerScale;
    const extentX = Math.hypot(outerRadiusX * axisX, outerRadiusZ * axisZ);
    const extentZ = Math.hypot(outerRadiusX * axisZ, outerRadiusZ * axisX);
    const dx = input.fieldCenterX - input.stateCenterX;
    const dz = input.fieldCenterZ - input.stateCenterZ;
    const halfWorld = Math.max(0, input.stateHalfWorld);
    if (Math.abs(dx) - extentX > halfWorld || Math.abs(dz) - extentZ > halfWorld) {
        return null;
    }

    const candidate = out ?? {
        centerX: 0,
        centerZ: 0,
        radiusX: 0,
        radiusZ: 0,
        axisX: 1,
        axisZ: 0,
        fade: 0,
        recordKey: "",
        tierPriority: 0,
        distanceSq: 0,
    };
    candidate.centerX = input.fieldCenterX;
    candidate.centerZ = input.fieldCenterZ;
    candidate.radiusX = radiusX;
    candidate.radiusZ = radiusZ;
    candidate.axisX = axisX;
    candidate.axisZ = axisZ;
    candidate.fade = fade;
    candidate.recordKey = record.key;
    candidate.tierPriority = TIER_PRIORITY[record.tier];
    candidate.distanceSq = dx * dx + dz * dz;
    return candidate;
}

/** Distance — главный порядок; tier и stable key лишь разрешают равные дистанции. */
export function selectNearestCloudFieldIslandObstacles(
    candidates: readonly CloudFieldIslandObstacleCandidate[],
    limit: number,
): CloudFieldStateObstacle[] {
    const safeLimit = Math.max(0, Math.min(8, Math.floor(limit)));
    return candidates
        .slice()
        .sort((a, b) => a.distanceSq - b.distanceSq
            || a.tierPriority - b.tierPriority
            || a.recordKey.localeCompare(b.recordKey))
        .slice(0, safeLimit)
        .map(({
            recordKey: _recordKey,
            tierPriority: _tierPriority,
            distanceSq: _distanceSq,
            ...obstacle
        }) => obstacle);
}
