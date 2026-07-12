import * as THREE from "three";
import type { CornFlightConfig } from "../CornFlightConfig";
import type { CornFlightPlanet, CornFlightPlanetDefinition } from "../Objects/Planet";

type PlanetEntity = {
    mesh: THREE.Mesh;
    kind: "coin" | "obstacle";
};

type ClassicEntity = {
    mesh: THREE.Mesh;
    angle: number;
    distance: number;
    kind: "coin" | "obstacle";
};

type PlanetField = {
    group: THREE.Group;
    entities: PlanetEntity[];
    definition: CornFlightPlanetDefinition;
};

type Particle = {
    mesh: THREE.Mesh;
    velocity: THREE.Vector3;
    life: number;
};

export type CornFlightGameRuntime = {
    speed: number;
    energy: number;
    distance: number;
    level: number;
    status: "ready" | "playing" | "gameover" | "waitingReplay";
    coins: number;
};

export type CornFlightGameMode = "classic" | "planetary";

const Z_AXIS = new THREE.Vector3(0, 0, 1);

const seededRandom = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
};

export class CornFlightGame extends THREE.Group {
    readonly runtime: CornFlightGameRuntime = {
        speed: 0,
        energy: 100,
        distance: 0,
        level: 1,
        status: "ready",
        coins: 0,
    };

    collisionX = 0;
    collisionY = 0;

    private readonly _coinGeometry = new THREE.TorusGeometry(5, 2, 5, 8);
    private readonly _obstacleGeometry = new THREE.TetrahedronGeometry(8, 1);
    private readonly _particleGeometry = new THREE.TetrahedronGeometry(2, 0);
    private readonly _coinMaterial: THREE.MeshPhongMaterial;
    private readonly _obstacleMaterial: THREE.MeshPhongMaterial;
    private readonly _particleMaterials: Record<string, THREE.MeshPhongMaterial>;
    private readonly _particles: Particle[] = [];
    private readonly _classicEntities: ClassicEntity[] = [];
    private _previousField: PlanetField | null = null;
    private _currentField: PlanetField | null = null;
    private _nextField: PlanetField | null = null;
    private _currentPlanet: CornFlightPlanet | null = null;
    private _nextPlanet: CornFlightPlanet | null = null;
    private _seed = 13579;
    private _gameOverElapsed = 0;
    private _lastCoinSpawn = 0;
    private _lastObstacleSpawn = 0;
    private readonly _airplaneLocal = new THREE.Vector3();

    constructor(
        private readonly _config: CornFlightConfig,
        private readonly _mode: CornFlightGameMode = "planetary",
    ) {
        super();
        this.name = "corn-flight-gameplay";
        this._coinMaterial = new THREE.MeshPhongMaterial({
            color: _config.palette.yellow,
            emissive: _config.palette.yellow,
            emissiveIntensity: 0.08,
            flatShading: true,
        });
        this._obstacleMaterial = new THREE.MeshPhongMaterial({ color: _config.palette.red, flatShading: true });
        this._particleMaterials = {
            coin: new THREE.MeshPhongMaterial({ color: _config.palette.blue, flatShading: true }),
            hit: new THREE.MeshPhongMaterial({ color: _config.palette.red, flatShading: true }),
        };
        this.reset("ready");
    }

    bindPlanets(currentPlanet: CornFlightPlanet, nextPlanet: CornFlightPlanet) {
        if (this._mode !== "planetary") return;
        this._disposeField(this._previousField);
        this._disposeField(this._currentField);
        this._disposeField(this._nextField);
        this._previousField = null;
        this._currentPlanet = currentPlanet;
        this._nextPlanet = nextPlanet;
        this._currentField = this._createField(currentPlanet);
        this._nextField = this._createField(nextPlanet);
    }

    promoteNextPlanet(nextPlanet: CornFlightPlanet) {
        if (this._mode !== "planetary") return;
        this._disposeField(this._previousField);
        this._previousField = this._currentField;
        this._currentField = this._nextField;
        this._currentPlanet = this._nextPlanet;
        this._nextPlanet = nextPlanet;
        this._nextField = this._createField(nextPlanet);
    }

    reset(status: "ready" | "playing" = "playing") {
        this._classicEntities.forEach((entity) => entity.mesh.removeFromParent());
        this._classicEntities.length = 0;
        this._particles.forEach((particle) => particle.mesh.removeFromParent());
        this._particles.length = 0;
        this.runtime.speed = this._config.gameplay.baseSpeed;
        this.runtime.energy = 100;
        this.runtime.distance = 0;
        this.runtime.level = 1;
        this.runtime.status = status;
        this.runtime.coins = 0;
        this.collisionX = 0;
        this.collisionY = 0;
        this._seed = 13579;
        this._gameOverElapsed = 0;
        this._lastCoinSpawn = 0;
        this._lastObstacleSpawn = 0;
        if (this._currentPlanet && this._nextPlanet) this.bindPlanets(this._currentPlanet, this._nextPlanet);
    }

    start() {
        if (this.runtime.status === "ready") this.runtime.status = "playing";
    }

    update(delta: number, airplaneWorldPosition: THREE.Vector3, speedOverride?: number) {
        const config = this._config.gameplay;
        if (this.runtime.status === "gameover") {
            this._gameOverElapsed += delta;
            this.runtime.speed *= Math.exp(-1.8 * delta);
            this._updateParticles(delta);
            if (this._gameOverElapsed >= 1.35) this.runtime.status = "waitingReplay";
            return;
        }
        if (!config.enabled || this.runtime.status !== "playing") {
            this._updateParticles(delta);
            return;
        }

        this.runtime.speed = Number.isFinite(speedOverride)
            ? Math.max(0, Number(speedOverride))
            : Math.min(config.maxSpeed, this.runtime.speed + config.acceleration * delta);
        this.runtime.distance += this.runtime.speed * delta * 50;
        this.runtime.level = 1 + Math.floor(this.runtime.distance / 1000);
        this.runtime.energy = Math.max(0, this.runtime.energy - config.energyDrain * this.runtime.speed * delta);
        if (this.runtime.energy <= 0) {
            this.runtime.status = "gameover";
            this._gameOverElapsed = 0;
        }

        if (this._mode === "classic") {
            if (this.runtime.distance - this._lastCoinSpawn >= config.coinSpawnDistance) {
                this._spawnClassicCoins();
                this._lastCoinSpawn = this.runtime.distance;
            }
            if (this.runtime.distance - this._lastObstacleSpawn >= config.obstacleSpawnDistance) {
                this._spawnClassicObstacles();
                this._lastObstacleSpawn = this.runtime.distance;
            }
            this._updateClassicEntities(delta, airplaneWorldPosition);
        } else {
            this._updateEntities(delta, airplaneWorldPosition);
        }
        this._updateParticles(delta);
        const collisionDecay = Math.exp(-5 * delta);
        this.collisionX *= collisionDecay;
        this.collisionY *= collisionDecay;
    }

    applyConfig(config: CornFlightConfig) {
        this._coinMaterial.color.set(config.palette.yellow);
        this._coinMaterial.emissive.set(config.palette.yellow);
        this._obstacleMaterial.color.set(config.palette.red);
        this._particleMaterials.coin.color.set(config.palette.blue);
        this._particleMaterials.hit.color.set(config.palette.red);
        const wireframe = config.debug.wireframe;
        this._coinMaterial.wireframe = wireframe;
        this._obstacleMaterial.wireframe = wireframe;
    }

    dispose() {
        this._disposeField(this._previousField);
        this._disposeField(this._currentField);
        this._disposeField(this._nextField);
        this.clear();
        this._coinGeometry.dispose();
        this._obstacleGeometry.dispose();
        this._particleGeometry.dispose();
        this._coinMaterial.dispose();
        this._obstacleMaterial.dispose();
        Object.values(this._particleMaterials).forEach((material) => material.dispose());
        this._classicEntities.length = 0;
        this._particles.length = 0;
    }

    private _spawnClassicCoins() {
        const count = 5 + Math.min(5, this.runtime.level);
        const baseDistance = this._config.sea.radius + this._config.airplane.defaultHeight
            + (this._random() * 2 - 1) * Math.max(10, this._config.airplane.rangeY - 20);
        for (let index = 0; index < count; index += 1) {
            const mesh = new THREE.Mesh(this._coinGeometry, this._coinMaterial);
            mesh.castShadow = true;
            this._classicEntities.push({
                mesh,
                angle: -index * 0.035,
                distance: baseDistance + Math.cos(index * 0.5) * 20,
                kind: "coin",
            });
            this.add(mesh);
        }
    }

    private _spawnClassicObstacles() {
        const count = Math.min(7, Math.max(1, this.runtime.level));
        for (let index = 0; index < count; index += 1) {
            const mesh = new THREE.Mesh(this._obstacleGeometry, this._obstacleMaterial);
            mesh.castShadow = true;
            this._classicEntities.push({
                mesh,
                angle: -index * 0.08,
                distance: this._config.sea.radius + this._config.airplane.defaultHeight
                    + (this._random() * 2 - 1) * Math.max(10, this._config.airplane.rangeY - 20),
                kind: "obstacle",
            });
            this.add(mesh);
        }
    }

    private _updateClassicEntities(delta: number, airplanePosition: THREE.Vector3) {
        for (let index = this._classicEntities.length - 1; index >= 0; index -= 1) {
            const entity = this._classicEntities[index];
            entity.angle += this.runtime.speed * (entity.kind === "coin" ? 0.55 : 0.65) * delta;
            entity.mesh.position.set(
                Math.cos(entity.angle) * entity.distance,
                -this._config.sea.radius + Math.sin(entity.angle) * entity.distance,
                0,
            );
            entity.mesh.rotation.x += delta * 1.8;
            entity.mesh.rotation.y += delta * 2.1;

            const collisionRadius = entity.kind === "coin"
                ? this._config.gameplay.coinCollisionRadius
                : this._config.gameplay.obstacleCollisionRadius;
            if (entity.mesh.position.distanceTo(airplanePosition) < collisionRadius) {
                if (entity.kind === "coin") {
                    this.runtime.energy = Math.min(100, this.runtime.energy + this._config.gameplay.coinEnergy);
                    this.runtime.coins += 1;
                    this._explodeClassic(entity.mesh.position, "coin", 5);
                } else {
                    this.runtime.energy = Math.max(0, this.runtime.energy - 10);
                    this.collisionX = -55 - this._random() * 35;
                    this.collisionY = (this._random() * 2 - 1) * 45;
                    this._explodeClassic(entity.mesh.position, "hit", 12);
                }
                entity.mesh.removeFromParent();
                this._classicEntities.splice(index, 1);
                continue;
            }
            if (entity.angle > Math.PI) {
                entity.mesh.removeFromParent();
                this._classicEntities.splice(index, 1);
            }
        }
    }

    private _explodeClassic(position: THREE.Vector3, kind: "coin" | "hit", count: number) {
        for (let index = 0; index < count; index += 1) {
            const mesh = new THREE.Mesh(this._particleGeometry, this._particleMaterials[kind]);
            mesh.position.copy(position);
            mesh.scale.setScalar(kind === "hit" ? 2 : 1);
            this.add(mesh);
            this._particles.push({
                mesh,
                velocity: new THREE.Vector3(
                    (this._random() * 2 - 1) * 45,
                    (this._random() * 2 - 1) * 45,
                    (this._random() * 2 - 1) * 35,
                ),
                life: 0.45 + this._random() * 0.45,
            });
        }
    }

    private _createField(planet: CornFlightPlanet): PlanetField {
        const definition = planet.definition;
        const group = new THREE.Group();
        group.name = `corn-flight-field-${definition.id}`;
        planet.contentRoot.add(group);
        const entities: PlanetEntity[] = [];
        const random = seededRandom(definition.seed + 8081);
        const flightRadius = definition.radius + this._config.airplane.defaultHeight;

        for (let index = 0; index < this._config.gameplay.planetRingCount; index += 1) {
            const path = index % 6;
            const longitude = (index / Math.max(1, this._config.gameplay.planetRingCount)) * Math.PI * 6
                + path * 0.23;
            const latitude = Math.sin(index * 0.47 + path * 1.37 + definition.seed * 0.001) * 0.92;
            const distance = flightRadius + (random() * 2 - 1) * Math.min(32, this._config.airplane.rangeY * 0.38);
            const mesh = this._createSurfaceEntity("coin", longitude, latitude, distance);
            group.add(mesh);
            entities.push({ mesh, kind: "coin" });
        }

        for (let index = 0; index < this._config.gameplay.planetObstacleCount; index += 1) {
            const longitude = random() * Math.PI * 2;
            const latitude = Math.asin(random() * 1.8 - 0.9);
            const distance = flightRadius + (random() * 2 - 1) * Math.min(40, this._config.airplane.rangeY * 0.45);
            const mesh = this._createSurfaceEntity("obstacle", longitude, latitude, distance);
            mesh.scale.setScalar(0.75 + random() * 0.85);
            group.add(mesh);
            entities.push({ mesh, kind: "obstacle" });
        }
        return { group, entities, definition };
    }

    private _createSurfaceEntity(
        kind: "coin" | "obstacle",
        longitude: number,
        latitude: number,
        distance: number,
    ) {
        const normal = new THREE.Vector3(
            Math.cos(latitude) * Math.cos(longitude),
            Math.sin(latitude),
            Math.cos(latitude) * Math.sin(longitude),
        );
        const mesh = new THREE.Mesh(
            kind === "coin" ? this._coinGeometry : this._obstacleGeometry,
            kind === "coin" ? this._coinMaterial : this._obstacleMaterial,
        );
        mesh.position.copy(normal).multiplyScalar(distance);
        mesh.quaternion.setFromUnitVectors(Z_AXIS, normal);
        mesh.rotateZ(longitude * 0.5);
        mesh.castShadow = true;
        return mesh;
    }

    private _updateEntities(delta: number, airplaneWorldPosition: THREE.Vector3) {
        const field = this._currentField;
        if (!field) return;
        field.group.updateWorldMatrix(true, false);
        this._airplaneLocal.copy(airplaneWorldPosition);
        field.group.worldToLocal(this._airplaneLocal);
        for (let index = field.entities.length - 1; index >= 0; index -= 1) {
            const entity = field.entities[index];
            entity.mesh.rotateZ(delta * (entity.kind === "coin" ? 1.8 : 0.65));
            entity.mesh.rotateY(delta * (entity.kind === "coin" ? 1.1 : 0.85));
            const collisionRadius = entity.kind === "coin"
                ? this._config.gameplay.coinCollisionRadius
                : this._config.gameplay.obstacleCollisionRadius;
            if (entity.mesh.position.distanceTo(this._airplaneLocal) >= collisionRadius) continue;
            if (entity.kind === "coin") {
                this.runtime.energy = Math.min(100, this.runtime.energy + this._config.gameplay.coinEnergy);
                this.runtime.coins += 1;
                this._explode(field, entity.mesh.position, "coin", 5);
            } else {
                this.runtime.energy = Math.max(0, this.runtime.energy - 10);
                this.collisionX = -55 - this._random() * 35;
                this.collisionY = (this._random() * 2 - 1) * 45;
                this._explode(field, entity.mesh.position, "hit", 12);
            }
            entity.mesh.removeFromParent();
            field.entities.splice(index, 1);
        }
    }

    private _explode(field: PlanetField, position: THREE.Vector3, kind: "coin" | "hit", count: number) {
        for (let index = 0; index < count; index += 1) {
            const mesh = new THREE.Mesh(this._particleGeometry, this._particleMaterials[kind]);
            mesh.position.copy(position);
            mesh.scale.setScalar(kind === "hit" ? 2 : 1);
            field.group.add(mesh);
            this._particles.push({
                mesh,
                velocity: new THREE.Vector3(
                    (this._random() * 2 - 1) * 45,
                    (this._random() * 2 - 1) * 45,
                    (this._random() * 2 - 1) * 35,
                ),
                life: 0.45 + this._random() * 0.45,
            });
        }
    }

    private _updateParticles(delta: number) {
        for (let index = this._particles.length - 1; index >= 0; index -= 1) {
            const particle = this._particles[index];
            particle.life -= delta;
            particle.mesh.position.addScaledVector(particle.velocity, delta);
            particle.velocity.multiplyScalar(Math.exp(-3 * delta));
            particle.mesh.rotation.x += delta * 6;
            particle.mesh.rotation.y += delta * 8;
            particle.mesh.scale.multiplyScalar(Math.exp(-2.5 * delta));
            if (particle.life > 0) continue;
            particle.mesh.removeFromParent();
            this._particles.splice(index, 1);
        }
    }

    private _disposeField(field: PlanetField | null) {
        if (!field) return;
        field.group.removeFromParent();
        field.group.clear();
        field.entities.length = 0;
    }

    private _random() {
        this._seed = (this._seed * 1664525 + 1013904223) >>> 0;
        return this._seed / 0xffffffff;
    }
}
