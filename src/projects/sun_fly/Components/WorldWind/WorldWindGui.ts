import type { FolderApi, TabApi, TabPageApi } from "tweakpane";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableBinding,
    addConfigResetButton,
    addLabeledSectionBlade,
    decorateTweakpaneFolder,
} from "../../../../base/tweakpane/TweakpaneTools";
import {
    createWorldWindConfig,
    WORLD_WIND_CONSUMER_IDS,
    type WorldWindConfig,
    type WorldWindConsumerId,
} from "./WorldWindConfig";
import {
    WORLD_WIND_BASE_INFO,
    WORLD_WIND_BRANCH_LEGEND,
    WORLD_WIND_BRANCH_TABS,
    WORLD_WIND_CONSUMER_MODE_OPTIONS,
    WORLD_WIND_CONSUMERS_INFO,
    WORLD_WIND_CONTROL_LIMITS,
    WORLD_WIND_DEBUG_INFO,
    WORLD_WIND_DEBUG_LEGEND,
    WORLD_WIND_DEBUG_SLICE_OPTIONS,
    WORLD_WIND_DEBUG_SOURCE_OPTIONS,
    WORLD_WIND_DENSITY_INFO,
    WORLD_WIND_DENSITY_MODE_OPTIONS,
    WORLD_WIND_GUI,
    WORLD_WIND_GUST_INFO,
    WORLD_WIND_NOISE_INFO,
    WORLD_WIND_ROOT_INFO,
    WORLD_WIND_RUNTIME_MONITORS,
    WORLD_WIND_VISUALIZATION_INFO,
    WORLD_WIND_VISUALIZATION_MODE_OPTIONS,
    WORLD_WIND_VISUALIZATION_QUALITY_OPTIONS,
} from "./WorldWindGuiMeta";

export const WORLD_WIND_QUICK_TARGET_IDS = {
    root: "sunfly.wind.root",
    enabled: "sunfly.wind.enabled",
    base: "sunfly.wind.base",
    cloud: "sunfly.wind.cloud",
    grass: "sunfly.wind.grass",
    surface: "sunfly.wind.surface",
    spirit: "sunfly.wind.spirit",
    trees: "sunfly.wind.trees",
    particles: "sunfly.wind.particles",
    direction: "sunfly.wind.base.direction",
    speed: "sunfly.wind.base.speed",
    gustAmount: "sunfly.wind.gust.amount",
    visualizationEnabled: "sunfly.wind.visualization.enabled",
    visualizationDensity: "sunfly.wind.visualization.density",
    debugMap: "sunfly.wind.debug.map",
} as const;

export type WorldWindQuickTargetId = typeof WORLD_WIND_QUICK_TARGET_IDS[keyof typeof WORLD_WIND_QUICK_TARGET_IDS];

export type WorldWindGuiTarget = {
    root: FolderApi;
    ancestors: FolderApi[];
    pages?: TabPageApi[];
    target: { element: HTMLElement };
};

export type WorldWindGuiRegisterTarget = (
    id: WorldWindQuickTargetId,
    registration: WorldWindGuiTarget,
) => void | (() => void);

export type WorldWindGuiChange = {
    source: string;
    commit: boolean;
};

export type WorldWindGuiReset = {
    scope: "root" | "base" | "gust" | "noise" | "density" | "consumers" | "consumer" | "visualization" | "debug";
    consumer?: WorldWindConsumerId;
};

export type InitWorldWindGuiArgs = {
    /** Если передан parent, builder сам создаёт canonical Folder `World Wind`. */
    parent?: FolderApi;
    /** Готовая canonical Folder для встраивания без дополнительного уровня. */
    folder?: FolderApi;
    navigationRoot?: FolderApi;
    parentAncestors?: readonly FolderApi[];
    config: WorldWindConfig;
    getDefaults?: () => WorldWindConfig;
    runtimeModel?: Record<string, any>;
    onChange: (change: WorldWindGuiChange) => void;
    onCommit?: (change: WorldWindGuiChange) => void;
    onReset?: (reset: WorldWindGuiReset) => void;
    registerTarget?: WorldWindGuiRegisterTarget;
};

export type WorldWindGuiHandle = {
    folder: FolderApi;
    baseFolder: FolderApi;
    consumersFolder: FolderApi;
    tabs: TabApi;
    pages: Record<(typeof WORLD_WIND_BRANCH_TABS)[number]["id"], TabPageApi>;
    consumerFolders: Record<WorldWindConsumerId, FolderApi>;
    refresh: () => void;
    /** Снимает только внешние Quick-target registrations; Pane остаётся владельцем Folder. */
    dispose: () => void;
};

type BindingHandle = {
    element: HTMLElement;
    disabled: boolean;
    hidden: boolean;
    refresh: () => void;
};

type ConsumerGuiHandles = {
    mix: BindingHandle;
    worldResponses: BindingHandle[];
};

const CONSUMER_TITLES: Record<WorldWindConsumerId, string> = {
    cloud: "Cloud Wind",
    grass: "Grass Wind",
    surface: "Surface Wind",
    spirit: "Spirit Wind",
    trees: "Tree Wind",
    particles: "Particle Wind",
};

const CONSUMER_TARGETS: Record<WorldWindConsumerId, WorldWindQuickTargetId> = {
    cloud: WORLD_WIND_QUICK_TARGET_IDS.cloud,
    grass: WORLD_WIND_QUICK_TARGET_IDS.grass,
    surface: WORLD_WIND_QUICK_TARGET_IDS.surface,
    spirit: WORLD_WIND_QUICK_TARGET_IDS.spirit,
    trees: WORLD_WIND_QUICK_TARGET_IDS.trees,
    particles: WORLD_WIND_QUICK_TARGET_IDS.particles,
};

const PARTICLE_CONSUMER_MODE_OPTIONS = {
    Off: "off",
    World: "world",
    Blend: "blend",
} as const;

function decorateBranchTabs(tabs: TabApi) {
    if (typeof document === "undefined") return;
    const buttons = Array.from(tabs.element.querySelectorAll<HTMLButtonElement>(".tp-tbiv_b"));
    WORLD_WIND_BRANCH_TABS.forEach((meta, index) => {
        const button = buttons[index];
        if (!button) return;
        button.style.borderTop = `2px solid ${meta.color}`;
        button.style.boxSizing = "border-box";
        button.title = `${meta.title}: ${meta.description}`;
    });
}

export function initWorldWindGUI(args: InitWorldWindGuiArgs): WorldWindGuiHandle {
    if (!args.parent && !args.folder) {
        throw new Error("initWorldWindGUI requires parent or folder");
    }

    const config = args.config;
    const getDefaults = args.getDefaults ?? (() => createWorldWindConfig());
    const folder = args.folder ?? args.parent!.addFolder({
        title: WORLD_WIND_GUI.folder,
        expanded: false,
    });
    const navigationRoot = args.navigationRoot ?? args.parent ?? folder;
    const folderAncestors = [...(args.parentAncestors ?? []), folder];
    const allBindings: BindingHandle[] = [];
    const targetDisposers: Array<() => void> = [];
    const consumerHandles = {} as Record<WorldWindConsumerId, ConsumerGuiHandles>;
    const consumerFolders = {} as Record<WorldWindConsumerId, FolderApi>;
    let syncState = () => undefined;
    let refresh = () => undefined;

    const notifyChange = (source: string, event?: { last?: boolean }) => {
        const change: WorldWindGuiChange = {
            source,
            commit: event?.last !== false,
        };
        args.onChange(change);
        if (change.commit) args.onCommit?.(change);
        syncState();
    };

    const notifyReset = (reset: WorldWindGuiReset) => {
        if (args.onReset) {
            args.onReset(reset);
        } else {
            const change = { source: `reset.${reset.scope}`, commit: true };
            args.onChange(change);
            args.onCommit?.(change);
        }
        refresh();
    };

    const addBinding = (
        host: FolderApi | TabPageApi,
        model: Record<string, any>,
        key: string,
        params: Record<string, any>,
        source = key,
        beforeNotify?: () => void,
    ) => {
        const binding = host.addInput(model, key, params as any) as unknown as BindingHandle & {
            on: (event: "change", cb: (change: { last?: boolean }) => void) => BindingHandle;
        };
        binding.on("change", (event) => {
            beforeNotify?.();
            notifyChange(source, event);
        });
        allBindings.push(binding);
        return binding;
    };

    const registerTarget = (
        id: WorldWindQuickTargetId,
        target: { element: HTMLElement },
        ancestors: FolderApi[],
        pages?: TabPageApi[],
    ) => {
        const disposer = args.registerTarget?.(id, {
            root: navigationRoot,
            ancestors,
            pages,
            target,
        });
        if (typeof disposer === "function") targetDisposers.push(disposer);
    };

    decorateTweakpaneFolder(folder, WORLD_WIND_GUI.accent);
    const enabledBinding = addBinding(
        folder,
        config as unknown as Record<string, any>,
        "enabled",
        { label: "enabled" },
        "enabled",
    );
    addConfigEnableBinding({
        folder,
        model: config as unknown as Record<string, any>,
        key: "enabled",
        tooltip: WORLD_WIND_GUI.folder,
        onChange: () => notifyChange("enabled.header"),
    });
    addConfigResetButton({
        folder,
        target: config as unknown as Record<string, any>,
        getDefaults: () => getDefaults() as unknown as Record<string, any>,
        tooltip: "Reset World Wind",
        onReset: () => notifyReset({ scope: "root" }),
    });
    addConfigDescriptionList({
        folder,
        expanded: false,
        items: [...WORLD_WIND_ROOT_INFO],
        model: args.runtimeModel,
        monitors: args.runtimeModel ? [...WORLD_WIND_RUNTIME_MONITORS] : undefined,
        lazyMonitors: true,
    });
    addConfigDebugToggle({
        folder,
        model: config.debug as unknown as Record<string, any>,
        key: "enabled",
        title: "D",
        tooltip: "World Wind debug",
        legend: [...WORLD_WIND_DEBUG_LEGEND, ...WORLD_WIND_BRANCH_LEGEND],
        onChange: () => notifyChange("debug.enabled"),
    });

    const baseFolder = folder.addFolder({ title: WORLD_WIND_GUI.base, expanded: true });
    decorateTweakpaneFolder(baseFolder, WORLD_WIND_GUI.accent);
    addConfigDescriptionList({ folder: baseFolder, expanded: false, items: [...WORLD_WIND_BASE_INFO] });
    addConfigResetButton({
        folder: baseFolder,
        target: config.base as unknown as Record<string, any>,
        getDefaults: () => getDefaults().base as unknown as Record<string, any>,
        tooltip: "Reset Base Air",
        onReset: () => notifyReset({ scope: "base" }),
    });
    const directionBinding = addBinding(
        baseFolder,
        config.base,
        "direction_to_deg",
        WORLD_WIND_CONTROL_LIMITS.base.direction_to_deg,
        "base.direction_to_deg",
    );
    const speedBinding = addBinding(
        baseFolder,
        config.base,
        "speed",
        WORLD_WIND_CONTROL_LIMITS.base.speed,
        "base.speed",
    );
    addBinding(
        baseFolder,
        config.base,
        "vertical_speed",
        WORLD_WIND_CONTROL_LIMITS.base.vertical_speed,
        "base.vertical_speed",
    );

    const gustFolder = folder.addFolder({ title: WORLD_WIND_GUI.gust, expanded: false });
    decorateTweakpaneFolder(gustFolder, "#ffd166");
    addBinding(gustFolder, config.gust, "enabled", { label: "enabled" }, "gust.enabled");
    addConfigEnableBinding({
        folder: gustFolder,
        model: config.gust,
        key: "enabled",
        tooltip: WORLD_WIND_GUI.gust,
        onChange: () => notifyChange("gust.enabled.header"),
    });
    addConfigDescriptionList({ folder: gustFolder, expanded: false, items: [...WORLD_WIND_GUST_INFO] });
    addConfigResetButton({
        folder: gustFolder,
        target: config.gust,
        getDefaults: () => getDefaults().gust,
        tooltip: "Reset Gusts",
        onReset: () => notifyReset({ scope: "gust" }),
    });
    const gustStrengthBinding = addBinding(gustFolder, config.gust, "strength", WORLD_WIND_CONTROL_LIMITS.gust.strength, "gust.strength");
    addBinding(gustFolder, config.gust, "seed", WORLD_WIND_CONTROL_LIMITS.gust.seed, "gust.seed");
    addBinding(gustFolder, config.gust, "scale", WORLD_WIND_CONTROL_LIMITS.gust.scale, "gust.scale");
    addBinding(gustFolder, config.gust, "vertical_scale", WORLD_WIND_CONTROL_LIMITS.gust.vertical_scale, "gust.vertical_scale");
    addBinding(gustFolder, config.gust, "speed", WORLD_WIND_CONTROL_LIMITS.gust.speed, "gust.speed");
    addBinding(gustFolder, config.gust, "sharpness", WORLD_WIND_CONTROL_LIMITS.gust.sharpness, "gust.sharpness");

    const noiseFolder = folder.addFolder({ title: WORLD_WIND_GUI.noise, expanded: false });
    decorateTweakpaneFolder(noiseFolder, "#c792ff");
    addBinding(noiseFolder, config.noise, "enabled", { label: "enabled" }, "noise.enabled");
    addConfigEnableBinding({
        folder: noiseFolder,
        model: config.noise,
        key: "enabled",
        tooltip: WORLD_WIND_GUI.noise,
        onChange: () => notifyChange("noise.enabled.header"),
    });
    addConfigDescriptionList({ folder: noiseFolder, expanded: false, items: [...WORLD_WIND_NOISE_INFO] });
    addConfigResetButton({
        folder: noiseFolder,
        target: config.noise,
        getDefaults: () => getDefaults().noise,
        tooltip: "Reset Volume Noise",
        onReset: () => notifyReset({ scope: "noise" }),
    });
    addBinding(noiseFolder, config.noise, "strength", WORLD_WIND_CONTROL_LIMITS.noise.strength, "noise.strength");
    addBinding(noiseFolder, config.noise, "vertical_strength", WORLD_WIND_CONTROL_LIMITS.noise.vertical_strength, "noise.vertical_strength");
    addBinding(noiseFolder, config.noise, "seed", WORLD_WIND_CONTROL_LIMITS.noise.seed, "noise.seed");
    addBinding(noiseFolder, config.noise, "scale", WORLD_WIND_CONTROL_LIMITS.noise.scale, "noise.scale");
    addBinding(noiseFolder, config.noise, "vertical_scale", WORLD_WIND_CONTROL_LIMITS.noise.vertical_scale, "noise.vertical_scale");
    addBinding(noiseFolder, config.noise, "speed", WORLD_WIND_CONTROL_LIMITS.noise.speed, "noise.speed");
    addBinding(noiseFolder, config.noise, "octaves", WORLD_WIND_CONTROL_LIMITS.noise.octaves, "noise.octaves");
    addBinding(noiseFolder, config.noise, "advection", WORLD_WIND_CONTROL_LIMITS.noise.advection, "noise.advection");

    const densityFolder = folder.addFolder({ title: WORLD_WIND_GUI.density, expanded: false });
    decorateTweakpaneFolder(densityFolder, "#70e39a");
    addBinding(densityFolder, config.density, "enabled", { label: "enabled" }, "density.enabled");
    addConfigEnableBinding({
        folder: densityFolder,
        model: config.density,
        key: "enabled",
        tooltip: WORLD_WIND_GUI.density,
        onChange: () => notifyChange("density.enabled.header"),
    });
    addConfigDescriptionList({ folder: densityFolder, expanded: false, items: [...WORLD_WIND_DENSITY_INFO] });
    addConfigResetButton({
        folder: densityFolder,
        target: config.density,
        getDefaults: () => getDefaults().density,
        tooltip: "Reset Wind Density",
        onReset: () => notifyReset({ scope: "density" }),
    });
    addBinding(densityFolder, config.density, "seed", WORLD_WIND_CONTROL_LIMITS.density.seed, "density.seed");
    addBinding(densityFolder, config.density, "scale", WORLD_WIND_CONTROL_LIMITS.density.scale, "density.scale");
    addBinding(densityFolder, config.density, "vertical_scale", WORLD_WIND_CONTROL_LIMITS.density.vertical_scale, "density.vertical_scale");
    addBinding(densityFolder, config.density, "speed", WORLD_WIND_CONTROL_LIMITS.density.speed, "density.speed");
    addBinding(densityFolder, config.density, "octaves", WORLD_WIND_CONTROL_LIMITS.density.octaves, "density.octaves");
    addBinding(densityFolder, config.density, "coverage", WORLD_WIND_CONTROL_LIMITS.density.coverage, "density.coverage");
    addBinding(densityFolder, config.density, "softness", WORLD_WIND_CONTROL_LIMITS.density.softness, "density.softness");
    addBinding(densityFolder, config.density, "influence", WORLD_WIND_CONTROL_LIMITS.density.influence, "density.influence");
    addBinding(densityFolder, config.density, "floor", WORLD_WIND_CONTROL_LIMITS.density.floor, "density.floor");
    addBinding(
        densityFolder,
        config.density,
        "external_mode",
        { options: WORLD_WIND_DENSITY_MODE_OPTIONS },
        "density.external_mode",
    );
    const externalMixBinding = addBinding(
        densityFolder,
        config.density,
        "external_mix",
        WORLD_WIND_CONTROL_LIMITS.density.external_mix,
        "density.external_mix",
    );

    const consumersFolder = folder.addFolder({ title: WORLD_WIND_GUI.consumers, expanded: true });
    decorateTweakpaneFolder(consumersFolder, WORLD_WIND_GUI.accent);
    addConfigDescriptionList({
        folder: consumersFolder,
        expanded: false,
        items: [...WORLD_WIND_CONSUMERS_INFO],
    });
    addConfigResetButton({
        folder: consumersFolder,
        target: config.consumers as unknown as Record<string, any>,
        getDefaults: () => getDefaults().consumers as unknown as Record<string, any>,
        tooltip: "Reset all wind branches",
        onReset: () => notifyReset({ scope: "consumers" }),
    });
    const tabs = consumersFolder.addTab({
        pages: WORLD_WIND_BRANCH_TABS.map((branch) => ({ title: branch.title })),
    });
    const pages = {} as WorldWindGuiHandle["pages"];
    WORLD_WIND_BRANCH_TABS.forEach((branch, index) => {
        pages[branch.id] = tabs.pages[index];
        addLabeledSectionBlade({
            folder: tabs.pages[index] as unknown as FolderApi,
            title: `${branch.title} — ${branch.description}`,
            accent: branch.color,
        });
    });
    decorateBranchTabs(tabs);

    const createConsumerGui = (
        id: WorldWindConsumerId,
        page: TabPageApi,
        accent: string,
    ) => {
        const consumer = config.consumers[id];
        const consumerFolder = page.addFolder({ title: CONSUMER_TITLES[id], expanded: true });
        consumerFolders[id] = consumerFolder;
        decorateTweakpaneFolder(consumerFolder, accent);
        addConfigDescriptionList({
            folder: consumerFolder,
            expanded: false,
            items: [...WORLD_WIND_CONSUMERS_INFO],
        });
        addConfigResetButton({
            folder: consumerFolder,
            target: consumer as unknown as Record<string, any>,
            getDefaults: () => getDefaults().consumers[id] as unknown as Record<string, any>,
            tooltip: `Reset ${CONSUMER_TITLES[id]}`,
            onReset: () => notifyReset({ scope: "consumer", consumer: id }),
        });
        const mode = addBinding(
            consumerFolder,
            consumer as unknown as Record<string, any>,
            "mode",
            {
                options: id === "particles"
                    ? PARTICLE_CONSUMER_MODE_OPTIONS
                    : WORLD_WIND_CONSUMER_MODE_OPTIONS,
            },
            `consumers.${id}.mode`,
        );
        const mix = addBinding(
            consumerFolder,
            consumer as unknown as Record<string, any>,
            "mix",
            WORLD_WIND_CONTROL_LIMITS.consumer.mix,
            `consumers.${id}.mix`,
        );
        const response = addBinding(consumerFolder, consumer as unknown as Record<string, any>, "response", WORLD_WIND_CONTROL_LIMITS.consumer.response, `consumers.${id}.response`);
        const gustResponse = addBinding(consumerFolder, consumer as unknown as Record<string, any>, "gust_response", WORLD_WIND_CONTROL_LIMITS.consumer.gust_response, `consumers.${id}.gust_response`);
        const noiseResponse = addBinding(consumerFolder, consumer as unknown as Record<string, any>, "noise_response", WORLD_WIND_CONTROL_LIMITS.consumer.noise_response, `consumers.${id}.noise_response`);
        const densityResponse = addBinding(consumerFolder, consumer as unknown as Record<string, any>, "density_response", WORLD_WIND_CONTROL_LIMITS.consumer.density_response, `consumers.${id}.density_response`);
        const verticalResponse = addBinding(consumerFolder, consumer as unknown as Record<string, any>, "vertical_response", WORLD_WIND_CONTROL_LIMITS.consumer.vertical_response, `consumers.${id}.vertical_response`);
        consumerHandles[id] = {
            mix,
            worldResponses: [response, gustResponse, noiseResponse, densityResponse, verticalResponse],
        };
        if (id === "trees") {
            mode.disabled = true;
            mix.disabled = true;
            consumerHandles[id].worldResponses.forEach((binding) => {
                binding.disabled = true;
            });
        }
        registerTarget(
            CONSUMER_TARGETS[id],
            consumerFolder,
            [...folderAncestors, consumersFolder, consumerFolder],
            [page],
        );
    };

    WORLD_WIND_BRANCH_TABS.forEach((branch) => {
        const page = pages[branch.id];
        branch.consumers.forEach((id) => createConsumerGui(id, page, branch.color));
    });

    const particlesPage = pages.particles;
    const visualizationFolder = particlesPage.addFolder({ title: WORLD_WIND_GUI.visualization, expanded: true });
    decorateTweakpaneFolder(visualizationFolder, WORLD_WIND_BRANCH_TABS[4].color);
    const visualizationEnabledBinding = addBinding(
        visualizationFolder,
        config.visualization,
        "enabled",
        { label: "enabled" },
        "visualization.enabled",
    );
    addConfigEnableBinding({
        folder: visualizationFolder,
        model: config.visualization,
        key: "enabled",
        tooltip: WORLD_WIND_GUI.visualization,
        onChange: () => notifyChange("visualization.enabled.header"),
    });
    addConfigDescriptionList({
        folder: visualizationFolder,
        expanded: false,
        items: [...WORLD_WIND_VISUALIZATION_INFO],
    });
    addConfigResetButton({
        folder: visualizationFolder,
        target: config.visualization,
        getDefaults: () => getDefaults().visualization,
        tooltip: "Reset Wind Visualization",
        onReset: () => notifyReset({ scope: "visualization" }),
    });
    addBinding(visualizationFolder, config.visualization, "mode", { options: WORLD_WIND_VISUALIZATION_MODE_OPTIONS }, "visualization.mode");
    addBinding(visualizationFolder, config.visualization, "quality", { options: WORLD_WIND_VISUALIZATION_QUALITY_OPTIONS }, "visualization.quality");
    const countBinding = addBinding(visualizationFolder, config.visualization, "count", WORLD_WIND_CONTROL_LIMITS.visualization.count, "visualization.count");
    addBinding(visualizationFolder, config.visualization, "size", WORLD_WIND_CONTROL_LIMITS.visualization.size, "visualization.size");
    addBinding(visualizationFolder, config.visualization, "opacity", WORLD_WIND_CONTROL_LIMITS.visualization.opacity, "visualization.opacity");
    addBinding(visualizationFolder, config.visualization, "streak_length", WORLD_WIND_CONTROL_LIMITS.visualization.streak_length, "visualization.streak_length");
    addBinding(visualizationFolder, config.visualization, "window_chunks", WORLD_WIND_CONTROL_LIMITS.visualization.window_chunks, "visualization.window_chunks");
    addBinding(visualizationFolder, config.visualization, "min_height", WORLD_WIND_CONTROL_LIMITS.visualization.min_height, "visualization.min_height");
    addBinding(visualizationFolder, config.visualization, "max_height", WORLD_WIND_CONTROL_LIMITS.visualization.max_height, "visualization.max_height");
    const visualizationDensityBinding = addBinding(visualizationFolder, config.visualization, "density_response", WORLD_WIND_CONTROL_LIMITS.visualization.density_response, "visualization.density_response");
    addBinding(visualizationFolder, config.visualization, "speed_response", WORLD_WIND_CONTROL_LIMITS.visualization.speed_response, "visualization.speed_response");
    addBinding(visualizationFolder, config.visualization, "color_low", { view: "color" }, "visualization.color_low");
    addBinding(visualizationFolder, config.visualization, "color_high", { view: "color" }, "visualization.color_high");

    const debugFolder = particlesPage.addFolder({ title: WORLD_WIND_GUI.debug, expanded: false });
    decorateTweakpaneFolder(debugFolder, "#ff7b72");
    addConfigDescriptionList({ folder: debugFolder, expanded: false, items: [...WORLD_WIND_DEBUG_INFO] });
    addConfigResetButton({
        folder: debugFolder,
        target: config.debug as unknown as Record<string, any>,
        getDefaults: () => getDefaults().debug as unknown as Record<string, any>,
        tooltip: "Reset Wind Map",
        onReset: () => notifyReset({ scope: "debug" }),
    });
    const debugMapBinding = addBinding(
        debugFolder,
        config.debug,
        "map_enabled",
        { label: "map_enabled" },
        "debug.map_enabled",
        () => {
            // The map is a debug view of the canonical field, so enabling it
            // from TwinPeek must have the same owner semantics as Quick WND.
            if (config.debug.map_enabled) config.debug.enabled = true;
        },
    );
    addBinding(debugFolder, config.debug, "source", { options: WORLD_WIND_DEBUG_SOURCE_OPTIONS }, "debug.source");
    addBinding(debugFolder, config.debug, "slice", { options: WORLD_WIND_DEBUG_SLICE_OPTIONS }, "debug.slice");
    const debugSliceHeightBinding = addBinding(debugFolder, config.debug, "slice_height", WORLD_WIND_CONTROL_LIMITS.debug.slice_height, "debug.slice_height");
    addBinding(debugFolder, config.debug, "grid_xz", WORLD_WIND_CONTROL_LIMITS.debug.grid_xz, "debug.grid_xz");
    addBinding(debugFolder, config.debug, "grid_y", WORLD_WIND_CONTROL_LIMITS.debug.grid_y, "debug.grid_y");
    addBinding(debugFolder, config.debug, "vector_scale", WORLD_WIND_CONTROL_LIMITS.debug.vector_scale, "debug.vector_scale");

    syncState = () => {
        externalMixBinding.disabled = config.density.external_mode === "ignore";
        countBinding.disabled = config.visualization.quality !== "custom";
        debugSliceHeightBinding.disabled = config.debug.slice !== "custom";
        WORLD_WIND_CONSUMER_IDS.forEach((id) => {
            const consumer = config.consumers[id];
            const handles = consumerHandles[id];
            if (id === "trees") return;
            handles.mix.disabled = consumer.mode !== "blend";
            const worldUnavailable = consumer.mode === "off" || consumer.mode === "local";
            handles.worldResponses.forEach((binding) => { binding.disabled = worldUnavailable; });
        });
    };
    refresh = () => {
        allBindings.forEach((binding) => binding.refresh());
        syncState();
    };

    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.root, folder, folderAncestors);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.enabled, enabledBinding, folderAncestors);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.base, baseFolder, [...folderAncestors, baseFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.direction, directionBinding, [...folderAncestors, baseFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.speed, speedBinding, [...folderAncestors, baseFolder]);
    registerTarget(WORLD_WIND_QUICK_TARGET_IDS.gustAmount, gustStrengthBinding, [...folderAncestors, gustFolder]);
    registerTarget(
        WORLD_WIND_QUICK_TARGET_IDS.visualizationEnabled,
        visualizationEnabledBinding,
        [...folderAncestors, consumersFolder, visualizationFolder],
        [particlesPage],
    );
    registerTarget(
        WORLD_WIND_QUICK_TARGET_IDS.visualizationDensity,
        visualizationDensityBinding,
        [...folderAncestors, consumersFolder, visualizationFolder],
        [particlesPage],
    );
    registerTarget(
        WORLD_WIND_QUICK_TARGET_IDS.debugMap,
        debugMapBinding,
        [...folderAncestors, consumersFolder, debugFolder],
        [particlesPage],
    );
    refresh();

    return {
        folder,
        baseFolder,
        consumersFolder,
        tabs,
        pages,
        consumerFolders,
        refresh,
        dispose: () => {
            targetDisposers.splice(0).forEach((dispose) => dispose());
        },
    };
}
