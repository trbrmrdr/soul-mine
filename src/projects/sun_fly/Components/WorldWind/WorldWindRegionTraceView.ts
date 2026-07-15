import {
    BufferAttribute,
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Group,
    LineBasicMaterial,
    LineSegments,
    Vector3,
} from "three";

import type {
    WorldWindRegionGridConfig,
    WorldWindRegionId,
    WorldWindSceneDepthMode,
} from "./WorldWindConfig";
import {
    WORLD_WIND_HEIGHT_LAYER_COLORS,
    WORLD_WIND_REGION_COLORS,
} from "./WorldWindGuiMeta";
import type {
    WorldWindRegionSetLayout,
    WorldWindResolvedRegionLayout,
    WorldWindResolvedRegionRange,
} from "./WorldWindRegionLayout";

const REGION_COLORS: Record<WorldWindRegionId, Color> = {
    ground: new Color(WORLD_WIND_REGION_COLORS.ground),
    mid: new Color(WORLD_WIND_REGION_COLORS.mid),
    sky: new Color(WORLD_WIND_REGION_COLORS.sky),
};

const PROFILE_COLORS: Record<WorldWindRegionId, Color> = {
    ground: new Color(WORLD_WIND_HEIGHT_LAYER_COLORS.surface),
    mid: new Color(WORLD_WIND_HEIGHT_LAYER_COLORS.air),
    sky: new Color(WORLD_WIND_HEIGHT_LAYER_COLORS.cloud),
};

const RESIDENCY_COLORS = {
    near: new Color(WORLD_WIND_REGION_COLORS.near),
    mid: new Color(WORLD_WIND_REGION_COLORS.midResidency),
    far: new Color(WORLD_WIND_REGION_COLORS.far),
    preload: new Color(WORLD_WIND_REGION_COLORS.preload),
};

// A debug trace must never turn an accidental 255×255×4096 region into
// millions of JS numbers. Small regions keep every cell line; large regions
// are sampled evenly while their exact outer bounds remain visible.
const MAX_TRACE_DIVISIONS_PER_AXIS = 32;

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
    private readonly _gridReferenceWorld = new Vector3();
    private readonly _referenceCell = new Vector3();
    private readonly _color = new Color();
    private readonly _mutedColor = new Color();
    private _geometryKey = "";

    constructor() {
        super();
        this.name = "WorldWindRegionTrace";
        this._lines.name = "WorldWind:RegionGridTrace:Lines";
        this._lines.frustumCulled = false;
        this._lines.renderOrder = 36;
        this._lines.userData.bloom = false;
        this.add(this._lines);
        this.visible = false;
    }

    update(
        enabled: boolean,
        layout: WorldWindRegionSetLayout,
        debug: WorldWindRegionGridConfig["debug"],
        heightOffset: number,
        depthMode: WorldWindSceneDepthMode,
    ) {
        this.visible = enabled;
        if (!enabled) return;

        const xray = depthMode === "xray";
        this._material.depthTest = !xray;
        this._lines.renderOrder = xray ? 1000 : 36;

        this._referenceCell.copy(layout.focusCell);
        layout.grid.cellXYZToWorld(
            this._referenceCell.x,
            this._referenceCell.y,
            this._referenceCell.z,
            this._gridReferenceWorld,
        );
        this.position.copy(this._gridReferenceWorld);
        this.position.y += Number(heightOffset) || 0;

        const key = [
            layout.topologyRevision,
            debug.selected_region,
            debug.show_all_regions ? 1 : 0,
            debug.show_planned ? 1 : 0,
            debug.show_residency ? 1 : 0,
            debug.show_origin ? 1 : 0,
            debug.color_by,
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
            const plannedColor = this._resolveRegionColor(region.id, debug.color_by);
            this._mutedColor.copy(plannedColor);
            if (!region.enabled) this._mutedColor.multiplyScalar(0.3);
            else if (!selected && debug.show_all_regions) this._mutedColor.multiplyScalar(0.68);
            else if (selected) this._mutedColor.lerp(new Color(0xffffff), 0.16);

            if (debug.show_planned) {
                this._pushRangeGrid(
                    region.planned,
                    cellSize,
                    this._mutedColor,
                    push,
                );
            }
            if (debug.show_residency && region.enabled) {
                this._pushResidencyBounds(region, cellSize, debug.color_by, push);
            }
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
    }

    hide() {
        this.visible = false;
    }

    dispose() {
        this._geometry.dispose();
        this._material.dispose();
        this.removeFromParent();
    }

    private _resolveRegionColor(
        id: WorldWindRegionId,
        colorBy: WorldWindRegionGridConfig["debug"]["color_by"],
    ) {
        if (colorBy === "domain") return PROFILE_COLORS[id];
        if (colorBy === "residency") return RESIDENCY_COLORS.preload;
        return REGION_COLORS[id];
    }

    private _pushResidencyBounds(
        region: WorldWindResolvedRegionLayout,
        cellSize: number,
        colorBy: WorldWindRegionGridConfig["debug"]["color_by"],
        push: (
            ax: number, ay: number, az: number,
            bx: number, by: number, bz: number,
            color: Color,
        ) => void,
    ) {
        const regionColor = this._resolveRegionColor(region.id, colorBy);
        const ranges: Array<[WorldWindResolvedRegionRange, Color]> = colorBy === "residency"
            ? [
                [region.active, RESIDENCY_COLORS.preload],
                [region.far, RESIDENCY_COLORS.far],
                [region.mid, RESIDENCY_COLORS.mid],
                [region.near, RESIDENCY_COLORS.near],
            ]
            : [
                [region.active, regionColor],
                [region.far, this._color.copy(regionColor).lerp(new Color(0xffffff), 0.12)],
                [region.mid, this._mutedColor.copy(regionColor).lerp(new Color(0xffffff), 0.24)],
                [region.near, new Color(regionColor).lerp(new Color(0xffffff), 0.4)],
            ];
        ranges.forEach(([range, color]) => {
            if (range.cellCount > 0) this._pushRangeBox(range, cellSize, color, push);
        });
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
