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

import { options } from "../options";
import { WorldField } from "../Components/WorldField/WorldField";
import { WorldFieldChunk } from "../Components/WorldField/WorldFieldChunk";
import { createFieldSample, FieldProfile } from "./FieldSample";
import { sampleSurfaceField } from "./SurfaceFieldAdapter";

export type FieldDebugConfig = {
    enable: boolean;
    cells_per_chunk: number;
    chunks_radius_x: number;
    chunks_radius_z: number;
    vector_scale: number;
    point_size: number;
    show_gravity: boolean;
    show_flow: boolean;
    show_boundary: boolean;
    show_slope: boolean;
    show_total: boolean;
};

const defaultFieldDebugConfig: FieldDebugConfig = {
    enable: false,
    cells_per_chunk: 4,
    chunks_radius_x: 1,
    chunks_radius_z: 1,
    vector_scale: 0.18,
    point_size: 0.02,
    show_gravity: true,
    show_flow: true,
    show_boundary: true,
    show_slope: false,
    show_total: false,
};

export class FieldDebugSystem extends Group {
    readonly worldField: WorldField;
    readonly config: FieldDebugConfig;

    private readonly _profileProvider: () => FieldProfile | null | undefined;
    private readonly _pointGroup = new Group();
    private readonly _vectorGroup = new Group();
    private readonly _sample = createFieldSample();
    private readonly _fallbackProfile: FieldProfile = {
        gravity_v: new Vector3(0, -1, 0),
        block_k: 1,
        soft_depth: 0,
        stick_k: 0,
        drag_k: 0,
        friction_k: 0,
    };
    private readonly _tmpRootShift = new Vector3();
    private readonly _tmpProbeWorld = new Vector3();
    private readonly _tmpProbeLocal = new Vector3();
    private readonly _tmpBoundaryLocal = new Vector3();
    private readonly _tmpVector = new Vector3();
    private readonly _tmpGravityNormal = new Vector3();
    private readonly _tmpGravityTangent = new Vector3();
    private readonly _tmpTotal = new Vector3();
    private _folder: FolderApi | null = null;
    private _rebuildStateKey = "";

    constructor(worldField: WorldField, profileProvider: () => FieldProfile | null | undefined) {
        super();
        this.name = "FieldDebugSystem";
        this.worldField = worldField;
        this._profileProvider = profileProvider;
        this.config = options.Read("-field_debug_config", defaultFieldDebugConfig, true);
        this._normalizeConfig();
        this.add(this._pointGroup, this._vectorGroup);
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
        folder.addInput(this.config, "cells_per_chunk", { label: "cells", min: 1, max: 16, step: 1 }).on("change", onChange);
        folder.addInput(this.config, "chunks_radius_x", { label: "radius_x", min: 0, max: 8, step: 1 }).on("change", onChange);
        folder.addInput(this.config, "chunks_radius_z", { label: "radius_z", min: 0, max: 8, step: 1 }).on("change", onChange);
        folder.addInput(this.config, "vector_scale", { label: "vec_scale", min: 0, max: 4, step: 0.001 }).on("change", onChange);
        folder.addInput(this.config, "point_size", { label: "point_size", min: 0.001, max: 0.2, step: 0.001 }).on("change", onChange);
        folder.addInput(this.config, "show_gravity", { label: "gravity" }).on("change", onChange);
        folder.addInput(this.config, "show_flow", { label: "flow" }).on("change", onChange);
        folder.addInput(this.config, "show_boundary", { label: "boundary" }).on("change", onChange);
        folder.addInput(this.config, "show_slope", { label: "slope" }).on("change", onChange);
        folder.addInput(this.config, "show_total", { label: "total" }).on("change", onChange);
        return folder;
    }

    update() {
        const isVisible = this.config.enable && this._hasVisibleVectors();
        this.visible = isVisible;
        if (!isVisible) return;

        this._updateRootTransform();

        const nextStateKey = this._getStateKey();
        if (nextStateKey !== this._rebuildStateKey) {
            this._rebuild();
            this._rebuildStateKey = nextStateKey;
        }
    }

    dispose() {
        this._clearGroup(this._pointGroup);
        this._clearGroup(this._vectorGroup);
        this.removeFromParent();
        this._rebuildStateKey = "";
    }

    private _normalizeConfig() {
        this.config.enable = this.config.enable === true;
        this.config.cells_per_chunk = Math.max(1, Math.floor(Number(this.config.cells_per_chunk) || defaultFieldDebugConfig.cells_per_chunk));
        this.config.chunks_radius_x = Math.max(0, Math.floor(Number(this.config.chunks_radius_x) || defaultFieldDebugConfig.chunks_radius_x));
        this.config.chunks_radius_z = Math.max(0, Math.floor(Number(this.config.chunks_radius_z) || defaultFieldDebugConfig.chunks_radius_z));
        this.config.vector_scale = Math.max(0, Number(this.config.vector_scale) || defaultFieldDebugConfig.vector_scale);
        this.config.point_size = Math.max(0.001, Number(this.config.point_size) || defaultFieldDebugConfig.point_size);
        this.config.show_gravity = this.config.show_gravity === true;
        this.config.show_flow = this.config.show_flow === true;
        this.config.show_boundary = this.config.show_boundary === true;
        this.config.show_slope = this.config.show_slope === true;
        this.config.show_total = this.config.show_total === true;
    }

    private _hasVisibleVectors() {
        return this.config.show_gravity
            || this.config.show_flow
            || this.config.show_boundary
            || this.config.show_slope
            || this.config.show_total;
    }

    private _updateRootTransform() {
        const shift = this.worldField.getFieldShiftWorld(1, this._tmpRootShift);
        this.position.set(
            this.worldField.origin.x + shift.x,
            this.worldField.origin.y,
            this.worldField.origin.z + shift.z,
        );
    }

    private _getProbeLocalY() {
        const cellSize = Math.max(0.1, this.worldField.chunkConfig.chunkSize / Math.max(1, this.config.cells_per_chunk));
        return Math.abs(this.worldField.amplitude) + Math.max(0.28, cellSize * 0.35);
    }

    private _getStateKey() {
        const profile = this._resolveFieldProfile();
        const chunkKey = Array.from(this.worldField.activeChunks.values())
            .map(chunk => `${chunk.key}:${chunk.revision}`)
            .join(",");
        return [
            this.config.enable ? 1 : 0,
            this.config.cells_per_chunk,
            this.config.chunks_radius_x,
            this.config.chunks_radius_z,
            this.config.vector_scale.toFixed(6),
            this.config.point_size.toFixed(6),
            this.config.show_gravity ? 1 : 0,
            this.config.show_flow ? 1 : 0,
            this.config.show_boundary ? 1 : 0,
            this.config.show_slope ? 1 : 0,
            this.config.show_total ? 1 : 0,
            this.worldField.chunkConfig.chunkSize,
            this.worldField.chunkConfig.chunkResolution,
            this.worldField.amplitude.toFixed(6),
            this.worldField.speed.x.toFixed(6),
            this.worldField.speed.y.toFixed(6),
            profile.gravity_v.x.toFixed(6),
            profile.gravity_v.y.toFixed(6),
            profile.gravity_v.z.toFixed(6),
            profile.block_k.toFixed(6),
            profile.soft_depth.toFixed(6),
            profile.stick_k.toFixed(6),
            profile.drag_k.toFixed(6),
            profile.friction_k.toFixed(6),
            chunkKey,
        ].join("|");
    }

    private _rebuild() {
        this._clearGroup(this._pointGroup);
        this._clearGroup(this._vectorGroup);

        const centerChunkX = this.worldField.chunkDebug.centerChunkX;
        const centerChunkZ = this.worldField.chunkDebug.centerChunkZ;
        const profile = this._resolveFieldProfile();
        const localY = this._getProbeLocalY();

        for (let chunkZ = centerChunkZ - this.config.chunks_radius_z; chunkZ <= centerChunkZ + this.config.chunks_radius_z; chunkZ++) {
            for (let chunkX = centerChunkX - this.config.chunks_radius_x; chunkX <= centerChunkX + this.config.chunks_radius_x; chunkX++) {
                const chunk = this.worldField.activeChunks.get(this.worldField.generator.getChunkKey(chunkX, chunkZ)) ?? null;
                if (!chunk) continue;
                this._rebuildChunk(chunk, profile, localY);
            }
        }
    }

    private _rebuildChunk(chunk: WorldFieldChunk, profile: FieldProfile, localY: number) {
        const cells = Math.max(1, this.config.cells_per_chunk);
        const cellSize = chunk.size / cells;
        const half = chunk.size * 0.5;

        for (let iz = 0; iz < cells; iz++) {
            for (let ix = 0; ix < cells; ix++) {
                const fieldX = chunk.centerX - half + (ix + 0.5) * cellSize;
                const fieldZ = chunk.centerZ - half + (iz + 0.5) * cellSize;
                this._buildSample(fieldX, fieldZ, localY, profile);
            }
        }
    }

    private _buildSample(fieldX: number, fieldZ: number, localY: number, profile: FieldProfile) {
        const worldY = this.worldField.origin.y + localY;
        const probeWorld = this.worldField.fieldToWorldPosition(fieldX, fieldZ, worldY, this._tmpProbeWorld);
        const sample = sampleSurfaceField(this.worldField, probeWorld, profile, this._sample);

        const point = this._tmpProbeLocal.set(fieldX, localY, fieldZ).clone();
        const boundaryPoint = this._tmpBoundaryLocal.set(fieldX, sample.boundary_point.y - this.worldField.origin.y, fieldZ).clone();
        const normal = sample.normal.clone();
        if (normal.lengthSq() <= 0.000001) {
            normal.set(0, 1, 0);
        } else {
            normal.normalize();
        }

        this._pointGroup.add(this._makePoint(point));

        if (this.config.show_gravity) {
            this._pushVector(point, sample.gravity_v, "#ff5c5c");
        }
        if (this.config.show_flow) {
            this._pushVector(point, sample.flow_v, "#b744ff");
        }
        if (this.config.show_boundary) {
            this._tmpVector.copy(boundaryPoint).sub(point);
            this._pushVector(point, this._tmpVector, "#ffd166");
        }
        if (this.config.show_slope || this.config.show_total) {
            const gravityDotNormal = sample.gravity_v.dot(normal);
            this._tmpGravityNormal.copy(normal).multiplyScalar(gravityDotNormal);
            this._tmpGravityTangent.copy(sample.gravity_v).sub(this._tmpGravityNormal);
        }
        if (this.config.show_slope) {
            this._pushVector(point, this._tmpGravityTangent, "#70e000");
        }
        if (this.config.show_total) {
            this._tmpTotal.set(0, 0, 0);
            this._tmpTotal.add(sample.gravity_v);
            this._tmpTotal.add(sample.flow_v);
            this._tmpTotal.add(this._tmpVector.copy(boundaryPoint).sub(point));
            this._pushVector(point, this._tmpTotal, "#ffffff");
        }
    }

    private _resolveFieldProfile() {
        const profile = this._profileProvider?.();
        if (profile) {
            return profile;
        }
        return this._fallbackProfile;
    }

    private _pushVector(origin: Vector3, vector: Vector3, color: ColorRepresentation) {
        if (vector.lengthSq() <= 0.0000001 || this.config.vector_scale <= 0) return;
        const target = origin.clone().add(vector.clone().multiplyScalar(this.config.vector_scale));
        this._vectorGroup.add(this._makeVectorCarrier(origin, target, color));
    }

    private _makePoint(pos: Vector3) {
        const circleScale = Math.max(0.05, Number(options.base?.debugDraw?.circle_s) || 1);
        const radius = this.config.point_size * circleScale;
        const point = new Mesh(
            new SphereGeometry(radius, 8, 6),
            new MeshBasicMaterial({
                color: new Color("#8be9fd"),
                depthTest: false,
                transparent: true,
                opacity: 0.9,
            }),
        );
        point.position.copy(pos);
        return point;
    }

    private _makeVectorCarrier(from: Vector3, to: Vector3, color: ColorRepresentation) {
        const group = new Group();
        const lineScale = Math.max(0.05, Number(options.base?.debugDraw?.line_w) || 1);
        const pointScale = Math.max(0.05, Number(options.base?.debugDraw?.circle_s) || 1);
        const direction = to.clone().sub(from);
        const length = direction.length();
        if (length <= 0.000001) {
            return group;
        }

        const radius = Math.max(0.0008, this.config.point_size * 0.24 * lineScale);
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

        const tip = new Mesh(
            new SphereGeometry(Math.max(0.0015, this.config.point_size * 0.45 * pointScale), 8, 6),
            new MeshBasicMaterial({
                color: new Color(color),
                depthTest: false,
                transparent: true,
                opacity: 0.95,
            }),
        );
        tip.position.copy(to);
        group.add(tip);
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
