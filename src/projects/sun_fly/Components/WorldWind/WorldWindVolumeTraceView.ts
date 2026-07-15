import {
    BufferAttribute,
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Group,
    LineBasicMaterial,
    LineSegments,
} from "three";

import type { WorldWindSceneDepthMode } from "./WorldWindConfig";
import type { WorldWindVolumeLayout } from "./WorldWindVolumeLayout";

/** Запланированная XYZ-сетка ветра одним кешированным LineSegments draw. */
export class WorldWindVolumeTraceView extends Group {
    private readonly _geometry = new BufferGeometry();
    private readonly _material = new LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.82,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
    });
    private readonly _lines = new LineSegments(this._geometry, this._material);
    private _layoutKey = "";

    constructor(name = "WorldWindVolumeTrace") {
        super();
        this.name = name;
        this._lines.name = `${name}:Lines`;
        this._lines.frustumCulled = false;
        this._lines.renderOrder = 36;
        this._lines.userData.bloom = false;
        this.add(this._lines);
        this.visible = false;
    }

    update(
        enabled: boolean,
        layout: WorldWindVolumeLayout,
        heightOffset: number,
        depthMode: WorldWindSceneDepthMode,
        colorValue: string | number,
    ) {
        this.visible = enabled;
        if (!enabled) return;

        const xray = depthMode === "xray";
        this._material.depthTest = !xray;
        this._lines.renderOrder = xray ? 1000 : 36;
        this.position.copy(layout.centerWorld);
        this.position.y += Number(heightOffset) || 0;

        const key = [
            layout.chunkSize,
            layout.windowChunks,
            layout.verticalCellSize,
            layout.verticalCells,
            colorValue,
        ].join("|");
        if (key === this._layoutKey) return;
        this._layoutKey = key;

        const positions: number[] = [];
        const colors: number[] = [];
        const color = new Color(colorValue);
        const verticalColor = color.clone().lerp(new Color(0xffffff), 0.28);
        const halfXZ = layout.windowChunks * layout.chunkSize * 0.5;
        const halfY = layout.verticalCells * layout.verticalCellSize * 0.5;
        const push = (
            ax: number, ay: number, az: number,
            bx: number, by: number, bz: number,
            segmentColor: Color,
        ) => {
            positions.push(ax, ay, az, bx, by, bz);
            colors.push(
                segmentColor.r, segmentColor.g, segmentColor.b,
                segmentColor.r, segmentColor.g, segmentColor.b,
            );
        };

        for (let yIndex = 0; yIndex <= layout.verticalCells; yIndex += 1) {
            const y = -halfY + yIndex * layout.verticalCellSize;
            for (let index = 0; index <= layout.windowChunks; index += 1) {
                const axis = -halfXZ + index * layout.chunkSize;
                push(axis, y, -halfXZ, axis, y, halfXZ, color);
                push(-halfXZ, y, axis, halfXZ, y, axis, color);
            }
        }
        for (let zIndex = 0; zIndex <= layout.windowChunks; zIndex += 1) {
            const z = -halfXZ + zIndex * layout.chunkSize;
            for (let xIndex = 0; xIndex <= layout.windowChunks; xIndex += 1) {
                const x = -halfXZ + xIndex * layout.chunkSize;
                push(x, -halfY, z, x, halfY, z, verticalColor);
            }
        }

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

    hide() {
        this.visible = false;
    }

    dispose() {
        this._geometry.dispose();
        this._material.dispose();
        this.removeFromParent();
    }
}

export default WorldWindVolumeTraceView;
