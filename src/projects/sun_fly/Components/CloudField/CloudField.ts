import {
    BufferGeometry,
    Color,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    InstancedMesh,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    Quaternion,
    SphereGeometry,
    Vector2,
    Vector3,
} from "three";
import { FolderApi } from "tweakpane";

import { addConfigDebugToggle, addConfigDescriptionList } from "../../../../base/tweakpane/TweakpaneTools";
import options from "../../options";
import { WorldField } from "../WorldField/WorldField";
import { CloudFieldConfig, createCloudFieldConfig, normalizeCloudFieldConfig } from "./CloudFieldConfig";
import {
    CLOUD_FIELD_CLUSTER_INFO,
    CLOUD_FIELD_DEBUG_INFO,
    CLOUD_FIELD_MAP_INFO,
    CLOUD_FIELD_RENDER_INFO,
    CLOUD_FIELD_ROOT_INFO,
} from "./CloudFieldGuiMeta";
import { CloudFieldMap, CloudFieldMapState, sampleCloudField2D } from "./CloudFieldMap";

const CONFIG_KEY = "cloud_field_config";
const _identityQuaternion = new Quaternion();
const PI2 = Math.PI * 2;

function clamp01(value: number) {
    return Math.min(1, Math.max(0, value));
}

function smoothstep(edge0: number, edge1: number, value: number) {
    if (edge1 <= edge0) return value >= edge1 ? 1 : 0;
    const t = clamp01((value - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
}

function hash01(x: number, z: number, salt: number) {
    const v = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453123;
    return v - Math.floor(v);
}

function normalizeOddWindow(value: number) {
    const n = Math.max(1, Math.floor(value));
    return n % 2 === 0 ? n + 1 : n;
}

type CloudCluster = {
    center_x: number;
    center_z: number;
    min_x: number;
    max_x: number;
    min_z: number;
    max_z: number;
    weight: number;
    variation: number;
    cells: number;
};

export class CloudField extends Group {
    static guiFolder: FolderApi | null = null;

    readonly worldField: WorldField;
    readonly map = new CloudFieldMap();
    config: CloudFieldConfig;

    private _mesh: InstancedMesh | null = null;
    private _material: MeshBasicMaterial | null = null;
    private _geometry: SphereGeometry | null = null;
    private _clusterMesh: Mesh | null = null;
    private _clusterMaterial: MeshBasicMaterial | null = null;
    private _clusterGeometry: BufferGeometry | null = null;
    private _clusterStateKey = "";
    private _meshCapacity = 0;
    private _meshStateKey = "";
    private readonly _matrix = new Matrix4();
    private readonly _position = new Vector3();
    private readonly _scale = new Vector3();
    private readonly _rootShift = new Vector3();
    private readonly _heroField = new Vector2();
    private readonly _colorLow = new Color();
    private readonly _colorMid = new Color();
    private readonly _colorHigh = new Color();
    private readonly _tmpColor = new Color();
    private _previewCanvas: HTMLCanvasElement | null = null;
    private _previewCtx: CanvasRenderingContext2D | null = null;
    private _previewParent: HTMLElement | null = null;
    private _previewImage: ImageData | null = null;
    private _previewSourceCanvas: HTMLCanvasElement | null = null;
    private _previewSourceCtx: CanvasRenderingContext2D | null = null;
    private _previewSourceKey = "";
    private _previewDrawCooldown = 0;
    private _lastPreviewMarkerX = Number.NaN;
    private _lastPreviewMarkerY = Number.NaN;
    private _lastPreviewCropX = Number.NaN;
    private _lastPreviewCropY = Number.NaN;
    private _folder: FolderApi | null = null;

    private readonly _runtime = {
        visible_n: 0,
        map_size: 0,
        map_res: 0,
        center_x: 0,
        center_z: 0,
        map_builds: 0,
        mesh_builds: 0,
        capacity_n: 0,
        cluster_n: 0,
        cluster_vertices: 0,
        preview_builds: 0,
        preview_draws: 0,
    };

    constructor(worldField: WorldField) {
        super();
        this.name = "CloudField";
        this.worldField = worldField;
        this.config = normalizeCloudFieldConfig(options.Read(CONFIG_KEY, createCloudFieldConfig(), true));
        this.visible = this.config.enabled;
    }

    attachPreview(parent: HTMLElement | null | undefined) {
        if (!parent || this._previewParent === parent) return;
        this.detachPreview();

        this._previewParent = parent;
        if (!parent.style.position) {
            parent.style.position = "relative";
        }

        const canvas = document.createElement("canvas");
        canvas.className = "sun-fly-cloud-field-preview";
        canvas.style.position = "absolute";
        canvas.style.left = "12px";
        canvas.style.bottom = "12px";
        canvas.style.zIndex = "8";
        canvas.style.pointerEvents = "none";
        canvas.style.display = "none";
        canvas.style.border = "1px solid rgba(255,255,255,0.32)";
        canvas.style.background = "rgba(4,8,16,0.42)";
        canvas.style.imageRendering = "pixelated";
        canvas.style.boxShadow = "0 8px 24px rgba(0,0,0,0.28)";
        parent.appendChild(canvas);

        this._previewCanvas = canvas;
        this._previewCtx = canvas.getContext("2d");
    }

    detachPreview() {
        this._previewCanvas?.remove();
        this._previewCanvas = null;
        this._previewCtx = null;
        this._previewParent = null;
        this._previewImage = null;
        this._previewSourceCanvas = null;
        this._previewSourceCtx = null;
        this._previewSourceKey = "";
        this._previewDrawCooldown = 0;
        this._lastPreviewMarkerX = Number.NaN;
        this._lastPreviewMarkerY = Number.NaN;
        this._lastPreviewCropX = Number.NaN;
        this._lastPreviewCropY = Number.NaN;
    }

    initGUI() {
        if (this._folder) return this._folder;
        const folder = this._folder = CloudField.guiFolder = options.gui.addFolder({
            title: "Cloud field",
            expanded: false,
        });
        const onChange = () => {
            this._normalizeConfigInPlace();
            this.saveConfig();
            this._meshStateKey = "";
            this._clusterStateKey = "";
        };

        folder.addInput(this.config, "enabled", { label: "enabled" }).on("change", onChange);
        folder.addInput(this.config, "mesh_enabled", { label: "debug blobs" }).on("change", onChange);
        folder.addInput(this.config, "preview_enabled", { label: "preview" }).on("change", onChange);
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: CLOUD_FIELD_ROOT_INFO,
            model: this._runtime,
            monitors: [
                { key: "visible_n", label: "visible_n" },
                { key: "map_size", label: "map_size", format: (v: number) => Number(v || 0).toFixed(2) },
            ],
        });
        addConfigDebugToggle({
            folder,
            model: this.config as unknown as Record<string, any>,
            key: "preview_enabled",
            title: "D",
            tooltip: "Cloud field density preview",
            onChange,
        });

        const mapFolder = folder.addFolder({ title: "Map", expanded: true });
        mapFolder.addInput(this.config, "frequency", { label: "frequency", min: 0.001, max: 0.2, step: 0.001 }).on("change", onChange);
        mapFolder.addInput(this.config, "octaves", { label: "octaves", min: 1, max: 8, step: 1 }).on("change", onChange);
        mapFolder.addInput(this.config, "lacunarity", { label: "lacunarity", min: 1.01, max: 4, step: 0.01 }).on("change", onChange);
        mapFolder.addInput(this.config, "gain", { label: "gain", min: 0.05, max: 0.95, step: 0.01 }).on("change", onChange);
        mapFolder.addInput(this.config, "coverage", { label: "coverage", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        mapFolder.addInput(this.config, "softness", { label: "softness", min: 0.001, max: 0.8, step: 0.001 }).on("change", onChange);
        mapFolder.addInput(this.config, "seed", { label: "seed", min: -1000, max: 1000, step: 1 }).on("change", onChange);
        addConfigDescriptionList({
            folder: mapFolder,
            expanded: false,
            items: CLOUD_FIELD_MAP_INFO,
        });

        const renderFolder = folder.addFolder({ title: "Render", expanded: true });
        renderFolder.addInput(this.config, "wireframe", { label: "wireframe" }).on("change", onChange);
        renderFolder.addInput(this.config, "chunk_window", { label: "chunk_window", min: 1, max: 31, step: 2 }).on("change", onChange);
        renderFolder.addInput(this.config, "chunk_resolution", { label: "outer_res", min: 1, max: 32, step: 1 }).on("change", onChange);
        renderFolder.addInput(this.config, "center_chunk_window", { label: "center_window", min: 1, max: 15, step: 2 }).on("change", onChange);
        renderFolder.addInput(this.config, "center_chunk_resolution", { label: "center_res", min: 1, max: 40, step: 1 }).on("change", onChange);
        renderFolder.addInput(this.config, "edge_fade_chunks", { label: "edge_fade", min: 0, max: 8, step: 0.1 }).on("change", onChange);
        renderFolder.addInput(this.config, "altitude", { label: "altitude", min: -20, max: 50, step: 0.01 }).on("change", onChange);
        renderFolder.addInput(this.config, "height", { label: "height", min: 0, max: 20, step: 0.01 }).on("change", onChange);
        renderFolder.addInput(this.config, "surface_follow", { label: "surface_follow", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        renderFolder.addInput(this.config, "radius_min", { label: "radius_min", min: 0.01, max: 10, step: 0.01 }).on("change", onChange);
        renderFolder.addInput(this.config, "radius_max", { label: "radius_max", min: 0.01, max: 20, step: 0.01 }).on("change", onChange);
        renderFolder.addInput(this.config, "lobes_per_cell", { label: "lobes", min: 1, max: 5, step: 1 }).on("change", onChange);
        renderFolder.addInput(this.config, "lobe_spread", { label: "lobe_spread", min: 0, max: 2, step: 0.01 }).on("change", onChange);
        renderFolder.addInput(this.config, "lobe_scale_jitter", { label: "lobe_jitter", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        renderFolder.addInput(this.config, "vertical_scale", { label: "vertical_scale", min: 0.01, max: 4, step: 0.01 }).on("change", onChange);
        renderFolder.addInput(this.config, "opacity", { label: "opacity", min: 0, max: 1, step: 0.001 }).on("change", onChange);
        renderFolder.addInput(this.config, "color_low", { label: "color_low" }).on("change", onChange);
        renderFolder.addInput(this.config, "color_mid", { label: "color_mid" }).on("change", onChange);
        renderFolder.addInput(this.config, "color_high", { label: "color_high" }).on("change", onChange);
        addConfigDescriptionList({
            folder: renderFolder,
            expanded: false,
            items: CLOUD_FIELD_RENDER_INFO,
        });

        const clusterFolder = folder.addFolder({ title: "Cluster mesh paused", expanded: false });
        clusterFolder.addInput(this.config, "cluster_enabled", { label: "enabled" }).on("change", onChange);
        clusterFolder.addInput(this.config, "cluster_wireframe", { label: "wireframe" }).on("change", onChange);
        clusterFolder.addInput(this.config, "cluster_resolution", { label: "cluster_res", min: 8, max: 128, step: 1 }).on("change", onChange);
        clusterFolder.addInput(this.config, "cluster_threshold", { label: "threshold", min: 0.001, max: 1, step: 0.001 }).on("change", onChange);
        clusterFolder.addInput(this.config, "cluster_min_cells", { label: "min_cells", min: 1, max: 128, step: 1 }).on("change", onChange);
        clusterFolder.addInput(this.config, "cluster_max_count", { label: "max_count", min: 1, max: 128, step: 1 }).on("change", onChange);
        clusterFolder.addInput(this.config, "cluster_segments", { label: "segments", min: 4, max: 24, step: 1 }).on("change", onChange);
        clusterFolder.addInput(this.config, "cluster_padding", { label: "padding", min: 0.5, max: 3, step: 0.01 }).on("change", onChange);
        clusterFolder.addInput(this.config, "cluster_vertical_scale", { label: "vertical", min: 0.05, max: 3, step: 0.01 }).on("change", onChange);
        addConfigDescriptionList({
            folder: clusterFolder,
            expanded: false,
            items: CLOUD_FIELD_CLUSTER_INFO,
        });

        const debugFolder = folder.addFolder({ title: "Debug", expanded: false });
        debugFolder.addInput(this.config, "map_resolution", { label: "map_res", min: 16, max: 512, step: 1 }).on("change", onChange);
        debugFolder.addInput(this.config, "preview_size", { label: "preview_size", min: 64, max: 320, step: 1 }).on("change", onChange);
        debugFolder.addMonitor(this._runtime, "map_res", { label: "map_res" });
        debugFolder.addMonitor(this._runtime, "center_x", { label: "center_x", format: (v: number) => Number(v || 0).toFixed(2) });
        debugFolder.addMonitor(this._runtime, "center_z", { label: "center_z", format: (v: number) => Number(v || 0).toFixed(2) });
        debugFolder.addMonitor(this._runtime, "map_builds", { label: "map_builds" });
        debugFolder.addMonitor(this._runtime, "mesh_builds", { label: "mesh_builds" });
        debugFolder.addMonitor(this._runtime, "capacity_n", { label: "capacity_n" });
        debugFolder.addMonitor(this._runtime, "cluster_n", { label: "cluster_n" });
        debugFolder.addMonitor(this._runtime, "cluster_vertices", { label: "cluster_v" });
        debugFolder.addMonitor(this._runtime, "preview_builds", { label: "preview_builds" });
        debugFolder.addMonitor(this._runtime, "preview_draws", { label: "preview_draws" });
        addConfigDescriptionList({
            folder: debugFolder,
            expanded: false,
            items: CLOUD_FIELD_DEBUG_INFO,
        });

        return folder;
    }

    saveConfig() {
        this._normalizeConfigInPlace();
        options.Set(CONFIG_KEY, this.config);
    }

    update(_delta: number, heroWorldPos: Vector3 | null | undefined = null) {
        this._normalizeConfigInPlace();
        this.visible = this.config.enabled;
        if (!this.config.enabled) {
            this._runtime.visible_n = 0;
            this._syncPreviewVisibility(false);
            if (this._mesh) this._mesh.visible = false;
            if (this._clusterMesh) this._clusterMesh.visible = false;
            return;
        }

        this._updateRootTransform();
        const mapState = this.map.update(this.worldField, this.config);
        this._runtime.map_size = mapState.view_size;
        this._runtime.map_res = mapState.width;
        this._runtime.center_x = mapState.center_field.x;
        this._runtime.center_z = mapState.center_field.y;
        this._runtime.map_builds = mapState.build_count;

        if (this.config.mesh_enabled) {
            this._updateMesh(mapState.state_key);
        } else if (this._mesh) {
            this._mesh.visible = false;
            this._runtime.visible_n = 0;
        }

        if (this.config.cluster_enabled) {
            this._updateClusterMesh(mapState);
        } else if (this._clusterMesh) {
            this._clusterMesh.visible = false;
            this._runtime.cluster_n = 0;
            this._runtime.cluster_vertices = 0;
        }

        this._updatePreview(
            _delta,
            heroWorldPos,
            mapState.data,
            mapState.width,
            mapState.size,
            mapState.view_size,
            mapState.center_field,
            mapState.state_key,
        );
    }

    dispose() {
        this.detachPreview();
        this.map.dispose();
        this._disposeMesh();
        this._disposeClusterMesh();
        this.removeFromParent();
        this._folder = null;
    }

    private _updateRootTransform() {
        const shift = this.worldField.getFieldShiftWorld(1, this._rootShift);
        this.position.set(
            this.worldField.origin.x + shift.x,
            this.worldField.origin.y,
            this.worldField.origin.z + shift.z,
        );
    }

    private _updateMesh(mapStateKey: string) {
        const chunkSize = Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1);
        const chunkWindow = normalizeOddWindow(this.config.chunk_window);
        const centerChunkWindow = Math.min(chunkWindow, normalizeOddWindow(this.config.center_chunk_window));
        const outerResolution = Math.max(1, Math.floor(this.config.chunk_resolution));
        const centerResolution = Math.max(1, Math.floor(this.config.center_chunk_resolution));
        const lobesPerCell = Math.max(1, Math.floor(this.config.lobes_per_cell));
        const capacity = this._computeMeshCapacity(chunkWindow, outerResolution, centerChunkWindow, centerResolution, lobesPerCell);
        const centerFieldX = this.worldField.chunkDebug.centerChunkX * chunkSize;
        const centerFieldZ = this.worldField.chunkDebug.centerChunkZ * chunkSize;
        const meshKey = [
            mapStateKey,
            chunkSize.toFixed(6),
            chunkWindow,
            outerResolution,
            centerChunkWindow,
            centerResolution,
            lobesPerCell,
            this.config.edge_fade_chunks.toFixed(6),
            this.config.altitude.toFixed(6),
            this.config.height.toFixed(6),
            this.config.surface_follow.toFixed(6),
            this.config.radius_min.toFixed(6),
            this.config.radius_max.toFixed(6),
            this.config.lobe_spread.toFixed(6),
            this.config.lobe_scale_jitter.toFixed(6),
            this.config.vertical_scale.toFixed(6),
            this.config.opacity.toFixed(6),
            this.config.wireframe ? 1 : 0,
            this.config.color_low,
            this.config.color_mid,
            this.config.color_high,
        ].join("|");

        if (capacity !== this._meshCapacity) {
            this._recreateMesh(capacity);
        }

        if (!this._mesh || !this._material) return;
        this._mesh.visible = true;
        this._material.opacity = this.config.opacity;
        if (this._material.wireframe !== this.config.wireframe) {
            this._material.wireframe = this.config.wireframe;
            this._material.needsUpdate = true;
        }
        this._runtime.capacity_n = capacity;

        if (this._meshStateKey === meshKey) return;
        this._meshStateKey = meshKey;
        this._colorLow.set(this.config.color_low);
        this._colorMid.set(this.config.color_mid);
        this._colorHigh.set(this.config.color_high);

        const chunkRadius = Math.floor(chunkWindow * 0.5);
        const centerRadius = Math.floor(centerChunkWindow * 0.5);
        const size = chunkSize * chunkWindow;
        const half = size * 0.5;
        const hashCell = chunkSize / Math.max(1, Math.max(outerResolution, centerResolution));
        const fadeWidth = Math.min(half, Math.max(0, this.config.edge_fade_chunks) * chunkSize);
        let count = 0;

        for (let chunkZ = -chunkRadius; chunkZ <= chunkRadius; chunkZ++) {
            for (let chunkX = -chunkRadius; chunkX <= chunkRadius; chunkX++) {
                const isCenterChunk = Math.abs(chunkX) <= centerRadius && Math.abs(chunkZ) <= centerRadius;
                const resolution = isCenterChunk ? centerResolution : outerResolution;
                const cell = chunkSize / Math.max(1, resolution);
                const minFieldX = centerFieldX + chunkX * chunkSize - chunkSize * 0.5;
                const minFieldZ = centerFieldZ + chunkZ * chunkSize - chunkSize * 0.5;

                for (let iz = 0; iz < resolution; iz++) {
                    const fieldZ = minFieldZ + (iz + 0.5) * cell;
                    for (let ix = 0; ix < resolution; ix++) {
                        const fieldX = minFieldX + (ix + 0.5) * cell;
                        const sample = sampleCloudField2D(fieldX, fieldZ, this.config);
                        if (sample.density <= 0.02) continue;

                        const fieldCellX = Math.floor(fieldX / hashCell);
                        const fieldCellZ = Math.floor(fieldZ / hashCell);
                        const edgeDistance = half - Math.max(Math.abs(fieldX - centerFieldX), Math.abs(fieldZ - centerFieldZ));
                        const edgeFade = fadeWidth > 0 ? smoothstep(0, fadeWidth, edgeDistance) : 1;
                        const densityW = sample.density * edgeFade;
                        if (densityW <= 0.015) continue;

                        const jitterX = (hash01(fieldCellX, fieldCellZ, this.config.seed + 1) - 0.5) * cell * 0.62;
                        const jitterZ = (hash01(fieldCellX, fieldCellZ, this.config.seed + 2) - 0.5) * cell * 0.62;
                        const radiusT = clamp01(densityW * 0.7 + sample.variation * 0.3);
                        const baseRadius = (this.config.radius_min + (this.config.radius_max - this.config.radius_min) * radiusT) * edgeFade;
                        if (baseRadius <= 0.001) continue;
                        const surfaceY = this.worldField.sampleHeightField(fieldX, fieldZ) * this.config.surface_follow;
                        const yJitter = (sample.variation - 0.5) * this.config.height;

                        for (let lobe = 0; lobe < lobesPerCell; lobe++) {
                            if (count >= capacity) break;
                            if (lobe > 0 && hash01(fieldCellX, fieldCellZ, this.config.seed + 20 + lobe) > densityW) continue;

                            const lobeAngle = hash01(fieldCellX, fieldCellZ, this.config.seed + 31 + lobe * 3) * PI2;
                            const lobeRadiusT = lobe === 0 ? 0.08 : 0.35 + hash01(fieldCellX, fieldCellZ, this.config.seed + 32 + lobe * 3) * 0.65;
                            const lobeOffset = baseRadius * this.config.lobe_spread * lobeRadiusT;
                            const lobeScaleJitter = 1 - this.config.lobe_scale_jitter * 0.5
                                + hash01(fieldCellX, fieldCellZ, this.config.seed + 33 + lobe * 3) * this.config.lobe_scale_jitter;
                            const lobeRadius = baseRadius * (lobe === 0 ? 1 : 0.55 + lobeRadiusT * 0.55) * lobeScaleJitter;
                            const lobeY = (hash01(fieldCellX, fieldCellZ, this.config.seed + 34 + lobe * 3) - 0.5)
                                * lobeRadius
                                * Math.max(0.2, this.config.vertical_scale);

                            this._position.set(
                                fieldX + jitterX + Math.cos(lobeAngle) * lobeOffset,
                                this.config.altitude + surfaceY + yJitter + lobeY,
                                fieldZ + jitterZ + Math.sin(lobeAngle) * lobeOffset,
                            );
                            this._scale.set(
                                lobeRadius * (0.75 + hash01(fieldCellX, fieldCellZ, this.config.seed + 3 + lobe) * 0.8),
                                Math.max(0.01, lobeRadius * this.config.vertical_scale * (0.75 + densityW * 0.5)),
                                lobeRadius * (0.75 + hash01(fieldCellX, fieldCellZ, this.config.seed + 4 + lobe) * 0.8),
                            );
                            this._matrix.compose(this._position, _identityQuaternion, this._scale);
                            this._mesh.setMatrixAt(count, this._matrix);

                            if (densityW < 0.5) {
                                this._tmpColor.copy(this._colorLow).lerp(this._colorMid, densityW * 2);
                            } else {
                                this._tmpColor.copy(this._colorMid).lerp(this._colorHigh, (densityW - 0.5) * 2);
                            }
                            this._mesh.setColorAt(count, this._tmpColor);
                            count++;
                        }
                    }
                }
            }
        }

        this._mesh.count = count;
        this._mesh.instanceMatrix.needsUpdate = true;
        if (this._mesh.instanceColor) {
            this._mesh.instanceColor.needsUpdate = true;
        }
        this._runtime.visible_n = count;
        this._runtime.mesh_builds++;
    }

    private _updateClusterMesh(mapState: CloudFieldMapState) {
        this._ensureClusterMesh();
        if (!this._clusterMesh || !this._clusterMaterial) return;

        this._clusterMesh.visible = true;
        this._clusterMaterial.opacity = this.config.opacity;
        if (this._clusterMaterial.wireframe !== this.config.cluster_wireframe) {
            this._clusterMaterial.wireframe = this.config.cluster_wireframe;
            this._clusterMaterial.needsUpdate = true;
        }

        const clusterKey = [
            mapState.state_key,
            mapState.view_size.toFixed(6),
            this.config.cluster_resolution,
            this.config.cluster_threshold.toFixed(6),
            this.config.cluster_min_cells,
            this.config.cluster_max_count,
            this.config.cluster_segments,
            this.config.cluster_padding.toFixed(6),
            this.config.cluster_vertical_scale.toFixed(6),
            this.config.edge_fade_chunks.toFixed(6),
            this.config.altitude.toFixed(6),
            this.config.height.toFixed(6),
            this.config.surface_follow.toFixed(6),
            this.config.radius_min.toFixed(6),
            this.config.radius_max.toFixed(6),
            this.config.vertical_scale.toFixed(6),
            this.config.opacity.toFixed(6),
            this.config.cluster_wireframe ? 1 : 0,
            this.config.color_low,
            this.config.color_mid,
            this.config.color_high,
        ].join("|");

        if (this._clusterStateKey === clusterKey) return;
        this._clusterStateKey = clusterKey;

        const clusters = this._findCloudClusters(mapState);
        const positions: number[] = [];
        const colors: number[] = [];
        const indices: number[] = [];
        clusters.forEach((cluster, index) => {
            this._appendClusterGeometry(cluster, index, positions, colors, indices);
        });

        const geometry = new BufferGeometry();
        geometry.setIndex(indices);
        geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
        if (positions.length > 0) {
            geometry.computeVertexNormals();
            geometry.computeBoundingSphere();
        }

        this._clusterGeometry?.dispose();
        this._clusterGeometry = geometry;
        this._clusterMesh.geometry = geometry;
        this._runtime.cluster_n = clusters.length;
        this._runtime.cluster_vertices = Math.floor(positions.length / 3);
    }

    private _findCloudClusters(mapState: CloudFieldMapState): CloudCluster[] {
        const grid = Math.max(8, Math.floor(this.config.cluster_resolution));
        const cell = mapState.view_size / Math.max(1, grid);
        const half = mapState.view_size * 0.5;
        const fadeWidth = Math.min(half, Math.max(0, this.config.edge_fade_chunks) * Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1));
        const minFieldX = mapState.center_field.x - half;
        const minFieldZ = mapState.center_field.y - half;
        const weights = new Float32Array(grid * grid);
        const visited = new Uint8Array(grid * grid);

        for (let iz = 0; iz < grid; iz++) {
            const fieldZ = minFieldZ + (iz + 0.5) * cell;
            for (let ix = 0; ix < grid; ix++) {
                const fieldX = minFieldX + (ix + 0.5) * cell;
                const edgeDistance = half - Math.max(
                    Math.abs(fieldX - mapState.center_field.x),
                    Math.abs(fieldZ - mapState.center_field.y),
                );
                const edgeFade = fadeWidth > 0 ? smoothstep(0, fadeWidth, edgeDistance) : 1;
                const density = this._sampleMapDensity(mapState, fieldX, fieldZ) * edgeFade;
                weights[iz * grid + ix] = density >= this.config.cluster_threshold ? density : 0;
            }
        }

        const clusters: CloudCluster[] = [];
        const queue: number[] = [];
        for (let start = 0; start < weights.length; start++) {
            if (visited[start] || weights[start] <= 0) continue;

            let cells = 0;
            let sumW = 0;
            let sumX = 0;
            let sumZ = 0;
            let minX = Number.POSITIVE_INFINITY;
            let maxX = Number.NEGATIVE_INFINITY;
            let minZ = Number.POSITIVE_INFINITY;
            let maxZ = Number.NEGATIVE_INFINITY;
            queue.length = 0;
            queue.push(start);
            visited[start] = 1;

            while (queue.length) {
                const idx = queue.pop()!;
                const w = weights[idx];
                const ix = idx % grid;
                const iz = Math.floor(idx / grid);
                const fieldX = minFieldX + (ix + 0.5) * cell;
                const fieldZ = minFieldZ + (iz + 0.5) * cell;
                cells++;
                sumW += w;
                sumX += fieldX * w;
                sumZ += fieldZ * w;
                minX = Math.min(minX, fieldX - cell * 0.5);
                maxX = Math.max(maxX, fieldX + cell * 0.5);
                minZ = Math.min(minZ, fieldZ - cell * 0.5);
                maxZ = Math.max(maxZ, fieldZ + cell * 0.5);

                this._pushClusterNeighbor(ix - 1, iz, grid, weights, visited, queue);
                this._pushClusterNeighbor(ix + 1, iz, grid, weights, visited, queue);
                this._pushClusterNeighbor(ix, iz - 1, grid, weights, visited, queue);
                this._pushClusterNeighbor(ix, iz + 1, grid, weights, visited, queue);
            }

            if (cells < this.config.cluster_min_cells || sumW <= 0) continue;
            const centerX = sumX / sumW;
            const centerZ = sumZ / sumW;
            const sample = sampleCloudField2D(centerX, centerZ, this.config);
            clusters.push({
                center_x: centerX,
                center_z: centerZ,
                min_x: minX,
                max_x: maxX,
                min_z: minZ,
                max_z: maxZ,
                weight: sumW / cells,
                variation: sample.variation,
                cells,
            });
        }

        clusters.sort((a, b) => (b.weight * b.cells) - (a.weight * a.cells));
        return clusters.slice(0, Math.max(1, Math.floor(this.config.cluster_max_count)));
    }

    private _pushClusterNeighbor(
        ix: number,
        iz: number,
        grid: number,
        weights: Float32Array,
        visited: Uint8Array,
        queue: number[],
    ) {
        if (ix < 0 || iz < 0 || ix >= grid || iz >= grid) return;
        const idx = iz * grid + ix;
        if (visited[idx] || weights[idx] <= 0) return;
        visited[idx] = 1;
        queue.push(idx);
    }

    private _sampleMapDensity(mapState: CloudFieldMapState, fieldX: number, fieldZ: number) {
        const sourceMinX = mapState.center_field.x - mapState.size * 0.5;
        const sourceMinZ = mapState.center_field.y - mapState.size * 0.5;
        const u = clamp01((fieldX - sourceMinX) / Math.max(0.0001, mapState.size));
        const v = clamp01((fieldZ - sourceMinZ) / Math.max(0.0001, mapState.size));
        const ix = Math.min(mapState.width - 1, Math.max(0, Math.round(u * (mapState.width - 1))));
        const iz = Math.min(mapState.width - 1, Math.max(0, Math.round(v * (mapState.width - 1))));
        return (mapState.data[(iz * mapState.width + ix) * 4 + 1] ?? 0) / 255;
    }

    private _appendClusterGeometry(
        cluster: CloudCluster,
        clusterIndex: number,
        positions: number[],
        colors: number[],
        indices: number[],
    ) {
        const segments = Math.max(4, Math.floor(this.config.cluster_segments));
        const rings = Math.max(3, Math.floor(segments * 0.5));
        const row = segments + 1;
        const baseIndex = positions.length / 3;
        const extentX = Math.max(this.config.radius_min, (cluster.max_x - cluster.min_x) * 0.5);
        const extentZ = Math.max(this.config.radius_min, (cluster.max_z - cluster.min_z) * 0.5);
        const radiusX = Math.max(this.config.radius_min, extentX * this.config.cluster_padding + this.config.radius_max * 0.18);
        const radiusZ = Math.max(this.config.radius_min, extentZ * this.config.cluster_padding + this.config.radius_max * 0.18);
        const radiusY = Math.max(
            this.config.radius_min * 0.4,
            Math.max(radiusX, radiusZ) * this.config.vertical_scale * this.config.cluster_vertical_scale * (0.55 + cluster.weight),
        );
        const centerY = this.config.altitude
            + this.worldField.sampleHeightField(cluster.center_x, cluster.center_z) * this.config.surface_follow
            + (cluster.variation - 0.5) * this.config.height;

        this._writeCloudColor(cluster.weight);
        const baseR = this._tmpColor.r;
        const baseG = this._tmpColor.g;
        const baseB = this._tmpColor.b;

        for (let ring = 0; ring <= rings; ring++) {
            const v = ring / rings;
            const phi = -Math.PI * 0.5 + v * Math.PI;
            const cosPhi = Math.cos(phi);
            const ny = Math.sin(phi);
            for (let seg = 0; seg <= segments; seg++) {
                const u = seg / segments;
                const angle = u * PI2;
                const nx = Math.cos(angle) * cosPhi;
                const nz = Math.sin(angle) * cosPhi;
                const density = sampleCloudField2D(
                    cluster.center_x + nx * radiusX * 0.55,
                    cluster.center_z + nz * radiusZ * 0.55,
                    this.config,
                ).density;
                const jitter = hash01(clusterIndex * 31 + seg, ring, this.config.seed + 211) - 0.5;
                const wobble = 0.82 + density * 0.26 + jitter * 0.16;
                positions.push(
                    cluster.center_x + nx * radiusX * wobble,
                    centerY + ny * radiusY * (0.9 + density * 0.15),
                    cluster.center_z + nz * radiusZ * wobble,
                );
                const light = 0.82 + Math.max(0, ny) * 0.18 + density * 0.08;
                colors.push(
                    Math.min(1, baseR * light),
                    Math.min(1, baseG * light),
                    Math.min(1, baseB * light),
                );
            }
        }

        for (let ring = 0; ring < rings; ring++) {
            for (let seg = 0; seg < segments; seg++) {
                const a = baseIndex + ring * row + seg;
                const b = baseIndex + (ring + 1) * row + seg;
                const c = baseIndex + (ring + 1) * row + seg + 1;
                const d = baseIndex + ring * row + seg + 1;
                indices.push(a, b, d);
                indices.push(b, c, d);
            }
        }
    }

    private _writeCloudColor(density: number) {
        this._colorLow.set(this.config.color_low);
        this._colorMid.set(this.config.color_mid);
        this._colorHigh.set(this.config.color_high);
        if (density < 0.5) {
            this._tmpColor.copy(this._colorLow).lerp(this._colorMid, density * 2);
        } else {
            this._tmpColor.copy(this._colorMid).lerp(this._colorHigh, (density - 0.5) * 2);
        }
    }

    private _ensureClusterMesh() {
        if (this._clusterMesh && this._clusterMaterial) return;
        this._clusterGeometry = new BufferGeometry();
        this._clusterMaterial = new MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: this.config.opacity,
            depthWrite: false,
            side: DoubleSide,
            vertexColors: true,
            wireframe: this.config.cluster_wireframe,
        });
        this._clusterMesh = new Mesh(this._clusterGeometry, this._clusterMaterial);
        this._clusterMesh.name = "CloudFieldClusterMesh";
        this._clusterMesh.frustumCulled = false;
        this._clusterMesh.renderOrder = -118;
        this.add(this._clusterMesh);
        this._clusterStateKey = "";
    }

    private _computeMeshCapacity(
        chunkWindow: number,
        outerResolution: number,
        centerChunkWindow: number,
        centerResolution: number,
        lobesPerCell: number,
    ) {
        const chunkRadius = Math.floor(chunkWindow * 0.5);
        const centerRadius = Math.floor(centerChunkWindow * 0.5);
        let cells = 0;
        for (let chunkZ = -chunkRadius; chunkZ <= chunkRadius; chunkZ++) {
            for (let chunkX = -chunkRadius; chunkX <= chunkRadius; chunkX++) {
                const isCenterChunk = Math.abs(chunkX) <= centerRadius && Math.abs(chunkZ) <= centerRadius;
                const resolution = isCenterChunk ? centerResolution : outerResolution;
                cells += resolution * resolution;
            }
        }
        return Math.max(1, cells * lobesPerCell);
    }

    private _recreateMesh(capacity: number) {
        this._disposeMesh();
        this._meshCapacity = Math.max(1, capacity);
        this._geometry = new SphereGeometry(1, 16, 10);
        this._material = new MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: this.config.opacity,
            depthWrite: false,
            wireframe: this.config.wireframe,
        });
        this._mesh = new InstancedMesh(this._geometry, this._material, this._meshCapacity);
        this._mesh.name = "CloudFieldBlobs";
        this._mesh.frustumCulled = false;
        this._mesh.renderOrder = -120;
        this.add(this._mesh);
        this._meshStateKey = "";
    }

    private _disposeMesh() {
        if (this._mesh) {
            this.remove(this._mesh);
            this._mesh.dispose();
        }
        this._geometry?.dispose();
        this._material?.dispose();
        this._mesh = null;
        this._geometry = null;
        this._material = null;
        this._meshCapacity = 0;
        this._meshStateKey = "";
    }

    private _disposeClusterMesh() {
        if (this._clusterMesh) {
            this.remove(this._clusterMesh);
        }
        this._clusterGeometry?.dispose();
        this._clusterMaterial?.dispose();
        this._clusterMesh = null;
        this._clusterGeometry = null;
        this._clusterMaterial = null;
        this._clusterStateKey = "";
    }

    private _updatePreview(
        delta: number,
        heroWorldPos: Vector3 | null | undefined,
        source: Uint8Array,
        width: number,
        sourceSize: number,
        viewSize: number,
        centerField: Vector2,
        stateKey: string,
    ) {
        const enabled = this.config.enabled && this.config.preview_enabled;
        this._syncPreviewVisibility(enabled);
        if (!enabled || !this._previewCanvas || !this._previewCtx) return;

        if (this._previewCanvas.width !== width || this._previewCanvas.height !== width) {
            this._previewCanvas.width = width;
            this._previewCanvas.height = width;
            this._previewImage = null;
        }
        const previewSize = Math.max(1, Math.floor(this.config.preview_size));
        this._previewCanvas.style.width = `${previewSize}px`;
        this._previewCanvas.style.height = `${previewSize}px`;

        const heroPos = heroWorldPos ?? this.worldField.origin;
        this.worldField.worldToFieldPosition(heroPos, this._heroField);
        const sourceChanged = this._syncPreviewSource(source, width, stateKey);
        const safeSourceSize = Math.max(0.0001, sourceSize);
        const safeViewSize = Math.min(safeSourceSize, Math.max(0.0001, viewSize));
        const cropSize = Math.max(1, Math.min(width, width * safeViewSize / safeSourceSize));
        const sourceMinX = centerField.x - safeSourceSize * 0.5;
        const sourceMaxZ = centerField.y + safeSourceSize * 0.5;
        const heroSourceX = ((this._heroField.x - sourceMinX) / safeSourceSize) * width;
        const heroSourceY = ((sourceMaxZ - this._heroField.y) / safeSourceSize) * width;
        const cropMax = Math.max(0, width - cropSize);
        const cropX = Math.min(cropMax, Math.max(0, heroSourceX - cropSize * 0.5));
        const cropY = Math.min(cropMax, Math.max(0, heroSourceY - cropSize * 0.5));
        const markerX = width * 0.5;
        const markerY = width * 0.5;

        this._previewDrawCooldown = Math.max(0, this._previewDrawCooldown - Math.max(0, delta));
        const cropMoved =
            Math.abs(cropX - this._lastPreviewCropX) >= 0.5 ||
            Math.abs(cropY - this._lastPreviewCropY) >= 0.5;
        if (!sourceChanged) {
            if (!cropMoved) return;
            if (this._previewDrawCooldown > 0) return;
        }

        this._previewDrawCooldown = 1 / 20;
        this._previewCtx.clearRect(0, 0, width, width);
        if (this._previewSourceCanvas) {
            this._previewCtx.drawImage(
                this._previewSourceCanvas,
                cropX,
                cropY,
                cropSize,
                cropSize,
                0,
                0,
                width,
                width,
            );
        }
        this._drawPreviewMarker(markerX, markerY, width);
        this._lastPreviewMarkerX = markerX;
        this._lastPreviewMarkerY = markerY;
        this._lastPreviewCropX = cropX;
        this._lastPreviewCropY = cropY;
        this._runtime.preview_draws++;
    }

    private _syncPreviewSource(source: Uint8Array, width: number, stateKey: string) {
        const previewKey = `${stateKey}|${width}`;
        if (this._previewSourceCanvas && this._previewSourceCtx && this._previewSourceKey === previewKey) {
            return false;
        }

        if (!this._previewSourceCanvas) {
            this._previewSourceCanvas = document.createElement("canvas");
            this._previewSourceCtx = this._previewSourceCanvas.getContext("2d");
        }
        if (!this._previewSourceCtx || !this._previewSourceCanvas) return false;

        if (this._previewSourceCanvas.width !== width || this._previewSourceCanvas.height !== width) {
            this._previewSourceCanvas.width = width;
            this._previewSourceCanvas.height = width;
            this._previewImage = null;
        }

        if (!this._previewImage || this._previewImage.width !== width) {
            this._previewImage = this._previewSourceCtx.createImageData(width, width);
        }
        const dst = this._previewImage.data;
        for (let iz = 0; iz < width; iz++) {
            for (let ix = 0; ix < width; ix++) {
                const srcStride = (iz * width + ix) * 4;
                const dstStride = ((width - 1 - iz) * width + ix) * 4;
                const terrain = source[srcStride] ?? 0;
                const density = (source[srcStride + 1] ?? 0) / 255;
                const edge = (source[srcStride + 2] ?? 0) / 255;
                const cloudR = 92 + density * 150 + edge * 30;
                const cloudG = 142 + density * 105 + edge * 24;
                const cloudB = 230 + density * 20;
                dst[dstStride] = Math.round(terrain * (1 - density * 0.72) + cloudR * density * 0.72);
                dst[dstStride + 1] = Math.round(terrain * (1 - density * 0.72) + cloudG * density * 0.72);
                dst[dstStride + 2] = Math.round(terrain * (1 - density * 0.72) + cloudB * density * 0.72);
                dst[dstStride + 3] = 255;
            }
        }
        this._previewSourceCtx.putImageData(this._previewImage, 0, 0);
        this._previewSourceKey = previewKey;
        this._runtime.preview_builds++;
        return true;
    }

    private _drawPreviewMarker(x: number, y: number, width: number) {
        if (!this._previewCtx) return;
        const ctx = this._previewCtx;
        const r = Math.max(2, width * 0.025);
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,0.95)";
        ctx.fillStyle = "rgba(255,75,75,0.95)";
        ctx.lineWidth = Math.max(1, width * 0.006);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - r * 2.2, y);
        ctx.lineTo(x + r * 2.2, y);
        ctx.moveTo(x, y - r * 2.2);
        ctx.lineTo(x, y + r * 2.2);
        ctx.stroke();
        ctx.restore();
    }

    private _syncPreviewVisibility(enabled: boolean) {
        if (!this._previewCanvas) return;
        this._previewCanvas.style.display = enabled ? "block" : "none";
    }

    private _normalizeConfigInPlace() {
        Object.assign(this.config, normalizeCloudFieldConfig(this.config));
    }
}
