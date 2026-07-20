import type { Vector3 } from "three";

export type GrassWindConsumerMode = "off" | "local" | "world" | "blend";

/** Разрешённый направленный ветер в точке травы; out заполняется без аллокаций. */
export type GrassResolvedWindState = {
    directionToDeg: number;
    horizontalSpeed: number;
    /** Чистая world-ветвь до consumer blend; нормирует bend strength. */
    worldHorizontalSpeed: number;
};

/** Значения legacy Surface Wind sync (MorphMesh Environment) для local-ветра травы. */
export type GrassSurfaceWindSyncState = {
    directionDeg: number;
    speed: number;
    bendStrength: number;
    waveScale: number;
};

/** Узкий источник legacy Surface Wind; composition bridge передаёт его wind-port-у. */
export interface GrassSurfaceWindSyncSource {
    getSurfaceWindSync(out: GrassSurfaceWindSyncState): boolean;
}

export const GRASS_NO_SURFACE_WIND_SYNC: GrassSurfaceWindSyncSource = {
    getSurfaceWindSync: () => false,
};

/**
 * Узкий wind-port травы: consumer-режим и разрешённый направленный ветер.
 * Grass не знает о concrete WorldWind. Собственные local-параметры травы
 * (`tree.wind`) портом не являются и остаются config-ом владельца.
 */
export interface GrassWindContext {
    readonly kind: "grass_wind_context";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    getConsumerMode(): GrassWindConsumerMode;
    getConsumerMix(): number;
    /** Reference speed для нормировки bend strength. */
    getReferenceSpeed(): number;
    resolveDirectionalWind(
        localDirectionDeg: number,
        localSpeed: number,
        samplePosition: Vector3,
        out: GrassResolvedWindState,
    ): GrassResolvedWindState;
    /** Legacy Morph Surface Wind остаётся частью wind-port, а не world-port. */
    getSurfaceWindSync(out: GrassSurfaceWindSyncState): boolean;
}

export type GrassWindInput = GrassWindContext | null | undefined;

/** Заглушка «без ветра»: нулевые wind-значения, трава рисуется неподвижной. */
export const GRASS_STATIC_WIND_CONTEXT: GrassWindContext = {
    kind: "grass_wind_context",
    available: false,
    unavailableReason: "No grass wind provider attached",
    getConsumerMode: () => "off",
    getConsumerMix: () => 0,
    getReferenceSpeed: () => 1,
    resolveDirectionalWind: (localDirectionDeg, _localSpeed, _samplePosition, out) => {
        out.directionToDeg = localDirectionDeg;
        out.horizontalSpeed = 0;
        out.worldHorizontalSpeed = 0;
        return out;
    },
    getSurfaceWindSync: () => false,
};

export function resolveGrassWindContext(input: GrassWindInput): GrassWindContext {
    if (!input) return GRASS_STATIC_WIND_CONTEXT;
    return input.kind === "grass_wind_context" ? input : GRASS_STATIC_WIND_CONTEXT;
}
