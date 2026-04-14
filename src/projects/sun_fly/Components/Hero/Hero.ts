import { Camera, Group, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, SphereGeometry, Vector3 } from "three";

import { options } from "../../options";
import { FolderApi } from "tweakpane";

import { MorphMesh } from "../MorphMesh/MorphMesh";
import { BaseHero } from "./BaseHero";
import { HeroCamera } from "./HeroCamera";
import { HeroModel } from "./HeroModel";
import { HeroMotion } from "./HeroMotion";
import { GrassInteractionState, HeroMotionDebugVector, HeroMotionPredictionSample } from "./HeroMotionTypes";

import { objV3Get } from "../../../../helper/ThreeHelper";

export type { MotionMode, GrassInteractionState, HeroCameraMotionState } from "./HeroMotion";

export class Hero extends BaseHero {

    name: string = "Hero"
    reload = false;

    canvas: HTMLElement
    camera: PerspectiveCamera

    helperBox: {
        from: Group,
        to: Mesh;
        interaction: Mesh;
    }

    private readonly _surfaceAlignRoot = new Group();
    private readonly _helperFromMarker: Mesh;
    private readonly _heroCamera: HeroCamera;
    private readonly _heroModel: HeroModel;
    private readonly _heroMotion: HeroMotion;
    private _surfaceDebugObj: Group | null = null;
    private _lightFolder: FolderApi | null = null;
    private _startWork = Date.now();

    static guiFolder: FolderApi | null = null

    init(group: Group, canvas: HTMLElement, camera: PerspectiveCamera) {
        this.parent = group;
        this.initInput(canvas, camera);
        this._heroCamera.init();
        this._initLight();
        return this;
    }

    constructor() {
        super();
        this.light_param = options.Read('hero_light_param', this.light_param, true);
        this._heroModel = new HeroModel();
        this._heroMotion = new HeroMotion();
        this._heroCamera = new HeroCamera(this, {
            makeLine: (from, to, color, radius = 0.01) => this._make_fline(from, to, color, radius),
            makeSphere: (pos, radius, color) => this._make_sphere(pos, radius, color),
        });
        this._helperFromMarker = new Mesh(
            new SphereGeometry(0.015),
            new MeshStandardMaterial({
                color: "#ff0059",
                transparent: true
            })
        );
        const fromAnchor = new Group();
        fromAnchor.add(this._helperFromMarker);

        this.helperBox = {
            from: fromAnchor,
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

        this.helperBox.from.name = "helperBox_from";
        this.helperBox.from.position.copy(this.confHero.spawn.position);
        //@ts-ignore
        this.helperBox.from.avail = true;

        this.helperBox.to.name = "helperBox_to";
        this.helperBox.to.position.copy(this.confHero.spawn.position);
        //@ts-ignore
        this.helperBox.to.avail = true;

        this.helperBox.interaction.name = "helperBox_interaction";
        //@ts-ignore
        this.helperBox.interaction.avail = true;

        this.add(
            this.helperBox.from,
            this.helperBox.to,
            this.helperBox.interaction,
        );

        this._surfaceAlignRoot.name = "hero_surface_align_root";
        this._surfaceAlignRoot.add(this._heroModel.root);
        this.helperBox.from.add(this._surfaceAlignRoot);

        this._heroCamera.refresh({
            save: false,
            focus: this._getFocusPoint(),
            debugVisible: this._isDebugExpanded(),
        });
        this._syncDebugVisibility();
    }

    loadModel(object: any) {
        this._heroModel.load(object);
        this._heroCamera.refresh({
            save: false,
            focus: this._getFocusPoint(),
            debugVisible: this._isDebugExpanded(),
        });
    }

    dispose() {
        this._clearSurfaceDebug();
        this._heroCamera.dispose();
        this._heroModel.dispose();
        super.dispose();
    }

    private _getFocusPoint() {
        return this.posHero.clone().add(objV3Get(this.confCamera.focusOffset));
    }

    private _clearSurfaceDebug() {
        if (!this._surfaceDebugObj) return;
        this._disposeObjectTree(this._surfaceDebugObj);
        this._surfaceDebugObj = null;
    }

    private _isDebugExpanded() {
        return !!Hero.guiFolder?.expanded;
    }

    private _isInteractionDebugExpanded() {
        return this._heroMotion.isInteractionDebugExpanded(this._isDebugExpanded());
    }

    private _isMotionDebugExpanded() {
        return this._heroMotion.isMotionDebugExpanded(this._isDebugExpanded());
    }

    private _isLightDebugExpanded() {
        return this._isDebugExpanded() && !!this._lightFolder?.expanded;
    }

    private _syncDebugVisibility() {
        const show = this._isDebugExpanded();
        const showMotion = this._isMotionDebugExpanded();
        const showInteraction = this._isInteractionDebugExpanded();
        const showSurface = showMotion || showInteraction;
        const circleScale = Math.max(0.05, Number(options.base?.debugDraw?.circle_s) || 1);

        this.helperBox.from.visible = true;
        this._helperFromMarker.scale.setScalar(circleScale);
        this._helperFromMarker.visible = show;
        //@ts-ignore
        this._helperFromMarker.material.opacity = show ? 1 : 0;
        this.helperBox.to.visible = showSurface;
        this.helperBox.to.scale.setScalar(circleScale);
        //@ts-ignore
        this.helperBox.to.material.opacity = showSurface ? 1 : 0;
        this.helperBox.interaction.visible = showInteraction;
        this.helperBox.interaction.scale.setScalar(circleScale);
        //@ts-ignore
        this.helperBox.interaction.material.opacity = showInteraction ? 0.95 : 0;

        this._heroCamera.setDebugVisible(show);
        this._heroModel.setDebugVisible(show);

        if (!showSurface) {
            this._clearSurfaceDebug();
        }
    }

    protected getLightAnchor(): Object3D | null {
        return this.helperBox?.from ?? null;
    }

    protected isLightHelperVisible(): boolean {
        return this._isLightDebugExpanded();
    }

    initGUI() {
        Hero.guiFolder = options.gui.addFolder({
            title: "Hero",
            expanded: false
        }).on("fold", () => {
            this._initLight();
            this._syncDebugVisibility();
        });

        const cameraGuiContext = {
            getSceneCamera: () => this.camera,
            getFocusPoint: () => this._getFocusPoint(),
        };

        this._heroCamera.initRootGUI(Hero.guiFolder, cameraGuiContext);
        this._heroMotion.initGUI(Hero.guiFolder);
        this._heroCamera.initGUI(Hero.guiFolder, cameraGuiContext);
        this._heroModel.initGUI(Hero.guiFolder, {
            onMountChange: this._changeModelMount,
        });

        this._lightFolder = Hero.guiFolder.addFolder({
            title: "Light",
            expanded: false
        });
        const onLightChange = () => {
            options.Set('hero_light_param', this.light_param);
            this._initLight();
        };
        this._lightFolder.addInput(this.light_param, 'enable').on('change', onLightChange);
        this._lightFolder.addInput(this.light_param, 'plane', { min: 0, step: 0.01 }).on('change', onLightChange);
        this._lightFolder.addInput(this.light_param, 'colI', { min: 0, step: 0.01 }).on('change', onLightChange);
        this._lightFolder.addInput(this.light_param, 'colD', { min: 0, step: 1 }).on('change', onLightChange);

        this._syncDebugVisibility();
    }

    private _changeModelMount = () => {
        this._heroModel.refresh(true);
    }

    private _updateSurfaceDebug(delta: number, intersection: Vector3, normal: Vector3) {
        const showInteraction = this._isInteractionDebugExpanded();
        const showMotion = this._isMotionDebugExpanded();
        if (!showInteraction && !showMotion) {
            this._clearSurfaceDebug();
            return;
        }

        this._clearSurfaceDebug();
        this._surfaceDebugObj = new Group();

        const heroPos = this.posHero.clone();
        const heroTop = heroPos.clone().add(new Vector3(0, 0.18, 0));
        const lineRadius = (radius: number, min = 0.0018) => Math.max(min, radius);
        if (showMotion) {
            this.helperBox.to.position.copy(intersection);
            //@ts-ignore
            this.helperBox.to.material.opacity = 0.95;

            this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(intersection, 0.045, "#30e3ff")));
            this._surfaceDebugObj.add(this._forceVisible(this._make_fline(intersection, intersection.clone().add(new Vector3(0, 0.3, 0)), "#30e3ff", lineRadius(0.0055))));
            this._surfaceDebugObj.add(this._forceVisible(this._make_fline(intersection, heroTop, "#3afc78", lineRadius(0.006))));
            this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(heroTop, 0.022, "#3afc78")));

            const surfaceNormal = normal.clone().multiplyScalar(0.4);
            this._surfaceDebugObj.add(this._forceVisible(
                this._make_line(intersection, intersection.clone().add(surfaceNormal), "#2f62ff")
            ));

            const vectors = this._heroMotion.getMotionDebugVectors();
            vectors.forEach((item: HeroMotionDebugVector) => {
                if (item.vector.lengthSq() <= 0.0000001) return;
                const target = heroTop.clone().add(item.vector);
                this._surfaceDebugObj.add(this._forceVisible(this._make_fline(heroTop, target, item.color, lineRadius(item.radius))));
                this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(target, Math.max(item.radius * 1.8, 0.012), item.color)));
            });

            const prediction = this._heroMotion.getPredictionSamples();
            if (prediction.length > 0) {
                const stride = Math.max(1, Math.floor(Number(this.confHero.debug.pred_stride) || 1));
                const forceScale = Math.max(0, Number(this.confHero.debug.pred_force_scale) || 0);
                const forceMul = forceScale * 0.08;
                let prevPoint = heroTop.clone();
                prediction.forEach((sample: HeroMotionPredictionSample, index: number) => {
                    const point = sample.position.clone().add(new Vector3(0, 0.12, 0));
                    const pathColor = index % stride === 0 ? "#8be9fd" : "#4cc9f0";
                    const pathRadius = index % stride === 0 ? 0.0028 : 0.0018;
                    this._surfaceDebugObj.add(this._forceVisible(
                        this._make_fline(prevPoint, point, pathColor, lineRadius(pathRadius))
                    ));
                    if (index % (stride * 2) === 0) {
                        this._surfaceDebugObj.add(this._forceVisible(
                            this._make_sphere(point, 0.01, "#8be9fd")
                        ));
                    }

                    if (forceMul > 0 && index % stride === 0) {
                        const forceList = [
                            { v: sample.forceTotal, c: "#ffffff", r: 0.0019 },
                            { v: sample.forceGravity, c: "#ff5c5c", r: 0.0017 },
                            { v: sample.forceSlope, c: "#70e000", r: 0.0017 },
                            { v: sample.forceLift, c: "#ffe69b", r: 0.0016 },
                            { v: sample.forceDrag, c: "#ff79c6", r: 0.0016 },
                            { v: sample.forceBoundary, c: "#f59e0b", r: 0.0017 },
                            { v: sample.forceStick, c: "#ffd166", r: 0.0016 },
                            { v: sample.forceContact, c: "#fff38d", r: 0.0017 },
                        ];
                        forceList.forEach((item) => {
                            if (item.v.lengthSq() <= 0.0000001) return;
                            const target = point.clone().add(item.v.clone().multiplyScalar(forceMul));
                            this._surfaceDebugObj.add(this._forceVisible(this._make_fline(point, target, item.c, lineRadius(item.r))));
                        });
                    }

                    prevPoint = point;
                });
            }
        }

        if (showInteraction) {
            const interactionPoint = this.getGrassInteractionPoint();
            this.helperBox.interaction.position.copy(interactionPoint);
            this._surfaceDebugObj.add(this._forceVisible(this._make_fline(heroPos, interactionPoint, "#ffd047", lineRadius(0.007))));
            this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(interactionPoint, 0.028, "#ffd047")));
        }

        this.add(this._surfaceDebugObj);
    }

    get posHero(): Vector3 {
        return this.helperBox.from.position;
    }

    getGrassInteractionState(): GrassInteractionState {
        return this._heroMotion.getGrassInteractionState(this.posHero);
    }

    getSkyMotionVelocity(out = new Vector3()) {
        return this._heroMotion.getTotalVelocity(out);
    }

    getGrassInteractionPoint() {
        return this.getGrassInteractionState().position;
    }

    prepareFrame(morphMesh: MorphMesh, camera: Camera, delta: number) {
        this._heroModel.update(delta);
        this.light_group?.rotation.set(0, ((Date.now() - this._startWork) * 0.0005), 0);
        this._syncDebugVisibility();

        this._heroMotion.prepareFrame({
            heroPos: this.posHero,
            morphMesh,
            camera,
            delta,
            inputDir: this._dir,
            hasShift: this.hasShift,
            inputPulse: this.getInputPulseState(),
        });
    }

    finishFrame(morphMesh: MorphMesh, camera: Camera, delta: number) {
        const frame = this._heroMotion.finishFrame({
            heroPos: this.posHero,
            morphMesh,
            delta,
        });

        this._surfaceAlignRoot.quaternion.copy(this._heroMotion.surfaceAlignQuaternion);
        this._heroModel.setMotionYaw(this._heroMotion.modelYaw);

        const focus = this._getFocusPoint();
        const cameraMotionState = this._heroMotion.getCameraMotionState();
        this._heroCamera.update(
            morphMesh,
            camera,
            delta,
            focus,
            cameraMotionState,
            this._isDebugExpanded(),
        );

        if (this.posCameraPhys) {
            const cameraPos = (this.posCameraPhys ?? this.posCamera).clone();
            morphMesh.tmpCameraPos = new Vector3(-cameraPos.x, -cameraPos.z, cameraPos.y).add(this.position);
            morphMesh.tmpCameraPos = morphMesh.worldToLocal(morphMesh.tmpCameraPos);
        }

        this._updateSurfaceDebug(delta, frame.intersection, frame.normal);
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

    get confHero() {
        return this._heroMotion.conf;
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
        // "Bird|fly_B1" - разгон - полэт -полёт
        // "Bird|fly_B2" - лет и клювом гар и полёт - и разгон
        // "Bird|fly_B3" - летит и летит - планирует
        // "Bird|fly_B4" - летит и разгон - и доелтает чукта
        // "Bird|fly_A1" - летит и клюв открыт
        this._heroModel.setAction(name);
        //"Bird|idle_A1" - просто стоит на пне и открыл ключ
        //"Bird|idle_A2" - просто стоит на пне и открыл ключ
        //"Bird|idle_С1" - просто стоит на пне  - закрыт клюв
        //"Bird|idle_С2" - просто стоит на пне - закрыл открыл ключ

        // "Bird|fly_start_C" - взлетает с колышка

        // "Bird|fly_end_A" - останаливается и на колышек - но нужно удалить модлеь из клюва
    }

    protected onTurnLeft() {
        this.setAction("Bird|fly_B_turn_L");
    }

    protected onTurnRight() {
        this.setAction("Bird|fly_B_turn_R");
    }
}
