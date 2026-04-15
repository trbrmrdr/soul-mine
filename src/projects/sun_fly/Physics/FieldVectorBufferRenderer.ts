import {
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Group,
    LineBasicMaterial,
    LineSegments,
    Points,
    PointsMaterial,
    Vector3,
} from "three";

import options from "../options";
import { FieldDebugLayoutState } from "./FieldDebugLayout";
import { FieldNodeSample, FieldNodeVolume } from "./FieldNodeVolume";

export type FieldVectorBufferConfig = {
    point_size: number;
    vector_scale: number;
    vector_band: number;
    show_chunk_bounds: boolean;
    show_sub_chunks: boolean;
    show_axes: boolean;
    show_nodes: boolean;
    show_gravity: boolean;
    show_flow: boolean;
    show_boundary: boolean;
    show_slope: boolean;
    show_total: boolean;
};

const _outsideColor = new Color("#4cc9f0");
const _insideColor = new Color("#ff8a65");
const _surfaceColor = new Color("#fff3b0");
const _nodeColor = new Color();
const _colorGravity = new Color("#ff5c5c");
const _colorFlow = new Color("#b744ff");
const _colorBoundary = new Color("#ffd166");
const _colorSlope = new Color("#70e000");
const _colorTotal = new Color("#ffffff");

export class FieldVectorBufferRenderer extends Group {
    private readonly _boundsGeometry = new BufferGeometry();
    private readonly _bounds = new LineSegments(
        this._boundsGeometry,
        new LineBasicMaterial({
            color: "#2fd0ff",
            transparent: true,
            opacity: 0.75,
            depthTest: false,
        }),
    );
    private readonly _axesGeometry = new BufferGeometry();
    private readonly _axes = new LineSegments(
        this._axesGeometry,
        new LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.85,
            depthTest: false,
        }),
    );
    private readonly _vectorGeometry = new BufferGeometry();
    private readonly _vectors = new LineSegments(
        this._vectorGeometry,
        new LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.92,
            depthTest: false,
        }),
    );
    private readonly _pointGeometry = new BufferGeometry();
    private readonly _points = new Points(
        this._pointGeometry,
        new PointsMaterial({
            size: 0.02,
            vertexColors: true,
            transparent: true,
            opacity: 0.92,
            depthTest: false,
            sizeAttenuation: true,
        }),
    );
    private _stateKey = "";

    constructor() {
        super();
        this.name = "FieldVectorBufferRenderer";
        this.add(this._bounds, this._axes, this._vectors, this._points);
    }

    update(
        layout: FieldDebugLayoutState,
        volume: FieldNodeVolume,
        config: FieldVectorBufferConfig,
    ) {
        const nextKey = [
            layout.center_field_x.toFixed(6),
            layout.center_local_y.toFixed(6),
            layout.center_field_z.toFixed(6),
            layout.main_chunk_size.toFixed(6),
            layout.sub_chunk_size.toFixed(6),
            volume.getStateKey(),
            config.point_size.toFixed(6),
            config.vector_scale.toFixed(6),
            config.vector_band.toFixed(6),
            config.show_chunk_bounds ? 1 : 0,
            config.show_sub_chunks ? 1 : 0,
            config.show_axes ? 1 : 0,
            config.show_nodes ? 1 : 0,
            config.show_gravity ? 1 : 0,
            config.show_flow ? 1 : 0,
            config.show_boundary ? 1 : 0,
            config.show_slope ? 1 : 0,
            config.show_total ? 1 : 0,
        ].join("|");

        if (nextKey === this._stateKey) return false;

        this._stateKey = nextKey;
        this._bounds.visible = config.show_chunk_bounds || config.show_sub_chunks;
        this._axes.visible = config.show_axes;
        this._vectors.visible = config.show_gravity || config.show_flow || config.show_boundary || config.show_slope || config.show_total;
        this._points.visible = config.show_nodes;

        if (this._bounds.visible) {
            this._updateBounds(layout, config.show_chunk_bounds, config.show_sub_chunks);
        } else {
            this._boundsGeometry.setAttribute("position", new Float32BufferAttribute([], 3));
        }

        if (this._axes.visible) {
            this._updateAxes(layout);
        } else {
            this._axesGeometry.setAttribute("position", new Float32BufferAttribute([], 3));
            this._axesGeometry.setAttribute("color", new Float32BufferAttribute([], 3));
        }

        if (this._vectors.visible) {
            this._updateVectors(volume.getNodes(), config);
        } else {
            this._vectorGeometry.setAttribute("position", new Float32BufferAttribute([], 3));
            this._vectorGeometry.setAttribute("color", new Float32BufferAttribute([], 3));
        }

        if (this._points.visible) {
            this._updatePoints(volume.getNodes(), config.point_size);
        } else {
            this._pointGeometry.setAttribute("position", new Float32BufferAttribute([], 3));
            this._pointGeometry.setAttribute("color", new Float32BufferAttribute([], 3));
        }

        return true;
    }

    dispose() {
        this._boundsGeometry.dispose();
        this._axesGeometry.dispose();
        this._vectorGeometry.dispose();
        this._pointGeometry.dispose();
        this._disposeMaterial(this._bounds.material);
        this._disposeMaterial(this._axes.material);
        this._disposeMaterial(this._vectors.material);
        this._disposeMaterial(this._points.material);
        this.removeFromParent();
    }

    private _updateBounds(layout: FieldDebugLayoutState, showOuter: boolean, showSubChunks: boolean) {
        const positions: number[] = [];
        const half = layout.main_chunk_size * 0.5;
        const minX = layout.center_field_x - half;
        const maxX = layout.center_field_x + half;
        const minY = layout.center_local_y - half;
        const maxY = layout.center_local_y + half;
        const minZ = layout.center_field_z - half;
        const maxZ = layout.center_field_z + half;

        if (showOuter) {
            this._pushBoxEdges(positions, minX, minY, minZ, maxX, maxY, maxZ);
        }

        if (showSubChunks) {
            const step = layout.sub_chunk_size;
            for (let x = minX + step; x < maxX - 0.000001; x += step) {
                this._pushLine(positions, x, minY, minZ, x, maxY, minZ);
                this._pushLine(positions, x, minY, maxZ, x, maxY, maxZ);
                this._pushLine(positions, x, minY, minZ, x, minY, maxZ);
                this._pushLine(positions, x, maxY, minZ, x, maxY, maxZ);
            }
            for (let y = minY + step; y < maxY - 0.000001; y += step) {
                this._pushLine(positions, minX, y, minZ, maxX, y, minZ);
                this._pushLine(positions, minX, y, maxZ, maxX, y, maxZ);
                this._pushLine(positions, minX, y, minZ, minX, y, maxZ);
                this._pushLine(positions, maxX, y, minZ, maxX, y, maxZ);
            }
            for (let z = minZ + step; z < maxZ - 0.000001; z += step) {
                this._pushLine(positions, minX, minY, z, maxX, minY, z);
                this._pushLine(positions, minX, maxY, z, maxX, maxY, z);
                this._pushLine(positions, minX, minY, z, minX, maxY, z);
                this._pushLine(positions, maxX, minY, z, maxX, maxY, z);
            }
        }

        this._boundsGeometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        this._boundsGeometry.computeBoundingSphere();
    }

    private _updateAxes(layout: FieldDebugLayoutState) {
        const positions: number[] = [];
        const colors: number[] = [];
        const axisLen = layout.main_chunk_size * 0.65;
        const x = layout.center_field_x;
        const y = layout.center_local_y;
        const z = layout.center_field_z;

        this._pushColoredLine(positions, colors, x - axisLen, y, z, x + axisLen, y, z, new Color("#ff5555"));
        this._pushColoredLine(positions, colors, x, y - axisLen, z, x, y + axisLen, z, new Color("#55ff88"));
        this._pushColoredLine(positions, colors, x, y, z - axisLen, x, y, z + axisLen, new Color("#55aaff"));

        this._axesGeometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        this._axesGeometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
        this._axesGeometry.computeBoundingSphere();
    }

    private _updateVectors(nodes: FieldNodeSample[], config: FieldVectorBufferConfig) {
        const positions: number[] = [];
        const colors: number[] = [];
        const vectorBand = Math.max(0, Number(config.vector_band) || 0);

        nodes.forEach((node) => {
            if (vectorBand > 0 && Math.abs(node.phi) > vectorBand) return;
            if (config.show_gravity) {
                this._pushVector(positions, colors, node.position_local, node.gravity_v, config.vector_scale, _colorGravity);
            }
            if (config.show_flow) {
                this._pushVector(positions, colors, node.position_local, node.flow_v, config.vector_scale, _colorFlow);
            }
            if (config.show_boundary) {
                this._pushVector(positions, colors, node.position_local, node.boundary_v, config.vector_scale, _colorBoundary);
            }
            if (config.show_slope) {
                this._pushVector(positions, colors, node.position_local, node.slope_v, config.vector_scale, _colorSlope);
            }
            if (config.show_total) {
                this._pushVector(positions, colors, node.position_local, node.total_v, config.vector_scale, _colorTotal);
            }
        });

        this._vectorGeometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        this._vectorGeometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
        this._vectorGeometry.computeBoundingSphere();
    }

    private _updatePoints(nodes: FieldNodeSample[], pointSize: number) {
        const positions: number[] = [];
        const colors: number[] = [];

        nodes.forEach((node) => {
            _nodeColor.copy(node.inside ? _insideColor : _outsideColor).lerp(_surfaceColor, node.surface_w);
            positions.push(node.position_local.x, node.position_local.y, node.position_local.z);
            colors.push(_nodeColor.r, _nodeColor.g, _nodeColor.b);
        });

        const circleScale = Math.max(0.05, Number(options.base?.debugDraw?.circle_s) || 1);
        const material = this._points.material as PointsMaterial;
        material.size = Math.max(0.001, pointSize * circleScale * 1.4);
        this._pointGeometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        this._pointGeometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
        this._pointGeometry.computeBoundingSphere();
    }

    private _pushVector(
        positions: number[],
        colors: number[],
        origin: Vector3,
        vector: Vector3,
        scale: number,
        color: Color,
    ) {
        if (scale <= 0 || vector.lengthSq() <= 0.0000001) return;
        const target = origin.clone().add(vector.clone().multiplyScalar(scale));
        positions.push(origin.x, origin.y, origin.z, target.x, target.y, target.z);
        colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
    }

    private _pushBoxEdges(
        positions: number[],
        minX: number,
        minY: number,
        minZ: number,
        maxX: number,
        maxY: number,
        maxZ: number,
    ) {
        this._pushLine(positions, minX, minY, minZ, maxX, minY, minZ);
        this._pushLine(positions, maxX, minY, minZ, maxX, minY, maxZ);
        this._pushLine(positions, maxX, minY, maxZ, minX, minY, maxZ);
        this._pushLine(positions, minX, minY, maxZ, minX, minY, minZ);

        this._pushLine(positions, minX, maxY, minZ, maxX, maxY, minZ);
        this._pushLine(positions, maxX, maxY, minZ, maxX, maxY, maxZ);
        this._pushLine(positions, maxX, maxY, maxZ, minX, maxY, maxZ);
        this._pushLine(positions, minX, maxY, maxZ, minX, maxY, minZ);

        this._pushLine(positions, minX, minY, minZ, minX, maxY, minZ);
        this._pushLine(positions, maxX, minY, minZ, maxX, maxY, minZ);
        this._pushLine(positions, maxX, minY, maxZ, maxX, maxY, maxZ);
        this._pushLine(positions, minX, minY, maxZ, minX, maxY, maxZ);
    }

    private _pushLine(
        positions: number[],
        x0: number,
        y0: number,
        z0: number,
        x1: number,
        y1: number,
        z1: number,
    ) {
        positions.push(x0, y0, z0, x1, y1, z1);
    }

    private _pushColoredLine(
        positions: number[],
        colors: number[],
        x0: number,
        y0: number,
        z0: number,
        x1: number,
        y1: number,
        z1: number,
        color: Color,
    ) {
        positions.push(x0, y0, z0, x1, y1, z1);
        colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
    }

    private _disposeMaterial(material: unknown) {
        if (Array.isArray(material)) {
            material.forEach((it) => {
                //@ts-ignore
                it?.dispose?.();
            });
            return;
        }
        //@ts-ignore
        material?.dispose?.();
    }
}
