import type { FolderApi } from "tweakpane";

import {
    addConfigEnableBinding,
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigResetButton,
    addCustomBezierControl,
    addLabeledSectionBlade,
    addTweakpaneTextRow,
    type ConfigDescriptionItem,
    type DebugLegendItem,
    type MonitorListItem,
} from "../../../../base/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "../../../../base/tweakpane/TweakpaneSectionTools";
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
    kind?: "number" | "boolean" | "select" | "monitor";
    min?: number;
    max?: number;
    step?: number;
    options?: Record<string, string | number | boolean>;
    disabled?: () => boolean;
    disabledReason?: () => string;
    onChange: (event?: { last?: boolean }) => void;
    quick?: boolean;
};

export type ChunkLayerSection = {
    id: string;
    title: string;
    fields: readonly ChunkLayerField[];
    curves?: readonly ChunkLayerCurveField[];
    info?: readonly ConfigDescriptionItem[];
    monitors?: {
        model: Record<string, any>;
        items: readonly MonitorListItem[];
    };
    reset?: ChunkLayerReset;
    headerEnableFieldId?: string;
    advanced?: boolean;
    foldable?: boolean;
    /** Dynamic owner-owned availability; hidden sections keep their config intact. */
    visible?: () => boolean;
};

export type ChunkLayerMountOptions = {
    includeEnabled?: boolean;
    /** Inline owner drawer reuses the owner's header tools. */
    includeHeaderTools?: boolean;
};

export type ChunkLayerMountedTarget = {
    binding: any;
    mount: FolderApi;
    ancestors: FolderApi[];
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
        disabledReason?: string;
        description?: string;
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
    private readonly _mountedFieldBindings = new Map<string, any>();
    private readonly _mountedTargets = new Map<string, ChunkLayerMountedTarget[]>();

    constructor(definition: ChunkLayerDefinition) {
        this.definition = definition;
    }

    mount(folder: FolderApi, options: ChunkLayerMountOptions = {}) {
        const definition = this.definition;
        // Первая строка inline drawer (правило «Единообразие owner-групп»):
        // дубль D и каналы конкретных отображений слоя; header-инструменты
        // панели при этом остаются у владельца (includeHeaderTools: false).
        if (options.includeHeaderTools === false) {
            this._addInlineDrawerDebugRows(folder);
        }
        if (options.includeHeaderTools !== false) {
            addConfigDescriptionList({
                folder,
                expanded: false,
                items: definition.info,
                model: definition.monitors?.model,
                monitors: definition.monitors?.items,
                lazyMonitors: true,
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
        }

        addLabeledSectionBlade({ folder, title: "Layer Status (Статус слоя)", accent: definition.accent });
        if (options.includeEnabled !== false) {
            const enabledBinding = this._addField(folder, definition.enabled, folder, []);
            const enabledDescription = definition.info.find((item) => (
                item.name === definition.enabled.id || item.name === definition.enabled.key
            ))?.desc;
            addConfigEnableBinding({
                folder,
                model: definition.enabled.model,
                key: definition.enabled.key,
                tooltip: enabledDescription
                    ? `${definition.enabled.label}: ${enabledDescription}`
                    : `Включает production runtime ${definition.title}`,
                sourceBinding: enabledBinding,
                onChange: () => {
                    definition.enabled.onChange({ last: true });
                    this.refresh();
                },
            });
        }
        folder.addMonitor({ source: definition.distributionSource }, "source", {
            label: "Connected Data · read-only (Источник)",
            readonly: true,
        });

        if (definition.debug.heightOffset) {
            addLabeledSectionBlade({
                folder,
                title: "Debug Display (Отладочное отображение)",
                accent: definition.accent,
            });
            this._addField(folder, definition.debug.heightOffset, folder, []);
        }

        if (definition.bands.length > 0) {
            addLabeledSectionBlade({ folder, title: "Window Bands (Зоны окна)", accent: definition.accent });
            const resolvedBands = this._resolveBandDimensions(definition.bands);
            const bands = addChunkWindowBandGui(folder, resolvedBands);
            resolvedBands.forEach((band, index) => {
                const binding = bands.bindings[index];
                if (binding) this._storeMountedTarget(`window:${band.band}`, binding, folder, []);
            });
            this._refreshers.add(bands.refresh);
        }

        definition.sections?.filter((section) => !section.advanced).forEach((section) => {
            this._addSection(folder, section, definition.accent, folder, []);
        });

        const advancedSections = definition.sections?.filter((section) => section.advanced) ?? [];
        if ((definition.advancedBands?.length ?? 0) > 0 || advancedSections.length > 0) {
            const advanced = folder.addFolder({ title: "Advanced (Дополнительно)", expanded: false });
            if ((definition.advancedBands?.length ?? 0) > 0) {
                addLabeledSectionBlade({ folder: advanced, title: "Preload Window (Предзагрузка)", accent: definition.accent });
                const resolvedBands = this._resolveBandDimensions(definition.advancedBands!);
                const bands = addChunkWindowBandGui(advanced, resolvedBands);
                resolvedBands.forEach((band, index) => {
                    const binding = bands.bindings[index];
                    if (binding) this._storeMountedTarget(
                        `window:${band.band}`,
                        binding,
                        folder,
                        [advanced],
                    );
                });
                this._refreshers.add(bands.refresh);
            }
            advancedSections.forEach((section) => this._addSection(
                advanced,
                section,
                definition.accent,
                folder,
                [advanced],
            ));
            const refreshAdvancedVisibility = () => {
                const hasVisibleSection = advancedSections.some((section) => section.visible?.() !== false);
                advanced.hidden = (definition.advancedBands?.length ?? 0) === 0 && !hasVisibleSection;
            };
            this._refreshers.add(refreshAdvancedVisibility);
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
                if (field.quick && field.kind !== "monitor") {
                    const description = section.info?.find(item => (
                        item.name === field.id || item.name === field.key
                    ))?.desc;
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
                        disabledReason: field.disabled?.() === true
                            ? field.disabledReason?.()
                            : undefined,
                        description,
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

    /** Returns the latest real Tweakpane binding for precise Quick navigation. */
    getMountedFieldBinding(fieldId: string, mount?: FolderApi) {
        return this.getMountedFieldTarget(fieldId, mount)?.binding
            ?? this._mountedFieldBindings.get(fieldId)
            ?? null;
    }

    getMountedFieldTarget(fieldId: string, mount?: FolderApi): ChunkLayerMountedTarget | null {
        const targets = this._mountedTargets.get(fieldId) ?? [];
        for (let index = targets.length - 1; index >= 0; index--) {
            const target = targets[index];
            if (!mount || target.mount === mount) return target;
        }
        return null;
    }

    getMountedWindowTarget(band: string, mount?: FolderApi) {
        return this.getMountedFieldTarget(`window:${band}`, mount);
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

    /** Первая строка drawer: дубль `D` слоя и каналы конкретных отображений. */
    private _addInlineDrawerDebugRows(folder: FolderApi) {
        const debug = this.definition.debug;
        const master = {} as Record<string, boolean>;
        Object.defineProperty(master, "trace", {
            enumerable: true,
            get: () => debug.model[debug.key] === true,
            set: (enabled: boolean) => {
                debug.model[debug.key] = enabled === true;
                debug.onChange(enabled === true);
                this.refresh();
            },
        });
        const masterBinding = folder.addInput(master as any, "trace", { label: "D · trace" });
        this._refreshers.add(() => masterBinding.refresh?.());
        (debug.legend ?? []).forEach((item) => {
            const channel = item.channel;
            if (!channel) return;
            const proxy = {} as Record<string, boolean>;
            Object.defineProperty(proxy, "on", {
                enumerable: true,
                get: () => channel.isEnabled() === true,
                set: (enabled: boolean) => {
                    channel.setEnabled(enabled === true);
                    // Каналы хранятся в config владельца; onChange проводит его
                    // обычный apply/save путь без второго state.
                    debug.onChange(debug.model[debug.key] === true);
                    this.refresh();
                },
            });
            const binding = folder.addInput(proxy as any, "on", { label: item.label });
            const labelEl = binding.element?.querySelector?.(".tp-lblv_l") as HTMLElement | null;
            if (labelEl) {
                labelEl.style.color = typeof item.color === "function" ? item.color() : item.color;
            }
            this._refreshers.add(() => binding.refresh?.());
        });
    }

    private _addSection(
        folder: FolderApi,
        section: ChunkLayerSection,
        accent: string,
        mount: FolderApi,
        parentAncestors: FolderApi[],
    ) {
        const hasFolder = section.foldable
            || section.fields.length + (section.curves?.length ?? 0) >= 4;
        const host = hasFolder
            ? folder.addFolder({ title: section.title, expanded: false })
            : folder;
        const ancestors = hasFolder ? [...parentAncestors, host] : parentAncestors;
        // Representation читается полноширинными text-rows (правило
        // «Единообразие owner-групп»); узкая monitor-колонка в ⓘ не дублируется.
        const infoMonitors = section.id === "representation" ? undefined : section.monitors;
        if (section.id === "representation" && section.monitors) {
            const model = section.monitors.model as Record<string, unknown>;
            section.monitors.items.forEach((item) => {
                const row = addTweakpaneTextRow({
                    folder: host,
                    label: item.label ?? item.key,
                    getValue: () => String(model[item.key] ?? ""),
                });
                if (row) this._refreshers.add(row.refresh);
            });
        }
        if (hasFolder) {
            if (section.info) {
                addConfigDescriptionList({
                    folder: host,
                    expanded: false,
                    items: [...section.info],
                    model: infoMonitors?.model,
                    monitors: infoMonitors ? [...infoMonitors.items] : undefined,
                    lazyMonitors: true,
                });
            }
            if (section.reset) {
                addConfigResetButton({
                    folder: host,
                    target: section.reset.target,
                    getDefaults: section.reset.getDefaults,
                    onReset: () => {
                        section.reset?.onReset();
                        this.refresh();
                    },
                    tooltip: section.reset.tooltip,
                });
            }
        } else {
            if (section.info || section.reset) {
                addConfigSectionBlade({
                    folder,
                    title: section.title,
                    accent,
                    info: section.info ? {
                        items: [...section.info],
                        expanded: false,
                        model: infoMonitors?.model,
                        monitors: infoMonitors ? [...infoMonitors.items] : undefined,
                    } : undefined,
                    reset: section.reset ? {
                        target: section.reset.target,
                        getDefaults: section.reset.getDefaults,
                        onReset: () => {
                            section.reset?.onReset();
                            this.refresh();
                        },
                        tooltip: section.reset.tooltip,
                    } : undefined,
                });
            } else {
                addLabeledSectionBlade({ folder, title: section.title, accent });
            }
        }
        const headerEnable = hasFolder && section.headerEnableFieldId
            ? section.fields.find(field => field.id === section.headerEnableFieldId)
            : null;
        if (headerEnable) {
            const headerDescription = section.info?.find(item => (
                item.name === headerEnable.id || item.name === headerEnable.key
            ))?.desc;
            addConfigEnableBinding({
                folder: host,
                model: headerEnable.model,
                key: headerEnable.key,
                tooltip: headerDescription
                    ? `${headerEnable.label}: ${headerDescription}`
                    : headerEnable.label,
                onChange: () => {
                    headerEnable.onChange({ last: true });
                    this.refresh();
                },
            });
            this._storeMountedTarget(headerEnable.id, host, mount, ancestors);
        }
        section.fields.forEach((field) => {
            if (field === headerEnable) return;
            this._addField(host, field, mount, ancestors);
        });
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
        if (hasFolder && section.visible) {
            this._refreshers.add(() => {
                host.hidden = section.visible?.() === false;
            });
        }
    }

    private _addField(
        folder: FolderApi,
        field: ChunkLayerField,
        mount: FolderApi,
        ancestors: FolderApi[],
    ) {
        const params: Record<string, any> = { label: field.label };
        if (field.kind === "monitor") {
            const binding = folder.addMonitor(field.model, field.key, {
                label: field.label,
                readonly: true,
            });
            this._mountedFieldBindings.set(field.id, binding);
            this._storeMountedTarget(field.id, binding, mount, ancestors);
            this._refreshers.add(() => binding.refresh?.());
            return binding;
        }
        if (field.kind === "select" && field.options) params.options = field.options;
        if (field.min != null) params.min = field.min;
        if (field.max != null) params.max = field.max;
        if (field.step != null) params.step = field.step;
        const binding = folder.addInput(field.model, field.key, params).on("change", (event) => {
            field.onChange(event);
            this.refresh();
        });
        this._mountedFieldBindings.set(field.id, binding);
        this._storeMountedTarget(field.id, binding, mount, ancestors);
        let appliedDisabledReason = "";
        const refresh = () => {
            const disabled = field.disabled?.() === true;
            const reason = disabled ? (field.disabledReason?.() ?? "").trim() : "";
            binding.disabled = disabled;
            const element = binding.element;
            if (element instanceof HTMLElement) {
                if (reason) {
                    element.title = reason;
                    appliedDisabledReason = reason;
                } else if (appliedDisabledReason && element.title === appliedDisabledReason) {
                    element.removeAttribute("title");
                    appliedDisabledReason = "";
                }
            }
            binding.refresh?.();
        };
        this._refreshers.add(refresh);
        return binding;
    }

    private _storeMountedTarget(
        id: string,
        binding: any,
        mount: FolderApi,
        ancestors: FolderApi[],
    ) {
        const targets = this._mountedTargets.get(id) ?? [];
        targets.push({ binding, mount, ancestors: [...ancestors] });
        this._mountedTargets.set(id, targets);
    }
}
