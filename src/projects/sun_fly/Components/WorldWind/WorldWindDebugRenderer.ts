import {
    BufferAttribute,
    BufferGeometry,
    Camera,
    Color,
    DynamicDrawUsage,
    Group,
    LineBasicMaterial,
    LineSegments,
    Vector2,
    Vector3,
} from "three";

import { getChunkWindowWidth } from "../ChunkHelper";
import type { WorldField } from "../WorldField/WorldField";
import { WORLD_WIND_DEBUG_COLORS } from "./WorldWindGuiMeta";
import {
    createWorldWindSample,
    type WorldWindSample,
    type WorldWindSystem,
} from "./WorldWindSystem";

const SEGMENTS_PER_ARROW = 3;
const VERTICES_PER_SEGMENT = 2;
const VERTICES_PER_ARROW = SEGMENTS_PER_ARROW * VERTICES_PER_SEGMENT;
const EPSILON_SQ = 1e-12;

const COLOR_BASE = new Color(WORLD_WIND_DEBUG_COLORS.base);
const COLOR_GUST = new Color(WORLD_WIND_DEBUG_COLORS.gust);
const COLOR_NOISE = new Color(WORLD_WIND_DEBUG_COLORS.noise);
const COLOR_DENSITY = new Color(WORLD_WIND_DEBUG_COLORS.density);
const COLOR_RESOLVED = new Color(WORLD_WIND_DEBUG_COLORS.resolved);
const COLOR_DIFFERENCE = new Color(WORLD_WIND_DEBUG_COLORS.difference);

export class WorldWindDebugRenderer extends Group {
    private readonly _geometry = new BufferGeometry();
    private readonly _material = new LineBasicMaterial({
        name: "WorldWind:DebugVectors",
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
    });
    private readonly _lines = new LineSegments(this._geometry, this._material);

    private readonly _sample: WorldWindSample = createWorldWindSample();
    private readonly _sampleContext: { surfaceDensity01?: number } = {};
    private readonly _samplePosition = new Vector3();
    private readonly _logicalSamplePosition = new Vector3();
    private readonly _difference = new Vector3();
    private readonly _consumerVector = new Vector3();
    private readonly _arrowDirection = new Vector3();
    private readonly _arrowEnd = new Vector3();
    private readonly _arrowBack = new Vector3();
    private readonly _arrowSide = new Vector3();
    private readonly _cameraWorld = new Vector3();
    private readonly _viewDirection = new Vector3();
    private readonly _worldUp = new Vector3(0, 1, 0);
    private readonly _fieldXZ = new Vector2();

    private _positions = new Float32Array(0);
    private _colors = new Float32Array(0);
    private _positionAttribute: BufferAttribute | null = null;
    private _colorAttribute: BufferAttribute | null = null;
    private _layoutKey = "";
    private _vertexCursor = 0;
    private _cloudSliceHeight = 0;

    constructor(private readonly _worldWind: WorldWindSystem) {
        super();
        this.name = "WorldWindDebugRenderer";
        this.visible = false;
        this._lines.name = "WorldWind:DebugVectorGrid";
        this._lines.frustumCulled = false;
        this._lines.renderOrder = 1000;
        this._lines.userData.bloom = false;
        this.add(this._lines);
    }

    update(
        worldField: WorldField | null,
        anchorWorld: Vector3,
        camera: Camera | null = null,
        _deltaSeconds = 0,
        cloudSliceHeight?: number,
    ) {
        const config = this._worldWind.config;
        const debug = config.debug;
        const particleConsumer = config.consumers.particles;
        const hasWorldParticleConsumer = particleConsumer.mode === "world"
            || (particleConsumer.mode === "blend" && particleConsumer.mix > 0.0001);
        const visualizationVectors = hasWorldParticleConsumer
            && config.visualization.enabled
            && (config.visualization.mode === "vectors" || config.visualization.mode === "both");
        const enabled = config.enabled
            && this._worldWind.runtime.enabled
            && (debug.enabled || visualizationVectors)
            && debug.vector_scale > 0.000001;

        this.visible = enabled;
        this._lines.visible = enabled;
        if (!enabled) return;
        if (Number.isFinite(cloudSliceHeight)) {
            this._cloudSliceHeight = Number(cloudSliceHeight);
        }

        const gridXZ = Math.max(1, Math.floor(debug.grid_xz));
        const gridY = Math.max(1, Math.floor(debug.grid_y));
        const componentsPerSample = debug.source === "volume" ? 3 : 1;
        const projectParticleConsumer = !debug.enabled && visualizationVectors;
        const particleWeight = particleConsumer.mode === "blend" ? particleConsumer.mix : 1;
        this._ensureLayout(gridXZ, gridY, componentsPerSample);
        if (!this._positionAttribute || !this._colorAttribute) return;

        const windowWorld = worldField
            ? getChunkWindowWidth(worldField, config.visualization.window_chunks, 1)
            : Math.max(1, config.visualization.window_chunks);
        const minHeight = config.visualization.min_height;
        const maxHeight = Math.max(minHeight, config.visualization.max_height);
        const needsExternalDensity = worldField != null
            && config.density.enabled
            && config.density.external_mode !== "ignore"
            && worldField.isGroundHeightMaskEnabled();
        const spacingXZ = gridXZ > 1 ? windowWorld / (gridXZ - 1) : windowWorld;
        const arrowScale = debug.vector_scale;
        const headLimit = Math.max(0.015, spacingXZ * 0.16);

        if (camera) camera.getWorldPosition(this._cameraWorld);
        else this._cameraWorld.set(anchorWorld.x, anchorWorld.y + 1, anchorWorld.z + 1);

        this._vertexCursor = 0;
        for (let layer = 0; layer < gridY; layer += 1) {
            const layer01 = gridY > 1 ? layer / (gridY - 1) : 0.5;
            for (let zIndex = 0; zIndex < gridXZ; zIndex += 1) {
                const z01 = gridXZ > 1 ? zIndex / (gridXZ - 1) : 0.5;
                const worldZ = anchorWorld.z + (z01 - 0.5) * windowWorld;
                for (let xIndex = 0; xIndex < gridXZ; xIndex += 1) {
                    const x01 = gridXZ > 1 ? xIndex / (gridXZ - 1) : 0.5;
                    const worldX = anchorWorld.x + (x01 - 0.5) * windowWorld;

                    this._samplePosition.set(worldX, anchorWorld.y, worldZ);
                    this._samplePosition.y = this._resolveSampleHeight(
                        worldField,
                        anchorWorld,
                        layer01,
                        gridY,
                        minHeight,
                        maxHeight,
                    );

                    if (worldField) {
                        worldField.worldToFieldXZ(worldX, worldZ, this._fieldXZ);
                        this._logicalSamplePosition.set(
                            this._fieldXZ.x,
                            this._samplePosition.y - worldField.origin.y,
                            this._fieldXZ.y,
                        );
                    } else {
                        this._logicalSamplePosition.copy(this._samplePosition);
                    }

                    if (needsExternalDensity && worldField) {
                        this._sampleContext.surfaceDensity01 = worldField
                            .sampleGroundHeightMaskAtField(this._fieldXZ.x, this._fieldXZ.y);
                    } else {
                        this._sampleContext.surfaceDensity01 = undefined;
                    }

                    const sample = this._worldWind.sampleWorld(
                        this._logicalSamplePosition,
                        this._sample,
                        this._sampleContext,
                    );
                    if (!sample.enabled) continue;

                    if (debug.source === "base") {
                        this._writeProjectedArrow(
                            sample.base,
                            COLOR_BASE,
                            projectParticleConsumer,
                            1,
                            particleConsumer.response,
                            particleConsumer.vertical_response,
                            particleWeight,
                            arrowScale,
                            headLimit,
                        );
                    } else if (debug.source === "volume") {
                        this._writeProjectedArrow(sample.gust, COLOR_GUST, projectParticleConsumer, particleConsumer.gust_response, particleConsumer.response, particleConsumer.vertical_response, particleWeight, arrowScale, headLimit);
                        this._writeProjectedArrow(sample.noise, COLOR_NOISE, projectParticleConsumer, particleConsumer.noise_response, particleConsumer.response, particleConsumer.vertical_response, particleWeight, arrowScale, headLimit);
                        this._writeProjectedArrow(sample.density, COLOR_DENSITY, projectParticleConsumer, particleConsumer.density_response, particleConsumer.response, particleConsumer.vertical_response, particleWeight, arrowScale, headLimit);
                    } else if (debug.source === "difference") {
                        this._difference.copy(sample.gust)
                            .multiplyScalar(projectParticleConsumer ? particleConsumer.gust_response : 1)
                            .addScaledVector(sample.noise, projectParticleConsumer ? particleConsumer.noise_response : 1)
                            .addScaledVector(sample.density, projectParticleConsumer ? particleConsumer.density_response : 1);
                        if (projectParticleConsumer) {
                            this._applyConsumerProjection(
                                this._difference,
                                particleConsumer.response,
                                particleConsumer.vertical_response,
                                particleWeight,
                            );
                        }
                        this._writeArrow(this._difference, COLOR_DIFFERENCE, arrowScale, headLimit);
                    } else {
                        if (projectParticleConsumer) {
                            this._consumerVector.copy(sample.base)
                                .addScaledVector(sample.gust, particleConsumer.gust_response)
                                .addScaledVector(sample.noise, particleConsumer.noise_response)
                                .addScaledVector(sample.density, particleConsumer.density_response);
                            this._applyConsumerProjection(
                                this._consumerVector,
                                particleConsumer.response,
                                particleConsumer.vertical_response,
                                particleWeight,
                            );
                            this._writeArrow(this._consumerVector, COLOR_RESOLVED, arrowScale, headLimit);
                        } else {
                            this._writeArrow(sample.final, COLOR_RESOLVED, arrowScale, headLimit);
                        }
                    }
                }
            }
        }

        this._geometry.setDrawRange(0, this._vertexCursor);
        this._positionAttribute.needsUpdate = true;
        this._colorAttribute.needsUpdate = true;
    }

    dispose() {
        this.remove(this._lines);
        this._geometry.dispose();
        this._material.dispose();
        this._positions = new Float32Array(0);
        this._colors = new Float32Array(0);
        this._positionAttribute = null;
        this._colorAttribute = null;
        this._layoutKey = "";
        this._vertexCursor = 0;
        this.visible = false;
    }

    private _resolveSampleHeight(
        worldField: WorldField | null,
        anchorWorld: Vector3,
        layer01: number,
        gridY: number,
        minHeight: number,
        maxHeight: number,
    ) {
        const debug = this._worldWind.config.debug;
        if (gridY <= 1) {
            if (debug.slice === "ground" && worldField) {
                return worldField.sampleHeightWorld(this._samplePosition) + 0.15;
            }
            if (debug.slice === "cloud") {
                return this._cloudSliceHeight || anchorWorld.y + maxHeight;
            }
            if (debug.slice === "custom") return debug.slice_height;
            return anchorWorld.y;
        }

        const heightOffset = minHeight + (maxHeight - minHeight) * layer01;
        if (debug.slice === "ground" && worldField) {
            return worldField.sampleHeightWorld(this._samplePosition) + heightOffset;
        }
        if (debug.slice === "cloud") {
            const halfSpan = (maxHeight - minHeight) * 0.5;
            const center = this._cloudSliceHeight || anchorWorld.y + maxHeight;
            return center + (layer01 - 0.5) * halfSpan;
        }
        if (debug.slice === "custom") return debug.slice_height + heightOffset;
        return anchorWorld.y + heightOffset;
    }

    private _ensureLayout(gridXZ: number, gridY: number, componentsPerSample: number) {
        const nextKey = `${gridXZ}|${gridY}|${componentsPerSample}`;
        if (nextKey === this._layoutKey && this._positionAttribute && this._colorAttribute) return;

        const sampleCount = gridXZ * gridXZ * gridY;
        const vertexCapacity = sampleCount * componentsPerSample * VERTICES_PER_ARROW;
        this._positions = new Float32Array(vertexCapacity * 3);
        this._colors = new Float32Array(vertexCapacity * 3);
        this._positionAttribute = new BufferAttribute(this._positions, 3);
        this._colorAttribute = new BufferAttribute(this._colors, 3);
        this._positionAttribute.setUsage(DynamicDrawUsage);
        this._colorAttribute.setUsage(DynamicDrawUsage);

        // Layout меняется только при изменении grid/source capacity; кадры повторно
        // заполняют те же CPU/GPU buffers без новой geometry и массивов.
        this._geometry.dispose();
        this._geometry.setAttribute("position", this._positionAttribute);
        this._geometry.setAttribute("color", this._colorAttribute);
        this._geometry.setDrawRange(0, 0);
        this._layoutKey = nextKey;
    }

    private _writeArrow(
        vector: Vector3,
        color: Color,
        scale: number,
        headLimit: number,
    ) {
        const vectorLengthSq = vector.lengthSq();
        if (vectorLengthSq <= EPSILON_SQ) return;

        this._arrowEnd.copy(this._samplePosition).addScaledVector(vector, scale);
        this._arrowDirection.copy(vector).normalize();
        const renderedLength = Math.sqrt(vectorLengthSq) * scale;
        const headLength = Math.min(renderedLength * 0.32, headLimit);
        if (headLength <= 0.000001) return;

        this._viewDirection.copy(this._cameraWorld).sub(this._arrowEnd);
        if (this._viewDirection.lengthSq() <= EPSILON_SQ) this._viewDirection.set(0, 1, 0);
        else this._viewDirection.normalize();
        this._arrowSide.crossVectors(this._arrowDirection, this._viewDirection);
        if (this._arrowSide.lengthSq() <= EPSILON_SQ) {
            this._arrowSide.crossVectors(this._arrowDirection, this._worldUp);
            if (this._arrowSide.lengthSq() <= EPSILON_SQ) this._arrowSide.set(1, 0, 0);
        }
        this._arrowSide.normalize().multiplyScalar(headLength * 0.48);
        this._arrowBack.copy(this._arrowEnd).addScaledVector(this._arrowDirection, -headLength);

        this._writeSegment(this._samplePosition, this._arrowEnd, color);
        this._writeSegment(
            this._arrowEnd,
            this._arrowDirection.copy(this._arrowBack).add(this._arrowSide),
            color,
        );
        this._writeSegment(
            this._arrowEnd,
            this._arrowDirection.copy(this._arrowBack).sub(this._arrowSide),
            color,
        );
    }

    private _writeProjectedArrow(
        vector: Vector3,
        color: Color,
        projected: boolean,
        componentResponse: number,
        response: number,
        verticalResponse: number,
        weight: number,
        scale: number,
        headLimit: number,
    ) {
        if (!projected) {
            this._writeArrow(vector, color, scale, headLimit);
            return;
        }
        this._consumerVector.copy(vector).multiplyScalar(componentResponse);
        this._applyConsumerProjection(this._consumerVector, response, verticalResponse, weight);
        this._writeArrow(this._consumerVector, color, scale, headLimit);
    }

    private _applyConsumerProjection(
        vector: Vector3,
        response: number,
        verticalResponse: number,
        weight: number,
    ) {
        vector.x *= response * weight;
        vector.z *= response * weight;
        vector.y *= response * verticalResponse * weight;
        return vector;
    }

    private _writeSegment(start: Vector3, end: Vector3, color: Color) {
        const floatOffset = this._vertexCursor * 3;
        if (floatOffset + 5 >= this._positions.length) return;

        this._positions[floatOffset] = start.x;
        this._positions[floatOffset + 1] = start.y;
        this._positions[floatOffset + 2] = start.z;
        this._positions[floatOffset + 3] = end.x;
        this._positions[floatOffset + 4] = end.y;
        this._positions[floatOffset + 5] = end.z;

        this._colors[floatOffset] = color.r;
        this._colors[floatOffset + 1] = color.g;
        this._colors[floatOffset + 2] = color.b;
        this._colors[floatOffset + 3] = color.r;
        this._colors[floatOffset + 4] = color.g;
        this._colors[floatOffset + 5] = color.b;
        this._vertexCursor += 2;
    }
}

export default WorldWindDebugRenderer;
