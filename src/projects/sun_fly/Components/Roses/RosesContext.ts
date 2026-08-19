import type { Color, Vector2, Vector3 } from "three";

import type { WorldFieldUniformTarget } from "../WorldField/WorldFieldTypes";

/**
 * Узкие порты Roses. Owner не импортирует concrete MorphMesh/WorldWind/Hero/
 * Lights: composition host передаёт adapters, а без них каждая заглушка даёт
 * корректный neutral-режим (плоскость y=0, безветрие, без контакта, manual свет).
 * Эталон контракта — Grass*Context / HeroWorldContext.
 */

// ---------------------------------------------------------------------------
// World
// ---------------------------------------------------------------------------

export interface RosesWorldContext {
    readonly kind: "roses_world_context";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /** Мировой якорь посева (production focus / герой) — XZ важны, Y игнорируется. */
    getAnchorPosition(out: Vector3): Vector3;
    /** World → canonical unwrapped data-field XZ: адрес розы стабилен при WORLD_SCROLL. */
    worldToFieldPosition(world: Vector3, out: Vector2): Vector2;
    /** Data-field XZ → world (включая текущий scroll shift). */
    fieldToWorldPosition(fieldX: number, fieldZ: number, y: number, out: Vector3): Vector3;
    /** Точка входит в уже опубликованное render-resident окно active chunks. */
    isFieldRenderResident(fieldX: number, fieldZ: number): boolean;
    /** CPU-высота поверхности для spawn/диагностики и conservative submission bounds; GPU берёт финальную высоту сам. */
    sampleHeightWorld(position: Vector3): number;
    /**
     * Где розам расти: 0..1 в data-field XZ. Host обычно даёт Ground Height
     * Mask × effective Grass density, чтобы розы вырастали именно среди травы.
     */
    sampleSpawnMask(fieldX: number, fieldZ: number): number;
    /** Публикует uniforms поля (высота через getPosInMesh) в material роз. */
    bindMaterialUniforms(material: WorldFieldUniformTarget): void;
    /** Lifecycle-demand общей surface height texture, как у Grass. */
    setSurfaceTextureDemand(consumerId: string, enabled: boolean): void;
}

export type RosesWorldInput = RosesWorldContext | null | undefined;

/** Заглушка: плоскость y=0, розы разрешены везде, якорь в нуле. */
export const ROSES_STATIC_WORLD_CONTEXT: RosesWorldContext = {
    kind: "roses_world_context",
    available: false,
    unavailableReason: "No roses world provider attached",
    getAnchorPosition: (out) => out.set(0, 0, 0),
    worldToFieldPosition: (world, out) => out.set(world.x, world.z),
    fieldToWorldPosition: (fieldX, fieldZ, y, out) => out.set(fieldX, y, fieldZ),
    // Static/lab без chunk-owner не должен ошибочно скрывать весь слой.
    isFieldRenderResident: () => true,
    sampleHeightWorld: () => 0,
    sampleSpawnMask: () => 1,
    bindMaterialUniforms: () => undefined,
    setSurfaceTextureDemand: () => undefined,
};

export function resolveRosesWorldContext(input: RosesWorldInput): RosesWorldContext {
    if (!input) return ROSES_STATIC_WORLD_CONTEXT;
    return input.kind === "roses_world_context" ? input : ROSES_STATIC_WORLD_CONTEXT;
}

// ---------------------------------------------------------------------------
// Wind
// ---------------------------------------------------------------------------

export type RosesWindState = {
    /** Направление, куда дует ветер, градусы в плоскости XZ (0 = +X, 90 = +Z). */
    directionDeg: number;
    /** Горизонтальная скорость, world units/s. */
    speed: number;
};

export interface RosesWindContext {
    readonly kind: "roses_wind_context";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /**
     * Разрешает ветер в точке; local-параметры роз передаются провайдеру, чтобы
     * он мог смешать их с мировым ветром по своему consumer-режиму.
     * false — провайдер не дал значение; owner использует local как есть.
     */
    resolveWind(
        localDirectionDeg: number,
        localSpeed: number,
        samplePosition: Vector3,
        out: RosesWindState,
    ): boolean;
}

export type RosesWindInput = RosesWindContext | null | undefined;

export const ROSES_STATIC_WIND_CONTEXT: RosesWindContext = {
    kind: "roses_wind_context",
    available: false,
    unavailableReason: "No roses wind provider attached",
    resolveWind: () => false,
};

export function resolveRosesWindContext(input: RosesWindInput): RosesWindContext {
    if (!input) return ROSES_STATIC_WIND_CONTEXT;
    return input.kind === "roses_wind_context" ? input : ROSES_STATIC_WIND_CONTEXT;
}

// ---------------------------------------------------------------------------
// Contact (герой/actor приминает розы)
// ---------------------------------------------------------------------------

export type RosesContactState = {
    position: Vector3;
    /** Радиус actor в world units. */
    radius: number;
    /** 0..1: сила контакта (например, доля прижатия к земле). */
    strength: number;
};

export interface RosesContactContext {
    readonly kind: "roses_contact_context";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /** false — контакта сейчас нет. */
    readContact(out: RosesContactState): boolean;
}

export type RosesContactInput = RosesContactContext | null | undefined;

export const ROSES_STATIC_CONTACT_CONTEXT: RosesContactContext = {
    kind: "roses_contact_context",
    available: false,
    unavailableReason: "No roses contact provider attached",
    readContact: () => false,
};

export function resolveRosesContactContext(input: RosesContactInput): RosesContactContext {
    if (!input) return ROSES_STATIC_CONTACT_CONTEXT;
    return input.kind === "roses_contact_context" ? input : ROSES_STATIC_CONTACT_CONTEXT;
}

// ---------------------------------------------------------------------------
// Light
// ---------------------------------------------------------------------------

export interface RosesLightContext {
    readonly kind: "roses_light_context";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /** Единичный вектор ОТ поверхности К свету (как MorphMesh sun direction). */
    getSunDirectionWorld(out: Vector3): boolean;
    getSunColor(out: Color): boolean;
}

export type RosesLightInput = RosesLightContext | null | undefined;

export const ROSES_STATIC_LIGHT_CONTEXT: RosesLightContext = {
    kind: "roses_light_context",
    available: false,
    unavailableReason: "No roses light provider attached",
    getSunDirectionWorld: () => false,
    getSunColor: () => false,
};

export function resolveRosesLightContext(input: RosesLightInput): RosesLightContext {
    if (!input) return ROSES_STATIC_LIGHT_CONTEXT;
    return input.kind === "roses_light_context" ? input : ROSES_STATIC_LIGHT_CONTEXT;
}
