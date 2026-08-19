import type { Color, Vector3 } from "three";

/**
 * Узкий light-port травы: направление и цвет главного света для Grass Variation
 * (бархатный блик, backlight, tip glow). Grass не знает о concrete Lights,
 * CloudField SkyTime или MorphMesh Environment: composition host передаёт
 * adapter, читающий их канонический sun. Заглушка «без провайдера» заставляет
 * velvet использовать ручное направление из `tree.variation.velvet`.
 *
 * Конвенция: `getSunDirectionWorld(out)` пишет единичный вектор ОТ поверхности
 * К свету (та же семантика, что `MorphMesh._sunDirectionWorld`).
 */
export interface GrassLightContext {
    readonly kind: "grass_light_context";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /** false — провайдер сейчас не может дать направление; трава берёт manual. */
    getSunDirectionWorld(out: Vector3): boolean;
    /** false — цвет неизвестен; трава берёт `velvet.light_color`. */
    getSunColor(out: Color): boolean;
}

export type GrassLightInput = GrassLightContext | null | undefined;

/** Заглушка: направленного света нет, velvet работает от ручного направления. */
export const GRASS_STATIC_LIGHT_CONTEXT: GrassLightContext = {
    kind: "grass_light_context",
    available: false,
    unavailableReason: "No grass light provider attached",
    getSunDirectionWorld: () => false,
    getSunColor: () => false,
};

export function resolveGrassLightContext(input: GrassLightInput): GrassLightContext {
    if (!input) return GRASS_STATIC_LIGHT_CONTEXT;
    return input.kind === "grass_light_context" ? input : GRASS_STATIC_LIGHT_CONTEXT;
}

export type GrassLightAdapterOptions = {
    /** Пишет единичный вектор ОТ поверхности К свету; false — направления сейчас нет. */
    getSunDirectionWorld: (out: Vector3) => boolean;
    getSunColor?: (out: Color) => boolean;
    unavailableReason?: string;
};

/**
 * Универсальный adapter: composition host передаёт замыкания, читающие
 * канонический sun сцены (например `MorphMesh` external sun или CloudField
 * `getSunRuntime`). Grass остаётся без импорта concrete-класса.
 */
export function createGrassLightContext(options: GrassLightAdapterOptions): GrassLightContext {
    return {
        kind: "grass_light_context",
        available: true,
        unavailableReason: options.unavailableReason ?? null,
        getSunDirectionWorld: options.getSunDirectionWorld,
        getSunColor: options.getSunColor ?? (() => false),
    };
}
