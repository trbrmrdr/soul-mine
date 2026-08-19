import type { Color, Vector2, Vector3 } from "three";

import type { WorldFieldUniformTarget } from "../WorldField/WorldFieldTypes";

/**
 * Узкие порты Water. Owner не импортирует concrete MorphMesh/WorldField/WorldWind/
 * Hero/CloudField: composition host передаёт adapters (`WaterWorldAdapters.ts`),
 * а без них каждая заглушка даёт корректный neutral-режим: плоскость y=0 без
 * рельефа (вода видна везде), безветрие, без контакта, manual свет/небо.
 * Эталон контракта — RosesContext / HeroWorldContext.
 */

// ---------------------------------------------------------------------------
// World
// ---------------------------------------------------------------------------

export interface WaterWorldContext {
    readonly kind: "water_world_context";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /** Мировой якорь сетки (production focus / герой) — XZ важны, Y игнорируется. */
    getAnchorPosition(out: Vector3): Vector3;
    /** Базовая canonical ячейка WorldField; NaN у neutral-порта включает config fallback. */
    getChunkWorldSize(): number;
    /** World → canonical unwrapped data-field XZ: адрес тайла/следа стабилен при WORLD_SCROLL. */
    worldToFieldPosition(world: Vector3, out: Vector2): Vector2;
    /** Data-field XZ → world (включая текущий scroll shift). */
    fieldToWorldPosition(fieldX: number, fieldZ: number, y: number, out: Vector3): Vector3;
    /** CPU-высота рельефа в data-field XZ (world units по Y): только для culling покрытия и контакта. */
    sampleHeightField(fieldX: number, fieldZ: number): number;
    /** CPU-высота рельефа в world; нужна проверке контакта над водой. */
    sampleHeightWorld(position: Vector3): number;
    /** Включена ли canonical Ground Height Mask Morph/WorldField. */
    hasGroundCoverageMask(): boolean;
    /** 0..1: доля canonical поверхности земли в data-field XZ. Вода использует 1 - mask. */
    sampleGroundCoverageField(fieldX: number, fieldZ: number): number;
    /** Публикует uniforms поля (высота через getPosInMesh) в material воды. */
    bindMaterialUniforms(material: WorldFieldUniformTarget): void;
    /** Lifecycle-demand общей surface height texture, как у Grass/Roses. */
    setSurfaceTextureDemand(consumerId: string, enabled: boolean): void;
    /**
     * Ревизия, при смене которой CPU-кэш покрытия тайлов сбрасывается
     * (телепорт/rebase/перегенерация). Отсутствие изменений — 0.
     */
    getCoverageRevision(): string | number;
}

export type WaterWorldInput = WaterWorldContext | null | undefined;

/** Заглушка: рельефа нет — вода видна везде, якорь в нуле. */
export const WATER_STATIC_WORLD_CONTEXT: WaterWorldContext = {
    kind: "water_world_context",
    available: false,
    unavailableReason: "No water world provider attached",
    getAnchorPosition: (out) => out.set(0, 0, 0),
    getChunkWorldSize: () => Number.NaN,
    worldToFieldPosition: (world, out) => out.set(world.x, world.z),
    fieldToWorldPosition: (fieldX, fieldZ, y, out) => out.set(fieldX, y, fieldZ),
    sampleHeightField: () => -Infinity,
    sampleHeightWorld: () => -Infinity,
    hasGroundCoverageMask: () => false,
    sampleGroundCoverageField: () => 1,
    bindMaterialUniforms: () => undefined,
    setSurfaceTextureDemand: () => undefined,
    getCoverageRevision: () => 0,
};

export function resolveWaterWorldContext(input: WaterWorldInput): WaterWorldContext {
    if (!input) return WATER_STATIC_WORLD_CONTEXT;
    return input.kind === "water_world_context" ? input : WATER_STATIC_WORLD_CONTEXT;
}

// ---------------------------------------------------------------------------
// Wind
// ---------------------------------------------------------------------------

export type WaterWindState = {
    /** Направление, куда дует ветер, градусы в плоскости XZ (0 = +X, 90 = +Z). */
    directionDeg: number;
    /** Горизонтальная скорость, world units/s. */
    speed: number;
};

export interface WaterWindContext {
    readonly kind: "water_wind_context";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /** false — провайдер не дал значение; owner использует local direction/amplitude как есть. */
    resolveWind(
        localDirectionDeg: number,
        localSpeed: number,
        samplePosition: Vector3,
        out: WaterWindState,
    ): boolean;
}

export type WaterWindInput = WaterWindContext | null | undefined;

export const WATER_STATIC_WIND_CONTEXT: WaterWindContext = {
    kind: "water_wind_context",
    available: false,
    unavailableReason: "No water wind provider attached",
    resolveWind: () => false,
};

export function resolveWaterWindContext(input: WaterWindInput): WaterWindContext {
    if (!input) return WATER_STATIC_WIND_CONTEXT;
    return input.kind === "water_wind_context" ? input : WATER_STATIC_WIND_CONTEXT;
}

// ---------------------------------------------------------------------------
// Contact (герой/actor оставляет след)
// ---------------------------------------------------------------------------

export type WaterContactState = {
    /** Точка контакта actor в world (contact point, не центр модели). */
    position: Vector3;
    /** Единичное направление движения в плоскости XZ (y = 0). */
    direction: Vector3;
    /** Скорость actor, world units/s. */
    speed: number;
    /** Радиус actor в world units. */
    radius: number;
    /** 0..1: сила контакта (давление/прижатие); 1 — если провайдер не различает. */
    strength: number;
};

export interface WaterContactContext {
    readonly kind: "water_contact_context";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /** false — контакта/actor сейчас нет. Вода сама решает, касается ли он поверхности. */
    readContact(out: WaterContactState): boolean;
}

export type WaterContactInput = WaterContactContext | null | undefined;

export const WATER_STATIC_CONTACT_CONTEXT: WaterContactContext = {
    kind: "water_contact_context",
    available: false,
    unavailableReason: "No water contact provider attached",
    readContact: () => false,
};

export function resolveWaterContactContext(input: WaterContactInput): WaterContactContext {
    if (!input) return WATER_STATIC_CONTACT_CONTEXT;
    return input.kind === "water_contact_context" ? input : WATER_STATIC_CONTACT_CONTEXT;
}

// ---------------------------------------------------------------------------
// Light & sky
// ---------------------------------------------------------------------------

export interface WaterLightContext {
    readonly kind: "water_light_context";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /** Единичный вектор ОТ поверхности К свету (как MorphMesh sun direction). */
    getSunDirectionWorld(out: Vector3): boolean;
    getSunColor(out: Color): boolean;
    /** Цвета неба для отражения (зенит/горизонт); false — использовать manual. */
    getSkyColors(zenith: Color, horizon: Color): boolean;
}

export type WaterLightInput = WaterLightContext | null | undefined;

export const WATER_STATIC_LIGHT_CONTEXT: WaterLightContext = {
    kind: "water_light_context",
    available: false,
    unavailableReason: "No water light provider attached",
    getSunDirectionWorld: () => false,
    getSunColor: () => false,
    getSkyColors: () => false,
};

export function resolveWaterLightContext(input: WaterLightInput): WaterLightContext {
    if (!input) return WATER_STATIC_LIGHT_CONTEXT;
    return input.kind === "water_light_context" ? input : WATER_STATIC_LIGHT_CONTEXT;
}
