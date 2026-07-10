import { Camera, Vector2, Vector3 } from "three";

import {
    CloudFieldLodZoneId,
    CloudFieldLodZonesConfig,
    CloudFieldResolvedLodZone,
    resolveCloudFieldLodZones,
} from "./CloudFieldLodZones";

export type CloudFieldDebugMapCamera = {
    name: string;
    type: string;
    position: { x: number; y: number; z: number };
    forward: { x: number; y: number; z: number };
    fov_y_degrees: number | null;
    aspect: number | null;
};

export type CloudFieldDebugMapSnapshot = {
    active: boolean;
    experimental_enabled: boolean;
    debug_enabled: boolean;
    camera: CloudFieldDebugMapCamera | null;
    field_center: { x: number; z: number };
    chunk_size: number;
    far_distance: number;
    zones: readonly CloudFieldResolvedLodZone[];
};

export type CloudFieldDebugMapFieldState = {
    screenEnabled: boolean;
    screenMode: string;
    lodConfig: CloudFieldLodZonesConfig;
    chunkSize: number;
    farChunks: number;
    fieldCenter: Vector2;
};

// Маленький read-only мост для будущей общей карты. Он не создаёт canvas,
// texture или render target и обновляет только несколько чисел камеры/LOD.
export class CloudFieldDebugMapAdapter {
    private readonly _cameraPosition = new Vector3();
    private readonly _cameraForward = new Vector3(0, 0, -1);
    private _camera: CloudFieldDebugMapCamera | null = null;
    private _snapshot: CloudFieldDebugMapSnapshot = {
        active: false,
        experimental_enabled: false,
        debug_enabled: false,
        camera: null,
        field_center: { x: 0, z: 0 },
        chunk_size: 1,
        far_distance: 0,
        zones: [],
    };

    syncCamera(camera: Camera) {
        camera.updateMatrixWorld();
        this._cameraPosition.setFromMatrixPosition(camera.matrixWorld);
        camera.getWorldDirection(this._cameraForward);
        const cameraAny = camera as any;
        const fov = Number(cameraAny.fov);
        const aspect = Number(cameraAny.aspect);
        this._camera = {
            name: camera.name || "active camera",
            type: camera.type,
            position: {
                x: this._cameraPosition.x,
                y: this._cameraPosition.y,
                z: this._cameraPosition.z,
            },
            forward: {
                x: this._cameraForward.x,
                y: this._cameraForward.y,
                z: this._cameraForward.z,
            },
            fov_y_degrees: Number.isFinite(fov) ? fov : null,
            aspect: Number.isFinite(aspect) ? aspect : null,
        };
        this._snapshot.camera = this._camera;
    }

    syncFieldState(state: CloudFieldDebugMapFieldState) {
        const resolved = resolveCloudFieldLodZones(state.lodConfig, state.chunkSize, state.farChunks);
        const experimentalEnabled = state.lodConfig.enabled === true && state.screenMode === "source_world";
        this._snapshot = {
            active: state.screenEnabled && experimentalEnabled,
            experimental_enabled: experimentalEnabled,
            debug_enabled: experimentalEnabled && state.lodConfig.debug_enabled === true,
            camera: this._camera,
            field_center: { x: state.fieldCenter.x, z: state.fieldCenter.y },
            chunk_size: resolved.chunk_size,
            far_distance: resolved.far_distance,
            zones: resolved.zones,
        };
    }

    getSnapshot(): CloudFieldDebugMapSnapshot {
        const camera = this._snapshot.camera;
        return {
            ...this._snapshot,
            camera: camera
                ? {
                    ...camera,
                    position: { ...camera.position },
                    forward: { ...camera.forward },
                }
                : null,
            field_center: { ...this._snapshot.field_center },
            zones: this._snapshot.zones.map((zone) => ({ ...zone })),
        };
    }

    getZoneAtDistance(distance: number): CloudFieldLodZoneId | null {
        const safeDistance = Math.max(0, Number(distance) || 0);
        const zone = this._snapshot.zones.find((item) => safeDistance <= item.end_distance);
        return zone?.id ?? null;
    }
}
