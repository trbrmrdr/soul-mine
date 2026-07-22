import { Camera, Vector3 } from "three";

import GameHudRoot from "../../../../base/input/GameHudRoot";
import { HERO_CAMERA_DEBUG_COLORS } from "./HeroCameraDebugColors";
import {
    HeroCameraBoneCandidate,
    HeroCameraBoneScope,
    HeroModel,
} from "./HeroModel";

import "./HeroCameraBonePicker.scss";

export type HeroCameraBonePickerTarget = "SOCKET" | "ACTOR_START" | "ACTOR_END";

type HeroCameraBonePickerCallbacks = {
    getSelectedBone: (target: HeroCameraBonePickerTarget) => string;
    onSelectBone: (target: HeroCameraBonePickerTarget, id: string) => void;
    onStateChange?: () => void;
};

type HeroCameraBoneMarker = {
    candidate: HeroCameraBoneCandidate;
    element: SVGGElement;
    line: SVGLineElement;
    visibleParentId: string | null;
    visible: boolean;
    x: number;
    y: number;
};

export type HeroCameraBonePickerSnapshot = {
    available: boolean;
    active: boolean;
    animationPaused: boolean;
    scope: HeroCameraBoneScope;
    target: HeroCameraBonePickerTarget;
    selectedBone: string;
    selectedLabel: string;
    mainCount: number;
    allCount: number;
    reason: string | null;
};

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Временный screen-space picker camera socket. Он монтируется в общий
 * GameHudRoot, не создаёт camera/input owner и не работает, пока скрыт.
 */
export class HeroCameraBonePicker {
    private readonly _root = document.createElement("div");
    private readonly _svg = document.createElementNS(SVG_NS, "svg");
    private readonly _lineLayer = document.createElementNS(SVG_NS, "g");
    private readonly _markerLayer = document.createElementNS(SVG_NS, "g");
    private readonly _markers = new Map<string, HeroCameraBoneMarker>();
    private readonly _allCandidates = new Map<string, HeroCameraBoneCandidate>();
    private readonly _worldPoint = new Vector3();
    private readonly _projectedPoint = new Vector3();
    private readonly _releaseMount: () => void;
    private _scope: HeroCameraBoneScope = "MAIN";
    private _target: HeroCameraBonePickerTarget = "SOCKET";
    private _active = false;
    private _pointerPickBound = false;
    private _pickPointerId: number | null = null;
    private _pickCandidateId: string | null = null;

    constructor(
        hud: GameHudRoot,
        private readonly _canvas: HTMLElement,
        private readonly _model: HeroModel,
        private readonly _callbacks: HeroCameraBonePickerCallbacks,
    ) {
        this._root.className = "hero-camera-bone-picker";
        this._root.hidden = true;
        this._root.style.setProperty("--hero-bone-idle", HERO_CAMERA_DEBUG_COLORS.springRig.focusTarget);
        this._root.style.setProperty("--hero-bone-hover", HERO_CAMERA_DEBUG_COLORS.springRig.operatorTarget);
        this._root.style.setProperty("--hero-bone-selected", HERO_CAMERA_DEBUG_COLORS.springRig.focusPoint);

        this._svg.classList.add("hero-camera-bone-picker__svg");
        this._svg.setAttribute("aria-label", "Camera bone picker (Выбор кости камеры)");
        this._svg.append(this._lineLayer, this._markerLayer);
        this._root.appendChild(this._svg);
        this._releaseMount = hud.mount("hero-camera-bone-picker", this._root);
    }

    get snapshot(): HeroCameraBonePickerSnapshot {
        const counts = this._model.getCameraBoneCounts();
        const selectedBone = this._callbacks.getSelectedBone(this._target);
        const selectedLabel = selectedBone
            ? this._model.getCameraBoneLabel(selectedBone) ?? `${selectedBone} · missing`
            : "Object origin";
        return {
            available: counts.all > 0,
            active: this._active,
            animationPaused: this._model.isAnimationPaused(),
            scope: this._scope,
            target: this._target,
            selectedBone,
            selectedLabel,
            mainCount: counts.main,
            allCount: counts.all,
            reason: counts.all > 0 ? null : "У загруженной модели нет доступного скелета",
        };
    }

    toggle(
        scope: HeroCameraBoneScope,
        target: HeroCameraBonePickerTarget = "SOCKET",
    ) {
        const counts = this._model.getCameraBoneCounts();
        if (counts.all === 0) {
            this.setActive(false);
            return;
        }
        if (this._active && this._scope === scope && this._target === target) {
            this.setActive(false);
            return;
        }
        this._scope = scope;
        this._target = target;
        this.setActive(true);
    }

    setActive(active: boolean) {
        const next = active === true && this._model.getCameraBoneCounts().all > 0;
        const resumedAnimation = !next && this._model.isAnimationPaused();
        if (resumedAnimation) this._model.setAnimationPaused(false);
        if (this._active === next) {
            if (next) this.refreshBones();
            else if (resumedAnimation) this._callbacks.onStateChange?.();
            if (next) this._bindPointerPick();
            else this._unbindPointerPick();
            return;
        }
        this._active = next;
        this._root.hidden = !next;
        if (next) {
            this._bindPointerPick();
            this.refreshBones();
        } else {
            this._unbindPointerPick();
            this._clearMarkers();
        }
        this._callbacks.onStateChange?.();
    }

    toggleAnimationPause() {
        if (!this._active || this._model.getCameraBoneCounts().all === 0) return;
        this._model.setAnimationPaused(!this._model.isAnimationPaused());
        this._callbacks.onStateChange?.();
    }

    clearSelection(target: HeroCameraBonePickerTarget = "SOCKET") {
        this._target = target;
        this._callbacks.onSelectBone(target, "");
        this._syncSelectedState();
        this._callbacks.onStateChange?.();
    }

    useObjectOrigin() {
        this.clearSelection("SOCKET");
    }

    getBoneLabel(id: string) {
        if (!id) return "Not selected";
        return this._model.getCameraBoneLabel(id) ?? `${id} · missing`;
    }

    refreshBones() {
        if (!this._active) {
            this._callbacks.onStateChange?.();
            return;
        }
        this._rebuildMarkers();
        this._callbacks.onStateChange?.();
    }

    update(camera: Camera) {
        if (!this._active || this._root.hidden || this._markers.size === 0) return;

        const canvasRect = this._canvas.getBoundingClientRect();
        const rootRect = this._root.getBoundingClientRect();
        if (canvasRect.width <= 0 || canvasRect.height <= 0 || rootRect.width <= 0 || rootRect.height <= 0) {
            return;
        }

        camera.updateMatrixWorld(true);
        // Обновляем иерархию один раз: All может содержать сотни костей, поэтому
        // отдельный getWorldPosition() с подъёмом по parent-chain для каждой
        // точки здесь недопустим.
        this._model.prepareCameraBoneFrame();
        this._markers.forEach((marker) => {
            marker.visible = false;
            if (!this._model.getCameraBoneWorldPosition(marker.candidate.id, this._worldPoint)) {
                marker.element.style.display = "none";
                marker.line.style.display = "none";
                return;
            }

            this._projectedPoint.copy(this._worldPoint).project(camera);
            const visible = this._projectedPoint.z >= -1
                && this._projectedPoint.z <= 1
                && this._projectedPoint.x >= -1.08
                && this._projectedPoint.x <= 1.08
                && this._projectedPoint.y >= -1.08
                && this._projectedPoint.y <= 1.08;
            marker.visible = visible;
            marker.element.style.display = visible ? "" : "none";
            if (!visible) {
                marker.line.style.display = "none";
                return;
            }

            marker.x = canvasRect.left - rootRect.left
                + (this._projectedPoint.x + 1) * 0.5 * canvasRect.width;
            marker.y = canvasRect.top - rootRect.top
                + (1 - this._projectedPoint.y) * 0.5 * canvasRect.height;
            marker.element.setAttribute("transform", `translate(${marker.x.toFixed(2)} ${marker.y.toFixed(2)})`);
        });

        this._markers.forEach((marker) => {
            const parent = marker.visibleParentId ? this._markers.get(marker.visibleParentId) : null;
            const lineVisible = marker.visible && parent?.visible === true;
            marker.line.style.display = lineVisible ? "" : "none";
            if (!lineVisible || !parent) return;
            marker.line.setAttribute("x1", parent.x.toFixed(2));
            marker.line.setAttribute("y1", parent.y.toFixed(2));
            marker.line.setAttribute("x2", marker.x.toFixed(2));
            marker.line.setAttribute("y2", marker.y.toFixed(2));
        });
        this._syncSelectedState();
    }

    dispose() {
        this._active = false;
        this._unbindPointerPick();
        this._model.setAnimationPaused(false);
        this._clearMarkers();
        this._releaseMount();
    }

    private _rebuildMarkers() {
        this._clearMarkers();
        const all = this._model.getCameraBoneCandidates("ALL");
        all.forEach((candidate) => this._allCandidates.set(candidate.id, candidate));

        const selected = this._callbacks.getSelectedBone(this._target);
        const visible = [...this._model.getCameraBoneCandidates(this._scope)];
        const selectedCandidate = selected ? this._allCandidates.get(selected) : null;
        if (selectedCandidate && !visible.some((candidate) => candidate.id === selectedCandidate.id)) {
            visible.push(selectedCandidate);
        }
        const visibleIds = new Set(visible.map((candidate) => candidate.id));

        visible.forEach((candidate) => {
            const line = document.createElementNS(SVG_NS, "line");
            line.classList.add("hero-camera-bone-picker__line");
            this._lineLayer.appendChild(line);

            const marker = document.createElementNS(SVG_NS, "g");
            marker.classList.add("hero-camera-bone-picker__marker");
            marker.dataset.boneId = candidate.id;
            marker.setAttribute("role", "button");
            marker.setAttribute("tabindex", "0");
            marker.setAttribute("aria-label", `Выбрать кость ${candidate.label}`);

            const hit = document.createElementNS(SVG_NS, "circle");
            hit.classList.add("hero-camera-bone-picker__hit");
            hit.setAttribute("r", "9");
            const point = document.createElementNS(SVG_NS, "circle");
            point.classList.add("hero-camera-bone-picker__point");
            point.setAttribute("r", "4");
            const label = document.createElementNS(SVG_NS, "text");
            label.classList.add("hero-camera-bone-picker__label");
            label.setAttribute("x", "10");
            label.setAttribute("y", "4");
            label.textContent = candidate.label;
            const title = document.createElementNS(SVG_NS, "title");
            title.textContent = candidate.label;
            marker.append(hit, point, label, title);

            const select = (event: Event) => {
                event.preventDefault();
                event.stopPropagation();
                this._selectBone(candidate.id);
            };
            marker.addEventListener("pointerdown", (event) => {
                event.stopPropagation();
            });
            // SVG <g> внутри pointer-transparent HUD не во всех браузерах
            // синтезирует click после pointer sequence. Pointerup остаётся
            // основным mouse/touch commit; click сохраняет keyboard/AT путь.
            marker.addEventListener("pointerup", select);
            marker.addEventListener("click", select);
            marker.addEventListener("keydown", (event) => {
                if (event.key === "Enter" || event.key === " ") select(event);
            });
            this._markerLayer.appendChild(marker);

            let visibleParentId = candidate.parentId;
            while (visibleParentId && !visibleIds.has(visibleParentId)) {
                visibleParentId = this._allCandidates.get(visibleParentId)?.parentId ?? null;
            }
            this._markers.set(candidate.id, {
                candidate,
                element: marker,
                line,
                visibleParentId,
                visible: false,
                x: 0,
                y: 0,
            });
        });
        this._syncSelectedState();
    }

    private _syncSelectedState() {
        const selected = this._callbacks.getSelectedBone(this._target);
        this._markers.forEach((marker, id) => {
            const active = id === selected;
            marker.element.classList.toggle("is-selected", active);
            marker.line.classList.toggle("is-selected", active);
            marker.element.setAttribute("aria-pressed", active ? "true" : "false");
        });
    }

    private _selectBone(id: string) {
        this._callbacks.onSelectBone(this._target, id);
        this._syncSelectedState();
        this._callbacks.onStateChange?.();
    }

    /**
     * HUD остаётся pointer-transparent вне самих точек. Capture-hit-test нужен
     * для SVG/browser-комбинаций, где pointer-events у вложенного <g> не
     * поднимает его над canvas: событие всё равно выбирает ближайшую видимую
     * кость и не доходит до camera controls.
     */
    private readonly _onPickPointerDown = (event: PointerEvent) => {
        if (!this._active || event.button !== 0 || this._pickPointerId !== null) return;
        const marker = this._findPointerMarker(event.clientX, event.clientY);
        if (!marker) return;
        this._pickPointerId = event.pointerId;
        this._pickCandidateId = marker.candidate.id;
        event.preventDefault();
        event.stopImmediatePropagation();
    };

    private readonly _onPickPointerUp = (event: PointerEvent) => {
        if (event.pointerId !== this._pickPointerId) return;
        const candidateId = this._pickCandidateId;
        const marker = this._findPointerMarker(event.clientX, event.clientY);
        this._pickPointerId = null;
        this._pickCandidateId = null;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (candidateId && marker?.candidate.id === candidateId) {
            this._selectBone(candidateId);
        }
    };

    private readonly _onPickPointerCancel = (event: PointerEvent) => {
        if (event.pointerId !== this._pickPointerId) return;
        this._pickPointerId = null;
        this._pickCandidateId = null;
        event.preventDefault();
        event.stopImmediatePropagation();
    };

    private _findPointerMarker(clientX: number, clientY: number) {
        const rect = this._root.getBoundingClientRect();
        const x = clientX - rect.left;
        const y = clientY - rect.top;
        const maxDistanceSq = 12 * 12;
        let best: HeroCameraBoneMarker | null = null;
        let bestDistanceSq = maxDistanceSq;
        this._markers.forEach((marker) => {
            if (!marker.visible) return;
            const dx = marker.x - x;
            const dy = marker.y - y;
            const distanceSq = dx * dx + dy * dy;
            if (distanceSq > bestDistanceSq) return;
            best = marker;
            bestDistanceSq = distanceSq;
        });
        return best;
    }

    private _bindPointerPick() {
        if (this._pointerPickBound) return;
        this._pointerPickBound = true;
        window.addEventListener("pointerdown", this._onPickPointerDown, true);
        window.addEventListener("pointerup", this._onPickPointerUp, true);
        window.addEventListener("pointercancel", this._onPickPointerCancel, true);
    }

    private _unbindPointerPick() {
        if (!this._pointerPickBound) return;
        this._pointerPickBound = false;
        window.removeEventListener("pointerdown", this._onPickPointerDown, true);
        window.removeEventListener("pointerup", this._onPickPointerUp, true);
        window.removeEventListener("pointercancel", this._onPickPointerCancel, true);
        this._pickPointerId = null;
        this._pickCandidateId = null;
    }

    private _clearMarkers() {
        this._markers.clear();
        this._allCandidates.clear();
        this._lineLayer.replaceChildren();
        this._markerLayer.replaceChildren();
    }
}
