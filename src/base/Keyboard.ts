import { Camera, OrthographicCamera, Vector3 } from "three";
import { OrbitControls } from "../helper/OrbitControls";
import BaseOptions from "./BaseOptions";
import { objV3Get } from "../helper/ThreeHelper";
import { PointerLockControls } from "three/examples/jsm/controls/PointerLockControls";


function hasKeys(keys: string[], keysCode: string[]) {
    var retKey = []
    keys.forEach(key => {
        if (keysCode.indexOf(key) != -1)
            retKey.push(key);
    });
    // console.log(retKey, keysCode)
    return retKey.length == keysCode.length;
}
export class Keyboard {

    reload = false;
    forceUpdate: boolean = false

    controls: OrbitControls | null
    domElement: HTMLElement
    options = BaseOptions
    constructor(domElement: HTMLElement, options: any) {
        this.options = options;
        this.domElement = domElement;

        document.addEventListener('keydown', this.onKeyDown);
        document.addEventListener('keyup', this.onKeyUp);
        document.addEventListener("mousemove", this.mouseMove)


    }

    dispose() {
        document.removeEventListener('keydown', this.onKeyDown);
        document.removeEventListener('keyup', this.onKeyUp);
        document.removeEventListener("mousemove", this.mouseMove);
        this.controls?.dispose();
    }

    _keys: string[] = [];
    static hasShift = false;
    onKeyDown = event => {
        if (event.target !== document.body) return;
        // console.log(event.code)

        switch (event.code) {
            case 'ArrowUp':
            case 'KeyW':
                this._direction.z = 1;
                break;

            case 'ArrowLeft':
            case 'KeyA':
                this._direction.x = -1;
                break;

            case 'ArrowDown':
            case 'KeyS':
                this._direction.z = -1;
                break;

            case 'ArrowRight':
            case 'KeyD':
                this._direction.x = 1;
                break;
            case 'Space':
                this._direction.y = 1;
                break;

            case 'ControlLeft':
                this._direction.y = -1;
                break;

            case 'ShiftLeft':
                Keyboard.hasShift = true;
                break;

        }

        this._keys = this._keys.filter((value) => { return value != event.code });
        this._keys.push(event.code);


        if (hasKeys(this._keys, ['ControlLeft', 'KeyC'])) {
            this._keys = [];
            if (this.options.clearCache()) {
                this.reload = true
                location.reload();
            }
        }

        // console.log(this._keys)
        if (
            hasKeys(this._keys, ['KeyD', 'KeyE', 'KeyB', 'KeyU', 'KeyG'])
            || hasKeys(this._keys, ['KeyI'])
        ) {
            this.options.setDebugMode(!this.options.hasDebug);
        }
    }

    _direction = new Vector3();

    mouseMove = event => {

        // if (this.controls.isLocked) {
        this.forceUpdate = true
        // }

    }
    onKeyUp = event => {
        switch (event.code) {
            case 'ArrowUp':
            case 'KeyW':
                this._direction.z = 0;
                break;

            case 'ArrowLeft':
            case 'KeyA':
                this._direction.x = 0;
                break;

            case 'ArrowDown':
            case 'KeyS':
                this._direction.z = 0;
                break;

            case 'ArrowRight':
            case 'KeyD':
                this._direction.x = 0;
                break;
            case 'ShiftLeft':
                Keyboard.hasShift = false;
                break;
        }

        // if (this.options.hasDebug) {
        switch (event.code) {
            case 'Space':
                this._direction.y = 0;
                break;

            case 'ControlLeft':
                this._direction.y = 0;
                break;
        }
        // }

        this._keys = this._keys.filter((value) => { return value != event.code });
        // console.log(this._keys, "up")
    };


    public stopMove() {
        this._direction = new Vector3();
        // this.isMoving = false;
    }


    _cEnable = true;
    get controlEnabled() { return this._cEnable }
    set controlEnabled(value) {
        this._cEnable = value
        if (this.controls)
            this.controls.enabled = value;
    }

    setCamera(camera: Camera) {
        // this.controls = new OrbitControls(this.camera, this.asciEfeffect.domElement);
        // this.controls = new OrbitControls(this.camera, document.getElementById("orbitControl"));
        // this.controls.zoomO=10
        // this.controls.autoRotateSpeed = 0.5;


        // this.controls = new PointerLockControls(this.camera, document.body);

        if (this.controls) {
            if (this.controls.object === camera) return;
            this.controls.dispose();
            this.controls = null;
        }
        if (!this.controlEnabled) return;
        this.controls = new OrbitControls(camera, this.domElement);
        // this.controls = new PointerLockControls(camera, this.domElement);

        //this.controls.enableDamping = true;
        //this.controls.minDistance = 0.1;
        //this.controls.maxDistance = 50;

        // this.orbitControl.target.copy(options.base.cameraPersp.target)
        // camera.position.copy(objV3Get(options.base.cameraPersp.position))
    }

    initPos() {
        this.controls.zoomSpeed = 0.1

        this.controls.reset(
            objV3Get(this.options.base.cameraPersp.targetOrbit),
            objV3Get(this.options.base.cameraPersp.position)
        );
    }
    _vector = new Vector3();
    update(camera: Camera, delta: number) {
        if (!this.controlEnabled) return;
        this.setCamera(camera);


        if (camera.type === "OrthographicCamera") {
            this.controls.enableRotate = false;
        }
        this.controls.update();

        var distance = this.options.base.speed * delta;

        // смореть THREE.PointerLockControls - там управление камерой

        const _addScaledVector = (vector, dist) => {
            camera.position.addScaledVector(vector, dist);
            this.controls.target.addScaledVector(vector, dist);
        };
        if (this._direction.x != 0) {
            const _dist = distance * this._direction.x;

            this._vector.setFromMatrixColumn(camera.matrix, 0);
            _addScaledVector(this._vector, _dist);
        }

        if (camera.type === 'OrthographicCamera') {
            if (this._direction.z != 0) {
                const _dist = distance * this._direction.z;

                _addScaledVector(new Vector3(0, 1, 0), _dist);
            }
        } else {
            if (this._direction.z != 0) {
                const _dist = distance * this._direction.z;

                this._vector.setFromMatrixColumn(camera.matrix, 0);

                this._vector.crossVectors(camera.up, this._vector);

                _addScaledVector(this._vector, _dist);
            }

            if (this._direction.y != 0) {
                const _dist = distance * this._direction.y;

                _addScaledVector(new Vector3(0, 1, 0), _dist);
            }
        }

        // camera.getWorldDirection(tmp);
        // console.log(tmp)

    }
}