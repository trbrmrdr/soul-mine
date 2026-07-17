import * as THREE from "three";
import { WorldFlowMotionState } from "../../../../../base/world-flow";
import { SeedValue } from "./SeededRandom";

export type MovementDomain = "PLANET_SURFACE" | "TRANSFER_CORRIDOR" | "OPEN_SPACE";

export const MOVEMENT_DOMAIN = Object.freeze({
    PLANET_SURFACE: "PLANET_SURFACE" as MovementDomain,
    TRANSFER_CORRIDOR: "TRANSFER_CORRIDOR" as MovementDomain,
    OPEN_SPACE: "OPEN_SPACE" as MovementDomain,
});

/** Runtime target used to leave a planet without teleporting to another node. */
export const WORLD_FLOW_FREE_FLIGHT_TARGET_ID = "free-flight";

export type WorldRegionKind = "PLANET" | "ASTEROID";

export type Vector3Value = {
    x: number;
    y: number;
    z: number;
};

export type WorldBoundsSnapshot = {
    min: Vector3Value;
    max: Vector3Value;
};

export type PlanetRegionSnapshot = {
    id: string;
    chunkId: string;
    seed: number;
    center: Vector3Value;
    radius: number;
    surfaceAltitude: number;
    paletteIndex: number;
    neighborIds: ReadonlyArray<string>;
};

export type AsteroidRegionSnapshot = {
    id: string;
    chunkId: string;
    seed: number;
    center: Vector3Value;
    radius: number;
};

export type WorldChunkSnapshot = {
    id: string;
    x: number;
    y: number;
    z: number;
    seed: number;
    center: Vector3Value;
    regionIds: ReadonlyArray<string>;
};

export type WorldRegionGraphSnapshot = {
    seed: number;
    bounds: WorldBoundsSnapshot;
    chunkSize: number;
    planets: ReadonlyArray<PlanetRegionSnapshot>;
    asteroids: ReadonlyArray<AsteroidRegionSnapshot>;
    chunks: ReadonlyArray<WorldChunkSnapshot>;
};

export type WorldGenerationSettings = {
    seed: SeedValue;
    planetCount: number;
    asteroidCount: number;
    chunkSize: number;
    boundsHalfExtentX: number;
    boundsHalfExtentY: number;
    boundsHalfExtentZ: number;
    planetRadiusMin: number;
    planetRadiusMax: number;
    asteroidRadiusMin: number;
    asteroidRadiusMax: number;
    minPlanetSpacing: number;
    surfaceAltitude: number;
};

export const DEFAULT_WORLD_GENERATION_SETTINGS: Readonly<WorldGenerationSettings> = Object.freeze({
    seed: 73129,
    planetCount: 8,
    asteroidCount: 48,
    chunkSize: 800,
    boundsHalfExtentX: 5600,
    boundsHalfExtentY: 3200,
    boundsHalfExtentZ: 5600,
    planetRadiusMin: 150,
    planetRadiusMax: 310,
    asteroidRadiusMin: 10,
    asteroidRadiusMax: 52,
    minPlanetSpacing: 520,
    surfaceAltitude: 34,
});

export type MovementRouteSettings = {
    cruiseSpeed: number;
    surfaceSpeed: number;
    transferSpeed: number;
    spaceSpeed: number;
    arrivalSpeed: number;
    departureDistance: number;
    departureLift: number;
    routeBend: number;
    aimDistance: number;
    aimLateralRange: number;
    aimVerticalRange: number;
    protectedDistance: number;
    arcLengthSamples: number;
    previewPointCount: number;
    slingshotClearance: number;
    slingshotArcRadians: number;
    aimChargeSeconds: number;
    boostReleaseMultiplier: number;
};

export const DEFAULT_MOVEMENT_ROUTE_SETTINGS: Readonly<MovementRouteSettings> = Object.freeze({
    cruiseSpeed: 115,
    surfaceSpeed: 74,
    transferSpeed: 115,
    spaceSpeed: 96,
    arrivalSpeed: 82,
    departureDistance: 180,
    departureLift: 90,
    routeBend: 0.18,
    aimDistance: 1250,
    aimLateralRange: 520,
    aimVerticalRange: 360,
    protectedDistance: 140,
    arcLengthSamples: 64,
    previewPointCount: 96,
    slingshotClearance: 46,
    slingshotArcRadians: Math.PI * 1.15,
    aimChargeSeconds: 0.72,
    boostReleaseMultiplier: 1.35,
});

export type AssistedKinematicSettings = {
    cruiseSpeed: number;
    minimumSpeed: number;
    maximumSpeed: number;
    speedResponse: number;
    routePositionResponse: number;
    routeVelocityResponse: number;
    steerAcceleration: number;
    steerReleaseResponse: number;
    maximumSteerOffset: number;
    lookAheadDistance: number;
};

export const DEFAULT_ASSISTED_KINEMATIC_SETTINGS: Readonly<AssistedKinematicSettings> = Object.freeze({
    cruiseSpeed: 92,
    minimumSpeed: 24,
    maximumSpeed: 190,
    speedResponse: 2.8,
    routePositionResponse: 7.5,
    routeVelocityResponse: 5.5,
    steerAcceleration: 78,
    steerReleaseResponse: 4.5,
    maximumSteerOffset: 58,
    lookAheadDistance: 34,
});

export type WorldFlowMovementSettings = {
    world: WorldGenerationSettings;
    route: MovementRouteSettings;
    controller: AssistedKinematicSettings;
};

export type WorldFlowMovementSettingsPatch = {
    world?: Partial<WorldGenerationSettings>;
    route?: Partial<MovementRouteSettings>;
    controller?: Partial<AssistedKinematicSettings>;
};

export type WorldFlowMovementIntent = {
    steerX?: number;
    steerY?: number;
    throttle?: number;
    boost?: boolean;
    /** Gameplay scale only; aim charge always uses the real update delta. */
    timeScale?: number;
};

/** Camera-independent movement frame supplied by the application adapter. */
export class MovementSteerFrame {
    readonly right = new THREE.Vector3(1, 0, 0);
    readonly up = new THREE.Vector3(0, 1, 0);

    set(right: THREE.Vector3, up: THREE.Vector3) {
        this.right.copy(right);
        this.up.copy(up);
        return this;
    }
}

export class MovementBoundaryState {
    readonly position = new THREE.Vector3();
    readonly velocity = new THREE.Vector3(0, 0, 1);
    readonly acceleration = new THREE.Vector3();
    readonly up = new THREE.Vector3(0, 1, 0);

    copyFrom(source: Readonly<MovementBoundaryState>) {
        this.position.copy(source.position);
        this.velocity.copy(source.velocity);
        this.acceleration.copy(source.acceleration);
        this.up.copy(source.up);
        return this;
    }

    copyFromMotion(source: Readonly<WorldFlowMotionState>) {
        this.position.copy(source.position);
        this.velocity.copy(source.velocity);
        this.acceleration.copy(source.acceleration);
        this.up.copy(source.up);
        return this;
    }
}

export class MovementRouteSample extends MovementBoundaryState {
    readonly tangent = new THREE.Vector3(0, 0, 1);
    readonly right = new THREE.Vector3(1, 0, 0);
    distance = 0;
    normalizedDistance = 0;
    elapsedTime = 0;
    segmentIndex = 0;
    domain: MovementDomain = MOVEMENT_DOMAIN.OPEN_SPACE;
    phase = "route";

    copyFromSample(source: Readonly<MovementRouteSample>) {
        super.copyFrom(source);
        this.tangent.copy(source.tangent);
        this.right.copy(source.right);
        this.distance = source.distance;
        this.normalizedDistance = source.normalizedDistance;
        this.elapsedTime = source.elapsedTime;
        this.segmentIndex = source.segmentIndex;
        this.domain = source.domain;
        this.phase = source.phase;
        return this;
    }
}

export type WorldFlowMovementSimulationSnapshot = {
    domain: MovementDomain;
    mode: MovementDomain;
    regionId: string;
    selectedTargetId: string;
    targetRegionId: string;
    aiming: boolean;
    aimCharge: number;
    aimX: number;
    aimY: number;
    speed: number;
    routeDistance: number;
    routeProgress: number;
    activeRouteLength: number;
    candidateRouteLength: number;
    activeRouteRevision: number;
    candidateRouteRevision: number;
    position: Vector3Value;
    velocity: Vector3Value;
};

export function clampFinite(value: number | undefined, minimum: number, maximum: number, fallback = 0) {
    if (!Number.isFinite(value)) return fallback;
    return Math.max(minimum, Math.min(maximum, value as number));
}
