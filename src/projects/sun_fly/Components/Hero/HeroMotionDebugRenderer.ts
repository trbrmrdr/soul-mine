import { Camera, Euler, Group, Matrix4, Quaternion, Vector3 } from "three";

import { DebugArcGauge, DebugBarGauge, DebugFillArrow, DebugSectorGauge } from "../../../../base/debug/DebugDrawGizmos";
import { HeroMotionDebugVector } from "./HeroMotionTypes";

export type HeroMotionDebugGaugeEntry = {
    key: string;
    color: string;
    /** Заполнение шкалы 0..1 (прогресс фазы по её функции плавности). */
    fill: number;
    /** Маркер текущего сырого значения 0..1; null скрывает маркер. */
    marker?: number | null;
    /** Тики порогов 0..1. */
    ticks?: readonly number[];
    /** Неактивная фаза рисуется приглушённо. */
    active?: boolean;
};

export type HeroMotionDebugSectorState = {
    key: string;
    color: string;
    /** Заполнение сектора 0..1 (например eased speed_k). */
    fill: number;
    /** Маркер сырого значения 0..1. */
    marker: number | null;
    /** Тики порогов 0..1. */
    ticks: readonly number[];
    /** Куда смотрит центр сектора (yaw героя). */
    yaw: number;
    radius: number;
};

/**
 * Знаковая угловая дуга вокруг героя. Плоскость строится из yaw курса:
 * `yaw` — горизонт (доворот), `pitch` — вертикальная плоскость по курсу (вверх = +),
 * `bank` — фронтальная плоскость поперёк курса.
 */
export type HeroMotionDebugArcState = {
    key: string;
    color: string;
    plane: "yaw" | "pitch" | "bank";
    /** Yaw курса героя для построения плоскости. */
    yaw: number;
    radius: number;
    /** Окно углов в радианах вокруг нулевой метки. */
    min: number;
    max: number;
    value: number;
    target: number | null;
    ticks: readonly number[];
};

/** Оси актора: явный базис yaw/pitch/bank (Euler YXZ) визуальной позы модели. */
export type HeroMotionDebugAxesState = {
    yaw: number;
    pitch: number;
    bank: number;
    colorForward: string;
    colorRight: string;
    colorUp: string;
};

export type HeroMotionDebugRendererFrame = {
    origin: Vector3;
    vectors: readonly HeroMotionDebugVector[];
    /** Прогресс заполнения стрелки по key вектора; отсутствие ключа = полное заполнение. */
    vectorProgress: Readonly<Record<string, number>> | null;
    gauges: readonly HeroMotionDebugGaugeEntry[] | null;
    sectors: readonly HeroMotionDebugSectorState[] | null;
    arcs: readonly HeroMotionDebugArcState[] | null;
    axes: HeroMotionDebugAxesState | null;
    camera: Camera;
    lineScale: number;
    /** Legacy fallback display scale. Physical vectors remain untouched. */
    vectorScale: number;
};

const GAUGE_HEIGHT = 0.3;
const GAUGE_WIDTH = 0.026;
const GAUGE_GAP = 0.024;
const GAUGE_SIDE_OFFSET = 0.4;
// Экранно-стабильная толщина: базовый радиус усилен, дальше растёт с дистанцией камеры,
// чтобы стрелки читались одинаково на любом зуме.
const ARROW_BASE_THICKNESS = 1.6;
const ARROW_DISTANCE_K = 0.35;
const ARROW_DISTANCE_MAX = 6;
const AXIS_LENGTH = 0.34;
const AXIS_RADIUS = 0.0022;

const _axisEuler = new Euler();
const _axisQuaternion = new Quaternion();
const _axisDirection = new Vector3();
const _arcBasisX = new Vector3();
const _arcBasisY = new Vector3();
const _arcBasisZ = new Vector3();
const _arcMatrix = new Matrix4();
const _arcQuaternion = new Quaternion();

// Пул-рендерер motion-debug героя: стрелки сил с заполнением фазы,
// стек шкал фаз и сектор порога скорости. Ничего не аллоцирует на кадр.
export class HeroMotionDebugRenderer extends Group {
    private readonly _arrows = new Map<string, DebugFillArrow>();
    private readonly _gauges = new Map<string, DebugBarGauge>();
    private readonly _sectors = new Map<string, DebugSectorGauge>();
    private readonly _arcs = new Map<string, DebugArcGauge>();
    private readonly _axisArrows = new Map<string, DebugFillArrow>();
    private readonly _cameraRight = new Vector3();
    private readonly _cameraUp = new Vector3();
    private readonly _gaugeBottom = new Vector3();
    private readonly _sectorCenter = new Vector3();
    private readonly _displayVector = new Vector3();
    private _thicknessScale = 1;

    constructor() {
        super();
        this.name = "HeroMotionDebugRenderer";
        this.visible = false;
    }

    update(frame: HeroMotionDebugRendererFrame) {
        const hasVectors = frame.vectors.length > 0;
        const hasGauges = (frame.gauges?.length ?? 0) > 0;
        const hasSectors = (frame.sectors?.length ?? 0) > 0;
        const hasArcs = (frame.arcs?.length ?? 0) > 0;
        const hasAxes = frame.axes != null;
        this.visible = hasVectors || hasGauges || hasSectors || hasArcs || hasAxes;
        if (!this.visible) return;

        this._syncCameraAxes(frame.camera);
        this._syncThicknessScale(frame.camera, frame.origin);
        this._updateArrows(frame);
        this._updateGauges(frame);
        this._updateSectors(frame);
        this._updateArcs(frame);
        this._updateAxes(frame);
    }

    hide() {
        this.visible = false;
    }

    dispose() {
        this._arrows.forEach((arrow) => arrow.dispose());
        this._arrows.clear();
        this._gauges.forEach((gauge) => gauge.dispose());
        this._gauges.clear();
        this._sectors.forEach((sector) => sector.dispose());
        this._sectors.clear();
        this._arcs.forEach((arc) => arc.dispose());
        this._arcs.clear();
        this._axisArrows.forEach((arrow) => arrow.dispose());
        this._axisArrows.clear();
        this.removeFromParent();
    }

    private _syncCameraAxes(camera: Camera) {
        const e = camera.matrixWorld.elements;
        this._cameraRight.set(e[0], e[1], e[2]).normalize();
        this._cameraUp.set(e[4], e[5], e[6]).normalize();
    }

    private _syncThicknessScale(camera: Camera, origin: Vector3) {
        const e = camera.matrixWorld.elements;
        const dx = e[12] - origin.x;
        const dy = e[13] - origin.y;
        const dz = e[14] - origin.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        this._thicknessScale = Math.min(
            ARROW_DISTANCE_MAX,
            ARROW_BASE_THICKNESS * (1 + distance * ARROW_DISTANCE_K),
        );
    }

    private _updateArrows(frame: HeroMotionDebugRendererFrame) {
        this._arrows.forEach((arrow) => {
            arrow.visible = false;
        });
        frame.vectors.forEach((item) => {
            if (item.vector.lengthSq() <= 0.0000001) return;
            let arrow = this._arrows.get(item.key);
            if (!arrow) {
                arrow = new DebugFillArrow(item.color);
                this._arrows.set(item.key, arrow);
                this.add(arrow);
            }
            arrow.setColor(item.color);
            const progress = frame.vectorProgress?.[item.key] ?? 1;
            // Motion vectors are physical values. Legacy AutoMotion vectors keep
            // their historical display length and have no motion group.
            this._displayVector.copy(item.vector).multiplyScalar(item.group ? frame.vectorScale : 1);
            arrow.set(
                frame.origin,
                this._displayVector,
                Math.max(0.0012, item.radius) * frame.lineScale * this._thicknessScale,
                progress,
            );
        });
    }

    // Угловые дуги в трёх плоскостях. Базисы правые; локальный +Y дуги — нулевое направление.
    private _updateArcs(frame: HeroMotionDebugRendererFrame) {
        this._arcs.forEach((arc) => {
            arc.visible = false;
        });
        frame.arcs?.forEach((state) => {
            let arc = this._arcs.get(state.key);
            if (!arc) {
                arc = new DebugArcGauge({ color: state.color });
                this._arcs.set(state.key, arc);
                this.add(arc);
            }
            arc.visible = true;
            arc.setColor(state.color);

            const sinYaw = Math.sin(state.yaw);
            const cosYaw = Math.cos(state.yaw);
            if (state.plane === "yaw") {
                // X — направление роста yaw (d forward/d yaw), Y — курс, нормаль вниз.
                _arcBasisX.set(cosYaw, 0, -sinYaw);
                _arcBasisY.set(sinYaw, 0, cosYaw);
                _arcBasisZ.set(0, -1, 0);
            } else if (state.plane === "pitch") {
                // Вертикальная плоскость по курсу: +X — вверх, Y — курс, нормаль — turn-направление.
                _arcBasisX.set(0, 1, 0);
                _arcBasisY.set(sinYaw, 0, cosYaw);
                _arcBasisZ.set(cosYaw, 0, -sinYaw);
            } else {
                // Фронтальная плоскость поперёк курса: +X — turn-направление, Y — вверх, нормаль — курс.
                _arcBasisX.set(cosYaw, 0, -sinYaw);
                _arcBasisY.set(0, 1, 0);
                _arcBasisZ.set(sinYaw, 0, cosYaw);
            }
            _arcMatrix.makeBasis(_arcBasisX, _arcBasisY, _arcBasisZ);
            _arcQuaternion.setFromRotationMatrix(_arcMatrix);

            this._sectorCenter.copy(frame.origin);
            arc.setPose(this._sectorCenter, _arcQuaternion, state.radius);
            arc.setRange(state.min, state.max);
            arc.setValue(state.value, state.target, state.ticks);
        });
    }

    // Явный базис актора: yaw/pitch/bank (Euler YXZ) → стрелки forward/right/up.
    private _updateAxes(frame: HeroMotionDebugRendererFrame) {
        const axes = frame.axes;
        this._axisArrows.forEach((arrow) => {
            arrow.visible = false;
        });
        if (!axes) return;

        _axisEuler.set(axes.pitch, axes.yaw, axes.bank, "YXZ");
        _axisQuaternion.setFromEuler(_axisEuler);
        const radius = AXIS_RADIUS * frame.lineScale * this._thicknessScale;
        this._setAxisArrow("axis_forward", axes.colorForward, frame.origin, 0, 0, 1, radius);
        this._setAxisArrow("axis_right", axes.colorRight, frame.origin, 1, 0, 0, radius);
        this._setAxisArrow("axis_up", axes.colorUp, frame.origin, 0, 1, 0, radius);
    }

    private _setAxisArrow(
        key: string,
        color: string,
        origin: Vector3,
        x: number,
        y: number,
        z: number,
        radius: number,
    ) {
        let arrow = this._axisArrows.get(key);
        if (!arrow) {
            arrow = new DebugFillArrow(color);
            this._axisArrows.set(key, arrow);
            this.add(arrow);
        }
        arrow.setColor(color);
        _axisDirection.set(x, y, z).applyQuaternion(_axisQuaternion).multiplyScalar(AXIS_LENGTH);
        arrow.set(origin, _axisDirection, radius, 1);
    }

    private _updateGauges(frame: HeroMotionDebugRendererFrame) {
        this._gauges.forEach((gauge) => {
            gauge.visible = false;
        });
        const entries = frame.gauges;
        if (!entries || entries.length === 0) return;

        // Стек вертикальных линеек справа от героя, billboard к камере.
        entries.forEach((entry, index) => {
            let gauge = this._gauges.get(entry.key);
            if (!gauge) {
                gauge = new DebugBarGauge({ color: entry.color });
                this._gauges.set(entry.key, gauge);
                this.add(gauge);
            }
            gauge.visible = true;
            gauge.setColor(entry.color);
            gauge.setFillOpacity(entry.active === false ? 0.3 : 0.85);
            this._gaugeBottom
                .copy(frame.origin)
                .addScaledVector(this._cameraRight, GAUGE_SIDE_OFFSET + index * (GAUGE_WIDTH + GAUGE_GAP))
                .addScaledVector(this._cameraUp, -GAUGE_HEIGHT * 0.5);
            gauge.setPose(this._gaugeBottom, this._cameraRight, this._cameraUp, GAUGE_HEIGHT, GAUGE_WIDTH);
            gauge.setValue(entry.fill, entry.marker ?? null, entry.ticks ?? []);
        });
    }

    private _updateSectors(frame: HeroMotionDebugRendererFrame) {
        this._sectors.forEach((sector) => {
            sector.visible = false;
        });
        frame.sectors?.forEach((state) => {
            let sector = this._sectors.get(state.key);
            if (!sector) {
                sector = new DebugSectorGauge({ color: state.color });
                this._sectors.set(state.key, sector);
                this.add(sector);
            }
            sector.visible = true;
            sector.setColor(state.color);
            this._sectorCenter.copy(frame.origin);
            sector.setPose(this._sectorCenter, state.yaw, state.radius);
            sector.setValue(state.fill, state.marker, state.ticks);
        });
    }
}
