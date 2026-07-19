import { Vector3 } from "three";

import type { WorldField } from "../WorldField/WorldField";

/** Read-only поверхность Hero. `available=false` не является плоскостью y=0. */
export interface HeroSurfaceSource {
    readonly available: boolean;
    readonly unavailableReason: string | null;
    readonly worldField: WorldField | null;
    getSampleSpacing(): number;
    getFlowVelocity(out: Vector3): Vector3;
    getSamplingVelocity(out: Vector3): Vector3;
}

/** Узкий world-port отделяет симуляцию Hero от concrete MorphMesh renderer. */
export interface HeroWorldMotionContext {
    readonly kind: "hero_world_context";
    readonly surface: HeroSurfaceSource;
    beginSamplingFrame(simulatedDelta: number): void;
    setSamplingProgress(progress: number): void;
    endSamplingFrame(): void;
    getSamplingTimeScale(simulatedDelta: number): number;
    applyWorldScroll(move: Vector3): void;
    syncCameraPosition(cameraPosition: Vector3, heroRootPosition: Vector3): void;
}

export type HeroWorldInput = HeroWorldMotionContext | null | undefined;

const NEUTRAL_SURFACE: HeroSurfaceSource = {
    available: false,
    unavailableReason: "No Hero surface provider attached",
    worldField: null,
    getSampleSpacing: () => 0.625,
    getFlowVelocity: (out) => out.set(0, 0, 0),
    getSamplingVelocity: (out) => out.set(0, 0, 0),
};

/** Нулевой контекст для model/camera lab и миров без поверхности. */
export const HERO_STATIC_WORLD_CONTEXT: HeroWorldMotionContext = {
    kind: "hero_world_context",
    surface: NEUTRAL_SURFACE,
    beginSamplingFrame: () => undefined,
    setSamplingProgress: () => undefined,
    endSamplingFrame: () => undefined,
    getSamplingTimeScale: () => 1,
    applyWorldScroll: () => undefined,
    syncCameraPosition: () => undefined,
};

export function resolveHeroWorldContext(input: HeroWorldInput): HeroWorldMotionContext {
    if (!input) return HERO_STATIC_WORLD_CONTEXT;
    return input.kind === "hero_world_context" ? input : HERO_STATIC_WORLD_CONTEXT;
}

export function hasHeroSurface(context: HeroWorldMotionContext) {
    return context.surface.available === true && context.surface.worldField !== null;
}
