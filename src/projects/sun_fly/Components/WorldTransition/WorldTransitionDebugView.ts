import {
    BufferAttribute,
    BufferGeometry,
    Color,
    LineBasicMaterial,
    LineSegments,
    Vector3,
} from "three";

import { WORLD_TRANSITION_DEBUG_COLORS } from "./WorldTransitionGuiMeta";

const SEGMENT_COUNT = 13;
const BOX_CORNERS = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
] as const;

const setVertex = (
    positions: Float32Array,
    vertex: number,
    x: number,
    y: number,
    z: number,
) => {
    const offset = vertex * 3;
    positions[offset] = x;
    positions[offset + 1] = y;
    positions[offset + 2] = z;
};

const writeSegment = (
    positions: Float32Array,
    segment: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
) => {
    const vertex = segment * 2;
    setVertex(positions, vertex, ax, ay, az);
    setVertex(positions, vertex + 1, bx, by, bz);
};

const writeSegmentColor = (
    colors: Float32Array,
    segment: number,
    color: Color,
) => {
    for (let endpoint = 0; endpoint < 2; endpoint++) {
        const offset = (segment * 2 + endpoint) * 3;
        colors[offset] = color.r;
        colors[offset + 1] = color.g;
        colors[offset + 2] = color.b;
    }
};

export class WorldTransitionDebugView extends LineSegments<BufferGeometry, LineBasicMaterial> {
    private readonly _positions: Float32Array;
    private _geometrySize: number;
    private _geometryHeight: number;

    constructor() {
        const geometry = new BufferGeometry();
        const positions = new Float32Array(SEGMENT_COUNT * 2 * 3);
        const colors = new Float32Array(SEGMENT_COUNT * 2 * 3);
        geometry.setAttribute("position", new BufferAttribute(positions, 3));
        geometry.setAttribute("color", new BufferAttribute(colors, 3));
        const material = new LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.9,
            depthTest: false,
        });
        super(geometry, material);
        this._positions = positions;
        this._geometrySize = Number.NaN;
        this._geometryHeight = Number.NaN;
        this.name = "WorldTransitionDebugView";
        this.renderOrder = 9999;

        const surface = new Color(WORLD_TRANSITION_DEBUG_COLORS.surface);
        const upper = new Color(WORLD_TRANSITION_DEBUG_COLORS.upper);
        const volume = new Color(WORLD_TRANSITION_DEBUG_COLORS.volume);
        const focus = new Color(WORLD_TRANSITION_DEBUG_COLORS.focus);
        for (let segment = 0; segment < 4; segment++) writeSegmentColor(colors, segment, surface);
        for (let segment = 4; segment < 8; segment++) writeSegmentColor(colors, segment, upper);
        for (let segment = 8; segment < 12; segment++) writeSegmentColor(colors, segment, volume);
        writeSegmentColor(colors, 12, focus);
        (geometry.getAttribute("color") as BufferAttribute).needsUpdate = true;
    }

    sync(centerWorld: Vector3, surfaceY: number, sizeWorld: number, heightWorld: number) {
        this.position.set(centerWorld.x, surfaceY, centerWorld.z);
        const safeSize = Math.max(0.0001, Number(sizeWorld) || 1);
        const safeHeight = Math.max(0.0001, Number(heightWorld) || 1);
        if (safeSize === this._geometrySize && safeHeight === this._geometryHeight) return;
        this._geometrySize = safeSize;
        this._geometryHeight = safeHeight;

        const half = safeSize * 0.5;
        for (let edge = 0; edge < 4; edge++) {
            const a = BOX_CORNERS[edge];
            const b = BOX_CORNERS[(edge + 1) % 4];
            const ax = a[0] * half;
            const az = a[1] * half;
            const bx = b[0] * half;
            const bz = b[1] * half;
            writeSegment(this._positions, edge, ax, 0, az, bx, 0, bz);
            writeSegment(
                this._positions,
                edge + 4,
                ax,
                safeHeight,
                az,
                bx,
                safeHeight,
                bz,
            );
            writeSegment(
                this._positions,
                edge + 8,
                ax,
                0,
                az,
                ax,
                safeHeight,
                az,
            );
        }
        writeSegment(this._positions, 12, 0, 0, 0, 0, safeHeight, 0);
        (this.geometry.getAttribute("position") as BufferAttribute).needsUpdate = true;
        this.geometry.computeBoundingSphere();
    }

    dispose() {
        this.geometry.dispose();
        this.material.dispose();
        this.removeFromParent();
    }
}

export default WorldTransitionDebugView;
