import { Quaternion, Vector3 } from "three";

export const HERO_MAP_ACTOR_SNAPSHOT_SCHEMA_VERSION = 1 as const;

/**
 * Дешёвая read-only проекция Hero для World Map. Карта не владеет моделью,
 * физикой или input и по умолчанию рисует bounds-блок и направления.
 * `active` описывает логический actor и не зависит от representation mode:
 * proxy скрывает production-модель, но не выключает этот snapshot.
 */
export type HeroMapActorSnapshot = {
    readonly schemaVersion: typeof HERO_MAP_ACTOR_SNAPSHOT_SCHEMA_VERSION;
    readonly actorId: "hero";
    active: boolean;
    readonly position: Vector3;
    readonly orientation: Quaternion;
    readonly boundsCenter: Vector3;
    readonly boundsExtents: Vector3;
    boundsRadius: number;
    readonly velocity: Vector3;
    readonly selfVelocity: Vector3;
    readonly heading: Vector3;
    readonly controlDirection: Vector3;
    readonly cameraDirection: Vector3;
    grounded: boolean;
};

export function createHeroMapActorSnapshot(): HeroMapActorSnapshot {
    return {
        schemaVersion: HERO_MAP_ACTOR_SNAPSHOT_SCHEMA_VERSION,
        actorId: "hero",
        active: true,
        position: new Vector3(),
        orientation: new Quaternion(),
        boundsCenter: new Vector3(),
        boundsExtents: new Vector3(0.5, 0.5, 0.5),
        boundsRadius: 0.5,
        velocity: new Vector3(),
        selfVelocity: new Vector3(),
        heading: new Vector3(0, 0, 1),
        controlDirection: new Vector3(0, 0, 1),
        cameraDirection: new Vector3(0, 0, 1),
        grounded: false,
    };
}
