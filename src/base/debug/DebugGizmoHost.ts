import type { Camera, Object3D } from "three";

import type { DebugGizmoOwnerSnapshot, DebugGizmoSetMeta } from "./DebugGizmoContracts";
import { DebugGizmoStage } from "./DebugGizmoStage";
import type { DebugGizmoChannelSource, DebugGizmoStageFrame } from "./DebugGizmoStage";

// Канонический scene host Debug Gizmo Contract — один на сцену.
// Host владеет единственным DebugGizmoStage, собирает read-only снапшоты только
// включённых провайдеров и передаёт кадру ту же активную камеру, которой
// рисуется игровой кадр. SunFly и standalone-лаборатории используют один API:
//
//     const host = new DebugGizmoHost(scene, {
//         getDebugDrawStyle: () => options.base.debugDraw,
//     });
//     host.registerProvider(provider);   // владелец, один раз
//     host.update(frameCamera);          // приложение, один вызов за кадр
//     host.dispose();                    // вместе со сценой
//
// Host не выбирает камеру, не читает config владельцев и не имеет собственного
// update-loop: провайдер публикует физические значения (без visual vec_scale),
// масштаб отображения применяет stage из Base → DebugDraw.

/**
 * Контракт владельца world-debug. Регистрируется один раз; далее host сам
 * опрашивает провайдера на каждом кадре.
 */
export type DebugGizmoOwnerProvider = {
    /** Статический набор датумов владельца (пул stage, легенда, ledger). */
    readonly setMeta: DebugGizmoSetMeta;
    /** Маска независимых каналов из debug-config владельца; та же, что у легенды GUI. */
    readonly channels?: DebugGizmoChannelSource;
    /**
     * Master `D` владельца. false = снапшот не запрашивается вовсе —
     * ни sampling, ни update (инвариант «D Off — строго ноль»).
     */
    isEnabled(): boolean;
    /**
     * Read-only снапшот кадра с ФИЗИЧЕСКИМИ значениями — без visual vec_scale
     * и других масштабов отображения. Буферы переиспользуются владельцем.
     * null = в этом кадре нечего показывать. Вызывается только при isEnabled().
     */
    getSnapshot(): DebugGizmoOwnerSnapshot | null;
};

/** Живой стиль Base → DebugDraw; host читает его перед каждым кадром. */
export type DebugGizmoDrawStyle = {
    line_w?: number;
    vec_scale?: number;
};

export type DebugGizmoHostOptions = {
    /**
     * Источник стиля Base → DebugDraw (обычно `() => options.base.debugDraw`).
     * Отсутствие источника = line_w/vec_scale по 1.
     */
    getDebugDrawStyle?: () => DebugGizmoDrawStyle | null | undefined;
};

export class DebugGizmoHost {
    /** Единственный stage этого host/сцены; второй stage на сцену не создаётся. */
    readonly stage: DebugGizmoStage;

    private readonly _providers: DebugGizmoOwnerProvider[] = [];
    private readonly _providersById = new Map<string, DebugGizmoOwnerProvider>();
    private readonly _snapshots: DebugGizmoOwnerSnapshot[] = [];
    private readonly _getStyle: (() => DebugGizmoDrawStyle | null | undefined) | null;
    // Переиспользуемый кадр stage: ноль объектов на кадр.
    private readonly _frame: DebugGizmoStageFrame & { camera: Camera };

    constructor(scene: Object3D, options?: DebugGizmoHostOptions) {
        this.stage = new DebugGizmoStage();
        scene.add(this.stage);
        this._getStyle = options?.getDebugDrawStyle ?? null;
        this._frame = {
            snapshots: this._snapshots,
            camera: null as unknown as Camera,
            lineScale: 1,
            vectorScale: 1,
        };
    }

    /** Регистрирует владельца; повторная регистрация того же ownerId заменяет прежнюю. */
    registerProvider(provider: DebugGizmoOwnerProvider) {
        const ownerId = provider.setMeta.ownerId;
        if (this._providersById.has(ownerId)) this.unregisterProvider(ownerId);
        this._providersById.set(ownerId, provider);
        this._providers.push(provider);
        this.stage.registerSet(provider.setMeta, provider.channels);
    }

    unregisterProvider(ownerId: string) {
        const provider = this._providersById.get(ownerId);
        if (!provider) return;
        this._providersById.delete(ownerId);
        const index = this._providers.indexOf(provider);
        if (index >= 0) this._providers.splice(index, 1);
        this.stage.unregisterSet(ownerId);
    }

    /**
     * Один вызов за кадр из draw() приложения. camera — та же активная камера,
     * которой рисуется игровой кадр (XR/preview-aware); host камеру не выбирает.
     */
    update(camera: Camera) {
        const snapshots = this._snapshots;
        snapshots.length = 0;
        for (let i = 0; i < this._providers.length; i++) {
            const provider = this._providers[i];
            if (!provider.isEnabled()) continue;
            const snapshot = provider.getSnapshot();
            if (snapshot) snapshots.push(snapshot);
        }

        const style = this._getStyle ? this._getStyle() : null;
        const lineWidth = Number(style?.line_w);
        const vectorScale = Number(style?.vec_scale);
        this._frame.camera = camera;
        this._frame.lineScale = Number.isFinite(lineWidth) ? Math.max(0.05, lineWidth) : 1;
        this._frame.vectorScale = Number.isFinite(vectorScale) ? Math.max(0, vectorScale) : 1;
        this.stage.update(this._frame);
    }

    /** Освобождает stage и снимает его со сцены; host после dispose не используется. */
    dispose() {
        this._providers.length = 0;
        this._providersById.clear();
        this._snapshots.length = 0;
        this.stage.dispose();
    }
}
