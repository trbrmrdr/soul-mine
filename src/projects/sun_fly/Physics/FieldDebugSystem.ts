import {
    Color,
    ColorRepresentation,
    CylinderGeometry,
    Group,
    Mesh,
    MeshBasicMaterial,
    Object3D,
    SphereGeometry,
    Vector3,
} from "three";
import { FolderApi } from "tweakpane";

import { WorldField } from "../Components/WorldField/WorldField";
import { options } from "../options";
import { FieldProfile } from "./FieldSample";
import { FieldNodeSample, FieldNodeVolume } from "./FieldNodeVolume";

export type FieldDebugConfig = {
    enable: boolean;
    cube_resolution: number;
    vector_scale: number;
    point_size: number;
    show_chunk_bounds: boolean;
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

export class FieldDebugSystem extends Group {
    readonly worldField: WorldField;
    readonly config: FieldDebugConfig;

    private readonly _pointGroup = new Group();
    private readonly _vectorGroup = new Group();
    private readonly _chunkGroup = new Group();
    private readonly _volume: FieldNodeVolume;
    private readonly _tmpRootShift = new Vector3();
    private _folder: FolderApi | null = null;
    private _renderStateKey = "";

    constructor(
        worldField: WorldField,
        profileProvider: () => FieldProfile | null | undefined,
        anchorProvider: () => Vector3 | null | undefined = () => null,
    ) {
        super();
        this.name = "FieldDebugSystem";
        this.worldField = worldField;
        this.config = this._readConfig();
        this._normalizeConfig();
        this._volume = new FieldNodeVolume(
            worldField,
            profileProvider,
            anchorProvider,
        );
        this.add(this._chunkGroup, this._pointGroup, this._vectorGroup);
    }

    initGUI() {
        if (this._folder) return this._folder;

        const folder = this._folder = options.gui.addFolder({
            title: "Field debug",
            expanded: false,
        });
        const onChange = () => {
            this._normalizeConfig();
            options.Set("-field_debug_config", this.config);
        };

        folder.addInput(this.config, "enable", { label: "enable" }).on("change", onChange);
        folder.addInput(this.config, "cube_resolution", { label: "cube_res", min: 1, max: 24, step: 1 }).on("change", onChange);
        folder.addInput(this.config, "vector_scale", { label: "vec_scale", min: 0, max: 4, step: 0.001 }).on("change", onChange);
        folder.addInput(this.config, "point_size", { label: "point_size", min: 0.001, max: 0.2, step: 0.001 }).on("change", onChange);
        folder.addInput(this.config, "show_chunk_bounds", { label: "chunk" }).on("change", onChange);
        folder.addInput(this.config, "show_gravity", { label: "gravity" }).on("change", onChange);
        folder.addInput(this.config, "show_flow", { label: "flow" }).on("change", onChange);
        folder.addInput(this.config, "show_boundary", { label: "boundary" }).on("change", onChange);
        folder.addInput(this.config, "show_slope", { label: "slope" }).on("change", onChange);
        folder.addInput(this.config, "show_total", { label: "total" }).on("change", onChange);
        return folder;
    }

    update() {
        const isVisible = this.config.enable;
        this.visible = isVisible;
        if (!isVisible) return;

        this._updateRootTransform();
        this._volume.update({
            local_chunk_size: this._getInnerSectorChunkSize(),
            cube_resolution: this.config.cube_resolution,
        });

        const nextStateKey = this._getRenderStateKey();
        if (nextStateKey !== this._renderStateKey) {
            this._rebuild();
            this._renderStateKey = nextStateKey;
        }
    }

    dispose() {
        this._clearGroup(this._chunkGroup);
        this._clearGroup(this._pointGroup);
        this._clearGroup(this._vectorGroup);
        this.removeFromParent();
        this._renderStateKey = "";
    }

    private _readConfig(): FieldDebugConfig {
        const stored = options.Read("-field_debug_config", null, true) ?? {};
        return {
            enable: stored.enable === true,
            cube_resolution: Number.isFinite(Number(stored.cube_resolution))
                ? Number(stored.cube_resolution)
                : 4,
            vector_scale: Number.isFinite(Number(stored.vector_scale))
                ? Number(stored.vector_scale)
                : 0.18,
            point_size: Number.isFinite(Number(stored.point_size))
                ? Number(stored.point_size)
                : 0.02,
            show_chunk_bounds: stored.show_chunk_bounds !== false,
            show_gravity: stored.show_gravity !== false,
            show_flow: stored.show_flow === true,
            show_boundary: stored.show_boundary === true || stored.show_boundary == null,
            show_slope: stored.show_slope === true,
            show_total: stored.show_total === true,
        };
    }

    private _normalizeConfig() {
        this.config.enable = this.config.enable === true;
        this.config.cube_resolution = Math.max(1, Math.floor(Number(this.config.cube_resolution) || 1));
        this.config.vector_scale = Math.max(0, Number(this.config.vector_scale) || 0);
        this.config.point_size = Math.max(0.001, Number(this.config.point_size) || 0.02);
        this.config.show_chunk_bounds = this.config.show_chunk_bounds !== false;
        this.config.show_gravity = this.config.show_gravity === true;
        this.config.show_flow = this.config.show_flow === true;
        this.config.show_boundary = this.config.show_boundary === true;
        this.config.show_slope = this.config.show_slope === true;
        this.config.show_total = this.config.show_total === true;
    }

    private _updateRootTransform() {
        const shift = this.worldField.getFieldShiftWorld(1, this._tmpRootShift);
        this.position.set(
            this.worldField.origin.x + shift.x,
            this.worldField.origin.y,
            this.worldField.origin.z + shift.z,
        );
    }

    private _getRenderStateKey() {
        const chunk = this._volume.getChunkState();
        return [
            this._volume.getStateKey(),
            this._getInnerSectorChunkSize().toFixed(6),
            this.config.vector_scale.toFixed(6),
            this.config.point_size.toFixed(6),
            this.config.show_chunk_bounds ? 1 : 0,
            this.config.show_gravity ? 1 : 0,
            this.config.show_flow ? 1 : 0,
            this.config.show_boundary ? 1 : 0,
            this.config.show_slope ? 1 : 0,
            this.config.show_total ? 1 : 0,
            chunk.chunk_index_x,
            chunk.chunk_index_y,
            chunk.chunk_index_z,
        ].join("|");
    }

    private _getInnerSectorChunkSize() {
        // Field debug volume is anchored to one inner 1x1 sector of the same base grid
        // that MorphMesh uses for its center square.
        return Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1);
    }

    private _rebuild() {
        this._clearGroup(this._chunkGroup);
        this._clearGroup(this._pointGroup);
        this._clearGroup(this._vectorGroup);

        const chunk = this._volume.getChunkState();
        if (this.config.show_chunk_bounds) {
            this._chunkGroup.add(
                this._makeBoxByCenter(
                    new Vector3(chunk.center_field_x, chunk.center_local_y, chunk.center_field_z),
                    chunk.size,
                    "#2fd0ff",
                    0.0016,
                )
            );
        }

        this._volume.getNodes().forEach((node) => {
            this._pointGroup.add(this._makeNodePoint(node));
            if (this.config.show_gravity) {
                this._pushVector(node.position_local, node.gravity_v, "#ff5c5c");
            }
            if (this.config.show_flow) {
                this._pushVector(node.position_local, node.flow_v, "#b744ff");
            }
            if (this.config.show_boundary) {
                this._pushVector(node.position_local, node.boundary_v, "#ffd166");
            }
            if (this.config.show_slope) {
                this._pushVector(node.position_local, node.slope_v, "#70e000");
            }
            if (this.config.show_total) {
                this._pushVector(node.position_local, node.total_v, "#ffffff");
            }
        });
    }

    private _makeNodePoint(node: FieldNodeSample) {
        _nodeColor.copy(node.inside ? _insideColor : _outsideColor).lerp(_surfaceColor, node.surface_w);
        const circleScale = Math.max(0.05, Number(options.base?.debugDraw?.circle_s) || 1);
        const radius = this.config.point_size * circleScale * (0.35 + node.surface_w * 1.35);
        const opacity = 0.12 + node.surface_w * 0.78;

        const point = new Mesh(
            new SphereGeometry(radius, 8, 6),
            new MeshBasicMaterial({
                color: _nodeColor.clone(),
                depthTest: false,
                transparent: true,
                opacity,
            }),
        );
        point.position.copy(node.position_local);
        return point;
    }

    private _pushVector(origin: Vector3, vector: Vector3, color: ColorRepresentation) {
        if (vector.lengthSq() <= 0.0000001 || this.config.vector_scale <= 0) return;
        const target = origin.clone().add(vector.clone().multiplyScalar(this.config.vector_scale));
        this._vectorGroup.add(this._makeVectorCarrier(origin, target, color));
    }

    private _makeBoxByCenter(center: Vector3, size: number, color: ColorRepresentation, radius: number) {
        const half = size * 0.5;
        const corners = [
            new Vector3(center.x - half, center.y - half, center.z - half),
            new Vector3(center.x + half, center.y - half, center.z - half),
            new Vector3(center.x + half, center.y - half, center.z + half),
            new Vector3(center.x - half, center.y - half, center.z + half),
            new Vector3(center.x - half, center.y + half, center.z - half),
            new Vector3(center.x + half, center.y + half, center.z - half),
            new Vector3(center.x + half, center.y + half, center.z + half),
            new Vector3(center.x - half, center.y + half, center.z + half),
        ];
        const edges: [number, number][] = [
            [0, 1], [1, 2], [2, 3], [3, 0],
            [4, 5], [5, 6], [6, 7], [7, 4],
            [0, 4], [1, 5], [2, 6], [3, 7],
        ];

        const group = new Group();
        edges.forEach(([fromIndex, toIndex]) => {
            group.add(this._makeVectorCarrier(corners[fromIndex], corners[toIndex], color, radius, 0));
        });
        return group;
    }

    private _makeVectorCarrier(
        from: Vector3,
        to: Vector3,
        color: ColorRepresentation,
        radiusOverride?: number,
        tipScale = 1,
    ) {
        const group = new Group();
        const lineScale = Math.max(0.05, Number(options.base?.debugDraw?.line_w) || 1);
        const pointScale = Math.max(0.05, Number(options.base?.debugDraw?.circle_s) || 1);
        const direction = to.clone().sub(from);
        const length = direction.length();
        if (length <= 0.000001) {
            return group;
        }

        const radius = radiusOverride != null
            ? Math.max(0.0005, radiusOverride * lineScale)
            : Math.max(0.0008, this.config.point_size * 0.24 * lineScale);
        const center = from.clone().add(direction.clone().multiplyScalar(0.5));
        const line = new Mesh(
            new CylinderGeometry(radius, radius, length, 6),
            new MeshBasicMaterial({
                color,
                depthTest: false,
                transparent: true,
                opacity: 0.92,
            }),
        );
        line.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
        line.position.copy(center);
        group.add(line);

        if (tipScale > 0) {
            const tip = new Mesh(
                new SphereGeometry(Math.max(0.0015, this.config.point_size * 0.45 * pointScale * tipScale), 8, 6),
                new MeshBasicMaterial({
                    color: new Color(color),
                    depthTest: false,
                    transparent: true,
                    opacity: 0.95,
                }),
            );
            tip.position.copy(to);
            group.add(tip);
        }

        return group;
    }

    private _clearGroup(group: Group) {
        while (group.children.length) {
            const child = group.children[group.children.length - 1];
            group.remove(child);
            this._disposeObject(child);
        }
    }

    private _disposeObject(obj: Object3D) {
        obj.traverse((it: Object3D) => {
            //@ts-ignore
            it.geometry?.dispose?.();
            //@ts-ignore
            if (Array.isArray(it.material)) {
                //@ts-ignore
                it.material.forEach(material => material?.dispose?.());
                return;
            }
            //@ts-ignore
            it.material?.dispose?.();
        });
    }
}
