import type { Vector3 } from "three";

import type { FieldSample } from "./FieldSample";

export type SpaceFieldDebugOwner =
    | "world_physics"
    | "near"
    | "collider"
    | "capture"
    | "layer"
    | "follow";

export type SpaceFieldDebugMode = "COLLIDER_ONLY" | "ARCADE_FLOW" | "NEAR_FIELD";

export type SpaceFieldDebugVector = {
    key: string;
    vector: Vector3;
    color: string;
    radius: number;
    group?: "start" | "cruise" | "jump" | "dive" | "glide" | "surface" | "field";
    /** Diagnostic ownership only. It must never be read by the motion solver. */
    owner?: SpaceFieldDebugOwner;
};

/**
 * Neutral consumer contract used by Field Debug. A character, vehicle or any
 * future field consumer can provide it without importing the Hero subsystem.
 */
export type SpaceFieldConsumerDebugState = {
    field: FieldSample;
    vectors: SpaceFieldDebugVector[];
    mode?: SpaceFieldDebugMode;
};
