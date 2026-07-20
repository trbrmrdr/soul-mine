import {
    BufferAttribute,
    BufferGeometry,
    Color,
    DynamicDrawUsage,
    Float32BufferAttribute,
    Group,
    LineBasicMaterial,
    LineSegments,
    Points,
    PointsMaterial,
    Vector3,
} from "three";

import type {
    WorldWindRegionDepthMode,
    WorldWindRegionGridConfig,
    WorldWindRegionId,
    WorldWindRegionProfile,
} from "./WorldWindConfig";
import {
    WORLD_WIND_REGION_COLORS,
    WORLD_WIND_REGION_PROFILE_COLORS,
} from "./WorldWindGuiMeta";
import type {
    WorldWindRegionSetLayout,
    WorldWindResolvedRegionLayout,
    WorldWindResolvedRegionRange,
} from "./WorldWindRegionLayout";
import type { WorldVolumeCellBounds } from "./WorldVolumeGrid";

type WorldWindRegionTraceDebugConfig = WorldWindRegionGridConfig["debug"];

const REGION_COLORS: Record<WorldWindRegionId, Color> = {
    ground: new Color(WORLD_WIND_REGION_COLORS.ground),
    mid: new Color(WORLD_WIND_REGION_COLORS.mid),
    sky: new Color(WORLD_WIND_REGION_COLORS.sky),
};

const PROFILE_COLORS: Record<WorldWindRegionProfile, Color> = {
    ground: new Color(WORLD_WIND_REGION_PROFILE_COLORS.ground),
    mid: new Color(WORLD_WIND_REGION_PROFILE_COLORS.mid),
    sky: new Color(WORLD_WIND_REGION_PROFILE_COLORS.sky),
};

const RESIDENCY_COLORS = {
    near: new Color(WORLD_WIND_REGION_COLORS.near),
    mid: new Color(WORLD_WIND_REGION_COLORS.midResidency),
    far: new Color(WORLD_WIND_REGION_COLORS.far),
    preload: new Color(WORLD_WIND_REGION_COLORS.preload),
};
const PLANNED_COLOR = new Color(WORLD_WIND_REGION_COLORS.planned);
const DEBUG_WHITE = new Color(WORLD_WIND_REGION_COLORS.origin);

// A debug trace must never turn an accidental 255×255×4096 region into
// millions of JS numbers. Small regions keep every cell line; large regions
// are sampled evenly while their exact outer bounds remain visible.
const MAX_TRACE_DIVISIONS_PER_AXIS = 32;
const MAX_RESIDENCY_POINTS = 8192;
const MIN_RESIDENCY_POINTS_PER_SHELL = 12;
const RESIDENCY_TIER_COUNT = 4;
const REGION_COUNT = 3;
const SHELL_COUNT = RESIDENCY_TIER_COUNT * REGION_COUNT;

const forEachTraceBoundary = (
    minCell: number,
    maxCell: number,
    visit: (boundaryCell: number) => void,
) => {
    const endBoundary = maxCell + 1;
    const cellCount = Math.max(1, endBoundary - minCell);
    const step = Math.max(1, Math.ceil(cellCount / MAX_TRACE_DIVISIONS_PER_AXIS));
    for (let boundary = minCell; boundary < endBoundary; boundary += step) {
        visit(boundary);
    }
    visit(endBoundary);
};

/**
 * One cached LineSegments draw for the canonical Ground/Mid/Sky registry.
 * Geometry is rebased to the current focus cell while the group follows the
 * matching WorldField cell center. Fixed region Y never follows Hero/Camera;
 * rebasing only preserves float precision during long WORLD_SCROLL runs.
 */
export class WorldWindRegionTraceView extends Group {
    private readonly _geometry = new BufferGeometry();
    private readonly _material = new LineBasicMaterial({
        name: "WorldWind:RegionGridTrace",
        vertexColors: true,
        transparent: true,
        opacity: 0.88,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
    });
    private readonly _lines = new LineSegments(this._geometry, this._material);
    private readonly _residencyGeometry = new BufferGeometry();
    private readonly _residencyPositions = new Float32Array(MAX_RESIDENCY_POINTS * 3);
    private readonly _residencyColors = new Float32Array(MAX_RESIDENCY_POINTS * 3);
    private readonly _residencyPositionAttribute = new BufferAttribute(
        this._residencyPositions,
        3,
    );
    private readonly _residencyColorAttribute = new BufferAttribute(
        this._residencyColors,
        3,
    );
    private readonly _residencyMaterial = new PointsMaterial({
        name: "WorldWind:RegionResidencyCells",
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        size: 0.2,
        sizeAttenuation: true,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
    });
    private readonly _residencyPoints = new Points(
        this._residencyGeometry,
        this._residencyMaterial,
    );
    private readonly _gridReferenceWorld = new Vector3();
    private readonly _referenceCell = new Vector3();
    private readonly _pointCell = new Vector3();
    private readonly _color = new Color();
    private readonly _mutedColor = new Color();
    private readonly _pointColor = new Color();
    private readonly _shellCellCounts = new Float64Array(SHELL_COUNT);
    private readonly _shellSampleCounts = new Uint32Array(SHELL_COUNT);
    private readonly _shellRemainders = new Float64Array(SHELL_COUNT);
    private _geometryKey = "";
    private _residencyPointCount = 0;

    constructor() {
        super();
        this.name = "WorldWindRegionTrace";
        this._lines.name = "WorldWind:RegionGridTrace:Lines";
        this._lines.frustumCulled = false;
        this._lines.renderOrder = 36;
        this._lines.userData.bloom = false;
        this._residencyPositionAttribute.setUsage(DynamicDrawUsage);
        this._residencyColorAttribute.setUsage(DynamicDrawUsage);
        this._residencyGeometry.setAttribute("position", this._residencyPositionAttribute);
        this._residencyGeometry.setAttribute("color", this._residencyColorAttribute);
        this._residencyGeometry.setDrawRange(0, 0);
        this._residencyPoints.name = "WorldWind:RegionResidencyCells:Points";
        this._residencyPoints.frustumCulled = false;
        this._residencyPoints.renderOrder = 37;
        this._residencyPoints.userData.bloom = false;
        this._residencyPoints.visible = false;
        this.add(this._lines, this._residencyPoints);
        this.visible = false;
    }

    update(
        enabled: boolean,
        layout: WorldWindRegionSetLayout,
        debug: WorldWindRegionTraceDebugConfig,
        heightOffset: number,
        fallbackDepthMode: WorldWindRegionDepthMode = "scene",
    ) {
        this.visible = enabled;
        if (!enabled) return;

        const depthMode = debug.depth_mode ?? fallbackDepthMode;
        this._applyDepthMode(depthMode);
        const showFocusCell = debug.show_focus_cell ?? false;
        // В старых сохранениях был один переключатель Residency. Пока normalize
        // не записал новый канал явно, старый ключ остаётся migration-fallback.
        const showResidencyCells = debug.show_residency_cells ?? debug.show_residency;

        this._referenceCell.copy(layout.focusCell);
        layout.grid.cellXYZToWorld(
            this._referenceCell.x,
            this._referenceCell.y,
            this._referenceCell.z,
            this._gridReferenceWorld,
        );
        this.position.copy(this._gridReferenceWorld);
        this.position.y += Number(heightOffset) || 0;
        this._residencyMaterial.size = Math.max(0.05, Math.min(0.6, layout.cellSize * 0.08));
        this._residencyPoints.visible = showResidencyCells && this._residencyPointCount > 0;

        const key = [
            layout.topologyRevision,
            layout.focusCell.x,
            layout.focusCell.y,
            layout.focusCell.z,
            debug.selected_region,
            debug.show_all_regions ? 1 : 0,
            debug.show_planned ? 1 : 0,
            debug.show_residency ? 1 : 0,
            showResidencyCells ? 1 : 0,
            showFocusCell ? 1 : 0,
            debug.show_origin ? 1 : 0,
            debug.color_by,
            this._resolveRegionProfile(layout.regions[0]),
            this._resolveRegionProfile(layout.regions[1]),
            this._resolveRegionProfile(layout.regions[2]),
        ].join("|");
        if (key === this._geometryKey) return;
        this._geometryKey = key;

        const positions: number[] = [];
        const colors: number[] = [];
        const cellSize = layout.cellSize;
        const push = (
            ax: number, ay: number, az: number,
            bx: number, by: number, bz: number,
            color: Color,
        ) => {
            positions.push(ax, ay, az, bx, by, bz);
            colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
        };

        for (const region of layout.regions) {
            if (!region.configured) continue;
            if (!debug.show_all_regions && region.id !== debug.selected_region) continue;
            const selected = region.id === debug.selected_region;
            const plannedColor = this._resolveRegionColor(
                region.id,
                this._resolveRegionProfile(region),
                debug.color_by,
            );
            this._mutedColor.copy(plannedColor);
            if (!region.enabled) this._mutedColor.multiplyScalar(0.3);
            else if (!selected && debug.show_all_regions) this._mutedColor.multiplyScalar(0.68);
            else if (selected) this._mutedColor.lerp(DEBUG_WHITE, 0.16);

            if (debug.show_planned) {
                this._pushRangeGrid(
                    region.planned,
                    cellSize,
                    this._mutedColor,
                    push,
                );
            }
            if (debug.show_residency && region.enabled) {
                this._pushResidencyBounds(
                    region,
                    cellSize,
                    debug.color_by,
                    selected,
                    debug.show_all_regions,
                    push,
                );
            }
        }

        if (showFocusCell) {
            this._pushCellBox(0, 0, 0, cellSize, DEBUG_WHITE, push);
        }

        if (debug.show_origin) {
            const radius = cellSize * 0.18;
            const originX = -this._referenceCell.x * cellSize;
            const originY = -this._referenceCell.y * cellSize;
            const originZ = -this._referenceCell.z * cellSize;
            this._color.set(WORLD_WIND_REGION_COLORS.origin);
            push(originX - radius, originY, originZ, originX + radius, originY, originZ, this._color);
            push(originX, originY - radius, originZ, originX, originY + radius, originZ, this._color);
            push(originX, originY, originZ - radius, originX, originY, originZ + radius, this._color);
        }

        this._writeGeometry(positions, colors);
        this._writeResidencyPoints(layout, debug, showResidencyCells);
    }

    hide() {
        this.visible = false;
    }

    dispose() {
        this._geometry.dispose();
        this._material.dispose();
        this._residencyGeometry.dispose();
        this._residencyMaterial.dispose();
        this.removeFromParent();
    }

    private _applyDepthMode(depthMode: WorldWindRegionDepthMode) {
        const xray = depthMode === "xray";
        this._material.depthTest = !xray;
        this._material.depthWrite = false;
        this._lines.renderOrder = xray ? 1000 : 36;

        this._residencyMaterial.depthTest = !xray;
        this._residencyMaterial.depthWrite = depthMode === "depth_aware";
        this._residencyPoints.renderOrder = xray
            ? 1001
            : depthMode === "depth_aware" ? 35 : 37;
    }

    private _resolveRegionColor(
        id: WorldWindRegionId,
        profile: WorldWindRegionProfile,
        colorBy: WorldWindRegionGridConfig["debug"]["color_by"],
    ) {
        if (colorBy === "profile") return PROFILE_COLORS[profile];
        // Planned registry bounds — отдельное evidence от фактически resident
        // Preload. В Residency mode они получают нейтральный собственный цвет.
        if (colorBy === "residency") return PLANNED_COLOR;
        return REGION_COLORS[id];
    }

    private _resolveRegionProfile(region: WorldWindResolvedRegionLayout) {
        const profile = (region as WorldWindResolvedRegionLayout & {
            profile?: WorldWindRegionProfile;
        }).profile;
        // В layout до schema 9 не было profile metadata; исходные стабильные
        // records мигрируют в одноимённый профиль по id.
        return profile === "ground" || profile === "mid" || profile === "sky"
            ? profile
            : region.id;
    }

    private _pushResidencyBounds(
        region: WorldWindResolvedRegionLayout,
        cellSize: number,
        colorBy: WorldWindRegionGridConfig["debug"]["color_by"],
        selected: boolean,
        showAllRegions: boolean,
        push: (
            ax: number, ay: number, az: number,
            bx: number, by: number, bz: number,
            color: Color,
        ) => void,
    ) {
        const regionColor = this._resolveRegionColor(
            region.id,
            this._resolveRegionProfile(region),
            colorBy,
        );
        this._pushResidencyBound(
            region.active,
            colorBy === "residency" ? RESIDENCY_COLORS.preload : regionColor,
            colorBy === "residency" ? 0 : 0,
            cellSize,
            selected,
            showAllRegions,
            push,
        );
        this._pushResidencyBound(
            region.far,
            colorBy === "residency" ? RESIDENCY_COLORS.far : regionColor,
            colorBy === "residency" ? 0 : 0.12,
            cellSize,
            selected,
            showAllRegions,
            push,
        );
        this._pushResidencyBound(
            region.mid,
            colorBy === "residency" ? RESIDENCY_COLORS.mid : regionColor,
            colorBy === "residency" ? 0 : 0.24,
            cellSize,
            selected,
            showAllRegions,
            push,
        );
        this._pushResidencyBound(
            region.near,
            colorBy === "residency" ? RESIDENCY_COLORS.near : regionColor,
            colorBy === "residency" ? 0 : 0.4,
            cellSize,
            selected,
            showAllRegions,
            push,
        );
    }

    private _pushResidencyBound(
        range: WorldWindResolvedRegionRange,
        baseColor: Color,
        tierHighlight: number,
        cellSize: number,
        selected: boolean,
        showAllRegions: boolean,
        push: (
            ax: number, ay: number, az: number,
            bx: number, by: number, bz: number,
            color: Color,
        ) => void,
    ) {
        if (range.cellCount <= 0) return;
        this._color.copy(baseColor);
        if (tierHighlight > 0) this._color.lerp(DEBUG_WHITE, tierHighlight);
        if (!selected && showAllRegions) this._color.multiplyScalar(0.72);
        else if (selected) this._color.lerp(DEBUG_WHITE, 0.12);
        this._pushRangeBox(range, cellSize, this._color, push);
    }

    private _writeResidencyPoints(
        layout: WorldWindRegionSetLayout,
        debug: WorldWindRegionTraceDebugConfig,
        enabled: boolean,
    ) {
        this._shellCellCounts.fill(0);
        this._shellSampleCounts.fill(0);
        this._shellRemainders.fill(0);

        if (!enabled) {
            this._residencyPointCount = 0;
            this._residencyGeometry.setDrawRange(0, 0);
            this._residencyPoints.visible = false;
            return;
        }

        let totalCellCount = 0;
        for (let regionIndex = 0; regionIndex < layout.regions.length; regionIndex++) {
            const region = layout.regions[regionIndex];
            if (!region.configured || !region.enabled) continue;
            if (!debug.show_all_regions && region.id !== debug.selected_region) continue;

            const shellOffset = regionIndex * RESIDENCY_TIER_COUNT;
            const nearCount = region.near.cellCount;
            const midCount = Math.max(0, region.mid.cellCount - nearCount);
            const farCount = Math.max(0, region.far.cellCount - region.mid.cellCount);
            const preloadCount = Math.max(0, region.active.cellCount - region.far.cellCount);
            this._shellCellCounts[shellOffset] = nearCount;
            this._shellCellCounts[shellOffset + 1] = midCount;
            this._shellCellCounts[shellOffset + 2] = farCount;
            this._shellCellCounts[shellOffset + 3] = preloadCount;
            totalCellCount += nearCount + midCount + farCount + preloadCount;
        }

        this._allocateResidencySamples(totalCellCount);
        let pointIndex = 0;
        for (let regionIndex = 0; regionIndex < layout.regions.length; regionIndex++) {
            const region = layout.regions[regionIndex];
            if (!region.configured || !region.enabled) continue;
            if (!debug.show_all_regions && region.id !== debug.selected_region) continue;
            for (let tierIndex = 0; tierIndex < RESIDENCY_TIER_COUNT; tierIndex++) {
                const shellIndex = regionIndex * RESIDENCY_TIER_COUNT + tierIndex;
                const sampleCount = this._shellSampleCounts[shellIndex];
                if (sampleCount <= 0) continue;
                pointIndex = this._writeResidencyShell(
                    region,
                    regionIndex,
                    tierIndex,
                    sampleCount,
                    pointIndex,
                    layout.cellSize,
                    debug,
                );
            }
        }

        this._residencyPointCount = Math.min(pointIndex, MAX_RESIDENCY_POINTS);
        this._residencyGeometry.setDrawRange(0, this._residencyPointCount);
        this._residencyPositionAttribute.needsUpdate = true;
        this._residencyColorAttribute.needsUpdate = true;
        this._residencyPoints.visible = this._residencyPointCount > 0;
    }

    private _allocateResidencySamples(totalCellCount: number) {
        if (totalCellCount <= MAX_RESIDENCY_POINTS) {
            for (let index = 0; index < SHELL_COUNT; index++) {
                this._shellSampleCounts[index] = this._shellCellCounts[index];
            }
            return;
        }

        let assigned = 0;
        let residualTotal = 0;
        for (let index = 0; index < SHELL_COUNT; index++) {
            const cellCount = this._shellCellCounts[index];
            if (cellCount <= 0) continue;
            const baseCount = Math.min(cellCount, MIN_RESIDENCY_POINTS_PER_SHELL);
            this._shellSampleCounts[index] = baseCount;
            assigned += baseCount;
            residualTotal += cellCount - baseCount;
        }

        const available = Math.max(0, MAX_RESIDENCY_POINTS - assigned);
        if (available <= 0 || residualTotal <= 0) return;

        let distributed = 0;
        for (let index = 0; index < SHELL_COUNT; index++) {
            const residual = this._shellCellCounts[index] - this._shellSampleCounts[index];
            if (residual <= 0) continue;
            const exactShare = available * residual / residualTotal;
            const extra = Math.min(residual, Math.floor(exactShare));
            this._shellSampleCounts[index] += extra;
            this._shellRemainders[index] = exactShare - extra;
            distributed += extra;
        }

        let left = available - distributed;
        while (left > 0) {
            let bestIndex = -1;
            let bestRemainder = -1;
            for (let index = 0; index < SHELL_COUNT; index++) {
                if (this._shellSampleCounts[index] >= this._shellCellCounts[index]) continue;
                if (this._shellRemainders[index] <= bestRemainder) continue;
                bestIndex = index;
                bestRemainder = this._shellRemainders[index];
            }
            if (bestIndex < 0) break;
            this._shellSampleCounts[bestIndex] += 1;
            this._shellRemainders[bestIndex] = -1;
            left -= 1;
        }
    }

    private _writeResidencyShell(
        region: WorldWindResolvedRegionLayout,
        regionIndex: number,
        tierIndex: number,
        sampleCount: number,
        pointIndex: number,
        cellSize: number,
        debug: WorldWindRegionTraceDebugConfig,
    ) {
        let outer = region.near;
        let inner: WorldWindResolvedRegionRange | null = null;
        if (tierIndex === 1) {
            outer = region.mid;
            inner = region.near;
        }
        else if (tierIndex === 2) {
            outer = region.far;
            inner = region.mid;
        }
        else if (tierIndex === 3) {
            outer = region.active;
            inner = region.far;
        }

        const shellIndex = regionIndex * RESIDENCY_TIER_COUNT + tierIndex;
        const cellCount = this._shellCellCounts[shellIndex];
        if (cellCount <= 0) return pointIndex;
        const selected = region.id === debug.selected_region;
        const color = this._resolveResidencyPointColor(
            region.id,
            this._resolveRegionProfile(region),
            tierIndex,
            debug.color_by,
            selected,
            debug.show_all_regions,
        );
        const drawAll = sampleCount >= cellCount;
        const seed = this._hashShell(regionIndex, tierIndex, outer.cellBounds);
        const startRank = drawAll ? 0 : seed % cellCount;
        const stride = drawAll ? 1 : this._selectSampleStride(cellCount, sampleCount);

        for (let sampleIndex = 0;
            sampleIndex < sampleCount && pointIndex < MAX_RESIDENCY_POINTS;
            sampleIndex++) {
            const rank = drawAll
                ? sampleIndex
                : (startRank + sampleIndex * stride) % cellCount;
            this._setCellFromShellRank(
                outer.cellBounds,
                inner && inner.cellCount > 0 ? inner.cellBounds : null,
                rank,
            );
            const offset = pointIndex * 3;
            this._residencyPositions[offset] = (
                this._pointCell.x - this._referenceCell.x
            ) * cellSize;
            this._residencyPositions[offset + 1] = (
                this._pointCell.y - this._referenceCell.y
            ) * cellSize;
            this._residencyPositions[offset + 2] = (
                this._pointCell.z - this._referenceCell.z
            ) * cellSize;
            this._residencyColors[offset] = color.r;
            this._residencyColors[offset + 1] = color.g;
            this._residencyColors[offset + 2] = color.b;
            pointIndex += 1;
        }
        return pointIndex;
    }

    private _resolveResidencyPointColor(
        regionId: WorldWindRegionId,
        profile: WorldWindRegionProfile,
        tierIndex: number,
        colorBy: WorldWindRegionGridConfig["debug"]["color_by"],
        selected: boolean,
        showAllRegions: boolean,
    ) {
        let baseColor = this._resolveRegionColor(regionId, profile, colorBy);
        if (colorBy === "residency") {
            if (tierIndex === 0) baseColor = RESIDENCY_COLORS.near;
            else if (tierIndex === 1) baseColor = RESIDENCY_COLORS.mid;
            else if (tierIndex === 2) baseColor = RESIDENCY_COLORS.far;
            else baseColor = RESIDENCY_COLORS.preload;
        }
        this._pointColor.copy(baseColor);
        if (!selected && showAllRegions) this._pointColor.multiplyScalar(0.72);
        else if (selected) this._pointColor.lerp(DEBUG_WHITE, 0.18);
        return this._pointColor;
    }

    private _hashShell(
        regionIndex: number,
        tierIndex: number,
        bounds: WorldVolumeCellBounds,
    ) {
        let hash = 2166136261 >>> 0;
        hash = Math.imul(hash ^ (regionIndex + 1), 16777619) >>> 0;
        hash = Math.imul(hash ^ (tierIndex + 1), 16777619) >>> 0;
        hash = Math.imul(hash ^ bounds.minX, 16777619) >>> 0;
        hash = Math.imul(hash ^ bounds.minY, 16777619) >>> 0;
        hash = Math.imul(hash ^ bounds.minZ, 16777619) >>> 0;
        return hash;
    }

    private _selectSampleStride(cellCount: number, sampleCount: number) {
        let stride = Math.max(1, Math.floor(cellCount / Math.max(1, sampleCount)));
        while (stride < cellCount && this._greatestCommonDivisor(stride, cellCount) !== 1) {
            stride += 1;
        }
        return stride >= cellCount ? 1 : stride;
    }

    private _greatestCommonDivisor(a: number, b: number) {
        let left = Math.max(1, Math.floor(a));
        let right = Math.max(1, Math.floor(b));
        while (right !== 0) {
            const remainder = left % right;
            left = right;
            right = remainder;
        }
        return left;
    }

    private _setCellFromShellRank(
        outer: WorldVolumeCellBounds,
        inner: WorldVolumeCellBounds | null,
        shellRank: number,
    ) {
        if (!inner) {
            this._setCellFromBoxRank(
                outer.minX, outer.maxX,
                outer.minY, outer.maxY,
                outer.minZ, outer.maxZ,
                shellRank,
            );
            return;
        }

        let rank = Math.floor(shellRank);
        let count = this._boxCellCount(
            outer.minX, inner.minX - 1,
            outer.minY, outer.maxY,
            outer.minZ, outer.maxZ,
        );
        if (rank < count) {
            this._setCellFromBoxRank(
                outer.minX, inner.minX - 1,
                outer.minY, outer.maxY,
                outer.minZ, outer.maxZ,
                rank,
            );
            return;
        }
        rank -= count;

        count = this._boxCellCount(
            inner.maxX + 1, outer.maxX,
            outer.minY, outer.maxY,
            outer.minZ, outer.maxZ,
        );
        if (rank < count) {
            this._setCellFromBoxRank(
                inner.maxX + 1, outer.maxX,
                outer.minY, outer.maxY,
                outer.minZ, outer.maxZ,
                rank,
            );
            return;
        }
        rank -= count;

        count = this._boxCellCount(
            inner.minX, inner.maxX,
            outer.minY, inner.minY - 1,
            outer.minZ, outer.maxZ,
        );
        if (rank < count) {
            this._setCellFromBoxRank(
                inner.minX, inner.maxX,
                outer.minY, inner.minY - 1,
                outer.minZ, outer.maxZ,
                rank,
            );
            return;
        }
        rank -= count;

        count = this._boxCellCount(
            inner.minX, inner.maxX,
            inner.maxY + 1, outer.maxY,
            outer.minZ, outer.maxZ,
        );
        if (rank < count) {
            this._setCellFromBoxRank(
                inner.minX, inner.maxX,
                inner.maxY + 1, outer.maxY,
                outer.minZ, outer.maxZ,
                rank,
            );
            return;
        }
        rank -= count;

        count = this._boxCellCount(
            inner.minX, inner.maxX,
            inner.minY, inner.maxY,
            outer.minZ, inner.minZ - 1,
        );
        if (rank < count) {
            this._setCellFromBoxRank(
                inner.minX, inner.maxX,
                inner.minY, inner.maxY,
                outer.minZ, inner.minZ - 1,
                rank,
            );
            return;
        }
        rank -= count;

        this._setCellFromBoxRank(
            inner.minX, inner.maxX,
            inner.minY, inner.maxY,
            inner.maxZ + 1, outer.maxZ,
            rank,
        );
    }

    private _boxCellCount(
        minX: number, maxX: number,
        minY: number, maxY: number,
        minZ: number, maxZ: number,
    ) {
        if (maxX < minX || maxY < minY || maxZ < minZ) return 0;
        return (maxX - minX + 1) * (maxY - minY + 1) * (maxZ - minZ + 1);
    }

    private _setCellFromBoxRank(
        minX: number, maxX: number,
        minY: number, maxY: number,
        minZ: number, maxZ: number,
        boxRank: number,
    ) {
        const sizeX = Math.max(1, maxX - minX + 1);
        const sizeZ = Math.max(1, maxZ - minZ + 1);
        const xOffset = boxRank % sizeX;
        const row = Math.floor(boxRank / sizeX);
        const zOffset = row % sizeZ;
        const yOffset = Math.floor(row / sizeZ);
        this._pointCell.set(minX + xOffset, minY + yOffset, minZ + zOffset);
    }

    private _pushCellBox(
        cellX: number,
        cellY: number,
        cellZ: number,
        cellSize: number,
        color: Color,
        push: (
            ax: number, ay: number, az: number,
            bx: number, by: number, bz: number,
            color: Color,
        ) => void,
    ) {
        const minX = (cellX - 0.5) * cellSize;
        const minY = (cellY - 0.5) * cellSize;
        const minZ = (cellZ - 0.5) * cellSize;
        const maxX = (cellX + 0.5) * cellSize;
        const maxY = (cellY + 0.5) * cellSize;
        const maxZ = (cellZ + 0.5) * cellSize;
        push(minX, minY, minZ, maxX, minY, minZ, color);
        push(minX, minY, maxZ, maxX, minY, maxZ, color);
        push(minX, maxY, minZ, maxX, maxY, minZ, color);
        push(minX, maxY, maxZ, maxX, maxY, maxZ, color);
        push(minX, minY, minZ, minX, minY, maxZ, color);
        push(maxX, minY, minZ, maxX, minY, maxZ, color);
        push(minX, maxY, minZ, minX, maxY, maxZ, color);
        push(maxX, maxY, minZ, maxX, maxY, maxZ, color);
        push(minX, minY, minZ, minX, maxY, minZ, color);
        push(maxX, minY, minZ, maxX, maxY, minZ, color);
        push(minX, minY, maxZ, minX, maxY, maxZ, color);
        push(maxX, minY, maxZ, maxX, maxY, maxZ, color);
    }

    private _pushRangeGrid(
        range: WorldWindResolvedRegionRange,
        cellSize: number,
        color: Color,
        push: (
            ax: number, ay: number, az: number,
            bx: number, by: number, bz: number,
            color: Color,
        ) => void,
    ) {
        if (range.cellCount <= 0) return;
        const minX = (range.cellBounds.minX - this._referenceCell.x - 0.5) * cellSize;
        const minY = (range.cellBounds.minY - this._referenceCell.y - 0.5) * cellSize;
        const minZ = (range.cellBounds.minZ - this._referenceCell.z - 0.5) * cellSize;
        const maxX = (range.cellBounds.maxX - this._referenceCell.x + 0.5) * cellSize;
        const maxY = (range.cellBounds.maxY - this._referenceCell.y + 0.5) * cellSize;
        const maxZ = (range.cellBounds.maxZ - this._referenceCell.z + 0.5) * cellSize;

        forEachTraceBoundary(range.cellBounds.minY, range.cellBounds.maxY, (y) => {
            const worldY = (y - this._referenceCell.y - 0.5) * cellSize;
            forEachTraceBoundary(range.cellBounds.minX, range.cellBounds.maxX, (x) => {
                const worldX = (x - this._referenceCell.x - 0.5) * cellSize;
                push(worldX, worldY, minZ, worldX, worldY, maxZ, color);
            });
            forEachTraceBoundary(range.cellBounds.minZ, range.cellBounds.maxZ, (z) => {
                const worldZ = (z - this._referenceCell.z - 0.5) * cellSize;
                push(minX, worldY, worldZ, maxX, worldY, worldZ, color);
            });
        });
        forEachTraceBoundary(range.cellBounds.minX, range.cellBounds.maxX, (x) => {
            const worldX = (x - this._referenceCell.x - 0.5) * cellSize;
            forEachTraceBoundary(range.cellBounds.minZ, range.cellBounds.maxZ, (z) => {
                const worldZ = (z - this._referenceCell.z - 0.5) * cellSize;
                push(worldX, minY, worldZ, worldX, maxY, worldZ, color);
            });
        });
    }

    private _pushRangeBox(
        range: WorldWindResolvedRegionRange,
        cellSize: number,
        color: Color,
        push: (
            ax: number, ay: number, az: number,
            bx: number, by: number, bz: number,
            color: Color,
        ) => void,
    ) {
        const minX = (range.cellBounds.minX - this._referenceCell.x - 0.5) * cellSize;
        const minY = (range.cellBounds.minY - this._referenceCell.y - 0.5) * cellSize;
        const minZ = (range.cellBounds.minZ - this._referenceCell.z - 0.5) * cellSize;
        const maxX = (range.cellBounds.maxX - this._referenceCell.x + 0.5) * cellSize;
        const maxY = (range.cellBounds.maxY - this._referenceCell.y + 0.5) * cellSize;
        const maxZ = (range.cellBounds.maxZ - this._referenceCell.z + 0.5) * cellSize;
        push(minX, minY, minZ, maxX, minY, minZ, color);
        push(minX, minY, maxZ, maxX, minY, maxZ, color);
        push(minX, maxY, minZ, maxX, maxY, minZ, color);
        push(minX, maxY, maxZ, maxX, maxY, maxZ, color);
        push(minX, minY, minZ, minX, minY, maxZ, color);
        push(maxX, minY, minZ, maxX, minY, maxZ, color);
        push(minX, maxY, minZ, minX, maxY, maxZ, color);
        push(maxX, maxY, minZ, maxX, maxY, maxZ, color);
        push(minX, minY, minZ, minX, maxY, minZ, color);
        push(maxX, minY, minZ, maxX, maxY, minZ, color);
        push(minX, minY, maxZ, minX, maxY, maxZ, color);
        push(maxX, minY, maxZ, maxX, maxY, maxZ, color);
    }

    private _writeGeometry(positions: number[], colors: number[]) {
        const previousPosition = this._geometry.getAttribute("position");
        const previousColor = this._geometry.getAttribute("color");
        if (previousPosition instanceof BufferAttribute
            && previousColor instanceof BufferAttribute
            && previousPosition.array.length === positions.length
            && previousColor.array.length === colors.length) {
            previousPosition.set(positions);
            previousColor.set(colors);
            previousPosition.needsUpdate = true;
            previousColor.needsUpdate = true;
        } else {
            if (previousPosition || previousColor) this._geometry.dispose();
            this._geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
            this._geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
        }
        this._geometry.computeBoundingSphere();
    }
}

export default WorldWindRegionTraceView;
