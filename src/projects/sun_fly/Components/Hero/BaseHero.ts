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

export type HeroInputPulseState = {
    takeoffPressId: number;
    takeoffPressTime: number;
    takeoffPressWithShift: boolean;
    divePressId: number;
    divePressTime: number;
    divePressWithShift: boolean;
    forwardPressId: number;
    forwardPressTime: number;
};

export type HeroExternalInputState = {
    moveX?: number;
    moveZ?: number;
    downHeld?: boolean;
    jumpPressed?: boolean;
};

export class BaseHero extends Group {
    canvas: HTMLElement;
    camera: PerspectiveCamera;

    lightColors = [
        ["#D563FF", "#9B5AE8", "#639AFF", "#9B5AE8", "639AFF", "#5A67E8"],
        ["#FF0000", "#EB7236", "#FF250D", "#FFE930", "FF250D", "#EB7236"],
        ["#5EC5FF", "#1FBEFF", "#2C53FF", "#A1FF3B", "1FBEFF", "#A1FF3B"],
        ["#a0371f", "#6c0b8c", "#E80CCE", "#CC0DFF", "FF0061", "#E80CCE"]
    ];

    light_group: Group | null = null;
    light_group_help: Group | null = null;
    light_param = {
        enable: false,
        plane: new Vector3(10, 5, 10),
        col: 3,
        colI: 2.6,
        colD: 0
    };

    protected _keys: string[] = [];
    hasShift = false;
    protected _dir = new Vector3();
    protected _dir_s = new Vector3(-1, -1, -1);
    protected _externalDir = new Vector3();
    protected _frameInputDir = new Vector3();
    protected _externalInputActive = false;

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
    };
    private _isInputBound = false;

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

    private readonly _onWindowMouseMove = (event: MouseEvent) => {
        this.mouseMove(event.target, event.clientX, event.clientY);
    };

    private readonly _onWindowTouchMove = (event: TouchEvent) => {
        const touch = event.touches[0];
        if (!touch) return;
        this.mouseMove(event.target, touch.clientX, touch.clientY);
    };

    private readonly _onDocumentMouseMove = (event: MouseEvent) => {
        this.mouseMove(event.currentTarget, event.clientX, event.clientY);
    };

    private readonly _onDocumentTouchMove = (event: TouchEvent) => {
        const touch = event.touches[0];
        if (!touch) return;
        this.mouseMove(event.target, touch.clientX, touch.clientY);
    };

    private readonly _onWindowMouseDown = (event: MouseEvent) => {
        if (event.button !== 0) return;
        this.mouseMove(event.target, event.clientX, event.clientY, true);
    };

    private readonly _onWindowTouchStart = (event: TouchEvent) => {
        const touch = event.touches[0];
        if (!touch) return;
        this.mouseMove(event.target, touch.clientX, touch.clientY, true);
    };

    private readonly _onWindowMouseUp = (event: MouseEvent) => {
        if (event.button !== 0) return;
        this.mouseMove(event.target, event.clientX, event.clientY, false);
    };

    private readonly _onWindowTouchEnd = (event: TouchEvent) => {
        this.mouseMove(event.target, 0, 0, false);
    };

    private readonly _onContextMenu = (event: Event) => {
        if ((event as MouseEvent)?.cancelable) {
            event.preventDefault();
        }
    };

    constructor() {
        super();
    }

    protected initInput(canvas: HTMLElement, camera: PerspectiveCamera) {
        this.canvas = canvas;
        this.camera = camera;
        this.bindInput();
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

        document.addEventListener("keydown", this.onKeyDown);
        document.addEventListener("keyup", this.onKeyUp);
        document.addEventListener("contextmenu", this._onContextMenu);

        window.addEventListener("mousemove", this._onWindowMouseMove);
        window.addEventListener("touchmove", this._onWindowTouchMove);

        document.addEventListener("mousemove", this._onDocumentMouseMove);
        document.addEventListener("touchmove", this._onDocumentTouchMove);

        window.addEventListener("mousedown", this._onWindowMouseDown);
        window.addEventListener("touchstart", this._onWindowTouchStart);

        window.addEventListener("mouseup", this._onWindowMouseUp);
        window.addEventListener("touchend", this._onWindowTouchEnd);
    }

    protected unbindInput() {
        if (!this._isInputBound) return;
        this._isInputBound = false;

        document.removeEventListener("keydown", this.onKeyDown);
        document.removeEventListener("keyup", this.onKeyUp);
        document.removeEventListener("contextmenu", this._onContextMenu);

        window.removeEventListener("mousemove", this._onWindowMouseMove);
        window.removeEventListener("touchmove", this._onWindowTouchMove);

        document.removeEventListener("mousemove", this._onDocumentMouseMove);
        document.removeEventListener("touchmove", this._onDocumentTouchMove);

        window.removeEventListener("mousedown", this._onWindowMouseDown);
        window.removeEventListener("touchstart", this._onWindowTouchStart);

        window.removeEventListener("mouseup", this._onWindowMouseUp);
        window.removeEventListener("touchend", this._onWindowTouchEnd);
    }

    dispose() {
        this._clearLight();
        this.unbindInput();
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

        const w = this.canvas.parentElement.clientWidth;
        const h = this.canvas.parentElement.clientHeight;
        if (w <= 0 || h <= 0) return;

        this._timeEPoint = Date.now();
        this._cPoint.set(cX / w, cY / h);

        const pos = new Vector2(
            (cX / w) * 2 - 1,
            -(cY / h) * 2 + 1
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
    public setExternalInput(input: HeroExternalInputState | null) {
        if (!input) {
            this._externalDir.set(0, 0, 0);
            this._externalInputActive = false;
            return;
        }

        const moveX = Math.max(-1, Math.min(1, Number(input.moveX) || 0));
        const moveZ = Math.max(-1, Math.min(1, Number(input.moveZ) || 0));
        const downHeld = input.downHeld === true;

        this._externalDir.set(moveX, downHeld ? -1 : 0, moveZ);
        this._externalInputActive = Math.abs(moveX) > 0.0001
            || Math.abs(moveZ) > 0.0001
            || downHeld;

        if (input.jumpPressed === true) {
            this._inputPulseState.takeoffPressId += 1;
            this._inputPulseState.takeoffPressTime = Date.now();
            this._inputPulseState.takeoffPressWithShift = true;
            this._externalInputActive = true;
        }
    }

    get hasExternalInput() {
        return this._externalInputActive;
    }

    protected getFrameInputDir() {
        this._frameInputDir.copy(this._dir).add(this._externalDir);
        this._frameInputDir.x = Math.max(-1, Math.min(1, this._frameInputDir.x));
        this._frameInputDir.y = Math.max(-1, Math.min(1, this._frameInputDir.y));
        this._frameInputDir.z = Math.max(-1, Math.min(1, this._frameInputDir.z));
        return this._frameInputDir;
    }

    protected getFrameHasShift() {
        return this.hasShift || this._externalInputActive;
    }

    protected getInputPulseState() {
        return this._inputPulseState;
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
        if (this._shouldIgnoreKeyEvent(event.target)) return;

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
        const finalRadius = radius * lineScale;

        const direction = new Vector3().copy(to).sub(from);
        const position = new Vector3().copy(from).add(direction.clone().multiplyScalar(0.5));

        const geometry = new CylinderGeometry(finalRadius, finalRadius, direction.length(), 6);
        const material = new MeshBasicMaterial({
            visible: true,
            color
        });
        const cylinder = new Mesh(geometry, material);

        cylinder.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.clone().normalize());
        cylinder.position.copy(position);
        return cylinder;
    }

    protected _make_sphere(
        pos: Vector3,
        radius = 0.01,
        color: ColorRepresentation,
        left: boolean | null = null
    ) {
        const circleScale = Math.max(0.05, Number(options.base?.debugDraw?.circle_s) || 1);
        const finalRadius = radius * circleScale;
        const geometry = left == null
            ? new SphereGeometry(finalRadius)
            : left
                ? new SphereGeometry(finalRadius, 8, 6, Math.PI * 0.5, Math.PI, 0, Math.PI)
                : new SphereGeometry(finalRadius, 8, 6, Math.PI * 1.5, Math.PI, 0, Math.PI);

        const mesh = new Mesh(
            geometry,
            new MeshBasicMaterial({
                color: new Color(color)
            })
        );

        mesh.position.copy(pos);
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
