import {
    BufferAttribute,
    BufferGeometry,
    Color,
    Group,
    LineBasicMaterial,
    LineSegments,
    Vector3,
} from "three";
import { WorldField } from "./WorldField";
import { VisualChunkRuntime, VisualChunkInfo } from "./VisualChunkRuntime";

// Debug overlay для VisualChunkRuntime (Phase 1).
// В отличие от WorldFieldDebugView здесь пуловая геометрия: один LineSegments
// с преаллоцированными атрибутами, без new geometry/material на rebuild.
// Позиции переписываются только при смене layout (набор чанков/высоты),
// цвета — каждый кадр (near/mid/far/culled + fade яркостью).

const VERTS_PER_CHUNK = 8; // верхний прямоугольник: 4 ребра × 2 вершины

const COLOR_NEAR = new Color("#43ff6a");
const COLOR_MID = new Color("#ffd23f");
const COLOR_FAR = new Color("#ff9a1f");
const COLOR_CULLED = new Color("#7a2430");

export class VisualChunkRuntimeDebugView extends Group {
    readonly worldField: WorldField;
    readonly runtime: VisualChunkRuntime;

    private _lines: LineSegments | null = null;
    private _positions: Float32Array | null = null;
    private _colors: Float32Array | null = null;
    private _capacity = 0;
    private _layoutKey = "";
    private readonly _tmpShift = new Vector3();
    private readonly _tmpColor = new Color();

    constructor(worldField: WorldField, runtime: VisualChunkRuntime) {
        super();
        this.name = "VisualChunkRuntimeDebugView";
        this.worldField = worldField;
        this.runtime = runtime;
    }

    update() {
        const isVisible = this.runtime.config.enabled
            && this.runtime.config.debug_draw
            && this.runtime.frameActive;
        this.visible = isVisible;
        if (!isVisible) return;

        this._updateRootTransform();

        const chunks = this.runtime.getAllChunks();
        this._ensureCapacity(chunks.length);
        if (!this._lines || !this._positions || !this._colors) return;

        const layoutKey = this._getLayoutKey(chunks);
        if (layoutKey !== this._layoutKey) {
            this._writePositions(chunks);
            this._layoutKey = layoutKey;
        }
        this._writeColors(chunks);

        const geometry = this._lines.geometry;
        geometry.setDrawRange(0, chunks.length * VERTS_PER_CHUNK);
    }

    private _updateRootTransform() {
        // Как WorldFieldDebugView: корень едет на origin + fieldShift,
        // дети живут в field-space координатах.
        const shift = this.worldField.getFieldShiftWorld(1, this._tmpShift);
        this.position.set(
            this.worldField.origin.x + shift.x,
            this.worldField.origin.y,
            this.worldField.origin.z + shift.z,
        );
    }

    private _ensureCapacity(chunkCount: number) {
        if (chunkCount <= this._capacity && this._lines) return;

        // Запас — на полное окно, чтобы рост ch_size не пересоздавал буфер каждый шаг.
        const nextCapacity = Math.max(16, Math.ceil(chunkCount * 1.5));
        this._disposeLines();

        this._positions = new Float32Array(nextCapacity * VERTS_PER_CHUNK * 3);
        this._colors = new Float32Array(nextCapacity * VERTS_PER_CHUNK * 3);

        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(this._positions, 3));
        geometry.setAttribute("color", new BufferAttribute(this._colors, 3));
        geometry.setDrawRange(0, 0);

        const material = new LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.9,
            depthTest: false,
        });

        this._lines = new LineSegments(geometry, material);
        this._lines.frustumCulled = false; // overlay всего окна, культить нечего
        this._lines.renderOrder = 1000;
        this.add(this._lines);
        this._capacity = nextCapacity;
        this._layoutKey = "";
    }

    private _getLayoutKey(chunks: readonly VisualChunkInfo[]) {
        // Позиции зависят от набора чанков и их высотных границ (revision).
        let key = String(chunks.length);
        for (let i = 0; i < chunks.length; i++) {
            key += `|${chunks[i].key}:${chunks[i].revision}`;
        }
        return key;
    }

    private _writePositions(chunks: readonly VisualChunkInfo[]) {
        const positions = this._positions!;
        const originY = this.worldField.origin.y;
        const chunkSize = Math.max(1, this.worldField.chunkConfig.chunkSize);
        const half = chunkSize * 0.5;

        for (let i = 0; i < chunks.length; i++) {
            const info = chunks[i];
            // bounds в world-space; локально (относительно origin+shift) —
            // field-space центр чанка = chunkX * chunkSize.
            const cx = info.chunkX * chunkSize;
            const cz = info.chunkZ * chunkSize;
            const y = (info.bounds.max.y - originY) + 0.08;

            const base = i * VERTS_PER_CHUNK * 3;
            const corners = [
                [cx - half, cz - half],
                [cx + half, cz - half],
                [cx + half, cz + half],
                [cx - half, cz + half],
            ];
            for (let edge = 0; edge < 4; edge++) {
                const a = corners[edge];
                const b = corners[(edge + 1) % 4];
                const offset = base + edge * 6;
                positions[offset] = a[0];
                positions[offset + 1] = y;
                positions[offset + 2] = a[1];
                positions[offset + 3] = b[0];
                positions[offset + 4] = y;
                positions[offset + 5] = b[1];
            }
        }

        const attr = this._lines!.geometry.getAttribute("position") as BufferAttribute;
        attr.needsUpdate = true;
    }

    private _writeColors(chunks: readonly VisualChunkInfo[]) {
        const colors = this._colors!;
        for (let i = 0; i < chunks.length; i++) {
            const info = chunks[i];
            const baseColor = !info.visible
                ? COLOR_CULLED
                : info.lod === "near"
                    ? COLOR_NEAR
                    : info.lod === "mid"
                        ? COLOR_MID
                        : COLOR_FAR;
            // fade показываем яркостью (LineBasicMaterial не умеет per-vertex alpha).
            const brightness = info.visible ? 0.35 + 0.65 * info.fade : 1;
            this._tmpColor.copy(baseColor).multiplyScalar(brightness);

            const base = i * VERTS_PER_CHUNK * 3;
            for (let v = 0; v < VERTS_PER_CHUNK; v++) {
                const offset = base + v * 3;
                colors[offset] = this._tmpColor.r;
                colors[offset + 1] = this._tmpColor.g;
                colors[offset + 2] = this._tmpColor.b;
            }
        }

        const attr = this._lines!.geometry.getAttribute("color") as BufferAttribute;
        attr.needsUpdate = true;
    }

    private _disposeLines() {
        if (!this._lines) return;
        this.remove(this._lines);
        this._lines.geometry.dispose();
        (this._lines.material as LineBasicMaterial).dispose();
        this._lines = null;
        this._positions = null;
        this._colors = null;
        this._capacity = 0;
        this._layoutKey = "";
    }

    dispose() {
        this._disposeLines();
        this.removeFromParent();
    }
}
