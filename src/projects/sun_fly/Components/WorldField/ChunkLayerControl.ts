import type { FolderApi } from "tweakpane";

import {
    addConfigEnableBinding,
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigResetButton,
    addCustomBezierControl,
    addLabeledSectionBlade,
    addTweakpaneTextRow,
    suppressConfigEnableAggregation,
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
import { CHUNK_TIER_COLORS, type ChunkTierColorKey } from "./ChunkTierColors";
// Только value-import в эту сторону: ChunkTraceGridAnchor берёт из этого файла
// исключительно типы, поэтому runtime-цикла нет.
import {
    CHUNK_TRACE_EFFECTIVE_INFO,
    CHUNK_TRACE_FOCUS_CELL_INFO,
    CHUNK_TRACE_GRID_ANCHOR_INFO,
} from "./ChunkTraceGridAnchor";
import type { ChunkRepresentationSnapshot } from "./ChunkRepresentation";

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
    /** Optional shared tier token for Quality/Population labels. */
    tierColor?: ChunkTierColorKey;
};

export type ChunkLayerSection = {
    id: string;
    title: string;
    fields: readonly ChunkLayerField[];
    curves?: readonly ChunkLayerCurveField[];
    /**
     * Semantic blades inside one owner Folder. They arrange existing bindings
     * without introducing another config, apply or save path.
     */
    groups?: readonly ChunkLayerSectionGroup[];
    info?: readonly ConfigDescriptionItem[];
    monitors?: {
        model: Record<string, any>;
        items: readonly MonitorListItem[];
    };
    reset?: ChunkLayerReset;
    headerEnableFieldId?: string;
    /** Owner-owned child debug channel rendered in this section header. */
    debug?: Omit<ChunkLayerDebug, "heightOffset">;
    advanced?: boolean;
    foldable?: boolean;
    /** Dynamic owner-owned availability; hidden sections keep their config intact. */
    visible?: () => boolean;
};

export type ChunkLayerSectionGroup = {
    id: string;
    title: string;
    fieldIds?: readonly string[];
    curveIds?: readonly string[];
    info?: readonly ConfigDescriptionItem[];
    /** Shared residency-tier tokens rendered next to the group title. */
    tierFlow?: readonly ChunkTierColorKey[];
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
    /**
     * Общее поле «Grid Anchor: world | hero» секции Debug Display. Создаётся
     * только через `createChunkTraceGridAnchorField(...)`; описание поля
     * добавляется в ⓘ автоматически (CHUNK_TRACE_GRID_ANCHOR_INFO).
     */
    gridAnchor?: ChunkLayerField;
    /**
     * Общее поле «Focus Cell» (подсветка клетки героя) — только через
     * `createChunkTraceFocusCellField(...)`; описание добавляется автоматически.
     */
    focusCell?: ChunkLayerField;
    /**
     * Общее поле «Effective» (зоны от героя) — только через
     * `createChunkTraceEffectiveField(...)`; у volume-владельцев disabled с
     * причиной. Независим от Grid Anchor.
     */
    effective?: ChunkLayerField;
    /**
     * Уникальные owner-поля Debug Display (например, Island inner_lattice);
     * рендерятся после общих полей тем же builder-ом.
     */
    extraFields?: readonly ChunkLayerField[];
};

export type ChunkLayerReset = {
    target: Record<string, any>;
    getDefaults: () => Record<string, any>;
    onReset: () => void;
    tooltip: string;
};

/** Read-only строка Layer Status (например, vertical tier / altitude, cells). */
export type ChunkLayerStatusRow = {
    label: string;
    getValue: () => string;
};

export type ChunkLayerRepresentation = {
    /** Read-only owner snapshot, reused in-place by the production adapter. */
    getSnapshot: () => Readonly<ChunkRepresentationSnapshot>;
    /** Only a real owner apply/commit/save capability may provide this selector. */
    selector?: ChunkLayerField;
    info?: readonly ConfigDescriptionItem[];
    /** Extra owner facts; these rows are strictly read-only. */
    evidenceRows?: readonly {
        label: string;
        getValue: () => string;
    }[];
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
    /** Дополнительные read-only строки Layer Status после Connected Data. */
    statusRows?: readonly ChunkLayerStatusRow[];
    bands: readonly ChunkWindowBandDefinition[];
    advancedBands?: readonly ChunkWindowBandDefinition[];
    sections?: readonly ChunkLayerSection[];
    representation?: ChunkLayerRepresentation;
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
 * ЕДИНСТВЕННАЯ реализация рендера одного поля Debug Display/секции (§6.4):
 * её использует и `ChunkLayerControl`, и standalone-хосты (Hero Lattice в
 * `WorldField.initGUI`). Локальные копии рендера полей запрещены.
 * `registerRefresher` — куда подписать live-обновление disabled/monitor
 * (у контролов — `_refreshers`); disabled-состояние применяется сразу.
 */
export function addChunkLayerFieldInput(
    folder: FolderApi,
    field: ChunkLayerField,
    registerRefresher?: (refresh: () => void) => void,
): any {
    if (field.kind === "monitor") {
        const binding = folder.addMonitor(field.model, field.key, {
            label: field.label,
            readonly: true,
        });
        registerRefresher?.(() => binding.refresh?.());
        return binding;
    }
    const params: Record<string, any> = { label: field.label };
    if (field.kind === "select" && field.options) params.options = field.options;
    if (field.min != null) params.min = field.min;
    if (field.max != null) params.max = field.max;
    if (field.step != null) params.step = field.step;
    const binding = folder.addInput(field.model, field.key, params).on("change", (event: any) => {
        field.onChange(event);
    });
    if (field.tierColor) {
        binding.element?.classList.add(
            "sunfly-chunk-window-band",
            `sunfly-chunk-window-band--${field.tierColor}`,
        );
        binding.element?.style.setProperty(
            "--sunfly-chunk-band-color",
            CHUNK_TIER_COLORS[field.tierColor],
        );
    }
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
    refresh();
    registerRefresher?.(refresh);
    return binding;
}

/**
 * Общий UI/runtime-контракт chunk-aware слоя. Владелец сохраняет настоящий
 * config и callbacks, а этот объект только строит одинаковые проекции и
 * предоставляет компактные actions для Quick Panel.
 */
export class ChunkLayerControl {
    readonly definition: ChunkLayerDefinition;
    private readonly _refreshers = new Set<() => void>();
    private readonly _statusRefreshers = new Set<() => void>();
    private readonly _representationRefreshers = new Map<FolderApi, () => void>();
    private readonly _mountedFieldBindings = new Map<string, any>();
    private readonly _mountedTargets = new Map<string, ChunkLayerMountedTarget[]>();

    constructor(definition: ChunkLayerDefinition) {
        this.definition = definition;
    }

    mount(folder: FolderApi) {
        const definition = this.definition;
        // Обычная local/central chunk Folder всегда получает один набор
        // owner-owned D/legend/Reset/Info. Production Enable живёт только в
        // корневой runtime Folder владельца.
        suppressConfigEnableAggregation(folder);
        const debugDisplayInfo: ConfigDescriptionItem[] = [];
        if (definition.debug.gridAnchor) debugDisplayInfo.push(CHUNK_TRACE_GRID_ANCHOR_INFO);
        if (definition.debug.focusCell) debugDisplayInfo.push(CHUNK_TRACE_FOCUS_CELL_INFO);
        if (definition.debug.effective) debugDisplayInfo.push(CHUNK_TRACE_EFFECTIVE_INFO);
        addConfigDescriptionList({
            folder,
            expanded: false,
            items: debugDisplayInfo.length > 0
                ? [...definition.info, ...debugDisplayInfo]
                : definition.info,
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
            // Local and Central folders are projections of one logical
            // owner binding. Both must remain visible to their ancestor
            // aggregates; the shared model/key state deduplicates them in the
            // pane-wide root master.
            propagateToAncestors: true,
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

        addLabeledSectionBlade({ folder, title: "Layer Status", accent: definition.accent });
        const productionStatus = addTweakpaneTextRow({
            folder,
            label: "Production · read-only",
            preserveRackOrder: true,
            getValue: () => definition.enabled.model[definition.enabled.key] === true ? "On" : "Off",
        });
        if (productionStatus) this._refreshers.add(productionStatus.refresh);
        const connectedData = addTweakpaneTextRow({
            folder,
            label: "Connected Data · read-only",
            preserveRackOrder: true,
            getValue: () => definition.distributionSource,
        });
        if (connectedData) this._refreshers.add(connectedData.refresh);
        definition.statusRows?.forEach((statusRow) => {
            const row = addTweakpaneTextRow({
                folder,
                label: statusRow.label,
                preserveRackOrder: true,
                getValue: statusRow.getValue,
            });
            if (!row) return;
            // Живой статус (vertical tier / altitude) без DOM-шторма: строка
            // перерисовывается через per-frame refreshRepresentation, но только
            // когда владелец реально изменил текст значения.
            let lastValue = "";
            const refreshWhenChanged = () => {
                const value = statusRow.getValue();
                if (value === lastValue) return;
                lastValue = value;
                row.refresh();
            };
            this._refreshers.add(refreshWhenChanged);
            this._statusRefreshers.add(refreshWhenChanged);
        });

        if (definition.debug.heightOffset
            || definition.debug.gridAnchor
            || definition.debug.focusCell
            || definition.debug.effective
            || (definition.debug.extraFields?.length ?? 0) > 0) {
            addLabeledSectionBlade({
                folder,
                title: "Debug Display",
                accent: definition.accent,
            });
            // Канонический порядок полей Debug Display (§6.4):
            // heightOffset → Grid Anchor → Focus Cell → Effective → owner extra.
            if (definition.debug.heightOffset) {
                this._addField(folder, definition.debug.heightOffset, folder, []);
            }
            if (definition.debug.gridAnchor) {
                this._addField(folder, definition.debug.gridAnchor, folder, []);
            }
            if (definition.debug.focusCell) {
                this._addField(folder, definition.debug.focusCell, folder, []);
            }
            if (definition.debug.effective) {
                this._addField(folder, definition.debug.effective, folder, []);
            }
            definition.debug.extraFields?.forEach((field) => {
                this._addField(folder, field, folder, []);
            });
        }

        if (definition.bands.length > 0) {
            addLabeledSectionBlade({ folder, title: "Window Bands", accent: definition.accent });
            const resolvedBands = this._resolveBandDimensions(definition.bands);
            const bands = addChunkWindowBandGui(folder, resolvedBands);
            resolvedBands.forEach((band, index) => {
                const binding = bands.bindings[index];
                if (binding) this._storeMountedTarget(`window:${band.band}`, binding, folder, []);
            });
            this._refreshers.add(bands.refresh);
        }

        definition.sections?.filter((section) => !section.advanced && (
            definition.representation == null || section.id !== "representation"
        )).forEach((section) => {
            this._addSection(folder, section, definition.accent, folder, []);
        });

        if (definition.representation) {
            this._addRepresentation(folder, definition.representation);
        }

        const advancedSections = definition.sections?.filter((section) => section.advanced) ?? [];
        if ((definition.advancedBands?.length ?? 0) > 0 || advancedSections.length > 0) {
            const advanced = folder.addFolder({ title: "Advanced", expanded: false });
            if ((definition.advancedBands?.length ?? 0) > 0) {
                addLabeledSectionBlade({ folder: advanced, title: "Preload Window", accent: definition.accent });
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
        definition.sections?.forEach((section) => {
            const info = [
                ...(section.info ?? []),
                ...(section.groups?.flatMap((group) => group.info ?? []) ?? []),
            ];
            section.fields.forEach((field) => {
                const value = field.model[field.key];
                if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
                    values[field.id] = value;
                    if (field.quick && field.kind !== "monitor") {
                        const description = info.find(item => (
                            item.name === field.id || item.name === field.key
                            || item.name === field.label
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
            });
        });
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

    /**
     * Lightweight live path for owner adapters. Only the text rows of an open
     * Representation Folder are updated; bindings and the rest of the chunk
     * control are neither rebuilt nor pane-refreshed.
     */
    refreshRepresentation() {
        this._statusRefreshers.forEach((refresh) => refresh());
        this._representationRefreshers.forEach((refresh, host) => {
            const element = (host as any).element;
            if (typeof HTMLElement !== "undefined" && element instanceof HTMLElement && !element.isConnected) {
                this._representationRefreshers.delete(host);
                this._refreshers.delete(refresh);
                return;
            }
            if (host.expanded === true) refresh();
        });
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

    private _addRepresentation(
        folder: FolderApi,
        representation: ChunkLayerRepresentation,
    ) {
        const host = folder.addFolder({ title: "Representation", expanded: false });
        addConfigDescriptionList({
            folder: host,
            expanded: false,
            items: representation.info ? [...representation.info] : [{
                name: "Representation",
                fieldHelp: false,
                desc: "Паспорт только для чтения: реальные стадии Production, Simplified и Schematic этого владельца. Селектор появляется только при настоящем owner-пути применения и сохранения.",
            }],
        });
        if (representation.selector) {
            this._addField(host, representation.selector, folder, [host]);
        }

        let snapshot = representation.getSnapshot();
        const rowRefreshers: Array<() => void> = [];
        const addRow = (label: string, getValue: () => string) => {
            const row = addTweakpaneTextRow({
                folder: host,
                label,
                preserveRackOrder: true,
                getValue,
            });
            if (row) rowRefreshers.push(row.refresh);
        };
        addRow("Owner / Layer", () => {
            return `${snapshot.ownerId} / ${snapshot.layerId}`;
        });
        addRow("Spatial Type", () => {
            const current = snapshot as ChunkRepresentationSnapshot & {
                runtimeKind?: string;
            };
            return current.runtimeKind
                ? `${current.spatialType} · ${current.runtimeKind}`
                : current.spatialType;
        });
        addRow("Maximum LOD", () => {
            return `${snapshot.maximumSupportedLodCount} levels · max index ${snapshot.maximumSupportedLodIndex}`;
        });
        addRow("Active LOD", () => {
            return `${snapshot.activeLodCount} levels · active max index ${snapshot.activeMaximumLodIndex}`;
        });
        representation.evidenceRows?.forEach((row) => {
            addRow(row.label, row.getValue);
        });
        addRow("Production", () => this._formatRepresentationStage(
            snapshot,
            "production",
        ));
        addRow("Simplified", () => this._formatRepresentationStage(
            snapshot,
            "simplified",
        ));
        addRow("Schematic", () => this._formatRepresentationStage(
            snapshot,
            "schematic",
        ));
        addRow("Runtime Evidence", () => {
            const requested = snapshot.requestedAvailable
                ? snapshot.requestedMode
                : `${snapshot.requestedMode} unavailable: ${this._formatRepresentationReason(snapshot.requestedUnavailableReason)}`;
            const effective = snapshot.effectiveAvailable
                ? snapshot.effectiveMode
                : `${snapshot.effectiveMode} unavailable: ${this._formatRepresentationReason(snapshot.effectiveUnavailableReason)}`;
            return `requested ${requested} · effective ${effective} · topology ${snapshot.topologyRevision}`;
        });
        const refreshRepresentation = () => {
            snapshot = representation.getSnapshot();
            rowRefreshers.forEach((refresh) => refresh());
        };
        this._representationRefreshers.set(host, refreshRepresentation);
        this._refreshers.add(refreshRepresentation);
        try {
            host.on("fold", () => {
                if (host.expanded === true) refreshRepresentation();
            });
        } catch (_) {
            // Tweakpane variants without fold events still refresh through the
            // owner event path and the canonical control refresh.
        }
    }

    private _formatRepresentationStage(
        snapshot: Readonly<ChunkRepresentationSnapshot>,
        stageId: "production" | "simplified" | "schematic",
    ) {
        const extended = snapshot as Readonly<ChunkRepresentationSnapshot> & {
            simplifiedAvailable?: boolean;
            simplifiedUnavailableReason?: string;
            simplifiedActive?: boolean;
        };
        const stage = snapshot.stages.find((item) => item.id === stageId);
        let available = false;
        let reason = "";
        if (stageId === "production") {
            available = snapshot.productionAvailable;
            reason = snapshot.productionUnavailableReason;
        } else if (stageId === "schematic") {
            available = snapshot.schematicAvailable;
            reason = snapshot.schematicUnavailableReason;
        } else if (typeof extended.simplifiedAvailable === "boolean") {
            available = extended.simplifiedAvailable;
            reason = extended.simplifiedUnavailableReason ?? "";
        } else if (stage) {
            // Некоторые carrier-owner-ы (Morph/Islands) публикуют Simplified как
            // ту же production topology с меньшей детализацией.
            available = snapshot.productionAvailable;
            reason = available ? "" : snapshot.productionUnavailableReason;
        } else {
            reason = "Владелец не публикует стадию Simplified";
        }
        const active = stageId === "schematic"
            ? snapshot.effectiveMode.includes("schematic")
            : stageId === "simplified"
                ? extended.simplifiedActive === true
                : snapshot.effectiveAvailable && !snapshot.effectiveMode.includes("schematic");
        const status = available
            ? `Available${active ? " · Active" : ""}`
            : `Unavailable · ${this._formatRepresentationReason(reason)}`;
        return stage?.evidence ? `${status} · ${stage.evidence}` : status;
    }

    private _formatRepresentationReason(reason: string | undefined) {
        const value = (reason ?? "").trim();
        if (!value) return "Нет runtime-свидетельства";
        const exact: Record<string, string> = {
            "No runtime evidence": "Нет runtime-свидетельства",
            "Schematic representation host is not attached": "Хост Schematic-представления не подключён",
            "WorldField data is disabled": "Данные WorldField выключены",
            "Owner does not publish a Simplified stage": "Владелец не публикует стадию Simplified",
        };
        if (exact[value]) return exact[value];
        const disabled = value.match(/^(.+) is disabled$/i);
        if (disabled) return `${disabled[1]} выключен`;
        const pending = value.match(/^(.+) has not updated yet$/i);
        if (pending) return `${pending[1]} ещё не обновлялся`;
        const missingStage = value.match(/^Owner does not publish a (.+) stage$/i);
        if (missingStage) return `Владелец не публикует стадию ${missingStage[1]}`;
        return value;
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
                    preserveRackOrder: true,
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
            if (section.debug) {
                addConfigDebugToggle({
                    folder: host,
                    model: section.debug.model,
                    key: section.debug.key,
                    tooltip: section.debug.tooltip,
                    legend: section.debug.legend,
                    propagateToAncestors: true,
                    onChange: (enabled) => {
                        section.debug?.onChange(enabled);
                        this.refresh();
                    },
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
            if (section.info || section.reset || section.debug) {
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
                    debug: section.debug ? {
                        model: section.debug.model,
                        key: section.debug.key,
                        tooltip: section.debug.tooltip,
                        legend: section.debug.legend,
                        propagateToAncestors: true,
                        onChange: (enabled) => {
                            section.debug?.onChange(enabled);
                            this.refresh();
                        },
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
        const renderedFields = new Set<string>();
        const renderedCurves = new Set<string>();
        section.groups?.forEach((group) => {
            const control = group.info
                ? addConfigSectionBlade({
                    folder: host,
                    title: group.title,
                    accent,
                    info: {
                        items: [...group.info],
                        expanded: false,
                    },
                })
                : { api: addLabeledSectionBlade({ folder: host, title: group.title, accent }) };
            this._decorateTierFlow(control.api, group.tierFlow);
            group.fieldIds?.forEach((id) => {
                const field = section.fields.find((candidate) => candidate.id === id);
                if (!field || field === headerEnable || renderedFields.has(id)) return;
                renderedFields.add(id);
                this._addField(host, field, mount, ancestors);
            });
            group.curveIds?.forEach((id) => {
                const curve = section.curves?.find((candidate) => candidate.id === id);
                if (!curve || renderedCurves.has(id)) return;
                renderedCurves.add(id);
                this._addCurve(host, curve);
            });
        });
        section.fields.forEach((field) => {
            if (field === headerEnable || renderedFields.has(field.id)) return;
            this._addField(host, field, mount, ancestors);
        });
        section.curves?.forEach((field) => {
            if (renderedCurves.has(field.id)) return;
            this._addCurve(host, field);
        });
        if (hasFolder && section.visible) {
            this._refreshers.add(() => {
                host.hidden = section.visible?.() === false;
            });
        }
    }

    private _addCurve(folder: FolderApi, field: ChunkLayerCurveField) {
        const control = addCustomBezierControl({
            folder,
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
    }

    private _decorateTierFlow(api: any, tiers: readonly ChunkTierColorKey[] | undefined) {
        if (!tiers || tiers.length === 0 || typeof document === "undefined") return;
        const root = api?.element as HTMLElement | undefined;
        const section = root?.querySelector(".tp-section-blade");
        if (!(section instanceof HTMLElement)) return;

        const flow = document.createElement("span");
        flow.style.display = "inline-flex";
        flow.style.alignItems = "center";
        flow.style.gap = "3px";
        flow.style.marginLeft = "6px";
        flow.style.fontSize = "9px";
        flow.style.fontVariantNumeric = "tabular-nums";
        tiers.forEach((tier, index) => {
            if (index > 0) {
                const arrow = document.createElement("span");
                arrow.textContent = "→";
                arrow.style.opacity = "0.55";
                flow.appendChild(arrow);
            }
            const token = document.createElement("span");
            token.textContent = tier === "preload"
                ? "Preload"
                : tier[0].toUpperCase() + tier.slice(1);
            token.style.color = CHUNK_TIER_COLORS[tier];
            token.title = `${token.textContent}: ${CHUNK_TIER_COLORS[tier]}`;
            flow.appendChild(token);
        });
        const actions = section.querySelector(".tp-section-actions");
        section.insertBefore(flow, actions ?? null);
    }

    private _addField(
        folder: FolderApi,
        field: ChunkLayerField,
        mount: FolderApi,
        ancestors: FolderApi[],
    ) {
        const binding = addChunkLayerFieldInput(
            folder,
            field,
            (refresh) => this._refreshers.add(refresh),
        );
        if (field.kind !== "monitor") {
            binding.on?.("change", () => this.refresh());
        }
        this._mountedFieldBindings.set(field.id, binding);
        this._storeMountedTarget(field.id, binding, mount, ancestors);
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
