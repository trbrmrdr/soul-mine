import {
    Camera,
    Group,
    Mesh,
    MeshBasicMaterial,
    Object3D,
    OctahedronGeometry,
    Vector3,
} from "three";

import type {
    EditableTransformAdapter,
    EditableTransformAxis,
    EditableTransformHost,
    EditableTransformMetadata,
} from "../../../../base/debug/EditableTransformHost";
import { WORLD_MAP_COLORS } from "./WorldMapGuiMeta";

export const WORLD_RECIPE_HERO_START_TRANSFORM_ID = "sunfly.world-recipe.hero-start";

const XYZ_AXES: readonly EditableTransformAxis[] = ["x", "y", "z"];

export const WORLD_RECIPE_HERO_START_METADATA: EditableTransformMetadata = {
    id: WORLD_RECIPE_HERO_START_TRANSFORM_ID,
    label: "Edit World start",
    operation: "move",
    valueKind: "world-position",
    space: "world",
    axes: XYZ_AXES,
    frame: "world (canonical recipe address)",
    anchor: "world_recipe.hero_start",
    live: true,
    commit: "drag-end",
    debugGate: "World Recipe ⌖ START",
    activationHint: "World Recipe ⌖ START",
    visibilityHint: "Редактирует только authored hero_start; текущий Hero не перемещается",
    color: WORLD_MAP_COLORS.heroStart,
};

export type WorldRecipeHeroStartEditorOptions = {
    /** Scene-owner для отдельного proxy; Map/debug geometry не является attach-целью. */
    owner: Object3D;
    /** Единственный app-host editable contract; второй TransformControls запрещён. */
    host: EditableTransformHost;
    /** Читает canonical authored `world_recipe.hero_start`. */
    getCanonicalPosition: (out: Vector3) => boolean;
    /** Записывает live XYZ in-place, без normalize/storage. */
    onInput: (canonical: Readonly<Vector3>) => void;
    /** Один normalize/save после фактического drag. */
    onCommit: (canonical: Readonly<Vector3>) => void;
    /** Scene local/render → canonical world. */
    localRenderToCanonicalWorldPosition: (
        local: Readonly<Vector3>,
        out: Vector3,
    ) => Vector3;
    /** Canonical world → scene local/render. */
    canonicalWorldToLocalRenderPosition: (
        canonical: Readonly<Vector3>,
        out: Vector3,
    ) => Vector3;
    /** Authored Map использует canonical XYZ; остальные виды — scene local XYZ. */
    isMapMode: () => boolean;
};

/**
 * Отдельный authored editor точки старта. Он делит один TransformControls host
 * с Current Hero placement, но никогда не двигает Hero и не attach-ится к
 * WorldMap marker/debug geometry.
 */
export class WorldRecipeHeroStartEditor {
    private _proxy: Group | null = null;
    private _marker: Mesh | null = null;
    private _requested = false;
    private _mapMode = false;
    private _releaseAdapter: (() => void) | null = null;
    private _releaseInteraction: (() => void) | null = null;
    private readonly _stateListeners = new Set<() => void>();
    private readonly _canonical = new Vector3();

    private readonly _adapter: EditableTransformAdapter;

    constructor(private readonly _options: WorldRecipeHeroStartEditorOptions) {
        const editor = this;
        this._adapter = {
            metadata: WORLD_RECIPE_HERO_START_METADATA,
            get object() {
                return editor._ensureProxy();
            },
            onInput: () => this._input(),
            onCommit: () => this._commit(),
        };
        this._releaseAdapter = this._options.host.registerAdapter(this._adapter);
        this._releaseInteraction = this._options.host.subscribeInteraction((state) => {
            // Один host допускает только один активный adapter. Чужой editor
            // снимает именно requested START, не создавая второй selection-state.
            if (
                this._requested
                && state.activeId !== null
                && state.activeId !== WORLD_RECIPE_HERO_START_TRANSFORM_ID
            ) {
                this._requested = false;
                if (this._proxy) this._proxy.visible = false;
                this._emitStateChange();
            }
        });
    }

    get requested() {
        return this._requested;
    }

    get guiMetadata() {
        return WORLD_RECIPE_HERO_START_METADATA;
    }

    get dragging() {
        return this._options.host.dragging
            && this._options.host.activeId === WORLD_RECIPE_HERO_START_TRANSFORM_ID;
    }

    setRequested(requested: boolean) {
        if (this._requested === requested) return;
        this._requested = requested;
        if (
            !requested
            && this._options.host.activeId === WORLD_RECIPE_HERO_START_TRANSFORM_ID
        ) {
            this._options.host.deactivate(WORLD_RECIPE_HERO_START_TRANSFORM_ID, true);
        }
        if (!requested && this._proxy) this._proxy.visible = false;
        this._emitStateChange();
    }

    subscribeState(listener: () => void) {
        this._stateListeners.add(listener);
        return () => this._stateListeners.delete(listener);
    }

    /** Кадровый sync frame/position. Requested сохраняется при Map On↔Off. */
    update(camera: Camera) {
        const host = this._options.host;
        const available = this._options.getCanonicalPosition(this._canonical);
        if (!this._requested || !available) {
            if (host.activeId === WORLD_RECIPE_HERO_START_TRANSFORM_ID) {
                host.deactivate(WORLD_RECIPE_HERO_START_TRANSFORM_ID, true);
            }
            if (this._proxy) this._proxy.visible = false;
            return;
        }

        const proxy = this._ensureProxy();
        const mapMode = this._options.isMapMode();
        if (mapMode !== this._mapMode) {
            if (host.activeId === WORLD_RECIPE_HERO_START_TRANSFORM_ID) {
                host.deactivate(WORLD_RECIPE_HERO_START_TRANSFORM_ID, true);
            }
            this._mapMode = mapMode;
        }

        proxy.visible = true;
        if (!this.dragging) {
            if (this._mapMode) proxy.position.copy(this._canonical);
            else {
                this._options.canonicalWorldToLocalRenderPosition(
                    this._canonical,
                    proxy.position,
                );
            }
        }
        if (host.activeId !== WORLD_RECIPE_HERO_START_TRANSFORM_ID) {
            host.activate(WORLD_RECIPE_HERO_START_TRANSFORM_ID, camera);
        } else {
            host.prepareRender(camera);
        }
    }

    dispose() {
        const host = this._options.host;
        if (host.activeId === WORLD_RECIPE_HERO_START_TRANSFORM_ID) {
            host.deactivate(WORLD_RECIPE_HERO_START_TRANSFORM_ID, true);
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

    private _input() {
        this._readCanonicalPosition(this._canonical);
        this._options.onInput(this._canonical);
        this._emitStateChange();
    }

    private _commit() {
        this._readCanonicalPosition(this._canonical);
        this._options.onCommit(this._canonical);
        this._emitStateChange();
    }

    private _readCanonicalPosition(out: Vector3) {
        const proxy = this._ensureProxy();
        if (this._mapMode) return out.copy(proxy.position);
        return this._options.localRenderToCanonicalWorldPosition(proxy.position, out);
    }

    private _ensureProxy() {
        if (this._proxy) return this._proxy;
        const proxy = new Group();
        proxy.name = "sunfly_world_recipe_hero_start_proxy";
        const marker = new Mesh(
            new OctahedronGeometry(0.16, 0),
            new MeshBasicMaterial({
                color: WORLD_MAP_COLORS.heroStart,
                depthTest: false,
                depthWrite: false,
                transparent: true,
                opacity: 0.94,
                wireframe: true,
            }),
        );
        marker.name = "sunfly_world_recipe_hero_start_marker";
        marker.frustumCulled = false;
        marker.renderOrder = 10002;
        proxy.add(marker);
        proxy.visible = false;
        this._options.owner.add(proxy);
        this._proxy = proxy;
        this._marker = marker;
        return proxy;
    }

    private _emitStateChange() {
        this._stateListeners.forEach((listener) => listener());
    }
}

export default WorldRecipeHeroStartEditor;
