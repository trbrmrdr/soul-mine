import { Color, Vector2, Vector3 } from "three";

import type { GrassInteractionState } from "../Hero/HeroMotionTypes";
import type { WorldFieldUniformTarget } from "../WorldField/WorldFieldTypes";
import type { WorldWindConsumerId } from "../WorldWind/WorldWindConfig";
import type { WorldWindResolvedState } from "../WorldWind/WorldWind";
import type {
    WaterContactContext,
    WaterContactState,
    WaterLightContext,
    WaterWindContext,
    WaterWindState,
    WaterWorldContext,
} from "./WaterContext";

/**
 * Production-мосты соседей → порты Water. Файл импортирует только типы и
 * структурные срезы соседних владельцев (как RosesWorldAdapters): Water не
 * зависит от concrete классов, composition host подключает мосты несколькими
 * строками (см. NOTES.ru.md §«интегратору»).
 */

// ---------------------------------------------------------------------------
// World: MorphMesh.worldField → WaterWorldContext
// ---------------------------------------------------------------------------

/** Структурный срез WorldField, нужный воде (реализуется MorphMesh.worldField). */
export type WaterWorldFieldSource = {
    readonly origin: Vector3;
    readonly travelRevision?: number;
    readonly chunkConfig: { readonly chunkSize: number };
    getProductionFocusLocalRenderPosition(out: Vector3): Vector3 | null;
    worldToDataFieldPosition(world: Vector3, out: Vector2): Vector2;
    dataFieldToWorldPosition(fieldX: number, fieldZ: number, y: number, out: Vector3): Vector3;
    sampleHeightField(fieldX: number, fieldZ: number): number;
    sampleHeightWorld(position: Vector3): number;
    isGroundHeightMaskEnabled?(): boolean;
    sampleGroundHeightMaskAtField?(fieldX: number, fieldZ: number): number;
    getGroundHeightMaskKey?(): string;
    bindMaterialUniforms(material: WorldFieldUniformTarget): void;
    setSurfaceTextureDemand(consumerId: string, enabled: boolean): void;
};

/** Структурный срез MorphMesh: живой worldField (может исчезать) и позиция owner. */
export type WaterMorphMeshSource = {
    readonly worldField: WaterWorldFieldSource | null;
    readonly position: Vector3;
};

export class MorphMeshWaterWorldAdapter implements WaterWorldContext {
    readonly kind = "water_world_context" as const;

    constructor(private readonly _source: WaterMorphMeshSource) {}

    get available() {
        return this._source.worldField != null;
    }

    get unavailableReason() {
        return this._source.worldField ? null : "WorldField is unavailable";
    }

    getAnchorPosition(out: Vector3) {
        const worldField = this._source.worldField;
        const focus = worldField?.getProductionFocusLocalRenderPosition(out) ?? null;
        if (!focus) return out.copy(this._source.position);
        // Y-регрессия WORLD_LAYER_RUNTIME_RULES: surface owner читает только XZ фокуса.
        return out.set(focus.x, this._source.position.y, focus.z);
    }

    getChunkWorldSize() {
        const size = Number(this._source.worldField?.chunkConfig.chunkSize);
        return Number.isFinite(size) && size > 0 ? size : Number.NaN;
    }

    worldToFieldPosition(world: Vector3, out: Vector2) {
        const worldField = this._source.worldField;
        if (!worldField) return out.set(world.x, world.z);
        return worldField.worldToDataFieldPosition(world, out);
    }

    fieldToWorldPosition(fieldX: number, fieldZ: number, y: number, out: Vector3) {
        const worldField = this._source.worldField;
        if (!worldField) return out.set(fieldX, y, fieldZ);
        return worldField.dataFieldToWorldPosition(fieldX, fieldZ, y, out);
    }

    sampleHeightField(fieldX: number, fieldZ: number) {
        const worldField = this._source.worldField;
        if (!worldField) return -Infinity;
        return worldField.origin.y + worldField.sampleHeightField(fieldX, fieldZ);
    }

    sampleHeightWorld(position: Vector3) {
        return this._source.worldField?.sampleHeightWorld(position) ?? -Infinity;
    }

    hasGroundCoverageMask() {
        return this._source.worldField?.isGroundHeightMaskEnabled?.() === true;
    }

    sampleGroundCoverageField(fieldX: number, fieldZ: number) {
        return this._source.worldField?.sampleGroundHeightMaskAtField?.(fieldX, fieldZ) ?? 1;
    }

    bindMaterialUniforms(material: WorldFieldUniformTarget) {
        this._source.worldField?.bindMaterialUniforms(material);
    }

    setSurfaceTextureDemand(consumerId: string, enabled: boolean) {
        this._source.worldField?.setSurfaceTextureDemand(consumerId, enabled);
    }

    getCoverageRevision() {
        const worldField = this._source.worldField;
        const travelRevision = Number(worldField?.travelRevision) || 0;
        const maskKey = worldField?.getGroundHeightMaskKey?.() ?? "off";
        return `${travelRevision}|${maskKey}`;
    }
}

export function createMorphMeshWaterWorldContext(source: WaterMorphMeshSource) {
    return new MorphMeshWaterWorldAdapter(source);
}

// ---------------------------------------------------------------------------
// Wind: WorldWind → Water
// ---------------------------------------------------------------------------

export type WaterWorldWindSource = {
    readonly config: {
        readonly enabled?: boolean;
        readonly consumers: Readonly<Record<WorldWindConsumerId, { readonly mode: "off" | "local" | "world" | "blend" }>>;
    };
    resolveDirectionalConsumer(
        consumerId: WorldWindConsumerId,
        localDirectionToDeg: number,
        localSpeed: number,
        position: Vector3,
        out: WorldWindResolvedState,
    ): WorldWindResolvedState;
};

export type WorldWindWaterAdapterOptions = {
    /**
     * Consumer WorldWind, через который вода читает ветер. Собственного `water`
     * consumer в реестре пока нет; по умолчанию тот же `grass`, что у травы и роз.
     */
    consumerId?: WorldWindConsumerId;
};

export class WorldWindWaterAdapter implements WaterWindContext {
    readonly kind = "water_wind_context" as const;
    private readonly _consumerId: WorldWindConsumerId;
    private readonly _resolved: WorldWindResolvedState = {
        velocity: new Vector3(),
        directionToDeg: 45,
        horizontalSpeed: 0,
        verticalSpeed: 0,
    };

    constructor(private readonly _source: WaterWorldWindSource, options: WorldWindWaterAdapterOptions = {}) {
        this._consumerId = options.consumerId ?? "grass";
    }

    get available() {
        return this._source.config.enabled !== false;
    }

    get unavailableReason() {
        return this._source.config.enabled !== false ? null : "World Wind is off";
    }

    resolveWind(localDirectionDeg: number, localSpeed: number, samplePosition: Vector3, out: WaterWindState) {
        const consumer = this._source.config.consumers[this._consumerId];
        if (this._source.config.enabled === false || !consumer || consumer.mode === "off") {
            out.directionDeg = localDirectionDeg;
            out.speed = 0;
            return true;
        }
        const resolved = this._source.resolveDirectionalConsumer(
            this._consumerId,
            localDirectionDeg,
            localSpeed,
            samplePosition,
            this._resolved,
        );
        out.directionDeg = resolved.directionToDeg;
        out.speed = resolved.horizontalSpeed;
        return true;
    }
}

export function createWorldWindWaterContext(source: WaterWorldWindSource, options: WorldWindWaterAdapterOptions = {}) {
    return new WorldWindWaterAdapter(source, options);
}

// ---------------------------------------------------------------------------
// Contact: Hero actor → Water
// ---------------------------------------------------------------------------

export type WaterHeroContactSource = {
    getGrassInteractionState(): GrassInteractionState;
};

/**
 * Читает тот же production contact, что трава: contact point, направление
 * движения (velocity, иначе forward), скорость и радиус actor. Высоту над водой
 * вода вычисляет сама (heightAboveSurface у Hero — над рельефом, не над водой).
 */
export class HeroWaterContactAdapter implements WaterContactContext {
    readonly kind = "water_contact_context" as const;

    constructor(private readonly _source: WaterHeroContactSource) {}

    get available() {
        return true;
    }

    get unavailableReason() {
        return null;
    }

    readContact(out: WaterContactState) {
        const state = this._source.getGrassInteractionState();
        if (!state || !state.position) return false;
        out.position.copy(state.position);
        const velocity = state.velocity;
        const speed = state.speed ?? (velocity ? velocity.length() : 0);
        if (velocity && velocity.x * velocity.x + velocity.z * velocity.z > 1e-8) {
            out.direction.set(velocity.x, 0, velocity.z).normalize();
        } else if (state.forward && state.forward.x * state.forward.x + state.forward.z * state.forward.z > 1e-8) {
            out.direction.set(state.forward.x, 0, state.forward.z).normalize();
        } else {
            out.direction.set(0, 0, 1);
        }
        out.speed = Math.max(0, speed);
        out.radius = Math.max(0.01, state.radius ?? state.boundsRadius ?? 0.5);
        out.strength = state.pressure != null ? Math.max(0, Math.min(1, state.pressure)) : 1;
        return true;
    }
}

export function createHeroWaterContactContext(source: WaterHeroContactSource) {
    return new HeroWaterContactAdapter(source);
}

// ---------------------------------------------------------------------------
// Light & sky
// ---------------------------------------------------------------------------

export type WaterLightAdapterOptions = {
    /** Пишет единичный вектор ОТ поверхности К свету; false — направления нет. */
    getSunDirectionWorld: (out: Vector3) => boolean;
    getSunColor?: (out: Color) => boolean;
    getSkyColors?: (zenith: Color, horizon: Color) => boolean;
    unavailableReason?: string;
};

export function createWaterLightContext(options: WaterLightAdapterOptions): WaterLightContext {
    return {
        kind: "water_light_context",
        available: true,
        unavailableReason: options.unavailableReason ?? null,
        getSunDirectionWorld: options.getSunDirectionWorld,
        getSunColor: options.getSunColor ?? (() => false),
        getSkyColors: options.getSkyColors ?? (() => false),
    };
}

/** Структурный срез CloudField: канонический sun runtime и цвета неба (`config.sky`). */
export type WaterCloudFieldSource = {
    readonly config: {
        readonly sky: {
            readonly day_zenith: string;
            readonly day_horizon: string;
            readonly night_zenith: string;
            readonly night_horizon: string;
        };
    };
    getSunRuntime(out?: Vector3): {
        readonly direction: Vector3;
        readonly color: Color;
        readonly intensity: number;
        readonly dayFactor: number;
    };
    getSkyNightFactor(): number;
};

/** CloudField → light-порт воды: солнце из sun runtime, небо — day/night SkyTime по night factor. */
export function createCloudFieldWaterLightContext(source: WaterCloudFieldSource): WaterLightContext {
    const scratchDirection = new Vector3();
    const dayZenith = new Color();
    const dayHorizon = new Color();
    const nightZenith = new Color();
    const nightHorizon = new Color();
    return createWaterLightContext({
        getSunDirectionWorld: (out) => {
            const runtime = source.getSunRuntime(scratchDirection);
            if (!runtime || runtime.direction.lengthSq() < 1e-8) return false;
            out.copy(runtime.direction).normalize();
            return true;
        },
        getSunColor: (out) => {
            const runtime = source.getSunRuntime(scratchDirection);
            if (!runtime) return false;
            out.copy(runtime.color).multiplyScalar(Math.max(0, Math.min(1, runtime.dayFactor)));
            return true;
        },
        getSkyColors: (zenith, horizon) => {
            const sky = source.config.sky;
            const night = Math.max(0, Math.min(1, source.getSkyNightFactor()));
            zenith.copy(dayZenith.set(sky.day_zenith)).lerp(nightZenith.set(sky.night_zenith), night);
            horizon.copy(dayHorizon.set(sky.day_horizon)).lerp(nightHorizon.set(sky.night_horizon), night);
            return true;
        },
    });
}
