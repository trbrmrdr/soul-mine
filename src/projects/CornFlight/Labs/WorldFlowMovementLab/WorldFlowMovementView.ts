import * as THREE from "three";
import type { WorldFlowMotionState } from "../../../../base/world-flow";
import type { WorldFlowMovementCameraSnapshot } from "./WorldFlowMovementCamera";
import { WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS } from "./WorldFlowMovementLabGuiMeta";

const MAX_PLANETS = 12;
const MAX_ASTEROIDS = 256;
const MAX_ROUTE_SAMPLES = 192;
const MAX_CORRIDOR_FRAMES = 24;
const MAX_WORLD_LINKS = 64;
const CORRIDOR_RING_SEGMENTS = 8;
const CORRIDOR_RADIUS = 26;
const ROUTE_VERTEX_CAPACITY = MAX_ROUTE_SAMPLES * 3;
const CORRIDOR_FLOAT_CAPACITY = MAX_CORRIDOR_FRAMES
    * (CORRIDOR_RING_SEGMENTS + 3)
    * 2
    * 3;

export interface WorldFlowMovementVector3View {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

export interface WorldFlowMovementPlanetViewDto {
    readonly id: string;
    readonly position: WorldFlowMovementVector3View;
    readonly radius: number;
    readonly color: THREE.ColorRepresentation;
}

export interface WorldFlowMovementAsteroidViewDto {
    readonly id: string;
    readonly position: WorldFlowMovementVector3View;
    readonly radius: number;
}

export interface WorldFlowMovementChunkViewDto {
    readonly id: string;
    readonly center: WorldFlowMovementVector3View;
    readonly size: number;
    readonly active: boolean;
}

export interface WorldFlowMovementLinkViewDto {
    readonly id: string;
    readonly from: WorldFlowMovementVector3View;
    readonly to: WorldFlowMovementVector3View;
}

export interface WorldFlowMovementBoundsViewDto {
    readonly center: WorldFlowMovementVector3View;
    readonly size: WorldFlowMovementVector3View;
}

export interface WorldFlowMovementWorldViewDto {
    readonly planets: readonly WorldFlowMovementPlanetViewDto[];
    readonly asteroids: readonly WorldFlowMovementAsteroidViewDto[];
    readonly chunks: readonly WorldFlowMovementChunkViewDto[];
    readonly links?: readonly WorldFlowMovementLinkViewDto[];
    readonly bounds?: WorldFlowMovementBoundsViewDto | null;
}

export interface WorldFlowMovementRouteViewSample {
    readonly position: THREE.Vector3;
    readonly tangent: THREE.Vector3;
    readonly up: THREE.Vector3;
    readonly right: THREE.Vector3;
}

/** Минимальный read-only sampler: планирование и ownership маршрута остаются снаружи. */
export interface WorldFlowMovementRouteView {
    readonly length: number;
    sampleDistance(
        distance: number,
        target: WorldFlowMovementRouteViewSample,
    ): WorldFlowMovementRouteViewSample | void;
}

export interface WorldFlowMovementViewDebugFlags {
    readonly activeRoute: boolean;
    readonly candidateRoute: boolean;
    readonly corridorFrames: boolean;
    readonly chunks: boolean;
    readonly bounds: boolean;
    readonly camera: boolean;
    readonly worldGraph: boolean;
}

export interface WorldFlowMovementFrameViewDto {
    readonly hero: Readonly<WorldFlowMotionState>;
    readonly targetPosition: WorldFlowMovementVector3View | null;
    readonly activeRoute?: WorldFlowMovementRouteView | null;
    readonly candidateRoute?: WorldFlowMovementRouteView | null;
    readonly boost: number;
    readonly debug: WorldFlowMovementViewDebugFlags;
    readonly camera?: Readonly<WorldFlowMovementCameraSnapshot> | null;
}

/**
 * Тонкий render-adapter лаборатории. Он не выбирает state, цель, маршрут или
 * camera pose: только проецирует уже готовые DTO в заранее выделенные объекты.
 */
export class WorldFlowMovementView extends THREE.Group {
    readonly hero = new THREE.Group();

    private readonly _planetGeometry = new THREE.IcosahedronGeometry(1, 2);
    private readonly _planetMeshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
    private readonly _asteroidGeometry = new THREE.DodecahedronGeometry(1, 0);
    private readonly _asteroidMaterial = new THREE.MeshNormalMaterial({ flatShading: true });
    private readonly _asteroids = new THREE.InstancedMesh(
        this._asteroidGeometry,
        this._asteroidMaterial,
        MAX_ASTEROIDS,
    );
    private readonly _instanceMatrix = new THREE.Matrix4();
    private readonly _instanceEuler = new THREE.Euler();
    private readonly _instanceQuaternion = new THREE.Quaternion();
    private readonly _instanceScale = new THREE.Vector3();

    private readonly _unitBoxEdges = createUnitBoxEdges();
    private readonly _chunkActiveMaterial = new THREE.LineBasicMaterial({ color: WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS.chunks, transparent: true, opacity: 0.48 });
    private readonly _chunkInactiveMaterial = new THREE.LineBasicMaterial({ color: 0x596879, transparent: true, opacity: 0.2 });
    private readonly _chunkGroup = new THREE.Group();
    private readonly _chunkBoxes: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>[] = [];
    private readonly _boundsMaterial = new THREE.LineBasicMaterial({ color: WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS.worldGraph, transparent: true, opacity: 0.65 });
    private readonly _bounds = new THREE.LineSegments(this._unitBoxEdges, this._boundsMaterial);

    private readonly _targetMarker = new THREE.Group();
    private readonly _targetRingGeometry = new THREE.TorusGeometry(16, 1.6, 6, 24);
    private readonly _targetCoreGeometry = new THREE.OctahedronGeometry(5, 0);
    private readonly _targetMaterial = new THREE.MeshBasicMaterial({ color: WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS.candidateRoute, wireframe: true, depthTest: false });

    private readonly _activeRoute = createRouteLine(WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS.activeRoute, 0.92);
    private readonly _candidateRoute = createRouteLine(WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS.candidateRoute, 1);
    private readonly _corridor = createDynamicLineSegments(CORRIDOR_FLOAT_CAPACITY, WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS.frames, 0.62);
    private readonly _cameraDebug = createDynamicLineSegments(18, WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS.camera, 0.78);
    private readonly _worldGraph = createDynamicLineSegments(MAX_WORLD_LINKS * 2 * 3, WORLD_FLOW_MOVEMENT_LAB_DEBUG_COLORS.worldGraph, 0.56);
    private readonly _routeSample: WorldFlowMovementRouteViewSample = {
        position: new THREE.Vector3(),
        tangent: new THREE.Vector3(0, 0, 1),
        up: new THREE.Vector3(0, 1, 0),
        right: new THREE.Vector3(1, 0, 0),
    };
    private readonly _ringPoint = new THREE.Vector3();
    private readonly _nextRingPoint = new THREE.Vector3();
    private readonly _heroGeometries: THREE.BufferGeometry[] = [];
    private readonly _heroMaterials: THREE.Material[] = [];
    private _disposed = false;

    constructor() {
        super();
        this.name = "world-flow-movement-view";
        this._buildHero();
        this._buildPlanetPool();
        this._buildTargetMarker();

        this._asteroids.name = "world-flow-asteroids";
        this._asteroids.count = 0;
        this._asteroids.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        this._asteroids.frustumCulled = false;

        this._chunkGroup.name = "world-flow-chunks";
        this._bounds.name = "world-flow-bounds";
        this._bounds.visible = false;
        this._activeRoute.line.name = "world-flow-active-route";
        this._candidateRoute.line.name = "world-flow-candidate-route";
        this._corridor.line.name = "world-flow-corridor-frames";
        this._cameraDebug.line.name = "world-flow-camera-debug";
        this._worldGraph.line.name = "world-flow-world-graph";

        this.add(
            this._asteroids,
            this._chunkGroup,
            this._bounds,
            this._targetMarker,
            this._activeRoute.line,
            this._candidateRoute.line,
            this._corridor.line,
            this._cameraDebug.line,
            this._worldGraph.line,
            this.hero,
        );
    }

    setWorld(world: WorldFlowMovementWorldViewDto) {
        if (this._disposed) return this;
        const planetCount = Math.min(MAX_PLANETS, world.planets.length);
        for (let index = 0; index < this._planetMeshes.length; index += 1) {
            const mesh = this._planetMeshes[index];
            const dto = index < planetCount ? world.planets[index] : null;
            mesh.visible = dto !== null;
            if (!dto) continue;
            mesh.name = `world-flow-planet:${dto.id}`;
            mesh.userData.worldFlowId = dto.id;
            copyVector(mesh.position, dto.position);
            const radius = positive(dto.radius, 1);
            mesh.scale.setScalar(radius);
            mesh.material.color.set(dto.color);
        }

        const asteroidCount = Math.min(MAX_ASTEROIDS, world.asteroids.length);
        for (let index = 0; index < asteroidCount; index += 1) {
            const dto = world.asteroids[index];
            const radius = positive(dto.radius, 1);
            const phase = hashString(dto.id) * Math.PI * 2;
            this._instanceEuler.set(phase * 0.37, phase * 0.61, phase * 0.83, "XYZ");
            this._instanceQuaternion.setFromEuler(this._instanceEuler);
            this._instanceScale.set(radius, radius * 0.78, radius * 1.14);
            this._instanceMatrix.compose(
                copyVector(this._ringPoint, dto.position),
                this._instanceQuaternion,
                this._instanceScale,
            );
            this._asteroids.setMatrixAt(index, this._instanceMatrix);
        }
        this._asteroids.count = asteroidCount;
        this._asteroids.instanceMatrix.needsUpdate = asteroidCount > 0;

        this._ensureChunkPool(world.chunks.length);
        for (let index = 0; index < this._chunkBoxes.length; index += 1) {
            const box = this._chunkBoxes[index];
            const dto = index < world.chunks.length ? world.chunks[index] : null;
            box.visible = dto !== null;
            if (!dto) continue;
            box.name = `world-flow-chunk:${dto.id}`;
            box.userData.worldFlowId = dto.id;
            copyVector(box.position, dto.center);
            box.scale.setScalar(positive(dto.size, 1));
            box.material = dto.active ? this._chunkActiveMaterial : this._chunkInactiveMaterial;
        }
        this._applyBounds(world);
        this._applyWorldGraph(world.links ?? []);
        return this;
    }

    update(frame: WorldFlowMovementFrameViewDto) {
        if (this._disposed) return this;
        this.hero.position.copy(frame.hero.position);
        this.hero.quaternion.copy(frame.hero.orientation);

        if (frame.targetPosition) {
            this._targetMarker.visible = true;
            copyVector(this._targetMarker.position, frame.targetPosition);
            this._targetMarker.scale.setScalar(1 + THREE.MathUtils.clamp(frame.boost, 0, 1) * 0.28);
        } else {
            this._targetMarker.visible = false;
        }

        this._chunkGroup.visible = frame.debug.chunks;
        this._bounds.visible = frame.debug.bounds && this._bounds.userData.hasBounds === true;
        this._worldGraph.line.visible = frame.debug.worldGraph
            && this._worldGraph.geometry.drawRange.count > 0;
        this._updateRouteLine(this._activeRoute, frame.activeRoute, frame.debug.activeRoute);
        this._updateRouteLine(this._candidateRoute, frame.candidateRoute, frame.debug.candidateRoute);
        this._updateCorridor(frame.activeRoute, frame.debug.corridorFrames);
        this._updateCameraDebug(frame);
        return this;
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        this.removeFromParent();

        for (let index = 0; index < this._heroGeometries.length; index += 1) {
            this._heroGeometries[index].dispose();
        }
        for (let index = 0; index < this._heroMaterials.length; index += 1) {
            this._heroMaterials[index].dispose();
        }
        for (let index = 0; index < this._planetMeshes.length; index += 1) {
            this._planetMeshes[index].material.dispose();
        }
        this._planetGeometry.dispose();
        this._asteroidGeometry.dispose();
        this._asteroidMaterial.dispose();
        this._unitBoxEdges.dispose();
        this._chunkActiveMaterial.dispose();
        this._chunkInactiveMaterial.dispose();
        this._boundsMaterial.dispose();
        this._targetRingGeometry.dispose();
        this._targetCoreGeometry.dispose();
        this._targetMaterial.dispose();
        disposeDynamicLine(this._activeRoute);
        disposeDynamicLine(this._candidateRoute);
        disposeDynamicLine(this._corridor);
        disposeDynamicLine(this._cameraDebug);
        disposeDynamicLine(this._worldGraph);
        this.clear();
    }

    private _buildHero() {
        this.hero.name = "world-flow-hero";
        const bodyGeometry = new THREE.ConeGeometry(6, 28, 5, 1);
        bodyGeometry.rotateX(Math.PI * 0.5);
        const wingGeometry = new THREE.BoxGeometry(32, 1.8, 8);
        const tailGeometry = new THREE.BoxGeometry(15, 1.4, 4);
        tailGeometry.translate(0, 4, -9);
        const bodyMaterial = new THREE.MeshBasicMaterial({ color: 0xf7efe2 });
        const accentMaterial = new THREE.MeshBasicMaterial({ color: 0xef5b5b });
        const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
        const wings = new THREE.Mesh(wingGeometry, accentMaterial);
        const tail = new THREE.Mesh(tailGeometry, accentMaterial);
        body.position.z = 4;
        wings.position.z = -2;
        this.hero.add(body, wings, tail);
        this._heroGeometries.push(bodyGeometry, wingGeometry, tailGeometry);
        this._heroMaterials.push(bodyMaterial, accentMaterial);
    }

    private _buildPlanetPool() {
        for (let index = 0; index < MAX_PLANETS; index += 1) {
            const material = new THREE.MeshBasicMaterial({ color: 0x5aa9e6, wireframe: false });
            const mesh = new THREE.Mesh(this._planetGeometry, material);
            mesh.name = `world-flow-planet-slot:${index}`;
            mesh.visible = false;
            this._planetMeshes.push(mesh);
            this.add(mesh);
        }
    }

    private _buildTargetMarker() {
        this._targetMarker.name = "world-flow-target-marker";
        const ring = new THREE.Mesh(this._targetRingGeometry, this._targetMaterial);
        const core = new THREE.Mesh(this._targetCoreGeometry, this._targetMaterial);
        this._targetMarker.add(ring, core);
        this._targetMarker.visible = false;
        this._targetMarker.renderOrder = 1400;
    }

    private _ensureChunkPool(countValue: number) {
        const count = Math.max(0, Math.floor(countValue));
        while (this._chunkBoxes.length < count) {
            const box = new THREE.LineSegments(this._unitBoxEdges, this._chunkInactiveMaterial);
            box.frustumCulled = false;
            this._chunkBoxes.push(box);
            this._chunkGroup.add(box);
        }
    }

    private _applyBounds(world: WorldFlowMovementWorldViewDto) {
        const explicit = world.bounds;
        if (explicit) {
            copyVector(this._bounds.position, explicit.center);
            this._bounds.scale.set(
                positive(explicit.size.x, 1),
                positive(explicit.size.y, 1),
                positive(explicit.size.z, 1),
            );
            this._bounds.userData.hasBounds = true;
            return;
        }
        if (world.chunks.length === 0) {
            this._bounds.userData.hasBounds = false;
            this._bounds.visible = false;
            return;
        }
        let minX = Number.POSITIVE_INFINITY;
        let minY = Number.POSITIVE_INFINITY;
        let minZ = Number.POSITIVE_INFINITY;
        let maxX = Number.NEGATIVE_INFINITY;
        let maxY = Number.NEGATIVE_INFINITY;
        let maxZ = Number.NEGATIVE_INFINITY;
        for (let index = 0; index < world.chunks.length; index += 1) {
            const chunk = world.chunks[index];
            const half = positive(chunk.size, 1) * 0.5;
            minX = Math.min(minX, chunk.center.x - half);
            minY = Math.min(minY, chunk.center.y - half);
            minZ = Math.min(minZ, chunk.center.z - half);
            maxX = Math.max(maxX, chunk.center.x + half);
            maxY = Math.max(maxY, chunk.center.y + half);
            maxZ = Math.max(maxZ, chunk.center.z + half);
        }
        this._bounds.position.set(
            (minX + maxX) * 0.5,
            (minY + maxY) * 0.5,
            (minZ + maxZ) * 0.5,
        );
        this._bounds.scale.set(maxX - minX, maxY - minY, maxZ - minZ);
        this._bounds.userData.hasBounds = true;
    }

    private _applyWorldGraph(links: readonly WorldFlowMovementLinkViewDto[]) {
        const count = Math.min(MAX_WORLD_LINKS, links.length);
        let floatOffset = 0;
        for (let index = 0; index < count; index += 1) {
            const link = links[index];
            floatOffset = writeSegment(this._worldGraph.positions, floatOffset, link.from, link.to);
        }
        this._worldGraph.attribute.needsUpdate = count > 0;
        this._worldGraph.geometry.setDrawRange(0, floatOffset / 3);
        this._worldGraph.line.visible = false;
    }

    private _updateRouteLine(
        dynamic: DynamicLine,
        route: WorldFlowMovementRouteView | null | undefined,
        enabled: boolean,
    ) {
        if (!enabled || !route || !Number.isFinite(route.length) || route.length <= 0) {
            dynamic.line.visible = false;
            dynamic.geometry.setDrawRange(0, 0);
            return;
        }
        const positions = dynamic.positions;
        for (let index = 0; index < MAX_ROUTE_SAMPLES; index += 1) {
            route.sampleDistance(route.length * index / (MAX_ROUTE_SAMPLES - 1), this._routeSample);
            const offset = index * 3;
            positions[offset] = this._routeSample.position.x;
            positions[offset + 1] = this._routeSample.position.y;
            positions[offset + 2] = this._routeSample.position.z;
        }
        dynamic.attribute.needsUpdate = true;
        dynamic.geometry.setDrawRange(0, MAX_ROUTE_SAMPLES);
        dynamic.line.visible = true;
    }

    private _updateCorridor(route: WorldFlowMovementRouteView | null | undefined, enabled: boolean) {
        const dynamic = this._corridor;
        if (!enabled || !route || !Number.isFinite(route.length) || route.length <= 0) {
            dynamic.line.visible = false;
            dynamic.geometry.setDrawRange(0, 0);
            return;
        }
        const positions = dynamic.positions;
        let floatOffset = 0;
        for (let frameIndex = 0; frameIndex < MAX_CORRIDOR_FRAMES; frameIndex += 1) {
            route.sampleDistance(route.length * frameIndex / (MAX_CORRIDOR_FRAMES - 1), this._routeSample);
            for (let segment = 0; segment < CORRIDOR_RING_SEGMENTS; segment += 1) {
                const angleA = segment / CORRIDOR_RING_SEGMENTS * Math.PI * 2;
                const angleB = (segment + 1) / CORRIDOR_RING_SEGMENTS * Math.PI * 2;
                this._ringPoint.copy(this._routeSample.position)
                    .addScaledVector(this._routeSample.right, Math.cos(angleA) * CORRIDOR_RADIUS)
                    .addScaledVector(this._routeSample.up, Math.sin(angleA) * CORRIDOR_RADIUS);
                this._nextRingPoint.copy(this._routeSample.position)
                    .addScaledVector(this._routeSample.right, Math.cos(angleB) * CORRIDOR_RADIUS)
                    .addScaledVector(this._routeSample.up, Math.sin(angleB) * CORRIDOR_RADIUS);
                floatOffset = writeSegment(positions, floatOffset, this._ringPoint, this._nextRingPoint);
            }
            this._ringPoint.copy(this._routeSample.position).addScaledVector(this._routeSample.right, CORRIDOR_RADIUS * 1.4);
            floatOffset = writeSegment(positions, floatOffset, this._routeSample.position, this._ringPoint);
            this._ringPoint.copy(this._routeSample.position).addScaledVector(this._routeSample.up, CORRIDOR_RADIUS * 1.4);
            floatOffset = writeSegment(positions, floatOffset, this._routeSample.position, this._ringPoint);
            this._ringPoint.copy(this._routeSample.position).addScaledVector(this._routeSample.tangent, CORRIDOR_RADIUS * 1.8);
            floatOffset = writeSegment(positions, floatOffset, this._routeSample.position, this._ringPoint);
        }
        dynamic.attribute.needsUpdate = true;
        dynamic.geometry.setDrawRange(0, floatOffset / 3);
        dynamic.line.visible = true;
    }

    private _updateCameraDebug(frame: WorldFlowMovementFrameViewDto) {
        const dynamic = this._cameraDebug;
        const camera = frame.camera;
        if (!frame.debug.camera || !camera) {
            dynamic.line.visible = false;
            dynamic.geometry.setDrawRange(0, 0);
            return;
        }
        let floatOffset = 0;
        floatOffset = writeSegment(dynamic.positions, floatOffset, camera.finalPosition, camera.focus);
        floatOffset = writeSegment(dynamic.positions, floatOffset, camera.desiredPosition, camera.focus);
        floatOffset = writeSegment(dynamic.positions, floatOffset, camera.finalPosition, frame.hero.position);
        dynamic.attribute.needsUpdate = true;
        dynamic.geometry.setDrawRange(0, floatOffset / 3);
        dynamic.line.visible = true;
    }
}

type DynamicLine = {
    readonly line: THREE.Line | THREE.LineSegments;
    readonly geometry: THREE.BufferGeometry;
    readonly material: THREE.LineBasicMaterial;
    readonly positions: Float32Array;
    readonly attribute: THREE.BufferAttribute;
};

function createRouteLine(color: THREE.ColorRepresentation, opacity: number): DynamicLine {
    const positions = new Float32Array(ROUTE_VERTEX_CAPACITY);
    const attribute = new THREE.BufferAttribute(positions, 3);
    attribute.setUsage(THREE.DynamicDrawUsage);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", attribute);
    geometry.setDrawRange(0, 0);
    const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false });
    const line = new THREE.Line(geometry, material);
    line.visible = false;
    line.frustumCulled = false;
    line.renderOrder = 1200;
    return { line, geometry, material, positions, attribute };
}

function createDynamicLineSegments(floatCapacity: number, color: THREE.ColorRepresentation, opacity: number): DynamicLine {
    const positions = new Float32Array(floatCapacity);
    const attribute = new THREE.BufferAttribute(positions, 3);
    attribute.setUsage(THREE.DynamicDrawUsage);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", attribute);
    geometry.setDrawRange(0, 0);
    const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false });
    const line = new THREE.LineSegments(geometry, material);
    line.visible = false;
    line.frustumCulled = false;
    line.renderOrder = 1100;
    return { line, geometry, material, positions, attribute };
}

function createUnitBoxEdges() {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const edges = new THREE.EdgesGeometry(box);
    box.dispose();
    return edges;
}

function disposeDynamicLine(dynamic: DynamicLine) {
    dynamic.geometry.dispose();
    dynamic.material.dispose();
}

function copyVector<T extends THREE.Vector3>(target: T, source: WorldFlowMovementVector3View) {
    return target.set(source.x, source.y, source.z);
}

function writeSegment(
    target: Float32Array,
    offset: number,
    from: WorldFlowMovementVector3View,
    to: WorldFlowMovementVector3View,
) {
    target[offset] = from.x;
    target[offset + 1] = from.y;
    target[offset + 2] = from.z;
    target[offset + 3] = to.x;
    target[offset + 4] = to.y;
    target[offset + 5] = to.z;
    return offset + 6;
}

function positive(value: number, fallback: number) {
    return Number.isFinite(value) && value > 0 ? value : fallback;
}

function hashString(value: string) {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
        hash ^= value.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) / 4294967295;
}
