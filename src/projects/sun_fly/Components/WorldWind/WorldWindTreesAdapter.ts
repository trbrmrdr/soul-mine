import { Vector3 } from "three";

import type { TreesWindContext } from "../WorldVisualLab/TreesWindContext";
import type { WorldWind, WorldWindResolvedState } from "./WorldWind";

/** Production-мост WorldWind → Trees без передачи concrete wind owner-а. */
export class WorldWindTreesAdapter implements TreesWindContext {
    readonly kind = "trees_wind_context" as const;
    private readonly _resolved: WorldWindResolvedState = {
        velocity: new Vector3(),
        directionToDeg: 0,
        horizontalSpeed: 0,
        verticalSpeed: 0,
    };

    constructor(private readonly _source: WorldWind) {}

    get available() {
        return true;
    }

    get unavailableReason() {
        return null;
    }

    getVelocity(samplePosition: Vector3, out: Vector3) {
        const resolved = this._source.resolveDirectionalConsumer(
            "trees",
            0,
            0,
            samplePosition,
            this._resolved,
        );
        return out.copy(resolved.velocity);
    }
}

export function createWorldWindTreesContext(source: WorldWind) {
    return new WorldWindTreesAdapter(source);
}
