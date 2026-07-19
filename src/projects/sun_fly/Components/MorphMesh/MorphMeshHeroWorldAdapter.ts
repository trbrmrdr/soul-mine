import { Vector3 } from "three";

import type {
    HeroSurfaceSource,
    HeroWorldMotionContext,
} from "../Hero/HeroWorldContext";
import type { MorphMesh } from "./MorphMesh";

/**
 * Production integration boundary между MorphMesh и Hero.
 *
 * Hero получает только HeroWorldMotionContext и не знает ни о рендерере,
 * ни о tmpCameraPos. Адаптер не владеет lifecycle и не создаёт второй мир.
 */
export class MorphMeshHeroWorldAdapter implements HeroWorldMotionContext {
    readonly kind = "hero_world_context" as const;
    readonly surface: HeroSurfaceSource;
    private readonly _cameraPoint = new Vector3();

    constructor(private readonly _source: MorphMesh) {
        this.surface = {
            get available() {
                return _source.worldField != null;
            },
            get unavailableReason() {
                return _source.worldField ? null : "WorldField is unavailable";
            },
            get worldField() {
                return _source.worldField ?? null;
            },
            getSampleSpacing: () => {
                const chunk = _source.worldField?.chunkConfig;
                if (!chunk) return 0.625;
                return Math.max(0.0001, Number(chunk.chunkSize) || 0)
                    / Math.max(1, Number(chunk.chunkResolution) || 1);
            },
            getFlowVelocity: (out) => {
                const speed = _source.worldField?.speed ?? _source.config.shaderMat.speed;
                return out.set(Number(speed?.x) || 0, 0, Number(speed?.y) || 0);
            },
            getSamplingVelocity: (out) => {
                const speed = _source.worldField?.speed ?? _source.config.shaderMat.speed;
                return out.set(Number(speed?.x) || 0, 0, -(Number(speed?.y) || 0));
            },
        };
    }

    beginSamplingFrame(simulatedDelta: number) {
        this._source.beginPhysicsSamplingFrame(simulatedDelta);
    }

    setSamplingProgress(progress: number) {
        this._source.setPhysicsSamplingProgress(progress);
    }

    endSamplingFrame() {
        this._source.endPhysicsSamplingFrame();
    }

    getSamplingTimeScale(simulatedDelta: number) {
        return this._source.getPhysicsSamplingTimeScale(simulatedDelta);
    }

    applyWorldScroll(move: Vector3) {
        this._source.applyScroll(move);
    }

    syncCameraPosition(cameraPosition: Vector3, heroRootPosition: Vector3) {
        this._cameraPoint
            .set(-cameraPosition.x, -cameraPosition.z, cameraPosition.y)
            .add(heroRootPosition);
        this._source.tmpCameraPos.copy(this._source.worldToLocal(this._cameraPoint));
    }
}

export function createMorphMeshHeroWorldContext(source: MorphMesh) {
    return new MorphMeshHeroWorldAdapter(source);
}
