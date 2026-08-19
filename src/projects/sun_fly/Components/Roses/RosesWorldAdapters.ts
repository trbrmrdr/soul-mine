import { Vector2, Vector3, type Color } from "three";

import type { GrassInteractionState } from "../Hero/HeroMotionTypes";
import type { WorldFieldUniformTarget } from "../WorldField/WorldFieldTypes";
import type { WorldWindResolvedState } from "../WorldWind/WorldWind";
import type {
    RosesContactContext,
    RosesContactState,
    RosesLightContext,
    RosesWindContext,
    RosesWindState,
    RosesWorldContext,
} from "./RosesContext";

/**
 * Production-мосты соседей → порты Roses. Файл импортирует только типы и
 * структурные срезы соседних владельцев (как GrassEnergyFlowAdapter у
 * EnergyFlow): Roses не зависят от concrete классов, а composition host
 * подключает мосты несколькими строками.
 */

/** Структурный срез WorldField, нужный розам (реализуется MorphMesh.worldField). */
export type RosesWorldFieldSource = {
    readonly origin: Vector3;
    readonly chunkConfig: { readonly chunkSize: number };
    getProductionFocusLocalRenderPosition(out: Vector3): Vector3 | null;
    worldToDataFieldPosition(world: Vector3, out: Vector2): Vector2;
    dataFieldToWorldPosition(fieldX: number, fieldZ: number, y: number, out: Vector3): Vector3;
    getChunkAtField(fieldX: number, fieldZ: number): unknown | null;
    sampleHeightWorld(position: Vector3): number;
    sampleGroundHeightMaskAtField(fieldX: number, fieldZ: number): number;
    bindMaterialUniforms(material: WorldFieldUniformTarget): void;
    setSurfaceTextureDemand(consumerId: string, enabled: boolean): void;
};

/** Структурный срез MorphMesh: живой worldField (может исчезать) и позиция owner. */
export type RosesMorphMeshSource = {
    readonly worldField: RosesWorldFieldSource | null;
    readonly position: Vector3;
};

/** Структурный срез Grass для spawn-маски: effective density map по field XZ. */
export type RosesGrassDensitySource = {
    readonly config: {
        readonly tree: {
            readonly enabled: boolean;
            readonly camera_tiles: {
                readonly density_map: { readonly enabled: boolean };
                readonly ground_mask: { readonly mode: "off" | "replace" | "multiply" };
            };
        };
    };
    sampleDensityMapAtField(fieldX: number, fieldZ: number, chunkWorld: number): number;
};

export type MorphMeshRosesWorldAdapterOptions = {
    /** Опциональный источник плотности травы: розы растут именно среди травы. */
    grass?: RosesGrassDensitySource | null;
};

/**
 * MorphMesh/WorldField → RosesWorldContext. Spawn-маска = Ground Height Mask ×
 * effective Grass density (если передана трава); без травы — только маска земли.
 */
export class MorphMeshRosesWorldAdapter implements RosesWorldContext {
    readonly kind = "roses_world_context" as const;
    private readonly _tmpWorld = new Vector3();

    constructor(
        private readonly _source: RosesMorphMeshSource,
        private readonly _options: MorphMeshRosesWorldAdapterOptions = {},
    ) {}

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
        return out.set(focus.x, this._source.position.y, focus.z);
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

    isFieldRenderResident(fieldX: number, fieldZ: number) {
        const worldField = this._source.worldField;
        return worldField ? worldField.getChunkAtField(fieldX, fieldZ) != null : true;
    }

    sampleHeightWorld(position: Vector3) {
        return this._source.worldField?.sampleHeightWorld(position) ?? 0;
    }

    sampleSpawnMask(fieldX: number, fieldZ: number) {
        const worldField = this._source.worldField;
        if (!worldField) return 1;
        let mask = worldField.sampleGroundHeightMaskAtField(fieldX, fieldZ);
        const grass = this._options.grass;
        if (grass && grass.config.tree.enabled && grass.config.tree.camera_tiles.density_map.enabled) {
            const chunkWorld = Math.max(0.25, Number(worldField.chunkConfig.chunkSize) || 0.25);
            const density = grass.sampleDensityMapAtField(fieldX, fieldZ, chunkWorld);
            mask = grass.config.tree.camera_tiles.ground_mask.mode === "off"
                ? density
                : mask * density;
        }
        return Math.max(0, Math.min(1, mask));
    }

    bindMaterialUniforms(material: WorldFieldUniformTarget) {
        this._source.worldField?.bindMaterialUniforms(material);
    }

    setSurfaceTextureDemand(consumerId: string, enabled: boolean) {
        this._source.worldField?.setSurfaceTextureDemand(consumerId, enabled);
    }

    /** Служебное: world Y под точкой без аллокаций (для отладки интегратора). */
    sampleGroundY(worldX: number, worldZ: number) {
        this._tmpWorld.set(worldX, 0, worldZ);
        return this.sampleHeightWorld(this._tmpWorld);
    }
}

export function createMorphMeshRosesWorldContext(
    source: RosesMorphMeshSource,
    options: MorphMeshRosesWorldAdapterOptions = {},
) {
    return new MorphMeshRosesWorldAdapter(source, options);
}

// ---------------------------------------------------------------------------
// Wind: WorldWind → Roses (тот же consumer «grass», что у травы)
// ---------------------------------------------------------------------------

export type RosesWorldWindSource = {
    readonly config: { readonly consumers: { readonly grass: { readonly mode: "off" | "local" | "world" | "blend" } } };
    resolveDirectionalConsumer(
        consumerId: "grass",
        localDirectionToDeg: number,
        localSpeed: number,
        position: Vector3,
        out: WorldWindResolvedState,
    ): WorldWindResolvedState;
};

export class WorldWindRosesAdapter implements RosesWindContext {
    readonly kind = "roses_wind_context" as const;
    private readonly _resolved: WorldWindResolvedState = {
        velocity: new Vector3(),
        directionToDeg: 45,
        horizontalSpeed: 0,
        verticalSpeed: 0,
    };

    constructor(private readonly _source: RosesWorldWindSource) {}

    get available() {
        return true;
    }

    get unavailableReason() {
        return null;
    }

    resolveWind(localDirectionDeg: number, localSpeed: number, samplePosition: Vector3, out: RosesWindState) {
        if (this._source.config.consumers.grass.mode === "off") {
            out.directionDeg = localDirectionDeg;
            out.speed = 0;
            return true;
        }
        const resolved = this._source.resolveDirectionalConsumer(
            "grass",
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

export function createWorldWindRosesContext(source: RosesWorldWindSource) {
    return new WorldWindRosesAdapter(source);
}

// ---------------------------------------------------------------------------
// Contact: Hero actor → Roses
// ---------------------------------------------------------------------------

export type RosesHeroContactSource = {
    getGrassInteractionState(): GrassInteractionState;
};

/**
 * Читает тот же production contact, что трава: позиция контакта, радиус actor
 * и pressure как силу. Без pressure сила выводится из высоты над поверхностью.
 */
export class HeroRosesContactAdapter implements RosesContactContext {
    readonly kind = "roses_contact_context" as const;

    constructor(private readonly _source: RosesHeroContactSource) {}

    get available() {
        return true;
    }

    get unavailableReason() {
        return null;
    }

    readContact(out: RosesContactState) {
        const state = this._source.getGrassInteractionState();
        const radius = Math.max(0.01, state.radius ?? state.boundsRadius ?? 0.5);
        const height = Math.max(0.01, state.height ?? state.boundsHeight ?? 1);
        // Как в False Earth: сила толчка — гладкая функция близости героя к земле,
        // а не production-pressure (тот дёргается кадр к кадру и «фризил» розы).
        const strength = Math.max(0, Math.min(1, 1 - state.heightAboveSurface / height));
        if (strength <= 0.0001) return false;
        out.position.copy(state.position);
        out.radius = radius;
        out.strength = strength;
        return true;
    }
}

export function createHeroRosesContactContext(source: RosesHeroContactSource) {
    return new HeroRosesContactAdapter(source);
}

// ---------------------------------------------------------------------------
// Light: любой источник направления солнца → Roses
// ---------------------------------------------------------------------------

export type RosesLightAdapterOptions = {
    /** Пишет единичный вектор ОТ поверхности К свету; false — направления нет. */
    getSunDirectionWorld: (out: Vector3) => boolean;
    getSunColor?: (out: Color) => boolean;
    unavailableReason?: string;
};

export function createRosesLightContext(options: RosesLightAdapterOptions): RosesLightContext {
    return {
        kind: "roses_light_context",
        available: true,
        unavailableReason: options.unavailableReason ?? null,
        getSunDirectionWorld: options.getSunDirectionWorld,
        getSunColor: options.getSunColor ?? (() => false),
    };
}
