import { Camera, Group, Vector3 } from "three";

import { DebugBarGauge, DebugFillArrow, DebugSectorGauge } from "../../../../base/debug/DebugDrawGizmos";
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

export type HeroMotionDebugRendererFrame = {
    origin: Vector3;
    vectors: readonly HeroMotionDebugVector[];
    /** Прогресс заполнения стрелки по key вектора; отсутствие ключа = полное заполнение. */
    vectorProgress: Readonly<Record<string, number>> | null;
    gauges: readonly HeroMotionDebugGaugeEntry[] | null;
    sectors: readonly HeroMotionDebugSectorState[] | null;
    camera: Camera;
    lineScale: number;
};

const GAUGE_HEIGHT = 0.3;
const GAUGE_WIDTH = 0.026;
const GAUGE_GAP = 0.024;
const GAUGE_SIDE_OFFSET = 0.4;

// Пул-рендерер motion-debug героя: стрелки сил с заполнением фазы,
// стек шкал фаз и сектор порога скорости. Ничего не аллоцирует на кадр.
export class HeroMotionDebugRenderer extends Group {
    private readonly _arrows = new Map<string, DebugFillArrow>();
    private readonly _gauges = new Map<string, DebugBarGauge>();
    private readonly _sectors = new Map<string, DebugSectorGauge>();
    private readonly _cameraRight = new Vector3();
    private readonly _cameraUp = new Vector3();
    private readonly _gaugeBottom = new Vector3();
    private readonly _sectorCenter = new Vector3();

    constructor() {
        super();
        this.name = "HeroMotionDebugRenderer";
        this.visible = false;
    }

    update(frame: HeroMotionDebugRendererFrame) {
        const hasVectors = frame.vectors.length > 0;
        const hasGauges = (frame.gauges?.length ?? 0) > 0;
        const hasSectors = (frame.sectors?.length ?? 0) > 0;
        this.visible = hasVectors || hasGauges || hasSectors;
        if (!this.visible) return;

        this._syncCameraAxes(frame.camera);
        this._updateArrows(frame);
        this._updateGauges(frame);
        this._updateSectors(frame);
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
        this.removeFromParent();
    }

    private _syncCameraAxes(camera: Camera) {
        const e = camera.matrixWorld.elements;
        this._cameraRight.set(e[0], e[1], e[2]).normalize();
        this._cameraUp.set(e[4], e[5], e[6]).normalize();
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
            arrow.set(frame.origin, item.vector, Math.max(0.0012, item.radius) * frame.lineScale, progress);
        });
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
