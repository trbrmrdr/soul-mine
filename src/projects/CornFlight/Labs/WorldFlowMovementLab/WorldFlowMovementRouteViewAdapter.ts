import type { MovementRoute } from "./Core/MovementRoute";
import { MovementRouteSample } from "./Core/WorldFlowMovementTypes";
import type {
    WorldFlowMovementRouteView,
    WorldFlowMovementRouteViewSample,
} from "./WorldFlowMovementView";

/**
 * Keeps the render adapter independent from the concrete Core route sampler.
 * One full Core sample is reused for every debug-line vertex.
 */
export class WorldFlowMovementRouteViewAdapter implements WorldFlowMovementRouteView {
    private readonly _sample = new MovementRouteSample();
    private _route: MovementRoute | null = null;

    get length() {
        return this._route?.length ?? 0;
    }

    setRoute(route: MovementRoute | null) {
        this._route = route;
        return this;
    }

    sampleDistance(distance: number, target: WorldFlowMovementRouteViewSample) {
        if (!this._route || this._route.empty) return target;
        this._route.sampleDistance(distance, this._sample);
        target.position.copy(this._sample.position);
        target.tangent.copy(this._sample.tangent);
        target.up.copy(this._sample.up);
        target.right.copy(this._sample.right);
        return target;
    }
}
