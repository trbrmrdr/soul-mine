import { Color, Vector3 } from "three";

/**
 * Узкий light-port травы: направление и цвет главного света, а также цвета неба
 * для Grass Variation (бархатный блик, backlight, tip glow, fresnel-отражение
 * неба). Grass не знает о concrete Lights, CloudField SkyTime или MorphMesh
 * Environment: composition host передаёт adapter, читающий их канонический sun
 * и палитру неба. Заглушка «без провайдера» заставляет velvet использовать
 * ручное направление и ручные цвета неба/земли из `tree.variation.velvet`.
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
    /** Цвета неба (зенит/горизонт) для fresnel-отражения; false — manual из config. */
    getSkyColors(zenith: Color, horizon: Color): boolean;
}

export type GrassLightInput = GrassLightContext | null | undefined;

/** Заглушка: направленного света нет, velvet работает от ручного направления. */
export const GRASS_STATIC_LIGHT_CONTEXT: GrassLightContext = {
    kind: "grass_light_context",
    available: false,
    unavailableReason: "No grass light provider attached",
    getSunDirectionWorld: () => false,
    getSunColor: () => false,
    getSkyColors: () => false,
};

export function resolveGrassLightContext(input: GrassLightInput): GrassLightContext {
    if (!input) return GRASS_STATIC_LIGHT_CONTEXT;
    return input.kind === "grass_light_context" ? input : GRASS_STATIC_LIGHT_CONTEXT;
}

export type GrassLightAdapterOptions = {
    /** Пишет единичный вектор ОТ поверхности К свету; false — направления сейчас нет. */
    getSunDirectionWorld: (out: Vector3) => boolean;
    getSunColor?: (out: Color) => boolean;
    getSkyColors?: (zenith: Color, horizon: Color) => boolean;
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
        getSkyColors: options.getSkyColors ?? (() => false),
    };
}

/** Структурный срез CloudField: канонический sun runtime и цвета неба (`config.sky`). */
export type GrassCloudFieldLightSource = {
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
        readonly dayFactor: number;
    };
    getSkyNightFactor(): number;
};

/**
 * CloudField → light-порт травы: солнце из sun runtime (цвет гаснет ночью по
 * dayFactor), небо — day/night палитра SkyTime по night factor. Тот же срез,
 * что у Water, чтобы блик травы и отражение воды читали одно небо.
 */
export function createCloudFieldGrassLightContext(source: GrassCloudFieldLightSource): GrassLightContext {
    const scratchDirection = new Vector3();
    const dayZenith = new Color();
    const dayHorizon = new Color();
    const nightZenith = new Color();
    const nightHorizon = new Color();
    return createGrassLightContext({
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
