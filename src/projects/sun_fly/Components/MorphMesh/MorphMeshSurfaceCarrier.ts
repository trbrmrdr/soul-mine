import { Group, Vector2, Vector4 } from "three";

import type { ProductionFocusSnapshot } from "../WorldField/ProductionFocus";
import type { WorldField } from "../WorldField/WorldField";

/**
 * Surface-only local carrier. Morph root remains the immutable WorldField
 * origin; moving this child keeps existing sector/depth mesh identities.
 */
export class MorphMeshSurfaceCarrier extends Group {
    private readonly _dataFocus = new Vector2();
    private readonly _textureCenter = new Vector2();

    constructor() {
        super();
        this.name = "MorphMeshSurfaceCarrier";
    }

    setProductionFocus(focus: ProductionFocusSnapshot | null | undefined) {
        if (!focus?.valid) {
            this.position.set(0, 0, 0);
            return;
        }
        this.position.set(
            focus.localRenderPosition.x - focus.origin.x,
            0,
            focus.localRenderPosition.z - focus.origin.z,
        );
    }

    /**
     * Group translation is absent from vertex-local coordinates, therefore
     * Morph height materials use F-T. Generic non-carrier consumers keep B-T.
     */
    resolveHeightTextureOffset(worldField: WorldField, out: Vector2) {
        worldField.getDataWindowCenterField(this._dataFocus);
        worldField.getHeightTextureCenterField(this._textureCenter);
        return out.set(
            this._dataFocus.x - this._textureCenter.x,
            this._dataFocus.y - this._textureCenter.y,
        );
    }

    /** Carrier-local XZ is centred on F, so analytic sampling uses F directly. */
    resolveAnalyticHeightOffset(worldField: WorldField, out: Vector4) {
        worldField.getDataWindowCenterField(this._dataFocus);
        out.x = this._dataFocus.x;
        out.y = this._dataFocus.y;
        return out;
    }
}

export default MorphMeshSurfaceCarrier;
