import {
    BufferAttribute,
    BufferGeometry,
    Color,
    DynamicDrawUsage,
    Group,
    LineBasicMaterial,
    LineSegments,
    Vector3,
} from "three";

import { WATER_RADIUS_TILES_MAX, WATER_WAKE_CAPACITY_MAX, type WaterDebugChannels } from "./WaterConfig";
import { WATER_DEBUG_COLORS } from "./WaterGuiMeta";
import type { WaterTileGrid } from "./WaterTiles";
import type { WaterWake } from "./WaterWake";

/**
 * World-debug воды под `D`: контуры видимых тайлов (near-зелёный общего
 * chunk-токена), coverage-culled тайлы в кадре (far-красный, крест), точки следа
 * (accent воды) и якорь (focus-белый). Один LineSegments, буферы выделены один
 * раз; создаётся лениво при `D On`, при `D Off` не обновляется и невидим.
 * Показывает реальные данные culling/wake, а не отдельную картинку.
 */

const MAX_TILE_SIDE = WATER_RADIUS_TILES_MAX * 2 + 1;
const MAX_TILE_RECORDS = MAX_TILE_SIDE * MAX_TILE_SIDE + MAX_TILE_SIDE * 2;
const MAX_TILE_VERTS = MAX_TILE_RECORDS * 8;
const MAX_CULLED_VERTS = MAX_TILE_VERTS + MAX_TILE_VERTS / 2;
const MAX_WAKE_VERTS = WATER_WAKE_CAPACITY_MAX * 8;
const MAX_ANCHOR_VERTS = 6;
const MAX_VERTS = MAX_TILE_VERTS + MAX_CULLED_VERTS + MAX_WAKE_VERTS + MAX_ANCHOR_VERTS;
const LIFT = 0.02;

export class WaterDebugView extends Group {
    private readonly _positions = new Float32Array(MAX_VERTS * 3);
    private readonly _colors = new Float32Array(MAX_VERTS * 3);
    private readonly _geometry = new BufferGeometry();
    private readonly _lines: LineSegments;
    private readonly _tileColor = new Color(WATER_DEBUG_COLORS.tiles);
    private readonly _culledColor = new Color(WATER_DEBUG_COLORS.culled);
    private readonly _wakeColor = new Color(WATER_DEBUG_COLORS.wake);
    private readonly _anchorColor = new Color(WATER_DEBUG_COLORS.anchor);
    private _count = 0;

    constructor() {
        super();
        this.name = "Water:Debug";
        const positionAttribute = new BufferAttribute(this._positions, 3);
        positionAttribute.setUsage(DynamicDrawUsage);
        const colorAttribute = new BufferAttribute(this._colors, 3);
        colorAttribute.setUsage(DynamicDrawUsage);
        this._geometry.setAttribute("position", positionAttribute);
        this._geometry.setAttribute("color", colorAttribute);
        this._geometry.setDrawRange(0, 0);
        const material = new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false });
        this._lines = new LineSegments(this._geometry, material);
        this._lines.frustumCulled = false;
        this._lines.renderOrder = 1000;
        this.add(this._lines);
    }

    dispose() {
        this._geometry.dispose();
        (this._lines.material as LineBasicMaterial).dispose();
    }

    /**
     * Перестраивает линии по текущему состоянию сетки и следа.
     * fieldOrigin — world-сдвиг field→world; level — уровень воды.
     */
    sync(
        grid: WaterTileGrid,
        wake: WaterWake,
        channels: WaterDebugChannels,
        fieldOrigin: Vector3,
        anchorWorld: Vector3,
        level: number,
        now: number,
        lifeS: number,
    ) {
        this._count = 0;
        const y = level + LIFT;
        if (channels.tiles) {
            grid.forEachVisibleTile((fx, fz, size) => {
                this._square(fx + fieldOrigin.x, y, fz + fieldOrigin.z, size, this._tileColor);
            });
        }
        if (channels.culled) {
            const origins = grid.debugCulledOrigins;
            const size = grid.tileSize;
            for (let i = 0; i < grid.debugCulledCount; i++) {
                const fx = origins[i * 2];
                const fz = origins[i * 2 + 1];
                this._square(fx + fieldOrigin.x, y, fz + fieldOrigin.z, size, this._culledColor);
                // Крест: culled-in-view отличается от видимого не только цветом.
                this._line(fx + fieldOrigin.x, y, fz + fieldOrigin.z, fx + size + fieldOrigin.x, y, fz + size + fieldOrigin.z, this._culledColor);
                this._line(fx + size + fieldOrigin.x, y, fz + fieldOrigin.z, fx + fieldOrigin.x, y, fz + size + fieldOrigin.z, this._culledColor);
            }
        }
        if (channels.wake) {
            wake.forEachLive((fx, fz, radius, birth, strength) => {
                const age = Math.max(0, now - birth);
                const life = Math.max(0.05, lifeS);
                const k = Math.max(0.15, 1 - age / life);
                const r = Math.max(0.02, radius) * k;
                const wx = fx + fieldOrigin.x;
                const wz = fz + fieldOrigin.z;
                this._line(wx - r, y, wz, wx + r, y, wz, this._wakeColor);
                this._line(wx, y, wz - r, wx, y, wz + r, this._wakeColor);
                this._line(wx, y, wz, wx, y + r * 2 * strength, wz, this._wakeColor);
            });
        }
        if (channels.anchor) {
            const r = grid.tileSize * 0.25;
            this._line(anchorWorld.x - r, y, anchorWorld.z, anchorWorld.x + r, y, anchorWorld.z, this._anchorColor);
            this._line(anchorWorld.x, y, anchorWorld.z - r, anchorWorld.x, y, anchorWorld.z + r, this._anchorColor);
            this._line(anchorWorld.x, y, anchorWorld.z, anchorWorld.x, y + r, anchorWorld.z, this._anchorColor);
        }
        this._geometry.setDrawRange(0, this._count);
        const positionAttribute = this._geometry.getAttribute("position") as BufferAttribute;
        const colorAttribute = this._geometry.getAttribute("color") as BufferAttribute;
        this._markRange(positionAttribute);
        this._markRange(colorAttribute);
        this.visible = this._count > 0;
    }

    private _markRange(attribute: BufferAttribute) {
        const anyAttribute = attribute as any;
        if (typeof anyAttribute.clearUpdateRanges === "function" && typeof anyAttribute.addUpdateRange === "function") {
            anyAttribute.clearUpdateRanges();
            if (this._count > 0) anyAttribute.addUpdateRange(0, this._count * 3);
        }
        attribute.needsUpdate = true;
    }

    private _vertex(x: number, y: number, z: number, color: Color) {
        if (this._count >= MAX_VERTS) return;
        const o = this._count * 3;
        this._positions[o] = x;
        this._positions[o + 1] = y;
        this._positions[o + 2] = z;
        this._colors[o] = color.r;
        this._colors[o + 1] = color.g;
        this._colors[o + 2] = color.b;
        this._count++;
    }

    private _line(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: Color) {
        this._vertex(x0, y0, z0, color);
        this._vertex(x1, y1, z1, color);
    }

    private _square(x: number, y: number, z: number, size: number, color: Color) {
        this._line(x, y, z, x + size, y, z, color);
        this._line(x + size, y, z, x + size, y, z + size, color);
        this._line(x + size, y, z + size, x, y, z + size, color);
        this._line(x, y, z + size, x, y, z, color);
    }
}
