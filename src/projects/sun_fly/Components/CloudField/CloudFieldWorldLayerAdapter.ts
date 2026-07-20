import { Vector3 } from "three";

import {
    WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION,
    type WorldLayerSnapshot,
    type WorldLayerSnapshotProvider,
} from "../WorldField/WorldLayerSnapshot";
import { shouldRenderCloudFieldUpperLayer } from "./CloudFieldCameraDemand";
import type { CloudField } from "./CloudField";

type MutableSnapshot = {
    -readonly [Key in keyof WorldLayerSnapshot]: WorldLayerSnapshot[Key];
};

export type CloudFieldWorldLayerId = "upper" | "island";

const setVec3 = (target: { x: number; y: number; z: number }, x: number, y: number, z: number) => {
    target.x = x;
    target.y = y;
    target.z = z;
};

/**
 * Read-only WorldLayerSnapshot-провайдер одного облачного интервала
 * (Upper либо Island). Pull-модель: снимок обновляется in-place при чтении.
 * Records не публикуются: fullscreen raymarch не имеет brick-storage, и
 * выдумывать chunks запрещено. Config, demand и render остаются у CloudField.
 */
export class CloudFieldWorldLayerAdapter implements WorldLayerSnapshotProvider {
    private readonly _flowShift = new Vector3();
    private _lastPlanned = false;
    private _topologyRevision = 0;

    private readonly _snapshot: WorldLayerSnapshot;

    constructor(
        private readonly _source: CloudField,
        private readonly _layer: CloudFieldWorldLayerId,
    ) {
        this._snapshot = {
            schemaVersion: WORLD_LAYER_SNAPSHOT_SCHEMA_VERSION,
            ownerId: "cloud_field",
            layerId: _layer,
            spatialType: "fullscreen_field",
            runtimeKind: "fullscreen_pass",
            presenceMode: "interval_demand",
            enabled: false,
            available: false,
            unavailableReason: "CloudField is disabled",
            topologyRevision: 0,
            origin: { x: 0, y: 0, z: 0 },
            layoutToWorldOffset: { x: 0, y: 0, z: 0 },
            presenceAuthorityOwnerId: null,
            metersPerWorldUnit: null,
            cellSize: null,
            focusSource: "camera",
            focusWorld: null,
            focusCell: null,
            windows: null,
            counts: {
                plannedRecords: 0,
                retainedRecords: 0,
                preparedRecords: 0,
                submittedRecords: 0,
                frustumVisibleRecords: 0,
                enteringRecords: 0,
                retiringRecords: 0,
                transitionRecords: 0,
                requestedInstances: 0,
                candidateInstances: 0,
                acceptedInstances: 0,
                residentInstances: 0,
                submittedInstances: 0,
                forcedReleaseRecords: 0,
            },
            budget: null,
        };
    }

    private _resolveUnavailableReason(passPublished: boolean, planned: boolean) {
        const config = this._source.config;
        if (!config.enabled) return "CloudField is disabled";
        // Slab может продолжать питать атмосферный resolver при выключенном
        // renderer; формулировка закреплена в CHUNK_SYSTEM.md.
        if (!config.screen_enabled) return "Cloud bounds retained · renderer off";
        if (!config.screen_clouds_enabled) return "Cloud march is disabled";
        if (!planned) {
            return this._layer === "island"
                ? "Island interval is off (mode/experiment)"
                : "Upper interval is off (island_only mode)";
        }
        if (!passPublished) return "Cloud screen pass has not published a frame";
        if (this._layer === "island" && !this._source.screenRuntimeSnapshot.island_available) {
            return "Island height mask is not ready";
        }
        return "";
    }

    private _sync() {
        const source = this._source;
        const config = source.config;
        const runtime = source.screenRuntimeSnapshot;
        const worldField = source.worldField;
        const snapshot = this._snapshot as MutableSnapshot;
        const islandExperimentEnabled = config.volume_appearance.experimental_enabled
            && config.island_clouds.experimental_enabled;

        // Интервал объявлен конфигом; появится ли он в кадре, решает demand.
        const planned = this._layer === "upper"
            ? shouldRenderCloudFieldUpperLayer(islandExperimentEnabled, config.island_clouds.mode)
            : runtime.island_requested;
        if (planned !== this._lastPlanned) {
            this._lastPlanned = planned;
            this._topologyRevision++;
        }

        const passPublished = runtime.screen_pass_enabled;
        const reason = this._resolveUnavailableReason(passPublished, planned);

        snapshot.enabled = config.enabled
            && config.screen_enabled
            && config.screen_clouds_enabled;
        snapshot.available = reason === "";
        snapshot.unavailableReason = reason;
        snapshot.topologyRevision = this._topologyRevision;
        setVec3(snapshot.origin, worldField.origin.x, worldField.origin.y, worldField.origin.z);
        const shift = worldField.getFieldShiftWorld(1, this._flowShift);
        setVec3(snapshot.layoutToWorldOffset, shift.x, 0, shift.z);

        const counts = snapshot.counts;
        const plannedCount = planned ? 1 : 0;
        counts.plannedRecords = plannedCount;
        counts.retainedRecords = plannedCount;
        if (this._layer === "upper") {
            counts.preparedRecords = passPublished ? plannedCount : 0;
            counts.frustumVisibleRecords = passPublished && runtime.upper_camera_visible
                ? plannedCount
                : 0;
            counts.submittedRecords = passPublished
                && runtime.upper_camera_visible
                && !runtime.cloud_march_culled
                ? plannedCount
                : 0;
        } else {
            counts.preparedRecords = runtime.island_available ? plannedCount : 0;
            counts.frustumVisibleRecords = runtime.island_camera_visible ? plannedCount : 0;
            counts.submittedRecords = runtime.island_active ? plannedCount : 0;
        }
    }

    getWorldLayerSnapshot() {
        this._sync();
        return this._snapshot;
    }
}
