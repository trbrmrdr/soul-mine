import {
    AnimationMixer,
    Box3,
    Box3Helper,
    CanvasTexture,
    Color,
    GridHelper,
    Group,
    Mesh,
    Object3D,
    Sprite,
    SpriteMaterial,
    Vector3,
} from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils";
import { GLTF } from "three/examples/jsm/loaders/GLTFLoader";

import { MorphMesh } from "../MorphMesh/MorphMesh";
import { WorldField } from "../WorldField/WorldField";
import TreeObject from "../Three/Three";
import { TreeAssetRegistry, type TreeAssetProviderId } from "./TreeAssetRegistry";
import { TreeSpeciesCalibration, WorldVisualLabConfig } from "./WorldVisualLabConfig";
import {
    getTreeSpeciesCatalogItem,
    getTreeSpeciesIndex,
    TREE_SPECIES_CATALOG,
} from "./TreeSpeciesCatalog";

type CalibrationInstance = {
    root: Group;
    mixer: AnimationMixer | null;
    helpers: Box3Helper[];
    label: Sprite | null;
};

const REFERENCE_COLOR = new Color("#4ab4d8");
const SELECTED_REFERENCE_COLOR = new Color("#ffd36a");
const MODEL_COLOR = new Color("#a7f36d");
const UNCALIBRATED_MODEL_COLOR = new Color("#ff73c8");

export class TreeCalibrationLab extends Group {
    readonly worldField: WorldField;
    private readonly _treesConfig: WorldVisualLabConfig["trees"];
    private readonly _assets: TreeAssetRegistry;
    private readonly _instances: CalibrationInstance[] = [];
    private readonly _pending = new Set<string>();
    private readonly _anchorWorld = new Vector3();
    private _layoutKey = "";
    private _grid: GridHelper | null = null;
    private _status = "disabled";
    private _loadedCount = 0;

    constructor(
        worldField: WorldField,
        treesConfig: WorldVisualLabConfig["trees"],
        assets: TreeAssetRegistry,
    ) {
        super();
        this.name = "tree_calibration_lab";
        this.worldField = worldField;
        this._treesConfig = treesConfig;
        this._assets = assets;
        this.visible = false;
    }

    get status() {
        return this._status;
    }

    get loadedCount() {
        return this._loadedCount;
    }

    markDirty() {
        this._layoutKey = "";
    }

    releaseProvider(_provider: TreeAssetProviderId) {
        this._clearPreview();
        this._pending.clear();
        this.markDirty();
    }

    update(delta: number, morphMesh: MorphMesh, heroPos: Vector3 | null) {
        const config = this._treesConfig.calibration;
        this.visible = config.enabled;
        if (!config.enabled) {
            if (this._instances.length || this._grid) this._clearPreview();
            this._status = "disabled";
            return;
        }

        const ids = this._getVisibleSpeciesIds();
        const key = this._getLayoutKey(ids);
        if (this._layoutKey !== key) {
            this._rebuild(ids);
            this._layoutKey = key;
        }

        const metersPerUnit = Math.max(0.001, config.meters_per_world_unit);
        const anchor = config.anchor === "hero" && heroPos
            ? this._anchorWorld.copy(heroPos)
            : this._anchorWorld.copy(morphMesh.position);
        anchor.x += config.offset_x_m / metersPerUnit;
        anchor.z += config.offset_z_m / metersPerUnit;
        anchor.y = this.worldField.sampleHeightWorld(anchor) + config.offset_y_m / metersPerUnit;
        this.position.copy(anchor);

        const animationDelta = config.animation ? delta * config.animation_speed : 0;
        this._instances.forEach((instance) => instance.mixer?.update(animationDelta));
    }

    dispose() {
        this._clearPreview();
        this.removeFromParent();
    }

    private _getVisibleSpeciesIds() {
        const config = this._treesConfig.calibration;
        const selected = getTreeSpeciesCatalogItem(config.selected_species).id;
        if (config.layout === "all_grid") {
            return TREE_SPECIES_CATALOG
                .filter((item) => this._treesConfig.species[item.id]?.enabled !== false)
                .map((item) => item.id);
        }
        if (config.layout === "calibrated_grid") {
            const calibrated = TREE_SPECIES_CATALOG
                .filter((item) => this._treesConfig.species[item.id]?.enabled !== false)
                .filter((item) => this._treesConfig.species[item.id]?.calibrated)
                .map((item) => item.id);
            return calibrated.includes(selected) ? calibrated : [selected, ...calibrated];
        }

        const count = Math.max(0, Math.min(2, Math.floor(config.neighbor_count)));
        const selectedIndex = getTreeSpeciesIndex(selected);
        const ids: string[] = [];
        for (let offset = -count; offset <= count; offset++) {
            const index = (selectedIndex + offset + TREE_SPECIES_CATALOG.length) % TREE_SPECIES_CATALOG.length;
            const id = TREE_SPECIES_CATALOG[index].id;
            // A disabled species must remain editable when it is explicitly
            // selected; `enabled` only removes it from automatic comparisons.
            if (id === selected || this._treesConfig.species[id]?.enabled !== false) ids.push(id);
        }
        return ids.length ? ids : [selected];
    }

    private _getLayoutKey(ids: string[]) {
        const config = this._treesConfig.calibration;
        const speciesKey = ids.map((id) => {
            const value = this._treesConfig.species[id];
            return [
                id,
                value?.enabled ? 1 : 0,
                value?.calibrated ? 1 : 0,
                value?.target_height_m,
                value?.individual_scale,
                value?.root_offset_m,
            ].join(":");
        }).join("|");
        return [
            config.layout,
            config.selected_species,
            config.neighbor_count,
            config.meters_per_world_unit,
            config.reference_width_m,
            config.reference_height_m,
            config.reference_depth_m,
            config.cell_gap_m,
            config.columns,
            config.show_grid ? 1 : 0,
            config.show_reference_bounds ? 1 : 0,
            config.show_model_bounds ? 1 : 0,
            config.show_labels ? 1 : 0,
            config.animation ? 1 : 0,
            speciesKey,
        ].join(";");
    }

    private _rebuild(ids: string[]) {
        this._clearPreview();
        if (!ids.length) {
            this._status = "no species";
            return;
        }

        const config = this._treesConfig.calibration;
        const metersPerUnit = Math.max(0.001, config.meters_per_world_unit);
        const referenceWidth = config.reference_width_m / metersPerUnit;
        const referenceHeight = config.reference_height_m / metersPerUnit;
        const referenceDepth = config.reference_depth_m / metersPerUnit;
        const gap = config.cell_gap_m / metersPerUnit;
        const columns = config.layout === "selected_neighbors"
            ? Math.max(1, ids.length)
            : Math.max(1, Math.min(config.columns, ids.length));
        const rows = Math.max(1, Math.ceil(ids.length / columns));
        const cellWidth = referenceWidth + gap;
        const cellDepth = referenceDepth + gap;

        if (config.show_grid) {
            const gridSize = Math.max(columns * cellWidth, rows * cellDepth);
            const divisions = Math.max(2, Math.max(columns, rows) * 2);
            this._grid = new GridHelper(gridSize, divisions, 0x3c7692, 0x244657);
            this._grid.name = "tree_calibration_grid";
            this.add(this._grid);
        }

        let loaded = 0;
        const missing: string[] = [];
        ids.forEach((id, index) => {
            const gltf = this._assets.getModel(id)?.gltf;
            const column = index % columns;
            const row = Math.floor(index / columns);
            const x = (column - (columns - 1) * 0.5) * cellWidth;
            const z = (row - (rows - 1) * 0.5) * cellDepth;
            if (!gltf) {
                missing.push(id);
                this._createPlaceholderCell(id, x, z, referenceWidth, referenceHeight, referenceDepth, metersPerUnit);
                return;
            }
            this._createCell(id, gltf, x, z, referenceWidth, referenceHeight, referenceDepth, metersPerUnit);
            loaded++;
        });

        // These models are large. Load the selected species first and then only
        // one comparison model at a time instead of spiking memory/network with
        // three-to-ten simultaneous GLTF+texture decodes.
        const selectedMissing = missing.includes(config.selected_species);
        const nextMissing = selectedMissing ? config.selected_species : missing[0];
        if (nextMissing && this._assets.isProviderEnabled(nextMissing)) {
            this._requestModel(nextMissing);
        }

        this._loadedCount = loaded;
        const providerOff = missing.some(id => !this._assets.isProviderEnabled(id));
        this._status = loaded === ids.length
            ? `${loaded}/${ids.length} ready`
            : providerOff ? `${loaded}/${ids.length} · provider off` : `${loaded}/${ids.length} loading`;
    }

    private _createPlaceholderCell(
        id: string,
        x: number,
        z: number,
        referenceWidth: number,
        referenceHeight: number,
        referenceDepth: number,
        metersPerUnit: number,
    ) {
        const selected = id === this._treesConfig.calibration.selected_species;
        const cell = new Group();
        cell.name = `tree_calibration_cell_loading_${id}`;
        cell.position.set(x, 0, z);
        this.add(cell);

        const helpers: Box3Helper[] = [];
        if (this._treesConfig.calibration.show_reference_bounds) {
            const box = new Box3(
                new Vector3(-referenceWidth * 0.5, 0, -referenceDepth * 0.5),
                new Vector3(referenceWidth * 0.5, referenceHeight, referenceDepth * 0.5),
            );
            const helper = new Box3Helper(box, selected ? SELECTED_REFERENCE_COLOR : REFERENCE_COLOR);
            helper.name = `tree_calibration_reference_loading_${id}`;
            cell.add(helper);
            helpers.push(helper);
        }

        const catalog = getTreeSpeciesCatalogItem(id);
        const label = this._treesConfig.calibration.show_labels
            ? this._createLabel(
                `${selected ? "▶ " : ""}${catalog.label}  · loading`,
                referenceWidth,
                referenceHeight + 1.25 / metersPerUnit,
            )
            : null;
        if (label) cell.add(label);
        this._instances.push({ root: cell, mixer: null, helpers, label });
    }

    private _requestModel(id: string) {
        if (this._pending.has(id)) return;
        this._pending.add(id);
        this._assets.requestSpecies(id)
            .catch((error) => console.warn(`[TreeCalibrationLab] tree asset failed: ${id}`, error))
            .finally(() => {
                this._pending.delete(id);
                this.markDirty();
            });
    }

    private _createCell(
        id: string,
        gltf: GLTF,
        x: number,
        z: number,
        referenceWidth: number,
        referenceHeight: number,
        referenceDepth: number,
        metersPerUnit: number,
    ) {
        const config = this._treesConfig.calibration;
        const preset = this._treesConfig.species[id];
        const selected = id === config.selected_species;
        const cell = new Group();
        cell.name = `tree_calibration_cell_${id}`;
        cell.position.set(x, 0, z);
        this.add(cell);

        const visual = cloneSkeleton(gltf.scene) as Group;
        visual.name = `tree_calibration_model_${id}`;
        visual.traverse((object) => {
            TreeObject.CheckObject(id, object);
            const mesh = object as Mesh;
            if (mesh.isMesh) {
                mesh.castShadow = true;
                mesh.receiveShadow = true;
            }
        });

        const nativeBounds = new Box3().setFromObject(visual);
        const nativeCenter = nativeBounds.getCenter(new Vector3());
        const catalog = getTreeSpeciesCatalogItem(id);
        const nativeHeight = Math.max(0.0001, catalog.nativeHeight || nativeBounds.max.y - nativeBounds.min.y);
        const scale = this.getSpeciesWorldScale(id, preset, metersPerUnit, nativeHeight);
        visual.scale.setScalar(scale);
        visual.position.set(
            -nativeCenter.x * scale,
            -nativeBounds.min.y * scale + preset.root_offset_m / metersPerUnit,
            -nativeCenter.z * scale,
        );
        cell.add(visual);

        const helpers: Box3Helper[] = [];
        if (config.show_reference_bounds) {
            const referenceBox = new Box3(
                new Vector3(-referenceWidth * 0.5, 0, -referenceDepth * 0.5),
                new Vector3(referenceWidth * 0.5, referenceHeight, referenceDepth * 0.5),
            );
            const helper = new Box3Helper(referenceBox, selected ? SELECTED_REFERENCE_COLOR : REFERENCE_COLOR);
            helper.name = `tree_calibration_reference_${id}`;
            cell.add(helper);
            helpers.push(helper);
        }
        if (config.show_model_bounds) {
            // Keep the helper box in cell-local coordinates. setFromObject() here
            // would include the cell's world offset and then apply it a second time
            // when the helper is parented to the same cell.
            const modelBox = new Box3(
                nativeBounds.min.clone().multiplyScalar(scale).add(visual.position),
                nativeBounds.max.clone().multiplyScalar(scale).add(visual.position),
            );
            const color = preset.calibrated ? MODEL_COLOR : UNCALIBRATED_MODEL_COLOR;
            const helper = new Box3Helper(modelBox, color);
            helper.name = `tree_calibration_actual_bounds_${id}`;
            cell.add(helper);
            helpers.push(helper);
        }

        const label = config.show_labels
            ? this._createLabel(
                `${selected ? "▶ " : ""}${catalog.label}${preset.calibrated ? "  ✓" : ""}`,
                referenceWidth,
                referenceHeight + 1.25 / metersPerUnit,
            )
            : null;
        if (label) cell.add(label);

        let mixer: AnimationMixer | null = null;
        if (config.animation && gltf.animations.length) {
            mixer = new AnimationMixer(visual);
            const action = mixer.clipAction(gltf.animations[0], visual);
            action.play();
        }

        this._instances.push({ root: cell, mixer, helpers, label });
    }

    private getSpeciesWorldScale(
        _id: string,
        preset: TreeSpeciesCalibration,
        metersPerUnit: number,
        nativeHeight: number,
    ) {
        const targetHeightWorld = preset.target_height_m / metersPerUnit;
        return targetHeightWorld / nativeHeight * preset.individual_scale;
    }

    private _createLabel(text: string, referenceWidth: number, y: number) {
        if (typeof document === "undefined") return null;
        const canvas = document.createElement("canvas");
        canvas.width = 1024;
        canvas.height = 128;
        const context = canvas.getContext("2d");
        if (!context) return null;
        context.fillStyle = "rgba(4, 12, 18, 0.82)";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.strokeStyle = "rgba(138, 221, 255, 0.92)";
        context.lineWidth = 5;
        context.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
        context.fillStyle = "#effbff";
        context.font = "600 42px system-ui, sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(text, canvas.width * 0.5, canvas.height * 0.5, canvas.width - 40);

        const texture = new CanvasTexture(canvas);
        texture.needsUpdate = true;
        const material = new SpriteMaterial({ map: texture, transparent: true, depthTest: false });
        const sprite = new Sprite(material);
        sprite.name = "tree_calibration_label";
        sprite.position.set(0, y, 0);
        sprite.scale.set(referenceWidth * 0.72, referenceWidth * 0.09, 1);
        sprite.renderOrder = 50;
        return sprite;
    }

    private _clearPreview() {
        this._instances.splice(0).forEach((instance) => {
            instance.mixer?.stopAllAction();
            instance.helpers.forEach((helper) => {
                helper.removeFromParent();
                helper.dispose?.();
            });
            if (instance.label) {
                const material = instance.label.material as SpriteMaterial;
                material.map?.dispose();
                material.dispose();
            }
            instance.root.removeFromParent();
            instance.root.clear();
        });
        if (this._grid) {
            this._grid.removeFromParent();
            this._grid.geometry.dispose();
            if (Array.isArray(this._grid.material)) {
                this._grid.material.forEach((material) => material.dispose());
            } else {
                this._grid.material.dispose();
            }
            this._grid = null;
        }
        this._loadedCount = 0;
    }
}
