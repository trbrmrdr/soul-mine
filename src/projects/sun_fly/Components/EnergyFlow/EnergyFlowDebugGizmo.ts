import { Vector3 } from "three";

import type {
    DebugBoundsDatum,
    DebugCountDatum,
    DebugCoverageLedger,
    DebugGizmoMeta,
    DebugGizmoOwnerSnapshot,
    DebugGizmoSetMeta,
    DebugGizmoSnapshot,
    DebugPathDatum,
    DebugPhaseDatum,
    DebugPointDatum,
    DebugScalarDatum,
    DebugVectorDatum,
} from "../../../../base/debug/DebugGizmoContracts";
import type { DebugGizmoOwnerProvider } from "../../../../base/debug/DebugGizmoHost";
import type { DebugGizmoChannelSource } from "../../../../base/debug/DebugGizmoStage";
import type { EnergyFlow } from "./EnergyFlow";
import {
    isAnyEnergyFlowDebugGroupEnabled,
    isEnergyFlowDebugGroupEnabled,
    type EnergyFlowDebugConfig,
} from "./EnergyFlowConfig";
import { ENERGY_FLOW_DEBUG_COLORS } from "./EnergyFlowDebugColors";
import {
    EnergyClusterState,
    type EnergyClusterView,
} from "./EnergyFlowTypes";

/** Жёсткий budget sparse gizmo; тысячи будущих GPU-светлячков сюда не попадают. */
export const ENERGY_FLOW_DEBUG_SAMPLE_BUDGET = 8;

const SAMPLE_INDICES = Array.from(
    { length: ENERGY_FLOW_DEBUG_SAMPLE_BUDGET },
    (_, index) => index,
);

function sampleSuffix(index: number) {
    return index < 10 ? `0${index}` : String(index);
}

const SAMPLE_META: DebugGizmoMeta[] = [];
for (let sampleIndex = 0; sampleIndex < SAMPLE_INDICES.length; sampleIndex++) {
    const suffix = sampleSuffix(sampleIndex);
    const stackSlot = 3 + sampleIndex;
    const bladeStackSlot = 11 + sampleIndex;
    SAMPLE_META.push(
        {
            key: `cluster_source_${suffix}`,
            kind: "point" as const,
            space: "WORLD" as const,
            anchor: { kind: "world_point" as const },
            unit: "world_units" as const,
            color: ENERGY_FLOW_DEBUG_COLORS.clusterSource,
            cost: "cheap" as const,
            label: `Cluster source ${sampleIndex + 1}`,
            description: "Исходная точка выбранного логического скопления.",
            owner: "energy_flow",
            channelKey: "clusters",
        },
        {
            key: `cluster_phase_${suffix}`,
            kind: "phase" as const,
            space: "CAMERA_BILLBOARD" as const,
            anchor: { kind: "screen_stack" as const, slot: stackSlot },
            unit: "normalized" as const,
            color: ENERGY_FLOW_DEBUG_COLORS.clusterPhase,
            cost: "cheap" as const,
            label: `Cluster phase ${sampleIndex + 1}`,
            description: "Прогресс текущего состояния выбранного скопления.",
            owner: "energy_flow",
            channelKey: "clusters",
        },
        {
            key: `assignment_target_${suffix}`,
            kind: "point" as const,
            space: "WORLD" as const,
            anchor: { kind: "world_point" as const },
            unit: "world_units" as const,
            color: ENERGY_FLOW_DEBUG_COLORS.assignmentTarget,
            cost: "cheap" as const,
            label: `Assignment target ${sampleIndex + 1}`,
            description: "Стабильная Grass target-точка выбранного скопления.",
            owner: "energy_flow",
            channelKey: "assignment",
        },
        {
            key: `assignment_vector_${suffix}`,
            kind: "vector" as const,
            space: "WORLD" as const,
            anchor: { kind: "world_point" as const },
            unit: "world_units" as const,
            color: ENERGY_FLOW_DEBUG_COLORS.assignmentVector,
            cost: "cheap" as const,
            label: `Assignment vector ${sampleIndex + 1}`,
            description: "Вектор от contact-source к назначенной Grass-цели.",
            owner: "energy_flow",
            channelKey: "assignment",
        },
        {
            key: `route_${suffix}`,
            kind: "path" as const,
            space: "WORLD" as const,
            anchor: { kind: "world_point" as const },
            unit: "world_units" as const,
            color: ENERGY_FLOW_DEBUG_COLORS.route,
            cost: "cheap" as const,
            label: `Route ${sampleIndex + 1}`,
            description: "Базовый маршрут скопления от источника к Grass target.",
            owner: "energy_flow",
            channelKey: "routes",
        },
        {
            key: `blade_target_${suffix}`,
            kind: "point" as const,
            space: "WORLD" as const,
            anchor: { kind: "world_point" as const },
            unit: "world_units" as const,
            color: ENERGY_FLOW_DEBUG_COLORS.bladeTarget,
            cost: "cheap" as const,
            label: `Blade meet ${sampleIndex + 1}`,
            description: "Точка встречи частицы и canonical Grass transfer.",
            owner: "energy_flow",
            channelKey: "blade_transfer",
        },
        {
            key: `blade_transfer_phase_${suffix}`,
            kind: "phase" as const,
            space: "CAMERA_BILLBOARD" as const,
            anchor: { kind: "screen_stack" as const, slot: bladeStackSlot },
            unit: "normalized" as const,
            color: ENERGY_FLOW_DEBUG_COLORS.bladePhase,
            cost: "cheap" as const,
            label: `Blade transfer ${sampleIndex + 1}`,
            description: "Прогресс transfer-time, полученного от canonical Grass owner.",
            owner: "energy_flow",
            channelKey: "blade_transfer",
        },
    );
}

export const ENERGY_FLOW_GIZMO_META: DebugGizmoSetMeta = {
    ownerId: "energy_flow",
    accent: ENERGY_FLOW_DEBUG_COLORS.accent,
    items: [
        {
            key: "capture_bounds",
            kind: "bounds",
            space: "WORLD",
            anchor: { kind: "world_point" },
            unit: "world_units",
            color: ENERGY_FLOW_DEBUG_COLORS.captureBounds,
            cost: "free",
            label: "Capture radius",
            description: "Канонический touch radius, полученный от Hero/Grass contact owner.",
            owner: "energy_flow",
            channelKey: "capture",
        },
        {
            key: "capture_forward",
            kind: "vector",
            space: "WORLD",
            anchor: { kind: "world_point" },
            unit: "world_units",
            color: ENERGY_FLOW_DEBUG_COLORS.captureForward,
            cost: "cheap",
            label: "Capture forward",
            description: "Направление contact owner в масштабе touch radius.",
            owner: "energy_flow",
            channelKey: "capture",
        },
        {
            key: "capture_pressure",
            kind: "scalar",
            space: "CAMERA_BILLBOARD",
            anchor: { kind: "screen_stack", slot: 0 },
            unit: "normalized",
            range: { min: 0, max: 1 },
            color: ENERGY_FLOW_DEBUG_COLORS.capturePressure,
            cost: "free",
            label: "Capture strength",
            description: "Фактическая сила production stamp из canonical contact-port; EnergyFlow не задаёт собственный threshold.",
            owner: "energy_flow",
            channelKey: "capture",
        },
        {
            key: "active_clusters",
            kind: "count",
            space: "CAMERA_BILLBOARD",
            anchor: { kind: "screen_stack", slot: 1 },
            unit: "count",
            color: ENERGY_FLOW_DEBUG_COLORS.activeCount,
            cost: "free",
            label: "Active clusters",
            description: "Активные CPU-скопления относительно preallocated capacity.",
            owner: "energy_flow",
            channelKey: "clusters",
        },
        {
            key: "charge_level",
            kind: "scalar",
            space: "OWNER_YAW",
            anchor: { kind: "owner_origin" },
            unit: "normalized",
            range: { min: 0, max: 1 },
            color: ENERGY_FLOW_DEBUG_COLORS.charge,
            cost: "free",
            label: "Charge level",
            description: "Накопленная Flight Energy относительно capacity.",
            owner: "energy_flow",
            channelKey: "charge",
            emphasis: 1.15,
        },
        ...SAMPLE_META,
    ],
};

export const ENERGY_FLOW_DEBUG_COVERAGE: DebugCoverageLedger = {
    ownerId: ENERGY_FLOW_GIZMO_META.ownerId,
    entries: ENERGY_FLOW_GIZMO_META.items.map((item) => ({
        field: `energy_flow.runtime.${item.key}`,
        consumer: "EnergyFlowDebugGizmoAdapter.getSnapshot",
        datum: item.key,
        backend: "gizmo",
        status: "active",
        note: "Read-only sparse projection; logical state remains authoritative.",
    })),
};

type MutableBoundsEntry = {
    key: string;
    visible: boolean;
    datum: DebugBoundsDatum;
};

type MutableVectorEntry = {
    key: string;
    visible: boolean;
    datum: DebugVectorDatum;
};

type MutableScalarEntry = {
    key: string;
    visible: boolean;
    datum: DebugScalarDatum;
};

type MutableCountEntry = {
    key: string;
    visible: boolean;
    datum: DebugCountDatum;
};

type MutablePointEntry = {
    key: string;
    visible: boolean;
    datum: DebugPointDatum;
};

type MutablePathEntry = {
    key: string;
    visible: boolean;
    datum: DebugPathDatum;
};

type MutablePhaseEntry = {
    key: string;
    visible: boolean;
    datum: DebugPhaseDatum;
};

type MutableSampleEntries = {
    source: MutablePointEntry;
    phase: MutablePhaseEntry;
    target: MutablePointEntry;
    assignment: MutableVectorEntry;
    route: MutablePathEntry;
    bladeTarget: MutablePointEntry;
    bladePhase: MutablePhaseEntry;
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

/** Allocation-free sparse adapter; host не вызывает getSnapshot, когда все local D Off. */
export class EnergyFlowDebugGizmoAdapter {
    readonly provider: DebugGizmoOwnerProvider;

    private readonly _runtime: EnergyFlow;
    private readonly _debug: EnergyFlowDebugConfig;
    private readonly _data: DebugGizmoSnapshot[] = [];
    private readonly _captureExtents = new Vector3();
    private readonly _captureForward = new Vector3();
    private readonly _captureBounds: MutableBoundsEntry;
    private readonly _captureVector: MutableVectorEntry;
    private readonly _capturePressure: MutableScalarEntry;
    private readonly _activeClusters: MutableCountEntry;
    private readonly _charge: MutableScalarEntry;
    private readonly _samples: MutableSampleEntries[] = [];
    private readonly _clusterScratch = createClusterViewScratch();
    private readonly _snapshot: DebugGizmoOwnerSnapshot;
    private _samplesMayBeVisible = false;

    constructor(runtime: EnergyFlow) {
        this._runtime = runtime;
        this._debug = runtime.config.debug;
        const state = runtime.runtimeState;
        this._captureBounds = {
            key: "capture_bounds",
            visible: false,
            datum: {
                kind: "bounds",
                center: state.contactPosition,
                extents: this._captureExtents,
                shape: "sphere",
            },
        };
        this._captureVector = {
            key: "capture_forward",
            visible: false,
            datum: {
                kind: "vector",
                value: this._captureForward,
                origin: state.contactPosition,
                progress: 1,
            },
        };
        this._capturePressure = {
            key: "capture_pressure",
            visible: false,
            datum: { kind: "scalar", current: 0, response: 0, range: { min: 0, max: 1 } },
        };
        this._activeClusters = {
            key: "active_clusters",
            visible: false,
            datum: { kind: "count", current: 0, capacity: runtime.getClusterCapacity() },
        };
        this._charge = {
            key: "charge_level",
            visible: false,
            datum: { kind: "scalar", current: 0, response: 0, range: { min: 0, max: 1 } },
        };
        this._data.push(
            this._captureBounds,
            this._captureVector,
            this._capturePressure,
            this._activeClusters,
            this._charge,
        );

        for (let sampleIndex = 0; sampleIndex < ENERGY_FLOW_DEBUG_SAMPLE_BUDGET; sampleIndex++) {
            const suffix = sampleSuffix(sampleIndex);
            const sourcePosition = new Vector3();
            const targetPosition = new Vector3();
            const assignmentVector = new Vector3();
            const routeSource = new Vector3();
            const routeTarget = new Vector3();
            const sample: MutableSampleEntries = {
                source: {
                    key: `cluster_source_${suffix}`,
                    visible: false,
                    datum: { kind: "point", position: sourcePosition },
                },
                phase: {
                    key: `cluster_phase_${suffix}`,
                    visible: false,
                    datum: { kind: "phase", progress: 0, active: false },
                },
                target: {
                    key: `assignment_target_${suffix}`,
                    visible: false,
                    datum: { kind: "point", position: targetPosition },
                },
                assignment: {
                    key: `assignment_vector_${suffix}`,
                    visible: false,
                    datum: {
                        kind: "vector",
                        value: assignmentVector,
                        origin: sourcePosition,
                        progress: 1,
                    },
                },
                route: {
                    key: `route_${suffix}`,
                    visible: false,
                    datum: { kind: "path", form: "polyline", points: [routeSource, routeTarget] },
                },
                bladeTarget: {
                    key: `blade_target_${suffix}`,
                    visible: false,
                    datum: { kind: "point", position: targetPosition },
                },
                bladePhase: {
                    key: `blade_transfer_phase_${suffix}`,
                    visible: false,
                    datum: { kind: "phase", progress: 0, active: false },
                },
            };
            this._samples.push(sample);
            this._data.push(
                sample.source,
                sample.phase,
                sample.target,
                sample.assignment,
                sample.route,
                sample.bladeTarget,
                sample.bladePhase,
            );
        }

        this._snapshot = {
            ownerId: ENERGY_FLOW_GIZMO_META.ownerId,
            origin: state.ownerPosition,
            yaw: 0,
            data: this._data,
        };
        const channels: DebugGizmoChannelSource = {
            isEnabled: (channelKey) => isEnergyFlowDebugGroupEnabled(this._debug, channelKey),
        };
        this.provider = {
            setMeta: ENERGY_FLOW_GIZMO_META,
            channels,
            isEnabled: () => runtime.config.enabled === true
                && isAnyEnergyFlowDebugGroupEnabled(this._debug),
            getSnapshot: () => this.getSnapshot(),
        };
    }

    getSnapshot() {
        if (this._runtime.config.enabled !== true) return null;
        this._syncCapture();
        this._syncGlobalGauges();
        if (
            this._debug.clusters.enabled
            || this._debug.assignment.enabled
            || this._debug.routes.enabled
            || this._debug.blade_transfer.enabled
        ) {
            this._syncClusterSamples();
            this._samplesMayBeVisible = true;
        } else if (this._samplesMayBeVisible) {
            this._hideAllSamples();
            this._samplesMayBeVisible = false;
        }
        return this._snapshot;
    }

    private _syncCapture() {
        const enabled = this._debug.capture.enabled;
        if (!enabled) {
            this._captureBounds.visible = false;
            this._captureVector.visible = false;
            this._capturePressure.visible = false;
            return;
        }
        const state = this._runtime.runtimeState;
        const visible = state.contactAvailable;
        this._captureBounds.visible = visible && state.touchRadius > 0;
        this._captureExtents.setScalar(state.touchRadius);
        this._captureForward.copy(state.contactForward);
        const lengthSq = this._captureForward.lengthSq();
        if (lengthSq > 0.0000001) this._captureForward.multiplyScalar(state.touchRadius / Math.sqrt(lengthSq));
        this._captureVector.visible = visible && lengthSq > 0.0000001;
        this._capturePressure.visible = visible;
        (this._capturePressure.datum as { current: number; response: number }).current = state.contactPressure;
        (this._capturePressure.datum as { current: number; response: number }).response = state.contactPressure;
    }

    private _syncGlobalGauges() {
        const clustersEnabled = this._debug.clusters.enabled;
        this._activeClusters.visible = clustersEnabled;
        if (clustersEnabled) {
            (this._activeClusters.datum as { current: number; capacity: number }).current = this._runtime.getActiveClusterCount();
            (this._activeClusters.datum as { current: number; capacity: number }).capacity = this._runtime.getClusterCapacity();
        }
        const chargeEnabled = this._debug.charge.enabled;
        this._charge.visible = chargeEnabled;
        if (chargeEnabled) {
            const progress = this._runtime.getChargeProgress();
            (this._charge.datum as { current: number; response: number }).current = progress;
            (this._charge.datum as { current: number; response: number }).response = progress;
        }
    }

    private _syncClusterSamples() {
        let sampleIndex = 0;
        const capacity = this._runtime.getClusterCapacity();
        for (let slot = 0; slot < capacity && sampleIndex < this._samples.length; slot++) {
            if (!this._runtime.readCluster(slot, this._clusterScratch) || !this._clusterScratch.active) continue;
            this._syncSample(this._samples[sampleIndex], this._clusterScratch);
            sampleIndex++;
        }
        for (; sampleIndex < this._samples.length; sampleIndex++) this._hideSample(this._samples[sampleIndex]);
    }

    private _syncSample(sample: MutableSampleEntries, cluster: EnergyClusterView) {
        const source = sample.source.datum.position as Vector3;
        const target = sample.target.datum.position as Vector3;
        source.copy(cluster.sourcePosition);
        const clustersEnabled = this._debug.clusters.enabled;
        sample.source.visible = clustersEnabled;
        sample.phase.visible = clustersEnabled;
        if (clustersEnabled) {
            (sample.phase.datum as { progress: number; active: boolean }).progress = cluster.stateProgress;
            (sample.phase.datum as { progress: number; active: boolean }).active = cluster.active;
        }

        const hasTarget = cluster.hasTarget;
        const targetNeeded = hasTarget && (
            this._debug.assignment.enabled
            || this._debug.routes.enabled
            || this._debug.blade_transfer.enabled
        );
        if (targetNeeded) target.copy(cluster.targetPosition);
        const assignmentEnabled = this._debug.assignment.enabled;
        sample.target.visible = assignmentEnabled && hasTarget;
        sample.assignment.visible = false;
        if (assignmentEnabled && hasTarget) {
            const assignment = sample.assignment.datum.value as Vector3;
            assignment.copy(target).sub(source);
            sample.assignment.visible = assignment.lengthSq() > 0.0000001;
            (sample.assignment.datum as { progress: number }).progress = cluster.state === EnergyClusterState.TRANSIT_TO_BLADE
                ? cluster.stateProgress
                : 1;
        }

        sample.route.visible = this._debug.routes.enabled && hasTarget;
        if (sample.route.visible) {
            const routePoints = sample.route.datum.points as readonly Vector3[];
            routePoints[0].copy(source);
            routePoints[1].copy(target);
        }

        const bladeActive = cluster.state === EnergyClusterState.BLADE_TRANSFER;
        sample.bladeTarget.visible = this._debug.blade_transfer.enabled && hasTarget && bladeActive;
        sample.bladePhase.visible = this._debug.blade_transfer.enabled && bladeActive;
        if (sample.bladePhase.visible) {
            (sample.bladePhase.datum as { progress: number; active: boolean }).progress = cluster.stateProgress;
            (sample.bladePhase.datum as { progress: number; active: boolean }).active = true;
        }
    }

    private _hideAllSamples() {
        for (let i = 0; i < this._samples.length; i++) this._hideSample(this._samples[i]);
    }

    private _hideSample(sample: MutableSampleEntries) {
        sample.source.visible = false;
        sample.phase.visible = false;
        sample.target.visible = false;
        sample.assignment.visible = false;
        sample.route.visible = false;
        sample.bladeTarget.visible = false;
        sample.bladePhase.visible = false;
    }
}
