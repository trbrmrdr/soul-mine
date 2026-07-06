import { Camera, Group, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, SphereGeometry, Vector3 } from "three";

import { options } from "../../options";
import { FolderApi } from "tweakpane";
import { addConfigDebugToggle, addConfigDescriptionList } from "../../../../base/tweakpane/TweakpaneTools";

import { MorphMesh } from "../MorphMesh/MorphMesh";
import { FieldProfile } from "../../Physics/FieldSample";
import { BaseHero } from "./BaseHero";
import { HeroCamera } from "./HeroCamera";
import { HeroModel } from "./HeroModel";
import { HeroMotion } from "./HeroMotion";
import { HeroAutoMotion } from "./HeroAutoMotion";
import { CharacterProfile } from "../Characters/CharacterProfile";
import { GrassInteractionState, HeroFieldDebugFocusState, HeroMotionAnimationState, HeroMotionDebugVector } from "./HeroMotionTypes";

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
    private readonly _heroAutoMotion: HeroAutoMotion;
    private readonly _heroMotion: HeroMotion;
    readonly confHero: HeroMotion["conf"];
    readonly confCamera: HeroCamera["conf"];
    readonly posHero: Vector3;
    readonly posCamera: Vector3;
    private _surfaceDebugObj: Group | null = null;
    private _lightFolder: FolderApi | null = null;
    private readonly _heroDebug = options.Read("hero_debug_config", {
        root: false,
        light: false,
    }, true);
    private _startWork = Date.now();
    protected _characterProfile: CharacterProfile | null = null;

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
        this._heroAutoMotion = new HeroAutoMotion();
        this._heroMotion = new HeroMotion();
        this._heroCamera = new HeroCamera(this, {
            makeLine: (from, to, color, radius = 0.01) => this._make_fline(from, to, color, radius),
            makeSphere: (pos, radius, color) => this._make_sphere(pos, radius, color),
        });
        this.confHero = this._heroMotion.conf;
        this.confCamera = this._heroCamera.conf;
        this.posCamera = this._heroCamera.pos;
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
        this.posHero = this.helperBox.from.position;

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
            debugVisible: true,
        });
        this._syncDebugVisibility();
    }

    loadModel(object: any) {
        this._heroModel.load(object);
        this._heroCamera.refresh({
            save: false,
            focus: this._getFocusPoint(),
            debugVisible: true,
        });
    }

    setCharacterProfile(profile: CharacterProfile) {
        this._characterProfile = profile;
    }

    getCharacterAssetName() {
        return this._characterProfile?.assetName ?? "bird";
    }

    saveCharacterConfig() {
        this._heroModel.save();
        this._heroAutoMotion.refresh(true);
        this._heroMotion.refresh(true);
        this._heroCamera.refresh({
            save: true,
            focus: this._getFocusPoint(),
            debugVisible: true,
            resetCollision: false,
        });
        options.Set("hero_debug_config", this._heroDebug);
        options.Set('hero_light_param', this.light_param);
    }

    loadCharacterConfigFromOptions() {
        this.light_param = options.Read('hero_light_param', this.light_param, true);
        this._heroModel.loadConfigFromOptions();
        this._heroAutoMotion.loadConfigFromOptions();
        this._heroMotion.loadConfigFromOptions();
        this._heroCamera.loadConfigFromOptions({
            focus: this._getFocusPoint(),
            debugVisible: true,
        });
        this.helperBox.from.position.copy(this.confHero.spawn.position);
        this.helperBox.to.position.copy(this.confHero.spawn.position);
        this._initLight();
        this._heroCamera.refresh({
            save: false,
            focus: this._getFocusPoint(),
            debugVisible: true,
        });
        options.gui?.refresh();
    }

    dispose() {
        this._clearSurfaceDebug();
        this._heroCamera.dispose();
        this._heroModel.dispose();
        super.dispose();
    }

    private _getFocusPoint() {
        return this.posHero.clone();
    }

    private _clearSurfaceDebug() {
        if (!this._surfaceDebugObj) return;
        this._disposeObjectTree(this._surfaceDebugObj);
        this._surfaceDebugObj = null;
    }

    private _isDebugExpanded() {
        return this._heroDebug.root === true;
    }

    private _isInteractionDebugExpanded() {
        return this._heroMotion.isInteractionDebugExpanded(this._isDebugExpanded());
    }

    private _isMotionDebugExpanded() {
        return this._heroMotion.isMotionDebugExpanded(this._isDebugExpanded());
    }

    private _isAutoMotionDebugVisible() {
        return this._heroAutoMotion.isDebugVisible();
    }

    private _isLightDebugExpanded() {
        return this._heroDebug.light === true;
    }

    private _syncHeroCameraRemoteControl() {
        this._heroCamera.setRemoteControlEnabled(!this.confCamera.enable && this.hasShift, this._cPoint, this.prevDown);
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

        this._heroCamera.setDebugVisible(true);
        this._heroModel.setDebugVisible(true);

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

        addConfigDescriptionList({
            folder: Hero.guiFolder,
            expanded: false,
            items: [
                {
                    name: "debug colors",
                    desc: "Root helper показывает базовые helper-объекты героя; motion/interaction/auto-motion имеют свои отдельные цветовые описания в своих группах.",
                },
            ],
        });
        addConfigDebugToggle({
            folder: Hero.guiFolder,
            model: this._heroDebug,
            key: "root",
            title: "D",
            tooltip: "Hero root debug",
            onChange: () => {
                options.Set("hero_debug_config", this._heroDebug);
                this._syncDebugVisibility();
            },
        });

        const characterFolder = this.initCharacterGUI(Hero.guiFolder) ?? Hero.guiFolder;
        const worldModeFolder = Hero.guiFolder.addFolder({
            title: "World Mode",
            expanded: false,
        });
        this._heroCamera.initRootGUI(worldModeFolder, cameraGuiContext);
        this._heroAutoMotion.initGUI(Hero.guiFolder);
        this._heroMotion.initGUI(Hero.guiFolder, worldModeFolder);
        this._heroCamera.initGUI(Hero.guiFolder, cameraGuiContext);
        this._heroModel.initGUI(characterFolder, {
            onMountChange: this._changeModelMount,
        });

        this._lightFolder = Hero.guiFolder.addFolder({
            title: "Local light legacy",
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
        addConfigDescriptionList({
            folder: this._lightFolder,
            expanded: false,
            items: [
                {
                    name: "enable",
                    desc: "Legacy-точечные источники вокруг героя. По умолчанию выключены, потому что основной свет должен жить в мире/сцене.",
                },
            ],
        });
        addConfigDebugToggle({
            folder: this._lightFolder,
            model: this._heroDebug,
            key: "light",
            title: "D",
            tooltip: "Light helpers debug",
            onChange: () => {
                options.Set("hero_debug_config", this._heroDebug);
                this._initLight();
                this._syncDebugVisibility();
            },
        });

        this._syncDebugVisibility();
    }

    protected initCharacterGUI(_rootFolder: FolderApi): FolderApi | null {
        return null;
    }

    private _changeModelMount = () => {
        this._heroModel.refresh(true);
    }

    private _updateSurfaceDebug(delta: number, intersection: Vector3, normal: Vector3, camera: Camera) {
        const showInteraction = this._isInteractionDebugExpanded();
        const showMotion = this._isMotionDebugExpanded();
        const showAutoMotion = this._isAutoMotionDebugVisible();
        if (!showInteraction && !showMotion && !showAutoMotion) {
            this._clearSurfaceDebug();
            return;
        }

        this._clearSurfaceDebug();
        this._surfaceDebugObj = new Group();

        const heroPos = this.posHero.clone();
        const heroTop = heroPos.clone().add(new Vector3(0, 0.18, 0));
        const lineRadius = (radius: number, min = 0.0012) => Math.max(min, radius);
        const drawVectors = (vectors: HeroMotionDebugVector[]) => {
            vectors.forEach((item: HeroMotionDebugVector) => {
                if (item.vector.lengthSq() <= 0.0000001) return;
                const target = heroTop.clone().add(item.vector);
                this._surfaceDebugObj?.add(this._forceVisible(this._make_fline(heroTop, target, item.color, lineRadius(item.radius))));
                this._surfaceDebugObj?.add(this._forceVisible(this._make_sphere(target, Math.max(item.radius * 1.6, 0.006), item.color)));
            });
        };

        if (showMotion) {
            const showCapabilityDebug = this.confHero.debug.motion_capability !== false;
            const showStartDebug = this.confHero.debug.motion_start !== false;
            const alignH = Math.max(0, Number(this.confHero.surface?.align_h) || 0);
            const liftH = Math.max(0, Number(this.confHero.animation?.land_height) || 0);
            const alignTop = intersection.clone().add(new Vector3(0, alignH, 0));
            const liftTop = intersection.clone().add(new Vector3(0, liftH, 0));

            if (showCapabilityDebug || showStartDebug) {
                this.helperBox.to.position.copy(intersection);
                //@ts-ignore
                this.helperBox.to.material.opacity = 0.45;
                this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(intersection, 0.018, "#30e3ff")));
            }

            if (showCapabilityDebug) {
                this._surfaceDebugObj.add(this._forceVisible(this._make_fline(intersection, alignTop, "#60a5fa", lineRadius(0.0022))));
                this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(alignTop, 0.009, "#60a5fa")));
                this._surfaceDebugObj.add(this._forceVisible(this._make_fline(intersection, heroTop, "#3afc78", lineRadius(0.0028))));
                this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(heroTop, 0.012, "#3afc78")));

                const surfaceNormal = normal.clone().multiplyScalar(0.4);
                this._surfaceDebugObj.add(this._forceVisible(
                    this._make_line(intersection, intersection.clone().add(surfaceNormal), "#2f62ff")
                ));
            }

            if (showStartDebug) {
                this._surfaceDebugObj.add(this._forceVisible(this._make_fline(intersection, liftTop, "#38bdf8", lineRadius(0.0028))));
                this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(liftTop, 0.011, "#38bdf8")));
            }

            drawVectors(this._heroMotion.getMotionDebugVectors());
        }

        if (showAutoMotion) {
            drawVectors(this._heroAutoMotion.getDebugVectors(camera));
        }

        if (showInteraction) {
            const interactionPoint = this.getGrassInteractionPoint();
            this.helperBox.interaction.position.copy(interactionPoint);
            this._surfaceDebugObj.add(this._forceVisible(this._make_fline(heroPos, interactionPoint, "#ffd047", lineRadius(0.007))));
            this._surfaceDebugObj.add(this._forceVisible(this._make_sphere(interactionPoint, 0.028, "#ffd047")));
        }

        this.add(this._surfaceDebugObj);
    }

    getGrassInteractionState(): GrassInteractionState {
        return this._heroMotion.getGrassInteractionState(this.posHero);
    }

    // Радиус визуального взаимодействия с облачным слоем: реальный габарит модели героя.
    // Только чтение, физику не трогает; 0 = модель ещё не загружена (слой возьмёт fallback).
    getCloudInteractionRadius(): number {
        return this._heroModel.getBoundingRadius();
    }

    getSkyMotionVelocity(out = new Vector3()) {
        return this._heroMotion.getTotalVelocity(out);
    }

    protected getMotionAnimationRuntime() {
        return this._heroMotion.getAnimationRuntime();
    }

    protected refreshHeroMotionConfig(save = true) {
        this._heroMotion.refresh(save);
    }

    getGrassInteractionPoint() {
        return this.getGrassInteractionState().position;
    }

    getFieldProfile(): FieldProfile {
        return this._heroMotion.getFieldProfile();
    }

    getFieldDebugFocusState(): HeroFieldDebugFocusState {
        return this._heroMotion.getFieldDebugFocusState();
    }

    prepareFrame(morphMesh: MorphMesh, _camera: Camera, delta: number) {
        this._heroModel.update(delta);
        this.light_group?.rotation.set(0, ((Date.now() - this._startWork) * 0.0005), 0);
        this._syncDebugVisibility();
        this._syncHeroCameraRemoteControl();

        const manualInputDir = this.getFrameInputDir();
        const autoMotionFrame = this._heroAutoMotion.update({
            delta,
            manualInputDir,
            manualHasShift: this.getFrameHasShift(),
            heroMotionConfig: this.confHero,
        });
        if (autoMotionFrame.takeoffPressed) {
            this._emitAutoTakeoffPulse();
        }

        const inputDir = autoMotionFrame.active ? autoMotionFrame.inputDir : manualInputDir;
        const hasShift = autoMotionFrame.active ? autoMotionFrame.hasShift : this.getFrameHasShift();
        this._heroMotion.prepareFrame({
            heroPos: this.posHero,
            morphMesh,
            controlFrame: this._heroCamera.getControlFrame(),
            delta,
            inputDir,
            hasShift,
            inputPulse: this.getInputPulseState(),
        });
    }

    private _emitAutoTakeoffPulse() {
        this._inputPulseState.takeoffPressId += 1;
        this._inputPulseState.takeoffPressTime = Date.now();
        this._inputPulseState.takeoffPressWithShift = true;
    }

    finishFrame(morphMesh: MorphMesh, camera: Camera, delta: number) {
        const frame = this._heroMotion.finishFrame({
            heroPos: this.posHero,
            morphMesh,
            delta,
        });

        const modelPose = this._heroMotion.modelPose;
        this._surfaceAlignRoot.quaternion.copy(this._heroMotion.surfaceAlignQuaternion);
        this._heroModel.setMotionYaw(modelPose.yaw);
        this._heroModel.setMotionBank(modelPose.bank);
        this._heroModel.setMotionPitch(modelPose.pitch);

        const focus = this._getFocusPoint();
        const cameraMotionState = this._heroMotion.getCameraMotionState();
        this._heroCamera.update(
            morphMesh,
            camera,
            delta,
            focus,
            cameraMotionState,
            true,
        );

        const cameraPhys = this._heroCamera.posPhys;
        if (cameraPhys) {
            const cameraPos = cameraPhys.clone();
            morphMesh.tmpCameraPos = new Vector3(-cameraPos.x, -cameraPos.z, cameraPos.y).add(this.position);
            morphMesh.tmpCameraPos = morphMesh.worldToLocal(morphMesh.tmpCameraPos);
        }

        this._updateSurfaceDebug(delta, frame.intersection, frame.normal, camera);
        this.updateCharacterAnimation(this._heroMotion.getAnimationState(), delta);
    }

    protected updateCharacterAnimation(_state: HeroMotionAnimationState, _delta: number) { }

    protected onDown() {
        this._syncHeroCameraRemoteControl();
        this._heroCamera.onDown(this._cPoint);
    }

    protected onUp() {
        this._syncHeroCameraRemoteControl();
        this._heroCamera.onUp();
    }

    protected onMove() {
        this._syncHeroCameraRemoteControl();
        this._heroCamera.onMove(this._cPoint);
    }

    applyCameraLookDelta(yawDelta: number, pitchDelta: number) {
        this._heroCamera.applyOrbitDelta(yawDelta, pitchDelta);
    }

    setAction(name = "", fade?: number, reset?: boolean, loop?: boolean) {
        this._heroModel.setAction(name, fade, reset, loop);
    }

    setActionTimeScale(scale: number) {
        this._heroModel.setActionTimeScale(scale);
    }

    getActionState() {
        return this._heroModel.getActionState();
    }

    getActionDuration(name: string) {
        return this._heroModel.getActionDuration(name);
    }

    protected onTurnLeft() { }

    protected onTurnRight() { }
}
