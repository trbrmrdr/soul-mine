import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils";
import {
    CORN_FLIGHT_PLANET_GENERATOR_PRESETS,
    CORN_FLIGHT_PLANET_PRESETS,
    type CornFlightConfig,
    type CornFlightPlanetGeneratorPreset,
    type CornFlightPlanetPalette,
    type CornFlightPlanetPreset,
} from "../CornFlightConfig";

export type CornFlightPlanetDefinition = CornFlightPlanetGeneratorPreset & {
    id: string;
    name: string;
    preset: CornFlightPlanetPreset;
    radius: number;
    seed: number;
    landCoverage: number;
    palette: CornFlightPlanetPalette;
};

export type CornFlightPlanetEntryFrame = {
    point: THREE.Vector3;
    normal: THREE.Vector3;
    forward: THREE.Vector3;
    right: THREE.Vector3;
    quaternion: THREE.Quaternion;
};

const PLANET_NAMES: Record<CornFlightPlanetPreset, string> = {
    reference: "Авиатор",
    sand: "Песчаная",
    earth: "Земляная",
    night: "Ночная",
    neon: "Неоновая",
    ice: "Ледяная",
};

const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(1, 0, 0);

const seededRandom = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
};

const fade = (value: number) => value * value * value * (value * (value * 6 - 15) + 10);
const fract = (value: number) => value - Math.floor(value);
const latticeHash = (x: number, y: number, z: number, seed: number) => (
    fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 0.01931) * 43758.5453123) * 2 - 1
);

const valueNoise3 = (x: number, y: number, z: number, seed: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = fade(x - ix);
    const fy = fade(y - iy);
    const fz = fade(z - iz);
    const mix = THREE.MathUtils.lerp;
    const x00 = mix(latticeHash(ix, iy, iz, seed), latticeHash(ix + 1, iy, iz, seed), fx);
    const x10 = mix(latticeHash(ix, iy + 1, iz, seed), latticeHash(ix + 1, iy + 1, iz, seed), fx);
    const x01 = mix(latticeHash(ix, iy, iz + 1, seed), latticeHash(ix + 1, iy, iz + 1, seed), fx);
    const x11 = mix(latticeHash(ix, iy + 1, iz + 1, seed), latticeHash(ix + 1, iy + 1, iz + 1, seed), fx);
    return mix(mix(x00, x10, fy), mix(x01, x11, fy), fz);
};

const sphericalFbm = (
    direction: THREE.Vector3,
    seed: number,
    scale: number,
    octaves: number,
) => {
    let frequency = Math.max(0.01, scale);
    let amplitude = 0.58;
    let value = 0;
    let weight = 0;
    const seedOffset = seed * 0.000137;
    for (let octave = 0; octave < octaves; octave += 1) {
        value += valueNoise3(
            direction.x * frequency + seedOffset,
            direction.y * frequency - seedOffset * 0.71,
            direction.z * frequency + seedOffset * 1.37,
            seed + octave * 1013,
        ) * amplitude;
        weight += amplitude;
        amplitude *= 0.5;
        frequency *= 2.03;
    }
    return weight > 0 ? value / weight : 0;
};

const geodesicDetail = (segments: number) => THREE.MathUtils.clamp(
    Math.round(2 + (segments - 12) / 24),
    2,
    5,
);

const createGeodesicGeometry = (radius: number, segments: number) => {
    const source = new THREE.IcosahedronGeometry(radius, geodesicDetail(segments));
    const geometry = mergeVertices(source, 0.0001);
    source.dispose();
    geometry.computeVertexNormals();
    return geometry;
};

const generatorFromConfig = (
    config: CornFlightConfig["planets"],
    preset: CornFlightPlanetPreset,
    usePresetDefaults: boolean,
): CornFlightPlanetGeneratorPreset => {
    const source = usePresetDefaults ? CORN_FLIGHT_PLANET_GENERATOR_PRESETS[preset] : config;
    return {
        roughness: source.roughness,
        segments: source.segments,
        continentScale: source.continentScale,
        continentOctaves: source.continentOctaves,
        seaLevel: source.seaLevel,
        coastWidth: source.coastWidth,
        sandWidth: source.sandWidth,
        terrainHeight: source.terrainHeight,
        waterWaveAmplitude: source.waterWaveAmplitude,
        waterWaveFrequency: source.waterWaveFrequency,
        waterWaveSpeed: source.waterWaveSpeed,
        rotationSpeed: source.rotationSpeed,
        waterRotationSpeed: source.waterRotationSpeed,
        biomeDensity: source.biomeDensity,
    };
};

export function createCornFlightPlanetDefinition(
    preset: CornFlightPlanetPreset,
    radius: number,
    seed: number,
    roughness: number,
    segments: number,
    planetConfig?: CornFlightConfig["planets"],
    usePresetDefaults = false,
): CornFlightPlanetDefinition {
    const fallback = CORN_FLIGHT_PLANET_GENERATOR_PRESETS[preset];
    const generator = planetConfig
        ? generatorFromConfig(planetConfig, preset, usePresetDefaults)
        : { ...fallback, roughness, segments };
    return {
        id: `${preset}-${seed}`,
        name: PLANET_NAMES[preset],
        preset,
        radius,
        seed,
        landCoverage: planetConfig?.landCoverage ?? 0.46,
        palette: { ...CORN_FLIGHT_PLANET_PRESETS[preset] },
        ...generator,
    };
}

export class CornFlightPlanet extends THREE.Group {
    readonly definition: CornFlightPlanetDefinition;
    readonly contentRoot = new THREE.Group();
    private readonly _waterGeometry: THREE.BufferGeometry;
    private readonly _waterMaterial: THREE.MeshPhongMaterial;
    private readonly _terrainGeometry: THREE.BufferGeometry;
    private readonly _terrainMaterial: THREE.MeshPhongMaterial;
    private readonly _atmosphereGeometry: THREE.SphereGeometry;
    private readonly _atmosphereMaterial: THREE.MeshBasicMaterial;
    private readonly _water: THREE.Mesh;
    private readonly _terrain: THREE.Mesh;
    private readonly _waterDirections: Float32Array;
    private readonly _waterPhases: Float32Array;
    private readonly _biomeGeometries: THREE.BufferGeometry[] = [];
    private readonly _biomeMaterials: THREE.Material[] = [];
    private _waterTime = 0;

    constructor(definition: CornFlightPlanetDefinition) {
        super();
        this.definition = definition;
        this.name = `corn-flight-planet-${definition.id}`;
        this.contentRoot.name = `corn-flight-content-${definition.id}`;

        this._terrainGeometry = this._createTerrainGeometry();
        this._terrainMaterial = new THREE.MeshPhongMaterial({
            color: "#ffffff",
            vertexColors: true,
            flatShading: true,
            shininess: definition.preset === "ice" ? 42 : 4,
        });
        this._terrain = new THREE.Mesh(this._terrainGeometry, this._terrainMaterial);
        this._terrain.castShadow = true;
        this._terrain.receiveShadow = true;
        this._terrain.renderOrder = 1;
        this.add(this._terrain);

        const water = this._createWaterGeometry();
        this._waterGeometry = water.geometry;
        this._waterDirections = water.directions;
        this._waterPhases = water.phases;
        this._waterMaterial = new THREE.MeshPhongMaterial({
            color: definition.palette.surface,
            emissive: definition.palette.surfaceDark,
            emissiveIntensity: definition.preset === "neon" ? 0.2 : 0.025,
            flatShading: true,
            transparent: true,
            opacity: definition.preset === "ice" ? 0.72 : 0.82,
            shininess: definition.preset === "ice" ? 72 : 28,
            depthWrite: false,
        });
        this._water = new THREE.Mesh(this._waterGeometry, this._waterMaterial);
        this._water.receiveShadow = true;
        this._water.renderOrder = 2;
        this.add(this._water);

        const atmosphereRadius = definition.radius + Math.max(12, definition.radius * 0.04);
        this._atmosphereGeometry = new THREE.SphereGeometry(atmosphereRadius, 36, 20);
        this._atmosphereMaterial = new THREE.MeshBasicMaterial({
            color: definition.palette.atmosphere,
            transparent: true,
            opacity: 0.11,
            side: THREE.BackSide,
            depthWrite: false,
        });
        const atmosphere = new THREE.Mesh(this._atmosphereGeometry, this._atmosphereMaterial);
        atmosphere.renderOrder = 0;
        this.add(atmosphere);

        this._createBiomeObjects();
        this.add(this.contentRoot);
    }

    update(delta: number) {
        this.rotation.y += delta * this.definition.rotationSpeed;
        this._water.rotation.y += delta * this.definition.waterRotationSpeed;
        this._waterTime += delta * this.definition.waterWaveSpeed;
        this._updateWaterWaves();
    }

    getSurfaceRadius(direction: THREE.Vector3) {
        const elevation = this._sampleElevation(direction);
        return this._terrainRadius(elevation, direction);
    }

    setWireframe(enabled: boolean) {
        this._waterMaterial.wireframe = enabled;
        this._terrainMaterial.wireframe = enabled;
    }

    dispose() {
        this._waterGeometry.dispose();
        this._waterMaterial.dispose();
        this._terrainGeometry.dispose();
        this._terrainMaterial.dispose();
        this._atmosphereGeometry.dispose();
        this._atmosphereMaterial.dispose();
        this._biomeGeometries.forEach((geometry) => geometry.dispose());
        this._biomeMaterials.forEach((material) => material.dispose());
        this.clear();
    }

    private _sampleElevation(direction: THREE.Vector3) {
        const continental = sphericalFbm(
            direction,
            this.definition.seed + 101,
            this.definition.continentScale,
            this.definition.continentOctaves,
        );
        const detail = sphericalFbm(
            direction,
            this.definition.seed + 313,
            this.definition.continentScale * 3.7,
            Math.max(2, this.definition.continentOctaves - 1),
        );
        return continental * 0.84 + detail * 0.16 - this.definition.seaLevel;
    }

    private _terrainRadius(elevation: number, direction: THREE.Vector3) {
        if (elevation <= 0) {
            return this.definition.radius - 4 + Math.max(-0.45, elevation) * this.definition.roughness * 0.32;
        }
        const detail = sphericalFbm(
            direction,
            this.definition.seed + 911,
            this.definition.continentScale * 7.4,
            2,
        );
        const height = THREE.MathUtils.smoothstep(elevation, 0, 0.72) * this.definition.terrainHeight;
        return this.definition.radius + 1.5 + height + detail * this.definition.roughness * 0.24;
    }

    private _createTerrainGeometry() {
        const geometry = createGeodesicGeometry(this.definition.radius, this.definition.segments);
        const position = geometry.getAttribute("position") as THREE.BufferAttribute;
        const colors: number[] = [];
        const direction = new THREE.Vector3();
        const mixed = new THREE.Color();
        const deep = new THREE.Color(this.definition.palette.surfaceDark);
        const sand = new THREE.Color(this.definition.palette.sand);
        const earth = new THREE.Color(this.definition.palette.landDark);
        const grass = new THREE.Color(this.definition.palette.land);

        for (let index = 0; index < position.count; index += 1) {
            direction.fromBufferAttribute(position, index).normalize();
            const elevation = this._sampleElevation(direction);
            const radius = this._terrainRadius(elevation, direction);
            position.setXYZ(index, direction.x * radius, direction.y * radius, direction.z * radius);

            if (elevation < -this.definition.coastWidth) {
                mixed.copy(deep).lerp(earth, THREE.MathUtils.smoothstep(elevation, -0.45, 0));
            } else if (elevation < this.definition.sandWidth) {
                const shore = THREE.MathUtils.smoothstep(elevation, -this.definition.coastWidth, this.definition.sandWidth);
                mixed.copy(sand).lerp(earth, shore * 0.22);
            } else {
                const land = THREE.MathUtils.smoothstep(elevation, this.definition.sandWidth, 0.7);
                mixed.copy(earth).lerp(grass, THREE.MathUtils.clamp(0.28 + land * 0.9, 0, 1));
            }
            colors.push(mixed.r, mixed.g, mixed.b);
        }
        position.needsUpdate = true;
        geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        return geometry;
    }

    private _createWaterGeometry() {
        const geometry = createGeodesicGeometry(this.definition.radius, this.definition.segments);
        const position = geometry.getAttribute("position") as THREE.BufferAttribute;
        const directions = new Float32Array(position.count * 3);
        const phases = new Float32Array(position.count);
        const random = seededRandom(this.definition.seed + 701);
        const direction = new THREE.Vector3();
        for (let index = 0; index < position.count; index += 1) {
            direction.fromBufferAttribute(position, index).normalize();
            directions[index * 3] = direction.x;
            directions[index * 3 + 1] = direction.y;
            directions[index * 3 + 2] = direction.z;
            phases[index] = random() * Math.PI * 2;
        }
        return { geometry, directions, phases };
    }

    private _updateWaterWaves() {
        const amplitude = this.definition.waterWaveAmplitude;
        if (amplitude <= 0) return;
        const position = this._waterGeometry.getAttribute("position") as THREE.BufferAttribute;
        const frequency = this.definition.waterWaveFrequency;
        for (let index = 0; index < position.count; index += 1) {
            const offset = index * 3;
            const x = this._waterDirections[offset];
            const y = this._waterDirections[offset + 1];
            const z = this._waterDirections[offset + 2];
            const phase = this._waterPhases[index];
            const wave = Math.sin(this._waterTime + phase + (x + z) * frequency) * amplitude
                + Math.sin(this._waterTime * 0.61 + phase * 1.7 + y * frequency * 1.4) * amplitude * 0.34;
            const radius = this.definition.radius + wave;
            position.setXYZ(index, x * radius, y * radius, z * radius);
        }
        position.needsUpdate = true;
        this._waterGeometry.computeVertexNormals();
    }

    private _createBiomeObjects() {
        const targetCount = Math.round(5 + this.definition.biomeDensity * 34);
        const random = seededRandom(this.definition.seed + 4049);
        const geometry = this.definition.preset === "ice"
            ? new THREE.ConeGeometry(5, 20, 5)
            : this.definition.preset === "sand"
                ? new THREE.DodecahedronGeometry(6, 0)
                : new THREE.ConeGeometry(5, 24, this.definition.preset === "neon" ? 4 : 5);
        const material = new THREE.MeshPhongMaterial({
            color: this.definition.palette.biome,
            emissive: this.definition.preset === "neon" ? this.definition.palette.biome : "#000000",
            emissiveIntensity: this.definition.preset === "neon" ? 0.32 : 0,
            flatShading: true,
        });
        this._biomeGeometries.push(geometry);
        this._biomeMaterials.push(material);
        const direction = new THREE.Vector3();
        let created = 0;
        let attempts = 0;
        while (created < targetCount && attempts < targetCount * 18) {
            attempts += 1;
            const longitude = random() * Math.PI * 2;
            const latitude = Math.asin(random() * 2 - 1);
            direction.set(
                Math.cos(latitude) * Math.cos(longitude),
                Math.sin(latitude),
                Math.cos(latitude) * Math.sin(longitude),
            );
            const elevation = this._sampleElevation(direction);
            if (elevation < this.definition.sandWidth * 0.8) continue;
            const mesh = new THREE.Mesh(geometry, material);
            const scale = 0.65 + random() * 1.25;
            mesh.scale.setScalar(scale);
            mesh.position.copy(direction).multiplyScalar(this._terrainRadius(elevation, direction) + 6 * scale);
            mesh.quaternion.setFromUnitVectors(UP, direction);
            mesh.rotateY(random() * Math.PI * 2);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.contentRoot.add(mesh);
            created += 1;
        }

        const cloudGeometry = new THREE.DodecahedronGeometry(8, 0);
        const cloudMaterial = new THREE.MeshPhongMaterial({
            color: this.definition.preset === "night" ? "#9aa8c7" : "#f2efe5",
            transparent: true,
            opacity: 0.7,
            flatShading: true,
        });
        this._biomeGeometries.push(cloudGeometry);
        this._biomeMaterials.push(cloudMaterial);
        const cloudCount = Math.round(4 + this.definition.biomeDensity * 10);
        for (let index = 0; index < cloudCount; index += 1) {
            const longitude = random() * Math.PI * 2;
            const latitude = Math.asin(random() * 1.7 - 0.85);
            direction.set(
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
            cloud.position.copy(direction).multiplyScalar(this.definition.radius + 65 + random() * 55);
            cloud.quaternion.setFromUnitVectors(UP, direction);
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
        this._next.position.copy(this._current.position)
            .add(this._travelDirection.clone().multiplyScalar(distance));
    }

    getEntryFrame(altitude: number): CornFlightPlanetEntryFrame {
        const normal = this.currentCenter.clone().sub(this.nextCenter).normalize();
        const forward = UP.clone().cross(normal);
        if (forward.lengthSq() < 0.0001) forward.copy(FORWARD);
        forward.normalize();
        const right = forward.clone().cross(normal).normalize();
        const correctedForward = normal.clone().cross(right).normalize();
        const basis = new THREE.Matrix4().makeBasis(correctedForward, normal, right);
        return {
            point: this.nextCenter.clone().addScaledVector(normal, this.nextRadius + altitude),
            normal,
            forward: correctedForward,
            right,
            quaternion: new THREE.Quaternion().setFromRotationMatrix(basis),
        };
    }

    getLandingPoint(altitude: number, target = new THREE.Vector3()) {
        return target.copy(this.getEntryFrame(altitude).point);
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
        const position = this._current.position.clone();
        this._current.removeFromParent();
        this._current.dispose();
        this.currentDefinition = definition;
        this._current = new CornFlightPlanet(definition);
        this._current.position.copy(position);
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
        const preset = next ? config.planets.nextPreset : config.planets.currentPreset;
        return createCornFlightPlanetDefinition(
            preset,
            next ? config.planets.nextRadius : config.planets.currentRadius,
            next ? config.planets.nextSeed : config.planets.currentSeed,
            config.planets.roughness,
            config.planets.segments,
            config.planets,
            next,
        );
    }
}
