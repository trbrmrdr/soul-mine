import { Vector2, Vector3 } from "three";
import type { ShaderMaterial } from "three";

/** Базовый размер клетки мира-заглушки; совпадает с дефолтным WorldField.chunkSize. */
const STATIC_WORLD_CELL_SIZE = 5;

/**
 * Узкий world-port частиц: uniforms поля, сдвиг потока, ширина chunk-окна и
 * якорь слоя. Particle не знает о concrete MorphMesh/WorldField; эталон
 * контракта — HeroWorldContext.
 */
export interface ParticleWorldContext {
    readonly kind: "particle_world_context";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /** Полная ширина окна частиц в world units для ch_size владельца. */
    getWindowWidth(chSize: number): number;
    /** Публикует общие uniforms поля в материал частиц. */
    bindMaterialUniforms(material: ShaderMaterial): void;
    /** Регистрирует lifecycle-demand общей surface height texture. */
    setSurfaceTextureDemand(consumerId: string, enabled: boolean): void;
    /** Мировой сдвиг потока поля в плоскости XZ. */
    getFlowOffset(out: Vector2): Vector2;
    /** Мировая позиция якоря слоя частиц. */
    getAnchorPosition(out: Vector3): Vector3;
}

export type ParticleWorldInput = ParticleWorldContext | null | undefined;

export function getStaticParticleWindowWidth(chSize: number) {
    return Math.max(1, Number(chSize) || 1) * STATIC_WORLD_CELL_SIZE;
}

/** Нулевой контекст: частицы рисуются над неподвижной пустой плоскостью. */
export const PARTICLE_STATIC_WORLD_CONTEXT: ParticleWorldContext = {
    kind: "particle_world_context",
    available: false,
    unavailableReason: "No particle world provider attached",
    getWindowWidth: getStaticParticleWindowWidth,
    bindMaterialUniforms: () => undefined,
    setSurfaceTextureDemand: () => undefined,
    getFlowOffset: (out) => out.set(0, 0),
    getAnchorPosition: (out) => out.set(0, 0, 0),
};

export function resolveParticleWorldContext(input: ParticleWorldInput): ParticleWorldContext {
    if (!input) return PARTICLE_STATIC_WORLD_CONTEXT;
    return input.kind === "particle_world_context" ? input : PARTICLE_STATIC_WORLD_CONTEXT;
}
