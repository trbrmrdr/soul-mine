import * as THREE from "three";
import type { ButtonApi, FolderApi } from "tweakpane";

import { addConfigDescriptionList, addConfigResetButton } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { HeroModel } from "../../Components/Hero/HeroModel";
import {
    createHeroLabScaleCalibrationDefaults,
    HeroLabScaleCalibrationConfig,
    HeroLabScaleDimension,
    normalizeHeroLabScaleCalibrationConfig,
} from "./HeroLabScaleCalibrationConfig";
import { HERO_LAB_SCALE_CALIBRATION_INFO } from "./HeroLabScaleCalibrationGuiMeta";

export type HeroLabScaleFit = {
    dimension: HeroLabScaleDimension;
    measuredWorldUnits: number;
    measuredMeters: number;
    targetWorldUnits: number;
    factor: number;
    previousMountScale: number;
    nextMountScale: number;
};

/**
 * Runtime-only порт измерения живого актора. Он не владеет config или storage.
 *
 * `getWorldBounds` заполняет переданный переиспользуемый Box3. Для read-only
 * источника Fit недоступен. Записываемый источник передаёт canonical mount scale
 * и callback владельца, который применяет рассчитанный Fit.
 */
export type HeroLabScaleMeasurementSource = {
    label?: string;
    getWorldBounds: (outBounds: THREE.Box3) => boolean;
    getMountScale?: () => number;
    applyFit?: (fit: Readonly<HeroLabScaleFit>) => void;
};

export type HeroLabScaleCalibrationOptions = {
    model: HeroModel;
    config: HeroLabScaleCalibrationConfig;
    referenceParent?: THREE.Object3D | null;
    getMetersPerWorldUnit?: () => number;
    onConfigChange?: () => void;
    onMountScaleApplied?: (fit: HeroLabScaleFit) => void;
};

export type HeroLabScaleCalibrationRuntime = {
    source: string;
    status: string;
    fit_status: string;
    meters_per_unit: number;
    mount_scale: number;
    reference_units: number;
    width_units: number;
    height_units: number;
    depth_units: number;
    width_m: number;
    height_m: number;
    depth_m: number;
    principal_units: number;
    principal_m: number;
    target_units: number;
    fit_factor: number;
    fitted_mount_scale: number;
};

const MIN_MOUNT_SCALE = 0.001;
const MAX_MOUNT_SCALE = 1000000;

function readDimension(size: THREE.Vector3, dimension: HeroLabScaleDimension) {
    if (dimension === "width") return size.x;
    if (dimension === "depth") return size.z;
    return size.y;
}

export function calculateHeroLabScaleFit({
    dimension,
    measuredWorldUnits,
    metersPerUnit,
    targetSizeMeters,
    currentMountScale,
}: {
    dimension: HeroLabScaleDimension;
    measuredWorldUnits: number;
    metersPerUnit: number;
    targetSizeMeters: number;
    currentMountScale: number;
}): HeroLabScaleFit | null {
    const measured = Number(measuredWorldUnits);
    const meters = Number(metersPerUnit);
    const target = Number(targetSizeMeters);
    const currentScale = Number(currentMountScale);
    if (!(measured > 0) || !(meters > 0) || !(target > 0) || !(currentScale > 0)) return null;

    const targetWorldUnits = target / meters;
    const factor = targetWorldUnits / measured;
    const nextMountScale = currentScale * factor;
    if (!Number.isFinite(factor) || !Number.isFinite(nextMountScale)) return null;
    if (nextMountScale < MIN_MOUNT_SCALE || nextMountScale > MAX_MOUNT_SCALE) return null;

    return {
        dimension,
        measuredWorldUnits: measured,
        measuredMeters: measured * meters,
        targetWorldUnits,
        factor,
        previousMountScale: currentScale,
        nextMountScale,
    };
}

/**
 * Lab-only adapter: измеряет production HeroModel и применяет Fit через его
 * существующий mount config/save path. Storage, camera и clipboard остаются у host-а.
 */
export class HeroLabScaleCalibration {
    readonly config: HeroLabScaleCalibrationConfig;
    readonly runtime: HeroLabScaleCalibrationRuntime = {
        source: "Studio HeroModel",
        status: "model unavailable",
        fit_status: "unavailable · bounds unavailable",
        meters_per_unit: 0.1,
        mount_scale: 0,
        reference_units: 0,
        width_units: 0,
        height_units: 0,
        depth_units: 0,
        width_m: 0,
        height_m: 0,
        depth_m: 0,
        principal_units: 0,
        principal_m: 0,
        target_units: 0,
        fit_factor: 0,
        fitted_mount_scale: 0,
    };

    private readonly _model: HeroModel;
    private readonly _getMetersPerWorldUnit?: () => number;
    private readonly _onConfigChange?: () => void;
    private readonly _onMountScaleApplied?: (fit: HeroLabScaleFit) => void;
    private readonly _bounds = new THREE.Box3();
    private readonly _size = new THREE.Vector3();
    private readonly _reference = new HeroLabScaleReference();
    private _folder: FolderApi | null = null;
    private _fitButton: ButtonApi | null = null;
    private _externalMeasurementSource: HeroLabScaleMeasurementSource | null = null;
    private _presentationEnabled = true;

    constructor({
        model,
        config,
        referenceParent = null,
        getMetersPerWorldUnit,
        onConfigChange,
        onMountScaleApplied,
    }: HeroLabScaleCalibrationOptions) {
        this._model = model;
        this.config = normalizeHeroLabScaleCalibrationConfig(config);
        this._getMetersPerWorldUnit = getMetersPerWorldUnit;
        this._onConfigChange = onConfigChange;
        this._onMountScaleApplied = onMountScaleApplied;
        referenceParent?.add(this._reference);
        this.refresh();
    }

    initGUI(parent: FolderApi) {
        if (this._folder) return this._folder;
        const folder = parent.addFolder({ title: "World Scale / Character Size", expanded: true });
        this._folder = folder;

        const changed = () => {
            normalizeHeroLabScaleCalibrationConfig(this.config);
            this.refresh();
            this._onConfigChange?.();
        };
        folder.addInput(this.config, "reference_enabled", { label: "show size reference" }).on("change", changed);
        folder.addInput(this.config, "reference_size_m", {
            label: "reference size, m",
            min: 0.001,
            max: 100,
            step: 0.001,
        }).on("change", changed);
        folder.addInput(this.config, "principal_dimension", {
            label: "principal dimension",
            options: {
                Height: "height",
                Width: "width",
                Depth: "depth",
            },
        }).on("change", changed);
        folder.addInput(this.config, "target_size_m", {
            label: "target size, m",
            min: 0.001,
            max: 1000,
            step: 0.001,
        }).on("change", changed);
        this._fitButton = folder.addButton({ title: "Fit model to target" });
        this._fitButton.on("click", () => this.fitModelToTarget());
        folder.addButton({ title: "Refresh measured bounds" }).on("click", () => this.refresh());

        addConfigDescriptionList({
            folder,
            expanded: false,
            lazyMonitors: true,
            model: this.runtime as unknown as Record<string, any>,
            monitors: [
                { key: "source", label: "measurement source" },
                { key: "status", label: "status" },
                { key: "fit_status", label: "Fit" },
                { key: "meters_per_unit", label: "world meters / unit", format: format6 },
                { key: "mount_scale", label: "mount scale", format: format6 },
                { key: "reference_units", label: "reference, units", format: format4 },
                { key: "width_units", label: "width, units", format: format4 },
                { key: "height_units", label: "height, units", format: format4 },
                { key: "depth_units", label: "depth, units", format: format4 },
                { key: "width_m", label: "width, m", format: format4 },
                { key: "height_m", label: "height, m", format: format4 },
                { key: "depth_m", label: "depth, m", format: format4 },
                { key: "principal_units", label: "principal, units", format: format4 },
                { key: "principal_m", label: "principal, m", format: format4 },
                { key: "target_units", label: "target, units", format: format4 },
                { key: "fit_factor", label: "fit factor", format: format6 },
                { key: "fitted_mount_scale", label: "fitted scale", format: format6 },
            ],
            items: HERO_LAB_SCALE_CALIBRATION_INFO,
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => createHeroLabScaleCalibrationDefaults() as unknown as Record<string, any>,
            tooltip: "Reset World Scale calibration",
            onReset: changed,
        });
        this.refresh();
        return folder;
    }

    /**
     * Переключает измерение на живого runtime-актора. `null` возвращает исходный
     * Studio HeroModel. Это runtime-state, а не новый config лаборатории.
     */
    setExternalMeasurementSource(source: HeroLabScaleMeasurementSource | null) {
        this._externalMeasurementSource = source;
        return this.refresh();
    }

    refresh() {
        this.runtime.source = this._getMeasurementSourceLabel();
        const canonicalMeters = Number(this._getMetersPerWorldUnit?.());
        if (Number.isFinite(canonicalMeters) && canonicalMeters > 0) {
            this.config.meters_per_unit = canonicalMeters;
        }
        normalizeHeroLabScaleCalibrationConfig(this.config);
        this.runtime.meters_per_unit = this.config.meters_per_unit;
        this.runtime.mount_scale = this._readMountScale();
        this.runtime.reference_units = this.config.reference_size_m / this.config.meters_per_unit;
        this.runtime.target_units = this.config.target_size_m / this.config.meters_per_unit;

        if (!this._readWorldBounds()) {
            this._bounds.makeEmpty();
            this._size.set(0, 0, 0);
            this._clearMeasuredRuntime();
            this.runtime.status = "bounds unavailable";
            this._setFitUnavailable("bounds unavailable");
            this._reference.visible = false;
            return false;
        }

        this._bounds.getSize(this._size);
        const meters = this.config.meters_per_unit;
        this.runtime.width_units = this._size.x;
        this.runtime.height_units = this._size.y;
        this.runtime.depth_units = this._size.z;
        this.runtime.width_m = this._size.x * meters;
        this.runtime.height_m = this._size.y * meters;
        this.runtime.depth_m = this._size.z * meters;
        this.runtime.principal_units = readDimension(this._size, this.config.principal_dimension);
        this.runtime.principal_m = this.runtime.principal_units * meters;

        const factor = this.runtime.principal_units > 0
            ? this.runtime.target_units / this.runtime.principal_units
            : 0;
        this.runtime.fit_factor = Number.isFinite(factor) && factor > 0 ? factor : 0;
        const fit = this._calculateFit();
        this.runtime.fitted_mount_scale = fit?.nextMountScale ?? 0;
        this.runtime.status = this.runtime.fit_factor > 0 ? "ready" : "invalid bounds";
        this._syncFitAvailability(fit);
        this._reference.update(this._bounds, this.config);
        if (!this._presentationEnabled) this._reference.visible = false;
        return true;
    }

    setPresentationEnabled(enabled: boolean) {
        this._presentationEnabled = enabled;
        if (!enabled) {
            this._reference.visible = false;
            return;
        }
        this.refresh();
    }

    fitModelToTarget() {
        if (!this.refresh()) return null;
        const fit = this._calculateFit();
        if (!fit || !this._canApplyFit()) return null;

        if (this._externalMeasurementSource) {
            this._externalMeasurementSource.applyFit?.(fit);
        } else {
            this._model.applyMountConfig({ scale: fit.nextMountScale }, true);
        }
        this.refresh();
        this._onMountScaleApplied?.(fit);
        return fit;
    }

    dispose() {
        this._reference.dispose();
        this._externalMeasurementSource = null;
        this._fitButton = null;
        this._folder = null;
    }

    private _readWorldBounds() {
        const source = this._externalMeasurementSource;
        if (source) {
            const available = source.getWorldBounds(this._bounds);
            return available && !this._bounds.isEmpty();
        }
        return this._model.getMountedWorldBounds(this._bounds);
    }

    private _readMountScale() {
        const rawScale = this._externalMeasurementSource
            ? Number(this._externalMeasurementSource.getMountScale?.())
            : Number(this._model.conf.mount.scale);
        return Number.isFinite(rawScale) && rawScale >= MIN_MOUNT_SCALE && rawScale <= MAX_MOUNT_SCALE
            ? rawScale
            : 0;
    }

    private _getMeasurementSourceLabel() {
        if (!this._externalMeasurementSource) return "Studio HeroModel";
        const label = this._externalMeasurementSource.label?.trim();
        return label || "external live bounds";
    }

    private _canApplyFit() {
        return !this._externalMeasurementSource
            || typeof this._externalMeasurementSource.applyFit === "function";
    }

    private _syncFitAvailability(fit: HeroLabScaleFit | null) {
        if (this._externalMeasurementSource && !this._canApplyFit()) {
            this._setFitUnavailable("read-only source");
            return;
        }
        if (!(this.runtime.mount_scale > 0)) {
            this._setFitUnavailable("mount scale unavailable");
            return;
        }
        if (!fit) {
            this._setFitUnavailable("invalid fit");
            return;
        }
        this.runtime.fit_status = "available";
        if (this._fitButton) {
            this._fitButton.title = "Fit model to target";
            this._fitButton.disabled = false;
        }
    }

    private _setFitUnavailable(reason: string) {
        this.runtime.fit_status = `unavailable · ${reason}`;
        if (this._fitButton) {
            this._fitButton.title = `Fit unavailable: ${reason}`;
            this._fitButton.disabled = true;
        }
    }

    private _calculateFit() {
        return calculateHeroLabScaleFit({
            dimension: this.config.principal_dimension,
            measuredWorldUnits: readDimension(this._size, this.config.principal_dimension),
            metersPerUnit: this.config.meters_per_unit,
            targetSizeMeters: this.config.target_size_m,
            currentMountScale: this.runtime.mount_scale,
        });
    }

    private _clearMeasuredRuntime() {
        this.runtime.width_units = 0;
        this.runtime.height_units = 0;
        this.runtime.depth_units = 0;
        this.runtime.width_m = 0;
        this.runtime.height_m = 0;
        this.runtime.depth_m = 0;
        this.runtime.principal_units = 0;
        this.runtime.principal_m = 0;
        this.runtime.fit_factor = 0;
        this.runtime.fitted_mount_scale = 0;
    }
}

class HeroLabScaleReference extends THREE.Group {
    private readonly _bar = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshBasicMaterial({ color: 0xffb24a, depthTest: false, transparent: true, opacity: 0.92 }),
    );
    private readonly _start = new THREE.Mesh(
        new THREE.SphereGeometry(0.5, 12, 8),
        new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }),
    );
    private readonly _end = this._start.clone();
    private readonly _anchorWorld = new THREE.Vector3();

    constructor() {
        super();
        this.name = "hero_lab_scale_reference";
        this.renderOrder = 900;
        this._bar.renderOrder = 900;
        this._start.renderOrder = 900;
        this._end.renderOrder = 900;
        this.add(this._bar, this._start, this._end);
        this.visible = false;
    }

    update(bounds: THREE.Box3, config: HeroLabScaleCalibrationConfig) {
        this.visible = config.reference_enabled && !bounds.isEmpty();
        if (!this.visible) return;

        const length = config.reference_size_m / config.meters_per_unit;
        const thickness = Math.max(length * 0.018, 0.003 / config.meters_per_unit);
        const gap = Math.max(length * 0.12, 0.06 / config.meters_per_unit);
        const center = bounds.getCenter(this._anchorWorld);
        this._bar.scale.set(thickness, thickness, thickness);
        this._start.scale.setScalar(thickness * 1.4);
        this._end.scale.copy(this._start.scale);

        if (config.principal_dimension === "width") {
            this._bar.scale.x = length;
            this._start.position.set(-length * 0.5, 0, 0);
            this._end.position.set(length * 0.5, 0, 0);
            center.y = bounds.min.y - gap;
        } else if (config.principal_dimension === "depth") {
            this._bar.scale.z = length;
            this._start.position.set(0, 0, -length * 0.5);
            this._end.position.set(0, 0, length * 0.5);
            center.x = bounds.min.x - gap;
            center.y = bounds.min.y;
        } else {
            this._bar.scale.y = length;
            this._start.position.set(0, -length * 0.5, 0);
            this._end.position.set(0, length * 0.5, 0);
            center.x = bounds.min.x - gap;
            center.y = bounds.min.y + length * 0.5;
        }

        if (this.parent) this.parent.worldToLocal(center);
        this.position.copy(center);
    }

    dispose() {
        this.removeFromParent();
        this._bar.geometry.dispose();
        (this._bar.material as THREE.Material).dispose();
        this._start.geometry.dispose();
        (this._start.material as THREE.Material).dispose();
    }
}

const format4 = (value: unknown) => Number(value || 0).toFixed(4);
const format6 = (value: unknown) => Number(value || 0).toFixed(6);
