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

export type WorldWindVolumeTraceLayerStyle = {
    surfaceColor: string | number;
    airColor: string | number;
    cloudColor: string | number;
    surfaceHeightWorld: number;
    surfaceFullHeight: number;
    surfaceFadeHeight: number;
    cloudCenterWorldY: number;
    cloudHalfHeight: number;
    cloudFadeHeight: number;
};

/**
 * Legacy Slab · Migration, comparison-only: запланированная XYZ-сетка старого
 * slab-режима одним кешированным LineSegments draw. Рисуется только при
 * `layout_mode = legacy_slab`, на общий `ChunkVolumeTraceView` намеренно НЕ
 * мигрирован и Grid Anchor не поддерживает — сравнение со старым поведением
 * должно оставаться неизменным.
 */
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
    private readonly _surfaceColor = new Color();
    private readonly _airColor = new Color();
    private readonly _cloudColor = new Color();
    private readonly _layerColor = new Color();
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
        layerStyle: WorldWindVolumeTraceLayerStyle,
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
            layout.centerWorld.y,
            layerStyle.surfaceColor,
            layerStyle.airColor,
            layerStyle.cloudColor,
            layerStyle.surfaceHeightWorld,
            layerStyle.surfaceFullHeight,
            layerStyle.surfaceFadeHeight,
            layerStyle.cloudCenterWorldY,
            layerStyle.cloudHalfHeight,
            layerStyle.cloudFadeHeight,
        ].join("|");
        if (key === this._layoutKey) return;
        this._layoutKey = key;

        const positions: number[] = [];
        const colors: number[] = [];
        this._surfaceColor.set(layerStyle.surfaceColor);
        this._airColor.set(layerStyle.airColor);
        this._cloudColor.set(layerStyle.cloudColor);
        const halfXZ = layout.windowChunks * layout.chunkSize * 0.5;
        const halfY = layout.verticalCells * layout.verticalCellSize * 0.5;
        const resolveLayerColor = (localY: number) => {
            // Debug height offset is display-only. Semantic Surface/Air/Cloud
            // classification remains tied to the real world-field slab.
            const worldY = layout.centerWorld.y + localY;
            const surfaceDistance = Math.max(0, worldY - layerStyle.surfaceHeightWorld);
            const surfaceFadeEnd = Math.max(
                layerStyle.surfaceFullHeight + 0.0001,
                layerStyle.surfaceFadeHeight,
            );
            const surfaceT = Math.max(0, Math.min(
                1,
                (surfaceDistance - layerStyle.surfaceFullHeight)
                    / Math.max(0.0001, surfaceFadeEnd - layerStyle.surfaceFullHeight),
            ));
            const smoothSurfaceT = surfaceT * surfaceT * (3 - 2 * surfaceT);
            const surfaceWeight = 1 - smoothSurfaceT;
            const cloudOutside = Math.max(
                0,
                Math.abs(worldY - layerStyle.cloudCenterWorldY)
                    - Math.max(0, layerStyle.cloudHalfHeight),
            );
            const cloudT = Math.max(0, Math.min(
                1,
                cloudOutside / Math.max(0.0001, layerStyle.cloudFadeHeight),
            ));
            const smoothCloudT = cloudT * cloudT * (3 - 2 * cloudT);
            const cloudWeight = layerStyle.cloudHalfHeight > 0.0001
                ? (1 - smoothCloudT) * (1 - surfaceWeight)
                : 0;
            const airWeight = Math.max(0, 1 - surfaceWeight - cloudWeight);
            return this._layerColor.setRGB(
                this._surfaceColor.r * surfaceWeight
                    + this._airColor.r * airWeight
                    + this._cloudColor.r * cloudWeight,
                this._surfaceColor.g * surfaceWeight
                    + this._airColor.g * airWeight
                    + this._cloudColor.g * cloudWeight,
                this._surfaceColor.b * surfaceWeight
                    + this._airColor.b * airWeight
                    + this._cloudColor.b * cloudWeight,
            );
        };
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
            const layerColor = resolveLayerColor(y);
            for (let index = 0; index <= layout.windowChunks; index += 1) {
                const axis = -halfXZ + index * layout.chunkSize;
                push(axis, y, -halfXZ, axis, y, halfXZ, layerColor);
                push(-halfXZ, y, axis, halfXZ, y, axis, layerColor);
            }
        }
        for (let zIndex = 0; zIndex <= layout.windowChunks; zIndex += 1) {
            const z = -halfXZ + zIndex * layout.chunkSize;
            for (let xIndex = 0; xIndex <= layout.windowChunks; xIndex += 1) {
                const x = -halfXZ + xIndex * layout.chunkSize;
                for (let yIndex = 0; yIndex < layout.verticalCells; yIndex += 1) {
                    const y0 = -halfY + yIndex * layout.verticalCellSize;
                    const y1 = y0 + layout.verticalCellSize;
                    push(x, y0, z, x, y1, z, resolveLayerColor((y0 + y1) * 0.5));
                }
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
