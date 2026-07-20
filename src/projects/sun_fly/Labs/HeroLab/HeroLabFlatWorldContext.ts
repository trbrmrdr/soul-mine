import { Vector2, Vector3 } from "three";

import type {
    HeroSurfaceSource,
    HeroWorldMotionContext,
} from "../../Components/Hero/HeroWorldContext";
import type { WorldField } from "../../Components/WorldField/WorldField";

export const HERO_LAB_FLAT_WORLD_MOTION = "HERO_MOVE" as const;

const FLAT_SURFACE_SAMPLE_SPACING = 0.625;

type FlatSurfaceSamplerPort = Pick<
    WorldField,
    "speed" | "sampleHeightWorld" | "sampleNormalWorld"
>;

/**
 * Аналитическая бесконечная плоскость лаборатории. Это не WorldField owner:
 * sampler не создаёт чанки, textures, streaming, config или update-loop.
 */
class HeroLabFlatSurfaceSampler implements FlatSurfaceSamplerPort {
    readonly speed = new Vector2();
    private readonly _normal = new Vector3(0, 1, 0);
    private _surfaceY = 0;

    setSurfaceY(surfaceY: number) {
        this._surfaceY = Number.isFinite(surfaceY) ? surfaceY : 0;
    }

    getSurfaceY() {
        return this._surfaceY;
    }

    sampleHeightWorld(_position: Vector3) {
        return this._surfaceY;
    }

    sampleNormalWorld(_position: Vector3, _eps = FLAT_SURFACE_SAMPLE_SPACING) {
        return this._normal;
    }
}

/**
 * Явный lab-only world context для Motion-режима HeroLab.
 *
 * Плоскость доступна для contact/grounded/collision sampling, но остаётся
 * неподвижной: в HERO_MOVE перемещается герой, а не мир.
 */
export class HeroLabFlatWorldContext implements HeroWorldMotionContext {
    readonly kind = "hero_world_context" as const;
    readonly surface: HeroSurfaceSource;

    private readonly _sampler = new HeroLabFlatSurfaceSampler();

    constructor() {
        this.surface = {
            available: true,
            unavailableReason: null,
            // HeroSurfaceSource пока типизирован concrete WorldField, хотя Hero
            // читает только узкий sampler-port, реализованный выше.
            worldField: this._sampler as unknown as WorldField,
            getSampleSpacing: () => FLAT_SURFACE_SAMPLE_SPACING,
            getFlowVelocity: (out) => out.set(0, 0, 0),
            getSamplingVelocity: (out) => out.set(0, 0, 0),
        };
    }

    setSurfaceY(surfaceY: number) {
        this._sampler.setSurfaceY(surfaceY);
    }

    getSurfaceY() {
        return this._sampler.getSurfaceY();
    }

    beginSamplingFrame(_simulatedDelta: number) {
        return undefined;
    }

    setSamplingProgress(_progress: number) {
        return undefined;
    }

    endSamplingFrame() {
        return undefined;
    }

    getSamplingTimeScale(_simulatedDelta: number) {
        return 1;
    }

    applyWorldScroll(_move: Vector3) {
        return undefined;
    }

    syncCameraPosition(_cameraPosition: Vector3, _heroRootPosition: Vector3) {
        return undefined;
    }
}

export function createHeroLabFlatWorldContext(): HeroLabFlatWorldContext {
    return new HeroLabFlatWorldContext();
}
