import { ClampToEdgeWrapping, DataTexture, LinearFilter, RGBAFormat, Texture, UnsignedByteType, Vector2, Vector3, WebGLRenderer } from "three";
import { FolderApi } from "tweakpane";
import options from "../../options";
import { conf_many, saveWorldChunkConfig, world_chunk_config } from "../../config";
import { HeightParams, heightAtWorld } from "../MorphMesh/heightField";
import { WorldFieldChunk } from "./WorldFieldChunk";
import { WorldFieldGenerator } from "./WorldFieldGenerator";
import { AnyUniformMap, WorldFieldState, WorldChunkConfig, WorldFieldSyncInput, WorldFieldUniformTarget } from "./WorldFieldTypes";

export class WorldField {
    readonly noisePeriod = 289;
    static guiFolder: FolderApi | null = null;
    readonly chunkConfig: WorldChunkConfig

    origin = new Vector3();
    fieldOffset = new Vector2();
    speed = new Vector2();
    confCameraTarget = new Vector3();
    dPosMapTime = new Vector2();
    heightTexture: Texture | null = null;
    heightTextureSize = 0;
    heightTexturePx = 0;
    private _surfaceTextureData: Uint8Array | null = null;
    private _surfaceTextureResolution = 0;
    private _surfaceTextureStateKey = "";
    private _surfaceTextureSample = new Vector3();

    time = 0;
    amplitude = 0;
    frequency = 1;
    readonly generator = new WorldFieldGenerator();
    readonly activeChunks = new Map<string, WorldFieldChunk>();
    chunkDebug = {
        activeChunkCount: 0,
        windowSize: 1,
        centerChunkX: 0,
        centerChunkZ: 0,
        centerFieldX: 0,
        centerFieldZ: 0,
        chunkSize: 0,
        chunkResolution: 0,
        px: 0,
        hasCenterChunk: false,
    }
    private _chunkBuildStateKey = "";
    private _framePointQueries: {
        points: Vector3[];
        origin: Vector3;
        results: Vector3[] | null;
    }[] = [];

    constructor(input: Partial<WorldFieldSyncInput> | null = null) {
        this.chunkConfig = world_chunk_config;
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
        out.set(
            this.time * this.speed.x + this.confCameraTarget.x - this.fieldOffset.x * this.frequency,
            this.time * this.speed.y + this.confCameraTarget.z + this.fieldOffset.y * this.frequency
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

        const saveAndRebuild = () => {
            saveWorldChunkConfig();
            this.rebuildChunkWindow();
        };

        folder.addInput(this.chunkConfig, "enabled", { label: "enable" }).on("change", saveAndRebuild);
        folder.addInput(this.chunkConfig, "windowMode", {
            label: "window",
            options: {
                "1x1": "1x1",
                "3x3": "3x3",
                "5x5": "5x5",
            },
        }).on("change", saveAndRebuild);
        folder.addInput(this.chunkConfig, "chunkSize", { label: "chunk size", min: 5, max: 1000, step: 1 }).on("change", saveAndRebuild);
        folder.addInput(this.chunkConfig, "chunkResolution", { label: "chunk res", min: 8, max: 512, step: 1 }).on("change", saveAndRebuild);
        folder.addInput(this.chunkConfig, "autoRebuild", { label: "auto" }).on("change", () => {
            saveWorldChunkConfig();
            this._rebuildChunksIfNeeded(true);
        });
        folder.addInput(this.chunkConfig, "debugShowGrid", { label: "show grid" }).on("change", () => { saveWorldChunkConfig(); });
        folder.addInput(this.chunkConfig, "debugShowCenterChunk", { label: "show center" }).on("change", () => { saveWorldChunkConfig(); });
        folder.addInput(this.chunkConfig, "debugShowLocalBounds", { label: "show local" }).on("change", () => { saveWorldChunkConfig(); });
        folder.addButton({ title: "rebuild chunks" }).on("click", () => {
            this.rebuildChunkWindow();
        });

        folder.addMonitor(this.chunkDebug, "activeChunkCount", { label: "active", readonly: true });
        folder.addMonitor(this.chunkDebug, "windowSize", { label: "window n", readonly: true });
        folder.addMonitor(this.chunkDebug, "centerChunkX", { label: "center x", readonly: true });
        folder.addMonitor(this.chunkDebug, "centerChunkZ", { label: "center z", readonly: true });
        folder.addMonitor(this.chunkDebug, "centerFieldX", { label: "field x", readonly: true, format: (v: number) => v.toFixed(4) });
        folder.addMonitor(this.chunkDebug, "centerFieldZ", { label: "field z", readonly: true, format: (v: number) => v.toFixed(4) });
        folder.addMonitor(this.chunkDebug, "chunkSize", { label: "size", readonly: true });
        folder.addMonitor(this.chunkDebug, "chunkResolution", { label: "res", readonly: true });
        folder.addMonitor(this.chunkDebug, "px", { label: "px", readonly: true, format: (v: number) => v.toFixed(4) });
        folder.addMonitor(this.chunkDebug, "hasCenterChunk", { label: "has center", readonly: true });

        this._syncChunkDebug();
        return folder;
    }

    rebuildChunkWindow(centerWorld: Vector3 = this.origin) {
        this.activeChunks.clear();

        if (!this.chunkConfig.enabled) {
            this._syncChunkDebug();
            return this.activeChunks;
        }

        const centerField = this._getFieldCenterPosition();
        const windowData = this.generator.buildWindow(
            centerField,
            this.amplitude,
            this.frequency,
            this.chunkConfig,
        );

        windowData.chunks.forEach(chunk => {
            this.activeChunks.set(chunk.key, chunk);
        });

        this.chunkDebug.centerChunkX = windowData.centerChunkX;
        this.chunkDebug.centerChunkZ = windowData.centerChunkZ;
        this.chunkDebug.centerFieldX = centerField.x;
        this.chunkDebug.centerFieldZ = centerField.y;
        this._chunkBuildStateKey = this._getChunkBuildStateKey();
        this._syncChunkDebug();
        return this.activeChunks;
    }

    updateSurfaceTexture(surfaceSize = conf_many.width_plane) {
        const resolution = Math.max(8, Math.floor(this.chunkConfig.chunkResolution));
        const size = Math.max(1, Number(surfaceSize) || 1);
        const stateKey = this._getSurfaceTextureStateKey(size, resolution);

        if (this._surfaceTextureStateKey === stateKey && this.heightTexture) {
            return this.heightTexture;
        }

        const width = resolution + 1;
        const dataLength = width * width * 4;
        if (!this._surfaceTextureData || this._surfaceTextureData.length !== dataLength) {
            this._surfaceTextureData = new Uint8Array(dataLength);
        }

        const px = size / resolution;
        const half = size * 0.5;
        const safeAmplitude = Math.max(0.00001, Math.abs(this.amplitude));
        const sampleWorld = this._surfaceTextureSample;

        for (let iz = 0; iz <= resolution; iz++) {
            const localZ = -half + iz * px;
            for (let ix = 0; ix <= resolution; ix++) {
                const localX = -half + ix * px;
                sampleWorld.set(
                    this.origin.x + localX,
                    this.origin.y,
                    this.origin.z + localZ,
                );
                const height = this.sampleHeightWorld(sampleWorld) - this.origin.y;
                const encoded = Math.max(0, Math.min(1, height / (safeAmplitude * 2.0) + 0.5));
                const stride = (iz * width + ix) * 4;
                this._surfaceTextureData[stride] = 0;
                this._surfaceTextureData[stride + 1] = 0;
                this._surfaceTextureData[stride + 2] = Math.round(encoded * 255);
                this._surfaceTextureData[stride + 3] = 255;
            }
        }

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
        this._surfaceTextureStateKey = stateKey;
        return this.heightTexture;
    }

    getChunkAtWorld(x: number, z: number) {
        const fieldPos = this._getFieldPosition(x, z);
        for (const chunk of this.activeChunks.values()) {
            if (chunk.containsWorld(fieldPos.x, fieldPos.y)) return chunk;
        }
        return null;
    }

    getCenterChunk() {
        return this.activeChunks.get(
            this.generator.getChunkKey(this.chunkDebug.centerChunkX, this.chunkDebug.centerChunkZ)
        ) ?? null;
    }

    fieldToWorldPosition(fieldX: number, fieldZ: number, y = this.origin.y) {
        const shift = this.getFieldShiftWorld();
        return new Vector3(
            this.origin.x + fieldX + shift.x,
            y,
            this.origin.z + fieldZ + shift.z,
        );
    }

    sampleHeightWorld(posWorld: Vector3) {
        const chunk = this.getChunkAtWorld(posWorld.x, posWorld.z);
        if (!chunk) return this.sampleHeight(posWorld, this.origin);
        const fieldPos = this._getFieldPosition(posWorld.x, posWorld.z);
        return chunk.sampleHeightWorld(fieldPos.x, fieldPos.y) + this.origin.y;
    }

    samplePointWorld(posWorld: Vector3) {
        return new Vector3(posWorld.x, this.sampleHeightWorld(posWorld), posWorld.z);
    }

    sampleNormalWorld(posWorld: Vector3, eps = 0.5) {
        const chunk = this.getChunkAtWorld(posWorld.x, posWorld.z);
        if (!chunk) return this.sampleNormal(posWorld, this.origin, eps);
        const fieldPos = this._getFieldPosition(posWorld.x, posWorld.z);
        return chunk.sampleNormalWorld(fieldPos.x, fieldPos.y, eps);
    }

    setHeightTextureSource(texture: Texture | null, size: number, px: number) {
        this.heightTexture = texture;
        this.heightTextureSize = size;
        this.heightTexturePx = px;
    }

    beginFramePointQueries() {
        this._framePointQueries.length = 0;
    }

    pushFramePointQuery(points: Vector3[], origin: Vector3 = this.origin) {
        const id = this._framePointQueries.length;
        this._framePointQueries.push({
            points: points.map(point => point.clone()),
            origin: origin.clone(),
            results: null,
        });
        return id;
    }

    resolveFramePointQueries(renderer: WebGLRenderer | null = null) {
        for (const query of this._framePointQueries) {
            query.results = this.queryPoint1xN(query.points, renderer, query.origin);
        }
    }

    getResolvedFramePointQuery(id: number) {
        if (id < 0 || id >= this._framePointQueries.length) return null;
        return this._framePointQueries[id].results;
    }

    queryHeight1xN(points: Vector3[], renderer: WebGLRenderer | null = null, origin: Vector3 = this.origin) {
        if (!points.length) return [];
        return this._queryHeightCpu(points, origin);
    }

    queryPoint1xN(points: Vector3[], renderer: WebGLRenderer | null = null, origin: Vector3 = this.origin) {
        const heights = this.queryHeight1xN(points, renderer, origin);
        return points.map((point, index) => new Vector3(point.x, heights[index], point.z));
    }

    queryNormal1xN(points: Vector3[], origin: Vector3 = this.origin, eps = 0.5) {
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
        const half = this._fieldWrapHalf();
        this.fieldOffset.set(
            this._wrapField(this.fieldOffset.x, half),
            this._wrapField(this.fieldOffset.y, half),
        );
        this.updatePhase();
        return this.fieldOffset;
    }

    applyScroll(move: Vector3) {
        this.fieldOffset.x -= move.x;
        this.fieldOffset.y -= move.z;
        this.wrapFieldOffset();
        return this.fieldOffset;
    }

    getFieldShiftWorld(mult = 1): Vector3 {
        const freq = Math.max(0.00001, Number.isFinite(this.frequency) ? this.frequency : 1);
        this.updatePhase();

        return new Vector3(
            (-this.dPosMapTime.x / freq) * mult,
            0,
            (+this.dPosMapTime.y / freq) * mult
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

    private _queryHeightCpu(points: Vector3[], origin: Vector3) {
        return points.map(point => this.sampleHeightWorld(point));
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
            String(this.chunkConfig.enabled ? 1 : 0),
            String(this.chunkConfig.windowMode),
            String(this.chunkConfig.chunkSize),
            String(this.chunkConfig.chunkResolution),
            String(centerChunkX),
            String(centerChunkZ),
        ];

        // Если autoRebuild выключен, изменения параметров поверхности не триггерят пересборку чанков.
        // При этом переход героя/мира через границу чанка всё равно должен перестраивать окно автоматически.
        if (this.chunkConfig.autoRebuild) {
            key.push(
                this.amplitude.toFixed(6),
                this.frequency.toFixed(6),
            );
        }

        return key.join("|");
    }

    private _syncChunkDebug() {
        this.chunkDebug.activeChunkCount = this.activeChunks.size;
        this.chunkDebug.windowSize = this.generator.getWindowSize(this.chunkConfig.windowMode);
        this.chunkDebug.chunkSize = this.chunkConfig.chunkSize;
        this.chunkDebug.chunkResolution = this.chunkConfig.chunkResolution;
        this.chunkDebug.px = this.chunkConfig.chunkSize / Math.max(1, this.chunkConfig.chunkResolution);
        this.chunkDebug.hasCenterChunk = this.activeChunks.has(this.generator.getChunkKey(this.chunkDebug.centerChunkX, this.chunkDebug.centerChunkZ));
    }

    private _getSurfaceTextureStateKey(size: number, resolution: number) {
        const centerField = this._getFieldCenterPosition();
        return [
            this._chunkBuildStateKey,
            size.toFixed(4),
            resolution,
            centerField.x.toFixed(4),
            centerField.y.toFixed(4),
            this.amplitude.toFixed(6),
        ].join("|");
    }

    private _getFieldPosition(worldX: number, worldZ: number) {
        this.updatePhase();
        const freq = Math.max(0.00001, Number.isFinite(this.frequency) ? this.frequency : 1);
        const localX = worldX - this.origin.x;
        const localZ = worldZ - this.origin.z;
        return new Vector2(
            localX + this.dPosMapTime.x / freq,
            localZ - this.dPosMapTime.y / freq,
        );
    }

    private _getFieldCenterPosition() {
        return this._getFieldPosition(this.origin.x, this.origin.z);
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
}
