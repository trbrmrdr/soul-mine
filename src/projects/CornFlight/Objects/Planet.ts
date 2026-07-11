import * as THREE from "three";
import {
    CORN_FLIGHT_PLANET_PRESETS,
    type CornFlightConfig,
    type CornFlightPlanetPalette,
    type CornFlightPlanetPreset,
} from "../CornFlightConfig";

export type CornFlightPlanetDefinition = {
    id: string;
    name: string;
    preset: CornFlightPlanetPreset;
    radius: number;
    seed: number;
    roughness: number;
    terrainHeight: number;
    landCoverage: number;
    segments: number;
    rotationSpeed: number;
    waterRotationSpeed: number;
    biomeDensity: number;
    palette: CornFlightPlanetPalette;
};

const PLANET_NAMES: Record<CornFlightPlanetPreset, string> = {
    sand: "Песчаная",
    night: "Ночная",
    neon: "Неоновая",
    ice: "Ледяная",
};

const UP = new THREE.Vector3(0, 1, 0);

const seededRandom = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
};

const hashDirection = (direction: THREE.Vector3, seed: number) => {
    const octaveA = Math.sin(
        direction.x * 127.1
        + direction.y * 311.7
        + direction.z * 74.7
        + seed * 0.0137,
    ) * 43758.5453123;
    const octaveB = Math.sin(
        direction.x * 43.3
        - direction.y * 91.7
        + direction.z * 193.1
        + seed * 0.0071,
    ) * 12515.873;
    const a = octaveA - Math.floor(octaveA);
    const b = octaveB - Math.floor(octaveB);
    return a * 0.72 + b * 0.28;
};

export function createCornFlightPlanetDefinition(
    preset: CornFlightPlanetPreset,
    radius: number,
    seed: number,
    roughness: number,
    segments: number,
    planetConfig?: CornFlightConfig["planets"],
): CornFlightPlanetDefinition {
    return {
        id: `${preset}-${seed}`,
        name: PLANET_NAMES[preset],
        preset,
        radius,
        seed,
        roughness,
        terrainHeight: planetConfig?.terrainHeight ?? 16,
        landCoverage: planetConfig?.landCoverage ?? 0.46,
        segments,
        rotationSpeed: planetConfig?.rotationSpeed ?? 0.08,
        waterRotationSpeed: planetConfig?.waterRotationSpeed ?? 0.035,
        biomeDensity: planetConfig?.biomeDensity ?? 0.55,
        palette: { ...CORN_FLIGHT_PLANET_PRESETS[preset] },
    };
}

export class CornFlightPlanet extends THREE.Group {
    readonly definition: CornFlightPlanetDefinition;
    readonly contentRoot = new THREE.Group();
    private readonly _waterGeometry: THREE.BufferGeometry;
    private readonly _waterMaterial: THREE.MeshPhongMaterial;
    private readonly _landGeometry: THREE.BufferGeometry;
    private readonly _landMaterial: THREE.MeshPhongMaterial;
    private readonly _atmosphereGeometry: THREE.SphereGeometry;
    private readonly _atmosphereMaterial: THREE.MeshBasicMaterial;
    private readonly _water: THREE.Mesh;
    private readonly _land: THREE.Mesh;
    private readonly _biomeGeometries: THREE.BufferGeometry[] = [];
    private readonly _biomeMaterials: THREE.Material[] = [];

    constructor(definition: CornFlightPlanetDefinition) {
        super();
        this.definition = definition;
        this.name = `corn-flight-planet-${definition.id}`;
        this.contentRoot.name = `corn-flight-content-${definition.id}`;

        const segments = Math.max(12, Math.round(definition.segments));
        this._waterGeometry = this._createWaterGeometry(segments);
        this._waterMaterial = new THREE.MeshPhongMaterial({
            color: definition.palette.surface,
            emissive: definition.palette.surfaceDark,
            emissiveIntensity: definition.preset === "neon" ? 0.22 : 0.04,
            flatShading: true,
            transparent: true,
            opacity: 0.94,
            shininess: definition.preset === "ice" ? 75 : 28,
        });
        this._water = new THREE.Mesh(this._waterGeometry, this._waterMaterial);
        this._water.receiveShadow = true;
        this.add(this._water);

        this._landGeometry = this._createLandGeometry(segments);
        this._landMaterial = new THREE.MeshPhongMaterial({
            color: "#ffffff",
            vertexColors: true,
            flatShading: true,
            shininess: definition.preset === "ice" ? 48 : 5,
        });
        this._land = new THREE.Mesh(this._landGeometry, this._landMaterial);
        this._land.castShadow = true;
        this._land.receiveShadow = true;
        this.add(this._land);

        const atmosphereRadius = definition.radius + Math.max(12, definition.radius * 0.04);
        this._atmosphereGeometry = new THREE.SphereGeometry(atmosphereRadius, 36, 20);
        this._atmosphereMaterial = new THREE.MeshBasicMaterial({
            color: definition.palette.atmosphere,
            transparent: true,
            opacity: 0.13,
            side: THREE.BackSide,
            depthWrite: false,
        });
        const atmosphere = new THREE.Mesh(this._atmosphereGeometry, this._atmosphereMaterial);
        atmosphere.renderOrder = -1;
        this.add(atmosphere);

        this._createBiomeObjects();
        this.add(this.contentRoot);
    }

    update(delta: number) {
        this.rotation.y += delta * this.definition.rotationSpeed;
        this._water.rotation.y += delta * this.definition.waterRotationSpeed;
        this._water.rotation.z += delta * this.definition.waterRotationSpeed * 0.18;
    }

    setWireframe(enabled: boolean) {
        this._waterMaterial.wireframe = enabled;
        this._landMaterial.wireframe = enabled;
    }

    dispose() {
        this._waterGeometry.dispose();
        this._waterMaterial.dispose();
        this._landGeometry.dispose();
        this._landMaterial.dispose();
        this._atmosphereGeometry.dispose();
        this._atmosphereMaterial.dispose();
        this._biomeGeometries.forEach((geometry) => geometry.dispose());
        this._biomeMaterials.forEach((material) => material.dispose());
        this.clear();
    }

    private _createWaterGeometry(segments: number) {
        const source = new THREE.SphereGeometry(
            this.definition.radius,
            segments,
            Math.max(10, Math.round(segments * 0.55)),
        );
        const geometry = source.toNonIndexed();
        source.dispose();
        const position = geometry.getAttribute("position") as THREE.BufferAttribute;
        const normal = new THREE.Vector3();
        for (let index = 0; index < position.count; index += 1) {
            normal.set(position.getX(index), position.getY(index), position.getZ(index)).normalize();
            const wave = (hashDirection(normal, this.definition.seed + 701) - 0.5) * this.definition.roughness * 0.16;
            normal.multiplyScalar(this.definition.radius + wave);
            position.setXYZ(index, normal.x, normal.y, normal.z);
        }
        position.needsUpdate = true;
        geometry.computeVertexNormals();
        return geometry;
    }

    private _createLandGeometry(segments: number) {
        const source = new THREE.SphereGeometry(
            this.definition.radius,
            segments,
            Math.max(10, Math.round(segments * 0.55)),
        ).toNonIndexed();
        const sourcePosition = source.getAttribute("position") as THREE.BufferAttribute;
        const positions: number[] = [];
        const colors: number[] = [];
        const normal = new THREE.Vector3();
        const centroid = new THREE.Vector3();
        const vertex = new THREE.Vector3();
        const landColor = new THREE.Color(this.definition.palette.land);
        const darkColor = new THREE.Color(this.definition.palette.landDark);
        const mixed = new THREE.Color();
        const threshold = 1 - this.definition.landCoverage;

        for (let triangle = 0; triangle < sourcePosition.count; triangle += 3) {
            centroid.set(0, 0, 0);
            for (let offset = 0; offset < 3; offset += 1) {
                vertex.fromBufferAttribute(sourcePosition, triangle + offset).normalize();
                centroid.add(vertex);
            }
            centroid.normalize();
            const landNoise = hashDirection(centroid, this.definition.seed + 101);
            const latitudeBias = 1 - Math.abs(centroid.y) * 0.15;
            if (landNoise * latitudeBias < threshold) continue;
            const heightFactor = THREE.MathUtils.smoothstep(landNoise, threshold, 1);
            for (let offset = 0; offset < 3; offset += 1) {
                normal.fromBufferAttribute(sourcePosition, triangle + offset).normalize();
                const detail = hashDirection(normal, this.definition.seed + 313);
                const height = 3
                    + heightFactor * this.definition.terrainHeight
                    + (detail - 0.5) * this.definition.roughness;
                normal.multiplyScalar(this.definition.radius + height);
                positions.push(normal.x, normal.y, normal.z);
                mixed.copy(darkColor).lerp(landColor, THREE.MathUtils.clamp(0.35 + detail * 0.8, 0, 1));
                colors.push(mixed.r, mixed.g, mixed.b);
            }
        }
        source.dispose();
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        return geometry;
    }

    private _createBiomeObjects() {
        const count = Math.round(8 + this.definition.biomeDensity * 34);
        const random = seededRandom(this.definition.seed + 4049);
        const geometry = this.definition.preset === "ice"
            ? new THREE.ConeGeometry(5, 22, 5)
            : this.definition.preset === "sand"
                ? new THREE.DodecahedronGeometry(7, 0)
                : new THREE.ConeGeometry(6, 30, this.definition.preset === "neon" ? 4 : 5);
        const material = new THREE.MeshPhongMaterial({
            color: this.definition.palette.biome,
            emissive: this.definition.preset === "neon" ? this.definition.palette.biome : "#000000",
            emissiveIntensity: this.definition.preset === "neon" ? 0.38 : 0,
            flatShading: true,
        });
        this._biomeGeometries.push(geometry);
        this._biomeMaterials.push(material);
        const normal = new THREE.Vector3();
        for (let index = 0; index < count; index += 1) {
            const longitude = random() * Math.PI * 2;
            const latitude = Math.asin(random() * 2 - 1);
            normal.set(
                Math.cos(latitude) * Math.cos(longitude),
                Math.sin(latitude),
                Math.cos(latitude) * Math.sin(longitude),
            );
            const mesh = new THREE.Mesh(geometry, material);
            const scale = 0.65 + random() * 1.45;
            mesh.scale.setScalar(scale);
            mesh.position.copy(normal).multiplyScalar(
                this.definition.radius + this.definition.terrainHeight + 7 * scale,
            );
            mesh.quaternion.setFromUnitVectors(UP, normal);
            mesh.rotateY(random() * Math.PI * 2);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.contentRoot.add(mesh);
        }

        const cloudGeometry = new THREE.DodecahedronGeometry(8, 0);
        const cloudMaterial = new THREE.MeshPhongMaterial({
            color: this.definition.preset === "night" ? "#9aa8c7" : "#f2efe5",
            transparent: true,
            opacity: 0.72,
            flatShading: true,
        });
        this._biomeGeometries.push(cloudGeometry);
        this._biomeMaterials.push(cloudMaterial);
        const cloudCount = Math.round(5 + this.definition.biomeDensity * 12);
        for (let index = 0; index < cloudCount; index += 1) {
            const longitude = random() * Math.PI * 2;
            const latitude = Math.asin(random() * 1.7 - 0.85);
            normal.set(
                Math.cos(latitude) * Math.cos(longitude),
                Math.sin(latitude),
                Math.cos(latitude) * Math.sin(longitude),
            );
            const cloud = new THREE.Group();
            const blocks = 3 + Math.floor(random() * 3);
            for (let block = 0; block < blocks; block += 1) {
                const mesh = new THREE.Mesh(cloudGeometry, cloudMaterial);
                mesh.position.set((block - blocks * 0.5) * 10, random() * 7, random() * 7);
                mesh.scale.setScalar(0.55 + random() * 0.75);
                mesh.castShadow = true;
                cloud.add(mesh);
            }
            cloud.position.copy(normal).multiplyScalar(this.definition.radius + 70 + random() * 65);
            cloud.quaternion.setFromUnitVectors(UP, normal);
            cloud.rotateY(random() * Math.PI * 2);
            this.contentRoot.add(cloud);
        }
    }
}

export class CornFlightPlanetSystem extends THREE.Group {
    currentDefinition: CornFlightPlanetDefinition;
    nextDefinition: CornFlightPlanetDefinition;
    private _previous: CornFlightPlanet | null = null;
    private _current: CornFlightPlanet;
    private _next: CornFlightPlanet;
    private _distance = 0;
    private readonly _travelDirection = new THREE.Vector3(1, 0, -0.16).normalize();

    constructor(config: CornFlightConfig) {
        super();
        this.name = "corn-flight-planets";
        this.currentDefinition = this._definitionFromConfig(config, false);
        this.nextDefinition = this._definitionFromConfig(config, true);
        this._current = new CornFlightPlanet(this.currentDefinition);
        this._next = new CornFlightPlanet(this.nextDefinition);
        this.add(this._current, this._next);
        this.layout(config.transfer.distance);
    }

    get currentCenter() { return this._current.position; }
    get nextCenter() { return this._next.position; }
    get currentRadius() { return this.currentDefinition.radius; }
    get nextRadius() { return this.nextDefinition.radius; }
    get currentPlanet() { return this._current; }
    get nextPlanet() { return this._next; }
    get previousPlanet() { return this._previous; }

    update(delta: number) {
        this._previous?.update(delta);
        this._current.update(delta);
        this._next.update(delta * 0.86);
    }

    sync(config: CornFlightConfig, current = true, next = true) {
        if (current) this._replaceCurrent(this._definitionFromConfig(config, false));
        if (next) this._replaceNext(this._definitionFromConfig(config, true));
        this.layout(config.transfer.distance);
        this.setWireframe(config.debug.wireframe);
    }

    layout(distance: number) {
        this._distance = distance;
        if (!this._current.parent) this.add(this._current);
        const nextOffset = this._travelDirection.clone().multiplyScalar(distance);
        this._next.position.copy(this._current.position).add(nextOffset);
    }

    getLandingPoint(altitude: number, target = new THREE.Vector3()) {
        return target.copy(this.nextCenter).add(new THREE.Vector3(0, this.nextDefinition.radius + altitude, 0));
    }

    promoteNext(newNextDefinition: CornFlightPlanetDefinition) {
        if (this._previous) {
            this._previous.removeFromParent();
            this._previous.dispose();
        }
        this._previous = this._current;
        this._current = this._next;
        this.currentDefinition = this.nextDefinition;
        this.nextDefinition = newNextDefinition;
        this._next = new CornFlightPlanet(newNextDefinition);
        this._next.position.copy(this._current.position)
            .add(this._travelDirection.clone().multiplyScalar(this._distance));
        this.add(this._next);
        return this.currentCenter.clone();
    }

    setWireframe(enabled: boolean) {
        this._previous?.setWireframe(enabled);
        this._current.setWireframe(enabled);
        this._next.setWireframe(enabled);
    }

    dispose() {
        this._previous?.dispose();
        this._current.dispose();
        this._next.dispose();
        this.clear();
    }

    private _replaceCurrent(definition: CornFlightPlanetDefinition) {
        this._current.removeFromParent();
        this._current.dispose();
        this.currentDefinition = definition;
        this._current = new CornFlightPlanet(definition);
        this.add(this._current);
    }

    private _replaceNext(definition: CornFlightPlanetDefinition) {
        this._next.removeFromParent();
        this._next.dispose();
        this.nextDefinition = definition;
        this._next = new CornFlightPlanet(definition);
        this.add(this._next);
    }

    private _definitionFromConfig(config: CornFlightConfig, next: boolean) {
        return createCornFlightPlanetDefinition(
            next ? config.planets.nextPreset : config.planets.currentPreset,
            next ? config.planets.nextRadius : config.planets.currentRadius,
            next ? config.planets.nextSeed : config.planets.currentSeed,
            config.planets.roughness,
            config.planets.segments,
            config.planets,
        );
    }
}
