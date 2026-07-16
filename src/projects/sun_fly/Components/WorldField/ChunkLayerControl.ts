import type { FolderApi } from "tweakpane";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigResetButton,
    addCustomBezierControl,
    addLabeledSectionBlade,
    type ConfigDescriptionItem,
    type DebugLegendItem,
    type MonitorListItem,
} from "../../../../base/tweakpane/TweakpaneTools";
import {
    addChunkWindowBandGui,
    type ChunkWindowBandDefinition,
    type ChunkWindowDimensions,
} from "./ChunkWindowGui";

export type ChunkLayerId = "morph" | "grass" | "objects" | "trees" | "wind" | "islands";

export type ChunkLayerField = {
    id: string;
    label: string;
    model: Record<string, any>;
    key: string;
    kind?: "number" | "boolean" | "select";
    min?: number;
    max?: number;
    step?: number;
    options?: Record<string, string | number | boolean>;
    disabled?: () => boolean;
    onChange: (event?: { last?: boolean }) => void;
    quick?: boolean;
};

export type ChunkLayerSection = {
    id: string;
    title: string;
    fields: readonly ChunkLayerField[];
    curves?: readonly ChunkLayerCurveField[];
    advanced?: boolean;
    foldable?: boolean;
};

export type ChunkLayerCurveField = {
    id: string;
    model: Record<string, any>;
    curveKey: string;
    presetKey: string;
    labelPreset: string;
    labelCurve: string;
    onChange: () => void;
};

export type ChunkLayerDebug = {
    model: Record<string, any>;
    key: string;
    tooltip: string;
    legend?: readonly DebugLegendItem[];
    onChange: (enabled: boolean) => void;
    heightOffset?: ChunkLayerField;
};

export type ChunkLayerReset = {
    target: Record<string, any>;
    getDefaults: () => Record<string, any>;
    onReset: () => void;
    tooltip: string;
};

export type ChunkLayerDefinition = {
    id: ChunkLayerId;
    title: string;
    tabTitle: string;
    accent: string;
    distributionSource: string;
    enabled: ChunkLayerField;
    info: ConfigDescriptionItem[];
    monitors?: {
        model: Record<string, any>;
        items: MonitorListItem[];
    };
    debug: ChunkLayerDebug;
    reset: ChunkLayerReset;
    bands: readonly ChunkWindowBandDefinition[];
    advancedBands?: readonly ChunkWindowBandDefinition[];
    sections?: readonly ChunkLayerSection[];
};

export type ChunkLayerSnapshot = {
    id: ChunkLayerId;
    title: string;
    distributionSource: string;
    enabled: boolean;
    debug: boolean;
    windows: Record<string, number>;
    dimensions?: Record<string, ChunkWindowDimensions>;
    windowBands?: Record<string, {
        min: number;
        max: number;
        step: number;
        dimensions: ChunkWindowDimensions;
    }>;
    values: Record<string, string | number | boolean>;
    quickFields: Array<{
        id: string;
        label: string;
        value: string | number | boolean;
        kind: "number" | "boolean" | "select";
        min?: number;
        max?: number;
        step?: number;
        options?: Record<string, string | number | boolean>;
        disabled: boolean;
    }>;
};

/**
 * Общий UI/runtime-контракт chunk-aware слоя. Владелец сохраняет настоящий
 * config и callbacks, а этот объект только строит одинаковые проекции и
 * предоставляет компактные actions для Quick Panel.
 */
export class ChunkLayerControl {
    readonly definition: ChunkLayerDefinition;
    private readonly _refreshers = new Set<() => void>();

    constructor(definition: ChunkLayerDefinition) {
        this.definition = definition;
    }

    mount(folder: FolderApi) {
        const definition = this.definition;
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: definition.info,
            model: definition.monitors?.model,
            monitors: definition.monitors?.items,
        });
        addConfigDebugToggle({
            folder,
            model: definition.debug.model,
            key: definition.debug.key,
            title: "D",
            tooltip: definition.debug.tooltip,
            legend: definition.debug.legend,
            onChange: (enabled) => {
                definition.debug.onChange(enabled);
                this.refresh();
            },
        });
        addConfigResetButton({
            folder,
            target: definition.reset.target,
            getDefaults: definition.reset.getDefaults,
            onReset: () => {
                definition.reset.onReset();
                this.refresh();
            },
            tooltip: definition.reset.tooltip,
        });

        addLabeledSectionBlade({ folder, title: "Layer Status (Статус слоя)", accent: definition.accent });
        this._addField(folder, definition.enabled);
        folder.addMonitor({ source: definition.distributionSource }, "source", {
            label: "Distribution Source (Источник)",
            readonly: true,
        });

        if (definition.debug.heightOffset) {
            addLabeledSectionBlade({
                folder,
                title: "Debug Display (Отладочное отображение)",
                accent: definition.accent,
            });
            this._addField(folder, definition.debug.heightOffset);
        }

        if (definition.bands.length > 0) {
            addLabeledSectionBlade({ folder, title: "Window Bands (Зоны окна)", accent: definition.accent });
            const bands = addChunkWindowBandGui(folder, this._resolveBandDimensions(definition.bands));
            this._refreshers.add(bands.refresh);
        }

        definition.sections?.filter((section) => !section.advanced).forEach((section) => {
            this._addSection(folder, section, definition.accent);
        });

        const advancedSections = definition.sections?.filter((section) => section.advanced) ?? [];
        if ((definition.advancedBands?.length ?? 0) > 0 || advancedSections.length > 0) {
            const advanced = folder.addFolder({ title: "Advanced (Дополнительно)", expanded: false });
            if ((definition.advancedBands?.length ?? 0) > 0) {
                addLabeledSectionBlade({ folder: advanced, title: "Preload Window (Предзагрузка)", accent: definition.accent });
                const bands = addChunkWindowBandGui(advanced, this._resolveBandDimensions(definition.advancedBands!));
                this._refreshers.add(bands.refresh);
            }
            advancedSections.forEach((section) => this._addSection(advanced, section, definition.accent));
        }

        this.refresh();
        return folder;
    }

    snapshot(): ChunkLayerSnapshot {
        const definition = this.definition;
        const windows: Record<string, number> = {};
        const dimensions: Record<string, ChunkWindowDimensions> = {};
        const windowBands: NonNullable<ChunkLayerSnapshot["windowBands"]> = {};
        [...definition.bands, ...(definition.advancedBands ?? [])].forEach((band) => {
            windows[band.band] = band.getOuterWindow();
            dimensions[band.band] = this._getBandDimensions(band);
            windowBands[band.band] = {
                min: band.min,
                max: band.max,
                step: band.step ?? 2,
                dimensions: this._getBandDimensions(band),
            };
        });
        const values: Record<string, string | number | boolean> = {};
        const quickFields: ChunkLayerSnapshot["quickFields"] = [];
        definition.sections?.forEach((section) => section.fields.forEach((field) => {
            const value = field.model[field.key];
            if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
                values[field.id] = value;
                if (field.quick) {
                    quickFields.push({
                        id: field.id,
                        label: field.label,
                        value,
                        kind: field.kind ?? (typeof value === "boolean" ? "boolean" : "number"),
                        min: field.min,
                        max: field.max,
                        step: field.step,
                        options: field.options,
                        disabled: field.disabled?.() === true,
                    });
                }
            }
        }));
        return {
            id: definition.id,
            title: definition.title,
            distributionSource: definition.distributionSource,
            enabled: definition.enabled.model[definition.enabled.key] === true,
            debug: definition.debug.model[definition.debug.key] === true,
            windows,
            dimensions,
            windowBands,
            values,
            quickFields,
        };
    }

    setEnabled(enabled: boolean) {
        const field = this.definition.enabled;
        field.model[field.key] = enabled;
        field.onChange({ last: true });
        this.refresh();
    }

    setDebug(enabled: boolean) {
        const debug = this.definition.debug;
        debug.model[debug.key] = enabled;
        debug.onChange(enabled);
        this.refresh();
    }

    setWindow(bandId: string, outerWindow: number, commit = true) {
        const band = [...this.definition.bands, ...(this.definition.advancedBands ?? [])]
            .find((item) => item.band === bandId);
        if (!band) return false;
        band.setOuterWindow(outerWindow);
        band.onChange({ last: commit });
        if (commit) this.refresh();
        return true;
    }

    setValue(fieldId: string, value: string | number | boolean, commit = true) {
        let target: ChunkLayerField | null = null;
        this.definition.sections?.some((section) => {
            target = section.fields.find((field) => field.id === fieldId) ?? null;
            return target != null;
        });
        if (!target) return false;
        if (target.disabled?.() === true) return false;
        target.model[target.key] = value;
        target.onChange({ last: commit });
        if (commit) this.refresh();
        return true;
    }

    refresh() {
        this._refreshers.forEach((refresh) => refresh());
    }

    private _getBandDimensions(band: ChunkWindowBandDefinition): ChunkWindowDimensions {
        if (band.dimensions != null) return band.dimensions;
        if (this.definition.id === "islands") return 3;
        if (this.definition.id === "wind" && band.band !== "active") return 3;
        return 2;
    }

    private _resolveBandDimensions(
        bands: readonly ChunkWindowBandDefinition[],
    ): readonly ChunkWindowBandDefinition[] {
        return bands.map((band) => band.dimensions == null
            ? { ...band, dimensions: this._getBandDimensions(band) }
            : band);
    }

    private _addSection(folder: FolderApi, section: ChunkLayerSection, accent: string) {
        const host = section.foldable || section.fields.length + (section.curves?.length ?? 0) >= 4
            ? folder.addFolder({ title: section.title, expanded: false })
            : folder;
        if (host === folder) addLabeledSectionBlade({ folder, title: section.title, accent });
        section.fields.forEach((field) => this._addField(host, field));
        section.curves?.forEach((field) => {
            const control = addCustomBezierControl({
                folder: host,
                model: field.model,
                curveKey: field.curveKey,
                presetKey: field.presetKey,
                labelPreset: field.labelPreset,
                labelCurve: field.labelCurve,
                onChange: () => {
                    field.onChange();
                    this.refresh();
                },
            });
            this._refreshers.add(() => control.sync());
        });
    }

    private _addField(folder: FolderApi, field: ChunkLayerField) {
        const params: Record<string, any> = { label: field.label };
        if (field.kind === "select" && field.options) params.options = field.options;
        if (field.min != null) params.min = field.min;
        if (field.max != null) params.max = field.max;
        if (field.step != null) params.step = field.step;
        const binding = folder.addInput(field.model, field.key, params).on("change", (event) => {
            field.onChange(event);
            this.refresh();
        });
        const refresh = () => {
            binding.disabled = field.disabled?.() === true;
            binding.refresh?.();
        };
        this._refreshers.add(refresh);
        return binding;
    }
}
