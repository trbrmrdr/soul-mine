import { Camera, Group, Vector3 } from "three";
import { FolderApi } from "tweakpane";
import { OrbitControls } from "../../../helper/OrbitControls";
import options from "../options";
import { objV3Get } from "../../../helper/ThreeHelper";


function hasKeys(keys: string[], keysCode: string[]) {
    var retKey = []
    keys.forEach(key => {
        if (!retKey.includes(key) && keysCode.indexOf(key) != -1)
            retKey.push(key);
    });
    // console.log(retKey, keysCode)
    return retKey.length == keysCode.length;
}

export class Keyboard {

    reload = false;
    forceUpdate: boolean = false

    orbitControl: OrbitControls | null
    canvas: HTMLElement


    constructor(group: Group, canvas: HTMLElement) {
        // this.controlEnabled = false
        this.canvas = canvas;

        document.addEventListener('keydown', this.onKeyDown);
        document.addEventListener('keyup', this.onKeyUp);
        document.addEventListener("mousemove", (event) => {
            // if (this.controls.isLocked) {
            this.forceUpdate = true
            // }
        })


    }

    _keys: string[] = [];
    static hasShift = false;
    onKeyDown = event => {
        if (event.target !== document.body) return;
        // console.log(event.code)

        switch (event.code) {
            case 'ArrowUp':
            case 'KeyW':
                this._dir.z = 1;
                break;

            case 'ArrowLeft':
            case 'KeyA':
                this._dir.x = -1;
                break;

            case 'ArrowDown':
            case 'KeyS':
                this._dir.z = -1;
                break;

            case 'ArrowRight':
            case 'KeyD':
                this._dir.x = 1;
                break;
            case 'Space':
                this._dir.y = 1;
                break;

            case 'ControlLeft':
                this._dir.y = -1;
                break;

            case 'ShiftLeft':
                Keyboard.hasShift = true;
                break;

        }
        // console.log("down", event.code)
        this._keys.push(event.code);

        if (hasKeys(this._keys, ['ControlLeft', 'KeyC'])) {
            this._keys = [];
            if (options.clearCache()) {
                this.reload = true
                location.reload();
            }
        }

        if (hasKeys(this._keys, ['KeyD', 'KeyE', 'KeyB', 'KeyU', 'KeyG'])) {
            options.setDebugMode(!options.hasDebug);
        }
    }

    _dir = new Vector3();
    _timeAcive = new Vector3();
    _timeStart = new Vector3();

    onKeyUp = event => {
        switch (event.code) {
            case 'ArrowUp':
            case 'KeyW':
                this._dir.z = 0;
                break;

            case 'ArrowLeft':
            case 'KeyA':
                this._dir.x = 0;
                break;

            case 'ArrowDown':
            case 'KeyS':
                this._dir.z = 0;
                break;

            case 'ArrowRight':
            case 'KeyD':
                this._dir.x = 0;
                break;

            case 'Space':
                this._dir.y = 0;
                break;

            case 'ControlLeft':
                this._dir.y = 0;
                break;

            case 'ShiftLeft':
                Keyboard.hasShift = false;
                break;
        }


        // console.log("up", event.code)
        this._keys = this._keys.filter((value) => { return value != event.code });
    };


    static guiFolder: FolderApi | null = null
    initGUI() {
        Keyboard.guiFolder = options.gui.addFolder({ title: "KeyCamera", expanded: true });
        const _change = (ev) => { options.saveBase(); }
        Keyboard.guiFolder.addInput(options.base, 'speed', { label: "s_key_move", min: 0 }).on('change', _change);
    }

    _vector = new Vector3();
    update(delta: number) {
        if (!this.enabled) return;
        if(Keyboard.hasShift)return

        if (this.camera.type === "OrthographicCamera") {
            this.orbitControl.enableRotate = false;
        }

        // console.log('__check', this.camera.position, new Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion)););
        this.orbitControl.update();
        // console.log('__check', this.camera.position, new Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion));
        var distance = options.base.speed * delta;
        // var dist_earth = objV3Get(options.base.keybParams.speed).multiplyScalar(delta);

        // смореть THREE.PointerLockControls - там управление камерой

        const _addScaledVector = (vector, distance) => {
            // console.log(vector, distance)
            this.camera.position.addScaledVector(vector, distance);
            this.orbitControl.target.addScaledVector(vector, distance);
            this.orbitControl.update()
            // .from.position.addScaledVector(vector, distance);

        };

        if (this._dir.x != 0) {
            // startPush_x = this._direction.x==0?
            const _dist = distance * this._dir.x;
            this._vector.setFromMatrixColumn(this.camera.matrix, 0);

            _addScaledVector(this._vector, _dist);
        }

        //todo DELETE
        if (this.camera.type === 'OrthographicCamera') {
            if (this._dir.z != 0) {
                const _dist = distance * this._dir.z;

                _addScaledVector(new Vector3(0, 1, 0), _dist);
            }
        } else {

            if (this._dir.z != 0) {
                const _dist = distance * this._dir.z;

                this._vector.setFromMatrixColumn(this.camera.matrix, 0);
                this._vector.crossVectors(this.camera.up, this._vector);


                _addScaledVector(this._vector, _dist);
            }

            // valid_dir('y')
            if (
                this._dir.y != 0
                && Math.abs(this._dir.y) == Math.abs(this._timeAcive.y)
            ) {
            }

            if (this._dir.y != 0) {
                const _dist = distance * this._dir.y;

                // this._vector = new Vector3(0,1,0)

                _addScaledVector(new Vector3(0, 1, 0), _dist);
            }
        }

        // camera.getWorldDirection(tmp);
        // console.log(tmp)
    }

    //#################################

    get enabled() { return this.orbitControl !== null && this.orbitControl.enabled }
    set enabled(value) {

        if (this.orbitControl) this.orbitControl.enabled = value;
    }

    resetCamera() {
        this.orbitControl.reset();
    }

    camera: Camera | null
    setCamera(camera: Camera) {
        this.camera = camera;

        // if (this.orbitControl) {
        //     if (this.orbitControl.object === camera) return;
        //     this.orbitControl.dispose();
        // }

        // console.log('__set camera---', this.camera.position, new Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion));
        if (!this.orbitControl) this.orbitControl = new OrbitControls(camera, this.canvas);

        // this.orbitControl.target.copy(options.base.cameraPersp.target)
        // camera.position.copy(objV3Get(options.base.cameraPersp.position))

        this.orbitControl.zoomSpeed = 0.1
        // debugger
        this.orbitControl.reset(objV3Get(options.base.cameraPersp.targetOrbit), objV3Get(options.base.cameraPersp.position));
        // this.orbitControl.update()

        // console.log('__check_---final', this.camera.rotation,this.camera.position);


    }
}