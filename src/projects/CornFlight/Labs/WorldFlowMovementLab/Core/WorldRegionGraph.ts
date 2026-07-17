import * as THREE from "three";
import {
    WORLD_FLOW_DOMAIN,
    WorldFlowRegionNode,
    WorldFlowTargetAnchor,
    WorldFlowTransitionEdge,
    WorldFlowWorldGraph,
} from "../../../../../base/world-flow";
import { deriveSeed, normalizeSeed, SeededRandom } from "./SeededRandom";
import {
    AsteroidRegionSnapshot,
    DEFAULT_WORLD_GENERATION_SETTINGS,
    PlanetRegionSnapshot,
    WorldChunkSnapshot,
    WorldGenerationSettings,
    WorldRegionGraphSnapshot,
} from "./WorldFlowMovementTypes";

const MIN_PLANET_COUNT = 6;
const PLACEMENT_ATTEMPTS = 160;

export class PlanetRegionNode {
    readonly kind = "PLANET" as const;
    readonly center = new THREE.Vector3();
    readonly neighborIds: string[] = [];
    id = "";
    chunkId = "";
    seed = 1;
    radius = 100;
    surfaceAltitude = 20;
    paletteIndex = 0;
}

export class AsteroidRegionNode {
    readonly kind = "ASTEROID" as const;
    readonly center = new THREE.Vector3();
    id = "";
    chunkId = "";
    seed = 1;
    radius = 10;
}

export class WorldChunkNode {
    readonly center = new THREE.Vector3();
    readonly regionIds: string[] = [];
    id = "";
    x = 0;
    y = 0;
    z = 0;
    seed = 1;
}

/**
 * Deterministic region topology. It owns gameplay metadata and mirrors semantic
 * regions/anchors into the shared engine-neutral WorldFlowWorldGraph.
 */
export class WorldRegionGraph {
    private _topology = new WorldFlowWorldGraph();
    private readonly _planetById = new Map<string, PlanetRegionNode>();
    private readonly _asteroidById = new Map<string, AsteroidRegionNode>();
    private readonly _chunkById = new Map<string, WorldChunkNode>();
    private readonly _planets: PlanetRegionNode[] = [];
    private readonly _asteroids: AsteroidRegionNode[] = [];
    private readonly _chunks: WorldChunkNode[] = [];
    private readonly _rng = new SeededRandom();
    private readonly _candidate = new THREE.Vector3();
    private readonly _boundsMin = new THREE.Vector3();
    private readonly _boundsMax = new THREE.Vector3();
    private _settings: WorldGenerationSettings = copyGenerationSettings(DEFAULT_WORLD_GENERATION_SETTINGS);
    private _seed = normalizeSeed(DEFAULT_WORLD_GENERATION_SETTINGS.seed);

    get topology() { return this._topology; }
    get seed() { return this._seed; }
    get settings(): Readonly<WorldGenerationSettings> { return this._settings; }
    get boundsMin(): Readonly<THREE.Vector3> { return this._boundsMin; }
    get boundsMax(): Readonly<THREE.Vector3> { return this._boundsMax; }
    get planets(): ReadonlyArray<PlanetRegionNode> { return this._planets; }
    get asteroids(): ReadonlyArray<AsteroidRegionNode> { return this._asteroids; }
    get chunks(): ReadonlyArray<WorldChunkNode> { return this._chunks; }

    generate(settings: Partial<WorldGenerationSettings> = {}) {
        this._settings = sanitizeGenerationSettings({
            ...DEFAULT_WORLD_GENERATION_SETTINGS,
            ...settings,
        });
        this._seed = normalizeSeed(this._settings.seed);
        this._rng.reset(this._seed);
        this._boundsMin.set(
            -this._settings.boundsHalfExtentX,
            -this._settings.boundsHalfExtentY,
            -this._settings.boundsHalfExtentZ,
        );
        this._boundsMax.copy(this._boundsMin).multiplyScalar(-1);
        this._clear();

        this._generatePlanets();
        this._generateAsteroids();
        this._connectNearestPlanets();
        return this;
    }

    regenerate(seed: number | string = this._settings.seed) {
        return this.generate({ ...this._settings, seed });
    }

    getPlanet(id: string) { return this._planetById.get(id) ?? null; }
    getAsteroid(id: string) { return this._asteroidById.get(id) ?? null; }
    getChunk(id: string) { return this._chunkById.get(id) ?? null; }

    findNearestPlanet(position: THREE.Vector3, excludedId = "") {
        let nearest: PlanetRegionNode | null = null;
        let nearestDistanceSq = Number.POSITIVE_INFINITY;
        for (let index = 0; index < this._planets.length; index += 1) {
            const planet = this._planets[index];
            if (planet.id === excludedId) continue;
            const distanceSq = planet.center.distanceToSquared(position);
            if (distanceSq < nearestDistanceSq) {
                nearest = planet;
                nearestDistanceSq = distanceSq;
            }
        }
        return nearest;
    }

    findNearestAsteroid(position: THREE.Vector3) {
        let nearest: AsteroidRegionNode | null = null;
        let nearestDistanceSq = Number.POSITIVE_INFINITY;
        for (let index = 0; index < this._asteroids.length; index += 1) {
            const asteroid = this._asteroids[index];
            const distanceSq = asteroid.center.distanceToSquared(position);
            if (distanceSq < nearestDistanceSq) {
                nearest = asteroid;
                nearestDistanceSq = distanceSq;
            }
        }
        return nearest;
    }

    createSnapshot(): WorldRegionGraphSnapshot {
        return {
            seed: this._seed,
            bounds: {
                min: vectorSnapshot(this._boundsMin),
                max: vectorSnapshot(this._boundsMax),
            },
            chunkSize: this._settings.chunkSize,
            planets: this._planets.map((planet): PlanetRegionSnapshot => ({
                id: planet.id,
                chunkId: planet.chunkId,
                seed: planet.seed,
                center: vectorSnapshot(planet.center),
                radius: planet.radius,
                surfaceAltitude: planet.surfaceAltitude,
                paletteIndex: planet.paletteIndex,
                neighborIds: planet.neighborIds.slice(),
            })),
            asteroids: this._asteroids.map((asteroid): AsteroidRegionSnapshot => ({
                id: asteroid.id,
                chunkId: asteroid.chunkId,
                seed: asteroid.seed,
                center: vectorSnapshot(asteroid.center),
                radius: asteroid.radius,
            })),
            chunks: this._chunks.map((chunk): WorldChunkSnapshot => ({
                id: chunk.id,
                x: chunk.x,
                y: chunk.y,
                z: chunk.z,
                seed: chunk.seed,
                center: vectorSnapshot(chunk.center),
                regionIds: chunk.regionIds.slice(),
            })),
        };
    }

    private _clear() {
        this._topology = new WorldFlowWorldGraph();
        this._planetById.clear();
        this._asteroidById.clear();
        this._chunkById.clear();
        this._planets.length = 0;
        this._asteroids.length = 0;
        this._chunks.length = 0;
    }

    private _generatePlanets() {
        const count = this._settings.planetCount;
        for (let index = 0; index < count; index += 1) {
            const radius = this._rng.range(
                this._settings.planetRadiusMin,
                this._settings.planetRadiusMax,
            );
            if (index === 0) this._candidate.set(0, 0, 0);
            else this._findPlanetPosition(index, radius, this._candidate);

            const planet = new PlanetRegionNode();
            planet.id = `planet-${index}`;
            planet.seed = deriveSeed(this._seed, planet.id);
            planet.center.copy(this._candidate);
            planet.radius = radius;
            planet.surfaceAltitude = this._settings.surfaceAltitude;
            planet.paletteIndex = index % 4;
            planet.chunkId = this._registerChunk(planet.id, planet.center).id;
            this._planets.push(planet);
            this._planetById.set(planet.id, planet);

            const region = new WorldFlowRegionNode(planet.id, WORLD_FLOW_DOMAIN.SURFACE);
            region.position.copy(planet.center);
            this._topology.addRegion(region);
            const anchor = new WorldFlowTargetAnchor(`${planet.id}-surface`, planet.id, "surface");
            anchor.localPosition.set(planet.radius + planet.surfaceAltitude, 0, 0);
            anchor.captureRadius = Math.max(planet.surfaceAltitude, planet.radius * 0.1);
            this._topology.addTargetAnchor(anchor);
        }
    }

    private _findPlanetPosition(index: number, radius: number, target: THREE.Vector3) {
        const marginX = Math.max(radius, this._settings.planetRadiusMax);
        const marginY = Math.max(radius, this._settings.planetRadiusMax);
        const marginZ = Math.max(radius, this._settings.planetRadiusMax);
        for (let attempt = 0; attempt < PLACEMENT_ATTEMPTS; attempt += 1) {
            target.set(
                this._rng.range(this._boundsMin.x + marginX, this._boundsMax.x - marginX),
                this._rng.range(this._boundsMin.y + marginY, this._boundsMax.y - marginY),
                this._rng.range(this._boundsMin.z + marginZ, this._boundsMax.z - marginZ),
            );
            if (this._isPlanetPositionClear(target, radius)) return target;
        }

        // Guaranteed deterministic fallback for unusually dense user settings.
        const goldenAngle = Math.PI * (3 - Math.sqrt(5));
        const layer = Math.ceil(Math.cbrt(index + 1));
        const radialScale = Math.min(
            this._settings.boundsHalfExtentX,
            this._settings.boundsHalfExtentZ,
        ) * Math.min(0.86, 0.22 + layer * 0.11);
        const angle = index * goldenAngle;
        target.set(
            Math.cos(angle) * radialScale,
            this._settings.boundsHalfExtentY * 0.72 * Math.sin(index * 1.371),
            Math.sin(angle) * radialScale,
        );
        return target;
    }

    private _isPlanetPositionClear(position: THREE.Vector3, radius: number) {
        for (let index = 0; index < this._planets.length; index += 1) {
            const existing = this._planets[index];
            const minimum = radius + existing.radius + this._settings.minPlanetSpacing;
            if (existing.center.distanceToSquared(position) < minimum * minimum) return false;
        }
        return true;
    }

    private _generateAsteroids() {
        for (let index = 0; index < this._settings.asteroidCount; index += 1) {
            const asteroid = new AsteroidRegionNode();
            asteroid.id = `asteroid-${index}`;
            asteroid.seed = deriveSeed(this._seed, asteroid.id);
            asteroid.radius = this._rng.range(
                this._settings.asteroidRadiusMin,
                this._settings.asteroidRadiusMax,
            );
            this._findAsteroidPosition(asteroid.radius, asteroid.center);
            asteroid.chunkId = this._registerChunk(asteroid.id, asteroid.center).id;
            this._asteroids.push(asteroid);
            this._asteroidById.set(asteroid.id, asteroid);

            const region = new WorldFlowRegionNode(asteroid.id, WORLD_FLOW_DOMAIN.SPACE);
            region.position.copy(asteroid.center);
            this._topology.addRegion(region);
        }
    }

    private _findAsteroidPosition(radius: number, target: THREE.Vector3) {
        for (let attempt = 0; attempt < PLACEMENT_ATTEMPTS; attempt += 1) {
            target.set(
                this._rng.range(this._boundsMin.x, this._boundsMax.x),
                this._rng.range(this._boundsMin.y, this._boundsMax.y),
                this._rng.range(this._boundsMin.z, this._boundsMax.z),
            );
            let clear = true;
            for (let planetIndex = 0; planetIndex < this._planets.length; planetIndex += 1) {
                const planet = this._planets[planetIndex];
                const minimum = radius + planet.radius + planet.surfaceAltitude * 3;
                if (planet.center.distanceToSquared(target) < minimum * minimum) {
                    clear = false;
                    break;
                }
            }
            if (clear) return target;
        }
        target.set(this._rng.signed(), this._rng.signed(), this._rng.signed())
            .normalize()
            .multiply(new THREE.Vector3(
                this._settings.boundsHalfExtentX * 0.8,
                this._settings.boundsHalfExtentY * 0.8,
                this._settings.boundsHalfExtentZ * 0.8,
            ));
        return target;
    }

    private _registerChunk(regionId: string, position: THREE.Vector3) {
        const size = this._settings.chunkSize;
        const x = Math.floor(position.x / size);
        const y = Math.floor(position.y / size);
        const z = Math.floor(position.z / size);
        const id = `chunk:${x}:${y}:${z}`;
        let chunk = this._chunkById.get(id);
        if (!chunk) {
            chunk = new WorldChunkNode();
            chunk.id = id;
            chunk.x = x;
            chunk.y = y;
            chunk.z = z;
            chunk.seed = deriveSeed(this._seed, id);
            chunk.center.set((x + 0.5) * size, (y + 0.5) * size, (z + 0.5) * size);
            this._chunkById.set(id, chunk);
            this._chunks.push(chunk);
        }
        chunk.regionIds.push(regionId);
        return chunk;
    }

    private _connectNearestPlanets() {
        for (let sourceIndex = 0; sourceIndex < this._planets.length; sourceIndex += 1) {
            const source = this._planets[sourceIndex];
            const sorted = this._planets
                .filter((planet) => planet !== source)
                .map((planet) => ({ planet, distanceSq: source.center.distanceToSquared(planet.center) }))
                .sort((left, right) => left.distanceSq - right.distanceSq || left.planet.id.localeCompare(right.planet.id));
            const neighborCount = Math.min(3, sorted.length);
            for (let neighborIndex = 0; neighborIndex < neighborCount; neighborIndex += 1) {
                const target = sorted[neighborIndex].planet;
                source.neighborIds.push(target.id);
                const transitionId = `${source.id}->${target.id}`;
                if (!this._topology.getTransition(transitionId)) {
                    this._topology.addTransition(new WorldFlowTransitionEdge(
                        transitionId,
                        source.id,
                        target.id,
                        `${source.id}-surface`,
                        `${target.id}-surface`,
                    ));
                }
            }
        }
    }
}

function sanitizeGenerationSettings(settings: WorldGenerationSettings): WorldGenerationSettings {
    const planetRadiusMin = positive(settings.planetRadiusMin, 1);
    const planetRadiusMax = Math.max(planetRadiusMin, positive(settings.planetRadiusMax, planetRadiusMin));
    const asteroidRadiusMin = positive(settings.asteroidRadiusMin, 0.1);
    const asteroidRadiusMax = Math.max(asteroidRadiusMin, positive(settings.asteroidRadiusMax, asteroidRadiusMin));
    return {
        seed: settings.seed,
        planetCount: Math.max(MIN_PLANET_COUNT, Math.floor(positive(settings.planetCount, MIN_PLANET_COUNT))),
        asteroidCount: Math.max(1, Math.floor(positive(settings.asteroidCount, 1))),
        chunkSize: positive(settings.chunkSize, 100),
        boundsHalfExtentX: positive(settings.boundsHalfExtentX, 1000),
        boundsHalfExtentY: positive(settings.boundsHalfExtentY, 1000),
        boundsHalfExtentZ: positive(settings.boundsHalfExtentZ, 1000),
        planetRadiusMin,
        planetRadiusMax,
        asteroidRadiusMin,
        asteroidRadiusMax,
        minPlanetSpacing: Math.max(0, finite(settings.minPlanetSpacing, 0)),
        surfaceAltitude: Math.max(0, finite(settings.surfaceAltitude, 0)),
    };
}

function copyGenerationSettings(settings: Readonly<WorldGenerationSettings>): WorldGenerationSettings {
    return { ...settings };
}

function finite(value: number, fallback: number) {
    return Number.isFinite(value) ? value : fallback;
}

function positive(value: number, fallback: number) {
    const normalized = finite(value, fallback);
    return normalized > 0 ? normalized : fallback;
}

function vectorSnapshot(vector: THREE.Vector3) {
    return { x: vector.x, y: vector.y, z: vector.z };
}
