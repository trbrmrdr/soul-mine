import { AnimationAction, AnimationMixer, Camera, Group, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, Quaternion, SphereGeometry, Vector2, Vector3 } from "three";

import { options } from "../../options";
import { FolderApi } from "tweakpane";

import { MorphMesh } from "../MorphMesh/MorphMesh";
import { BaseHero } from "./BaseHero";


import { OrbitControls } from "../../../../helper/OrbitControls";
import { apply_KHR_Material, objV3Get } from "../../../../helper/ThreeHelper";
import { PI_HALF } from "../../../../helper/Math";
// import { USDZLoader } from "../../../../libs-extend/three-usdz-loader-main/src/USDZLoader";
// import { USDZInstance } from "../../../../libs-extend/three-usdz-loader-main/src/USDZInstance";

import { GLTF } from "three/examples/jsm/loaders/GLTFLoader";
import { addTexture, textures } from "../../../../base/TextureLoader";

export type MotionMode = "HERO_MOVE" | "WORLD_SCROLL";

export class Hero extends BaseHero {

    name: string = "Hero"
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
        world_motion: "WORLD_SCROLL" as MotionMode,
        // world_motion: "HERO_MOVE" as MotionMode,


        speed: new Vector3(0.3, 10., 0.3),

        // fromPos: new Vector3(2, 0, 5),
        fromPos: new Vector3(),
        toPos: new Vector3(22, 0, -22)
    }
    confCamera = {
        enable: false,
        radius: 1.2,
        // Техническое поле для совместимости с MorphMesh.uniforms.confCamera_target.
        target: new Vector3(),
        param: {
            yaw: Math.PI * 0.2,
            pitch: 0.18,
        }
    }
    readonly confCameraConst = {
        rotateSpeed: 2.2,
        pitchMin: -0.7,
        pitchMax: 1.2,
        followSpeed: 10,
        radiusStep: 0.15,
        radiusMin: 0.1,
        radiusMax: 24,
    } as const

    confModel = {
        position: new Vector3(0, 0.5, 0),
        rotation: new Vector3(0, PI_HALF, 0),
        scale: 4,
        focusOffset: new Vector3(0, 0, 0),
    }
    private readonly _surfaceProbeDistance = 0.18;
    private _surfaceQueryId = -1;
    private readonly _surfaceQueryPoints = [
        new Vector3(),
        new Vector3(),
        new Vector3(),
        new Vector3(),
        new Vector3(),
    ];
    private readonly _surfaceNormal = new Vector3(0, 1, 0);
    private readonly _surfaceUp = new Vector3(0, 1, 0);
    private readonly _surfaceTiltTarget = new Quaternion();
    private readonly _surfaceTiltCurrent = new Quaternion();
    private readonly _surfaceAlignRoot = new Group();
    private readonly _surfaceTiltSmooth = 10;

    

    private _cameraIsDragging = false;
    private _cameraDragPoint = new Vector2();
    
    private _isWheelBound = false;
    private _modelScene: Object3D | null = null;

    // heroModel: USDZInstance = null;
    init(group: Group, canvas: HTMLElement, camera: PerspectiveCamera) {
        this.parent = group;
        this.initInput(canvas, camera);
        this._bindWheel();

        this._initLight()


        return this;
    }

    mixer: AnimationMixer
    object: Object3D
    loadModel(object: Object3D) {
        // return;
        this.object = object;

        //@ts-ignore
        this._modelScene = object.scene;
        this._applyModelTransform();

        //@ts-ignore
        this._surfaceAlignRoot.add(object.scene);

        this.mixer = new AnimationMixer(this.object);
        this.object.animations.forEach(anim => {
            this.animationActions[anim.name] = this.mixer.clipAction(anim, this.helperBox.from);
        })

        this.setAction()

        // // console.log(object.animations)
        // var action = this.mixer.clipAction(object.animations[1], this.helperBox.from);
        // action.play();

        // const loader = new USDZLoader();

        // new FileLoader().load("assets/Common_Kingfisher.usdz", async (data) => {
        //     // const blob = new Blob([data], { type: 'application/octet-stream' });

        //     // // Создаем URL для Blob
        //     // const url = URL.createObjectURL(blob);

        //     //@ts-ignore
        //     this.heroModel = await loader.loadFile("Common_Kingfisher.usdz", data, this.parent as Group);
        // })
    }


    constructor() {
        super()

        this.confCamera = options.Read('confCamera', this.confCamera, true);
        this.confHero = options.Read('confHero', this.confHero, true);
        this.light_param = options.Read('hero_light_param', this.light_param, true);
        this.confModel = options.Read('hero_confModel', this.confModel, true);
        this.confCamera.radius = Math.min(this.confCameraConst.radiusMax, Math.max(this.confCameraConst.radiusMin, Number(this.confCamera.radius) || 1.2));
        this.confCamera.target = objV3Get(this.confCamera.target);
        this.confCamera.param = {
            yaw: Number.isFinite(Number(this.confCamera?.param?.yaw)) ? Number(this.confCamera.param.yaw) : Math.PI * 0.2,
            pitch: Number.isFinite(Number(this.confCamera?.param?.pitch)) ? Number(this.confCamera.param.pitch) : 0.18,
        };



        this.helperBox = {
            from: new Mesh(
                new SphereGeometry(0.015),
                new MeshStandardMaterial({
                    color: "#ff0059",
                    transparent: true
                })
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
        // Отдельный контейнер нужен, чтобы наклонять модель по нормали поверхности,
        // не вращая сам helper и привязанный к нему debug/light.
        this.helperBox.from.add(this._surfaceAlignRoot);

        this._chageHero()
        this._changeCamera()
        this._syncDebugVisibility();

    }

    dispose() {
        this._unbindWheel();
        super.dispose();
        // this.heroModel?.clear()
    }

    private _bindWheel() {
        if (this._isWheelBound) return;
        this._isWheelBound = true;
        window.addEventListener("wheel", this._onWheelCamera, { passive: false });
    }

    private _unbindWheel() {
        if (!this._isWheelBound) return;
        this._isWheelBound = false;
        window.removeEventListener("wheel", this._onWheelCamera);
    }

    private readonly _onWheelCamera = (event: WheelEvent) => {
        if (!this.confCamera.enable) return;

        const delta = Math.sign(event.deltaY);
        if (delta === 0) return;

        const next = this.confCamera.radius + delta * this.confCameraConst.radiusStep;
        this.confCamera.radius = Math.min(this.confCameraConst.radiusMax, Math.max(this.confCameraConst.radiusMin, next));
        this._changeCamera();
        event.preventDefault();
    };

    private _getFocusPoint() {
        return this.posHero.clone().add(objV3Get(this.confModel.focusOffset));
    }

    private _isDebugExpanded() {
        return !!Hero.guiFolder?.expanded;
    }

    private _syncDebugVisibility() {
        const show = this._isDebugExpanded();
        this.helperBox.from.visible = true;
        //@ts-ignore
        this.helperBox.from.material.opacity = show ? 1 : 0;
        this.helperBox.to.visible = show;
        //@ts-ignore
        this.helperBox.to.material.opacity = show ? 1 : 0;
        if (this._tmpMesh) {
            this._tmpMesh.visible = show;
        }
        if (!show && this._surfaceDebugObj) {
            this._surfaceDebugObj.removeFromParent();
            this._surfaceDebugObj = null;
        }
    }

    private _applyModelTransform() {
        if (!this._modelScene) return;
        const pos = objV3Get(this.confModel.position);
        const rot = objV3Get(this.confModel.rotation);
        const scale = Math.max(0.001, Number(this.confModel.scale) || 1);

        this._modelScene.position.copy(pos);
        this._modelScene.rotation.set(rot.x, rot.y, rot.z);
        this._modelScene.scale.set(scale, scale, scale);
    }


    protected getLightAnchor(): Object3D | null {
        return this.helperBox?.from ?? null;
    }

    protected isLightHelperVisible(): boolean {
        return !!Hero.guiFolder?.expanded;
    }

    static guiFolder: FolderApi | null = null

    initGUI() {
        Hero.guiFolder = options.gui.addFolder({
            title: "Hero",
            expanded: false
        }).on("fold", () => {
            this._initLight()
            this._syncDebugVisibility();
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
            const focus = this._getFocusPoint();
            const posCamera = this.posCameraPhys ?? this.posCamera ?? this._calcOrbitCameraPos(focus);
            this.camera.position.copy(posCamera);
            this.camera.lookAt(focus);
            // this.camera.lookAt(this.helperBox.from.localToWorld(new Vector3()));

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
        Hero.guiFolder.addInput(this.confHero, 'world_motion', {
            options: {
                HERO_MOVE: "HERO_MOVE",
                WORLD_SCROLL: "WORLD_SCROLL",
            }
        }).on('change', () => this._chageHero);

        Hero.guiFolder.addInput(this.confHero, 'speed', { min: 0, step: 0.001 }).on('change', this._chageHero);



        Hero.guiFolder.addInput(this.confCamera, 'enable').on('change', (event) => {
            if (event.value == false) {
                this._cameraIsDragging = false;
            }
            this._changeCamera()
        });
        Hero.guiFolder.addInput(this.confCamera, 'radius', {
            min: this.confCameraConst.radiusMin,
            max: this.confCameraConst.radiusMax,
            step: 0.01
        }).on('change', () => this._changeCamera());
        Hero.guiFolder.addInput(this.confModel, 'focusOffset', { step: 0.01 }).on('change', this._changeModel);

        Hero.guiFolder.addSeparator();
        Hero.guiFolder.addInput(this.confModel, 'position', { step: 0.01 }).on('change', this._changeModel);
        Hero.guiFolder.addInput(this.confModel, 'rotation', { step: 0.01 }).on('change', this._changeModel);
        Hero.guiFolder.addInput(this.confModel, 'scale', { min: 0.001, step: 0.01 }).on('change', this._changeModel);

        Hero.guiFolder.addSeparator();
        const _light = () => {
            options.Set('hero_light_param', this.light_param);
            this._initLight()
        }
        Hero.guiFolder.addInput(this.light_param, 'enable').on('change', _light);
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
        this._syncDebugVisibility();
    }


    _chageHero = () => {
        // debugger
        this.confHero.fromPos = this.posHero
        this.confHero = options.Set('confHero', this.confHero);
    }

    _changeModel = () => {
        this.confModel.scale = Math.max(0.001, Number(this.confModel.scale) || 1);
        this.confModel = options.Set('hero_confModel', this.confModel);
        this._applyModelTransform();
        this._changeCamera();
    }

    _calcMoveVector(camera: Camera, delta: number) {
        const now = Date.now();
        const move = new Vector3();
        const dist = objV3Get(this.confHero.speed).multiplyScalar(delta);

        if (this._dir_s.x != -1) {
            const right = new Vector3().setFromMatrixColumn(camera.matrix, 0);
            const d = dist.x * (this._dir.x * this.dir_prc(this._dir_s.x, now));
            move.addScaledVector(right, d);
        }

        if (this._dir_s.z != -1) {
            const forward = new Vector3().setFromMatrixColumn(camera.matrix, 0);
            forward.crossVectors(camera.up, forward);
            const d = dist.z * (this._dir.z * this.dir_prc(this._dir_s.z, now));
            move.addScaledVector(forward, d);
        }

        if (this._dir.y != 0) {
            move.y += dist.y * this._dir.y;
        }

        return move;
    }

    _surfaceDebugObj: Group | null = null
    _updateSurfaceDebug(camera: Camera, delta: number, intersection: Vector3, normal: Vector3) {
        if (!this._isDebugExpanded()) {
            if (this._surfaceDebugObj) {
                this._surfaceDebugObj.removeFromParent();
                this._surfaceDebugObj = null;
            }
            return;
        }

        if (this._surfaceDebugObj) {
            this._surfaceDebugObj.removeFromParent();
        }
        this._surfaceDebugObj = new Group();

        // Показываем точку пересечения героя с поверхностью через helperBox
        this.helperBox.to.position.copy(intersection);
        //@ts-ignore
        this.helperBox.to.material.opacity = 0.95;

        const heroPos = this.posHero.clone();
        const heroTop = heroPos.clone().add(new Vector3(0, 0.18, 0));
        const moveVector = this._calcMoveVector(camera, delta).multiplyScalar(32);
        const moveTo = heroTop.clone().add(moveVector);

        this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(intersection, 0.045, "#30e3ff")));
        this._surfaceDebugObj.add(this._forceVisible(this._make_fline(intersection, intersection.clone().add(new Vector3(0, 0.3, 0)), "#30e3ff", 0.0055)));
        this._surfaceDebugObj.add(this._forceVisible(this._make_fline(intersection, heroTop, "#3afc78", 0.006)));
        this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(heroTop, 0.022, "#3afc78")));

        if (moveVector.lengthSq() > 0.0000001) {
            this._surfaceDebugObj.add(this._forceVisible(this._make_fline(heroTop, moveTo, "#ffd047", 0.0085)));
            this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(moveTo, 0.028, "#ffd047")));
        }

        const surfaceNormal = normal.clone().multiplyScalar(0.4);
        this._surfaceDebugObj.add(this._forceVisible(
            this._make_line(intersection, intersection.clone().add(surfaceNormal), "#2f62ff")
        ));

        this.add(this._surfaceDebugObj);
    }

    _changeCamera = (save = true) => {
        this.confCamera.radius = Math.min(this.confCameraConst.radiusMax, Math.max(this.confCameraConst.radiusMin, Number(this.confCamera.radius) || 1.2));
        this.confCamera.target = objV3Get(this.confModel.focusOffset);
        if (save) {
            this.confCamera = options.Set('confCamera', this.confCamera);
        }

        if (!this.confCamera.enable) {
            this._cameraIsDragging = false;
        }

        if (!this._tmpMesh) {
            this._tmpMesh = new Group();
            this.add(this._tmpMesh);
        }
        this._tmpMesh.clear();

        const focus = this._getFocusPoint();
        const cameraPos = this._calcOrbitCameraPos(focus);
        this.posCamera.copy(cameraPos);

        this._tmpMesh.add(this._make_fline(focus, cameraPos, "#55ff44", 0.01));
        this._tmpMesh.add(this._make_sphere(focus, 0.015, "#3afc78"));
        this._tmpMesh.add(this._make_sphere(cameraPos, 0.02, "#b744ff"));
        this._tmpMesh.visible = this._isDebugExpanded();
    }

    private _calcOrbitCameraPos(focus: Vector3) {
        const radius = Math.max(this.confCameraConst.radiusMin, this.confCamera.radius);
        const cosPitch = Math.cos(this.confCamera.param.pitch);
        const sinPitch = Math.sin(this.confCamera.param.pitch);
        const cosYaw = Math.cos(this.confCamera.param.yaw);
        const sinYaw = Math.sin(this.confCamera.param.yaw);

        return focus.clone().add(
            new Vector3(
                cosYaw * cosPitch * radius,
                sinPitch * radius,
                sinYaw * cosPitch * radius
            )
        );
    }

    _cur_posYRt
    _smooth = {
        timer_start: -1,
        pos_from_y: 0,
        pos_to_y: 0
    };

    ;
    private _heightSmoothVel = 0;
    setPos(posYRt: number, pos_to: Vector3 | null = null) {
        // console.log()
        // this.helperBox.from.position.copy(tar)
        const y = posYRt;
        this._cur_posYRt = y;

        if (pos_to) {
            //@ts-ignore
            this.helperBox.to.material.opacity = 0.8;
            this.helperBox.to.position.copy(pos_to)
        }
    }

    _smooth_update(delta: number) {
        if (!this._cur_posYRt && this._cur_posYRt !== 0) return;

        // Критически затухающая пружина к целевой высоте.
        const target = this._cur_posYRt;
        const y = this.posHero.y;
        const k = 40; // Жёсткость.
        const d = 2 * Math.sqrt(k); // Критическое демпфирование.
        const a = k * (target - y) - d * this._heightSmoothVel;
        this._heightSmoothVel += a * delta;
        const newY = y + this._heightSmoothVel * delta;
        this.posHero.setY(Math.max(newY, target)); // Не даём герою провалиться под поверхность.
    }

    get posHero(): Vector3 { return this.helperBox.from.position }

    _updateCamera(mesh: MorphMesh, camera: Camera, delta: number) {
        const focus = this._getFocusPoint();
        const cameraPosTarget = this._calcOrbitCameraPos(focus);
        this.posCamera.copy(cameraPosTarget);

        if (!this.posCameraPhys) {
            this.posCameraPhys = cameraPosTarget.clone();
        }

        const lerpK = Math.min(1, delta * this.confCameraConst.followSpeed);
        this.posCameraPhys.lerp(cameraPosTarget, lerpK);

        if (!this.confCamera.enable) return;
        camera.position.copy(this.posCameraPhys);
        camera.lookAt(focus);
    }
    _teamplteObj: Group | null = null

    posCamera = new Vector3();
    posCameraPhys: Vector3 | null = null;



    _tmpMesh: Group | null = null;
    _tmp_mask: Group = null;
    _tmp_iter = 0;
    _delay = Date.now()

    _start_work = Date.now()
    private _buildSurfaceQueryPoints() {
        const center = this.posHero;
        const d = this._surfaceProbeDistance;

        this._surfaceQueryPoints[0].copy(center);
        this._surfaceQueryPoints[1].copy(center).add(new Vector3(d, 0, 0));
        this._surfaceQueryPoints[2].copy(center).add(new Vector3(-d, 0, 0));
        this._surfaceQueryPoints[3].copy(center).add(new Vector3(0, 0, d));
        this._surfaceQueryPoints[4].copy(center).add(new Vector3(0, 0, -d));

        return this._surfaceQueryPoints;
    }

    private _resolveSurfaceNormal(points: Vector3[] | null, morphMesh: MorphMesh) {
        if (!points || points.length < 5) {
            this._surfaceNormal.copy(morphMesh.sampleNormal(this.posHero));
            return this._surfaceNormal;
        }

        const d = Math.max(0.0001, this._surfaceProbeDistance * 2);
        const dhdx = (points[1].y - points[2].y) / d;
        const dhdz = (points[3].y - points[4].y) / d;

        this._surfaceNormal.set(-dhdx, 1, -dhdz).normalize();
        return this._surfaceNormal;
    }

    private _applySurfaceTilt(normal: Vector3, delta: number) {
        const safeNormal = normal.lengthSq() > 0.000001 ? normal.clone().normalize() : this._surfaceUp;
        this._surfaceTiltTarget.setFromUnitVectors(this._surfaceUp, safeNormal);

        const lerpK = Math.min(1, delta * this._surfaceTiltSmooth);
        this._surfaceTiltCurrent.slerpQuaternions(
            this._surfaceAlignRoot.quaternion,
            this._surfaceTiltTarget,
            lerpK
        );
        this._surfaceAlignRoot.quaternion.copy(this._surfaceTiltCurrent);
    }

    prepareFrame(morphMesh: MorphMesh, camera: Camera, delta: number) {

        this.mixer?.update(delta);
        //todo del
        this.light_group?.rotation.set(0, ((Date.now() - this._start_work) * 0.0005), 0);

        this._syncDebugVisibility();

        if (this.hasShift) {

            var now = Date.now();
            var dist_earth = objV3Get(this.confHero.speed).multiplyScalar(delta);

            const _addScaledVector = (vector: Vector3, distance) => {
                //  if (!this.confCamera.enable) return;
                // camera.position.addScaledVector(vector, distance);
                // this.orbitControl.target.addScaledVector(vector, distance);


                if (this.confHero.world_motion === "WORLD_SCROLL") {
                    const move = vector.clone().multiplyScalar(distance);
                    morphMesh.applyScroll(move);
                    return;
                }

                this.posHero.addScaledVector(vector, distance);
            };

            // if (this._dir.x != 0) {
            if (this._dir_s.x != -1) {
                const _dist = dist_earth.x * (this._dir.x * this.dir_prc(this._dir_s.x, now));
                this._vector.setFromMatrixColumn(camera.matrix, 0);
                _addScaledVector(this._vector, _dist);
            }

            // if (this._dir.z != 0) {
            if (this._dir_s.z != -1) {

                const _dist = dist_earth.z * (this._dir.z * this.dir_prc(this._dir_s.z, now));

                this._vector.setFromMatrixColumn(camera.matrix, 0);
                this._vector.crossVectors(camera.up, this._vector);


                _addScaledVector(this._vector, _dist);
            }
        }

        this._surfaceQueryId = morphMesh.worldField.pushFramePointQuery(
            this._buildSurfaceQueryPoints(),
            morphMesh.position
        );
    }

    finishFrame(morphMesh: MorphMesh, camera: Camera, delta: number) {
        const surfacePoints = morphMesh.worldField.getResolvedFramePointQuery(this._surfaceQueryId)
            ?? morphMesh.worldField.queryPoint1xN(this._buildSurfaceQueryPoints(), null, morphMesh.position);
        const posInMesh: Vector3 = surfacePoints[0];
        const surfaceNormal = this._resolveSurfaceNormal(surfacePoints, morphMesh);

        this.setPos(posInMesh.y);

        this._smooth_update(delta);
        this._applySurfaceTilt(surfaceNormal, delta);
        this._changeCamera(false)
        this._updateCamera(morphMesh, camera, delta);

        if (this.posCameraPhys) {
            // Перед рендером поверхности держим позицию камеры в том же кадре.
            const cameraPos = this.posCamera.clone()
            morphMesh.tmpCameraPos = new Vector3(-cameraPos.x, -cameraPos.z, cameraPos.y).add(this.position)
            morphMesh.tmpCameraPos = morphMesh.worldToLocal(morphMesh.tmpCameraPos)
        }

        this._chageHero()
        this._updateSurfaceDebug(camera, delta, posInMesh, surfaceNormal);
        this._surfaceQueryId = -1;
    }

    update(morphMesh: MorphMesh, camera: Camera, delta: number) {
        this.prepareFrame(morphMesh, camera, delta);
        morphMesh.worldField.resolveFramePointQueries();
        this.finishFrame(morphMesh, camera, delta);

    }

    protected onDown() {
        if (!this.confCamera.enable) return;
        this._cameraIsDragging = true;
        this._cameraDragPoint.copy(this._cPoint);
    }

    protected onUp() {
        this._cameraIsDragging = false;
    }

    protected onMove() {
        if (!this.confCamera.enable || !this._cameraIsDragging) return;

        const delta = this._cPoint.clone().sub(this._cameraDragPoint);
        this._cameraDragPoint.copy(this._cPoint);

        // Вращение камеры по орбите вокруг героя при зажатой ЛКМ.
        this.confCamera.param.yaw += delta.x * Math.PI * this.confCameraConst.rotateSpeed;
        this.confCamera.param.pitch += delta.y * Math.PI * this.confCameraConst.rotateSpeed;
        this.confCamera.param.pitch = Math.min(
            this.confCameraConst.pitchMax,
            Math.max(this.confCameraConst.pitchMin, this.confCamera.param.pitch)
        );
    }

    //#################################
    activeAction: AnimationAction = null
    animationActions: Map<string, AnimationAction> = new Map();
    lastAction: AnimationAction = null


    setAction(name = "Bird|fly_B2") {
        // console.log(this.object.animations)
        var toAction = this.animationActions[name];
        if (!toAction)
            toAction = this.animationActions[Object.keys(this.animationActions)[0]]
        // var action = this.mixer.clipAction(this.object.animations[1], this.helperBox.from);
        //         action.play();

        if (toAction != this.activeAction) {
            this.lastAction = this.activeAction
            this.activeAction = toAction
            //lastAction.stop()
            this.lastAction?.fadeOut(1)
            this.activeAction?.reset()
            this.activeAction?.fadeIn(1)
            this.activeAction?.play()
        }
    }

    protected onTurnLeft() {
        this.setAction("Bird|fly_B_turn_L");
    }

    protected onTurnRight() {
        this.setAction("Bird|fly_B_turn_R");
    }
}
