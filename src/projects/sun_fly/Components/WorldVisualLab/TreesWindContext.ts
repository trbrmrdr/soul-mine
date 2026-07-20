import type { Vector3 } from "three";

/** Узкий wind-port Trees: asset-provider получает только итоговый XZ-вектор. */
export interface TreesWindContext {
    readonly kind: "trees_wind_context";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    getVelocity(samplePosition: Vector3, out: Vector3): Vector3;
}

export type TreesWindInput = TreesWindContext | null | undefined;

/** Заглушка «без ветра»: деревья рисуются, foliage остаётся неподвижной. */
export const TREES_STATIC_WIND_CONTEXT: TreesWindContext = {
    kind: "trees_wind_context",
    available: false,
    unavailableReason: "Источник ветра Trees не подключён; foliage неподвижна",
    getVelocity: (_samplePosition, out) => out.set(0, 0, 0),
};

export function resolveTreesWindContext(input: TreesWindInput): TreesWindContext {
    if (!input) return TREES_STATIC_WIND_CONTEXT;
    return input.kind === "trees_wind_context" ? input : TREES_STATIC_WIND_CONTEXT;
}
