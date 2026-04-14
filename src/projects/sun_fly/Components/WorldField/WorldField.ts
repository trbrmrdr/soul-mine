import { ClampToEdgeWrapping, DataTexture, LinearFilter, RGBAFormat, Texture, UnsignedByteType, Vector2, Vector3 } from "three";
import { FolderApi } from "tweakpane";
import options from "../../options";

import { HeightParams, heightAtWorld } from "../MorphMesh/heightField";
import { createFieldSample, FieldProfile, FieldSample } from "../../Physics/FieldSample";
import { WorldFieldChunk } from "./WorldFieldChunk";
import { WorldChunkConfig, WorldFieldGenerator } from "./WorldFieldGenerator";
import { AnyUniformMap, WorldFieldState, WorldFieldSyncInput, WorldFieldUniformTarget } from "./WorldFieldTypes";
import { getChunkMainSize, normalizeChSize, windowModeToSize } from "../../config";


let world_chunk_config: WorldChunkConfig = {
    enabled: true,
    ch_size: 1,
    chunkSize: getChunkMainSize(),
    chunkResolution: 128,
    debugShowGrid: false,
    debugShowCenterChunk: true,
    debugShowLocalBounds: true,
    debugShowSamples: false,
    debugShowStartPoints: false,
    debugShowTexture: false,
}

export class WorldField {
    readonly noisePeriod = 289;
    static guiFolder: FolderApi | null = null;
    readonly chunkConfig: WorldChunkConfig

    origin = new Vector3();
    fieldOffset = new Vector2();
    speed = new Vector2();
    confCameraTarget = new Vector3();
    dPosMapTime = new Vector2();
    private readonly _worldPhase = new Vector2();
    heightTexture: Texture | null = null;
    heightTextureSize = 0;
    heightTexturePx = 0;
    private _surfaceTextureData: Uint8Array | null = null;
    private _surfaceHeightValues: Float32Array | null = null;
    private _surfaceTextureResolution = 0;
    private _surfaceTextureWidth = 0;
    private _surfaceTextureStateKey = "";
    private readonly _surfaceTextureFieldCenter = new Vector2();
    private readonly _surfaceTextureOffset = new Vector2();
    private readonly _tmpFieldShiftWorld = new Vector3();
    private readonly _tmpHeightTextureCenterField = new Vector2();
    private readonly _debugPrevTextureOffset = new Vector2();
    private readonly _debugPrevTextureCenter = new Vector2();
    private _debugHasTextureOffset = false;
    private _debugHasTextureCenter = false;
    private _debugConsoleEnabled = true;
    private _debugPendingRebuildProbe: null | {
        time: number;
        worldX: number;
        worldZ: number;
        prevChunkHeight: number | null;
        nextChunkHeight: number | null;
        analyticHeight: number;
        prevTextureCenterX: number;
        prevTextureCenterZ: number;
        nextTextureCenterX: number;
        nextTextureCenterZ: number;
    } = null;

    time = 0;
    amplitude = 0;
    frequency = 1;
    readonly generator = new WorldFieldGenerator();
    readonly activeChunks = new Map<string, WorldFieldChunk>();
    chunkDebug = {
        activeChunkCount: 0,
        windowSize: 1,
        windowWorldSize: 0,
        centerChunkX: 0,
        centerChunkZ: 0,
        centerFieldX: 0,
        centerFieldZ: 0,
        chunkSize: 0,
        chunkResolution: 0,
        px: 0,
        samplePointCount: 0,
        surfaceMin: 0,
        surfaceMax: 0,
        hasCenterChunk: false,
    }
    private _chunkBuildStateKey = "";
    private _chunkDataStateKey = "";
    constructor(input: Partial<WorldFieldSyncInput> | null = null) {
        this.chunkConfig = options.Read("-world_chunk_config", world_chunk_config, true);
        this.chunkConfig.ch_size = normalizeChSize(this.chunkConfig.ch_size, world_chunk_config.ch_size);

        if (input) {
            this.sync({
                amplitude: input.amplitude ?? this.amplitude,
                frequency: input.frequency ?? this.frequency,
                speed: input.speed ?? this.speed,
                time: input.time ?? this.time,
                confCameraTarget: input.confCameraTarget ?? this.confCameraTarget,
                fieldOffset: input.fieldOffset ?? this.fieldOffset,
                origin: input.origin ?? this.origin,
            });
        }
        this.rebuildChunkWindow();
    }

    sync(input: WorldFieldSyncInput) {
        this.time = input.time;
        this.amplitude = input.amplitude;
        this.frequency = input.frequency;

        this.speed.copy(input.speed);
        this.fieldOffset.copy(input.fieldOffset);
        this.confCameraTarget.copy(input.confCameraTarget);
        this.origin.copy(input.origin);

        this.updatePhase();
        this._rebuildChunksIfNeeded();
        return this;
    }

    updatePhase(out: Vector2 = this.dPosMapTime) {
        const phaseWorld = this._getPhaseWorld(this._worldPhase);
        out.set(
            phaseWorld.x * this.frequency,
            phaseWorld.y * this.frequency
        );
        return out;
    }

    getHeightParams(): HeightParams {
        return {
            amplitude: this.amplitude,
            frequency: this.frequency,
            speed: this.speed.clone(),
            time: this.time,
            confCameraTarget: this.confCameraTarget.clone(),
            fieldOffset: this.fieldOffset.clone(),
        };
    }

    getState(): WorldFieldState {
        return {
            ...this.getHeightParams(),
            origin: this.origin.clone(),
            dPosMapTime: this.dPosMapTime.clone(),
        };
    }

    initGUI() {
        if (WorldField.guiFolder) return WorldField.guiFolder;

        const folder = WorldField.guiFolder = options.gui.addFolder({
            title: "World chunks",
            expanded: false,
        });

        const _save = (rebuild = false) => {
            this.saveWorldChunkConfig();
            if (rebuild) {
                this.rebuildChunkWindow();
            }
        };

        folder.addInput(this.chunkConfig, "enabled", { label: "enable" }).on("change", () => _save(true));

        folder.addInput(this.chunkConfig, "ch_size", { label: "ch_size", min: 1, max: 31, step: 2 }).on("change", () => _save(true));
        folder.addInput(this.chunkConfig, "chunkSize", { label: "chunk size", min: 5, max: 1000, step: 1 }).on("change", () => _save(true));
        folder.addInput(this.chunkConfig, "chunkResolution", { label: "chunk res", min: 8, max: 512, step: 1 }).on("change", () => _save(true));

        folder.addInput(this.chunkConfig, "debugShowGrid", { label: "show grid" }).on("change", () => _save());
        folder.addInput(this.chunkConfig, "debugShowCenterChunk", { label: "show center" }).on("change", () => _save());
        folder.addInput(this.chunkConfig, "debugShowLocalBounds", { label: "show local" }).on("change", () => _save());
        folder.addInput(this.chunkConfig, "debugShowSamples", { label: "show samples" }).on("change", () => _save());
        folder.addInput(this.chunkConfig, "debugShowStartPoints", { label: "show starts" }).on("change", () => _save());
        folder.addInput(this.chunkConfig, "debugShowTexture", { label: "show texture" }).on("change", () => _save());
        folder.addButton({ title: "rebuild chunks" }).on("click", () => { this.rebuildChunkWindow(); });

        // folder.addMonitor(this.chunkDebug, "activeChunkCount", { label: "active", readonly: true });
        // folder.addMonitor(this.chunkDebug, "windowSize", { label: "window n", readonly: true });
        // folder.addMonitor(this.chunkDebug, "windowWorldSize", { label: "window size", readonly: true, format: (v: number) => v.toFixed(2) });
        // folder.addMonitor(this.chunkDebug, "centerChunkX", { label: "center x", readonly: true });
        // folder.addMonitor(this.chunkDebug, "centerChunkZ", { label: "center z", readonly: true });
        // folder.addMonitor(this.chunkDebug, "centerFieldX", { label: "field x", readonly: true, format: (v: number) => v.toFixed(4) });
        // folder.addMonitor(this.chunkDebug, "centerFieldZ", { label: "field z", readonly: true, format: (v: number) => v.toFixed(4) });
        // folder.addMonitor(this.chunkDebug, "chunkSize", { label: "size", readonly: true });
        // folder.addMonitor(this.chunkDebug, "chunkResolution", { label: "res", readonly: true });
        // folder.addMonitor(this.chunkDebug, "px", { label: "sample step", readonly: true, format: (v: number) => v.toFixed(4) });
        // folder.addMonitor(this.chunkDebug, "samplePointCount", { label: "points/edge", readonly: true });
        // folder.addMonitor(this.chunkDebug, "surfaceMin", { label: "surface min", readonly: true, format: (v: number) => v.toFixed(4) });
        // folder.addMonitor(this.chunkDebug, "surfaceMax", { label: "surface max", readonly: true, format: (v: number) => v.toFixed(4) });
        // folder.addMonitor(this.chunkDebug, "hasCenterChunk", { label: "has center", readonly: true });

        this._syncChunkDebug();
        return folder;
    }

    rebuildChunkWindow(centerWorld: Vector3 = this.origin) {
        const prevChunkMap = new Map(this.activeChunks);
        const prevCenterChunkX = this.chunkDebug.centerChunkX;
        const prevCenterChunkZ = this.chunkDebug.centerChunkZ;
        const prevTextureCenter = this._debugPrevTextureCenter.clone();
        const probeWorldX = centerWorld.x;
        const probeWorldZ = centerWorld.z;
        const prevChunkHeight = this._sampleHeightFromChunkMap(prevChunkMap, probeWorldX, probeWorldZ);

        if (!this.chunkConfig.enabled) {
            this.activeChunks.clear();
            this._syncChunkDebug();
            return this.activeChunks;
        }

        const centerField = this._getFieldCenterPosition();
        const layout = this.generator.getWindowLayout(centerField, this.chunkConfig);
        const nextChunkDataKey = this._getChunkDataStateKey();
        const canReuseChunks = this._chunkDataStateKey === nextChunkDataKey;

        this.activeChunks.clear();
        layout.coords.forEach(coord => {
            const key = this.generator.getChunkKey(coord.chunkX, coord.chunkZ);
            const prevChunk = canReuseChunks ? prevChunkMap.get(key) ?? null : null;
            const nextChunk = prevChunk ?? this.generator.buildChunk(
                coord.chunkX,
                coord.chunkZ,
                this.amplitude,
                this.frequency,
                this.chunkConfig,
            );
            this.activeChunks.set(key, nextChunk);
        });

        this.chunkDebug.centerChunkX = layout.centerChunkX;
        this.chunkDebug.centerChunkZ = layout.centerChunkZ;
        this.chunkDebug.centerFieldX = centerField.x;
        this.chunkDebug.centerFieldZ = centerField.y;
        this._surfaceTextureFieldCenter.set(
            layout.centerChunkX * this.chunkConfig.chunkSize,
            layout.centerChunkZ * this.chunkConfig.chunkSize,
        );
        this._debugLogRebuild(
            centerField,
            prevCenterChunkX,
            prevCenterChunkZ,
            prevTextureCenter,
        );
        this._debugPendingRebuildProbe = {
            time: this.time,
            worldX: probeWorldX,
            worldZ: probeWorldZ,
            prevChunkHeight,
            nextChunkHeight: this._sampleHeightFromChunkMap(this.activeChunks, probeWorldX, probeWorldZ),
            analyticHeight: this.sampleHeight(new Vector3(probeWorldX, this.origin.y, probeWorldZ), this.origin),
            prevTextureCenterX: prevTextureCenter.x,
            prevTextureCenterZ: prevTextureCenter.y,
            nextTextureCenterX: this._surfaceTextureFieldCenter.x,
            nextTextureCenterZ: this._surfaceTextureFieldCenter.y,
        };
        this._chunkDataStateKey = nextChunkDataKey;
        this._chunkBuildStateKey = this._getChunkBuildStateKey();
        this._syncChunkDebug();
        return this.activeChunks;
    }

    updateSurfaceTexture() {
        const windowSize = windowModeToSize(this.chunkConfig.ch_size);
        const chunkResolution = Math.max(8, Math.floor(this.chunkConfig.chunkResolution));
        const resolution = Math.max(1, windowSize * chunkResolution);
        const size = Math.max(1, windowSize * this.chunkConfig.chunkSize);
        const stateKey = this._getSurfaceTextureStateKey(size, resolution);

        if (this._surfaceTextureStateKey === stateKey && this.heightTexture) {
            this._getSurfaceTextureOffset(this._surfaceTextureOffset);
            return this.heightTexture;
        }

        const width = resolution + 1;
        const dataLength = width * width * 4;
        if (!this._surfaceTextureData || this._surfaceTextureData.length !== dataLength) {
            this._surfaceTextureData = new Uint8Array(dataLength);
        }
        if (!this._surfaceHeightValues || this._surfaceHeightValues.length !== width * width) {
            this._surfaceHeightValues = new Float32Array(width * width);
        }

        const safeAmplitude = Math.max(0.00001, Math.abs(this.amplitude));
        let minHeight = Number.POSITIVE_INFINITY;
        let maxHeight = Number.NEGATIVE_INFINITY;
        const zeroHeight = this.origin.y;
        const zeroEncoded = Math.round(0.5 * 255.0);
        this._surfaceHeightValues.fill(zeroHeight);
        for (let i = 0; i < width * width; i++) {
            const stride = i * 4;
            this._surfaceTextureData[stride] = zeroEncoded;
            this._surfaceTextureData[stride + 1] = zeroEncoded;
            this._surfaceTextureData[stride + 2] = zeroEncoded;
            this._surfaceTextureData[stride + 3] = 255;
        }

        const gridRadius = Math.floor(windowSize * 0.5);
        this.activeChunks.forEach(chunk => {
            const gridX = chunk.chunkX - (this.chunkDebug.centerChunkX - gridRadius);
            const gridZ = chunk.chunkZ - (this.chunkDebug.centerChunkZ - gridRadius);
            const isLastX = gridX === windowSize - 1;
            const isLastZ = gridZ === windowSize - 1;
            this._copyChunkIntoSurfaceTexture(
                chunk,
                gridX,
                gridZ,
                width,
                chunkResolution,
                isLastX,
                isLastZ,
                safeAmplitude,
            );

            for (let iz = 0; iz <= chunk.resolution; iz++) {
                const copyHeight = isLastZ ? chunk.resolution + 1 : chunk.resolution;
                if (iz >= copyHeight) break;
                for (let ix = 0; ix <= chunk.resolution; ix++) {
                    const copyWidth = isLastX ? chunk.resolution + 1 : chunk.resolution;
                    if (ix >= copyWidth) break;
                    const worldHeight = this.origin.y + chunk.heights[iz * (chunk.resolution + 1) + ix];
                    if (worldHeight < minHeight) minHeight = worldHeight;
                    if (worldHeight > maxHeight) maxHeight = worldHeight;
                }
            }
        });

        if (!(this.heightTexture instanceof DataTexture) || this._surfaceTextureResolution !== resolution) {
            if (this.heightTexture instanceof DataTexture) {
                this.heightTexture.dispose();
            }

            const texture = new DataTexture(
                this._surfaceTextureData,
                width,
                width,
                RGBAFormat,
                UnsignedByteType,
            );
            texture.wrapS = ClampToEdgeWrapping;
            texture.wrapT = ClampToEdgeWrapping;
            texture.magFilter = LinearFilter;
            texture.minFilter = LinearFilter;
            texture.flipY = false;
            texture.generateMipmaps = false;
            texture.needsUpdate = true;

            this.heightTexture = texture;
            this._surfaceTextureResolution = resolution;
        } else {
            this.heightTexture.image.data = this._surfaceTextureData;
            this.heightTexture.needsUpdate = true;
        }

        this.heightTextureSize = size;
        this.heightTexturePx = 1 / resolution;
        this._surfaceTextureWidth = width;
        this._surfaceTextureStateKey = stateKey;
        this._getSurfaceTextureOffset(this._surfaceTextureOffset);
        this._debugLogTextureOffsetJump();
        this._debugLogRebuildProbe();
        this.chunkDebug.surfaceMin = Number.isFinite(minHeight) ? minHeight : this.origin.y;
        this.chunkDebug.surfaceMax = Number.isFinite(maxHeight) ? maxHeight : this.origin.y;
        return this.heightTexture;
    }

    getChunkAtField(fieldX: number, fieldZ: number) {
        const chunkX = this.generator.getChunkIndex(fieldX, this.chunkConfig.chunkSize);
        const chunkZ = this.generator.getChunkIndex(fieldZ, this.chunkConfig.chunkSize);
        const chunk = this.activeChunks.get(this.generator.getChunkKey(chunkX, chunkZ)) ?? null;
        if (chunk?.containsWorld(fieldX, fieldZ)) return chunk;
        return null;
    }

    getChunkAtWorld(x: number, z: number) {
        const fieldPos = this._getFieldPosition(x, z);
        return this.getChunkAtField(fieldPos.x, fieldPos.y);
    }

    getCenterChunk() {
        return this.activeChunks.get(
            this.generator.getChunkKey(this.chunkDebug.centerChunkX, this.chunkDebug.centerChunkZ)
        ) ?? null;
    }

    fieldToWorldPosition(fieldX: number, fieldZ: number, y = this.origin.y, out: Vector3 = new Vector3()) {
        const shift = this.getFieldShiftWorld(1, this._tmpFieldShiftWorld);
        return out.set(
            this.origin.x + fieldX + shift.x,
            y,
            this.origin.z + fieldZ + shift.z,
        );
    }

    getHeightTextureCenterField(out: Vector2 = new Vector2()) {
        return out.copy(this._surfaceTextureFieldCenter);
    }

    getHeightTextureCenterWorld(y = this.origin.y, out: Vector3 = new Vector3()) {
        const centerField = this.getHeightTextureCenterField(this._tmpHeightTextureCenterField);
        return this.fieldToWorldPosition(centerField.x, centerField.y, y, out);
    }

    worldToFieldPosition(posWorld: Vector3, out: Vector2 = new Vector2()) {
        return this.worldToFieldXZ(posWorld.x, posWorld.z, out);
    }

    worldToFieldXZ(worldX: number, worldZ: number, out: Vector2 = new Vector2()) {
        const phaseWorld = this._getPhaseWorld(this._worldPhase);
        const localX = worldX - this.origin.x;
        const localZ = worldZ - this.origin.z;
        return out.set(
            localX + phaseWorld.x,
            localZ - phaseWorld.y,
        );
    }

    sampleHeightWorld(posWorld: Vector3) {
        const surfaceHeight = this._sampleHeightFromSurfaceGrid(posWorld);
        if (surfaceHeight != null) return surfaceHeight;
        return this._sampleHeightFromChunksOrFallback(posWorld);
    }

    samplePointWorld(posWorld: Vector3) {
        return new Vector3(posWorld.x, this.sampleHeightWorld(posWorld), posWorld.z);
    }

    sampleSurfaceField(
        posWorld: Vector3,
        profile: FieldProfile,
        out: FieldSample = createFieldSample(),
    ) {
        const boundaryY = this.sampleHeightWorld(posWorld);
        out.phi = posWorld.y - boundaryY;
        out.boundary_point.set(posWorld.x, boundaryY, posWorld.z);
        out.normal.copy(this.sampleNormalWorld(posWorld));
        out.flow_v.set(this.speed.x, 0, this.speed.y);
        out.gravity_v.copy(profile.gravity_v);
        out.block_k = profile.block_k;
        out.soft_depth = profile.soft_depth;
        out.stick_k = profile.stick_k;
        out.drag_k = profile.drag_k;
        out.friction_k = profile.friction_k;
        return out;
    }

    sampleNormalWorld(posWorld: Vector3, eps = 0.5) {
        const safeEps = Math.max(0.0001, eps);
        const h = this.sampleHeightWorld(posWorld);
        const hx = this.sampleHeightWorld(posWorld.clone().add(new Vector3(safeEps, 0, 0)));
        const hz = this.sampleHeightWorld(posWorld.clone().add(new Vector3(0, 0, safeEps)));
        return new Vector3(-(hx - h), safeEps, -(hz - h)).normalize();
    }

    setHeightTextureSource(texture: Texture | null, size: number, px: number) {
        this.heightTexture = texture;
        this.heightTextureSize = size;
        this.heightTexturePx = px;
    }

    queryHeight1xN(points: Vector3[]) {
        if (!points.length) return [];
        return this._queryHeightCpu(points);
    }

    queryPoint1xN(points: Vector3[]) {
        const heights = this.queryHeight1xN(points);
        return points.map((point, index) => new Vector3(point.x, heights[index], point.z));
    }

    queryNormal1xN(points: Vector3[], eps = 0.5) {
        return points.map(point => this.sampleNormalWorld(point, eps));
    }

    sampleHeight(posWorld: Vector3, origin: Vector3 = this.origin): number {
        return heightAtWorld(posWorld, origin, this.getHeightParams()).y;
    }

    samplePoint(posWorld: Vector3, origin: Vector3 = this.origin): Vector3 {
        return heightAtWorld(posWorld, origin, this.getHeightParams());
    }

    sampleNormal(posWorld: Vector3, origin: Vector3 = this.origin, eps = 0.5): Vector3 {
        const p = posWorld.clone();
        const h = this.sampleHeight(p, origin);
        const hx = this.sampleHeight(p.clone().add(new Vector3(eps, 0, 0)), origin);
        const hz = this.sampleHeight(p.clone().add(new Vector3(0, 0, eps)), origin);
        return new Vector3(-(hx - h), 1, -(hz - h)).normalize();
    }

    wrapFieldOffset() {
        const prevX = this.fieldOffset.x;
        const prevY = this.fieldOffset.y;
        const half = this._fieldWrapHalf();
        this.fieldOffset.set(
            this._wrapField(this.fieldOffset.x, half),
            this._wrapField(this.fieldOffset.y, half),
        );
        this.updatePhase();
        this._debugLogFieldOffsetWrap(prevX, prevY, half);
        return this.fieldOffset;
    }

    applyScroll(move: Vector3) {
        this.fieldOffset.x -= move.x;
        this.fieldOffset.y -= move.z;
        this.wrapFieldOffset();
        return this.fieldOffset;
    }

    getFieldShiftWorld(mult = 1, out: Vector3 = new Vector3()): Vector3 {
        const phaseWorld = this._getPhaseWorld(this._worldPhase);

        return out.set(
            (-phaseWorld.x) * mult,
            0,
            (+phaseWorld.y) * mult
        );
    }

    getEnvironmentShiftWorld(mult = 1, out: Vector3 = new Vector3()): Vector3 {
        // For history/trail layers we need real environment motion only:
        // autonomous world flow + scroll from hero movement.
        // Camera target anchoring is a rendering concern and must not advect history maps.
        const phaseX = this.time * this.speed.x - this.fieldOffset.x;
        const phaseY = this.time * this.speed.y + this.fieldOffset.y;

        return out.set(
            (-phaseX) * mult,
            0,
            (+phaseY) * mult
        );
    }

    getWorldPeriod() {
        return this._fieldWrapHalf() * 2;
    }

    bindMaterialUniforms(target: WorldFieldUniformTarget) {
        const uniforms = this._resolveUniforms(target);
        this._bindFieldUniforms(uniforms);
        this._setVector3(uniforms, "uDpos", this.origin);
        this._setTexture(uniforms, "uTexture_height", this.heightTexture);
        this._setNumber(uniforms, "uTexture_size", this.heightTextureSize);
        this._setNumber(uniforms, "uTexture_px", this.heightTexturePx);
        this._setVector2(uniforms, "uTexture_offset", this._getSurfaceTextureOffset(this._surfaceTextureOffset));
    }

    private _resolveUniforms(target: WorldFieldUniformTarget | AnyUniformMap): AnyUniformMap {
        // Явно сужаем тип, чтобы TypeScript не тащил union дальше по коду.
        if ("uniforms" in target) {
            return target.uniforms as AnyUniformMap;
        }
        return target;
    }

    private _bindFieldUniforms(uniforms: AnyUniformMap) {
        // Держим единый набор базовых uniform, чтобы постепенно перевести клиентов на WorldField.
        this.updatePhase();

        this._setNumber(uniforms, "time", this.time);
        this._setNumber(uniforms, "amplitude", this.amplitude);
        this._setNumber(uniforms, "frequency", this.frequency);
        this._setVector2(uniforms, "speed", this.speed);
        this._setVector2(uniforms, "uFieldOffset", this.fieldOffset);
        this._setVector2(uniforms, "uDPosMap_time", this.dPosMapTime);
        this._setVector3(uniforms, "confCamera_target", this.confCameraTarget);
    }

    private _queryHeightCpu(points: Vector3[]) {
        return points.map(point => this.sampleHeightWorld(point));
    }

    private _sampleHeightFromChunksOrFallback(posWorld: Vector3) {
        const chunk = this.getChunkAtWorld(posWorld.x, posWorld.z);
        if (!chunk) return this.sampleHeight(posWorld, this.origin);
        const fieldPos = this._getFieldPosition(posWorld.x, posWorld.z);
        return chunk.sampleHeightWorld(fieldPos.x, fieldPos.y) + this.origin.y;
    }

    private _sampleHeightFromSurfaceGrid(posWorld: Vector3) {
        if (!this._surfaceHeightValues || !this._surfaceTextureWidth || this.heightTextureSize <= 0) return null;

        const fieldPos = this._getFieldPosition(posWorld.x, posWorld.z);
        const half = this.heightTextureSize * 0.5;
        const localX = fieldPos.x - this._surfaceTextureFieldCenter.x;
        const localZ = fieldPos.y - this._surfaceTextureFieldCenter.y;

        if (localX < -half || localX > half || localZ < -half || localZ > half) return null;

        const resolution = Math.max(1, this._surfaceTextureResolution);
        const gridX = ((localX + half) / this.heightTextureSize) * resolution;
        const gridZ = ((localZ + half) / this.heightTextureSize) * resolution;

        const x0 = Math.max(0, Math.min(resolution, Math.floor(gridX)));
        const z0 = Math.max(0, Math.min(resolution, Math.floor(gridZ)));
        const x1 = Math.max(0, Math.min(resolution, x0 + 1));
        const z1 = Math.max(0, Math.min(resolution, z0 + 1));

        const tx = Math.max(0, Math.min(1, gridX - x0));
        const tz = Math.max(0, Math.min(1, gridZ - z0));

        const h00 = this._surfaceHeightValues[z0 * this._surfaceTextureWidth + x0] ?? this.origin.y;
        const h10 = this._surfaceHeightValues[z0 * this._surfaceTextureWidth + x1] ?? h00;
        const h01 = this._surfaceHeightValues[z1 * this._surfaceTextureWidth + x0] ?? h00;
        const h11 = this._surfaceHeightValues[z1 * this._surfaceTextureWidth + x1] ?? h00;

        const hx0 = h00 + (h10 - h00) * tx;
        const hx1 = h01 + (h11 - h01) * tx;
        return hx0 + (hx1 - hx0) * tz;
    }

    private _rebuildChunksIfNeeded(force = false) {
        if (!this.chunkConfig.enabled) {
            this.activeChunks.clear();
            this._syncChunkDebug();
            return;
        }

        const nextKey = this._getChunkBuildStateKey();
        if (!force && this._chunkBuildStateKey === nextKey) return;
        this.rebuildChunkWindow();
    }

    private _getChunkBuildStateKey() {
        const centerField = this._getFieldCenterPosition();
        const centerChunkX = this.generator.getChunkIndex(centerField.x, this.chunkConfig.chunkSize);
        const centerChunkZ = this.generator.getChunkIndex(centerField.y, this.chunkConfig.chunkSize);
        const key = [
            String(this.chunkConfig.ch_size),
            String(this.chunkConfig.chunkSize),
            String(this.chunkConfig.chunkResolution),
            String(centerChunkX),
            String(centerChunkZ),
        ];

        // Параметры генератора земли всегда должны пересобирать активное окно,
        // иначе поверхность и runtime-слой начинают жить на разных данных.
        key.push(
            this.amplitude.toFixed(6),
            this.frequency.toFixed(6),
        );

        return key.join("|");
    }

    private _getChunkDataStateKey() {
        return [
            String(this.chunkConfig.ch_size),
            String(this.chunkConfig.chunkSize),
            String(this.chunkConfig.chunkResolution),
            this.amplitude.toFixed(6),
            this.frequency.toFixed(6),
        ].join("|");
    }

    private _syncChunkDebug() {
        this.chunkDebug.activeChunkCount = this.activeChunks.size;
        this.chunkDebug.windowSize = windowModeToSize(this.chunkConfig.ch_size);
        this.chunkDebug.windowWorldSize = this.chunkDebug.windowSize * this.chunkConfig.chunkSize;
        this.chunkDebug.chunkSize = this.chunkConfig.chunkSize;
        this.chunkDebug.chunkResolution = this.chunkConfig.chunkResolution;
        this.chunkDebug.px = this.chunkConfig.chunkSize / Math.max(1, this.chunkConfig.chunkResolution);
        this.chunkDebug.samplePointCount = Math.max(2, Math.floor(this.chunkConfig.chunkResolution) + 1);
        this.chunkDebug.hasCenterChunk = this.activeChunks.has(this.generator.getChunkKey(this.chunkDebug.centerChunkX, this.chunkDebug.centerChunkZ));
    }

    private _getSurfaceTextureStateKey(size: number, resolution: number) {
        return [
            this._chunkBuildStateKey,
            size.toFixed(4),
            resolution,
        ].join("|");
    }

    private _getFieldPosition(worldX: number, worldZ: number) {
        return this.worldToFieldXZ(worldX, worldZ);
    }

    private _getPhaseWorld(out: Vector2 = new Vector2()) {
        // Runtime-поле должно зависеть только от flow мира и scroll,
        // а не от follow-target камеры.
        out.set(
            this.time * this.speed.x - this.fieldOffset.x,
            this.time * this.speed.y + this.fieldOffset.y
        );
        return out;
    }

    private _getSurfaceTextureOffset(out: Vector2 = new Vector2()) {
        const centerField = this._getFieldCenterPosition();
        out.set(
            centerField.x - this._surfaceTextureFieldCenter.x,
            centerField.y - this._surfaceTextureFieldCenter.y,
        );
        return out;
    }

    private _getFieldCenterPosition() {
        return this._getFieldPosition(this.origin.x, this.origin.z);
    }

    private _debugLogRebuild(
        centerField: Vector2,
        prevCenterChunkX: number,
        prevCenterChunkZ: number,
        prevTextureCenter: Vector2,
    ) {
        if (!this._debugConsoleEnabled) return;

        const centerChanged =
            prevCenterChunkX !== this.chunkDebug.centerChunkX ||
            prevCenterChunkZ !== this.chunkDebug.centerChunkZ;

        if (!centerChanged && this._debugHasTextureCenter) return;

        const payload = {
            time: Number(this.time.toFixed(3)),
            centerFieldX: Number(centerField.x.toFixed(3)),
            centerFieldZ: Number(centerField.y.toFixed(3)),
            prevCenterChunk: `${prevCenterChunkX}:${prevCenterChunkZ}`,
            nextCenterChunk: `${this.chunkDebug.centerChunkX}:${this.chunkDebug.centerChunkZ}`,
            prevTextureCenterX: Number(prevTextureCenter.x.toFixed(3)),
            prevTextureCenterZ: Number(prevTextureCenter.y.toFixed(3)),
            nextTextureCenterX: Number(this._surfaceTextureFieldCenter.x.toFixed(3)),
            nextTextureCenterZ: Number(this._surfaceTextureFieldCenter.y.toFixed(3)),
            chunkSize: Number(this.chunkConfig.chunkSize),
        };

        console.warn("[WorldField][rebuild]", payload);
        this._debugPrevTextureCenter.copy(this._surfaceTextureFieldCenter);
        this._debugHasTextureCenter = true;
    }

    private _debugLogTextureOffsetJump() {
        if (!this._debugConsoleEnabled) return;

        if (!this._debugHasTextureOffset) {
            this._debugPrevTextureOffset.copy(this._surfaceTextureOffset);
            this._debugHasTextureOffset = true;
            return;
        }

        const dx = this._surfaceTextureOffset.x - this._debugPrevTextureOffset.x;
        const dz = this._surfaceTextureOffset.y - this._debugPrevTextureOffset.y;
        const jump = Math.hypot(dx, dz);
        const jumpThreshold = Math.max(0.25, Number(this.chunkConfig.chunkSize) * 0.45);

        if (jump > jumpThreshold) {
            console.warn("[WorldField][texture_offset_jump]", {
                time: Number(this.time.toFixed(3)),
                prevX: Number(this._debugPrevTextureOffset.x.toFixed(3)),
                prevZ: Number(this._debugPrevTextureOffset.y.toFixed(3)),
                nextX: Number(this._surfaceTextureOffset.x.toFixed(3)),
                nextZ: Number(this._surfaceTextureOffset.y.toFixed(3)),
                dx: Number(dx.toFixed(3)),
                dz: Number(dz.toFixed(3)),
                jump: Number(jump.toFixed(3)),
                threshold: Number(jumpThreshold.toFixed(3)),
            });
        }

        this._debugPrevTextureOffset.copy(this._surfaceTextureOffset);
    }

    private _debugLogFieldOffsetWrap(prevX: number, prevY: number, half: number) {
        if (!this._debugConsoleEnabled) return;

        const dx = this.fieldOffset.x - prevX;
        const dy = this.fieldOffset.y - prevY;
        const wrapped = Math.abs(dx) > 0.0001 || Math.abs(dy) > 0.0001;

        if (!wrapped) return;

        console.warn("[WorldField][field_wrap]", {
            time: Number(this.time.toFixed(3)),
            half: Number(half.toFixed(3)),
            prevX: Number(prevX.toFixed(3)),
            prevY: Number(prevY.toFixed(3)),
            nextX: Number(this.fieldOffset.x.toFixed(3)),
            nextY: Number(this.fieldOffset.y.toFixed(3)),
            dx: Number(dx.toFixed(3)),
            dy: Number(dy.toFixed(3)),
        });
    }

    private _debugLogRebuildProbe() {
        if (!this._debugConsoleEnabled || !this._debugPendingRebuildProbe) return;

        const probe = this._debugPendingRebuildProbe;
        const probeWorld = new Vector3(probe.worldX, this.origin.y, probe.worldZ);
        const surfaceGridHeight = this._sampleHeightFromSurfaceGrid(probeWorld);
        const nextChunkHeight = this._sampleHeightFromChunksOrFallback(probeWorld);

        console.warn("[WorldField][rebuild_probe]", {
            time: Number(probe.time.toFixed(3)),
            worldX: Number(probe.worldX.toFixed(3)),
            worldZ: Number(probe.worldZ.toFixed(3)),
            prevChunkHeight: probe.prevChunkHeight == null ? null : Number(probe.prevChunkHeight.toFixed(6)),
            nextChunkHeight: probe.nextChunkHeight == null ? null : Number(probe.nextChunkHeight.toFixed(6)),
            nextChunkHeightNow: Number(nextChunkHeight.toFixed(6)),
            surfaceGridHeight: surfaceGridHeight == null ? null : Number(surfaceGridHeight.toFixed(6)),
            analyticHeight: Number(probe.analyticHeight.toFixed(6)),
            deltaPrevNext: probe.prevChunkHeight == null || probe.nextChunkHeight == null
                ? null
                : Number((probe.nextChunkHeight - probe.prevChunkHeight).toFixed(6)),
            deltaSurfaceChunk: surfaceGridHeight == null
                ? null
                : Number((surfaceGridHeight - nextChunkHeight).toFixed(6)),
            deltaSurfaceAnalytic: surfaceGridHeight == null
                ? null
                : Number((surfaceGridHeight - probe.analyticHeight).toFixed(6)),
            prevTextureCenterX: Number(probe.prevTextureCenterX.toFixed(3)),
            prevTextureCenterZ: Number(probe.prevTextureCenterZ.toFixed(3)),
            nextTextureCenterX: Number(probe.nextTextureCenterX.toFixed(3)),
            nextTextureCenterZ: Number(probe.nextTextureCenterZ.toFixed(3)),
            textureOffsetX: Number(this._surfaceTextureOffset.x.toFixed(3)),
            textureOffsetZ: Number(this._surfaceTextureOffset.y.toFixed(3)),
        });

        this._debugPendingRebuildProbe = null;
    }

    private _sampleHeightFromChunkMap(chunkMap: Map<string, WorldFieldChunk>, worldX: number, worldZ: number) {
        if (chunkMap.size === 0) return null;

        const fieldPos = this._getFieldPosition(worldX, worldZ);
        const chunkX = this.generator.getChunkIndex(fieldPos.x, this.chunkConfig.chunkSize);
        const chunkZ = this.generator.getChunkIndex(fieldPos.y, this.chunkConfig.chunkSize);
        const chunk = chunkMap.get(this.generator.getChunkKey(chunkX, chunkZ)) ?? null;
        if (!chunk) return null;

        return chunk.sampleHeightWorld(fieldPos.x, fieldPos.y) + this.origin.y;
    }

    private _wrapField(v: number, half: number): number {
        const size = half * 2;
        if (size <= 0) return 0;
        return ((((v + half) % size) + size) % size) - half;
    }

    private _fieldWrapHalf(): number {
        // Период шума в домене perlin3d равен 289.
        // В мировых координатах период = 289 / frequency.
        const freq = Math.max(0.00001, Number.isFinite(this.frequency) ? this.frequency : 1);
        return (this.noisePeriod / freq) * 0.5;
    }

    private _setNumber(uniforms: AnyUniformMap, key: string, value: number) {
        if (!uniforms[key]) return;
        uniforms[key].value = value;
    }

    private _setVector2(uniforms: AnyUniformMap, key: string, value: Vector2) {
        if (!uniforms[key]) return;
        if (uniforms[key].value?.copy) {
            uniforms[key].value.copy(value);
            return;
        }
        uniforms[key].value = value.clone();
    }

    private _setVector3(uniforms: AnyUniformMap, key: string, value: Vector3) {
        if (!uniforms[key]) return;
        if (uniforms[key].value?.copy) {
            uniforms[key].value.copy(value);
            return;
        }
        uniforms[key].value = value.clone();
    }

    private _setTexture(uniforms: AnyUniformMap, key: string, value: Texture | null) {
        if (!uniforms[key]) return;
        uniforms[key].value = value;
    }

    private _copyChunkIntoSurfaceTexture(
        chunk: WorldFieldChunk,
        gridX: number,
        gridZ: number,
        textureWidth: number,
        chunkResolution: number,
        copyLastColumn: boolean,
        copyLastRow: boolean,
        safeAmplitude: number,
    ) {
        const dstStartX = gridX * chunkResolution;
        const dstStartZ = gridZ * chunkResolution;
        const copyWidth = copyLastColumn ? chunk.resolution + 1 : chunk.resolution;
        const copyHeight = copyLastRow ? chunk.resolution + 1 : chunk.resolution;

        for (let iz = 0; iz < copyHeight; iz++) {
            for (let ix = 0; ix < copyWidth; ix++) {
                const srcIndex = iz * (chunk.resolution + 1) + ix;
                const dstIndex = (dstStartZ + iz) * textureWidth + (dstStartX + ix);
                const worldHeight = this.origin.y + chunk.heights[srcIndex];
                const localHeight = worldHeight - this.origin.y;
                const encoded = Math.max(0, Math.min(1, localHeight / (safeAmplitude * 2.0) + 0.5));
                const packed = Math.round(encoded * 255.0);
                const stride = dstIndex * 4;

                this._surfaceHeightValues![dstIndex] = worldHeight;
                this._surfaceTextureData![stride] = packed;
                this._surfaceTextureData![stride + 1] = packed;
                this._surfaceTextureData![stride + 2] = packed;
                this._surfaceTextureData![stride + 3] = 255;
            }
        }
    }

    saveWorldChunkConfig() {
        this.chunkConfig.ch_size = normalizeChSize(this.chunkConfig.ch_size, world_chunk_config.ch_size);
        world_chunk_config = options.Set("-world_chunk_config", this.chunkConfig);
        return world_chunk_config;
    }

    dispose() {
        if (this.heightTexture instanceof DataTexture) {
            this.heightTexture.dispose();
        }
        this.heightTexture = null;
        this.heightTextureSize = 0;
        this.heightTexturePx = 0;
        this._surfaceTextureData = null;
        this._surfaceHeightValues = null;
        this._surfaceTextureResolution = 0;
        this._surfaceTextureWidth = 0;
        this._surfaceTextureStateKey = "";
        this._chunkBuildStateKey = "";
        this._chunkDataStateKey = "";
        this.activeChunks.clear();
    }

}
