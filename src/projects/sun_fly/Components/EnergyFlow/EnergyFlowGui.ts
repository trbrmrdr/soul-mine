import { Vector3 } from "three";
import type { FolderApi } from "tweakpane";

import {
    GPU_ROUTE_PARTICLE_MAX_BUDGET,
    GPU_ROUTE_PARTICLE_MIN_BUDGET,
} from "../../../../base/particles";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    addTweakpaneFolderLink,
    decorateTweakpaneFolder,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

import type { EnergyFlow } from "./EnergyFlow";
import type { EnergyFlowParticleProjection } from "./EnergyFlowParticleProjection";
import {
    ENERGY_FLOW_MAX_CLUSTER_CAPACITY,
    ENERGY_FLOW_MAX_NEAREST_POOL_SIZE,
    ENERGY_FLOW_MIN_CLUSTER_CAPACITY,
    createEnergyFlowConfigDefaults,
    type EnergyFlowConfig,
    type EnergyFlowDebugGroupKey,
} from "./EnergyFlowConfig";
import {
    ENERGY_FLOW_ASSIGNMENT_INFO,
    ENERGY_FLOW_ASSIGNMENT_MONITORS,
    ENERGY_FLOW_BLADE_TRANSFER_INFO,
    ENERGY_FLOW_BLADE_TRANSFER_MONITORS,
    ENERGY_FLOW_CAPTURE_INFO,
    ENERGY_FLOW_CAPTURE_MONITORS,
    ENERGY_FLOW_CHARGE_INFO,
    ENERGY_FLOW_CHARGE_MONITORS,
    ENERGY_FLOW_CLUSTER_MONITORS,
    ENERGY_FLOW_CLUSTERS_INFO,
    ENERGY_FLOW_DEBUG_LEGENDS,
    ENERGY_FLOW_GUI,
    ENERGY_FLOW_PARTICLE_APPEARANCE_INFO,
    ENERGY_FLOW_PARTICLE_INFO,
    ENERGY_FLOW_PARTICLE_MONITORS,
    ENERGY_FLOW_PARTICLE_MOTION_INFO,
    ENERGY_FLOW_ROOT_INFO,
    ENERGY_FLOW_ROUTE_MONITORS,
    ENERGY_FLOW_ROUTES_INFO,
} from "./EnergyFlowGuiMeta";
import {
    ENERGY_CLUSTER_STATE_COUNT,
    ENERGY_CLUSTER_STATE_NAMES,
    EnergyClusterState,
    type EnergyClusterView,
} from "./EnergyFlowTypes";

export type EnergyFlowGuiFolderHandle = {
    readonly folder: FolderApi;
    /** Уже полный путь к target; composition host не должен дополнять его повторно. */
    readonly ancestors?: readonly FolderApi[];
    readonly beforeReveal?: () => void;
};

/**
 * Structural read contract canonical Grass owner. Он намеренно не импортирует
 * Grass: EnergyFlow GUI остаётся composition-слоем, а не runtime-зависимостью.
 */
export type EnergyFlowGuiGrassSurfaceSource = {
    readonly available: boolean;
    readonly unavailableReason: string | null;
    getSnapshot(): Readonly<{
        transfer: Readonly<{
            durationSeconds: number;
            flow: string;
            meetAt: number;
        }>;
        contact: Readonly<{
            available: boolean;
            active: boolean;
            unavailableReason: string | null;
            radius: number;
            pressure: number;
            strength: number;
            speed: number;
        }>;
    }>;
};

export type EnergyFlowGuiCommitReason =
    | "enable"
    | "reset.owner"
    | `debug.${EnergyFlowDebugGroupKey}`
    | `reset.${EnergyFlowDebugGroupKey}`
    | "clusters"
    | "assignment"
    | "routes"
    | "particles"
    | "reset.particles"
    | "reset.particle_appearance"
    | "reset.particle_motion"
    | "charge";

export type AddEnergyFlowGuiOptions = {
    parent: FolderApi;
    runtime: EnergyFlow;
    particleProjection?: EnergyFlowParticleProjection | null;
    /** Единственный owner save-path; builder не пишет storage самостоятельно. */
    onCommit: (reason: EnergyFlowGuiCommitReason) => void;
    grassSurface?: EnergyFlowGuiGrassSurfaceSource | null;
    grassContactGui?: EnergyFlowGuiFolderHandle | null;
    grassTransferGui?: EnergyFlowGuiFolderHandle | null;
    expanded?: boolean;
};

export type EnergyFlowGuiControl = {
    readonly folder: FolderApi;
    refresh(): void;
    dispose(): void;
};

function createClusterViewScratch(): EnergyClusterView {
    return {
        active: false,
        slot: 0,
        id: { chunkX: 0, chunkZ: 0, clusterIndex: 0 },
        idHash: 0,
        state: EnergyClusterState.WAITING,
        stateProgress: 0,
        sourcePosition: new Vector3(),
        targetPosition: new Vector3(),
        hasTarget: false,
        target: { chunkX: 0, chunkZ: 0, candidateIndex: -1, topologyRevision: 0 },
        bladeFlow: "tip_to_root",
        meetAt: 1,
        energy: 0,
    };
}

/** Stable getter-model: Tweakpane monitors read it only while their local Info is open. */
class EnergyFlowGuiReadModel {
    private readonly _runtime: EnergyFlow;
    private readonly _grassSurface: EnergyFlowGuiGrassSurfaceSource | null;
    private readonly _particleProjection: EnergyFlowParticleProjection | null;
    private readonly _clusterScratch = createClusterViewScratch();
    private _clusterMetricSeconds = Number.NaN;
    private _clusterMetricActive = -1;
    private _clusterMetricCapacity = -1;
    private _stateProgress = 0;
    private _dominantState = "waiting";

    constructor(
        runtime: EnergyFlow,
        grassSurface: EnergyFlowGuiGrassSurfaceSource | null,
        particleProjection: EnergyFlowParticleProjection | null,
    ) {
        this._runtime = runtime;
        this._grassSurface = grassSurface;
        this._particleProjection = particleProjection;
    }

    get capture_source() {
        if (!this._grassSurface) {
            return this._runtime.runtimeState.contactAvailable
                ? "EnergyFlow contact port"
                : "contact source not published";
        }
        const contact = this._grassSurface.getSnapshot().contact;
        if (contact.available) return "Grass Interaction";
        return contact.unavailableReason
            ?? this._grassSurface.unavailableReason
            ?? "Grass contact unavailable";
    }

    get capture_state() {
        const contact = this._grassSurface?.getSnapshot().contact;
        if (contact) {
            if (!contact.available) return "unavailable";
            return contact.active ? "active" : "idle";
        }
        const state = this._runtime.runtimeState;
        if (!state.contactAvailable) return "unavailable";
        return state.contactActive ? "active" : "idle";
    }

    get capture_radius() {
        const contact = this._grassSurface?.getSnapshot().contact;
        if (contact) return contact.available ? contact.radius : 0;
        const state = this._runtime.runtimeState;
        return state.contactAvailable ? state.touchRadius : 0;
    }

    get capture_pressure() {
        const contact = this._grassSurface?.getSnapshot().contact;
        if (contact) return contact.available ? contact.strength : 0;
        const state = this._runtime.runtimeState;
        return state.contactAvailable ? state.contactPressure : 0;
    }

    get capture_speed() {
        const contact = this._grassSurface?.getSnapshot().contact;
        if (contact) return contact.available ? contact.speed : 0;
        const state = this._runtime.runtimeState;
        return state.contactAvailable ? state.contactSpeed : 0;
    }

    get active_count() {
        return this._runtime.getActiveClusterCount();
    }

    get active_ratio() {
        const capacity = this._runtime.getClusterCapacity();
        return capacity > 0 ? this._runtime.getActiveClusterCount() / capacity : 0;
    }

    get dominant_state() {
        this._syncClusterMetrics();
        return this._dominantState;
    }

    get state_progress() {
        this._syncClusterMetrics();
        return this._stateProgress;
    }

    get assigning_count() {
        return this._runtime.getStateCount(EnergyClusterState.ASSIGNING);
    }

    get assignment_failures() {
        return this._runtime.runtimeState.assignmentFailures;
    }

    get dropped_wakes() {
        return this._runtime.runtimeState.droppedWakeRequests;
    }

    get route_count() {
        return this._runtime.getStateCount(EnergyClusterState.TRANSIT_TO_BLADE);
    }

    get transfer_source() {
        return this._grassSurface ? "Grass Energy Transfer" : "Grass transfer not connected";
    }

    get transfer_duration() {
        return this._grassSurface?.getSnapshot().transfer.durationSeconds ?? Number.NaN;
    }

    get transfer_flow() {
        return this._grassSurface?.getSnapshot().transfer.flow ?? "unavailable";
    }

    get transfer_meet_at() {
        return this._grassSurface?.getSnapshot().transfer.meetAt ?? Number.NaN;
    }

    get blade_transfer_count() {
        return this._runtime.getStateCount(EnergyClusterState.BLADE_TRANSFER);
    }

    get stored_energy() {
        return this._runtime.runtimeState.storedEnergy;
    }

    get total_credited() {
        return this._runtime.runtimeState.totalCreditedEnergy;
    }

    get charge_progress() {
        return this._runtime.getChargeProgress();
    }

    get boost_ready() {
        return this._runtime.config.enabled
            ? this._runtime.hasEnergy(this._runtime.config.charge.boost_cost) ? "ready" : "needs energy"
            : "legacy · unlimited";
    }

    get particle_status() {
        const particleRuntime = this._particleProjection?.runtime;
        if (!particleRuntime) return "projection not attached";
        if (!particleRuntime.supported) return particleRuntime.unavailableReason ?? "unsupported";
        if (!this._runtime.config.enabled) return "Energy Flow off";
        if (!this._runtime.config.particles.enabled) return "projection off";
        if (!particleRuntime.sourceAvailable) return particleRuntime.unavailableReason ?? "source unavailable";
        return particleRuntime.drawCalls > 0 ? "visible · one pool" : "ready · empty";
    }

    get particle_active_routes() {
        return this._particleProjection?.runtime.activeRoutes ?? 0;
    }

    get particle_active_points() {
        return this._particleProjection?.runtime.activeParticles ?? 0;
    }

    get particle_draw_calls() {
        return this._particleProjection?.runtime.drawCalls ?? 0;
    }

    get particle_upload_kib() {
        return (this._particleProjection?.runtime.uploadBytes ?? 0) / 1024;
    }

    get particle_resource_builds() {
        return this._particleProjection?.runtime.resourceBuilds ?? 0;
    }

    get particle_burst_event() {
        return Math.max(0, this._particleProjection?.source.lastBurstEventId ?? 0);
    }

    get particle_burst_progress() {
        return this._particleProjection?.source.burstProgress ?? 1;
    }

    private _syncClusterMetrics() {
        const simulationSeconds = this._runtime.runtimeState.simulationSeconds;
        const activeCount = this._runtime.getActiveClusterCount();
        const capacity = this._runtime.getClusterCapacity();
        if (
            simulationSeconds === this._clusterMetricSeconds
            && activeCount === this._clusterMetricActive
            && capacity === this._clusterMetricCapacity
        ) return;

        this._clusterMetricSeconds = simulationSeconds;
        this._clusterMetricActive = activeCount;
        this._clusterMetricCapacity = capacity;
        if (activeCount <= 0) {
            this._stateProgress = 0;
            this._dominantState = "waiting";
            return;
        }

        let progressSum = 0;
        let sampled = 0;
        for (let slot = 0; slot < capacity; slot++) {
            if (!this._runtime.readCluster(slot, this._clusterScratch) || !this._clusterScratch.active) continue;
            progressSum += this._clusterScratch.stateProgress;
            sampled++;
        }
        this._stateProgress = sampled > 0 ? progressSum / sampled : 0;

        let dominantState = EnergyClusterState.WAKING;
        let dominantCount = -1;
        for (let state = EnergyClusterState.WAKING; state < ENERGY_CLUSTER_STATE_COUNT; state++) {
            const count = this._runtime.getStateCount(state);
            if (count <= dominantCount) continue;
            dominantCount = count;
            dominantState = state;
        }
        this._dominantState = ENERGY_CLUSTER_STATE_NAMES[dominantState] ?? "unknown";
    }
}

function addDebugToggle({
    folder,
    config,
    group,
    commit,
}: {
    folder: FolderApi;
    config: EnergyFlowConfig;
    group: EnergyFlowDebugGroupKey;
    commit: (reason: EnergyFlowGuiCommitReason) => void;
}) {
    addConfigDebugToggle({
        folder,
        model: config.debug[group] as unknown as Record<string, any>,
        key: "enabled",
        tooltip: `Show ${ENERGY_FLOW_GUI.groups[group].title} sparse gizmo`,
        legend: ENERGY_FLOW_DEBUG_LEGENDS[group],
        onChange: () => commit(`debug.${group}`),
    });
}

function addCanonicalOwnerLink(
    folder: FolderApi,
    handle: EnergyFlowGuiFolderHandle | null | undefined,
    id: string,
    tooltip: string,
) {
    if (!handle) return null;
    return addTweakpaneFolderLink({
        folder,
        target: handle.folder,
        targetAncestors: handle.ancestors ? [...handle.ancestors] : [],
        beforeReveal: handle.beforeReveal,
        title: "↗",
        tooltip,
        linkId: id,
    });
}

/**
 * Строит единственную GUI-проекцию EnergyFlow. Runtime не получает FolderApi и
 * не знает о concrete Grass; App передаёт canonical handles после сборки Grass GUI.
 */
export function addEnergyFlowGui({
    parent,
    runtime,
    particleProjection = null,
    onCommit,
    grassSurface = null,
    grassContactGui = null,
    grassTransferGui = null,
    expanded = false,
}: AddEnergyFlowGuiOptions): EnergyFlowGuiControl {
    const config = runtime.config;
    const defaults = createEnergyFlowConfigDefaults;
    const readModel = new EnergyFlowGuiReadModel(runtime, grassSurface, particleProjection);
    const monitorModel = readModel as unknown as Record<string, any>;
    const disposers: Array<() => void> = [];
    const folder = parent.addFolder({ title: ENERGY_FLOW_GUI.folder, expanded });
    decorateTweakpaneFolder(folder, ENERGY_FLOW_GUI.accent);

    const commit = (reason: EnergyFlowGuiCommitReason) => {
        runtime.applyConfig();
        particleProjection?.applyEnergyFlowConfig();
        onCommit(reason);
    };
    const commitFinal = (reason: EnergyFlowGuiCommitReason) => (event?: { last?: boolean }) => {
        if (event?.last === false) return;
        commit(reason);
    };
    const applyParticleChange = (reason: EnergyFlowGuiCommitReason) => (event?: { last?: boolean }) => {
        runtime.applyConfig();
        particleProjection?.applyEnergyFlowConfig();
        if (event?.last === false) return;
        onCommit(reason);
    };

    addConfigEnableToggle({
        folder,
        getEnabled: () => config.enabled,
        setEnabled: (enabled) => {
            config.enabled = enabled;
            commit("enable");
        },
        tooltip: "Enable logical Grass → Bird energy flow (default Off)",
    });
    addConfigDescriptionList({ folder, expanded: false, items: ENERGY_FLOW_ROOT_INFO });
    addConfigResetButton({
        folder,
        target: config as unknown as Record<string, any>,
        getDefaults: () => defaults() as unknown as Record<string, any>,
        tooltip: "Reset all Energy Flow settings",
        onReset: () => commit("reset.owner"),
    });

    const capture = folder.addFolder({
        title: ENERGY_FLOW_GUI.groups.capture.title,
        expanded: false,
    });
    decorateTweakpaneFolder(capture, ENERGY_FLOW_GUI.groups.capture.accent);
    addConfigDescriptionList({
        folder: capture,
        expanded: false,
        items: ENERGY_FLOW_CAPTURE_INFO,
        model: monitorModel,
        monitors: ENERGY_FLOW_CAPTURE_MONITORS,
        lazyMonitors: true,
        includeGraphs: true,
    });
    addDebugToggle({ folder: capture, config, group: "capture", commit });
    addConfigResetButton({
        folder: capture,
        target: config.debug.capture as unknown as Record<string, any>,
        getDefaults: () => defaults().debug.capture,
        tooltip: "Reset Capture debug",
        onReset: () => commit("reset.capture"),
    });
    const contactLink = addCanonicalOwnerLink(
        capture,
        grassContactGui,
        "energy-flow:grass-contact",
        "Open canonical Grass actor contact settings",
    );
    if (contactLink) disposers.push(() => contactLink.dispose());

    const clusters = folder.addFolder({
        title: ENERGY_FLOW_GUI.groups.clusters.title,
        expanded: false,
    });
    decorateTweakpaneFolder(clusters, ENERGY_FLOW_GUI.groups.clusters.accent);
    addConfigDescriptionList({
        folder: clusters,
        expanded: false,
        items: ENERGY_FLOW_CLUSTERS_INFO,
        model: monitorModel,
        monitors: ENERGY_FLOW_CLUSTER_MONITORS,
        lazyMonitors: true,
        includeGraphs: true,
    });
    addDebugToggle({ folder: clusters, config, group: "clusters", commit });
    const clusterResetTarget = {
        get capacity() { return config.clusters.capacity; },
        set capacity(value: number) { config.clusters.capacity = value; },
        get wake_interval_s() { return config.clusters.wake_interval_s; },
        set wake_interval_s(value: number) { config.clusters.wake_interval_s = value; },
        get wake_batch() { return config.clusters.wake_batch; },
        set wake_batch(value: number) { config.clusters.wake_batch = value; },
        get energy_per_cluster() { return config.clusters.energy_per_cluster; },
        set energy_per_cluster(value: number) { config.clusters.energy_per_cluster = value; },
        get waking_s() { return config.timing.waking_s; },
        set waking_s(value: number) { config.timing.waking_s = value; },
    } as unknown as Record<string, any>;
    addConfigResetButton({
        folder: clusters,
        target: clusterResetTarget,
        getDefaults: () => ({ ...defaults().clusters, waking_s: defaults().timing.waking_s }),
        tooltip: "Reset logical cluster pool and wake cadence",
        onReset: () => commit("reset.clusters"),
    });
    clusters.addInput(config.clusters, "capacity", {
        min: ENERGY_FLOW_MIN_CLUSTER_CAPACITY,
        max: ENERGY_FLOW_MAX_CLUSTER_CAPACITY,
        step: 1,
    }).on("change", commitFinal("clusters"));
    clusters.addInput(config.clusters, "wake_interval_s", { min: 0.01, max: 5, step: 0.01 })
        .on("change", commitFinal("clusters"));
    clusters.addInput(config.clusters, "wake_batch", { min: 1, max: 16, step: 1 })
        .on("change", commitFinal("clusters"));
    clusters.addInput(config.clusters, "energy_per_cluster", { min: 0, max: 1000, step: 0.001 })
        .on("change", commitFinal("clusters"));
    clusters.addInput(config.timing, "waking_s", { min: 0, max: 60, step: 0.01 })
        .on("change", commitFinal("clusters"));

    const assignment = folder.addFolder({
        title: ENERGY_FLOW_GUI.groups.assignment.title,
        expanded: false,
    });
    decorateTweakpaneFolder(assignment, ENERGY_FLOW_GUI.groups.assignment.accent);
    addConfigDescriptionList({
        folder: assignment,
        expanded: false,
        items: ENERGY_FLOW_ASSIGNMENT_INFO,
        model: monitorModel,
        monitors: ENERGY_FLOW_ASSIGNMENT_MONITORS,
        lazyMonitors: true,
    });
    addDebugToggle({ folder: assignment, config, group: "assignment", commit });
    const assignmentResetTarget = {
        get search_radius() { return config.assignment.search_radius; },
        set search_radius(value: number) { config.assignment.search_radius = value; },
        get nearest_pool_size() { return config.assignment.nearest_pool_size; },
        set nearest_pool_size(value: number) { config.assignment.nearest_pool_size = value; },
        get retry_interval_s() { return config.assignment.retry_interval_s; },
        set retry_interval_s(value: number) { config.assignment.retry_interval_s = value; },
        get assigning_timeout_s() { return config.timing.assigning_timeout_s; },
        set assigning_timeout_s(value: number) { config.timing.assigning_timeout_s = value; },
    } as unknown as Record<string, any>;
    addConfigResetButton({
        folder: assignment,
        target: assignmentResetTarget,
        getDefaults: () => ({
            ...defaults().assignment,
            assigning_timeout_s: defaults().timing.assigning_timeout_s,
        }),
        tooltip: "Reset target search and assignment timing",
        onReset: () => commit("reset.assignment"),
    });
    assignment.addInput(config.assignment, "search_radius", { min: 0.05, max: 1000, step: 0.01 })
        .on("change", commitFinal("assignment"));
    assignment.addInput(config.assignment, "nearest_pool_size", {
        min: 1,
        max: ENERGY_FLOW_MAX_NEAREST_POOL_SIZE,
        step: 1,
    }).on("change", commitFinal("assignment"));
    assignment.addInput(config.assignment, "retry_interval_s", { min: 0.01, max: 10, step: 0.01 })
        .on("change", commitFinal("assignment"));
    assignment.addInput(config.timing, "assigning_timeout_s", { min: 0, max: 60, step: 0.01 })
        .on("change", commitFinal("assignment"));

    const routes = folder.addFolder({
        title: ENERGY_FLOW_GUI.groups.routes.title,
        expanded: false,
    });
    decorateTweakpaneFolder(routes, ENERGY_FLOW_GUI.groups.routes.accent);
    addConfigDescriptionList({
        folder: routes,
        expanded: false,
        items: ENERGY_FLOW_ROUTES_INFO,
        model: monitorModel,
        monitors: ENERGY_FLOW_ROUTE_MONITORS,
        lazyMonitors: true,
    });
    addDebugToggle({ folder: routes, config, group: "routes", commit });
    addConfigResetButton({
        folder: routes,
        target: config.timing.route_duration_s as unknown as Record<string, any>,
        getDefaults: () => defaults().timing.route_duration_s,
        tooltip: "Reset canonical Energy Flow route interval",
        onReset: () => commit("reset.routes"),
    });
    routes.addInput(config.timing, "route_duration_s", { min: 0, max: 60, step: 0.01 })
        .on("change", commitFinal("routes"));

    const bladeTransfer = folder.addFolder({
        title: ENERGY_FLOW_GUI.groups.blade_transfer.title,
        expanded: false,
    });
    decorateTweakpaneFolder(bladeTransfer, ENERGY_FLOW_GUI.groups.blade_transfer.accent);
    addConfigDescriptionList({
        folder: bladeTransfer,
        expanded: false,
        items: ENERGY_FLOW_BLADE_TRANSFER_INFO,
        model: monitorModel,
        monitors: ENERGY_FLOW_BLADE_TRANSFER_MONITORS,
        lazyMonitors: true,
    });
    addDebugToggle({ folder: bladeTransfer, config, group: "blade_transfer", commit });
    addConfigResetButton({
        folder: bladeTransfer,
        target: config.debug.blade_transfer as unknown as Record<string, any>,
        getDefaults: () => defaults().debug.blade_transfer,
        tooltip: "Reset Blade Transfer debug",
        onReset: () => commit("reset.blade_transfer"),
    });
    const transferLink = addCanonicalOwnerLink(
        bladeTransfer,
        grassTransferGui,
        "energy-flow:grass-transfer",
        "Open canonical Grass Energy Transfer settings",
    );
    if (transferLink) disposers.push(() => transferLink.dispose());

    const particles = folder.addFolder({
        title: ENERGY_FLOW_GUI.groups.particles.title,
        expanded: false,
    });
    decorateTweakpaneFolder(particles, ENERGY_FLOW_GUI.groups.particles.accent);
    addConfigEnableToggle({
        folder: particles,
        getEnabled: () => config.particles.enabled,
        setEnabled: (enabled) => {
            config.particles.enabled = enabled;
            commit("particles");
        },
        tooltip: "Enable the shared one-draw GPU projection without changing gameplay",
    });
    addConfigDescriptionList({
        folder: particles,
        expanded: false,
        items: ENERGY_FLOW_PARTICLE_INFO,
        model: monitorModel,
        monitors: ENERGY_FLOW_PARTICLE_MONITORS,
        lazyMonitors: true,
    });
    addConfigResetButton({
        folder: particles,
        target: config.particles as unknown as Record<string, any>,
        getDefaults: () => defaults().particles as unknown as Record<string, any>,
        tooltip: "Reset the complete Energy Flow particle projection",
        onReset: () => commit("reset.particles"),
    });

    const particleAppearance = particles.addFolder({ title: "Appearance & Budget", expanded: false });
    addConfigDescriptionList({
        folder: particleAppearance,
        expanded: false,
        items: ENERGY_FLOW_PARTICLE_APPEARANCE_INFO,
    });
    const appearanceResetTarget = {
        get budget() { return config.particles.budget; },
        set budget(value: number) { config.particles.budget = value; },
        get pointSizePx() { return config.particles.style.pointSizePx; },
        set pointSizePx(value: number) { config.particles.style.pointSizePx = value; },
        get opacity() { return config.particles.style.opacity; },
        set opacity(value: number) { config.particles.style.opacity = value; },
        get routeColor() { return config.particles.style.routeColor; },
        set routeColor(value: string | number) { config.particles.style.routeColor = value; },
        get collectorColor() { return config.particles.style.collectorColor; },
        set collectorColor(value: string | number) { config.particles.style.collectorColor = value; },
        get haloColor() { return config.particles.style.haloColor; },
        set haloColor(value: string | number) { config.particles.style.haloColor = value; },
        get burstColor() { return config.particles.style.burstColor; },
        set burstColor(value: string | number) { config.particles.style.burstColor = value; },
        get renderOrder() { return config.particles.style.renderOrder; },
        set renderOrder(value: number) { config.particles.style.renderOrder = value; },
    } as unknown as Record<string, any>;
    addConfigResetButton({
        folder: particleAppearance,
        target: appearanceResetTarget,
        getDefaults: () => {
            const particleDefaults = defaults().particles;
            return { budget: particleDefaults.budget, ...particleDefaults.style };
        },
        tooltip: "Reset particle budget, size, opacity and colors",
        onReset: () => commit("reset.particle_appearance"),
    });
    particleAppearance.addInput(config.particles, "budget", {
        min: GPU_ROUTE_PARTICLE_MIN_BUDGET,
        max: GPU_ROUTE_PARTICLE_MAX_BUDGET,
        step: 1,
    }).on("change", applyParticleChange("particles"));
    particleAppearance.addInput(config.particles.style, "pointSizePx", {
        label: "point size, px",
        min: 0,
        max: 64,
        step: 0.1,
    }).on("change", applyParticleChange("particles"));
    particleAppearance.addInput(config.particles.style, "opacity", { min: 0, max: 1, step: 0.01 })
        .on("change", applyParticleChange("particles"));
    particleAppearance.addInput(config.particles.style, "routeColor", { label: "route" })
        .on("change", applyParticleChange("particles"));
    particleAppearance.addInput(config.particles.style, "collectorColor", { label: "collector" })
        .on("change", applyParticleChange("particles"));
    particleAppearance.addInput(config.particles.style, "haloColor", { label: "halo" })
        .on("change", applyParticleChange("particles"));
    particleAppearance.addInput(config.particles.style, "burstColor", { label: "boost burst" })
        .on("change", applyParticleChange("particles"));

    const particleMotion = particles.addFolder({ title: "Motion", expanded: false });
    addConfigDescriptionList({
        folder: particleMotion,
        expanded: false,
        items: ENERGY_FLOW_PARTICLE_MOTION_INFO,
    });
    addConfigResetButton({
        folder: particleMotion,
        target: config.particles.motion as unknown as Record<string, any>,
        getDefaults: () => defaults().particles.motion,
        tooltip: "Reset analytic route, halo and boost motion",
        onReset: () => commit("reset.particle_motion"),
    });
    particleMotion.addInput(config.particles.motion, "wakeRadius", { min: 0, max: 10, step: 0.01 })
        .on("change", applyParticleChange("particles"));
    particleMotion.addInput(config.particles.motion, "routeArc", { min: 0, max: 10, step: 0.01 })
        .on("change", applyParticleChange("particles"));
    particleMotion.addInput(config.particles.motion, "routeJitter", { min: 0, max: 5, step: 0.01 })
        .on("change", applyParticleChange("particles"));
    particleMotion.addInput(config.particles.motion, "collectorSpiral", { min: 0, max: 5, step: 0.01 })
        .on("change", applyParticleChange("particles"));
    particleMotion.addInput(config.particles.motion, "haloRadius", { min: 0, max: 5, step: 0.01 })
        .on("change", applyParticleChange("particles"));
    particleMotion.addInput(config.particles.motion, "haloSpeed", { min: -10, max: 10, step: 0.01 })
        .on("change", applyParticleChange("particles"));
    particleMotion.addInput(config.particles.motion, "burstDistance", { min: 0, max: 30, step: 0.01 })
        .on("change", applyParticleChange("particles"));
    particleMotion.addInput(config.particles.motion, "burstSpread", { min: 0, max: 10, step: 0.01 })
        .on("change", applyParticleChange("particles"));

    const charge = folder.addFolder({
        title: ENERGY_FLOW_GUI.groups.charge.title,
        expanded: false,
    });
    decorateTweakpaneFolder(charge, ENERGY_FLOW_GUI.groups.charge.accent);
    addConfigDescriptionList({
        folder: charge,
        expanded: false,
        items: ENERGY_FLOW_CHARGE_INFO,
        model: monitorModel,
        monitors: ENERGY_FLOW_CHARGE_MONITORS,
        lazyMonitors: true,
        includeGraphs: true,
    });
    addDebugToggle({ folder: charge, config, group: "charge", commit });
    const chargeResetTarget = {
        get capacity() { return config.charge.capacity; },
        set capacity(value: number) { config.charge.capacity = value; },
        get boost_cost() { return config.charge.boost_cost; },
        set boost_cost(value: number) { config.charge.boost_cost = value; },
        get credit_to_bird_s() { return config.timing.credit_to_bird_s; },
        set credit_to_bird_s(value: number) { config.timing.credit_to_bird_s = value; },
        get collected_s() { return config.timing.collected_s; },
        set collected_s(value: number) { config.timing.collected_s = value; },
        get recovery_s() { return config.timing.recovery_s; },
        set recovery_s(value: number) { config.timing.recovery_s = value; },
    } as unknown as Record<string, any>;
    addConfigResetButton({
        folder: charge,
        target: chargeResetTarget,
        getDefaults: () => ({
            ...defaults().charge,
            credit_to_bird_s: defaults().timing.credit_to_bird_s,
            collected_s: defaults().timing.collected_s,
            recovery_s: defaults().timing.recovery_s,
        }),
        tooltip: "Reset charge capacity and post-transfer lifecycle",
        onReset: () => commit("reset.charge"),
    });
    charge.addInput(config.charge, "capacity", { min: 0.0001, max: 1000000, step: 0.001 })
        .on("change", commitFinal("charge"));
    charge.addInput(config.charge, "boost_cost", { min: 0, max: 1000000, step: 0.001 })
        .on("change", commitFinal("charge"));
    charge.addInput(config.timing, "credit_to_bird_s", { min: 0, max: 60, step: 0.01 })
        .on("change", commitFinal("charge"));
    charge.addInput(config.timing, "collected_s", { min: 0, max: 60, step: 0.01 })
        .on("change", commitFinal("charge"));
    charge.addInput(config.timing, "recovery_s", { min: 0, max: 3600, step: 0.01 })
        .on("change", commitFinal("charge"));

    let disposed = false;
    return {
        folder,
        refresh: () => (folder as any).refresh?.(),
        dispose: () => {
            if (disposed) return;
            disposed = true;
            for (let index = disposers.length - 1; index >= 0; index--) disposers[index]();
            folder.dispose();
        },
    };
}
