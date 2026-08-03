import { Camera, Group, Quaternion, Vector3 } from "three";

import { BASE_DEBUG_COLORS } from "../BaseDebugColors";
import { CURVE_PRESETS, evalCurve } from "@soulmine/tp-menu/tweakpane/MotionCurve";
import type { Curve4 } from "@soulmine/tp-menu/tweakpane/MotionCurve";
import {
    DebugArcGauge,
    DebugBarGauge,
    DebugBoundsWire,
    DebugFillArrow,
    DebugPathLine,
    DebugPointMark,
    DebugSectorGauge,
} from "./DebugDrawGizmos";
import {
    clampDebug01,
    normalizeToDebugRange,
} from "./DebugGizmoContracts";
import type {
    DebugAngleDatum,
    DebugBoundsDatum,
    DebugCountDatum,
    DebugGizmoDatum,
    DebugGizmoMeta,
    DebugGizmoOwnerSnapshot,
    DebugGizmoRange,
    DebugGizmoSetMeta,
    DebugIntervalDatum,
    DebugPathDatum,
    DebugPhaseDatum,
    DebugPointDatum,
    DebugScalarDatum,
    DebugVectorDatum,
} from "./DebugGizmoContracts";
import {
    createDebugGizmoCameraBasis,
    resolveDebugGizmoAnchor,
    resolveDebugGizmoDirection,
    resolveDebugGizmoPosition,
    resolveDebugGizmoQuaternion,
    syncDebugGizmoCameraBasis,
} from "./DebugGizmoSpaceMath";
import { computeDebugScreenScale } from "./DebugScreenScale";

// Общий pooled renderer Debug Gizmo Contract.
// Владелец регистрирует статический DebugGizmoSetMeta один раз и публикует
// read-only снапшоты кадра; stage держит пул примитивов по стабильным key,
// ничего не аллоцирует на кадр и не читает config/runtime владельцев сам.
// Инварианты (DEBUG_GIZMO_RULES.ru.md): выключенный канал/отсутствующий снапшот
// не обновляются; MAP_2D не рисуется stage-ом; curve применяется ровно один раз.

/** Маска независимых каналов владельца (мост к debug-config и DebugLegendItem.channel). */
export type DebugGizmoChannelSource = {
    isEnabled(channelKey: string): boolean;
};

export type DebugGizmoStageFrame = {
    /** Снапшоты владельцев с включённым D; отсутствие владельца = его gizmo скрыты без update. */
    snapshots: readonly DebugGizmoOwnerSnapshot[];
    /** Активная камера передаётся снаружи; stage не выбирает камеру сам. */
    camera: Camera;
    /** Общий стилевой множитель толщины (Base → DebugDraw line_w); default 1. */
    lineScale?: number;
    /**
     * Масштаб отображения векторов (Base → DebugDraw vec_scale); default 1.
     * Снапшоты несут физические значения — визуальный масштаб применяет только stage.
     */
    vectorScale?: number;
    /** false подавляет осевое X/Y/Z-разложение, объявленное в meta.axisDecomposition. */
    axisDecomposition?: boolean;
};

export type DebugGizmoStageOptions = {
    /** Цвета компонентных стрелок X/Y/Z-разложения (общие оси debug). */
    axisColors?: { x: string; y: string; z: string };
};

// Стиль stage: размеры шкал/дуг — стиль renderer-а, а не данные датумов.
const ARROW_RADIUS = 0.0018;
const ARROW_BASE_THICKNESS = 1.6;
const AXIS_COMPONENT_RADIUS_K = 0.62;
const AXIS_COMPONENT_EPSILON = 0.000001;
const GAUGE_HEIGHT = 0.3;
const GAUGE_WIDTH = 0.026;
const GAUGE_GAP = 0.024;
const GAUGE_SIDE_OFFSET = 0.4;
const SECTOR_RADIUS = 0.5;
const ARC_RADIUS = 0.55;
const POINT_SIZE = 0.02;
const GAUGE_MAX_TICKS = 6;
// Цвета осей — общие world-axis токены Base; локальные HEX запрещены.
const DEFAULT_AXIS_COLORS = {
    x: BASE_DEBUG_COLORS.worldAxisX,
    y: BASE_DEBUG_COLORS.worldAxisY,
    z: BASE_DEBUG_COLORS.worldAxisZ,
};

type StageEntry = {
    readonly key: string;
    readonly meta: DebugGizmoMeta;
    /** Кривая meta.curve, разрешённая один раз при регистрации. */
    readonly curve4: Curve4 | null;
    /**
     * Датум объявлен ради ledger/легенды, но пообъектным пулом не рисуется:
     * MAP_2D рисует Debug Map Dock, cost="dense" — специализированный backend.
     */
    readonly skip: boolean;
    arrow: DebugFillArrow | null;
    axisArrows: DebugFillArrow[] | null;
    bar: DebugBarGauge | null;
    sector: DebugSectorGauge | null;
    arc: DebugArcGauge | null;
    point: DebugPointMark | null;
    bounds: DebugBoundsWire | null;
    path: DebugPathLine | null;
    /** Переиспользуемый буфер нормализованных тиков кадра. */
    readonly ticksScratch: number[];
};

type StageOwner = {
    readonly ownerId: string;
    readonly channels: DebugGizmoChannelSource | null;
    readonly entriesByKey: Map<string, StageEntry>;
    readonly entriesList: StageEntry[];
};

export class DebugGizmoStage extends Group {
    private readonly _owners = new Map<string, StageOwner>();
    private readonly _ownersList: StageOwner[] = [];
    private readonly _axisColors: { x: string; y: string; z: string };

    private readonly _cameraBasis = createDebugGizmoCameraBasis();
    private readonly _stackLayout = { sideOffset: 0, step: 0, verticalOffset: 0 };
    private readonly _anchorPos = new Vector3();
    private readonly _pos = new Vector3();
    private readonly _dir = new Vector3();
    private readonly _component = new Vector3();
    private readonly _extents = new Vector3();
    private readonly _right = new Vector3();
    private readonly _upVec = new Vector3();
    private readonly _axisX = new Vector3();
    private readonly _axisY = new Vector3();
    private readonly _axisZ = new Vector3();
    private readonly _quat = new Quaternion();
    private readonly _planeQuat = new Quaternion();

    // Контекст текущего кадра (без длинных сигнатур и без объектов на кадр).
    private _snapshot: DebugGizmoOwnerSnapshot | null = null;
    private _frameCamera: Camera | null = null;
    private _thicknessScale = 1;
    private _gaugeScale = 1;
    private _lineScale = 1;
    private _vectorScale = 1;
    private _axisDecomposition = true;
    /** true = в пуле могут быть видимые примитивы; переход active → empty скрывает их один раз. */
    private _poolVisible = false;

    constructor(options?: DebugGizmoStageOptions) {
        super();
        this.name = "DebugGizmoStage";
        this.visible = false;
        this._axisColors = options?.axisColors ?? DEFAULT_AXIS_COLORS;
    }

    /** Регистрирует статический набор владельца; повторная регистрация ownerId заменяет прежнюю. */
    registerSet(setMeta: DebugGizmoSetMeta, channels?: DebugGizmoChannelSource) {
        if (this._owners.has(setMeta.ownerId)) this.unregisterSet(setMeta.ownerId);
        const owner: StageOwner = {
            ownerId: setMeta.ownerId,
            channels: channels ?? null,
            entriesByKey: new Map(),
            entriesList: [],
        };
        for (let i = 0; i < setMeta.items.length; i++) {
            const meta = setMeta.items[i];
            const entry: StageEntry = {
                key: meta.key,
                meta,
                curve4: resolveDebugGizmoCurve4(meta),
                skip: meta.space === "MAP_2D" || meta.cost === "dense",
                arrow: null,
                axisArrows: null,
                bar: null,
                sector: null,
                arc: null,
                point: null,
                bounds: null,
                path: null,
                ticksScratch: [],
            };
            owner.entriesByKey.set(meta.key, entry);
            owner.entriesList.push(entry);
        }
        this._owners.set(setMeta.ownerId, owner);
        this._ownersList.push(owner);
    }

    unregisterSet(ownerId: string) {
        const owner = this._owners.get(ownerId);
        if (!owner) return;
        for (let i = 0; i < owner.entriesList.length; i++) {
            this._disposeEntry(owner.entriesList[i]);
        }
        this._owners.delete(ownerId);
        const index = this._ownersList.indexOf(owner);
        if (index >= 0) this._ownersList.splice(index, 1);
    }

    /**
     * Один вызов за кадр. Владелец с выключенным D просто не публикует снапшот —
     * его примитивы скрываются без какой-либо работы; выключенный канал
     * пропускает update своего датума целиком. Пустой кадр (все D Off) не
     * обходит пул: скрытие выполняется один раз на переходе active → empty.
     */
    update(frame: DebugGizmoStageFrame) {
        const snapshots = frame.snapshots;
        if (snapshots.length === 0 || this._ownersList.length === 0) {
            if (this._poolVisible) {
                this._hideAllEntries();
                this._poolVisible = false;
            }
            this.visible = false;
            return;
        }

        this._hideAllEntries();
        syncDebugGizmoCameraBasis(frame.camera.matrixWorld, this._cameraBasis);
        this._frameCamera = frame.camera;
        this._lineScale = frame.lineScale ?? 1;
        this._vectorScale = frame.vectorScale ?? 1;
        this._axisDecomposition = frame.axisDecomposition !== false;

        let anyVisible = false;
        for (let s = 0; s < snapshots.length; s++) {
            const snapshot = snapshots[s];
            const owner = this._owners.get(snapshot.ownerId);
            if (!owner) continue;

            this._snapshot = snapshot;
            this._syncReadabilityScales(snapshot);

            const data = snapshot.data;
            for (let i = 0; i < data.length; i++) {
                const item = data[i];
                if (!item.visible) continue;
                const entry = owner.entriesByKey.get(item.key);
                if (!entry || entry.skip) continue;
                const channelKey = entry.meta.channelKey;
                if (channelKey && owner.channels && !owner.channels.isEnabled(channelKey)) continue;
                if (item.datum.kind !== entry.meta.kind) continue;
                if (this._updateEntry(entry, item.datum)) anyVisible = true;
            }
        }
        this._snapshot = null;
        this._frameCamera = null;
        this._poolVisible = anyVisible;
        this.visible = anyVisible;
    }

    hide() {
        this.visible = false;
    }

    dispose() {
        for (let o = 0; o < this._ownersList.length; o++) {
            const entries = this._ownersList[o].entriesList;
            for (let i = 0; i < entries.length; i++) this._disposeEntry(entries[i]);
        }
        this._owners.clear();
        this._ownersList.length = 0;
        this.removeFromParent();
    }

    // ------------------------------------------------------------------
    // Кадровый контекст
    // ------------------------------------------------------------------

    /** Экранная читаемость: толщина стрелок и размер шкал растут с дистанцией камеры. */
    private _syncReadabilityScales(snapshot: DebugGizmoOwnerSnapshot) {
        const camera = this._cameraBasis.position;
        const dx = camera.x - snapshot.origin.x;
        const dy = camera.y - snapshot.origin.y;
        const dz = camera.z - snapshot.origin.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const screenScale = this._frameCamera
            ? computeDebugScreenScale(this._frameCamera, distance)
            : 1;
        this._thicknessScale = ARROW_BASE_THICKNESS * screenScale;
        this._gaugeScale = screenScale;
    }

    private _updateEntry(entry: StageEntry, datum: DebugGizmoDatum): boolean {
        switch (datum.kind) {
            case "vector": return this._updateVector(entry, datum);
            case "phase": return this._updatePhase(entry, datum);
            case "scalar": return this._updateScalar(entry, datum);
            case "angle": return this._updateAngle(entry, datum);
            case "interval": return this._updateInterval(entry, datum);
            case "point": return this._updatePoint(entry, datum);
            case "bounds": return this._updateBounds(entry, datum);
            case "count": return this._updateCount(entry, datum);
            case "path": return this._updatePath(entry, datum);
            default: return false;
        }
    }

    // ------------------------------------------------------------------
    // vector → стрелка (+ optional X/Y/Z decomposition)
    // ------------------------------------------------------------------

    private _updateVector(entry: StageEntry, datum: DebugVectorDatum): boolean {
        const snapshot = this._snapshot!;
        const meta = entry.meta;
        const origin = datum.origin
            ? resolveDebugGizmoPosition(meta.space, snapshot, this._cameraBasis, datum.origin, this._anchorPos)
            : this._resolveEntryAnchor(entry, 0);
        if (!origin) return false;
        if (!resolveDebugGizmoDirection(meta.space, snapshot, this._cameraBasis, datum.value, this._dir)) return false;
        // Снапшот несёт физический вектор; vec_scale — только отображение.
        if (this._vectorScale !== 1) this._dir.multiplyScalar(this._vectorScale);

        const fill = this._resolveEased(entry, datum.progress ?? 1, undefined);
        const radius = ARROW_RADIUS * (meta.emphasis ?? 1) * this._lineScale * this._thicknessScale;

        let arrow = entry.arrow;
        if (!arrow) {
            arrow = entry.arrow = new DebugFillArrow(resolveColor(meta));
            this.add(arrow);
        }
        arrow.setColor(resolveColor(meta));
        arrow.set(this._anchorPos, this._dir, radius, fill);

        let anyVisible = arrow.visible;
        if (meta.axisDecomposition && this._axisDecomposition) {
            anyVisible = this._updateAxisDecomposition(entry, fill, radius) || anyVisible;
        }
        return anyVisible;
    }

    /** Компонентные стрелки в осях объявленного базиса цветами осей X/Y/Z. */
    private _updateAxisDecomposition(entry: StageEntry, fill: number, radius: number): boolean {
        const snapshot = this._snapshot!;
        const frameSpace = entry.meta.axisDecomposition === "owner_local"
            ? "OWNER_LOCAL"
            : entry.meta.axisDecomposition === "owner_yaw" ? "OWNER_YAW" : "WORLD";
        if (!resolveDebugGizmoQuaternion(frameSpace, snapshot, this._cameraBasis, this._quat)) return false;
        this._axisX.set(1, 0, 0).applyQuaternion(this._quat);
        this._axisY.set(0, 1, 0).applyQuaternion(this._quat);
        this._axisZ.set(0, 0, 1).applyQuaternion(this._quat);

        let arrows = entry.axisArrows;
        if (!arrows) {
            arrows = entry.axisArrows = [
                new DebugFillArrow(this._axisColors.x),
                new DebugFillArrow(this._axisColors.y),
                new DebugFillArrow(this._axisColors.z),
            ];
            this.add(arrows[0], arrows[1], arrows[2]);
        }

        const componentRadius = radius * AXIS_COMPONENT_RADIUS_K;
        let anyVisible = false;
        anyVisible = this._setAxisComponent(arrows[0], this._axisX, fill, componentRadius) || anyVisible;
        anyVisible = this._setAxisComponent(arrows[1], this._axisY, fill, componentRadius) || anyVisible;
        anyVisible = this._setAxisComponent(arrows[2], this._axisZ, fill, componentRadius) || anyVisible;
        return anyVisible;
    }

    private _setAxisComponent(arrow: DebugFillArrow, axis: Vector3, fill: number, radius: number): boolean {
        const component = this._dir.dot(axis);
        if (Math.abs(component) <= AXIS_COMPONENT_EPSILON) {
            arrow.visible = false;
            return false;
        }
        this._component.copy(axis).multiplyScalar(component);
        arrow.set(this._anchorPos, this._component, radius, fill);
        return arrow.visible;
    }

    // ------------------------------------------------------------------
    // phase / scalar / interval / count → шкалы
    // ------------------------------------------------------------------

    private _updatePhase(entry: StageEntry, datum: DebugPhaseDatum): boolean {
        const ticks = entry.ticksScratch;
        ticks.length = 0;
        const metaTicks = entry.meta.ticks;
        if (metaTicks && datum.duration != null && datum.duration > 0) {
            for (let i = 0; i < metaTicks.length; i++) {
                ticks.push(clampDebug01(metaTicks[i].value / datum.duration));
            }
        }
        const fill = this._resolveEased(entry, datum.progress, datum.eased);
        return this._drawBar(entry, fill, datum.progress, ticks, datum.active);
    }

    private _updateScalar(entry: StageEntry, datum: DebugScalarDatum): boolean {
        const range = datum.range ?? entry.meta.range;
        if (!range || !(range.max - range.min > 0)) return false;

        const markerT = normalizeToDebugRange(datum.current, range);
        const fill = datum.response != null
            ? clampDebug01(datum.response)
            : this._resolveEased(entry, markerT, undefined);

        const ticks = entry.ticksScratch;
        ticks.length = 0;
        this._pushNormalizedTicks(entry, datum.ticks, range);
        if (datum.target != null) ticks.push(normalizeToDebugRange(datum.target, range));

        const meta = entry.meta;
        if (meta.anchor.kind !== "screen_stack" && meta.space === "OWNER_YAW") {
            return this._drawSector(entry, fill, markerT, ticks);
        }
        return this._drawBar(entry, fill, markerT, ticks, true);
    }

    private _updateInterval(entry: StageEntry, datum: DebugIntervalDatum): boolean {
        const outer = entry.meta.range ?? datum.range;
        if (!(outer.max - outer.min > 0)) return false;

        const ticks = entry.ticksScratch;
        ticks.length = 0;
        ticks.push(normalizeToDebugRange(datum.range.min, outer));
        ticks.push(normalizeToDebugRange(datum.range.max, outer));

        const marker = datum.current != null ? normalizeToDebugRange(datum.current, outer) : null;
        const fill = datum.response != null
            ? clampDebug01(datum.response)
            : (datum.current != null ? normalizeToDebugRange(datum.current, datum.range) : 0);
        return this._drawBar(entry, fill, marker, ticks, true);
    }

    private _updateCount(entry: StageEntry, datum: DebugCountDatum): boolean {
        // Бюджета нет — числа без шкалы остаются доменом monitors, а не world-debug.
        if (datum.capacity == null || !(datum.capacity > 0)) return false;
        const ticks = entry.ticksScratch;
        ticks.length = 0;
        return this._drawBar(entry, clampDebug01(datum.current / datum.capacity), null, ticks, true);
    }

    private _drawBar(
        entry: StageEntry,
        fill: number,
        marker: number | null,
        ticks: readonly number[],
        active: boolean,
    ): boolean {
        const meta = entry.meta;
        const emphasis = meta.emphasis ?? 1;
        const height = GAUGE_HEIGHT * this._gaugeScale * emphasis;
        const width = GAUGE_WIDTH * this._gaugeScale * emphasis;
        if (!this._resolveEntryAnchor(entry, height)) return false;

        if (meta.anchor.kind === "screen_stack") {
            this._right.copy(this._cameraBasis.right);
            this._upVec.copy(this._cameraBasis.up);
        } else {
            if (!resolveDebugGizmoQuaternion(meta.space, this._snapshot!, this._cameraBasis, this._quat)) return false;
            this._right.set(1, 0, 0).applyQuaternion(this._quat);
            this._upVec.set(0, 1, 0).applyQuaternion(this._quat);
        }

        let bar = entry.bar;
        if (!bar) {
            bar = entry.bar = new DebugBarGauge({ color: resolveColor(meta), maxTicks: GAUGE_MAX_TICKS });
            this.add(bar);
        }
        bar.visible = true;
        bar.setColor(resolveColor(meta));
        bar.setFillOpacity(active ? 0.85 : 0.3);
        bar.setPose(this._anchorPos, this._right, this._upVec, height, width);
        bar.setValue(fill, marker, ticks);
        return true;
    }

    private _drawSector(entry: StageEntry, fill: number, marker: number | null, ticks: readonly number[]): boolean {
        if (!this._resolveEntryAnchor(entry, 0)) return false;
        const meta = entry.meta;
        let sector = entry.sector;
        if (!sector) {
            sector = entry.sector = new DebugSectorGauge({ color: resolveColor(meta), maxTicks: GAUGE_MAX_TICKS });
            this.add(sector);
        }
        sector.visible = true;
        sector.setColor(resolveColor(meta));
        sector.setPose(
            this._anchorPos,
            this._snapshot!.yaw ?? 0,
            SECTOR_RADIUS * (meta.emphasis ?? 1) * this._gaugeScale,
        );
        sector.setValue(fill, marker, ticks);
        return true;
    }

    // ------------------------------------------------------------------
    // angle → знаковая дуга в своей плоскости
    // ------------------------------------------------------------------

    private _updateAngle(entry: StageEntry, datum: DebugAngleDatum): boolean {
        if (!this._resolveEntryAnchor(entry, 0)) return false;
        if (!this._resolveArcPlane(entry, datum)) return false;

        const ticks = entry.ticksScratch;
        ticks.length = 0;
        if (datum.ticks) for (let i = 0; i < datum.ticks.length; i++) ticks.push(datum.ticks[i]);
        const metaTicks = entry.meta.ticks;
        if (metaTicks) for (let i = 0; i < metaTicks.length; i++) ticks.push(metaTicks[i].value);

        const meta = entry.meta;
        let arc = entry.arc;
        if (!arc) {
            arc = entry.arc = new DebugArcGauge({ color: resolveColor(meta), maxTicks: GAUGE_MAX_TICKS });
            this.add(arc);
        }
        arc.visible = true;
        arc.setColor(resolveColor(meta));
        arc.setPose(this._anchorPos, this._quat, ARC_RADIUS * (meta.emphasis ?? 1) * this._gaugeScale);
        arc.setRange(datum.window.min, datum.window.max);
        arc.setValue(datum.value, datum.target ?? null, ticks);
        return true;
    }

    /** Плоскость дуги → this._quat. Именованные плоскости строятся из yaw владельца. */
    private _resolveArcPlane(entry: StageEntry, datum: DebugAngleDatum): boolean {
        const snapshot = this._snapshot!;
        if (typeof datum.plane !== "string") {
            if (!resolveDebugGizmoQuaternion(entry.meta.space, snapshot, this._cameraBasis, this._quat)) return false;
            this._planeQuat.set(datum.plane.x, datum.plane.y, datum.plane.z, datum.plane.w);
            this._quat.multiply(this._planeQuat);
            return true;
        }
        const yaw = snapshot.yaw ?? 0;
        const sinYaw = Math.sin(yaw);
        const cosYaw = Math.cos(yaw);
        // Базисы дуг совпадают с эталоном HeroMotionDebugRenderer: локальный +Y — нулевая метка.
        if (datum.plane === "yaw") {
            this._axisX.set(cosYaw, 0, -sinYaw);
            this._axisY.set(sinYaw, 0, cosYaw);
            this._axisZ.set(0, -1, 0);
        } else if (datum.plane === "pitch") {
            this._axisX.set(0, 1, 0);
            this._axisY.set(sinYaw, 0, cosYaw);
            this._axisZ.set(cosYaw, 0, -sinYaw);
        } else {
            this._axisX.set(cosYaw, 0, -sinYaw);
            this._axisY.set(0, 1, 0);
            this._axisZ.set(sinYaw, 0, cosYaw);
        }
        setQuaternionFromBasis(this._quat, this._axisX, this._axisY, this._axisZ);
        return true;
    }

    // ------------------------------------------------------------------
    // point / bounds / path
    // ------------------------------------------------------------------

    private _updatePoint(entry: StageEntry, datum: DebugPointDatum): boolean {
        const meta = entry.meta;
        if (!resolveDebugGizmoPosition(meta.space, this._snapshot!, this._cameraBasis, datum.position, this._pos)) return false;
        let point = entry.point;
        if (!point) {
            point = entry.point = new DebugPointMark(resolveColor(meta));
            this.add(point);
        }
        point.setColor(resolveColor(meta));
        // datum.size — данные мира и не масштабируются; стилевой размер по умолчанию читаем на любом зуме.
        const size = datum.size ?? POINT_SIZE * (meta.emphasis ?? 1) * this._gaugeScale;
        point.set(this._pos, size);
        return point.visible;
    }

    private _updateBounds(entry: StageEntry, datum: DebugBoundsDatum): boolean {
        const meta = entry.meta;
        const snapshot = this._snapshot!;
        if (!resolveDebugGizmoPosition(meta.space, snapshot, this._cameraBasis, datum.center, this._pos)) return false;
        if (!resolveDebugGizmoQuaternion(meta.space, snapshot, this._cameraBasis, this._quat)) return false;
        if (datum.rotation) {
            this._planeQuat.set(datum.rotation.x, datum.rotation.y, datum.rotation.z, datum.rotation.w);
            this._quat.multiply(this._planeQuat);
        }
        const cellSize = meta.space === "CHUNK_LOCAL" ? snapshot.chunkBasis?.cellSize ?? 0 : 1;
        if (!(cellSize > 0)) return false;
        this._extents.set(datum.extents.x * cellSize, datum.extents.y * cellSize, datum.extents.z * cellSize);

        let bounds = entry.bounds;
        if (!bounds) {
            bounds = entry.bounds = new DebugBoundsWire(resolveColor(meta));
            this.add(bounds);
        }
        bounds.setColor(resolveColor(meta));
        bounds.set(this._pos, this._extents, datum.shape ?? "box", this._quat);
        return bounds.visible;
    }

    private _updatePath(entry: StageEntry, datum: DebugPathDatum): boolean {
        const meta = entry.meta;
        const snapshot = this._snapshot!;
        const points = datum.points;
        let path = entry.path;
        if (!path) {
            path = entry.path = new DebugPathLine(resolveColor(meta));
            this.add(path);
        }
        path.setColor(resolveColor(meta));
        path.begin(datum.form, points.length);
        for (let i = 0; i < points.length; i++) {
            if (!resolveDebugGizmoPosition(meta.space, snapshot, this._cameraBasis, points[i], this._pos)) {
                path.visible = false;
                return false;
            }
            path.setPoint(i, this._pos.x, this._pos.y, this._pos.z);
        }
        path.commit();
        return path.visible;
    }

    // ------------------------------------------------------------------
    // Общие шаги
    // ------------------------------------------------------------------

    /** Базовая точка датума по anchor-политике → this._anchorPos. */
    private _resolveEntryAnchor(entry: StageEntry, gaugeHeight: number): boolean {
        const layout = this._stackLayout;
        layout.sideOffset = GAUGE_SIDE_OFFSET * this._gaugeScale;
        layout.step = (GAUGE_WIDTH + GAUGE_GAP) * this._gaugeScale;
        layout.verticalOffset = -gaugeHeight * 0.5;
        return resolveDebugGizmoAnchor(
            entry.meta.anchor,
            entry.meta.space,
            this._snapshot!,
            this._cameraBasis,
            layout,
            this._anchorPos,
        );
    }

    private _resolveEased(entry: StageEntry, progress: number, eased: number | undefined): number {
        return resolveDebugGizmoFill(entry.curve4, progress, eased);
    }

    private _pushNormalizedTicks(
        entry: StageEntry,
        datumTicks: readonly number[] | undefined,
        range: DebugGizmoRange,
    ) {
        const ticks = entry.ticksScratch;
        if (datumTicks) {
            for (let i = 0; i < datumTicks.length; i++) ticks.push(normalizeToDebugRange(datumTicks[i], range));
        }
        const metaTicks = entry.meta.ticks;
        if (metaTicks) {
            for (let i = 0; i < metaTicks.length; i++) ticks.push(normalizeToDebugRange(metaTicks[i].value, range));
        }
    }

    private _hideAllEntries() {
        for (let o = 0; o < this._ownersList.length; o++) {
            const entries = this._ownersList[o].entriesList;
            for (let i = 0; i < entries.length; i++) this._hideEntry(entries[i]);
        }
    }

    private _hideEntry(entry: StageEntry) {
        if (entry.arrow) entry.arrow.visible = false;
        if (entry.axisArrows) {
            entry.axisArrows[0].visible = false;
            entry.axisArrows[1].visible = false;
            entry.axisArrows[2].visible = false;
        }
        if (entry.bar) entry.bar.visible = false;
        if (entry.sector) entry.sector.visible = false;
        if (entry.arc) entry.arc.visible = false;
        if (entry.point) entry.point.visible = false;
        if (entry.bounds) entry.bounds.visible = false;
        if (entry.path) entry.path.visible = false;
    }

    private _disposeEntry(entry: StageEntry) {
        entry.arrow?.dispose();
        entry.arrow = null;
        if (entry.axisArrows) {
            entry.axisArrows[0].dispose();
            entry.axisArrows[1].dispose();
            entry.axisArrows[2].dispose();
            entry.axisArrows = null;
        }
        entry.bar?.dispose();
        entry.bar = null;
        entry.sector?.dispose();
        entry.sector = null;
        entry.arc?.dispose();
        entry.arc = null;
        entry.point?.dispose();
        entry.point = null;
        entry.bounds?.dispose();
        entry.bounds = null;
        entry.path?.dispose();
        entry.path = null;
    }
}

function resolveColor(meta: DebugGizmoMeta): string {
    return typeof meta.color === "function" ? meta.color() : meta.color;
}

/** Кривая metadata → Curve4: явный Curve4 или пресет MotionCurve; "custom" без кривой = null. */
export function resolveDebugGizmoCurve4(meta: DebugGizmoMeta): Curve4 | null {
    const ref = meta.curve;
    if (!ref) return null;
    if (Array.isArray(ref.curve)) return ref.curve;
    const preset = (CURVE_PRESETS as Record<string, Curve4 | undefined>)[ref.curve];
    return preset ?? null;
}

/**
 * Единственное применение curve к нормализованной фазе: либо продюсер уже дал
 * eased (meta.curve отсутствует), либо renderer применяет объявленную кривую.
 */
export function resolveDebugGizmoFill(
    curve4: Curve4 | null,
    progress: number,
    eased: number | null | undefined,
): number {
    if (eased != null) return clampDebug01(eased);
    const raw = clampDebug01(progress);
    return curve4 ? evalCurve(curve4, raw) : raw;
}

function setQuaternionFromBasis(out: Quaternion, x: Vector3, y: Vector3, z: Vector3) {
    // Прямое построение кватерниона из ортонормированного базиса без Matrix4-скратча.
    const m00 = x.x, m01 = y.x, m02 = z.x;
    const m10 = x.y, m11 = y.y, m12 = z.y;
    const m20 = x.z, m21 = y.z, m22 = z.z;
    const trace = m00 + m11 + m22;
    if (trace > 0) {
        const s = 0.5 / Math.sqrt(trace + 1.0);
        out.set((m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s);
    } else if (m00 > m11 && m00 > m22) {
        const s = 2.0 * Math.sqrt(1.0 + m00 - m11 - m22);
        out.set(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s);
    } else if (m11 > m22) {
        const s = 2.0 * Math.sqrt(1.0 + m11 - m00 - m22);
        out.set((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s);
    } else {
        const s = 2.0 * Math.sqrt(1.0 + m22 - m00 - m11);
        out.set((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s);
    }
}
