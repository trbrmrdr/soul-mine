import {
    BufferGeometry,
    Color,
    ColorRepresentation,
    CylinderGeometry,
    Group,
    Line,
    Material,
    Mesh,
    MeshBasicMaterial,
    Object3D,
    PerspectiveCamera,
    PointLight,
    PointLightHelper,
    SphereGeometry,
    Vector2,
    Vector3
} from "three";

import { vec3ToVec2 } from "../../../../helper/ThreeHelper";
import { easeInSine, normalizePercent } from "../../../../helper/Easing";
import { options } from "../../options";
import { HERO_LIGHT_PALETTES } from "./HeroDebugColors";
import AppInputRouter, {
    AppInputSnapshot,
    AppInputSourceHandle,
} from "../../../../base/input/AppInputRouter";
import type { Keyboard, KeyboardKeySnapshot } from "../../../../base/Keyboard";

export const HERO_INPUT_ACTIONS = {
    primary: "sunfly.hero.primary",
    ascend: "sunfly.hero.ascend",
    dive: "sunfly.hero.dive",
    boost: "sunfly.hero.boost",
} as const;

export type HeroInputPulseState = {
    takeoffPressId: number;
    takeoffPressTime: number;
    takeoffPressWithShift: boolean;
    divePressId: number;
    divePressTime: number;
    divePressWithShift: boolean;
    forwardPressId: number;
    forwardPressTime: number;
    boostPressId: number;
    boostPressTime: number;
};

export type HeroExternalInputState = {
    moveX?: number;
    moveZ?: number;
    downHeld?: boolean;
    ascendHeld?: boolean;
    jumpPressed?: boolean;
    boostPressed?: boolean;
};

export type HeroInputMode = "disabled" | "external" | "interactive";

export function createHeroLightDefaults() {
    return {
        enable: false,
        plane: new Vector3(10, 5, 10),
        col: 3,
        colI: 2.6,
        colD: 0,
    };
}

export class BaseHero extends Group {
    canvas: HTMLElement;
    camera: PerspectiveCamera;

    lightColors = HERO_LIGHT_PALETTES;

    light_group: Group | null = null;
    light_group_help: Group | null = null;
    light_param = createHeroLightDefaults();

    protected _keys: string[] = [];
    hasShift = false;
    protected _dir = new Vector3();
    protected _dir_s = new Vector3(-1, -1, -1);
    protected _externalDir = new Vector3();
    protected _frameInputDir = new Vector3();
    protected _externalInputActive = false;
    private _externalMoveActive = false;
    private _inputRouter: AppInputRouter | null = null;
    private _ownsInputRouter = false;
    private _releaseInputReset: (() => void) | null = null;
    private _keyboard: Keyboard | null = null;
    private _releaseKeyboardInput: (() => void) | null = null;
    private _inputMode: HeroInputMode = "interactive";
    private readonly _externalInputSources = new Map<string, AppInputSourceHandle>();
    private _lastRouterPrimaryPressId = 0;
    private _lastRouterDivePressId = 0;
    private _lastRouterBoostPressId = 0;

    mousePoint = new Vector2();
    prevDown = false;
    protected _timeEPoint = -1;
    protected _timeSPoint = -1;
    protected _cPoint = new Vector2();
    protected _cPoint_prev = new Vector2();

    protected _vector = new Vector3();
    protected readonly _inputPulseState: HeroInputPulseState = {
        takeoffPressId: 0,
        takeoffPressTime: -1,
        takeoffPressWithShift: false,
        divePressId: 0,
        divePressTime: -1,
        divePressWithShift: false,
        forwardPressId: 0,
        forwardPressTime: -1,
        boostPressId: 0,
        boostPressTime: -1,
    };
    private _isInputBound = false;
    private _lookPointerId: number | null = null;
    private _nativeTouchPointerInputEnabled = true;

    private _shouldIgnoreKeyEvent(target: EventTarget | null) {
        
        const el = target instanceof HTMLElement ? target : null;
        if (!el) return false;

        if (el.isContentEditable) return true;
        if (el instanceof HTMLTextAreaElement) return true;
        if (el instanceof HTMLSelectElement) return true;
        if (el instanceof HTMLInputElement) {
            const type = (el.type || "text").toLowerCase();
            return !["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"].includes(type);
        }

        return false;
    }

    private readonly _onWindowPointerMove = (event: PointerEvent) => {
        if (event.pointerType !== "mouse" && event.pointerId !== this._lookPointerId) return;
        if (this._lookPointerId != null && event.pointerId !== this._lookPointerId) return;
        this.mouseMove(event.target, event.clientX, event.clientY);
    };

    private readonly _onWindowPointerDown = (event: PointerEvent) => {
        if (event.button !== 0 || this._lookPointerId != null) return;
        if (event.pointerType !== "mouse" && !this._nativeTouchPointerInputEnabled) return;
        if (options.isGuiTarget(event.target)) return;
        this._lookPointerId = event.pointerId;
        this.mouseMove(event.target, event.clientX, event.clientY, true);
    };

    private readonly _onWindowPointerUp = (event: PointerEvent) => {
        if (event.pointerId !== this._lookPointerId) return;
        this.mouseMove(event.target, event.clientX, event.clientY, false);
        this._lookPointerId = null;
    };

    private readonly _onWindowPointerCancel = (event: PointerEvent) => {
        if (event.pointerId !== this._lookPointerId) return;
        this._releasePointerInput(event.target);
        this._lookPointerId = null;
    };

    private readonly _resetPointerInput = () => {
        this._releasePointerInput();
        this._lookPointerId = null;
    };

    private readonly _resetLegacyInput = () => {
        this._keys.length = 0;
        this.hasShift = false;
        this._dir.set(0, 0, 0);
        this._dir_s.set(-1, -1, -1);
        this._resetPointerInput();
    };

    private readonly _onContextMenu = (event: Event) => {
        if ((event as MouseEvent)?.cancelable) {
            event.preventDefault();
        }
    };

    constructor() {
        super();
    }

    protected initInput(
        canvas: HTMLElement,
        camera: PerspectiveCamera,
        inputRouter: AppInputRouter | null = null,
        keyboard: Keyboard | null = null,
        inputMode: HeroInputMode = "interactive",
    ) {
        this.canvas = canvas;
        this.camera = camera;
        this._inputRouter = inputRouter ?? new AppInputRouter();
        this._ownsInputRouter = inputRouter == null;
        this._keyboard = keyboard;
        this._releaseInputReset = this._inputRouter.subscribeReset(this._resetLegacyInput);
        this._inputMode = inputMode;
        if (inputMode === "interactive") this.bindInput();
    }

    setInputMode(mode: HeroInputMode) {
        if (this._inputMode === mode) return;
        this._inputMode = mode;
        if (mode === "interactive") {
            this.bindInput();
        } else {
            this.unbindInput();
        }
        if (mode === "disabled") {
            this._externalInputActive = false;
            this._externalMoveActive = false;
            this._externalDir.set(0, 0, 0);
            this._frameInputDir.set(0, 0, 0);
        }
    }

    getInputMode(): HeroInputMode {
        return this._inputMode;
    }

    /**
     * Контекстный dual-stick становится единственным владельцем gameplay-touch.
     * Mouse drag остаётся доступным и не зависит от этого флага.
     */
    protected setNativeTouchPointerInputEnabled(enabled: boolean) {
        const next = enabled === true;
        if (this._nativeTouchPointerInputEnabled === next) return;
        this._nativeTouchPointerInputEnabled = next;
        if (!next && this._lookPointerId != null) this._resetPointerInput();
    }

    protected getLightAnchor(): Object3D | null {
        return null;
    }

    protected isLightHelperVisible(): boolean {
        return false;
    }

    protected _clearLight() {
        if (this.light_group) {
            this.light_group.removeFromParent();
            this.light_group = null;
        }
        if (this.light_group_help) {
            this.light_group_help.removeFromParent();
            this.light_group_help = null;
        }
    }

    protected _initLight() {
        const anchor = this.getLightAnchor();
        if (!this.parent || !anchor) return;

        this._clearLight();
        if (!this.light_param.enable) return;

        this.light_group = new Group();
        this.light_group_help = new Group();

        const planeX = this.light_param.plane.x;
        const planeY = this.light_param.plane.y;
        const planeZ = this.light_param.plane.z;

        const poss = [
            new Vector3(-planeX, planeY, -planeZ),
            new Vector3(planeX, planeY, -planeZ),
            new Vector3(-planeX, planeY, planeZ),
            new Vector3(planeX, planeY, planeZ)
        ];

        const colorSet = this.lightColors[this.light_param.col] || this.lightColors[0];

        const addPLight = (col: string, colI: number, colD: number, pos: Vector3) => {
            const light = new PointLight(col, colI, colD, 0);
            light.position.copy(pos);
            this.light_group?.add(light);

            if (this.isLightHelperVisible()) {
                this.light_group_help?.add(new PointLightHelper(light));
            }
        };

        addPLight(colorSet[0], this.light_param.colI, this.light_param.colD, poss[0]);
        addPLight(colorSet[1], this.light_param.colI, this.light_param.colD, poss[1]);
        addPLight(colorSet[2], this.light_param.colI, this.light_param.colD, poss[2]);
        addPLight(colorSet[3], this.light_param.colI, this.light_param.colD, poss[3]);

        anchor.add(this.light_group);
        this.parent.add(this.light_group_help);
    }

    protected bindInput() {
        if (this._isInputBound) return;
        this._isInputBound = true;

        if (this._keyboard) {
            this._hydrateKeyboardInput(this._keyboard);
            this._releaseKeyboardInput = this._keyboard.subscribeInput({
                onKeyDown: this.onKeyDown,
                onKeyUp: this.onKeyUp,
                onReset: this._resetLegacyInput,
            });
        }
        document.addEventListener("contextmenu", this._onContextMenu);

        window.addEventListener("pointermove", this._onWindowPointerMove);
        window.addEventListener("pointerdown", this._onWindowPointerDown);
        window.addEventListener("pointerup", this._onWindowPointerUp);
        window.addEventListener("pointercancel", this._onWindowPointerCancel);
    }

    protected unbindInput() {
        if (!this._isInputBound) return;
        this._isInputBound = false;

        if (this._keyboard) {
            this._releaseKeyboardInput?.();
            this._releaseKeyboardInput = null;
        }
        document.removeEventListener("contextmenu", this._onContextMenu);

        window.removeEventListener("pointermove", this._onWindowPointerMove);
        window.removeEventListener("pointerdown", this._onWindowPointerDown);
        window.removeEventListener("pointerup", this._onWindowPointerUp);
        window.removeEventListener("pointercancel", this._onWindowPointerCancel);
        this._resetLegacyInput();
    }

    dispose() {
        this._clearLight();
        this.unbindInput();
        this._externalInputSources.forEach((source) => source.dispose());
        this._externalInputSources.clear();
        this._releaseInputReset?.();
        this._releaseInputReset = null;
        if (this._ownsInputRouter) this._inputRouter?.dispose();
        this._inputRouter = null;
        this._keyboard = null;
    }

    private _hydrateKeyboardInput(keyboard: Keyboard) {
        const now = Date.now();
        const left = keyboard.getKeySnapshot("ArrowLeft").held || keyboard.getKeySnapshot("KeyA").held;
        const right = keyboard.getKeySnapshot("ArrowRight").held || keyboard.getKeySnapshot("KeyD").held;
        const forward = keyboard.getKeySnapshot("ArrowUp").held || keyboard.getKeySnapshot("KeyW").held;
        const backward = keyboard.getKeySnapshot("ArrowDown").held || keyboard.getKeySnapshot("KeyS").held;
        const lift = keyboard.getKeySnapshot("Space");
        const diveLeft = keyboard.getKeySnapshot("ControlLeft");
        const diveRight = keyboard.getKeySnapshot("ControlRight");
        const dive = diveLeft.held || diveRight.held ? (diveLeft.held ? diveLeft : diveRight) : this._newerKey(diveLeft, diveRight);
        const shiftLeft = keyboard.getKeySnapshot("ShiftLeft");
        const shiftRight = keyboard.getKeySnapshot("ShiftRight");

        this._dir.x = left === right ? 0 : left ? -1 : 1;
        this._dir.z = forward === backward ? 0 : forward ? 1 : -1;
        this._dir.y = lift.held === dive.held ? 0 : lift.held ? 1 : -1;
        this.hasShift = shiftLeft.held || shiftRight.held;
        if (this._dir.x !== 0) this._dir_s.x = now;
        if (this._dir.z !== 0) this._dir_s.z = now;

        // A short press may happen while the project loader is still creating
        // Hero. Preserve that edge once instead of requiring a second press.
        if (this._shouldReplayStartupPress(lift, now)) {
            this._inputPulseState.takeoffPressId += 1;
            this._inputPulseState.takeoffPressTime = lift.pressedAt;
            this._inputPulseState.takeoffPressWithShift = lift.shiftKey || this.hasShift;
        }
        if (this._shouldReplayStartupPress(dive, now)) {
            this._inputPulseState.divePressId += 1;
            this._inputPulseState.divePressTime = dive.pressedAt;
            this._inputPulseState.divePressWithShift = dive.shiftKey || this.hasShift;
        }

        const forwardPress = this._newerKey(
            keyboard.getKeySnapshot("ArrowUp"),
            keyboard.getKeySnapshot("KeyW"),
        );
        if (this._shouldReplayStartupPress(forwardPress, now)) {
            this._inputPulseState.forwardPressId += 1;
            this._inputPulseState.forwardPressTime = forwardPress.pressedAt;
        }
    }

    private _shouldReplayStartupPress(key: KeyboardKeySnapshot, now: number) {
        return key.pressId > 0 && (key.held || now - key.pressedAt <= 750);
    }

    private _newerKey(a: KeyboardKeySnapshot, b: KeyboardKeySnapshot) {
        return a.pressedAt >= b.pressedAt ? a : b;
    }

    protected _disposeObjectTree(obj: Object3D | null, removeFromParent = true) {
        if (!obj) return;

        if (removeFromParent) {
            obj.removeFromParent();
        }

        obj.traverse((it: Object3D) => {
            //@ts-ignore
            it.geometry?.dispose?.();

            //@ts-ignore
            const mat = it.material as Material | Material[] | undefined;
            if (!mat) return;

            if (Array.isArray(mat)) {
                mat.forEach((material) => material?.dispose?.());
                return;
            }

            mat.dispose?.();
        });

        obj.clear();
    }

    protected mouseMove(target: EventTarget | null, cX: number, cY: number, down: boolean | null = null) {
        if (!this.canvas?.parentElement || !this.camera) return;
        if (options.isGuiTarget(target)) {
            this._releasePointerInput(target);
            return;
        }

        const rect = this.canvas.getBoundingClientRect();
        const w = rect.width;
        const h = rect.height;
        if (w <= 0 || h <= 0) return;

        const localX = cX - rect.left;
        const localY = cY - rect.top;

        this._timeEPoint = Date.now();
        this._cPoint.set(localX / w, localY / h);

        const pos = new Vector2(
            (localX / w) * 2 - 1,
            -(localY / h) * 2 + 1
        );

        this.mousePoint.set(pos.x, pos.y);

        const vector = new Vector3(pos.x, pos.y, 0);
        const posS = vec3ToVec2(vector.unproject(this.camera));

        if (down === false) {
            this.prevDown = false;
            this.onUp(posS, target);
        }

        if (down === true) {
            this.prevDown = true;
            this.onDown(posS, target);
        }
        this.onMove(posS, target);
    }

    protected onUp(pos: Vector2, target?: EventTarget | null) { }
    protected onDown(pos: Vector2, target?: EventTarget | null) { }
    protected onMove(pos: Vector2, target?: EventTarget | null) { }
    public setExternalInput(input: HeroExternalInputState | null, sourceId = "external") {
        const source = this._getExternalInputSource(sourceId);
        if (!source) return;

        if (!input) {
            source.reset();
            source.setActive(false);
            return;
        }

        const moveX = Math.max(-1, Math.min(1, Number(input.moveX) || 0));
        const moveZ = Math.max(-1, Math.min(1, Number(input.moveZ) || 0));
        source.setActive(true);
        source.setMove(moveX, moveZ);
        source.setActionHeld(HERO_INPUT_ACTIONS.ascend, input.ascendHeld === true);
        source.setActionHeld(HERO_INPUT_ACTIONS.dive, input.downHeld === true);
        source.setActionHeld(HERO_INPUT_ACTIONS.primary, input.jumpPressed === true);
        source.setActionHeld(HERO_INPUT_ACTIONS.boost, input.boostPressed === true);
    }

    get hasExternalInput() {
        return this._externalInputActive;
    }

    protected getFrameInputDir() {
        if (this._inputMode === "disabled") {
            this._externalInputActive = false;
            this._externalMoveActive = false;
            return this._frameInputDir.set(0, 0, 0);
        }
        const snapshot = this._inputRouter?.sample() ?? null;
        const lookYawDelta = Number(snapshot?.lookYawDelta) || 0;
        const lookPitchDelta = Number(snapshot?.lookPitchDelta) || 0;
        const compositionPanXDelta = Number(snapshot?.compositionPanXDelta) || 0;
        const compositionPanYDelta = Number(snapshot?.compositionPanYDelta) || 0;
        const zoomDelta = Number(snapshot?.zoomDelta) || 0;
        this.onFrameLookInput(lookYawDelta, lookPitchDelta, zoomDelta);
        this.onFrameCompositionPanInput(compositionPanXDelta, compositionPanYDelta);
        const ascend = snapshot?.getAction(HERO_INPUT_ACTIONS.ascend);
        const dive = snapshot?.getAction(HERO_INPUT_ACTIONS.dive);
        const moveX = Math.max(-1, Math.min(1, Number(snapshot?.moveX) || 0));
        const moveZ = Math.max(-1, Math.min(1, Number(snapshot?.moveZ) || 0));
        const moveY = Math.max(-1, Math.min(1,
            (ascend?.held ? ascend.value : 0) - (dive?.held ? dive.value : 0),
        ));
        this._externalDir.set(moveX, moveY, moveZ);
        this._externalMoveActive = Math.abs(moveX) > 0.0001 || Math.abs(moveZ) > 0.0001;
        const actionPulseActive = this._syncRouterInputPulses(snapshot);
        this._externalInputActive = this._externalMoveActive
            || Math.abs(moveY) > 0.0001
            || Math.abs(lookYawDelta) > 0.0000001
            || Math.abs(lookPitchDelta) > 0.0000001
            || Math.abs(zoomDelta) > 0.0000001
            || actionPulseActive;

        if (this._inputMode === "interactive") {
            this._frameInputDir.copy(this._dir).add(this._externalDir);
        } else {
            this._frameInputDir.copy(this._externalDir);
        }
        this._frameInputDir.x = Math.max(-1, Math.min(1, this._frameInputDir.x));
        this._frameInputDir.y = Math.max(-1, Math.min(1, this._frameInputDir.y));
        this._frameInputDir.z = Math.max(-1, Math.min(1, this._frameInputDir.z));
        return this._frameInputDir;
    }

    protected getFrameHasShift() {
        // Горизонтальный Touch/XR использует тот же move-gate, что и Shift+WASD,
        // но отдельные Jump/Dive actions больше не притворяются Shift.
        if (this._inputMode === "disabled") return false;
        return (this._inputMode === "interactive" && this.hasShift) || this._externalMoveActive;
    }

    protected getInputPulseState() {
        return this._inputPulseState;
    }

    protected onFrameLookInput(_yawDelta: number, _pitchDelta: number, _zoomDelta: number) { }
    protected onFrameCompositionPanInput(_xDelta: number, _yDelta: number) { }

    private _getExternalInputSource(sourceId: string) {
        if (!this._inputRouter) return null;
        let source = this._externalInputSources.get(sourceId);
        if (source) return source;

        source = this._inputRouter.registerSource(sourceId, {
            active: false,
            priority: sourceId === "xr" ? 100 : 30,
            exclusiveWhenActive: sourceId === "xr",
            releaseGraceMs: 60,
        });
        this._externalInputSources.set(sourceId, source);
        return source;
    }

    private _syncRouterInputPulses(snapshot: Readonly<AppInputSnapshot> | null) {
        if (!snapshot) return false;
        const now = Date.now();
        let changed = false;

        const primary = snapshot.getAction(HERO_INPUT_ACTIONS.primary);
        if (primary.pressId !== this._lastRouterPrimaryPressId) {
            const delta = Math.max(1, primary.pressId - this._lastRouterPrimaryPressId);
            this._lastRouterPrimaryPressId = primary.pressId;
            this._inputPulseState.takeoffPressId += delta;
            this._inputPulseState.takeoffPressTime = now;
            this._inputPulseState.takeoffPressWithShift = true;
            changed = true;
        }

        const dive = snapshot.getAction(HERO_INPUT_ACTIONS.dive);
        if (dive.pressId !== this._lastRouterDivePressId) {
            const delta = Math.max(1, dive.pressId - this._lastRouterDivePressId);
            this._lastRouterDivePressId = dive.pressId;
            this._inputPulseState.divePressId += delta;
            this._inputPulseState.divePressTime = now;
            this._inputPulseState.divePressWithShift = false;
            changed = true;
        }

        const boost = snapshot.getAction(HERO_INPUT_ACTIONS.boost);
        if (boost.pressId !== this._lastRouterBoostPressId) {
            const delta = Math.max(1, boost.pressId - this._lastRouterBoostPressId);
            this._lastRouterBoostPressId = boost.pressId;
            this._inputPulseState.boostPressId += delta;
            this._inputPulseState.boostPressTime = now;
            changed = true;
        }
        return changed;
    }

    private _releasePointerInput(target: EventTarget | null = null) {
        if (!this.prevDown) return;
        this.prevDown = false;
        this.onUp(this.mousePoint.clone(), target);
    }

    protected onKeyDown = (event: KeyboardEvent) => {
        if (this._shouldIgnoreKeyEvent(event.target)) return;
        if (event.repeat) return;

        if (this.onKeyShortcut(event)) {
            if (!this._keys.includes(event.code)) {
                this._keys.push(event.code);
            }
            return;
        }

        switch (event.code) {
            case "ArrowUp":
            case "KeyW":
                this._dir.z = 1;
                if (this._dir_s.z === -1) this._dir_s.z = Date.now();
                this._inputPulseState.forwardPressId += 1;
                this._inputPulseState.forwardPressTime = Date.now();
                break;

            case "ArrowLeft":
            case "KeyA":
                this._dir.x = -1;
                if (this._dir_s.x === -1) this._dir_s.x = Date.now();
                this.onTurnLeft();
                break;

            case "ArrowDown":
            case "KeyS":
                this._dir.z = -1;
                if (this._dir_s.z === -1) this._dir_s.z = Date.now();
                break;

            case "ArrowRight":
            case "KeyD":
                this._dir.x = 1;
                if (this._dir_s.x === -1) this._dir_s.x = Date.now();
                this.onTurnRight();
                break;

            case "Space":
                this._dir.y = 1;
                this._inputPulseState.takeoffPressId += 1;
                this._inputPulseState.takeoffPressTime = Date.now();
                this._inputPulseState.takeoffPressWithShift = this.hasShift || event.shiftKey;
                break;

            case "ControlLeft":
            case "ControlRight":
                this._dir.y = -1;
                this._inputPulseState.divePressId += 1;
                this._inputPulseState.divePressTime = Date.now();
                this._inputPulseState.divePressWithShift = this.hasShift || event.shiftKey;
                break;

            case "ShiftLeft":
            case "ShiftRight":
                this.hasShift = true;
                break;
        }

        if (!this._keys.includes(event.code)) {
            this._keys.push(event.code);
        }
    };

    protected onKeyUp = (event: KeyboardEvent) => {
        switch (event.code) {
            case "ArrowUp":
            case "KeyW":
                if (this._dir.z === 1) {
                    this._dir.z = 0;
                    this._dir_s.z = -1;
                }
                break;

            case "ArrowLeft":
            case "KeyA":
                if (this._dir.x === -1) {
                    this._dir.x = 0;
                    this._dir_s.x = -1;
                }
                break;

            case "ArrowDown":
            case "KeyS":
                if (this._dir.z === -1) {
                    this._dir.z = 0;
                    this._dir_s.z = -1;
                }
                break;

            case "ArrowRight":
            case "KeyD":
                if (this._dir.x === 1) {
                    this._dir.x = 0;
                    this._dir_s.x = -1;
                }
                break;

            case "Space":
                if (this._dir.y === 1) {
                    this._dir.y = 0;
                }
                break;

            case "ControlLeft":
            case "ControlRight":
                if (this._dir.y === -1) {
                    this._dir.y = 0;
                }
                break;

            case "ShiftLeft":
            case "ShiftRight":
                this.hasShift = false;
                break;
        }

        this._keys = this._keys.filter((value) => value !== event.code);
    };

    protected onKeyShortcut(_event: KeyboardEvent) {
        return false;
    }

    protected onTurnLeft() { }
    protected onTurnRight() { }

    protected dir_prc(ts: number, now: number, ease = easeInSine) {
        return ease(normalizePercent(ts, 700, { now }));
    }

    protected _make_fline(
        _from: Vector3,
        _to: Vector3,
        color: ColorRepresentation,
        radius = 0.01,
        dPos: Vector3 | null = null
    ) {
        const from = dPos ? _from.clone().add(dPos) : _from;
        const to = dPos ? _to.clone().add(dPos) : _to;
        const lineScale = Math.max(0.05, Number(options.base?.debugDraw?.line_w) || 1);

        const direction = new Vector3().copy(to).sub(from);
        const position = new Vector3().copy(from).add(direction.clone().multiplyScalar(0.5));

        // Keep the canonical radius in geometry and apply DebugDraw as object
        // scale. Pooled camera gizmos can then update line_w live instead of
        // baking the value from their first frame forever.
        const geometry = new CylinderGeometry(radius, radius, direction.length(), 6);
        const material = new MeshBasicMaterial({
            visible: true,
            color
        });
        const cylinder = new Mesh(geometry, material);

        cylinder.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.clone().normalize());
        cylinder.position.copy(position);
        cylinder.scale.set(lineScale, 1, lineScale);
        return cylinder;
    }

    protected _make_sphere(
        pos: Vector3,
        radius = 0.01,
        color: ColorRepresentation,
        left: boolean | null = null
    ) {
        const circleScale = Math.max(0.05, Number(options.base?.debugDraw?.circle_s) || 1);
        const geometry = left == null
            ? new SphereGeometry(radius)
            : left
                ? new SphereGeometry(radius, 8, 6, Math.PI * 0.5, Math.PI, 0, Math.PI)
                : new SphereGeometry(radius, 8, 6, Math.PI * 1.5, Math.PI, 0, Math.PI);

        const mesh = new Mesh(
            geometry,
            new MeshBasicMaterial({
                color: new Color(color)
            })
        );

        mesh.position.copy(pos);
        mesh.scale.setScalar(circleScale);
        return mesh;
    }

    protected _make_line(
        _from: Vector3,
        _to: Vector3,
        color: ColorRepresentation,
        dPos: Vector3 | null = null
    ) {
        const from = dPos ? _from.clone().add(dPos) : _from;
        const to = dPos ? _to.clone().add(dPos) : _to;

        return new Line(
            new BufferGeometry().setFromPoints([from, to]),
            new MeshBasicMaterial({ color })
        );
    }

    protected _forceVisible(obj: Object3D) {
        obj.traverse((it: Object3D) => {
            //@ts-ignore
            const mat = it.material as Material | Material[] | undefined;
            if (!mat) return;
            if (Array.isArray(mat)) {
                mat.forEach((m) => { m.visible = true; });
            } else {
                mat.visible = true;
            }
        });
        return obj;
    }
}
