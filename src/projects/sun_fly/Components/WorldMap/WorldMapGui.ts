import type { FolderApi } from "tweakpane";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    addLabeledSectionBlade,
    addTweakpaneCanonicalFolderToggle,
    addTweakpaneFolderLink,
    addTweakpaneFolderNavigationButton,
    addTweakpaneTextRow,
    decorateTweakpaneFolder,
    refreshTweakpaneBindings,
    registerTweakpaneEditableGizmo,
    type TweakpaneTextRowControl,
} from "../../../../base/tweakpane/TweakpaneTools";
import type { EditableTransformMetadata } from "../../../../base/debug/EditableTransformHost";
import { CHUNK_GUI_COLORS } from "../WorldField/ChunkGuiCoordinator";
import { addConfigSectionBlade } from "../../../../base/tweakpane/TweakpaneSectionTools";
import {
    applyWorldMapConfigInPlace,
    createWorldMapConfig,
    WORLD_MAP_REPRESENTATION_LAYER_KEYS,
    type WorldMapConfig,
} from "./WorldMapConfig";
import {
    createWorldRecipeConfig,
    type WorldRecipeConfig,
} from "./WorldRecipe";
import { options } from "../../options";
import type { DevelopmentCameraConfig } from "../../../../base/camera/DevelopmentCameraController";
import {
    createWorldMapDocumentLegend,
    createWorldMapOwnerLegend,
    createWorldMapRuntimeLegend,
    WORLD_MAP_ACCENT,
    WORLD_MAP_COLORS,
    WORLD_MAP_DISPLAY_INFO,
    WORLD_MAP_DOCUMENT_INFO,
    WORLD_MAP_EDITOR_INFO,
    WORLD_MAP_INFO,
    WORLD_MAP_MONITORS,
    WORLD_MAP_OWNER_GROUP_META,
    WORLD_MAP_REPRESENTATION_INFO,
    WORLD_MAP_RUNTIME_INFO,
    WORLD_RECIPE_INFO,
} from "./WorldMapGuiMeta";
import {
    getWorldAuthoredSchematicChannelKey,
    type WorldAuthoredSchematicChannel,
} from "../WorldField/WorldAuthoredSchematicSource";
import {
    resolveWorldMapRepresentationStage,
    type WorldMapRepresentationLayerGuiEntry,
    type WorldMapRepresentationLayerGuiState,
} from "./WorldMapSchematicLayers";
import {
    localizeWorldMapEvidence,
    localizeWorldMapReason,
} from "./WorldMapRepresentationText";

export type BuildWorldMapGuiOptions = {
    /** Existing owner folder: Visual World / Map. */
    folder: FolderApi;
    /** Exact runtime/save config shared by the Map root and its direct Section Blades. */
    config: WorldMapConfig;
    monitors?: Record<string, any>;
    onChange: (config: WorldMapConfig) => void;
    /**
     * Owner-опции фильтра слоёв из `WorldMapRuntime.getLayerOwnerOptions()`.
     * Ручной список owners запрещён; fallback остаётся только как compat.
     */
    layerOptions?: Record<string, string>;
    /** Read-only owner stage descriptors; Map never applies owner modes. */
    representationLayers?: readonly WorldMapRepresentationLayerGuiEntry[];
    /** Centers the authored document on the World Recipe hero start. */
    onCenterOnStart?: () => void;
};

export type AddWorldMapGuiFolderOptions = Omit<BuildWorldMapGuiOptions, "folder"> & {
    parentFolder: FolderApi;
    title?: string;
    expanded?: boolean;
    index?: number;
};

export type WorldMapOwnerNavigationTarget = {
    /** Stable descriptor address (`ownerId/layerId`). */
    key: string;
    target: FolderApi;
    ancestors?: FolderApi[];
    tooltip?: string;
};

const SURFACE_DEFAULT_KEYS = [
    "show_surface",
    "surface_mode",
    "surface_resolution",
    "surface_detail_resolution",
    "surface_opacity",
    "height_exaggeration",
] as const;

const DISPLAY_DEFAULT_KEYS = [
    "show_hero",
    "show_landmarks",
    "show_dock_overlay",
    "show_disabled_layers",
    "layer_stack_enabled",
    "layer_lift_cells",
    "layer_spacing_cells",
    "refresh_interval_s",
] as const;

const WIND_PRESENTATION_DEFAULT_KEYS = [
    "wind_vector_scale_cells",
    "wind_vector_thickness_cells",
] as const;

const RUNTIME_OVERLAY_DEFAULT_KEYS = [
    "selected_layer",
    "show_zones",
    "show_records",
    "record_limit",
] as const;

const VISUAL_ROOT_DEFAULT_KEYS = [
    "selected_layer",
    "show_zones",
    "show_records",
    "record_limit",
    ...SURFACE_DEFAULT_KEYS,
    ...DISPLAY_DEFAULT_KEYS,
    ...WIND_PRESENTATION_DEFAULT_KEYS,
] as const;

const DOCUMENT_MONITOR_KEYS = new Set([
    "meters_per_unit",
    "base_cell_size",
    "document_pages",
    "document_cells",
    "selected_page",
    "selected_page_address",
    "selected_page_height",
    "landmark_id",
    "landmark_archetype",
    "landmark_position",
    "landmark_aabb",
    "landmark_page",
    "landmark_membership",
    "document_size_x",
    "document_size_y",
    "document_size_z",
]);

const WORLD_MAP_DOCUMENT_MONITORS = WORLD_MAP_MONITORS.filter((monitor) => (
    DOCUMENT_MONITOR_KEYS.has(monitor.key)
));

function pickDefaults(keys: readonly (keyof WorldMapConfig)[]) {
    const defaults = createWorldMapConfig();
    const result: Record<string, any> = {};
    keys.forEach(key => { result[key] = defaults[key]; });
    return result;
}

function getVisualRootDefaults(
    representationLayers?: readonly WorldMapRepresentationLayerGuiEntry[],
) {
    const defaults = createWorldMapConfig();
    const channelDefaults: Record<string, boolean> = {};
    const layerDefaults: Record<string, boolean> = { ...defaults.schematic_layers };
    representationLayers?.forEach((entry) => {
        Object.assign(
            channelDefaults,
            getWorldMapChannelDefaults(entry, getWorldMapEntryChannels(entry)),
        );
        if (typeof layerDefaults[entry.key] !== "boolean") {
            layerDefaults[entry.key] = WORLD_MAP_OWNER_GROUP_META[entry.groupId]
                ?.defaultDebugEnabled ?? false;
        }
    });
    return {
        ...pickDefaults(VISUAL_ROOT_DEFAULT_KEYS),
        editor: defaults.editor,
        runtime_overlay: defaults.runtime_overlay,
        schematic_layers: layerDefaults,
        schematic_channels: channelDefaults,
    };
}

function getWorldMapRepresentationDefaults(
    representationLayers?: readonly WorldMapRepresentationLayerGuiEntry[],
) {
    const defaults = createWorldMapConfig();
    const layerDefaults: Record<string, boolean> = {};
    const channelDefaults: Record<string, boolean> = {};
    const seen = new Set<string>();
    representationLayers?.forEach((entry) => {
        if (!entry.key || seen.has(entry.key)) return;
        seen.add(entry.key);
        Object.assign(
            channelDefaults,
            getWorldMapChannelDefaults(entry, getWorldMapEntryChannels(entry)),
        );
        if (entry.key === WORLD_MAP_REPRESENTATION_LAYER_KEYS.morph) return;
        const configuredDefault = defaults.schematic_layers[entry.key];
        layerDefaults[entry.key] = typeof configuredDefault === "boolean"
            ? configuredDefault
            : WORLD_MAP_OWNER_GROUP_META[entry.groupId]?.defaultDebugEnabled ?? false;
    });
    return {
        ...pickDefaults(SURFACE_DEFAULT_KEYS),
        ...pickDefaults(WIND_PRESENTATION_DEFAULT_KEYS),
        schematic_layers: layerDefaults,
        schematic_channels: channelDefaults,
    } as unknown as Record<string, any>;
}

type WorldMapOwnerGroupLiveControl = {
    readonly key: string;
    readonly folder: FolderApi;
    refreshLive(): void;
};

function getWorldMapEntryChannels(entry: WorldMapRepresentationLayerGuiEntry | null) {
    return entry?.channels ?? [];
}

function splitWorldMapLayerKey(key: string) {
    const separator = key.indexOf("/");
    return separator > 0 && separator < key.length - 1
        ? { ownerId: key.slice(0, separator), layerId: key.slice(separator + 1) }
        : { ownerId: key, layerId: key };
}

function getWorldMapChannelDefaults(
    entry: WorldMapRepresentationLayerGuiEntry | null,
    channels: readonly WorldAuthoredSchematicChannel[],
) {
    if (!entry) return {};
    const { ownerId, layerId } = splitWorldMapLayerKey(entry.key);
    const defaults: Record<string, boolean> = {};
    channels.forEach((channel) => {
        defaults[getWorldAuthoredSchematicChannelKey(ownerId, layerId, channel.id)] = channel.defaultEnabled;
    });
    return defaults;
}

const WORLD_MAP_STAGE_TITLES = {
    production: "Production",
    simplified: "Simplified",
    schematic: "Schematic",
} as const;

function formatWorldMapSpatialType(snapshot: Readonly<WorldMapRepresentationLayerGuiState["snapshot"]>) {
    const runtimeKind = (snapshot as typeof snapshot & { runtimeKind?: string }).runtimeKind;
    return runtimeKind
        ? `${snapshot.spatialType} · ${runtimeKind}`
        : snapshot.spatialType;
}

function formatWorldMapAuthoredSourceEvidence(
    state: Readonly<WorldMapRepresentationLayerGuiState>,
    entry: WorldMapRepresentationLayerGuiEntry | null,
) {
    const source = state.sourceSnapshot;
    const channels = entry?.channels.map((channel) => channel.label).join(", ") || "no channels";
    if (entry?.groupId === "wind") {
        return `Map Authored ${source.ownerId}/${source.layerId} · channels ${channels} · revision ${source.authoredRevision}; Chunks D = independent Region Grid trace; Scene Vectors D = independent scene sampler; Wind Particles = independent production GPU pool`;
    }
    return `Authored source ${source.ownerId}/${source.layerId} · channels ${channels} · revision ${source.authoredRevision}`;
}

function getWorldMapRepresentationGuiSignature(
    state: Readonly<WorldMapRepresentationLayerGuiState> | null,
    unavailableReason: string,
) {
    if (!state) return JSON.stringify(["unavailable", unavailableReason]);
    const snapshot = state.snapshot as Readonly<WorldMapRepresentationLayerGuiState["snapshot"]> & {
        runtimeKind?: string;
    };
    return JSON.stringify([
        snapshot.schemaVersion,
        snapshot.ownerId,
        snapshot.layerId,
        snapshot.spatialType,
        snapshot.runtimeKind ?? "",
        snapshot.maximumSupportedLodCount,
        snapshot.maximumSupportedLodIndex,
        snapshot.activeLodCount,
        snapshot.activeMaximumLodIndex,
        snapshot.enabled,
        snapshot.requestedMode,
        snapshot.requestedAvailable,
        snapshot.requestedUnavailableReason,
        snapshot.effectiveMode,
        snapshot.effectiveAvailable,
        snapshot.effectiveUnavailableReason,
        snapshot.productionAvailable,
        snapshot.productionUnavailableReason,
        snapshot.simplifiedAvailable,
        snapshot.simplifiedUnavailableReason,
        snapshot.simplifiedActive,
        snapshot.schematicAvailable,
        snapshot.schematicUnavailableReason,
        snapshot.topologyRevision,
        snapshot.stages.map((stage) => [stage.id, stage.evidence]),
        state.sourceSnapshot.ownerId,
        state.sourceSnapshot.layerId,
        state.sourceSnapshot.authoredRevision,
        state.mapAvailability.available,
        state.mapAvailability.sourceAvailable,
        state.mapAvailability.reason,
        state.mapAvailability.muted,
    ]);
}

function buildWorldMapRepresentationRows({
    folder,
    entry,
    getState,
    unavailableReason,
}: {
    folder: FolderApi;
    entry: WorldMapRepresentationLayerGuiEntry | null;
    getState: () => Readonly<WorldMapRepresentationLayerGuiState> | null;
    unavailableReason: string;
}) {
    const snapshotOrNull = () => getState()?.snapshot ?? null;
    const rows: Array<TweakpaneTextRowControl | null> = [
        addTweakpaneTextRow({
            folder,
            label: "Representation · owner / layer",
            color: entry && typeof entry.color === "string" ? entry.color : undefined,
            preserveRackOrder: true,
            getValue: () => {
                const snapshot = snapshotOrNull();
                return snapshot
                    ? `${snapshot.ownerId} / ${snapshot.layerId}`
                    : unavailableReason;
            },
        }),
        addTweakpaneTextRow({
            folder,
            label: "Spatial type",
            preserveRackOrder: true,
            getValue: () => {
                const snapshot = snapshotOrNull();
                return snapshot ? formatWorldMapSpatialType(snapshot) : unavailableReason;
            },
        }),
        addTweakpaneTextRow({
            folder,
            label: "LOD support / active",
            preserveRackOrder: true,
            getValue: () => {
                const snapshot = snapshotOrNull();
                return snapshot
                    ? `max ${snapshot.maximumSupportedLodCount} / index ${snapshot.maximumSupportedLodIndex} · active ${snapshot.activeLodCount} / index ${snapshot.activeMaximumLodIndex}`
                    : unavailableReason;
            },
        }),
        ...(["production", "simplified", "schematic"] as const).map((stageId) => (
            addTweakpaneTextRow({
                folder,
                label: WORLD_MAP_STAGE_TITLES[stageId],
                preserveRackOrder: true,
                getValue: () => {
                    const state = getState();
                    if (!state) return unavailableReason;
                    const stage = resolveWorldMapRepresentationStage(state.snapshot, stageId);
                    const mapAvailability = stageId === "schematic"
                        ? state.mapAvailability
                        : null;
                    const available = mapAvailability ? mapAvailability.sourceAvailable : stage.available;
                    const reason = mapAvailability && !mapAvailability.sourceAvailable
                        ? mapAvailability.reason
                        : stage.reason;
                    if (!available) {
                        return `unavailable · ${localizeWorldMapReason(reason, "Runtime-свидетельство этой стадии не опубликовано владельцем.")}`;
                    }
                    const active = stage.active ? " · owner active" : "";
                    const muted = stageId === "schematic" && mapAvailability?.muted
                        ? " · Map muted"
                        : "";
                    const hidden = stageId === "schematic"
                        && mapAvailability?.sourceAvailable
                        && !mapAvailability.available
                        ? " · Map hidden"
                        : "";
                    const evidence = stageId === "schematic"
                        ? formatWorldMapAuthoredSourceEvidence(state, entry)
                        : localizeWorldMapEvidence(stage.evidence);
                    return `available${active}${muted}${hidden} · ${evidence}`;
                },
            })
        )),
        addTweakpaneTextRow({
            folder,
            label: "Runtime evidence",
            preserveRackOrder: true,
            getValue: () => {
                const snapshot = snapshotOrNull();
                if (!snapshot) return unavailableReason;
                const effective = snapshot.effectiveAvailable
                    ? `${snapshot.effectiveMode} · available`
                    : `${snapshot.effectiveMode} · ${localizeWorldMapReason(
                        snapshot.effectiveUnavailableReason,
                        "Владелец не опубликовал причину недоступности effective-режима.",
                    )}`;
                return `requested ${snapshot.requestedMode} · effective ${effective} · topology ${snapshot.topologyRevision}`;
            },
        }),
    ];
    const liveRows = rows.filter((row): row is TweakpaneTextRowControl => row != null);
    return {
        refresh: () => liveRows.forEach((row) => row.refresh()),
    };
}

function buildWorldMapOwnerGroup({
    parent,
    config,
    entry,
    commit,
}: {
    parent: FolderApi;
    config: WorldMapConfig;
    entry: WorldMapRepresentationLayerGuiEntry;
    commit: () => void;
}): WorldMapOwnerGroupLiveControl {
    const groupId = entry.groupId;
    const registeredMeta = WORLD_MAP_OWNER_GROUP_META[groupId];
    const meta = registeredMeta ?? {
        id: groupId,
        title: entry.label || groupId,
        schematicKey: entry.key,
        info: [{
            name: entry.label || groupId,
            desc: "Descriptor-based authored-проекция Map; runtime ownership остаётся у зарегистрированного provider.",
            fieldHelp: false,
        }],
        defaultDebugEnabled: false,
    };
    const isMorph = entry.key === WORLD_MAP_REPRESENTATION_LAYER_KEYS.morph;
    const debugModel = isMorph
        ? config as unknown as Record<string, any>
        : config.schematic_layers as Record<string, any>;
    const debugKey = isMorph ? "show_surface" : entry.key;
    if (typeof debugModel[debugKey] !== "boolean") {
        debugModel[debugKey] = isMorph
            ? true
            : meta.defaultDebugEnabled;
    }

    const channels = getWorldMapEntryChannels(entry);
    const channelDefaults = getWorldMapChannelDefaults(entry, channels);
    const unavailableReason = entry.sourceAvailable
        ? "Владелец ещё не опубликовал live representation snapshot."
        : entry.sourceUnavailableReason;
    const sourceLegend = createWorldMapOwnerLegend({
        ...splitWorldMapLayerKey(entry.key),
        channels,
        config,
        onChange: commit,
    });
    if (sourceLegend.length === 0) {
        // The Map header contract keeps a real legend tool even while a
        // descriptor has no authored channels. Availability disables/mutes the
        // same tool and exposes the exact provider reason; no fake channel or
        // geometry is introduced.
        sourceLegend.push({
            id: `${entry.key}:source-availability`,
            label: entry.label || meta.title,
            description: localizeWorldMapReason(
                unavailableReason,
                "Authored-source владельца пока недоступен.",
            ),
            color: typeof entry.color === "string" ? entry.color : WORLD_MAP_ACCENT,
            shape: "area",
        });
    }
    // GUI опрашивает read-only provider только под общим interval-gate Map;
    // signatures ниже не трогают DOM, пока отображаемое evidence не изменилось.
    let currentState = entry.getState() ?? null;
    const initialSourceAvailable = currentState?.mapAvailability.sourceAvailable
        ?? entry.sourceAvailable;
    const ownerFolder = parent.addFolder({
        title: registeredMeta?.title ?? entry.label,
        expanded: false,
    });
    decorateTweakpaneFolder(
        ownerFolder,
        typeof entry.color === "string" ? entry.color : WORLD_MAP_ACCENT,
    );
    addConfigDescriptionList({
        folder: ownerFolder,
        expanded: false,
        items: meta.info,
    });
    const debugToggle = addConfigDebugToggle({
        folder: ownerFolder,
        model: debugModel,
        key: debugKey,
        title: "D",
        tooltip: `${meta.title} authored Map layer`,
        legend: sourceLegend,
        alwaysShowLegend: true,
        onChange: commit,
    });
    debugToggle?.setAvailability(
        initialSourceAvailable,
        initialSourceAvailable
            ? ""
            : currentState?.mapAvailability.reason ?? unavailableReason,
    );
    addConfigResetButton({
        folder: ownerFolder,
        ...(isMorph
            ? {
                target: config as unknown as Record<string, any>,
                getDefaults: () => ({
                    ...pickDefaults(SURFACE_DEFAULT_KEYS),
                    schematic_channels: channelDefaults,
                }),
                tooltip: "Reset only the Morph Overview Map projection",
                onReset: commit,
            }
            : {
                target: config as unknown as Record<string, any>,
                getDefaults: () => ({
                    schematic_layers: {
                        [entry.key]: meta.defaultDebugEnabled,
                    },
                    schematic_channels: channelDefaults,
                    ...(groupId === "wind"
                        ? pickDefaults(WIND_PRESENTATION_DEFAULT_KEYS)
                        : {}),
                }),
                tooltip: `Reset only the ${meta.title} Map layer`,
                onReset: commit,
            }),
    });

    if (isMorph) {
        const addMorphInput = (key: string, params: Record<string, any>) => (
            (ownerFolder as any).addInput(config as unknown as Record<string, any>, key, params)
                .on("change", commit)
        );
        addMorphInput("surface_mode", {
            label: "Mode",
            options: { Height: "height", "Noise / Mask": "noise_mask", Combined: "combined" },
        });
        addMorphInput("surface_resolution", { label: "Document resolution", min: 3, max: 65, step: 2 });
        addMorphInput("surface_detail_resolution", { label: "Page resolution", min: 3, max: 129, step: 2 });
        addMorphInput("surface_opacity", { label: "Opacity", min: 0, max: 1, step: 0.01 });
        addMorphInput("height_exaggeration", { label: "Height scale", min: 0, max: 8, step: 0.05 });
    }
    if (groupId === "wind") {
        const addWindInput = (key: string, params: Record<string, any>) => (
            (ownerFolder as any).addInput(config as unknown as Record<string, any>, key, params)
                .on("change", commit)
        );
        addWindInput("wind_vector_scale_cells", {
            label: "Vector scale, cells",
            min: 0.01,
            max: 8,
            step: 0.01,
        });
        addWindInput("wind_vector_thickness_cells", {
            label: "Vector thickness, cells",
            min: 0.002,
            max: 0.5,
            step: 0.001,
        });
    }

    const representation = buildWorldMapRepresentationRows({
        folder: ownerFolder,
        entry,
        getState: () => currentState,
        unavailableReason,
    });
    const resolveAvailability = () => currentState?.mapAvailability ?? {
        available: false,
        sourceAvailable: entry?.sourceAvailable ?? false,
        reason: unavailableReason,
        muted: false,
    };
    let renderedAvailabilitySignature = initialSourceAvailable
        ? "available"
        : `unavailable\u0000${resolveAvailability().reason}`;
    let renderedRepresentationSignature = getWorldMapRepresentationGuiSignature(
        currentState,
        unavailableReason,
    );
    const refreshLive = () => {
        currentState = entry
            ? entry.refreshState(config.show_disabled_layers)
            : null;
        const availability = currentState?.mapAvailability ?? {
            available: false,
            sourceAvailable: entry?.sourceAvailable ?? false,
            reason: unavailableReason,
            muted: false,
        };
        const availabilitySignature = availability.sourceAvailable
            ? "available"
            : `unavailable\u0000${availability.reason}`;
        if (availabilitySignature !== renderedAvailabilitySignature) {
            renderedAvailabilitySignature = availabilitySignature;
            debugToggle?.setAvailability(
                availability.sourceAvailable,
                availability.sourceAvailable ? "" : availability.reason,
            );
        }
        const representationSignature = getWorldMapRepresentationGuiSignature(
            currentState,
            unavailableReason,
        );
        if (ownerFolder.expanded && representationSignature !== renderedRepresentationSignature) {
            renderedRepresentationSignature = representationSignature;
            representation.refresh();
        }
    };
    ownerFolder.on("fold", () => {
        if (ownerFolder.expanded) refreshLive();
    });
    return { key: entry.key, folder: ownerFolder, refreshLive };
}

/** Canonical compact Map builder; none of its projection groups owns runtime state. */
export function buildWorldMapGui({
    folder,
    config,
    monitors,
    onChange,
    layerOptions,
    representationLayers,
    onCenterOnStart,
}: BuildWorldMapGuiOptions) {
    const liveGroups: WorldMapOwnerGroupLiveControl[] = [];
    const ownerNavigationDisposers: Array<() => void> = [];
    let representationFolder: FolderApi | null = null;
    let lastLiveRefreshMs = Number.NEGATIVE_INFINITY;
    const refreshLive = (forceRefresh = false) => {
        if (
            !folder.expanded
            || !representationFolder?.expanded
            || !config.enabled
            || !config.editor.enabled
        ) return;
        const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
        const configuredInterval = Number.isFinite(config.refresh_interval_s)
            ? config.refresh_interval_s
            : 0.25;
        const intervalMs = Math.max(50, configuredInterval * 1000);
        if (!forceRefresh && nowMs - lastLiveRefreshMs < intervalMs) return;
        lastLiveRefreshMs = nowMs;
        liveGroups.forEach((group) => group.refreshLive());
    };
    const commit = () => {
        applyWorldMapConfigInPlace(config, {});
        onChange(config);
        refreshTweakpaneBindings(folder);
        refreshLive(true);
    };
    const addInput = (
        model: Record<string, any>,
        key: string,
        params: Record<string, any> = {},
    ) => (folder as any).addInput(model, key, params).on("change", commit);

    addConfigDescriptionList({
        folder,
        expanded: false,
        items: WORLD_MAP_INFO,
    });
    addConfigResetButton({
        folder,
        target: config as unknown as Record<string, any>,
        getDefaults: () => getVisualRootDefaults(representationLayers) as unknown as Record<string, any>,
        tooltip: "Reset Map editor",
        onReset: (defaults) => {
            // Корневой reset удаляет устаревшие channel/owner keys, сохраняя
            // identity обоих вложенных объектов, к которым привязан Tweakpane.
            applyWorldMapConfigInPlace(config, defaults as Partial<WorldMapConfig>);
            commit();
        },
    });
    addConfigEnableToggle({
        folder,
        getEnabled: () => config.editor.enabled,
        setEnabled: (enabled) => {
            config.editor.enabled = enabled;
            commit();
        },
        tooltip: "Enable Map editor mode; the runtime host switches camera and input",
    });

    const chunksMapFolder = folder.addFolder({
        title: "Chunks · Map",
        expanded: false,
    });
    decorateTweakpaneFolder(chunksMapFolder, WORLD_MAP_ACCENT);
    buildWorldMapDocumentChunkPanel({
        folder: chunksMapFolder,
        config,
        monitors,
        onChange,
        onCenterOnStart,
    });
    addTweakpaneCanonicalFolderToggle({
        folder,
        target: chunksMapFolder,
        tooltip: "Показать или скрыть Chunks · Map",
    });

    addConfigSectionBlade({
        folder,
        title: "Editor Mode",
        accent: WORLD_MAP_ACCENT,
        info: { items: WORLD_MAP_EDITOR_INFO },
        reset: {
            target: config.editor as unknown as Record<string, any>,
            getDefaults: () => createWorldMapConfig().editor as unknown as Record<string, any>,
            tooltip: "Reset editor mode and input ownership",
            onReset: commit,
        },
    });
    addInput(config.editor as unknown as Record<string, any>, "simulation", {
        label: "Simulation",
        options: { Paused: "paused", Live: "live" },
    });
    addInput(config.editor as unknown as Record<string, any>, "view", {
        label: "View",
        options: { Schematic: "schematic", Mixed: "mixed", Production: "production" },
    });
    addInput(config.editor as unknown as Record<string, any>, "view_camera", {
        label: "View camera",
        options: { Development: "development", Hero: "hero" },
    });
    addInput(config.editor as unknown as Record<string, any>, "input_owner", {
        label: "Input owner",
        options: { Inspect: "inspect", Hero: "hero" },
    });

    // Эти существующие controls остаются в Editor Mode без изменения camera/input
    // ownership; текущая задача меняет только компоновку Map GUI.
    const developmentCameraTravel = (options.base as Record<string, any>)
        .developmentCamera as DevelopmentCameraConfig;
    const saveDevelopmentCameraTravel = () => {
        options.base.speed = developmentCameraTravel.speed;
        options.saveBase();
    };
    (folder as any).addInput(developmentCameraTravel, "speed", {
        label: "View speed",
        min: 0.01,
        max: 5000,
        step: 0.01,
    }).on("change", saveDevelopmentCameraTravel);
    (folder as any).addInput(developmentCameraTravel, "boost", {
        label: "Shift boost",
        min: 1,
        max: 20,
        step: 0.1,
    }).on("change", saveDevelopmentCameraTravel);

    addConfigSectionBlade({
        folder,
        title: "Map Display",
        accent: WORLD_MAP_ACCENT,
        info: { items: WORLD_MAP_DISPLAY_INFO },
        reset: {
            target: config as unknown as Record<string, any>,
            getDefaults: () => pickDefaults(DISPLAY_DEFAULT_KEYS),
            tooltip: "Reset Map display",
            onReset: commit,
        },
    });
    addInput(config as unknown as Record<string, any>, "show_hero", { label: "Hero marker" });
    addInput(config as unknown as Record<string, any>, "show_landmarks", { label: "Canonical landmarks" });
    addInput(config as unknown as Record<string, any>, "show_disabled_layers", { label: "Show disabled layers" });
    addInput(config as unknown as Record<string, any>, "layer_stack_enabled", { label: "Layer stack" });
    addInput(config as unknown as Record<string, any>, "layer_lift_cells", {
        label: "Layer lift, cells",
        min: -8,
        max: 8,
        step: 0.01,
    });
    addInput(config as unknown as Record<string, any>, "layer_spacing_cells", {
        label: "Layer spacing, cells",
        min: 0,
        max: 8,
        step: 0.01,
    });
    addInput(config as unknown as Record<string, any>, "refresh_interval_s", {
        label: "Refresh interval, s",
        min: 0.05,
        max: 2,
        step: 0.05,
    });

    representationFolder = folder.addFolder({
        title: "Representation",
        expanded: false,
    });
    decorateTweakpaneFolder(representationFolder, WORLD_MAP_ACCENT);
    addConfigDescriptionList({
        folder: representationFolder,
        expanded: false,
        items: WORLD_MAP_REPRESENTATION_INFO,
    });
    const seenRepresentationKeys = new Set<string>();
    representationLayers?.forEach((entry) => {
        if (!entry.key || seenRepresentationKeys.has(entry.key)) return;
        seenRepresentationKeys.add(entry.key);
        liveGroups.push(buildWorldMapOwnerGroup({
            parent: representationFolder!,
            config,
            entry,
            commit,
        }));
    });
    addConfigResetButton({
        folder: representationFolder,
        target: config as unknown as Record<string, any>,
        getDefaults: () => getWorldMapRepresentationDefaults(representationLayers),
        tooltip: "Reset descriptor Map layers and Representation presentation only",
        onReset: commit,
    });

    const runtimeFolder = folder.addFolder({
        title: "Runtime Diagnostics",
        expanded: false,
    });
    decorateTweakpaneFolder(runtimeFolder, WORLD_MAP_ACCENT);
    const runtimeMonitors = WORLD_MAP_MONITORS.filter((monitor) => (
        !DOCUMENT_MONITOR_KEYS.has(monitor.key)
    ));
    addConfigDescriptionList({
        folder: runtimeFolder,
        expanded: false,
        items: WORLD_MAP_RUNTIME_INFO,
        model: monitors,
        monitors: monitors ? runtimeMonitors : undefined,
        lazyMonitors: true,
    });
    addConfigDebugToggle({
        folder: runtimeFolder,
        model: config.runtime_overlay as unknown as Record<string, any>,
        key: "enabled",
        title: "D",
        tooltip: "Production residency diagnostics (default Off)",
        legend: createWorldMapRuntimeLegend(config, commit),
        alwaysShowLegend: true,
        propagateToAncestors: false,
        onChange: commit,
    });
    addConfigResetButton({
        folder: runtimeFolder,
        target: config as unknown as Record<string, any>,
        getDefaults: () => {
            const defaults = createWorldMapConfig();
            return {
                ...pickDefaults(RUNTIME_OVERLAY_DEFAULT_KEYS),
                runtime_overlay: defaults.runtime_overlay,
            } as unknown as Record<string, any>;
        },
        tooltip: "Reset only Map runtime diagnostics",
        onReset: commit,
    });
    const addRuntimeInput = (
        model: Record<string, any>,
        key: string,
        params: Record<string, any> = {},
    ) => (runtimeFolder as any).addInput(model, key, params).on("change", commit);
    const resolvedLayerOptions: Record<string, string> = layerOptions
        ? { ...layerOptions }
        : { All: "all" };
    if (!Object.values(resolvedLayerOptions).includes(config.selected_layer)) {
        resolvedLayerOptions[`Saved: ${config.selected_layer}`] = config.selected_layer;
    }
    addRuntimeInput(config as unknown as Record<string, any>, "selected_layer", {
        label: "Owner",
        options: resolvedLayerOptions,
    });
    addRuntimeInput(config as unknown as Record<string, any>, "show_zones", { label: "Zone bounds" });
    addRuntimeInput(config as unknown as Record<string, any>, "show_records", { label: "Record markers" });
    addRuntimeInput(config.runtime_overlay as unknown as Record<string, any>, "near", { label: "Near" });
    addRuntimeInput(config.runtime_overlay as unknown as Record<string, any>, "mid", { label: "Mid" });
    addRuntimeInput(config.runtime_overlay as unknown as Record<string, any>, "far", { label: "Far" });
    addRuntimeInput(config.runtime_overlay as unknown as Record<string, any>, "preload", { label: "Preload" });
    addRuntimeInput(config as unknown as Record<string, any>, "record_limit", {
        label: "Marker limit",
        min: 0,
        max: 8192,
        step: 32,
    });

    const setOwnerNavigationTargets = (
        targets: readonly WorldMapOwnerNavigationTarget[],
    ) => {
        ownerNavigationDisposers.splice(0).reverse().forEach((dispose) => dispose());
        const targetByKey = new Map(targets.map((target) => [target.key, target]));
        liveGroups.forEach((group) => {
            const navigation = targetByKey.get(group.key);
            if (!navigation) return;
            const handle = addTweakpaneFolderLink({
                folder: group.folder,
                target: navigation.target,
                targetAncestors: navigation.ancestors ?? [],
                tooltip: navigation.tooltip ?? "Open canonical owner settings",
                linkId: `map-owner:${group.key}`,
            });
            if (handle) ownerNavigationDisposers.push(() => handle.dispose());
        });
    };

    representationFolder.on("fold", () => {
        if (representationFolder?.expanded) refreshLive(true);
    });

    folder.on("fold", () => {
        if (folder.expanded) refreshLive(true);
    });

    return {
        folder,
        refresh: () => {
            refreshTweakpaneBindings(folder);
            refreshLive(true);
        },
        refreshLive: () => refreshLive(false),
        setOwnerNavigationTargets,
    };
}

export function buildWorldMapDocumentChunkPanel({
    folder,
    config,
    monitors,
    onChange,
    onCenterOnStart,
}: Pick<BuildWorldMapGuiOptions, "folder" | "config" | "monitors" | "onChange"> & {
    onCenterOnStart?: () => void;
}) {
    const commit = () => {
        applyWorldMapConfigInPlace(config, {});
        onChange(config);
        refreshTweakpaneBindings(folder);
    };
    const addInput = (key: string, params: Record<string, any>) => (
        (folder as any).addInput(config.document as unknown as Record<string, any>, key, params)
            .on("change", commit)
    );
    addConfigDescriptionList({
        folder,
        expanded: false,
        items: WORLD_MAP_DOCUMENT_INFO,
        model: monitors,
        monitors: monitors ? WORLD_MAP_DOCUMENT_MONITORS : undefined,
        lazyMonitors: true,
    });
    addConfigDebugToggle({
        folder,
        model: config.document_trace as unknown as Record<string, any>,
        key: "enabled",
        title: "D",
        tooltip: "Fixed document/page trace (not WorldField residency)",
        legend: createWorldMapDocumentLegend(config, commit),
        alwaysShowLegend: true,
        propagateToAncestors: false,
        onChange: commit,
    });
    addConfigResetButton({
        folder,
        target: config as unknown as Record<string, any>,
        getDefaults: () => {
            const defaults = createWorldMapConfig();
            return {
                document: defaults.document,
                document_trace: defaults.document_trace,
                page_ring_enabled: defaults.page_ring_enabled,
                page_ring: defaults.page_ring,
            } as unknown as Record<string, any>;
        },
        tooltip: "Reset Map document/page topology and its trace only",
        onReset: commit,
    });
    if (onCenterOnStart) {
        // Стартовая точка мира = hero start рецепта: документ центрируется
        // на ней, выбранной становится страница старта.
        (folder as any).addButton({ title: "Center document on World start" }).on("click", () => {
            onCenterOnStart();
            refreshTweakpaneBindings(folder);
        });
    }
    // Осевые строки покрашены по осям: X красный, Y зелёный, Z жёлтый —
    // одна схема на first cell / pages / selected.
    const AXIS_COLORS = {
        x: WORLD_MAP_COLORS.axisX,
        y: WORLD_MAP_COLORS.axisY,
        z: WORLD_MAP_COLORS.axisZ,
    } as const;
    const paintAxisLabel = (binding: any, axis: keyof typeof AXIS_COLORS) => {
        const labelEl = binding?.element?.querySelector?.(".tp-lblv_l") as HTMLElement | null;
        if (labelEl) labelEl.style.color = AXIS_COLORS[axis];
    };
    paintAxisLabel(addInput("min_cell_x", { label: "First cell X", min: -1048576, max: 1048576, step: 1 }), "x");
    paintAxisLabel(addInput("min_cell_y", { label: "First cell Y", min: -1048576, max: 1048576, step: 1 }), "y");
    paintAxisLabel(addInput("min_cell_z", { label: "First cell Z", min: -1048576, max: 1048576, step: 1 }), "z");
    addInput("page_cells", { label: "Page cells X / Z", min: 1, max: 64, step: 1 });
    addInput("page_cells_y", { label: "Page cells Y", min: 1, max: 64, step: 1 });
    paintAxisLabel(addInput("pages_x", { label: "Pages X", min: 1, max: 32, step: 1 }), "x");
    paintAxisLabel(addInput("pages_y", { label: "Pages Y", min: 1, max: 32, step: 1 }), "y");
    paintAxisLabel(addInput("pages_z", { label: "Pages Z", min: 1, max: 32, step: 1 }), "z");
    paintAxisLabel(addInput("selected_page_x", { label: "Selected page X", min: 0, max: 31, step: 1 }), "x");
    paintAxisLabel(addInput("selected_page_y", { label: "Selected page Y", min: 0, max: 31, step: 1 }), "y");
    paintAxisLabel(addInput("selected_page_z", { label: "Selected page Z", min: 0, max: 31, step: 1 }), "z");
    (folder as any).addInput(config as unknown as Record<string, any>, "page_ring_enabled", {
        label: "Detail page ring",
    }).on("change", commit);
    (folder as any).addInput(config as unknown as Record<string, any>, "page_ring", {
        label: "Ring radius, pages",
        min: 0,
        max: 3,
        step: 1,
    }).on("change", commit);
    return folder;
}

export type WorldRecipeOwnerLink = {
    target: FolderApi;
    ancestors?: FolderApi[];
    label: string;
};

export type AddWorldRecipeFolderOptions = {
    parentFolder: FolderApi;
    title?: string;
    recipe: WorldRecipeConfig;
    status: { last_action: string };
    onCommit: () => void;
    onCapture: () => void;
    onApply: () => void;
    /** Разовый телепорт мира к hero_start тем же travel-каналом, что Dock. */
    onTeleport?: () => void;
    /**
     * Hero Placement ⌖: единственный editable-adapter приложения поверх общего
     * `BaseApp.editableTransformHost`. Видимость гизмо — только эта кнопка
     * (контракт DEBUG_GIZMO_RULES); второй TransformControls запрещён.
     */
    placementGizmo?: {
        metadata: EditableTransformMetadata;
        isActive: () => boolean;
        setActive: (active: boolean) => void;
        isAvailable?: () => boolean;
        subscribe?: (sync: () => void) => () => void;
    };
    /** Ссылки `↗` секций рецепта на канонические папки владельцев. */
    ownerLinks?: {
        morph?: WorldRecipeOwnerLink;
        islands?: WorldRecipeOwnerLink;
        grass?: WorldRecipeOwnerLink;
        trees?: WorldRecipeOwnerLink;
    };
};

/** World Recipe sibling Folder: authored values plus Capture/Apply (W2.4). */
export function addWorldRecipeFolder({
    parentFolder,
    title = "World Recipe",
    recipe,
    status,
    onCommit,
    onCapture,
    onApply,
    onTeleport,
    placementGizmo,
    ownerLinks,
}: AddWorldRecipeFolderOptions) {
    const folder = parentFolder.addFolder({ title, expanded: false });
    addConfigDescriptionList({ folder, expanded: false, items: WORLD_RECIPE_INFO });
    addConfigResetButton({
        folder,
        target: recipe as unknown as Record<string, any>,
        getDefaults: () => createWorldRecipeConfig() as unknown as Record<string, any>,
        onReset: onCommit,
        tooltip: "Reset world recipe",
    });
    const commit = (ev?: { last?: boolean }) => {
        onCommit();
        // Live-режим применяет рецепт к миру сразу, но только на финальном
        // значении слайдера (event.last) — без пересборки окна на каждом тике.
        if (recipe.live_apply && ev?.last !== false) onApply();
        refreshTweakpaneBindings(folder);
    };
    const add = (
        model: Record<string, any>,
        key: string,
        params: Record<string, any> = {},
    ) => (folder as any).addInput(model, key, params).on("change", commit);
    // Пад пишет в тот же hero_start (x → x, y пада → z мира), второй state нет.
    const heroPad = { start: { x: recipe.hero_start.x, y: recipe.hero_start.z } };

    add(recipe as unknown as Record<string, any>, "name", { label: "name" });
    add(recipe as unknown as Record<string, any>, "live_apply", { label: "apply live" });
    (folder as any).addButton({ title: "Capture from world" }).on("click", () => {
        onCapture();
        heroPad.start.x = recipe.hero_start.x;
        heroPad.start.y = recipe.hero_start.z;
        refreshTweakpaneBindings(folder);
    });
    (folder as any).addButton({ title: "Apply to world" }).on("click", onApply);
    (folder as any).addMonitor(status, "last_action", { label: "last action" });

    // Секции по владельцам: цвет секции = accent владельца, ссылка `↗` ведёт к
    // его канонической папке — видно по цвету, чьё поле и где его дом.
    const ownerSection = (title: string, accent: string, link?: WorldRecipeOwnerLink) => {
        addLabeledSectionBlade({ folder, title, accent });
        if (link) {
            addTweakpaneFolderNavigationButton({
                folder,
                target: link.target,
                targetAncestors: link.ancestors ?? [],
                title: `↗ ${link.label}`,
                compact: true,
            });
        }
    };

    ownerSection("Terrain · MorphMesh", CHUNK_GUI_COLORS.morph, ownerLinks?.morph);
    add(recipe.seeds, "terrain", { label: "terrain seed", min: 1, max: 999999, step: 1 });

    ownerSection("Islands · IslandField", CHUNK_GUI_COLORS.islands, ownerLinks?.islands);
    add(recipe.seeds, "island", { label: "island seed", min: -2147483648, max: 2147483647, step: 1 });
    add(recipe.island, "density", { label: "island density", min: 0, max: 1, step: 0.01 });
    add(recipe.island, "spacing_cells", { label: "island spacing", min: 1, max: 12, step: 1 });
    add(recipe.island, "island_type", {
        label: "island type",
        options: { Balanced: "balanced", Plateau: "plateau", Spire: "spire" },
    });

    ownerSection("Grass (seed)", CHUNK_GUI_COLORS.grass, ownerLinks?.grass);
    add(recipe.seeds, "grass_density", { label: "grass seed", min: 0, max: 9999, step: 1 });

    ownerSection("Trees (seed)", CHUNK_GUI_COLORS.trees, ownerLinks?.trees);
    add(recipe.seeds, "tree_density", { label: "tree seed", min: 0, max: 999999, step: 1 });

    ownerSection("Hero start", WORLD_MAP_COLORS.hero);
    // 2D-пад старта героя: интерактивная точка Tweakpane.
    const heroPadBinding = (folder as any).addInput(heroPad, "start", {
        label: "hero start XZ pad",
        x: { step: 0.5 },
        y: { step: 0.5 },
    }).on("change", (ev: { last?: boolean }) => {
        recipe.hero_start.x = heroPad.start.x;
        recipe.hero_start.z = heroPad.start.y;
        commit(ev);
    });
    if (placementGizmo) {
        // ⌖ Hero Placement: показ/скрытие гизмо — ТОЛЬКО эта кнопка (или D Off/
        // dispose). Drag двигает живого Hero через positional constraint, а
        // canonical значение остаётся этим же hero_start.
        const gizmoHandle = registerTweakpaneEditableGizmo({
            input: heroPadBinding,
            metadata: placementGizmo.metadata,
            isActive: placementGizmo.isActive,
            setActive: placementGizmo.setActive,
            isAvailable: placementGizmo.isAvailable,
        });
        placementGizmo.subscribe?.(gizmoHandle.sync);
    }
    add(recipe.hero_start, "y", { label: "hero y", step: 0.5 });
    add(recipe.hero_start, "yaw_deg", { label: "hero yaw°", min: -180, max: 180, step: 1 });
    if (onTeleport) {
        (folder as any).addButton({ title: "Teleport world to start" }).on("click", onTeleport);
    }
    return folder;
}

export function addWorldMapGuiFolder({
    parentFolder,
    title = "Map",
    expanded = false,
    index,
    ...options
}: AddWorldMapGuiFolderOptions) {
    const folder = parentFolder.addFolder({ title, expanded, index });
    const root = buildWorldMapGui({ folder, ...options });
    return root;
}
