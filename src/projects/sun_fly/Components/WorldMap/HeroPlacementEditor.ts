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
const MAP_AXES: readonly EditableTransformAxis[] = ["x", "y", "z"];

function createPlacementMetadata(axes: readonly EditableTransformAxis[]): EditableTransformMetadata {
    return {
        id: HERO_PLACEMENT_TRANSFORM_ID,
        label: "Move Hero in World",
        operation: "move",
        valueKind: "world-position",
        space: "world",
        axes,
        frame: "world (canonical hero address)",
        anchor: "hero.posHero canonical runtime target",
        live: true,
        commit: "drag-end",
        debugGate: "World Recipe / Debug Map / Quick ⌖ HERO",
        activationHint: "World Recipe / Debug Map / Quick ⌖ HERO",
        visibilityHint: "World Recipe, Quick ⌖ HERO и Debug Map переключают один owner; Escape завершает только drag, клик в пустоту гизмо не прячет",
        color: WORLD_MAP_COLORS.hero,
    };
}

const SCENE_METADATA = createPlacementMetadata(SCENE_AXES);
const MAP_METADATA = createPlacementMetadata(MAP_AXES);

export type HeroPlacementEditorPhase =
    | "begin"
    | "input"
    | "hold"
    | "commit"
    | "release";

export type HeroPlacementEditorEvent = {
    phase: HeroPlacementEditorPhase;
    mapMode: boolean;
    /**
     * Wall/editor delta. It remains live while Map pauses simulation and is
     * used only to derive the bounded environment-facing drag velocity.
     */
    editorDelta: number;
};

export type HeroPlacementMapView = "schematic" | "mixed" | "production";
export type HeroPlacementMapViewCamera = "development" | "hero";

/**
 * Canonical frame нужен только когда authored Map projection действительно
 * видима через Development Camera. Production-only и Hero Camera оставляют
 * реального Hero в local/render XYZ frame.
 */
export function shouldUseHeroPlacementMapFrame(input: {
    hostActive: boolean;
    mapProjectionEnabled: boolean;
    view: HeroPlacementMapView;
    viewCamera: HeroPlacementMapViewCamera;
}) {
    return input.hostActive
        && input.mapProjectionEnabled
        && input.viewCamera === "development"
        && input.view !== "production";
}

/**
 * Development Camera обязана читать тот же frame, в котором сейчас находится
 * placement proxy. Иначе после render rebase камера фокусируется на scene-local
 * L, а authored Map gizmo остаётся в canonical C = L + R.
 */
export function resolveHeroPlacementDevelopmentAnchor(input: {
    localHeroPosition: Readonly<Vector3>;
    useMapFrame: boolean;
    localRenderToCanonicalWorldPosition: (
        local: Readonly<Vector3>,
        out: Vector3,
    ) => Vector3;
    out: Vector3;
}) {
    if (input.useMapFrame) {
        return input.localRenderToCanonicalWorldPosition(
            input.localHeroPosition,
            input.out,
        );
    }
    return input.out.copy(input.localHeroPosition);
}

export type HeroPlacementEditorOptions = {
    /** Scene-owner для proxy (обычно mainGroup приложения). */
    owner: Object3D;
    /** ЕДИНСТВЕННЫЙ app-host editable contract; второй TransformControls запрещён. */
    host: EditableTransformHost;
    /** `false` — героя ещё нет; `out` получает canonical world position. */
    getHeroCanonicalPosition: (out: Vector3) => boolean;
    /** Единственный WorldNavigationRuntime конвертирует proxy сцены в canonical. */
    localRenderToCanonicalWorldPosition: (
        local: Readonly<Vector3>,
        out: Vector3,
    ) => Vector3;
    /** Обратная проекция canonical target в текущий local/render frame. */
    canonicalWorldToLocalRenderPosition: (
        canonical: Readonly<Vector3>,
        out: Vector3,
    ) => Vector3;
    /** Видимая authored Map projection: оси XYZ, proxy в canonical координатах. */
    isMapMode: () => boolean;
    /**
     * Единая canonical-команда placement. Она не проходит через Debug Travel,
     * speed limiter или travel remainder. В Map proxy даёт canonical XYZ того
     * же target; в сцене — local/render XYZ.
     */
    moveHeroInWorld: (
        canonical: Readonly<Vector3>,
        event: HeroPlacementEditorEvent,
    ) => void;
};

/**
 * Единственный Hero Placement adapter поверх общего `BaseApp.editableTransformHost`
 * (документированное исключение WORLD_MAP_RULES «Hero Placement»). Гизмо двигает
 * proxy; живой Hero удерживается в canonical target и при Live, и при Paused
 * editor tick. Recipe start является отдельной authored-точкой и этим adapter-ом
 * не изменяется.
 */
export class HeroPlacementEditor {
    private _proxy: Group | null = null;
    private _marker: Mesh | null = null;
    private _requested = false;
    private _mapMode = false;
    private _releaseAdapter: (() => void) | null = null;
    private _releaseInteraction: (() => void) | null = null;
    private readonly _stateListeners = new Set<() => void>();
    private readonly _target = new Vector3();
    private readonly _heroScratch = new Vector3();
    private _dragTracking = false;
    private _lastInputAtMs = 0;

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
            onBegin: () => this._beginDrag(),
            onInput: () => this._input(),
            onCommit: () => this._commit(),
            onEnd: () => {
                this._readCanonicalTarget(this._target);
                this._options.moveHeroInWorld(this._target, {
                    phase: "release",
                    mapMode: this._mapMode,
                    editorDelta: 0,
                });
                this._dragTracking = false;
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

    /** Один owner может включаться из World Recipe, Quick или Debug Map. */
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

    /** Editor/placement tick до Hero physics; simulation delta для него не нужен. */
    tick(editorDelta: number) {
        if (!this.dragging || !this._dragTracking) return;
        this._readCanonicalTarget(this._target);
        this._options.moveHeroInWorld(this._target, {
            phase: "hold",
            mapMode: this._mapMode,
            editorDelta: Math.max(0, Number(editorDelta) || 0),
        });
    }

    private _beginDrag() {
        this._readCanonicalTarget(this._target);
        this._dragTracking = true;
        this._lastInputAtMs = this._nowMs();
        this._options.moveHeroInWorld(this._target, {
            phase: "begin",
            mapMode: this._mapMode,
            editorDelta: 0,
        });
    }

    private _input() {
        if (!this._dragTracking) return;
        const now = this._nowMs();
        const editorDelta = Math.max(
            1 / 240,
            Math.min(0.1, (now - this._lastInputAtMs) / 1000),
        );
        this._lastInputAtMs = now;
        this._readCanonicalTarget(this._target);
        this._options.moveHeroInWorld(this._target, {
            phase: "input",
            mapMode: this._mapMode,
            editorDelta,
        });
    }

    /** Кадровый sync: активация/оси/позиция proxy. Вызывается после Hero-симуляции. */
    update(camera: Camera) {
        const host = this._options.host;
        const hasHero = this._options.getHeroCanonicalPosition(this._heroScratch);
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
            // Frame гизмо следует контексту (Map canonical / scene local) —
            // переактивация тем же adapter-ом; target и requested не меняются.
            if (host.activeId === HERO_PLACEMENT_TRANSFORM_ID) {
                host.deactivate(HERO_PLACEMENT_TRANSFORM_ID, true);
            }
            this._mapMode = mapMode;
        }
        proxy.visible = true;
        if (!this.dragging) {
            if (this._mapMode) proxy.position.copy(this._heroScratch);
            else this._options.canonicalWorldToLocalRenderPosition(this._heroScratch, proxy.position);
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
        this._readCanonicalTarget(this._target);
        this._options.moveHeroInWorld(this._target, {
            phase: "commit",
            mapMode: this._mapMode,
            editorDelta: 0,
        });
        this._emitStateChange();
    }

    private _readCanonicalTarget(out: Vector3) {
        const proxy = this._ensureProxy();
        if (this._mapMode) return out.copy(proxy.position);
        return this._options.localRenderToCanonicalWorldPosition(proxy.position, out);
    }

    private _nowMs() {
        return typeof performance !== "undefined" ? performance.now() : Date.now();
    }

    private _emitStateChange() {
        this._stateListeners.forEach((listener) => listener());
    }
}

export default HeroPlacementEditor;
