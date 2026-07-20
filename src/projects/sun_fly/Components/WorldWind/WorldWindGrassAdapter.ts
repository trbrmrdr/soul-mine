import { Vector3 } from "three";

import {
    GRASS_NO_SURFACE_WIND_SYNC,
    type GrassResolvedWindState,
    type GrassSurfaceWindSyncSource,
    type GrassSurfaceWindSyncState,
    type GrassWindContext,
} from "../Grass/GrassWindContext";
import type { WorldWind, WorldWindResolvedState } from "./WorldWind";

/**
 * Production-мост WorldWind → Grass: узкий wind-port по образцу
 * MorphMeshParticleWorldAdapter. Адаптер не владеет lifecycle WorldWind и не
 * копирует его config; Grass видит только consumer-режим и resolved-ветер.
 */
export class WorldWindGrassAdapter implements GrassWindContext {
    readonly kind = "grass_wind_context" as const;
    private readonly _resolved: WorldWindResolvedState = {
        velocity: new Vector3(),
        directionToDeg: 45,
        horizontalSpeed: 0,
        verticalSpeed: 0,
    };

    constructor(
        private readonly _source: WorldWind,
        private readonly _surfaceWind: GrassSurfaceWindSyncSource = GRASS_NO_SURFACE_WIND_SYNC,
    ) {}

    get available() {
        return true;
    }

    get unavailableReason() {
        return null;
    }

    getConsumerMode() {
        return this._source.config.consumers.grass.mode;
    }

    getConsumerMix() {
        return this._source.config.consumers.grass.mix;
    }

    getReferenceSpeed() {
        return Math.max(
            0.001,
            this._source.system.runtime.referenceSpeed,
            this._source.config.base.speed,
        );
    }

    resolveDirectionalWind(
        localDirectionDeg: number,
        localSpeed: number,
        samplePosition: Vector3,
        out: GrassResolvedWindState,
    ) {
        const resolved = this._source.resolveDirectionalConsumer(
            "grass",
            localDirectionDeg,
            localSpeed,
            samplePosition,
            this._resolved,
        );
        out.directionToDeg = resolved.directionToDeg;
        out.horizontalSpeed = resolved.horizontalSpeed;
        out.worldHorizontalSpeed = resolved.worldHorizontalSpeed ?? resolved.horizontalSpeed;
        return out;
    }

    getSurfaceWindSync(out: GrassSurfaceWindSyncState) {
        return this._surfaceWind.getSurfaceWindSync(out);
    }
}

export function createWorldWindGrassContext(
    source: WorldWind,
    surfaceWind: GrassSurfaceWindSyncSource = GRASS_NO_SURFACE_WIND_SYNC,
) {
    return new WorldWindGrassAdapter(source, surfaceWind);
}
