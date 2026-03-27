import { Camera, Group, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, Quaternion, SphereGeometry, Vector3 } from "three";

import { options } from "../../options";
import { FolderApi } from "tweakpane";

import { MorphMesh } from "../MorphMesh/MorphMesh";
import { BaseHero } from "./BaseHero";
import { HeroCamera } from "./HeroCamera";
import { HeroModel } from "./HeroModel";


import { objV3Get } from "../../../../helper/ThreeHelper";

export type MotionMode = "HERO_MOVE" | "WORLD_SCROLL";
export type GrassInteractionState = {
    position: Vector3;
    forward: Vector3;
    up: Vector3;
};

export class Hero extends BaseHero {

    name: string = "Hero"
    reload = false;

    canvas: HTMLElement
    camera: PerspectiveCamera

    helperBox: {
        from: Mesh,
        to: Mesh;
        interaction: Mesh;
    }

    confHero = {
        movement: {
            world_motion: "WORLD_SCROLL" as MotionMode,
            speed: new Vector3(0.3, 10., 0.3),
            air: {
                accelTime: 0.35,
                decayTime: 0.55,
            }
        },
        debug: {
            fromPos: new Vector3(),
            toPos: new Vector3(22, 0, -22),
        },
        interaction: {
            dpos: new Vector3(0, -0.02, 0.16),
        }
    }
    private readonly _surfaceProbeDistance = 0.18;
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
    private readonly _modelTurnSmooth = 8;
    private readonly _interactionPoint = new Vector3();
    private readonly _interactionForward = new Vector3();
    private readonly _interactionRight = new Vector3();
    private readonly _grassInteractionState: GrassInteractionState = {
        position: new Vector3(),
        forward: new Vector3(0, 0, 1),
        up: new Vector3(0, 1, 0),
    };
    private readonly _desiredMoveVelocity = new Vector3();
    private readonly _moveVelocity = new Vector3();
    private readonly _surfaceFlowVelocity = new Vector3();
    private readonly _effectiveMoveVelocity = new Vector3();
    private readonly _tmpRight = new Vector3();
    private readonly _tmpForward = new Vector3();
    private readonly _tmpMoveStep = new Vector3();
    private _modelYaw = 0;
    private _modelYawTarget = 0;
    private readonly _heroCamera: HeroCamera;
    private readonly _heroModel: HeroModel;

    init(group: Group, canvas: HTMLElement, camera: PerspectiveCamera) {
        this.parent = group;
        this.initInput(canvas, camera);
        this._heroCamera.init();

        this._initLight()


        return this;
    }

    loadModel(object: any) {
        this._heroModel.load(object);
        this._heroCamera.refresh({
            save: false,
            focus: this._getFocusPoint(),
            targetOffset: this.confModel.focusOffset,
            debugVisible: this._isDebugExpanded(),
        });
    }


    constructor() {
        super()
        this.confHero = options.Read('confHero', this.confHero, true);
        this._normalizeHeroConfig();
        this.light_param = options.Read('hero_light_param', this.light_param, true);
        this._heroModel = new HeroModel();
        this._heroCamera = new HeroCamera(this, {
            makeLine: (from, to, color, radius = 0.01) => this._make_fline(from, to, color, radius),
            makeSphere: (pos, radius, color) => this._make_sphere(pos, radius, color),
        });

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
            ),
            interaction: new Mesh(
                new SphereGeometry(0.03),
                new MeshStandardMaterial({
                    color: "#ffd047",
                    transparent: true
                })
            )
        };
        // this.position.set(this.confHero.debug.fromPos.x, this.confHero.debug.fromPos.y, this.confHero.debug.fromPos.z)

        this.helperBox.from.name = "helperBox_from"
        this.helperBox.from.castShadow = true;

        this.helperBox.from.position.set(this.confHero.debug.fromPos.x, this.confHero.debug.fromPos.y, this.confHero.debug.fromPos.z)
        //@ts-ignore
        this.helperBox.from.avail = true;

        this.helperBox.to.name = "helperBox_to"
        this.helperBox.to.castShadow = true;
        this.helperBox.to.position.set(this.confHero.debug.toPos.x, this.confHero.debug.toPos.y, this.confHero.debug.toPos.z)
        //@ts-ignore
        this.helperBox.to.avail = true;
        this.helperBox.interaction.name = "helperBox_interaction"
        this.helperBox.interaction.castShadow = true;
        //@ts-ignore
        this.helperBox.interaction.avail = true;

        // console.log(this.confHero)
        // debugger



        this.add(
            this.helperBox.from,
            this.helperBox.to,
            this.helperBox.interaction
        );
        // Отдельный контейнер нужен, чтобы наклонять модель по нормали поверхности,
        // не вращая сам helper и привязанный к нему debug/light.
        this._surfaceAlignRoot.add(this._heroModel.root);
        this.helperBox.from.add(this._surfaceAlignRoot);

        this._chageHero()
        this._heroCamera.refresh({
            save: false,
            focus: this._getFocusPoint(),
            targetOffset: this.confModel.focusOffset,
            debugVisible: this._isDebugExpanded(),
        })
        this._syncDebugVisibility();

    }

    private _normalizeHeroConfig() {
        const heroAny = this.confHero as any;
        const movement = heroAny.movement ?? {
            world_motion: heroAny.world_motion ?? "WORLD_SCROLL",
            speed: heroAny.speed ?? new Vector3(0.3, 10., 0.3),
            air: {
                accelTime: 0.35,
                decayTime: 0.55,
            }
        };
        const debug = heroAny.debug ?? {
            fromPos: heroAny.fromPos ?? new Vector3(),
            toPos: heroAny.toPos ?? new Vector3(22, 0, -22),
        };
        const interaction = heroAny.interaction ?? {
            dpos: heroAny.dpos ?? new Vector3(0, -0.02, 0.16),
        };

        this.confHero = {
            movement: {
                world_motion: movement.world_motion === "HERO_MOVE" ? "HERO_MOVE" : "WORLD_SCROLL",
                speed: objV3Get(movement.speed),
                air: {
                    accelTime: Math.max(0.001, Number(movement?.air?.accelTime) || 0.35),
                    decayTime: Math.max(0.001, Number(movement?.air?.decayTime) || 0.55),
                }
            },
            debug: {
                fromPos: objV3Get(debug.fromPos),
                toPos: objV3Get(debug.toPos),
            },
            interaction: {
                dpos: objV3Get(interaction.dpos),
            }
        };
    }

    dispose() {
        this._heroCamera.dispose();
        this._heroModel.dispose();
        super.dispose();
    }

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
        this.helperBox.interaction.visible = show;
        //@ts-ignore
        this.helperBox.interaction.material.opacity = show ? 0.95 : 0;
        this._heroCamera.setDebugVisible(show);
        this._heroModel.setDebugVisible(show);
        if (!show && this._surfaceDebugObj) {
            this._surfaceDebugObj.removeFromParent();
            this._surfaceDebugObj = null;
        }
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

        const cameraGuiContext = {
            getSceneCamera: () => this.camera,
            modelConfig: this.confModel,
            getFocusPoint: () => this._getFocusPoint(),
            onModelChange: this._changeModel,
        };

        this._heroCamera.initRootGUI(Hero.guiFolder, cameraGuiContext);
        // Hero.guiFolder.addInput(this.confHero, 'direction', { min: 0, step: 0.001 }).on('change', this._chageHero);
        
        Hero.guiFolder.addInput(this.confHero.movement, 'world_motion', {
            options: {
                HERO_MOVE: "HERO_MOVE",
                WORLD_SCROLL: "WORLD_SCROLL",
            }
        }).on('change', this._chageHero);
        Hero.guiFolder.addInput(this.confHero.movement, 'speed', { min: 0, step: 0.001 }).on('change', this._chageHero);
        Hero.guiFolder.addInput(this.confHero.movement.air, 'accelTime', { min: 0.001, max: 4, step: 0.001 }).on('change', this._chageHero);
        Hero.guiFolder.addInput(this.confHero.movement.air, 'decayTime', { min: 0.001, max: 6, step: 0.001 }).on('change', this._chageHero);

        const interactionFolder = Hero.guiFolder.addFolder({
            title: "Interaction",
            expanded: false
        });
        interactionFolder.addInput(this.confHero.interaction, 'dpos', { step: 0.01 }).on('change', this._chageHero);
        this._heroCamera.initGUI(Hero.guiFolder, cameraGuiContext);
        this._heroModel.initGUI(Hero.guiFolder, this._changeModel);

        const debugFolder = Hero.guiFolder.addFolder({
            title: "Debug",
            expanded: false
        });
        debugFolder.addInput(this.confHero.debug, 'fromPos', { step: 0.01 }).on('change', this._chageHero);
        debugFolder.addInput(this.confHero.debug, 'toPos', { step: 0.01 }).on('change', this._chageHero);

        const lightFolder = Hero.guiFolder.addFolder({
            title: "Light",
            expanded: false
        });
        const _light = () => {
            options.Set('hero_light_param', this.light_param);
            this._initLight()
        }
        lightFolder.addInput(this.light_param, 'enable').on('change', _light);
        lightFolder.addInput(this.light_param, 'plane', { min: 0, step: 0.01 }).on('change', _light);
        lightFolder.addInput(this.light_param, 'colI', { min: 0, step: 0.01 }).on('change', _light);
        lightFolder.addInput(this.light_param, 'colD', { min: 0, step: 1 }).on('change', _light);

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
        this.confHero.debug.fromPos.copy(this.posHero)
        this.helperBox.from.position.copy(this.confHero.debug.fromPos);
        this.helperBox.to.position.copy(this.confHero.debug.toPos);
        this.confHero = options.Set('confHero', this.confHero);
    }

    _changeModel = () => {
        this._heroModel.refresh(true);
        this._heroCamera.refresh({
            save: true,
            focus: this._getFocusPoint(),
            targetOffset: this.confModel.focusOffset,
            debugVisible: this._isDebugExpanded(),
        });
    }

    _calcMoveVector(morphMesh: MorphMesh, camera: Camera, delta: number) {
        const move = this._getEffectiveMoveVelocity(morphMesh, camera, true).clone();
        return move.multiplyScalar(delta);
    }

    _surfaceDebugObj: Group | null = null
    _updateSurfaceDebug(morphMesh: MorphMesh, camera: Camera, delta: number, intersection: Vector3, normal: Vector3) {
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
        const interactionPoint = this.getGrassInteractionPoint(camera);
        this.helperBox.interaction.position.copy(interactionPoint);
        const moveVector = this._calcMoveVector(morphMesh, camera, delta).multiplyScalar(32);
        const moveTo = heroTop.clone().add(moveVector);

        this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(intersection, 0.045, "#30e3ff")));
        this._surfaceDebugObj.add(this._forceVisible(this._make_fline(intersection, intersection.clone().add(new Vector3(0, 0.3, 0)), "#30e3ff", 0.0055)));
        this._surfaceDebugObj.add(this._forceVisible(this._make_fline(intersection, heroTop, "#3afc78", 0.006)));
        this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(heroTop, 0.022, "#3afc78")));
        this._surfaceDebugObj.add(this._forceVisible(this._make_fline(heroPos, interactionPoint, "#ffd047", 0.007)));
        this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(interactionPoint, 0.028, "#ffd047")));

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

    private _getCameraRight(camera: Camera) {
        this._tmpRight.setFromMatrixColumn(camera.matrix, 0);
        this._tmpRight.y = 0;
        if (this._tmpRight.lengthSq() <= 0.000001) {
            this._tmpRight.set(1, 0, 0);
        } else {
            this._tmpRight.normalize();
        }
        return this._tmpRight;
    }

    private _getCameraForward(camera: Camera) {
        this._tmpForward.crossVectors(camera.up, this._getCameraRight(camera));
        this._tmpForward.y = 0;
        if (this._tmpForward.lengthSq() <= 0.000001) {
            this._tmpForward.set(0, 0, 1);
        } else {
            this._tmpForward.normalize();
        }
        return this._tmpForward;
    }

    private _calcDesiredMoveVelocity(camera: Camera) {
        this._desiredMoveVelocity.set(0, 0, 0);
        if (!this.hasShift) return this._desiredMoveVelocity;

        const speed = objV3Get(this.confHero.movement.speed);
        if (this._dir.x !== 0) {
            this._desiredMoveVelocity.addScaledVector(this._getCameraRight(camera), this._dir.x * speed.x);
        }
        if (this._dir.z !== 0) {
            this._desiredMoveVelocity.addScaledVector(this._getCameraForward(camera), this._dir.z * speed.z);
        }
        if (this._dir.y !== 0) {
            this._desiredMoveVelocity.y += this._dir.y * speed.y;
        }

        return this._desiredMoveVelocity;
    }

    private _updateMovementVelocity(camera: Camera, delta: number) {
        const desired = this._calcDesiredMoveVelocity(camera);
        const hasDesired = desired.lengthSq() > 0.0000001;
        const time = hasDesired
            ? Math.max(0.001, Number(this.confHero.movement.air.accelTime) || 0.35)
            : Math.max(0.001, Number(this.confHero.movement.air.decayTime) || 0.55);
        const blend = 1 - Math.exp(-delta / time);

        this._moveVelocity.lerp(desired, blend);
        if (!hasDesired && this._moveVelocity.lengthSq() < 0.0000001) {
            this._moveVelocity.set(0, 0, 0);
        }

        return this._moveVelocity;
    }

    private _getSurfaceFlowVelocity(morphMesh: MorphMesh) {
        const speed = morphMesh.worldField?.speed ?? morphMesh.config.shaderMat.speed;
        const x = Number(speed?.x) || 0;
        const z = Number(speed?.y) || 0;

        // WorldField двигает поверхность в мировом сдвиге (-speed.x, +speed.y).
        // Для yaw героя берём то же направление движения поверхности.
        this._surfaceFlowVelocity.set(x, 0, z);
        return this._surfaceFlowVelocity;
    }

    private _getEffectiveMoveVelocity(
        morphMesh: MorphMesh,
        camera: Camera | null = null,
        includeDesiredFallback = false
    ) {
        this._effectiveMoveVelocity.copy(this._moveVelocity);

        if (
            includeDesiredFallback &&
            camera &&
            this._effectiveMoveVelocity.lengthSq() <= 0.0000001
        ) {
            this._effectiveMoveVelocity.copy(this._calcDesiredMoveVelocity(camera));
        }

        this._effectiveMoveVelocity.add(this._getSurfaceFlowVelocity(morphMesh));
        return this._effectiveMoveVelocity;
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

    getGrassInteractionState() {
        const dpos = objV3Get(this.confHero.interaction.dpos);
        this._grassInteractionState.forward.set(
            Math.sin(this._modelYaw),
            0,
            Math.cos(this._modelYaw),
        );
        if (this._grassInteractionState.forward.lengthSq() <= 0.000001) {
            this._grassInteractionState.forward.set(0, 0, 1);
        } else {
            this._grassInteractionState.forward.normalize();
        }

        this._grassInteractionState.up.copy(this._surfaceUp);
        if (this._grassInteractionState.up.lengthSq() <= 0.000001) {
            this._grassInteractionState.up.set(0, 1, 0);
        } else {
            this._grassInteractionState.up.normalize();
        }

        this._interactionRight.crossVectors(
            this._grassInteractionState.up,
            this._grassInteractionState.forward
        );
        if (this._interactionRight.lengthSq() <= 0.000001) {
            this._interactionRight.set(1, 0, 0);
        } else {
            this._interactionRight.normalize();
        }

        this._grassInteractionState.position.copy(this.posHero)
            .addScaledVector(this._interactionRight, dpos.x)
            .addScaledVector(this._grassInteractionState.up, dpos.y)
            .addScaledVector(this._grassInteractionState.forward, dpos.z);

        return this._grassInteractionState;
    }

    getGrassInteractionPoint(_camera: Camera | null = this.camera) {
        return this.getGrassInteractionState().position;
    }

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

    private _updateModelYaw(morphMesh: MorphMesh, delta: number) {
        this._tmpMoveStep.copy(this._getEffectiveMoveVelocity(morphMesh));
        this._tmpMoveStep.y = 0;

        if (this._tmpMoveStep.lengthSq() > 0.000001) {
            this._modelYawTarget = Math.atan2(this._tmpMoveStep.x, this._tmpMoveStep.z);
        }

        let deltaYaw = this._modelYawTarget - this._modelYaw;
        while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
        while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;

        const lerpK = Math.min(1, delta * this._modelTurnSmooth);
        this._modelYaw += deltaYaw * lerpK;
        this._heroModel.setMotionYaw(this._modelYaw);
    }

    // Фаза 1: двигаем героя и обновляем положение до чтения поверхности.
    prepareFrame(morphMesh: MorphMesh, camera: Camera, delta: number) {

        this._heroModel.update(delta);
        //todo del
        this.light_group?.rotation.set(0, ((Date.now() - this._start_work) * 0.0005), 0);

        this._syncDebugVisibility();

        this._updateMovementVelocity(camera, delta);
        this._tmpMoveStep.copy(this._moveVelocity).multiplyScalar(delta);
        if (this._tmpMoveStep.lengthSq() > 0.0000001) {
            if (this.confHero.movement.world_motion === "WORLD_SCROLL") {
                morphMesh.applyScroll(this._tmpMoveStep);
            } else {
                this.posHero.add(this._tmpMoveStep);
            }
        }
    }

    // Фаза 2: читаем текущую поверхность напрямую из WorldField и применяем её к герою/камере.
    finishFrame(morphMesh: MorphMesh, camera: Camera, delta: number) {
        const surfacePoints = morphMesh.worldField.queryPoint1xN(this._buildSurfaceQueryPoints());
        const posInMesh: Vector3 = surfacePoints[0];
        const surfaceNormal = this._resolveSurfaceNormal(surfacePoints, morphMesh);

        this.setPos(posInMesh.y);

        this._smooth_update(delta);
        this._applySurfaceTilt(surfaceNormal, delta);
        this._updateModelYaw(morphMesh, delta);
        const focus = this._getFocusPoint();
        this._heroCamera.update(
            morphMesh,
            camera,
            delta,
            focus,
            this.confModel.focusOffset,
            this._isDebugExpanded()
        );

        if (this.posCameraPhys) {
            // Перед рендером поверхности держим позицию камеры в том же кадре.
            const cameraPos = (this.posCameraPhys ?? this.posCamera).clone()
            morphMesh.tmpCameraPos = new Vector3(-cameraPos.x, -cameraPos.z, cameraPos.y).add(this.position)
            morphMesh.tmpCameraPos = morphMesh.worldToLocal(morphMesh.tmpCameraPos)
        }

        this._chageHero()
        this._updateSurfaceDebug(morphMesh, camera, delta, posInMesh, surfaceNormal);
    }

    protected onDown() {
        this._heroCamera.onDown(this._cPoint);
    }

    protected onUp() {
        this._heroCamera.onUp();
    }

    protected onMove() {
        this._heroCamera.onMove(this._cPoint);
    }

    get confCamera() {
        return this._heroCamera.conf;
    }

    get posCamera() {
        return this._heroCamera.pos;
    }

    get posCameraPhys() {
        return this._heroCamera.posPhys;
    }

    get confModel() {
        return this._heroModel.conf;
    }

    setAction(name = "Bird|fly_B2") {
        this._heroModel.setAction(name);
    }

    protected onTurnLeft() {
        this.setAction("Bird|fly_B_turn_L");
    }

    protected onTurnRight() {
        this.setAction("Bird|fly_B_turn_R");
    }
}
