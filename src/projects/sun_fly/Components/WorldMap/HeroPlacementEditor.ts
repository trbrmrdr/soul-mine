import {
    Camera,
    Group,
    Mesh,
    MeshBasicMaterial,
    Object3D,
    SphereGeometry,
    Vector3,
} from "three";

import type {
    EditableTransformAdapter,
    EditableTransformAxis,
    EditableTransformHost,
    EditableTransformMetadata,
} from "../../../../base/debug/EditableTransformHost";
import { WORLD_MAP_COLORS } from "./WorldMapGuiMeta";

export const HERO_PLACEMENT_TRANSFORM_ID = "sunfly.hero.placement";

const SCENE_AXES: readonly EditableTransformAxis[] = ["x", "y", "z"];
const MAP_AXES: readonly EditableTransformAxis[] = ["x", "z"];

function createPlacementMetadata(axes: readonly EditableTransformAxis[]): EditableTransformMetadata {
    return {
        id: HERO_PLACEMENT_TRANSFORM_ID,
        label: "Hero Placement",
        operation: "move",
        valueKind: "world-position",
        space: "world",
        axes,
        frame: "world (canonical hero address)",
        anchor: "hero.posHero → world_recipe.hero_start",
        live: true,
        commit: "drag-end",
        debugGate: "Map · World Recipe ⌖",
        color: WORLD_MAP_COLORS.hero,
    };
}

const SCENE_METADATA = createPlacementMetadata(SCENE_AXES);
const MAP_METADATA = createPlacementMetadata(MAP_AXES);

export type HeroPlacementEditorOptions = {
    /** Scene-owner для proxy (обычно mainGroup приложения). */
    owner: Object3D;
    /** ЕДИНСТВЕННЫЙ app-host editable contract; второй TransformControls запрещён. */
    host: EditableTransformHost;
    /** `false` — героя ещё нет; `out` заполняется scene-позицией (`posHero`). */
    getHeroWorldPosition: (out: Vector3) => boolean;
    /** Unwrapped WORLD_SCROLL offset кадра (`ProductionFocus.layoutScrollOffset`). */
    getScrollOffset: (out: Vector3) => void;
    /** Map editor активен: оси XZ, proxy живёт в canonical/authored координатах. */
    isMapMode: () => boolean;
    /**
     * Кадровый drag-инкремент в КАНОНИЧЕСКОМ адресе (XZ). Host подаёт его в
     * единственный канонический travel-канал (`setDebugTravelFrame`): в
     * WORLD_SCROLL мир скроллится под героем, в HERO_MOVE герой движется —
     * residency/окна всех владельцев следуют штатно. `null` — release.
     * `targetY` — вертикальный assist только в scene-режиме (иначе null).
     */
    onDragFrame: (canonicalDelta: Vector3 | null, targetY: number | null) => void;
    /** Ровно один commit canonical XYZ на отпускании drag. */
    onCommit: (canonical: Readonly<Vector3>, mapMode: boolean) => void;
};

/**
 * Единственный Hero Placement adapter поверх общего `BaseApp.editableTransformHost`
 * (документированное исключение WORLD_MAP_RULES «Hero Placement»). Гизмо двигает
 * proxy; живой Hero держится positional constraint-ом при Live-симуляции, а
 * canonical значение — существующий `world_recipe.hero_start`. Видимость гизмо
 * принадлежит только Tweakpane ⌖ (контракт DEBUG_GIZMO_RULES).
 */
export class HeroPlacementEditor {
    private _proxy: Group | null = null;
    private _marker: Mesh | null = null;
    private _requested = false;
    private _mapMode = false;
    private _camera: Camera | null = null;
    private _releaseAdapter: (() => void) | null = null;
    private _releaseInteraction: (() => void) | null = null;
    private readonly _stateListeners = new Set<() => void>();
    private readonly _target = new Vector3();
    private readonly _scroll = new Vector3();
    private readonly _heroScratch = new Vector3();
    /** Канонический адрес proxy на прошлом feed-е и scroll последней анкеровки. */
    private readonly _dragCanonical = new Vector3();
    private readonly _lastScroll = new Vector3();
    private readonly _dragDelta = new Vector3();
    private _dragTracking = false;

    private readonly _adapter: EditableTransformAdapter;

    constructor(private readonly _options: HeroPlacementEditorOptions) {
        const editor = this;
        this._adapter = {
            get metadata() {
                return editor._mapMode ? MAP_METADATA : SCENE_METADATA;
            },
            get object() {
                return editor._ensureProxy();
            },
            onBegin: () => this._beginDragTracking(),
            onInput: () => undefined,
            onCommit: () => this._commit(),
            onEnd: () => {
                this._dragTracking = false;
                this._options.onDragFrame(null, null);
            },
        };
        this._releaseAdapter = this._options.host.registerAdapter(this._adapter);
        this._releaseInteraction = this._options.host.subscribeInteraction((state) => {
            // Host держит один TransformControls: чужой активный editor снимает
            // наш запрос (⌖ владельца честно гаснет), release уже выполнен host-ом.
            if (
                this._requested
                && state.activeId !== null
                && state.activeId !== HERO_PLACEMENT_TRANSFORM_ID
            ) {
                this._requested = false;
                this._emitStateChange();
            }
        });
    }

    get requested() {
        return this._requested;
    }

    /** Metadata для ⌖-кнопки Tweakpane (полный XYZ-вариант). */
    get guiMetadata(): EditableTransformMetadata {
        return SCENE_METADATA;
    }

    get dragging() {
        return this._options.host.dragging
            && this._options.host.activeId === HERO_PLACEMENT_TRANSFORM_ID;
    }

    /** ⌖-кнопка: единственный механизм показа/скрытия placement-гизмо. */
    setRequested(requested: boolean) {
        if (this._requested === requested) return;
        this._requested = requested;
        if (!requested && this._options.host.activeId === HERO_PLACEMENT_TRANSFORM_ID) {
            this._options.host.deactivate(HERO_PLACEMENT_TRANSFORM_ID, true);
        }
        this._emitStateChange();
    }

    subscribeState(listener: () => void) {
        this._stateListeners.add(listener);
        return () => this._stateListeners.delete(listener);
    }

    /**
     * Кадровый feed drag-а: вызывается host-приложением ДО `hero.prepareFrame`.
     * Считает канонический инкремент цели с прошлого кадра и (в scene-режиме под
     * WORLD_SCROLL) заново анкерует proxy к контенту мира, чтобы гизмо оставалось
     * над той же мировой точкой, пока travel-канал скроллит мир.
     */
    feedConstraint() {
        if (!this.dragging || !this._dragTracking) return;
        const proxy = this._ensureProxy();
        this._options.getScrollOffset(this._scroll);
        if (!this._mapMode) {
            // Контент-анкеровка: proxyScene = canonical + scrollNow.
            proxy.position.x += this._scroll.x - this._lastScroll.x;
            proxy.position.z += this._scroll.z - this._lastScroll.z;
        }
        this._lastScroll.copy(this._scroll);
        const canonicalX = proxy.position.x - (this._mapMode ? 0 : this._scroll.x);
        const canonicalZ = proxy.position.z - (this._mapMode ? 0 : this._scroll.z);
        this._dragDelta.set(
            canonicalX - this._dragCanonical.x,
            0,
            canonicalZ - this._dragCanonical.z,
        );
        this._dragCanonical.set(canonicalX, 0, canonicalZ);
        this._options.onDragFrame(
            this._dragDelta,
            this._mapMode ? null : proxy.position.y,
        );
    }

    private _beginDragTracking() {
        const proxy = this._ensureProxy();
        this._options.getScrollOffset(this._scroll);
        this._lastScroll.copy(this._scroll);
        this._dragCanonical.set(
            proxy.position.x - (this._mapMode ? 0 : this._scroll.x),
            0,
            proxy.position.z - (this._mapMode ? 0 : this._scroll.z),
        );
        this._dragTracking = true;
    }

    /** Кадровый sync: активация/оси/позиция proxy. Вызывается после Hero-симуляции. */
    update(camera: Camera) {
        this._camera = camera;
        const host = this._options.host;
        const hasHero = this._options.getHeroWorldPosition(this._heroScratch);
        if (!this._requested || !hasHero) {
            if (host.activeId === HERO_PLACEMENT_TRANSFORM_ID) {
                host.deactivate(HERO_PLACEMENT_TRANSFORM_ID, true);
            }
            if (this._proxy) this._proxy.visible = false;
            return;
        }
        const proxy = this._ensureProxy();
        const mapMode = this._options.isMapMode();
        if (mapMode !== this._mapMode) {
            // Оси гизмо следуют контексту (map: XZ, сцена: XYZ) — переактивация
            // тем же adapter-ом; attach и canonical value не меняются.
            if (host.activeId === HERO_PLACEMENT_TRANSFORM_ID) {
                host.deactivate(HERO_PLACEMENT_TRANSFORM_ID, true);
            }
            this._mapMode = mapMode;
        }
        proxy.visible = true;
        if (!this.dragging) {
            proxy.position.copy(this._heroScratch);
            if (this._mapMode) {
                this._options.getScrollOffset(this._scroll);
                proxy.position.sub(this._scroll);
            }
        }
        if (host.activeId !== HERO_PLACEMENT_TRANSFORM_ID) {
            host.activate(HERO_PLACEMENT_TRANSFORM_ID, camera);
        } else {
            host.prepareRender(camera);
        }
    }

    dispose() {
        const host = this._options.host;
        if (host.activeId === HERO_PLACEMENT_TRANSFORM_ID) {
            host.deactivate(HERO_PLACEMENT_TRANSFORM_ID, true);
        }
        this._releaseAdapter?.();
        this._releaseAdapter = null;
        this._releaseInteraction?.();
        this._releaseInteraction = null;
        this._stateListeners.clear();
        if (this._proxy) {
            this._marker?.geometry.dispose();
            const material = this._marker?.material;
            if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
            else material?.dispose();
            this._proxy.removeFromParent();
        }
        this._proxy = null;
        this._marker = null;
        this._camera = null;
        this._requested = false;
    }

    private _ensureProxy() {
        if (this._proxy) return this._proxy;
        const proxy = new Group();
        proxy.name = "sunfly_hero_placement_proxy";
        const marker = new Mesh(
            new SphereGeometry(0.12, 12, 8),
            new MeshBasicMaterial({
                color: WORLD_MAP_COLORS.hero,
                depthTest: false,
                depthWrite: false,
                transparent: true,
                opacity: 0.9,
            }),
        );
        marker.name = "sunfly_hero_placement_marker";
        marker.frustumCulled = false;
        marker.renderOrder = 10002;
        proxy.add(marker);
        proxy.visible = false;
        this._options.owner.add(proxy);
        this._proxy = proxy;
        this._marker = marker;
        return proxy;
    }

    private _commit() {
        const proxy = this._ensureProxy();
        this._target.copy(proxy.position);
        if (!this._mapMode) {
            this._options.getScrollOffset(this._scroll);
            this._target.sub(this._scroll);
        }
        this._options.onCommit(this._target, this._mapMode);
    }

    private _emitStateChange() {
        this._stateListeners.forEach((listener) => listener());
    }
}

export default HeroPlacementEditor;
