import { BufferAttribute, BufferGeometry, Camera, Color, ColorRepresentation, CylinderGeometry, Euler, Group, Line, LineBasicMaterial, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera, Plane, PointLight, Ray, SphereGeometry, Vector2, Vector3 } from "three";

import { options } from "../options";
import { FolderApi } from "tweakpane";

import { MorphMesh } from "./MorphMesh";


import { OrbitControls } from "../../../helper/OrbitControls";
import { objV3Get, vec3ToVec2 } from "../../../helper/ThreeHelper";
import { PI_HALF, RandFT } from "../../../helper/Math";
import { easeInQuint, easeOutQuad, easeOutQuint, ft, sinft, Vecor3Copy } from "../../../helper/Easing";

export class Hero extends Group {

    reload = false;

    //чисто пример кода - неиспользуется
    orbitControl: OrbitControls | null
    canvas: HTMLElement
    camera: PerspectiveCamera

    helperBox: {
        from: Mesh,
        to: Mesh;
    }

    confHero = {
        direction: new Vector3(),

        speed: new Vector3(0.3, 10., 0.3),

        earth: {
            friction: new Vector3()
        },
        air: {
            friction: new Vector3()
        },
        // fromPos: new Vector3(2, 0, 5),
        fromPos: new Vector3(),
        toPos: new Vector3(22, 0, -22)
    }
    confCamera = {
        enable: false,
        targetT: false,
        dPos: new Vector3(-.4, 0.4, 0),
        target: new Vector3(-.4, 0.4, 0),
        speed: 1,
        angleTarget: 0.34,
    }


    init(group: Group, canvas: HTMLElement, camera: PerspectiveCamera) {
        this.parent = group;
        this.canvas = canvas;
        this.camera = camera

        this._initLight()

        return this;
    }


    constructor() {
        super()

        this.confCamera = options.Read('confCamera', this.confCamera, true);
        this.confHero = options.Read('confHero', this.confHero, true);
        this.light_param = options.Read('hero_light_param', this.light_param, true);


        document.addEventListener('keydown', this.onKeyDown);
        document.addEventListener('keyup', this.onKeyUp);

        document.addEventListener('contextmenu', e => e?.cancelable && e.preventDefault());

        window.addEventListener('mousemove', (event) => { this.mouseMove(event.target, event.clientX, event.clientY); })
        window.addEventListener('touchmove', (event) => { this.mouseMove(event.target, event.touches[0].clientX, event.touches[0].clientY); })

        document.addEventListener('mousemove', (event) => { this.mouseMove(event.currentTarget, event.clientX, event.clientY); })
        document.addEventListener('touchmove', (event) => { this.mouseMove(event.target, event.touches[0].clientX, event.touches[0].clientY); })


        window.addEventListener('mousedown', (event) => { this.mouseMove(event.target, event.clientX, event.clientY, true); })
        window.addEventListener('touchstart', (event) => { this.mouseMove(event.target, event.touches[0].clientX, event.touches[0].clientY, true); })

        window.addEventListener('mouseup', (event) => { this.mouseMove(event.target, event.clientX, event.clientY, false); })
        window.addEventListener('touchend', (event) => { this.mouseMove(event.target, 0, 0, false); })



        this.helperBox = {
            from: new Mesh(
                new SphereGeometry(0.015),
                new MeshStandardMaterial({ color: "#ff0059" })
            ),
            to: new Mesh(
                new SphereGeometry(0.05),
                new MeshStandardMaterial({
                    color: "#4800ff",
                    transparent: true
                })
            )
        };
        // this.position.set(this.confHero.fromPos.x, this.confHero.fromPos.y, this.confHero.fromPos.z)

        this.helperBox.from.name = "helperBox_from"
        this.helperBox.from.castShadow = true;

        this.helperBox.from.position.set(this.confHero.fromPos.x, this.confHero.fromPos.y, this.confHero.fromPos.z)
        //@ts-ignore
        this.helperBox.from.avail = true;

        this.helperBox.to.name = "helperBox_to"
        this.helperBox.to.castShadow = true;
        this.helperBox.to.position.set(this.confHero.toPos.x, this.confHero.toPos.y, this.confHero.toPos.z)
        //@ts-ignore
        this.helperBox.to.avail = true;

        // console.log(this.confHero)
        // debugger



        this.add(
            this.helperBox.from,
            this.helperBox.to
        );

        this._chageHero()
        this._changeCamera()

    }

    dispose() {

    }


    colors = [
        [0xD563FF, 0x9B5AE8, 0x639AFF, 0x9B5AE8, 0x639AFF, 0x5A67E8],
        [0xFF0000, 0xEB7236, 0xFF250D, 0xFFE930, 0xFF250D, 0xEB7236],
        [0x5EC5FF, 0x1FBEFF, 0x2C53FF, 0xA1FF3B, 0x1FBEFF, 0xA1FF3B],
        [0xFF380D, 0xFF0061, 0xE80CCE, 0xCC0DFF, 0xFF0061, 0xE80CCE]
    ];

    light_group: Group = null;
    light_group_help: Group = null;
    light_param = {
        plane: new Vector3(10, 20, 10),

        col: 1,
        colI: 1.2, // Light Intensity
        colD: 40 // Light Distance
    }
    _initLight() {
        if (!this.parent) return;
        if (this.light_group) {
            this.light_group.removeFromParent();
            this.light_group_help.removeFromParent();
        }
        this.light_group = new Group();
        this.light_group_help = new Group();



        var planeX = this.light_param.plane.x;
        var planeY = this.light_param.plane.y;
        var planeZ = this.light_param.plane.z;

        var poss = [
            new Vector3(-planeX, planeY, -planeZ),
            new Vector3(planeX, planeY, -planeZ),
            new Vector3(-planeX, planeY, planeZ),
            new Vector3(planeX, planeY, planeZ),
            // new Vector3(planeY / 8, -planeY / 8, planeZ / 2),
            // new Vector3(planeY / 8, planeY / 8, planeZ / 2),
        ]

        const addPLight = (col, colI, colD, pos) => {
            var light = new PointLight(col, colI, colD);
            light.position.copy(pos);
            this.light_group.add(light);
            //@ts-ignore
            // this.light_group_help.add(new THREE.PointLightHelper(light));
        }
        addPLight(this.colors[this.light_param.col][0], this.light_param.colI, this.light_param.colD, poss[0])
        addPLight(this.colors[this.light_param.col][1], this.light_param.colI, this.light_param.colD, poss[1])
        addPLight(this.colors[this.light_param.col][2], this.light_param.colI, this.light_param.colD, poss[2])
        addPLight(this.colors[this.light_param.col][3], this.light_param.colI, this.light_param.colD, poss[3])

        // var light = new PointLight(this.colors[col][4], colI, colD);
        // light.position.copy(poss[4]);
        // this.helperBox.from.add(light);
        // var light = new PointLight(this.colors[col][5], colI, colD);
        // light.position.copy(poss[5]);
        // this.helperBox.from.add(light);

        this.helperBox.from.add(this.light_group);
        this.parent.add(this.light_group_help)
    }

    mousePoint = new Vector2();
    prevDown: boolean = false;
    _timeEPoint = -1
    _timeSPoint = -1;
    _cPoint = new Vector2()
    mouseMove(taregt, cX, cY, down: boolean | null = null) {
        // if (taregt !== this.canvas) return;

        const w = this.canvas.parentElement.clientWidth
        const h = this.canvas.parentElement.clientHeight
        // console.log(event.clientX, event.clientY, w, h)

        this._timeEPoint = Date.now();
        this._cPoint.set(cX / w, cY / h);

        const pos = new Vector2(
            (cX / w) * 2 - 1,
            -(cY / h) * 2 + 1)


        this.mousePoint.set(pos.x, pos.y);

        let vector = new Vector3(pos.x, pos.y, 0);
        const posS = vec3ToVec2(vector.unproject(this.camera));

        if (down === false) {
            this.onUp(posS);
        }

        if (down === true) {
            this.onDown(posS);
        }
        this.onMove(posS);

        // console.log(this._cPoint)

    }
    onUp(pos) { }
    onDown(pos) { }
    onMove(pos) { }


    static guiFolder: FolderApi | null = null

    graf = {
        valA: -1,
        valB: -1,
    }
    initGUI() {
        Hero.guiFolder = options.gui.addFolder({
            title: "Hero",
            // expanded: false
        });
        // Hero.guiFolder.addButton({ title: "copy in hero pos" }).on("click", () => {
        //     this.confCamera.enable = true;
        //     setTimeout(() => {
        //         options.base.cameraPersp.position = this.camera.position.clone();
        //         options.base.cameraPersp.target = new Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
        //         options.saveBase()

        //     }, 400);
        //     setTimeout(() => {
        //     }, 500);
        // })


        Hero.guiFolder.addButton({ title: "setCamero to Hero" }).on("click", () => {

            this.camera.zoom = 1;
            this.camera.position.copy(this.posCameraPhys);
            // console.log(this.posCameraPhys, pointC.pos);
            this.camera.lookAt(this.posHero);

            // this.camera.position.copy(this.posHero.clone().add(new Vector3(-1, 1, 0)));
            // this.camera.lookAt(this.posHero);
            // this.camera.zoom=1;

            // options.base.cameraPersp.position = this.posCameraPhys.clone();
            // options.base.cameraPersp.target = new Vector3(0, 0, -1).applyQuaternion(this.posCameraPhys.tar);

            // if (this.keyboard.orbitControl) {
            //     options.base.cameraPersp.target = this.keyboard.orbitControl.target.clone();
            // } else {
            //     options.base.cameraPersp.target = new Vector3(0, 0, -1).applyQuaternion(this.perspectCamera.quaternion);
            // }

        })
        // Hero.guiFolder.addInput(this.confHero, 'direction', { min: 0, step: 0.001 }).on('change', this._chageHero);
        Hero.guiFolder.addInput(this.confHero, 'speed', { min: 0, step: 0.001 }).on('change', this._chageHero);
        Hero.guiFolder.addInput(this.confHero.earth, 'friction', { label: "earth_fr", min: 0, step: 0.001 }).on('change', this._chageHero);


        Hero.guiFolder.addInput(this.confCamera, 'enable').on('change', (event) => {
            if (event.value == false) {

                // options.base.cameraPersp.position = this.camera.position.clone();
                // options.base.cameraPersp.rotation = new Vector3(
                //     this.camera.rotation.x,
                //     this.camera.rotation.y,
                //     this.camera.rotation.z
                // );

                // options.base.cameraPersp.target = new Vector3()//= new Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
                // options.base.cameraPersp.targetOrbit = new Vector3()//= this.keyboard.controls?.target;
                // options.saveBase()
            }
            this._changeCamera()
        });
        Hero.guiFolder.addInput(this.confCamera, 'targetT').on('change', this._changeCamera);


        Hero.guiFolder.addInput(this.confCamera, 'dPos', { step: 0.001 }).on('change', this._changeCamera);
        Hero.guiFolder.addInput(this.confCamera, 'target', { step: 0.001 }).on('change', this._changeCamera);
        Hero.guiFolder.addInput(this.confCamera, 'angleTarget', { min: 0., max: PI_HALF }).on('change', this._changeCamera);

        Hero.guiFolder.addInput(this.confCamera, 'speed', { min: 0, step: 0.001 }).on('change', this._changeCamera);

        Hero.guiFolder.addSeparator();
        const _light = () => {
            options.Set('hero_light_param', this.light_param);
            this._initLight()
        }
        Hero.guiFolder.addInput(this.light_param, 'plane', { min: 0, step: 0.01 }).on('change', _light);
        Hero.guiFolder.addInput(this.light_param, 'colI', { min: 0, step: 0.01 }).on('change', _light);
        Hero.guiFolder.addInput(this.light_param, 'colD', { min: 0, step: 1 }).on('change', _light);

        // options.gui.expanded = true;
        // options.gui.addMonitor(this.graf, 'valA', {
        //     view: 'graph',
        //     min: 0,
        //     max: +1,
        // });
        // options.gui.addMonitor(this.graf, 'valB', {
        //     view: 'graph',
        //     min: 0,
        //     max: +1,
        // });
    }


    _chageHero = () => {
        // debugger
        this.confHero.fromPos = this.posHero
        this.confHero = options.Set('confHero', this.confHero);
    }

    _tmpMesh: Object3D | null = null

    _make_fline = (_from: Vector3, _to: Vector3, color: ColorRepresentation, radius = 0.01, dPos = null) => {
        const from = dPos ? _from.clone().add(dPos) : _from
        const to = dPos ? _to.clone().add(dPos) : _to

        var direction = new Vector3().copy(to).sub(from);
        var position = new Vector3().copy(from).add(direction.clone().multiplyScalar(0.5));

        var geometry = new CylinderGeometry(radius, radius, direction.length(), 6);
        var material = new MeshBasicMaterial({
            visible: !this.confCamera.enable,
            color: color
        });
        var cylinder = new Mesh(geometry, material);

        // Поворачиваем цилиндр так, чтобы он смотрел вдоль направления между точками
        cylinder.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.clone().normalize());

        // Позиционируем цилиндр между точками
        cylinder.position.copy(position);
        return cylinder;
    }

    _make_sphere = (pos: Vector3, radius = 0.01, color: ColorRepresentation, left = null) => {
        var mesh = new Mesh(
            left == null ? new SphereGeometry(radius) :
                left == true ? new SphereGeometry(radius, 8, 6,
                    Math.PI * 0.5, Math.PI,
                    0, Math.PI) :
                    new SphereGeometry(radius, 8, 6,
                        Math.PI * 1.5, Math.PI,
                        0, Math.PI),
            new MeshBasicMaterial({
                color: new Color(
                    color
                ),
            }));
        mesh.position.copy(pos);
        return mesh;
    }

    _make_line = (_from: Vector3, _to: Vector3, color: ColorRepresentation, dPos = null) => {
        const from = dPos ? _from.clone().add(dPos) : _from
        const to = dPos ? _to.clone().add(dPos) : _to

        var cylinder = new Line(
            new BufferGeometry().setFromPoints([from, to]),
            new MeshBasicMaterial({ color: color })
        );
        return cylinder;
    }

    _changeCamera = () => {
        options.Set('confCamera', this.confCamera);

        if (this._tmpMesh) {
            this._tmpMesh.removeFromParent();
        }

        this._tmpMesh = new Group();
        this._tmpMesh.add(
            this._make_fline(
                new Vector3(),
                objV3Get(this.confCamera.dPos),
                "#55ff44", 0.01,
                this.posHero))

        //!!!!!!!! глобальные кординаты - так как камера в глобальных
        // this._tmpMesh.position.copy(this.posHero)

        this._tmpMesh.add(
            this._make_fline(
                objV3Get(this.confCamera.dPos),
                objV3Get(this.confCamera.dPos).add(objV3Get(this.confCamera.target)),
                "#b744ff", 0.012,
                this.posHero))

        this.add(this._tmpMesh);

    }

    _cur_posYRt
    _smooth = {
        timer_start: -1,
        pos_from_y: 0,
        pos_to_y: 0
    };

    _isEarth = false;
    _isJump = new EventPercent(800);
    _isDown = new EventPercent(600);
    setPos(posYRt: number, pos_to: Vector3 | null = null) {
        // console.log()
        // this.helperBox.from.position.copy(tar)
        const y = posYRt;
        //!!!!!!!!
        //так как изменение transform control идёт через объект
        if (y - 10 <= this.helperBox.from.position.y) {
            this._cur_posYRt = y;
        }

        if (pos_to) {
            //@ts-ignore
            this.helperBox.to.material.opacity = 0.8;
            this.helperBox.to.position.copy(pos_to)
        }
    }

    _smooth_update(delta: number) {
        if (!this._cur_posYRt) return;

        if (this._isJump.time_start != -1) {
            var prc = this._isJump.percent()
            if (prc >= 1) {
                this._isJump.stop()

                if (this._isDown.time_start == -1) {

                    this._isDown.start(
                        this.posHero.clone(),
                        this.posHero.clone().set(0, this._cur_posYRt, 0),
                        // this.posHero.clone().add(new Vector3(0, this.confHero.earth.friction.y, 0))
                    );
                }
            }
            var y = ft(this._isJump.pos_from.y, this._isJump.pos_to.y, prc, easeOutQuint)
            this.posHero.setY(y);
        }

        if (this._isDown.time_start != -1) {
            var prc = this._isDown.percent()
            if (prc >= 1) {
                this._isDown.stop()
            }
            var y = ft(this._isDown.pos_from.y, this._cur_posYRt, prc, easeOutQuint)
            this.posHero.setY(y);
        }

        if (this._isJump.time_start == -1 && this._isDown.time_start == -1) {

            // if (this._cur_posYRt < this.posHero.y) {
            //     this.posHero.setY(this.posHero.y - this.confHero.earth.friction.y * delta);
            // }

            this.posHero.setY(this._cur_posYRt);
        }

        if (this._cur_posYRt > this.posHero.y) {
            this.posHero.setY(this._cur_posYRt);
        }

    }

    get posHero() { return this.helperBox.from.position }

    _updateCamera(mesh: MorphMesh, camera: Camera, delta: number) {
        // console.log(options.keybParams.fromPos)
        //--------Saved
        // this.confHero.fromPos = this.posHero.clone()
        // this.confHero.toPos = this.helperBox.to.position.clone()

        this.posCamera = this.posHero.clone().add(objV3Get(this.confCamera.dPos));
        // _posCamera.y = this.confCamera.dPos.y;
        //----calculate sim phys
        if (!this.posCameraPhys) {
            this.posCameraPhys = this.posCamera.clone();
        }
        const _calcSimPhys = (posCamera = this.posCamera) => {
            const _target = posCamera.clone().sub(this.posCameraPhys);

            const _normal = _target.clone().normalize()
            const _length = _target.length();

            const _speed_t = Math.min(_length, _length * (delta * this.confCamera.speed))
            const _a = _normal.multiplyScalar(_speed_t)
            // console.log(_a, _dt)
            // console.log(_posCamera,this.posCamera, this.posCameraPhys, _a)
            this.posCameraPhys.add(_a)
        }


        const earthY = mesh.getPosMaxIn(this.posHero, this.posCamera);
        // console.log(this.posCameraPhys.y - earthY.y)
        // console.log(earthY.y)


        var fromCamera = new Vector3(this.posHero.x, this.posCamera.y, this.posHero.z);
        var plane: Plane = createPlaneFromPoints(this.posCamera, fromCamera);
        var intersectionPoint = findIntersectionPoint(this.posHero, earthY.maxY, plane);

        const maxPosCam = this.posCamera.clone();
        maxPosCam.y = Math.max(this.posCamera.y, intersectionPoint.y);
        _calcSimPhys(maxPosCam)
        // this.posCamera.copy(intersectionPoint)

        if (this.posCameraPhys.y < earthY.maxY.y) {
            this.posCameraPhys.y = earthY.maxY.y
        }

        // this.helperBox.to.position.copy(earthY.maxY)
        // this.helperBox.to.position.y = earthY.maxY.y;

        const calcDRotCam = (_posCamera/*  = this.posCamera */) => {
            var posCameraTarget = _posCamera.clone().add(objV3Get(this.confCamera.target))

            // //_____
            const tmp = this._cPoint.clone().multiplyScalar(2.).sub(new Vector2(1., 1.));
            var dAngle = this.confCamera.angleTarget;



            const _dSEnd = 1000.;
            const _elps = Date.now() - this._timeEPoint;


            var dtargetAngle = tmp.multiplyScalar(dAngle)

            if (!this.confCamera.targetT) {
                dtargetAngle = new Vector2();
            }

            // console.log(/* this._cPoint, tmp, */ dtargetAngle.y)

            var targetCam = new Vector3().subVectors(posCameraTarget, _posCamera);
            var rotationMatrix = new Matrix4().makeRotationAxis(targetCam.clone().normalize(), Math.PI * 0.5);

            var vectorAC = new Vector3().copy(targetCam).applyMatrix4(rotationMatrix);
            //___
            var rotationMatrixY = new Matrix4().makeRotationY(-dtargetAngle.x);
            var rotationMatrixZ = new Matrix4().makeRotationZ(-dtargetAngle.y);
            var combinedRotationMatrix = new Matrix4().multiplyMatrices(rotationMatrixZ, rotationMatrixY);
            vectorAC.applyMatrix4(combinedRotationMatrix);
            //___

            var pointC = _posCamera.clone().add(vectorAC);
            // var pointC = endPoint.clone();
            // var pointC = startPoint.clone().add(new Vector3(1.5, 0.5, 0,));
            return { pos: pointC, target: posCameraTarget };
        }
        //_____________________________
        var pointC = calcDRotCam(this.posCamera)
        var pointCPhys = calcDRotCam(this.posCameraPhys)

        if (this._teamplteObj) {
            this._teamplteObj.removeFromParent()
        }
        this._teamplteObj = new Group();



        this._teamplteObj.add(this._make_fline(this.posCamera, pointCPhys.pos, "#f2f269", 0.013));
        // this._teamplteObj.add(this._make_fline(this.posCamera, this.posCameraPhys, "#7769f2", 0.014));
        this._teamplteObj.add(this._make_fline(this.posCamera, this.posCameraPhys, "#7769f2", 0.014));
        this._teamplteObj.add(this._make_fline(this.posHero, earthY.maxY, "#0dd4cd", 0.014));
        this._teamplteObj.add(this._make_fline(this.posHero, maxPosCam, "#d40db9", 0.013));

        // earthY.arr.forEach(pos => {
        //     const mesh = new Mesh(
        //         new SphereGeometry(0.03),
        //         new MeshStandardMaterial({ color: "#59ff00" })
        //     );
        //     mesh.position.copy(pos)
        //     this._teamplteObj.add(mesh)
        // })

        this._tmpMesh.add(this._teamplteObj);
        //_____
        if (this.confCamera.enable) {
            // camera.position.copy(this.posCamera);
            camera.position.copy(this.posCameraPhys);
            // console.log(this.posCameraPhys, pointC.pos);
            camera.lookAt(pointC.pos);
            // camera.lookAt(pointCPhys.);
            // console.log(pointCPhys.target)

            // const target = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);

            //------############### pos mesh  action btn
        }
    }
    _cPoint_prev = new Vector2()

    _vector = new Vector3();
    _teamplteObj: Group | null = null

    posCamera = new Vector3();
    posCameraPhys: Vector3 | null = null;



    _tmp_mask: Group = null;
    _tmp_iter = 0;
    _delay = Date.now()

    _start_work = Date.now()
    update(morphMesh: MorphMesh, camera: Camera, delta: number) {

        //todo del
        this.light_group.rotation.set(0, ((Date.now() - this._start_work) * 0.001), 0);

        this._chageHero()
        this._changeCamera()
        //------###############update in mesh

        if (this.posCameraPhys) {
            //todo delete
            var cameraPos = this.posCamera.clone()
            morphMesh.tmpCameraPos = new Vector3(-cameraPos.x, -cameraPos.z, cameraPos.y).add(this.position).add(Vecor3Copy(this.confCamera.dPos).multiply(new Vector3(1, 1, 1)))
            morphMesh.tmpCameraPos = morphMesh.worldToLocal(morphMesh.tmpCameraPos)
            // var cameraPos = this.posHero.clone();
            // morphMesh.tmpCameraPos = new Vector3(cameraPos.x, -cameraPos.z, cameraPos.y).sub(this.position)
        }
        //____

        var posInMesh: Vector3 = morphMesh.getPosInMesh(this.posHero);
        // var pos_to = this.posHero.clone().add(new Vector3(0.4, 0, 0))
        // pos_to = morphMesh.getPosInMeshOne(pos_to);

        //__________
        // morphMesh.getPosInMesh(this.posHero);
        // this._tmp_mask?.removeFromParent();
        // this.add(this._tmp_mask = new Group());

        // if (morphMesh._intersec) {
        //     this._tmp_mask.add(this._make_fline(
        //         morphMesh._intersec,
        //         morphMesh._intersec.clone().add(new Vector3(0, 0.25, 0)),
        //         new Color("#246a74"),
        //         0.0013
        //     ));
        // }
        if (false) {
            // if (this.hasShift) {


            if (Date.now() - this._delay >= 600) {
                this._delay = Date.now();
                this._tmp_iter += 1;
            }
            // morphMesh.getPosInMesh(this.posHero);
            var groundPoint = [...morphMesh.groundPoints];
            if (groundPoint.length <= this._tmp_iter) {
                this._tmp_iter = 0;
            }
            this._tmp_mask?.removeFromParent();
            this.add(this._tmp_mask = new Group());



            this._tmp_mask.add(this._make_fline(
                morphMesh._raycaster.ray.origin,
                morphMesh._raycaster.ray.origin.clone().add(
                    morphMesh._raycaster.ray.direction.clone().multiplyScalar(options.shaderMat.amplitude * 2)
                ),
                new Color("#ff34ff"),
                0.001
            ))

            if (morphMesh._intersec) {
                this._tmp_mask.add(this._make_fline(
                    morphMesh._intersec,
                    morphMesh._intersec.clone().add(new Vector3(0, 0.25, 0)),
                    new Color("#246a74"),
                    0.0013
                ));
            }

            const count_sector = morphMesh.count_sector;
            const pos = this.posHero;
            var iter = -1;
            for (let y = 0; y < count_sector - 1; y++) {
                for (let x = 0; x < count_sector - 1; x++) {
                    const pointA = groundPoint[y * count_sector + x];
                    const pointB = groundPoint[y * count_sector + x + 1];
                    const pointC = groundPoint[(y + 1) * count_sector + x];
                    const pointD = groundPoint[(y + 1) * count_sector + x + 1];

                    var color = "#285619";
                    var radius = 0.009;
                    if (pos.x >= pointA.x && pos.x <= pointB.x) {
                        // if (pos.z >= pointD.z && pos.z <= pointA.z) {
                        color = "#4e18a6";
                        radius = 0.011;
                        // }
                    }

                    iter += 1;
                    if (morphMesh._iterSec.includes(iter)) {
                        color = "#4e18a6";
                        radius = 0.011;
                        this._tmp_mask.add(this._make_sphere(pointA, radius, color, true));
                        this._tmp_mask.add(this._make_sphere(pointB, radius, color, true));
                        this._tmp_mask.add(this._make_sphere(pointC, radius, color, true));
                    }
                    iter += 1;
                    if (morphMesh._iterSec.includes(iter)) {
                        color = "#39c719";
                        radius = 0.011;
                        this._tmp_mask.add(this._make_sphere(pointC, radius, color, false));
                        this._tmp_mask.add(this._make_sphere(pointB, radius, color, false));
                        this._tmp_mask.add(this._make_sphere(pointD, radius, color, false));
                    }

                    // this._tmp_mask.add(this._make_sphere(pointD, radius, color));
                }
            }
            // groundPoint.forEach(point => {
            //     this._tmp_mask.add(this._make_sphere(point, 0.006, "#a54f4f"));
            // })

            this._tmp_mask.add((() => {
                var mesh = new Mesh(
                    (() => {
                        const vertices = [];
                        const indices = [];
                        const width = morphMesh.count_sector;
                        const height = width;
                        const pixelPoints = groundPoint;

                        var a = 0;
                        for (let y = 0; y < height - 1; y++) {
                            for (let x = 0; x < width - 1; x++) {
                                // Индексы вершин текущего квадрата
                                const a_id = y * height + x;
                                const b_id = a_id + 1;
                                const c_id = (y + 1) * height + x;
                                const d_id = c_id + 1;

                                // Добавляем вершины квадрата в массив вершин
                                vertices.push(pixelPoints[a_id].x, pixelPoints[a_id].y, pixelPoints[a_id].z);
                                vertices.push(pixelPoints[b_id].x, pixelPoints[b_id].y, pixelPoints[b_id].z);
                                vertices.push(pixelPoints[c_id].x, pixelPoints[c_id].y, pixelPoints[c_id].z);
                                vertices.push(pixelPoints[d_id].x, pixelPoints[d_id].y, pixelPoints[d_id].z);
                                // Добавляем индексы вершин треугольников для текущего квадрата
                                indices.push(a, a + 1, a + 2); // Треугольник 1 (ABC)
                                indices.push(a + 2, a + 1, a + 3); // Треугольник 2 (BCD)
                                a += 4;
                            }
                        }
                        const verticesArray = new Float32Array(vertices);
                        const indicesArray = new Uint32Array(indices);
                        const geometry = new BufferGeometry();
                        geometry.setAttribute('position', new BufferAttribute(verticesArray, 3));
                        geometry.setIndex(new BufferAttribute(indicesArray, 1));

                        return geometry;
                    })(),
                    new MeshBasicMaterial({ color: new Color("#45ffff"), transparent: true, opacity: 0.8, }));

                mesh.position.set(0, 0, 0);
                return mesh;
            })());


        }
        if (this._tmpMesh) this._tmpMesh.visible = false;
        //__________
        this.setPos(posInMesh.y/* , pos_to */);
        this._smooth_update(delta);


        //TODO
        this._updateCamera(morphMesh, camera, delta);


        if (this.hasShift) {

            var dist_earth = objV3Get(this.confHero.speed).multiplyScalar(delta);

            const _addScaledVector = (vector: Vector3, distance) => {
                //  if (!this.confCamera.enable) return;
                // camera.position.addScaledVector(vector, distance);
                // this.orbitControl.target.addScaledVector(vector, distance);


                var scalV = vector.clone().multiplyScalar(distance);
                // console.log(scalV.x,scalV.y,scalV.z);
                // return;
                this.posHero.addScaledVector(vector, distance);

                // console.log(vector, distance)
            };

            if (this._dir.x != 0) {

                const _dist = dist_earth.x * this._dir.x;
                this._vector.setFromMatrixColumn(camera.matrix, 0);
                _addScaledVector(this._vector, _dist);
            }

            if (this._dir.z != 0) {

                const _dist = dist_earth.z * this._dir.z;

                this._vector.setFromMatrixColumn(camera.matrix, 0);
                this._vector.crossVectors(camera.up, this._vector);


                _addScaledVector(this._vector, _dist);
            }

            if (this._dir.y <= 0) {
                this._isJump.once = true;
            } else if (this._isJump.once) {
                this._isJump.once = false
                if (this._isJump.enable()) {
                    this._isJump.start(
                        this.posHero.clone(),
                        this.posHero.clone().add(new Vector3(0, this.confHero.speed.y, 0))
                    );
                }
            }
            /* if (this._dir.y != 0) {
                const _dist = dist_earth.y * this._dir.y;
                // this._vector = new Vector3(0,1,0)
                _addScaledVector(new Vector3(0, 1, 0), _dist);
            } */
            //------###############end  - pos mesh  action btn
        }


    }

    //#################################
    _keys: string[] = [];
    hasShift = false;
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
                this.hasShift = true;
                break;

        }
        // console.log("down", event.code)
        this._keys.push(event.code);

    }

    _dir = new Vector3();


    onKeyUp = event => {
        switch (event.code) {
            case 'ArrowUp':
            case 'KeyW':
                if (this._dir.z == 1)
                    this._dir.z = 0;
                break;

            case 'ArrowLeft':
            case 'KeyA':
                if (this._dir.x == -1)
                    this._dir.x = 0;
                break;

            case 'ArrowDown':
            case 'KeyS':
                if (this._dir.z == -1)
                    this._dir.z = 0;
                break;

            case 'ArrowRight':
            case 'KeyD':
                if (this._dir.x == 1)
                    this._dir.x = 0;
                break;

            case 'Space':
                if (this._dir.y == 1)
                    this._dir.y = 0;
                break;

            case 'ControlLeft':
                if (this._dir.y == 1)
                    this._dir.y = 0;
                break;

            case 'ShiftLeft':
                this.hasShift = false;
                break;
        }


        // console.log("up", event.code)
        this._keys = this._keys.filter((value) => { return value != event.code });
    };

}


class EventPercent {

    once = true

    duration = 800
    time_start = -1;

    constructor(duration: number = 800) {
        this.duration = duration
    }

    enable() {
        if (this.time_start == -1) return true;
        if (this.percent() >= 0.8) return true;
        return false;
    }
    percent() {
        return Math.min(1,
            (Date.now() - this.time_start) / this.duration
        );
    }
    pos_from: Vector3
    pos_to: Vector3

    start(from: Vector3, to: Vector3) {
        this.pos_from = from;
        this.pos_to = to;
        this.time_start = Date.now();
    }
    stop() {
        this.time_start = -1;
    }
}

function createPlaneFromPoints(A, B): Plane {
    // Вычисляем нормаль к плоскости, которая будет перпендикулярна AB
    var planeNormal = new Vector3().subVectors(B, A).normalize();
    // Создаем плоскость через точку A с вычисленной нормалью
    var plane = new Plane().setFromNormalAndCoplanarPoint(planeNormal, A);
    // Возвращаем созданную плоскость
    return plane;
}
function findIntersectionPoint(A, B, plane: Plane/* Normal, planeConstant */) {
    // Создаем луч из точки A в направлении B
    var ray = new Ray(A, B.clone().sub(A).normalize());

    // Создаем плоскость с заданным нормалью и константой
    // var plane = new Plane(planeNormal, planeConstant);

    // Ищем точку пересечения луча с плоскостью
    var intersectionPoint = new Vector3();
    ray.intersectPlane(plane, intersectionPoint);

    return intersectionPoint;
}