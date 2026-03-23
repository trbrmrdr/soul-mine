import { Vector2, Vector3, WebGLRenderer } from "three";
import { HeightParams, heightAtWorld } from "../MorphMesh/heightField";
import { AnyUniformMap, WorldFieldState, WorldFieldSyncInput, WorldFieldUniformTarget } from "./WorldFieldTypes";
import { WorldFieldQueryPass } from "./WorldFieldQueryPass";

export class WorldField {
    readonly noisePeriod = 289;
    readonly queryPass = new WorldFieldQueryPass();

    origin = new Vector3();
    fieldOffset = new Vector2();
    speed = new Vector2();
    confCameraTarget = new Vector3();
    dPosMapTime = new Vector2();

    time = 0;
    amplitude = 0;
    frequency = 1;
    queryMode: "gpu" | "cpu" = "cpu";
    // queryMode: "gpu" | "cpu" = "gpu";
    private _gpuQueryWarned = false;
    private _framePointQueries: {
        points: Vector3[];
        origin: Vector3;
        results: Vector3[] | null;
    }[] = [];

    constructor(input: Partial<WorldFieldSyncInput> | null = null) {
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

        if (this.queryMode !== "gpu" || !renderer) {
            return this._queryHeightCpu(points, origin);
        }

        try {
            this.bindMaterialUniforms(this.queryPass.material);
            return this.queryPass.queryHeight1xN(
                renderer,
                points,
                origin,
                Math.max(Math.abs(this.amplitude) * 2.2, 0.0001),
            );
        } catch (error) {
            if (!this._gpuQueryWarned) {
                this._gpuQueryWarned = true;
                console.warn("WorldField GPU query fallback to CPU", error);
            }
            return this._queryHeightCpu(points, origin);
        }
    }

    queryPoint1xN(points: Vector3[], renderer: WebGLRenderer | null = null, origin: Vector3 = this.origin) {
        const heights = this.queryHeight1xN(points, renderer, origin);
        return points.map((point, index) => new Vector3(point.x, heights[index], point.z));
    }

    queryNormal1xN(points: Vector3[], origin: Vector3 = this.origin, eps = 0.5) {
        return points.map(point => this.sampleNormal(point, origin, eps));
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

    bindMaterialUniforms(target: WorldFieldUniformTarget) {
        const uniforms = this._resolveUniforms(target);
        this._bindFieldUniforms(uniforms);
        this._setVector3(uniforms, "uDpos", this.origin);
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
        return points.map(point => this.sampleHeight(point, origin));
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
}
