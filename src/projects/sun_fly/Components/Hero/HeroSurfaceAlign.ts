import { Quaternion, Vector3 } from "three";

import type { WorldField } from "../WorldField/WorldField";

type HeroSurfaceAlignUpdateArgs = {
    normal: Vector3;
    surfaceHeight: number;
    heroY: number;
    delta: number;
    isGrounded: boolean;
    alignH: number;
};

type HeroSurfaceNormalSampler = {
    sampleNormal(position: Vector3): Vector3;
};

export class HeroSurfaceAlign {
    readonly normal = new Vector3(0, 1, 0);
    readonly worldUp = new Vector3(0, 1, 0);
    readonly up = new Vector3(0, 1, 0);
    readonly quaternion = new Quaternion();

    private readonly _probeDistance = 0.18;
    private readonly _queryPoints = [
        new Vector3(),
        new Vector3(),
        new Vector3(),
        new Vector3(),
        new Vector3(),
    ];
    private readonly _tiltTarget = new Quaternion();
    private readonly _tiltCurrent = new Quaternion();
    private readonly _blendNormal = new Vector3(0, 1, 0);
    private readonly _tiltSmooth = 10;

    buildQueryPoints(heroPos: Vector3) {
        const d = this._probeDistance;
        this._queryPoints[0].copy(heroPos);
        this._queryPoints[1].copy(heroPos);
        this._queryPoints[1].x += d;
        this._queryPoints[2].copy(heroPos);
        this._queryPoints[2].x -= d;
        this._queryPoints[3].copy(heroPos);
        this._queryPoints[3].z += d;
        this._queryPoints[4].copy(heroPos);
        this._queryPoints[4].z -= d;
        return this._queryPoints;
    }

    /** Legacy-compatible normal query через узкий sampler, без зависимости от renderer-а. */
    resolveNormal(points: Vector3[] | null, surface: HeroSurfaceNormalSampler, heroPos: Vector3) {
        if (!points || points.length < 5) {
            this.normal.copy(surface.sampleNormal(heroPos));
            return this.normal;
        }

        const d = Math.max(0.0001, this._probeDistance * 2);
        const dhdx = (points[1].y - points[2].y) / d;
        const dhdz = (points[3].y - points[4].y) / d;

        this.normal.set(-dhdx, 1, -dhdz).normalize();
        return this.normal;
    }

    /**
     * Five production height reads, no temporary arrays/vectors. The previous
     * path sampled the center/normal once in SurfaceFieldAdapter and then five
     * more points here, which multiplied allocation pressure under substeps.
     */
    sampleWorldField(worldField: WorldField, heroPos: Vector3) {
        const points = this.buildQueryPoints(heroPos);
        for (let index = 0; index < points.length; index++) {
            points[index].y = worldField.sampleHeightWorld(points[index]);
        }

        const d = Math.max(0.0001, this._probeDistance * 2);
        const dhdx = (points[1].y - points[2].y) / d;
        const dhdz = (points[3].y - points[4].y) / d;
        this.normal.set(-dhdx, 1, -dhdz).normalize();
        return points[0].y;
    }

    updateTilt({
        normal,
        surfaceHeight,
        heroY,
        delta,
        isGrounded,
        alignH,
    }: HeroSurfaceAlignUpdateArgs) {
        if (isGrounded) {
            this._blendNormal.copy(normal);
        } else {
            const safeAlignH = Math.max(0.001, alignH);
            const t = 1 - Math.min(1, Math.max(0, (heroY - surfaceHeight) / safeAlignH));
            this._blendNormal.copy(this.worldUp).lerp(normal, t);
            if (this._blendNormal.lengthSq() <= 0.000001) {
                this._blendNormal.copy(this.worldUp);
            } else {
                this._blendNormal.normalize();
            }
        }

        this._tiltTarget.setFromUnitVectors(this.worldUp, this._blendNormal);
        const lerpK = Math.min(1, delta * this._tiltSmooth);
        this._tiltCurrent.slerpQuaternions(
            this.quaternion,
            this._tiltTarget,
            lerpK,
        );
        this.quaternion.copy(this._tiltCurrent);
        this.up.copy(this.worldUp).applyQuaternion(this.quaternion).normalize();
    }
}
