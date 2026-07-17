import {
    BufferAttribute,
    BufferGeometry,
    DynamicDrawUsage,
    Group,
    Line,
    LineBasicMaterial,
    Mesh,
    MeshBasicMaterial,
    Points,
    PointsMaterial,
    SphereGeometry,
    Vector3,
} from "three";

import {
    SURFACE_APPROACH_MAX_SAMPLES,
    type SurfaceApproachPlanState,
} from "../../Physics/SurfaceApproachPlanner";
import { HERO_DEBUG_COLORS } from "./HeroDebugColors";
import type { HeroMotionConfig } from "./HeroMotionTypes";

type PathRecord = {
    positions: Float32Array;
    attribute: BufferAttribute;
    geometry: BufferGeometry;
    material: LineBasicMaterial;
    line: Line<BufferGeometry, LineBasicMaterial>;
};

type PointRecord = {
    positions: Float32Array;
    attribute: BufferAttribute;
    geometry: BufferGeometry;
    material: PointsMaterial;
    points: Points<BufferGeometry, PointsMaterial>;
};

const ARC_SAMPLES = 32;
const TIME_MARK_INTERVAL = 0.25;

const createPath = (name: string, color: string, capacity: number): PathRecord => {
    const positions = new Float32Array(capacity * 3);
    const attribute = new BufferAttribute(positions, 3);
    attribute.setUsage(DynamicDrawUsage);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", attribute);
    geometry.setDrawRange(0, 0);
    const material = new LineBasicMaterial({
        name,
        color,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
    });
    const line = new Line(geometry, material);
    line.name = name;
    line.frustumCulled = false;
    line.renderOrder = 1002;
    line.userData.bloom = false;
    return { positions, attribute, geometry, material, line };
};

const createPoints = (name: string, color: string, capacity: number): PointRecord => {
    const positions = new Float32Array(capacity * 3);
    const attribute = new BufferAttribute(positions, 3);
    attribute.setUsage(DynamicDrawUsage);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", attribute);
    geometry.setDrawRange(0, 0);
    const material = new PointsMaterial({
        name,
        color,
        size: 0.035,
        sizeAttenuation: true,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        opacity: 0.95,
        toneMapped: false,
    });
    const points = new Points(geometry, material);
    points.name = name;
    points.frustumCulled = false;
    points.renderOrder = 1003;
    points.userData.bloom = false;
    return { positions, attribute, geometry, material, points };
};

export class HeroTerrainApproachDebugRenderer extends Group {
    private readonly _free = createPath(
        "Hero:TerrainApproach:Free",
        HERO_DEBUG_COLORS.terrainApproachFree,
        SURFACE_APPROACH_MAX_SAMPLES,
    );
    private readonly _planned = createPath(
        "Hero:TerrainApproach:Planned",
        HERO_DEBUG_COLORS.terrainApproachPlanned,
        SURFACE_APPROACH_MAX_SAMPLES,
    );
    private readonly _surface = createPath(
        "Hero:TerrainApproach:Surface",
        HERO_DEBUG_COLORS.terrainApproachSurface,
        SURFACE_APPROACH_MAX_SAMPLES,
    );
    private readonly _clearance = createPath(
        "Hero:TerrainApproach:Clearance",
        HERO_DEBUG_COLORS.terrainApproachClearance,
        SURFACE_APPROACH_MAX_SAMPLES,
    );
    private readonly _radius = createPath(
        "Hero:TerrainApproach:Radius",
        HERO_DEBUG_COLORS.terrainApproachRadius,
        ARC_SAMPLES,
    );
    private readonly _timing = createPoints(
        "Hero:TerrainApproach:Timing",
        HERO_DEBUG_COLORS.terrainApproachTiming,
        SURFACE_APPROACH_MAX_SAMPLES,
    );
    private readonly _markerGeometry = new SphereGeometry(0.035, 10, 8);
    private readonly _conflictMaterial = new MeshBasicMaterial({
        color: HERO_DEBUG_COLORS.terrainApproachConflict,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
    });
    private readonly _pullMaterial = new MeshBasicMaterial({
        color: HERO_DEBUG_COLORS.terrainApproachPullStart,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
    });
    private readonly _conflictMarker = new Mesh(this._markerGeometry, this._conflictMaterial);
    private readonly _pullMarker = new Mesh(this._markerGeometry, this._pullMaterial);

    constructor() {
        super();
        this.name = "HeroTerrainApproachDebugRenderer";
        this.visible = false;
        this._conflictMarker.name = "Hero:TerrainApproach:Conflict";
        this._pullMarker.name = "Hero:TerrainApproach:PullStart";
        this._conflictMarker.renderOrder = 1003;
        this._pullMarker.renderOrder = 1003;
        this._conflictMarker.frustumCulled = false;
        this._pullMarker.frustumCulled = false;
        this.add(
            this._free.line,
            this._planned.line,
            this._surface.line,
            this._clearance.line,
            this._radius.line,
            this._timing.points,
            this._conflictMarker,
            this._pullMarker,
        );
    }

    update(state: SurfaceApproachPlanState, debug: HeroMotionConfig["debug"]) {
        const enabled = debug.motion === true
            && debug.motion_terrain_approach === true
            && state.forecastActive
            && state.sampleCount > 0;
        this.visible = enabled;
        if (!enabled) return;

        const channels = debug.motion_terrain_approach_channels;
        this._writePoints(this._free, state.freePath, state.sampleCount, channels.free_path);
        this._writePoints(this._planned, state.plannedPath, state.sampleCount, channels.planned_path);
        this._writePoints(this._surface, state.terrainPath, state.sampleCount, channels.surface);
        this._writePoints(this._clearance, state.clearancePath, state.sampleCount, channels.clearance);
        this._writeRadius(state, channels.radius && state.conflict);
        this._writeTiming(state, channels.timing);

        const showMarkers = channels.planned_path && state.conflict;
        this._conflictMarker.visible = showMarkers;
        this._pullMarker.visible = showMarkers;
        if (showMarkers) {
            this._conflictMarker.position.copy(state.conflictPoint);
            this._pullMarker.position.copy(state.pullStartPoint);
        }
    }

    dispose() {
        for (const path of [this._free, this._planned, this._surface, this._clearance, this._radius]) {
            path.geometry.dispose();
            path.material.dispose();
        }
        this._timing.geometry.dispose();
        this._timing.material.dispose();
        this._markerGeometry.dispose();
        this._conflictMaterial.dispose();
        this._pullMaterial.dispose();
        this.removeFromParent();
    }

    private _writePoints(
        path: PathRecord,
        points: readonly Vector3[],
        count: number,
        visible: boolean,
    ) {
        path.line.visible = visible;
        if (!visible) {
            path.geometry.setDrawRange(0, 0);
            return;
        }
        const safeCount = Math.min(count, path.positions.length / 3, points.length);
        for (let i = 0; i < safeCount; i++) {
            const point = points[i];
            const offset = i * 3;
            path.positions[offset] = point.x;
            path.positions[offset + 1] = point.y;
            path.positions[offset + 2] = point.z;
        }
        path.geometry.setDrawRange(0, safeCount);
        path.attribute.needsUpdate = true;
    }

    private _writeRadius(state: SurfaceApproachPlanState, visible: boolean) {
        const path = this._radius;
        const angleSpan = Math.max(0, state.targetAngle - state.currentAngle);
        const radius = state.turnRadius;
        const show = visible
            && Number.isFinite(radius)
            && radius > 0.0001
            && angleSpan > 0.0001;
        path.line.visible = show;
        if (!show) {
            path.geometry.setDrawRange(0, 0);
            return;
        }

        for (let i = 0; i < ARC_SAMPLES; i++) {
            const t = i / Math.max(1, ARC_SAMPLES - 1);
            const angle = state.currentAngle + angleSpan * t;
            const radialForward = Math.sin(angle) * radius;
            const offset = i * 3;
            path.positions[offset] = state.turnCenter.x + state.forward.x * radialForward;
            path.positions[offset + 1] = state.turnCenter.y - Math.cos(angle) * radius;
            path.positions[offset + 2] = state.turnCenter.z + state.forward.z * radialForward;
        }
        path.geometry.setDrawRange(0, ARC_SAMPLES);
        path.attribute.needsUpdate = true;
    }

    private _writeTiming(state: SurfaceApproachPlanState, visible: boolean) {
        const timing = this._timing;
        timing.points.visible = visible;
        if (!visible || state.sampleCount <= 0) {
            timing.geometry.setDrawRange(0, 0);
            return;
        }

        const path = state.conflict ? state.plannedPath : state.freePath;
        const stepTime = Math.max(0, state.sampleTimeStep);
        let count = 0;
        let nextMarkTime = 0;
        for (let i = 0; i < state.sampleCount && count < timing.positions.length / 3; i++) {
            const sampleTime = i * stepTime;
            if (i > 0 && sampleTime + 0.000001 < nextMarkTime) continue;
            const point = path[i];
            const offset = count * 3;
            timing.positions[offset] = point.x;
            timing.positions[offset + 1] = point.y;
            timing.positions[offset + 2] = point.z;
            count++;
            nextMarkTime += TIME_MARK_INTERVAL;
        }

        timing.geometry.setDrawRange(0, count);
        timing.attribute.needsUpdate = true;
    }
}
