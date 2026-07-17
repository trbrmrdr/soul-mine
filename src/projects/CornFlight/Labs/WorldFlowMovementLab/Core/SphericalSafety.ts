import * as THREE from "three";

const DISTANCE_EPSILON = 1e-7;
const PARAMETER_SKIN_WORLD_UNITS = 1e-4;

/**
 * Minimal structural shape accepted by the safety functions. PlanetRegionNode
 * already satisfies this contract, so the hot path does not need DTO copies.
 */
export interface SphericalSafetyObstacle {
    readonly center: THREE.Vector3;
    readonly radius: number;
}

/** Caller-owned output buffer for continuous segment/sphere tests. */
export class SphericalSweepResult {
    readonly point = new THREE.Vector3();
    readonly normal = new THREE.Vector3(0, 1, 0);
    hit = false;
    startsInside = false;
    fraction = 1;
    exitFraction = 1;
    distance = 0;

    reset(end?: THREE.Vector3) {
        this.hit = false;
        this.startsInside = false;
        this.fraction = 1;
        this.exitFraction = 1;
        this.distance = 0;
        if (end) this.point.copy(end);
        this.normal.set(0, 1, 0);
        return this;
    }
}

/** Caller-owned output buffer for the camera line resolver. */
export class SphericalCameraResolveResult {
    readonly position = new THREE.Vector3();
    safe = true;
    blocked = false;
    startedInside = false;
    radiusClamped = false;
    obstacleIndex = -1;
    fraction = 1;

    reset(desired?: THREE.Vector3) {
        this.safe = true;
        this.blocked = false;
        this.startedInside = false;
        this.radiusClamped = false;
        this.obstacleIndex = -1;
        this.fraction = 1;
        if (desired) this.position.copy(desired);
        return this;
    }
}

/**
 * Reusable temporaries for resolveCameraPointAlongHeroLine. Construct once at
 * the owner boundary; none of the exported operations allocate per call.
 */
export class SphericalSafetyScratch {
    readonly clampedDesired = new THREE.Vector3();
    readonly sweep = new SphericalSweepResult();
}

/**
 * Projects a point onto or beyond an expanded sphere. Returns true when the
 * point was changed. `fallbackDirection` is used only at the exact centre and
 * keeps that otherwise ambiguous case deterministic.
 */
export function projectPointOutsideSphere(
    point: THREE.Vector3,
    center: THREE.Vector3,
    radius: number,
    clearance: number,
    fallbackDirection: THREE.Vector3 | null,
    out: THREE.Vector3,
) {
    const minimumDistance = expandedRadius(radius, clearance);
    const offsetX = point.x - center.x;
    const offsetY = point.y - center.y;
    const offsetZ = point.z - center.z;
    const distanceSquared = offsetX * offsetX + offsetY * offsetY + offsetZ * offsetZ;
    const minimumDistanceSquared = minimumDistance * minimumDistance;

    if (distanceSquared >= minimumDistanceSquared) {
        out.copy(point);
        return false;
    }

    if (distanceSquared > DISTANCE_EPSILON * DISTANCE_EPSILON) {
        const scale = minimumDistance / Math.sqrt(distanceSquared);
        out.set(
            center.x + offsetX * scale,
            center.y + offsetY * scale,
            center.z + offsetZ * scale,
        );
        return true;
    }

    let directionX = fallbackDirection?.x ?? 0;
    let directionY = fallbackDirection?.y ?? 1;
    let directionZ = fallbackDirection?.z ?? 0;
    const fallbackLengthSquared = directionX * directionX
        + directionY * directionY
        + directionZ * directionZ;
    if (fallbackLengthSquared <= DISTANCE_EPSILON * DISTANCE_EPSILON) {
        directionX = 0;
        directionY = 1;
        directionZ = 0;
    } else {
        const inverseLength = 1 / Math.sqrt(fallbackLengthSquared);
        directionX *= inverseLength;
        directionY *= inverseLength;
        directionZ *= inverseLength;
    }
    out.set(
        center.x + directionX * minimumDistance,
        center.y + directionY * minimumDistance,
        center.z + directionZ * minimumDistance,
    );
    return true;
}

/**
 * Continuous point sweep against a sphere expanded by `clearance`. Unlike a
 * point-only overlap test this catches high-speed crossings between frames.
 * Tangency is reported as a hit. All vectors in `out` are caller-owned.
 */
export function sweepSegmentAgainstExpandedSphere(
    start: THREE.Vector3,
    end: THREE.Vector3,
    center: THREE.Vector3,
    radius: number,
    clearance: number,
    out: SphericalSweepResult,
) {
    out.reset(end);
    const expanded = expandedRadius(radius, clearance);
    const startX = start.x - center.x;
    const startY = start.y - center.y;
    const startZ = start.z - center.z;
    const deltaX = end.x - start.x;
    const deltaY = end.y - start.y;
    const deltaZ = end.z - start.z;
    const deltaLengthSquared = deltaX * deltaX + deltaY * deltaY + deltaZ * deltaZ;
    const expandedSquared = expanded * expanded;
    const c = startX * startX + startY * startY + startZ * startZ - expandedSquared;
    const radialTolerance = DISTANCE_EPSILON * Math.max(1, expandedSquared);
    const startsInside = c < -radialTolerance;
    out.startsInside = startsInside;

    if (deltaLengthSquared <= DISTANCE_EPSILON * DISTANCE_EPSILON) {
        if (!startsInside && c > radialTolerance) return false;
        out.hit = true;
        out.fraction = 0;
        out.exitFraction = 0;
        writeContactNormal(startX, startY, startZ, -deltaX, -deltaY, -deltaZ, out.normal);
        out.point.copy(start);
        return true;
    }

    const b = startX * deltaX + startY * deltaY + startZ * deltaZ;
    const discriminant = b * b - deltaLengthSquared * c;
    const discriminantTolerance = DISTANCE_EPSILON * Math.max(
        1,
        Math.abs(b * b),
        Math.abs(deltaLengthSquared * c),
    );
    if (discriminant < -discriminantTolerance) return false;

    const squareRoot = Math.sqrt(Math.max(0, discriminant));
    const entry = (-b - squareRoot) / deltaLengthSquared;
    const exit = (-b + squareRoot) / deltaLengthSquared;
    const onBoundary = Math.abs(c) <= radialTolerance;

    let fraction = entry;
    if (startsInside) fraction = 0;
    else if (onBoundary && b < 0) fraction = 0;
    else if (onBoundary && b >= 0) return false;

    if (exit < 0 || fraction > 1 || exit < fraction) return false;
    fraction = clamp01(fraction);
    out.hit = true;
    out.fraction = fraction;
    out.exitFraction = clamp01(exit);
    out.distance = Math.sqrt(deltaLengthSquared) * fraction;
    out.point.set(
        start.x + deltaX * fraction,
        start.y + deltaY * fraction,
        start.z + deltaZ * fraction,
    );
    writeContactNormal(
        out.point.x - center.x,
        out.point.y - center.y,
        out.point.z - center.z,
        -deltaX,
        -deltaY,
        -deltaZ,
        out.normal,
    );
    return true;
}

/**
 * Resolves a desired camera point on the hero-to-camera line. The desired
 * distance is clamped before collision testing, then the first expanded planet
 * blocks the camera conservatively. The result therefore cannot exceed
 * `maxHeroRadius` and, for a safe hero start, cannot sit inside a planet.
 *
 * If the hero itself is already inside an expanded sphere, the nearest safe
 * exit on the same line is returned when one exists. `safe === false` reports
 * the geometrically impossible case where the clamped segment never exits.
 */
export function resolveCameraPointAlongHeroLine(
    hero: THREE.Vector3,
    desired: THREE.Vector3,
    obstacles: ReadonlyArray<SphericalSafetyObstacle>,
    clearance: number,
    maxHeroRadius: number,
    out: SphericalCameraResolveResult,
    scratch: SphericalSafetyScratch,
) {
    out.reset(desired);
    const deltaX = desired.x - hero.x;
    const deltaY = desired.y - hero.y;
    const deltaZ = desired.z - hero.z;
    const desiredDistanceSquared = deltaX * deltaX + deltaY * deltaY + deltaZ * deltaZ;
    const desiredDistance = Math.sqrt(desiredDistanceSquared);
    const maximumDistance = sanitizeMaximumRadius(maxHeroRadius);
    let segmentDistance = desiredDistance;

    if (desiredDistance > maximumDistance && desiredDistance > DISTANCE_EPSILON) {
        const scale = maximumDistance / desiredDistance;
        scratch.clampedDesired.set(
            hero.x + deltaX * scale,
            hero.y + deltaY * scale,
            hero.z + deltaZ * scale,
        );
        segmentDistance = maximumDistance;
        out.radiusClamped = true;
    } else {
        scratch.clampedDesired.copy(desired);
    }

    if (segmentDistance <= DISTANCE_EPSILON) {
        out.position.copy(hero);
        out.fraction = 0;
        out.safe = isPointOutsideObstacles(hero, obstacles, clearance);
        out.startedInside = !out.safe;
        return out;
    }

    const parameterSkin = Math.min(1e-3, PARAMETER_SKIN_WORLD_UNITS / segmentDistance);
    let firstEntry = 1;
    let firstObstacle = -1;
    let containingExit = 0;

    for (let index = 0; index < obstacles.length; index += 1) {
        const obstacle = obstacles[index];
        if (!sweepSegmentAgainstExpandedSphere(
            hero,
            scratch.clampedDesired,
            obstacle.center,
            obstacle.radius,
            clearance,
            scratch.sweep,
        )) continue;

        if (scratch.sweep.startsInside) {
            out.startedInside = true;
            if (firstObstacle < 0) firstObstacle = index;
            containingExit = Math.max(containingExit, scratch.sweep.exitFraction);
            continue;
        }
        if (scratch.sweep.fraction < firstEntry) {
            firstEntry = scratch.sweep.fraction;
            firstObstacle = index;
        }
    }

    let resolvedFraction = 1;
    if (!out.startedInside && firstObstacle >= 0) {
        resolvedFraction = Math.max(0, firstEntry - parameterSkin);
        out.blocked = true;
    } else if (out.startedInside) {
        // Expand the union of every overlapping interval that contains the
        // current exit. This handles intersecting planet safety volumes without
        // allocating or sorting an interval list.
        for (let pass = 0; pass < obstacles.length; pass += 1) {
            let extended = false;
            for (let index = 0; index < obstacles.length; index += 1) {
                const obstacle = obstacles[index];
                if (!sweepSegmentAgainstExpandedSphere(
                    hero,
                    scratch.clampedDesired,
                    obstacle.center,
                    obstacle.radius,
                    clearance,
                    scratch.sweep,
                )) continue;
                const entry = scratch.sweep.startsInside ? 0 : scratch.sweep.fraction;
                if (entry <= containingExit + parameterSkin
                    && scratch.sweep.exitFraction > containingExit) {
                    containingExit = scratch.sweep.exitFraction;
                    extended = true;
                }
            }
            if (!extended) break;
        }
        resolvedFraction = containingExit + parameterSkin;
        out.blocked = true;
        if (resolvedFraction > 1) {
            resolvedFraction = 1;
            out.safe = false;
        }
    }

    out.fraction = clamp01(resolvedFraction);
    out.obstacleIndex = out.blocked ? firstObstacle : -1;
    out.position.lerpVectors(hero, scratch.clampedDesired, out.fraction);
    out.safe = out.safe && isPointOutsideObstacles(out.position, obstacles, clearance);
    return out;
}

function isPointOutsideObstacles(
    point: THREE.Vector3,
    obstacles: ReadonlyArray<SphericalSafetyObstacle>,
    clearance: number,
) {
    for (let index = 0; index < obstacles.length; index += 1) {
        const obstacle = obstacles[index];
        const minimumDistance = expandedRadius(obstacle.radius, clearance);
        const tolerance = DISTANCE_EPSILON * Math.max(1, minimumDistance * minimumDistance);
        if (obstacle.center.distanceToSquared(point) < minimumDistance * minimumDistance - tolerance) {
            return false;
        }
    }
    return true;
}

function writeContactNormal(
    x: number,
    y: number,
    z: number,
    fallbackX: number,
    fallbackY: number,
    fallbackZ: number,
    out: THREE.Vector3,
) {
    let lengthSquared = x * x + y * y + z * z;
    if (lengthSquared > DISTANCE_EPSILON * DISTANCE_EPSILON) {
        const inverseLength = 1 / Math.sqrt(lengthSquared);
        out.set(x * inverseLength, y * inverseLength, z * inverseLength);
        return;
    }
    lengthSquared = fallbackX * fallbackX + fallbackY * fallbackY + fallbackZ * fallbackZ;
    if (lengthSquared > DISTANCE_EPSILON * DISTANCE_EPSILON) {
        const inverseLength = 1 / Math.sqrt(lengthSquared);
        out.set(
            fallbackX * inverseLength,
            fallbackY * inverseLength,
            fallbackZ * inverseLength,
        );
        return;
    }
    out.set(0, 1, 0);
}

function expandedRadius(radius: number, clearance: number) {
    const safeRadius = Number.isFinite(radius) ? Math.max(0, radius) : 0;
    const safeClearance = Number.isFinite(clearance) ? Math.max(0, clearance) : 0;
    return safeRadius + safeClearance;
}

function sanitizeMaximumRadius(value: number) {
    if (value === Number.POSITIVE_INFINITY) return value;
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, value);
}

function clamp01(value: number) {
    return Math.max(0, Math.min(1, value));
}
