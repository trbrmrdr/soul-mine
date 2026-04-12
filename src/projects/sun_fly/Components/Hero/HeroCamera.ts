import { Camera, Group, MathUtils, Object3D, PerspectiveCamera, Vector2, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import { options } from "../../options";
import { objV3Get } from "../../../../helper/ThreeHelper";
import { clamp01, easeInOutSine } from "../../../../helper/Easing";
import { MorphMesh } from "../MorphMesh/MorphMesh";
import {
    Curve4,
    CurvePresetName,
    CURVE_PRESETS,
    cloneCurve,
    curveFromUnknown,
    evalCurve,
} from "../../../../base/tweakpane/MotionCurve";
import { addConfigDescriptionList, addCustomBezierControl, CustomBezierControl } from "../../../../base/tweakpane/TweakpaneTools";
import type { HeroCameraMotionState } from "./HeroMotion";

type HeroCameraGuiContext = {
    getSceneCamera: () => PerspectiveCamera;
    getFocusPoint: () => Vector3;
};

type HeroCameraDebugFactory = {
    makeLine: (from: Vector3, to: Vector3, color: string, radius?: number) => Object3D;
    makeSphere: (pos: Vector3, radius: number, color: string) => Object3D;
};

type HeroCameraCollisionDebugSample = {
    t: number;
    rayPoint: Vector3;
    surfacePoint: Vector3;
    requiredCameraPoint: Vector3;
    blocksRay: boolean;
};

type HeroCameraForceFollowChannelConfig = {
    gain: number;
    max_offset: number;
    follow_t: number;
    curve: Curve4;
    curve_preset: CurvePresetName;
};

type HeroCameraForceFollowDebugState = {
    orbitBase: Vector3;
    intent: Vector3;
    assist: Vector3;
    brake: Vector3;
    impact: Vector3;
    intentOffset: Vector3;
    assistOffset: Vector3;
    brakeOffset: Vector3;
    impactOffset: Vector3;
    totalOffset: Vector3;
};

type HeroCameraDebugState = {
    focus: Vector3;
    orbitDesired: Vector3;
    orbitFollow: Vector3;
    finalCamera: Vector3;
    groundMinY: number | null;
    groundClampPoint: Vector3 | null;
    occlusionMinY: number | null;
    occlusionCameraPoint: Vector3 | null;
    hasGroundClamp: boolean;
    hasRayCollision: boolean;
    collisionEnabled: boolean;
    samples: HeroCameraCollisionDebugSample[];
    sceneCamera: Camera;
    forceFollow: HeroCameraForceFollowDebugState | null;
};

export class HeroCamera {
    conf = {
        enable: false,
        log_spikes: false,
        radius: 1.2,
        focusOffset: new Vector3(),
        // Техническое поле для совместимости с MorphMesh.uniforms.confCamera_target.
        target: new Vector3(),
        param: {
            yaw: Math.PI * 0.2,
            pitch: 0.18,
        },
        cam_follow_t: 0.12,
        cam_follow_curve: [...CURVE_PRESETS.linear] as Curve4,
        cam_follow_curve_preset: "linear" as CurvePresetName,
        force_follow: {
            enable: true,
            debug: false,
            vector_scale: 0.08,
            self: {
                gain: 0.055,
                max_offset: 0.52,
                follow_t: 0.06,
                curve: cloneCurve(CURVE_PRESETS.ease_out),
                curve_preset: "ease_out" as CurvePresetName,
            },
            assist: {
                gain: 0.04,
                max_offset: 0.36,
                follow_t: 0.12,
                curve: cloneCurve(CURVE_PRESETS.ease_in_out),
                curve_preset: "ease_in_out" as CurvePresetName,
            },
            brake: {
                gain: 0.028,
                max_offset: 0.28,
                follow_t: 0.18,
                curve: cloneCurve(CURVE_PRESETS.ease_in_out),
                curve_preset: "ease_in_out" as CurvePresetName,
            },
            impact: {
                gain: 0.018,
                max_offset: 0.42,
                follow_t: 0.24,
                curve: cloneCurve(CURVE_PRESETS.ease_in),
                curve_preset: "ease_in" as CurvePresetName,
            },
        },
        collision: {
            enable: false,
            collision_prior: false,
            surfaceOffset: 0.08,
            minGroundDistance: 0.18,
            obstacleMargin: 0.12,
            raySamples: 20,
            approachTime: 0.12,
        }
    };

    readonly confConst = {
        rotateSpeed: 2.2,
        pitchMin: -1.25,
        pitchMax: 1.2,
        radiusStep: 0.15,
        radiusMin: 0.1,
        radiusMax: 24,
        collisionSolveIterations: 14,
        spikeLogCooldownMs: 250,
        spikePosDelta: 0.35,
        spikeViewAngleDeg: 35,
        spikeClampDelta: 0.25,
    } as const;

    readonly pos = new Vector3();
    posPhys: Vector3 | null = null;
    orbitPosPhys: Vector3 | null = null;

    private readonly _debugGroup = new Group();
    private readonly _debugPreviewCamera = new PerspectiveCamera(50, 1, 0.01, 200);
    private readonly _cameraDragPoint = new Vector2();
    private readonly _tmpFollowCamera = new Vector3();
    private readonly _tmpCollisionPoint = new Vector3();
    private readonly _tmpCollisionStart = new Vector3();
    private readonly _tmpOcclusionProbe = new Vector3();
    private readonly _tmpCollisionTarget = new Vector3();
    private readonly _tmpForceOrbit = new Vector3();
    private readonly _tmpForceTarget = new Vector3();
    private readonly _collisionDebugSamples: HeroCameraCollisionDebugSample[] = [];
    private readonly _debugForward = new Vector3();
    private readonly _debugRight = new Vector3();
    private readonly _debugUp = new Vector3();
    private readonly _forceIntentOffset = new Vector3();
    private readonly _forceAssistOffset = new Vector3();
    private readonly _forceBrakeOffset = new Vector3();
    private readonly _forceImpactOffset = new Vector3();
    private readonly _forceTotalOffset = new Vector3();
    private readonly _forceIntentSource = new Vector3();
    private readonly _forceAssistSource = new Vector3();
    private readonly _forceBrakeSource = new Vector3();
    private readonly _forceImpactSource = new Vector3();
    private readonly _forceFollowDebug = {
        intent_mag: 0,
        assist_mag: 0,
        brake_mag: 0,
        impact_mag: 0,
        offset_mag: 0,
        intent_x: 0,
        intent_y: 0,
        intent_z: 0,
        assist_x: 0,
        assist_y: 0,
        assist_z: 0,
        brake_x: 0,
        brake_y: 0,
        brake_z: 0,
        impact_x: 0,
        impact_y: 0,
        impact_z: 0,
        offset_x: 0,
        offset_y: 0,
        offset_z: 0,
    };
    private readonly _prevFocus = new Vector3();
    private readonly _prevOrbitFollow = new Vector3();
    private readonly _prevFinalCamera = new Vector3();
    private readonly _tmpPrevViewDir = new Vector3();
    private readonly _tmpCurrViewDir = new Vector3();
    private _lastScenePerspective: PerspectiveCamera | null = null;
    private _cameraIsDragging = false;
    private _isWheelBound = false;
    private _rootDebugVisible = false;
    private _cameraFolder: FolderApi | null = null;
    private _followCurveControl: CustomBezierControl | null = null;
    private _forceSelfCurveControl: CustomBezierControl | null = null;
    private _forceAssistCurveControl: CustomBezierControl | null = null;
    private _forceBrakeCurveControl: CustomBezierControl | null = null;
    private _forceImpactCurveControl: CustomBezierControl | null = null;
    private _collisionTPhys: number | null = null;
    private _lastResolvedCollisionT = 1;
    private _hasSpikePrevState = false;
    private _lastSpikeLogAt = 0;
    private _liftTween = {
        active: false,
        fromY: 0,
        toY: 0,
        elapsed: 0,
    };

    constructor(
        owner: Group,
        private readonly _debugFactory: HeroCameraDebugFactory,
    ) {
        this.conf = options.Read("confCamera", this.conf, true);
        this._normalizeConfig();
        this._debugGroup.visible = false;
        owner.add(this._debugGroup);
    }

    init() {
        this._bindWheel();
    }

    dispose() {
        this._unbindWheel();
        this._clearDebugGroup();
        this._debugGroup.removeFromParent();
    }

    initRootGUI(rootFolder: FolderApi, context: HeroCameraGuiContext) {
        rootFolder.addButton({ title: "setCamero to Hero" }).on("click", () => {
            this.snapSceneCamera(context.getSceneCamera(), context.getFocusPoint());
        });
        rootFolder.addButton({ title: "set Hero to Camera" }).on("click", () => {
            this.captureSceneCamera(context.getSceneCamera(), context.getFocusPoint());
        });
    }

    initGUI(rootFolder: FolderApi, context: HeroCameraGuiContext) {
        const cameraFolder = this._cameraFolder = rootFolder.addFolder({
            title: "Camera",
            expanded: false
        }).on("fold", () => {
            this.setDebugVisible(this._rootDebugVisible);
        });

        const onCameraChange = () => {
            this.refresh({
                save: true,
                focus: context.getFocusPoint(),
                debugVisible: rootFolder.expanded,
            });
        };

        cameraFolder.addInput(this.conf, "enable").on("change", onCameraChange);
        cameraFolder.addInput(this.conf, "log_spikes", { label: "log_spikes" }).on("change", onCameraChange);
        cameraFolder.addInput(this.conf, "radius", {
            min: this.confConst.radiusMin,
            max: this.confConst.radiusMax,
            step: 0.01
        }).on("change", onCameraChange);
        cameraFolder.addInput(this.conf.param, "yaw", {
            min: -Math.PI * 2,
            max: Math.PI * 2,
            step: 0.001
        }).on("change", onCameraChange);
        cameraFolder.addInput(this.conf.param, "pitch", {
            min: this.confConst.pitchMin,
            max: this.confConst.pitchMax,
            step: 0.001
        }).on("change", onCameraChange);
        cameraFolder.addInput(this.conf, "focusOffset", {
            step: 0.01,
        }).on("change", onCameraChange);
        cameraFolder.addInput(this.conf, "cam_follow_t", {
            label: "cam_follow_t",
            min: 0,
            max: 3,
            step: 0.001
        }).on("change", onCameraChange);
        this._followCurveControl = addCustomBezierControl({
            folder: cameraFolder,
            model: this.conf as unknown as Record<string, any>,
            curveKey: "cam_follow_curve",
            presetKey: "cam_follow_curve_preset",
            labelPreset: "cam_curve",
            labelCurve: "cam_curve4",
            curveOptions: {
                linear: "linear",
                ease_in_out: "ease_in_out",
                ease_out: "ease_out",
                ease_in: "ease_in",
                custom: "custom",
            },
            onChange: onCameraChange,
        });
        addConfigDescriptionList({
            folder: cameraFolder,
            expanded: false,
            items: [
                {
                    name: "enable",
                    desc: "Включает режим орбитальной камеры персонажа.",
                },
                {
                    name: "log_spikes",
                    desc: "Пишет короткий console.warn при резком скачке камеры, чтобы можно было поймать баг и скопировать лог.",
                },
                {
                    name: "radius",
                    desc: "Радиус орбиты: расстояние от камеры до фокуса героя.",
                },
                {
                    name: "yaw/pitch",
                    desc: "Углы орбиты камеры. В выключенном follow режиме их удобно править из GUI и смотреть debug со стороны.",
                },
                {
                    name: "focusOffset",
                    desc: "Смещение точки фокуса относительно позиции героя.",
                },
                {
                    name: "cam_follow_t",
                    desc: "Время реакции камеры к новой орбитальной позиции. 0 = почти сразу, больше = мягче.",
                },
                {
                    name: "cam_curve/cam_curve4",
                    desc: "Преcет и ручная кривая скорости follow. Пресет сразу записывает точки в bezier-график.",
                },
            ],
        });

        this._initForceFollowGUI(cameraFolder, onCameraChange);

        const cameraCollisionFolder = cameraFolder.addFolder({
            title: "Collision",
            expanded: false
        });
        cameraCollisionFolder.addInput(this.conf.collision, "enable", { label: "enable" }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "collision_prior", { label: "collision_prior" }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "surfaceOffset", {
            label: "surfaceOffset",
            min: 0.001, max: 2, step: 0.001
        }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "minGroundDistance", {
            label: "minGroundDistance",
            min: 0.001, max: 4, step: 0.001
        }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "obstacleMargin", {
            label: "obstacleMargin",
            min: 0, max: 3, step: 0.001
        }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "raySamples", {
            label: "raySamples",
            min: 2, max: 64, step: 1
        }).on("change", onCameraChange);
        cameraCollisionFolder.addInput(this.conf.collision, "approachTime", {
            label: "approachTime",
            min: 0.001, max: 2, step: 0.001
        }).on("change", onCameraChange);
        addConfigDescriptionList({
            folder: cameraCollisionFolder,
            expanded: false,
            items: [
                {
                    name: "enable",
                    desc: "Включает/выключает коллизию камеры с рельефом.",
                },
                {
                    name: "collision_prior",
                    desc: "Если true, орбитальная камера заранее поднимается до безопасного pitch и не уходит под рельеф.",
                },
                {
                    name: "surfaceOffset",
                    desc: "Базовый зазор луча hero->camera над поверхностью.",
                },
                {
                    name: "minGroundDistance",
                    desc: "Минимальная высота камеры над землёй.",
                },
                {
                    name: "obstacleMargin",
                    desc: "Доп. запас над препятствием: раньше поднимает камеру.",
                },
                {
                    name: "raySamples",
                    desc: "Число проверок по лучу. Больше = точнее, но дороже.",
                },
                {
                    name: "approachTime",
                    desc: "Время (сек) плавного автоподъёма камеры при коллизии.",
                },
            ],
        });
    }

    private _initForceFollowGUI(cameraFolder: FolderApi, onCameraChange: () => void) {
        const forceFolder = cameraFolder.addFolder({
            title: "Force follow",
            expanded: false,
        });

        forceFolder.addInput(this.conf.force_follow, "enable", { label: "enable" }).on("change", onCameraChange);
        forceFolder.addInput(this.conf.force_follow, "debug", { label: "debug" }).on("change", onCameraChange);
        forceFolder.addInput(this.conf.force_follow, "vector_scale", {
            label: "vector_scale",
            min: 0,
            max: 0.4,
            step: 0.001,
        }).on("change", onCameraChange);

        addConfigDescriptionList({
            folder: forceFolder,
            expanded: false,
            items: [
                {
                    name: "enable",
                    desc: "Включает отдельную реакцию камеры на наши силы, помощь среды, торможение и ударные импульсы.",
                },
                {
                    name: "debug",
                    desc: "Показывает debug-векторы force-follow прямо в сцене, когда папка Camera раскрыта.",
                },
                {
                    name: "vector_scale",
                    desc: "Масштаб world-space debug-векторов каналов камеры.",
                },
            ],
        });

        this._forceSelfCurveControl = this._initForceChannelGUI(forceFolder, "Self", this.conf.force_follow.self, "self", onCameraChange, [
            { name: "gain", desc: "Сколько нашего собственного движения/прыжка переводится в смещение камеры." },
            { name: "max_offset", desc: "Предел смещения камеры от self-канала." },
            { name: "follow_t", desc: "Время подтягивания self-канала к целевому смещению." },
        ]);
        this._forceAssistCurveControl = this._initForceChannelGUI(forceFolder, "Assist", this.conf.force_follow.assist, "assist", onCameraChange, [
            { name: "gain", desc: "Насколько помощь среды подталкивает камеру в ту же сторону." },
            { name: "max_offset", desc: "Предел смещения assist-канала." },
            { name: "follow_t", desc: "Время подтягивания assist-канала." },
        ]);
        this._forceBrakeCurveControl = this._initForceChannelGUI(forceFolder, "Brake", this.conf.force_follow.brake, "brake", onCameraChange, [
            { name: "gain", desc: "Насколько тормозящие силы оставляют камеру инертной и не дают ей резко уехать за героем." },
            { name: "max_offset", desc: "Предел смещения brake-канала." },
            { name: "follow_t", desc: "Время подтягивания brake-канала." },
        ]);
        this._forceImpactCurveControl = this._initForceChannelGUI(forceFolder, "Impact", this.conf.force_follow.impact, "impact", onCameraChange, [
            { name: "gain", desc: "Насколько контактный импульс, отскок и launch доходят до камеры." },
            { name: "max_offset", desc: "Предел смещения impact-канала." },
            { name: "follow_t", desc: "Время подтягивания impact-канала." },
        ]);

        this._initForceFollowDebugGUI(forceFolder);
    }

    private _initForceChannelGUI(
        parent: FolderApi,
        title: string,
        channel: HeroCameraForceFollowChannelConfig,
        key: string,
        onCameraChange: () => void,
        descItems: Array<{ name: string; desc: string; }>,
    ) {
        const folder = parent.addFolder({
            title,
            expanded: false,
        });

        folder.addInput(channel, "gain", {
            label: "gain",
            min: 0,
            max: 0.5,
            step: 0.001,
        }).on("change", onCameraChange);
        folder.addInput(channel, "max_offset", {
            label: "max_offset",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);
        folder.addInput(channel, "follow_t", {
            label: "follow_t",
            min: 0,
            max: 2,
            step: 0.001,
        }).on("change", onCameraChange);

        const curveControl = addCustomBezierControl({
            folder,
            model: channel as unknown as Record<string, any>,
            curveKey: "curve",
            presetKey: "curve_preset",
            labelPreset: `${key}_curve`,
            labelCurve: `${key}_curve4`,
            onChange: onCameraChange,
        });

        addConfigDescriptionList({
            folder,
            expanded: false,
            items: [
                ...descItems,
                {
                    name: `${key}_curve / ${key}_curve4`,
                    desc: "Bezier-профиль того, как канал добирается до своего смещения.",
                },
            ],
        });

        return curveControl;
    }

    private _initForceFollowDebugGUI(forceFolder: FolderApi) {
        const debugFolder = forceFolder.addFolder({
            title: "Debug",
            expanded: false,
        });

        debugFolder.addMonitor(this._forceFollowDebug, "intent_mag", { label: "self_mag", view: "graph", min: 0, max: 20 });
        debugFolder.addMonitor(this._forceFollowDebug, "assist_mag", { label: "assist_mag", view: "graph", min: 0, max: 20 });
        debugFolder.addMonitor(this._forceFollowDebug, "brake_mag", { label: "brake_mag", view: "graph", min: 0, max: 20 });
        debugFolder.addMonitor(this._forceFollowDebug, "impact_mag", { label: "impact_mag", view: "graph", min: 0, max: 20 });
        debugFolder.addMonitor(this._forceFollowDebug, "offset_mag", { label: "offset_mag", view: "graph", min: 0, max: 2 });

        debugFolder.addMonitor(this._forceFollowDebug, "intent_x", { label: "self_x", readonly: true, format: (v: number) => v.toFixed(3) });
        debugFolder.addMonitor(this._forceFollowDebug, "intent_y", { label: "self_y", readonly: true, format: (v: number) => v.toFixed(3) });
        debugFolder.addMonitor(this._forceFollowDebug, "intent_z", { label: "self_z", readonly: true, format: (v: number) => v.toFixed(3) });
        debugFolder.addMonitor(this._forceFollowDebug, "assist_x", { label: "assist_x", readonly: true, format: (v: number) => v.toFixed(3) });
        debugFolder.addMonitor(this._forceFollowDebug, "assist_y", { label: "assist_y", readonly: true, format: (v: number) => v.toFixed(3) });
        debugFolder.addMonitor(this._forceFollowDebug, "assist_z", { label: "assist_z", readonly: true, format: (v: number) => v.toFixed(3) });
        debugFolder.addMonitor(this._forceFollowDebug, "brake_x", { label: "brake_x", readonly: true, format: (v: number) => v.toFixed(3) });
        debugFolder.addMonitor(this._forceFollowDebug, "brake_y", { label: "brake_y", readonly: true, format: (v: number) => v.toFixed(3) });
        debugFolder.addMonitor(this._forceFollowDebug, "brake_z", { label: "brake_z", readonly: true, format: (v: number) => v.toFixed(3) });
        debugFolder.addMonitor(this._forceFollowDebug, "impact_x", { label: "impact_x", readonly: true, format: (v: number) => v.toFixed(3) });
        debugFolder.addMonitor(this._forceFollowDebug, "impact_y", { label: "impact_y", readonly: true, format: (v: number) => v.toFixed(3) });
        debugFolder.addMonitor(this._forceFollowDebug, "impact_z", { label: "impact_z", readonly: true, format: (v: number) => v.toFixed(3) });
        debugFolder.addMonitor(this._forceFollowDebug, "offset_x", { label: "offset_x", readonly: true, format: (v: number) => v.toFixed(3) });
        debugFolder.addMonitor(this._forceFollowDebug, "offset_y", { label: "offset_y", readonly: true, format: (v: number) => v.toFixed(3) });
        debugFolder.addMonitor(this._forceFollowDebug, "offset_z", { label: "offset_z", readonly: true, format: (v: number) => v.toFixed(3) });
    }

    refresh({
        save = true,
        focus = null,
        debugVisible = false,
    }: {
        save?: boolean;
        focus?: Vector3 | null;
        debugVisible?: boolean;
    } = {}) {
        this._normalizeConfig();
        this._followCurveControl?.sync();
        this._forceSelfCurveControl?.sync();
        this._forceAssistCurveControl?.sync();
        this._forceBrakeCurveControl?.sync();
        this._forceImpactCurveControl?.sync();
        this.conf.target.copy(this.conf.focusOffset);
        if (!this.conf.force_follow.enable) {
            this._resetForceFollowOffsets();
            this._updateForceFollowDebug(null);
        }

        if (save) {
            this._saveConfig();
        }

        this._rootDebugVisible = debugVisible;
        this._resetLiftTween();

        if (!this.conf.enable) {
            this._cameraIsDragging = false;
        }

        const showDebug = this._isDebugVisible(debugVisible);
        if (focus) {
            const previewBaseOrbit = this._calcOrbitCameraPos(focus);
            const previewDesired = previewBaseOrbit.clone().add(this._forceTotalOffset);
            const previewOrbit = (this.orbitPosPhys ?? previewDesired).clone();
            const previewFinal = (this.posPhys ?? previewOrbit).clone();
            this._syncDebugPreview({
                focus: focus.clone(),
                orbitDesired: previewDesired.clone(),
                orbitFollow: previewOrbit,
                finalCamera: previewFinal,
                groundMinY: null,
                groundClampPoint: null,
                occlusionMinY: null,
                occlusionCameraPoint: null,
                hasGroundClamp: false,
                hasRayCollision: false,
                collisionEnabled: this.conf.collision.enable,
                samples: [],
                sceneCamera: this._debugPreviewCamera,
                forceFollow: this._buildForceFollowDebugState(previewBaseOrbit),
            }, showDebug);
        } else {
            this._debugGroup.visible = showDebug;
            if (!showDebug) {
                this._clearDebugGroup();
            }
        }
    }

    setDebugVisible(show: boolean) {
        this._rootDebugVisible = show;
        const visible = this._isDebugVisible(show);
        this._debugGroup.visible = visible;
        if (!visible) {
            this._clearDebugGroup();
        }
    }

    onDown(point: Vector2) {
        if (!this.conf.enable) return;
        this._cameraIsDragging = true;
        this._cameraDragPoint.copy(point);
    }

    onUp() {
        if (!this._cameraIsDragging) return;
        this._cameraIsDragging = false;
        this.refresh({ save: true });
    }

    onMove(point: Vector2) {
        if (!this.conf.enable || !this._cameraIsDragging) return;

        const delta = point.clone().sub(this._cameraDragPoint);
        this._cameraDragPoint.copy(point);

        // Вращение камеры по орбите вокруг героя при зажатой ЛКМ.
        this.conf.param.yaw += delta.x * Math.PI * this.confConst.rotateSpeed;
        this.conf.param.pitch += delta.y * Math.PI * this.confConst.rotateSpeed;
        this.conf.param.pitch = Math.min(
            this.confConst.pitchMax,
            Math.max(this.confConst.pitchMin, this.conf.param.pitch)
        );
    }

    snapSceneCamera(camera: PerspectiveCamera, focus: Vector3) {
        camera.zoom = 1;
        const posCamera = this.posPhys ?? this.pos ?? this._calcOrbitCameraPos(focus);
        camera.position.copy(posCamera);
        camera.lookAt(focus);
    }

    captureSceneCamera(camera: PerspectiveCamera, focus: Vector3) {
        this._adoptSceneCamera(camera, focus);
        this.refresh({
            save: true,
            focus,
            debugVisible: this._rootDebugVisible,
        });
    }

    update(
        mesh: MorphMesh,
        camera: Camera,
        delta: number,
        focus: Vector3,
        motionState: HeroCameraMotionState | null,
        debugVisible: boolean
    ) {
        if (camera instanceof PerspectiveCamera) {
            this._lastScenePerspective = camera;
        }
        this.conf.target.copy(this.conf.focusOffset);

        const baseOrbitDesired = this._calcOrbitCameraPos(focus);
        const baseOrbitTarget = this._applyCollisionPrior(mesh, focus, baseOrbitDesired);
        if (!this.orbitPosPhys) {
            this.orbitPosPhys = baseOrbitTarget.clone();
        }
        if (!this.posPhys) {
            this.posPhys = baseOrbitTarget.clone();
        }

        const followT = this._getFollowT(delta);
        this._tmpFollowCamera.copy(this.orbitPosPhys).lerp(baseOrbitTarget, followT);
        this.orbitPosPhys.copy(this._tmpFollowCamera);
        this._applyCollisionPriorToOrbitState(mesh, focus, this.orbitPosPhys);
        const forceOffset = this._applyForceFollow(motionState, delta);
        const orbitTarget = this._tmpForceOrbit.copy(this.orbitPosPhys).add(forceOffset);

        let groundMinY: number | null = null;
        let groundClampPoint: Vector3 | null = null;
        let occlusionMinY: number | null = null;
        let occlusionCameraPoint: Vector3 | null = null;
        let hasGroundClamp = false;
        let hasRayCollision = false;

        if (this.conf.collision.enable) {
            const collisionTarget = this._tmpCollisionTarget.copy(orbitTarget);
            groundMinY = this._getGroundMinY(mesh, collisionTarget);
            if (collisionTarget.y < groundMinY) {
                collisionTarget.y = groundMinY;
                hasGroundClamp = true;
            }
            groundClampPoint = hasGroundClamp
                ? collisionTarget.clone()
                : new Vector3(orbitTarget.x, groundMinY, orbitTarget.z);
            occlusionMinY = null;
            occlusionCameraPoint = null;
            hasRayCollision = false;
            this._collisionDebugSamples.length = 0;
            const collisionFollowT = hasGroundClamp ? Math.max(followT, 0.35) : 1;
            this._lastResolvedCollisionT = hasGroundClamp ? 0 : 1;
            this._collisionTPhys = this._lastResolvedCollisionT;
            this.posPhys.lerp(collisionTarget, collisionFollowT);
            this._resetLiftTween();
        } else {
            this._collisionDebugSamples.length = 0;
            this._resetLiftTween();
            this._collisionTPhys = 1;
            this._lastResolvedCollisionT = 1;
            this.posPhys.copy(orbitTarget);
        }

        this.pos.copy(this.posPhys);
        this._logCameraSpike({
            delta,
            focus,
            orbitTarget,
            orbitFollow: this.orbitPosPhys,
            finalCamera: this.posPhys,
            groundClampPoint,
            groundMinY,
            hasGroundClamp,
        });

        this._syncDebugPreview({
            focus: focus.clone(),
            orbitDesired: orbitTarget.clone(),
            orbitFollow: orbitTarget.clone(),
            finalCamera: this.posPhys.clone(),
            groundMinY,
            groundClampPoint,
            occlusionMinY,
            occlusionCameraPoint,
            hasGroundClamp,
            hasRayCollision,
            collisionEnabled: this.conf.collision.enable,
            samples: this._collisionDebugSamples,
            sceneCamera: camera,
            forceFollow: this._buildForceFollowDebugState(this.orbitPosPhys.clone()),
        }, this._isDebugVisible(debugVisible));

        if (!this.conf.enable) return;
        camera.position.copy(this.posPhys);
        camera.lookAt(focus);
    }

    private _normalizeConfig() {
        this.conf.radius = Math.min(this.confConst.radiusMax, Math.max(this.confConst.radiusMin, this._readNumber(this.conf.radius, 1.2)));
        if (!(this.conf.focusOffset instanceof Vector3)) {
            this.conf.focusOffset = objV3Get(this.conf.focusOffset ?? this.conf.target ?? new Vector3());
        } else {
            this.conf.focusOffset.copy(objV3Get(this.conf.focusOffset ?? this.conf.target));
        }
        if (!(this.conf.target instanceof Vector3)) {
            this.conf.target = objV3Get(this.conf.target ?? this.conf.focusOffset ?? new Vector3());
        } else {
            this.conf.target.copy(objV3Get(this.conf.target));
        }
        this.conf.target.copy(this.conf.focusOffset);
        if (!this.conf.param) {
            this.conf.param = { yaw: Math.PI * 0.2, pitch: 0.18 };
        }
        this.conf.log_spikes = !!this.conf?.log_spikes;
        this.conf.param.yaw = this._readNumber(this.conf?.param?.yaw, Math.PI * 0.2);
        this.conf.param.pitch = this._readNumber(this.conf?.param?.pitch, 0.18);
        this.conf.cam_follow_t = Math.max(0, this._readNumber(this.conf?.cam_follow_t, 0.12));
        this.conf.cam_follow_curve = curveFromUnknown(this.conf?.cam_follow_curve, CURVE_PRESETS.linear);
        this.conf.cam_follow_curve_preset = this._normalizePreset(this.conf?.cam_follow_curve_preset);
        if (!this.conf.force_follow) {
            this.conf.force_follow = {
                enable: true,
                debug: false,
                vector_scale: 0.08,
                self: this._makeForceChannelDefaults(0.055, 0.52, 0.06, "ease_out"),
                assist: this._makeForceChannelDefaults(0.04, 0.36, 0.12, "ease_in_out"),
                brake: this._makeForceChannelDefaults(0.028, 0.28, 0.18, "ease_in_out"),
                impact: this._makeForceChannelDefaults(0.018, 0.42, 0.24, "ease_in"),
            };
        }
        this.conf.force_follow.enable = !!this.conf?.force_follow?.enable;
        this.conf.force_follow.debug = !!this.conf?.force_follow?.debug;
        this.conf.force_follow.vector_scale = Math.max(0, this._readNumber(this.conf?.force_follow?.vector_scale, 0.08));
        this.conf.force_follow.self = this._normalizeForceChannel(this.conf.force_follow.self, this._makeForceChannelDefaults(0.055, 0.52, 0.06, "ease_out"));
        this.conf.force_follow.assist = this._normalizeForceChannel(this.conf.force_follow.assist, this._makeForceChannelDefaults(0.04, 0.36, 0.12, "ease_in_out"));
        this.conf.force_follow.brake = this._normalizeForceChannel(this.conf.force_follow.brake, this._makeForceChannelDefaults(0.028, 0.28, 0.18, "ease_in_out"));
        this.conf.force_follow.impact = this._normalizeForceChannel(this.conf.force_follow.impact, this._makeForceChannelDefaults(0.018, 0.42, 0.24, "ease_in"));
        if (!this.conf.collision) {
            this.conf.collision = {
                enable: false,
                collision_prior: false,
                surfaceOffset: 0.08,
                minGroundDistance: 0.18,
                obstacleMargin: 0.12,
                raySamples: 20,
                approachTime: 0.12,
            };
        }
        this.conf.collision.enable = !!this.conf?.collision?.enable;
        this.conf.collision.collision_prior = !!this.conf?.collision?.collision_prior;
        this.conf.collision.surfaceOffset = Math.max(0.001, this._readNumber(this.conf?.collision?.surfaceOffset, 0.08));
        this.conf.collision.minGroundDistance = Math.max(0.001, this._readNumber(this.conf?.collision?.minGroundDistance, 0.18));
        this.conf.collision.obstacleMargin = Math.max(0, this._readNumber(this.conf?.collision?.obstacleMargin, 0.12));
        this.conf.collision.raySamples = Math.max(2, Math.round(this._readNumber(this.conf?.collision?.raySamples, 20)));
        this.conf.collision.approachTime = Math.max(0.001, this._readNumber(this.conf?.collision?.approachTime, 0.12));
        this.conf.param.pitch = Math.min(
            this.confConst.pitchMax,
            Math.max(this.confConst.pitchMin, this.conf.param.pitch)
        );
    }

    private _readNumber(value: unknown, fallback: number) {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }

    private _normalizePreset(value: unknown): CurvePresetName {
        const key = String(value || "custom") as CurvePresetName;
        if (key === "custom") return key;
        if (Object.prototype.hasOwnProperty.call(CURVE_PRESETS, key)) {
            return key;
        }
        return "custom";
    }

    private _makeForceChannelDefaults(
        gain: number,
        maxOffset: number,
        followT: number,
        preset: CurvePresetName,
    ): HeroCameraForceFollowChannelConfig {
        return {
            gain,
            max_offset: maxOffset,
            follow_t: followT,
            curve: cloneCurve(CURVE_PRESETS[preset] ?? CURVE_PRESETS.linear),
            curve_preset: preset,
        };
    }

    private _normalizeForceChannel(channel: HeroCameraForceFollowChannelConfig | null | undefined, fallback: HeroCameraForceFollowChannelConfig) {
        if (!channel) {
            return fallback;
        }

        channel.gain = Math.max(0, this._readNumber(channel.gain, fallback.gain));
        channel.max_offset = Math.max(0, this._readNumber(channel.max_offset, fallback.max_offset));
        channel.follow_t = Math.max(0, this._readNumber(channel.follow_t, fallback.follow_t));
        channel.curve = curveFromUnknown(channel.curve, fallback.curve);
        channel.curve_preset = this._normalizePreset(channel.curve_preset ?? fallback.curve_preset);
        return channel;
    }

    private _applyForceFollow(motionState: HeroCameraMotionState | null, delta: number) {
        if (!this.conf.force_follow.enable || !motionState) {
            this._resetForceFollowOffsets();
            this._updateForceFollowDebug(null);
            return this._forceTotalOffset;
        }

        this._forceIntentSource.copy(motionState.intentVelocity);
        this._forceAssistSource.copy(motionState.assistVelocity);
        this._forceBrakeSource.copy(motionState.brakeVelocity);
        this._forceImpactSource.copy(motionState.impactVelocity);

        this._updateForceChannel(this._forceIntentOffset, this._forceIntentSource, this.conf.force_follow.self, delta);
        this._updateForceChannel(this._forceAssistOffset, this._forceAssistSource, this.conf.force_follow.assist, delta);
        this._updateForceChannel(this._forceBrakeOffset, this._forceBrakeSource, this.conf.force_follow.brake, delta);
        this._updateForceChannel(this._forceImpactOffset, this._forceImpactSource, this.conf.force_follow.impact, delta);

        this._forceTotalOffset
            .copy(this._forceIntentOffset)
            .add(this._forceAssistOffset)
            .add(this._forceBrakeOffset)
            .add(this._forceImpactOffset);

        this._updateForceFollowDebug(motionState);
        return this._forceTotalOffset;
    }

    private _updateForceChannel(
        current: Vector3,
        source: Vector3,
        channel: HeroCameraForceFollowChannelConfig,
        delta: number,
    ) {
        this._tmpForceTarget.copy(source).multiplyScalar(channel.gain);
        const maxOffset = Math.max(0, channel.max_offset);
        if (maxOffset > 0 && this._tmpForceTarget.length() > maxOffset) {
            this._tmpForceTarget.normalize().multiplyScalar(maxOffset);
        }

        const followT = this._getCurveFollowT(delta, channel.follow_t, channel.curve);
        current.lerp(this._tmpForceTarget, followT);
        if (current.lengthSq() <= 0.0000001 && this._tmpForceTarget.lengthSq() <= 0.0000001) {
            current.set(0, 0, 0);
        }
        return current;
    }

    private _resetForceFollowOffsets() {
        this._forceIntentOffset.set(0, 0, 0);
        this._forceAssistOffset.set(0, 0, 0);
        this._forceBrakeOffset.set(0, 0, 0);
        this._forceImpactOffset.set(0, 0, 0);
        this._forceTotalOffset.set(0, 0, 0);
        this._forceIntentSource.set(0, 0, 0);
        this._forceAssistSource.set(0, 0, 0);
        this._forceBrakeSource.set(0, 0, 0);
        this._forceImpactSource.set(0, 0, 0);
    }

    private _updateForceFollowDebug(motionState: HeroCameraMotionState | null) {
        this._copyVectorToDebug("intent", motionState?.intentVelocity ?? null);
        this._copyVectorToDebug("assist", motionState?.assistVelocity ?? null);
        this._copyVectorToDebug("brake", motionState?.brakeVelocity ?? null);
        this._copyVectorToDebug("impact", motionState?.impactVelocity ?? null);
        this._copyVectorToDebug("offset", this._forceTotalOffset);
    }

    private _copyVectorToDebug(prefix: "intent" | "assist" | "brake" | "impact" | "offset", value: Vector3 | null) {
        const x = value?.x ?? 0;
        const y = value?.y ?? 0;
        const z = value?.z ?? 0;
        (this._forceFollowDebug as any)[`${prefix}_x`] = Number(x.toFixed(4));
        (this._forceFollowDebug as any)[`${prefix}_y`] = Number(y.toFixed(4));
        (this._forceFollowDebug as any)[`${prefix}_z`] = Number(z.toFixed(4));
        (this._forceFollowDebug as any)[`${prefix}_mag`] = Number((value ? value.length() : 0).toFixed(4));
    }

    private _buildForceFollowDebugState(orbitBase: Vector3) {
        if (!this.conf.force_follow.enable && !this.conf.force_follow.debug) {
            return null;
        }

        return {
            orbitBase: orbitBase.clone(),
            intent: this._forceIntentSource.clone(),
            assist: this._forceAssistSource.clone(),
            brake: this._forceBrakeSource.clone(),
            impact: this._forceImpactSource.clone(),
            intentOffset: this._forceIntentOffset.clone(),
            assistOffset: this._forceAssistOffset.clone(),
            brakeOffset: this._forceBrakeOffset.clone(),
            impactOffset: this._forceImpactOffset.clone(),
            totalOffset: this._forceTotalOffset.clone(),
        };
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

    private _isGuiWheelEvent(event: WheelEvent) {
        const guiRoot = options.gui?.element;
        if (!guiRoot) return false;

        if (event.target instanceof Node && guiRoot.contains(event.target)) {
            return true;
        }

        const activeElement = document.activeElement;
        return activeElement instanceof Node && guiRoot.contains(activeElement);
    }

    private readonly _onWheelCamera = (event: WheelEvent) => {
        if (!this.conf.enable) return;
        if (this._isGuiWheelEvent(event)) return;

        // Во время движения герой удерживает Shift, и часть браузеров
        // перекидывает wheel из deltaY в deltaX. Берём доминирующую ось,
        // чтобы zoom камеры продолжал работать в движении.
        const rawDelta = Math.abs(event.deltaY) >= Math.abs(event.deltaX)
            ? event.deltaY
            : event.deltaX;
        const delta = Math.sign(rawDelta);
        if (delta === 0) return;

        const next = this.conf.radius + delta * this.confConst.radiusStep;
        this.conf.radius = Math.min(this.confConst.radiusMax, Math.max(this.confConst.radiusMin, next));
        this._resetLiftTween();
        this.refresh({ save: true });
        event.preventDefault();
    };

    private _syncDebugPreview(state: HeroCameraDebugState, show: boolean) {
        this._debugGroup.visible = show;
        if (!show) {
            this._clearDebugGroup();
            return;
        }

        const focus = state.focus;
        const cameraPos = state.finalCamera;
        const orbitDesired = state.orbitDesired;
        const orbitFollow = state.orbitFollow;

        this._clearDebugGroup();

        this._debugGroup.add(this._debugFactory.makeSphere(focus, 0.016, "#3afc78"));
        this._debugGroup.add(this._debugFactory.makeSphere(cameraPos, 0.02, "#b744ff"));
        this._debugGroup.add(this._debugFactory.makeLine(focus, cameraPos, "#55ff44", 0.01));

        this._debugGroup.add(this._debugFactory.makeSphere(orbitDesired, 0.014, "#ffd047"));
        this._debugGroup.add(this._debugFactory.makeLine(focus, orbitDesired, "#ffd047", 0.006));

        if (orbitFollow.distanceToSquared(orbitDesired) > 0.000001) {
            this._debugGroup.add(this._debugFactory.makeSphere(orbitFollow, 0.012, "#ff9a2f"));
            this._debugGroup.add(this._debugFactory.makeLine(orbitFollow, orbitDesired, "#ff9a2f", 0.004));
        }

        if (state.forceFollow) {
            const vectorScale = this.conf.force_follow.vector_scale;
            const forceFollow = state.forceFollow;
            if (forceFollow.orbitBase.distanceToSquared(orbitDesired) > 0.000001) {
                this._debugGroup.add(this._debugFactory.makeSphere(forceFollow.orbitBase, 0.0105, "#8de2ff"));
                this._debugGroup.add(this._debugFactory.makeLine(forceFollow.orbitBase, orbitDesired, "#8de2ff", 0.0035));
            }

            if (vectorScale > 0) {
                this._drawDebugVector(focus, forceFollow.intent, "#30e3ff", vectorScale, 0.0042);
                this._drawDebugVector(focus, forceFollow.assist, "#7dd3fc", vectorScale, 0.004);
                this._drawDebugVector(focus, forceFollow.brake, "#ffb347", vectorScale, 0.004);
                this._drawDebugVector(focus, forceFollow.impact, "#ff5c5c", vectorScale, 0.0045);
            }

            this._drawDebugVector(forceFollow.orbitBase, forceFollow.intentOffset, "#30e3ff", 1, 0.0042);
            this._drawDebugVector(forceFollow.orbitBase, forceFollow.assistOffset, "#7dd3fc", 1, 0.004);
            this._drawDebugVector(forceFollow.orbitBase, forceFollow.brakeOffset, "#ffb347", 1, 0.004);
            this._drawDebugVector(forceFollow.orbitBase, forceFollow.impactOffset, "#ff5c5c", 1, 0.0045);
            this._drawDebugVector(forceFollow.orbitBase, forceFollow.totalOffset, "#ffffff", 1, 0.005);
        }

        const lensSource = state.sceneCamera instanceof PerspectiveCamera
            ? state.sceneCamera
            : this._lastScenePerspective;
        if (lensSource instanceof PerspectiveCamera) {
            this._debugPreviewCamera.fov = lensSource.fov;
            this._debugPreviewCamera.aspect = lensSource.aspect;
            this._debugPreviewCamera.near = lensSource.near;
            this._debugPreviewCamera.far = lensSource.far;
            this._debugPreviewCamera.zoom = lensSource.zoom;
        }
        this._debugPreviewCamera.position.copy(cameraPos);
        this._debugPreviewCamera.up.set(0, 1, 0);
        this._debugPreviewCamera.lookAt(focus);
        this._debugPreviewCamera.updateProjectionMatrix();
        this._debugPreviewCamera.updateMatrixWorld(true);

        const viewDir = focus.clone().sub(cameraPos);
        const viewLen = Math.max(0.2, viewDir.length() * 0.25);
        if (viewDir.lengthSq() > 0.000001) {
            this._debugPreviewCamera.getWorldDirection(this._debugForward).normalize();
            this._debugRight.setFromMatrixColumn(this._debugPreviewCamera.matrixWorld, 0).normalize();
            this._debugUp.setFromMatrixColumn(this._debugPreviewCamera.matrixWorld, 1).normalize();

            this._drawDebugFrustum(cameraPos, focus);

            this._debugGroup.add(this._debugFactory.makeLine(cameraPos, cameraPos.clone().add(this._debugForward.clone().multiplyScalar(viewLen)), "#ff6bf2", 0.006));
            this._debugGroup.add(this._debugFactory.makeLine(cameraPos, cameraPos.clone().add(this._debugRight.clone().multiplyScalar(viewLen * 0.5)), "#30e3ff", 0.004));
            this._debugGroup.add(this._debugFactory.makeLine(cameraPos, cameraPos.clone().add(this._debugUp.clone().multiplyScalar(viewLen * 0.5)), "#3afc78", 0.004));
        }

        if (!state.collisionEnabled) {
            return;
        }

        if (state.groundClampPoint) {
            this._debugGroup.add(this._debugFactory.makeSphere(state.groundClampPoint, 0.012, state.hasGroundClamp ? "#ff8a2b" : "#8c6b52"));
            this._debugGroup.add(this._debugFactory.makeLine(orbitFollow, state.groundClampPoint, "#ff8a2b", 0.0035));
        }

        if (state.occlusionCameraPoint) {
            this._debugGroup.add(this._debugFactory.makeSphere(state.occlusionCameraPoint, 0.013, state.hasRayCollision ? "#ff3b30" : "#8a8a8a"));
            this._debugGroup.add(this._debugFactory.makeLine(orbitFollow, state.occlusionCameraPoint, "#ff3b30", 0.0045));
        }

        state.samples.forEach((sample) => {
            const color = sample.blocksRay ? "#ff5c5c" : "#2ad4ff";
            const rayColor = sample.blocksRay ? "#ffffff" : "#8894aa";
            this._debugGroup.add(this._debugFactory.makeSphere(sample.rayPoint, sample.blocksRay ? 0.008 : 0.0055, rayColor));
            this._debugGroup.add(this._debugFactory.makeSphere(sample.surfacePoint, sample.blocksRay ? 0.009 : 0.006, color));
            this._debugGroup.add(this._debugFactory.makeLine(sample.rayPoint, sample.surfacePoint, color, sample.blocksRay ? 0.0028 : 0.0018));

            if (sample.blocksRay) {
                this._debugGroup.add(this._debugFactory.makeSphere(sample.requiredCameraPoint, 0.0075, "#ffb347"));
                this._debugGroup.add(this._debugFactory.makeLine(sample.surfacePoint, sample.requiredCameraPoint, "#ffb347", 0.0018));
            }
        });
    }

    private _isDebugVisible(rootVisible = this._rootDebugVisible) {
        if (!rootVisible || !this._cameraFolder?.expanded) {
            return false;
        }
        return !this.conf.enable || this.conf.force_follow.enable || this.conf.force_follow.debug;
    }

    private _drawDebugVector(origin: Vector3, vector: Vector3, color: string, scale: number, radius = 0.004) {
        if (scale <= 0 || vector.lengthSq() <= 0.0000001) {
            return;
        }

        const target = origin.clone().add(vector.clone().multiplyScalar(scale));
        if (target.distanceToSquared(origin) <= 0.0000001) {
            return;
        }

        this._debugGroup.add(this._debugFactory.makeLine(origin, target, color, radius));
        this._debugGroup.add(this._debugFactory.makeSphere(target, Math.max(0.008, radius * 1.8), color));
    }

    private _clearDebugGroup() {
        while (this._debugGroup.children.length) {
            const child = this._debugGroup.children[this._debugGroup.children.length - 1];
            this._debugGroup.remove(child);
            this._disposeDebugObject(child);
        }
    }

    private _disposeDebugObject(obj: Object3D | null) {
        if (!obj) return;

        obj.traverse((it: Object3D) => {
            //@ts-ignore
            it.geometry?.dispose?.();

            //@ts-ignore
            const mat = it.material;
            if (!mat) return;

            if (Array.isArray(mat)) {
                mat.forEach((material) => material?.dispose?.());
                return;
            }

            mat.dispose?.();
        });

        obj.clear();
    }

    private _calcOrbitCameraPos(
        focus: Vector3,
        pitch = this.conf.param.pitch,
        yaw = this.conf.param.yaw,
        radius = this.conf.radius,
    ) {
        const safeRadius = Math.max(this.confConst.radiusMin, radius);
        const cosPitch = Math.cos(pitch);
        const sinPitch = Math.sin(pitch);
        const cosYaw = Math.cos(yaw);
        const sinYaw = Math.sin(yaw);

        return focus.clone().add(
            new Vector3(
                cosYaw * cosPitch * safeRadius,
                sinPitch * safeRadius,
                sinYaw * cosPitch * safeRadius
            )
        );
    }

    private _applyCollisionPrior(mesh: MorphMesh, focus: Vector3, desiredCameraPos: Vector3) {
        if (!this.conf.collision.enable || !this.conf.collision.collision_prior) {
            return desiredCameraPos;
        }

        const desiredPitch = this.conf.param.pitch;
        const desiredLimits = this._getCollisionLimits(mesh, focus, desiredCameraPos, false);
        if (desiredLimits.requiredMinY <= desiredCameraPos.y + 0.00001) {
            return desiredCameraPos;
        }

        let low: number = desiredPitch;
        let high: number = this.confConst.pitchMax;
        let safePos = this._calcOrbitCameraPos(focus, high);
        const highLimits = this._getCollisionLimits(mesh, focus, safePos, false);

        if (highLimits.requiredMinY > safePos.y + 0.00001) {
            safePos.y = Math.max(safePos.y, highLimits.requiredMinY);
            return safePos;
        }

        for (let i = 0; i < 14; i++) {
            const mid = (low + high) * 0.5;
            const midPos = this._calcOrbitCameraPos(focus, mid);
            const midLimits = this._getCollisionLimits(mesh, focus, midPos, false);

            if (midLimits.requiredMinY <= midPos.y + 0.00001) {
                high = mid;
                safePos = midPos;
            } else {
                low = mid;
            }
        }

        return safePos;
    }

    private _applyCollisionPriorToOrbitState(mesh: MorphMesh, focus: Vector3, orbitPos: Vector3) {
        if (!this.conf.collision.enable) {
            return;
        }

        const limits = this._getCollisionLimits(mesh, focus, orbitPos, false);
        if (limits.requiredMinY <= orbitPos.y + 0.00001) {
            return;
        }

        const toCamera = orbitPos.clone().sub(focus);
        const radius = Math.max(this.confConst.radiusMin, toCamera.length());
        if (radius <= 0.000001) return;

        const currentYaw = Math.atan2(toCamera.z, toCamera.x);
        const safeRatio = MathUtils.clamp((limits.requiredMinY - focus.y) / radius, -1, 1);
        const safePitch = Math.asin(safeRatio);

        orbitPos.copy(this._calcOrbitCameraPos(focus, safePitch, currentYaw, radius));
    }

    private _drawDebugFrustum(cameraPos: Vector3, focus: Vector3) {
        const aspect = Math.max(0.0001, this._debugPreviewCamera.aspect || 1);
        const effectiveFov = MathUtils.degToRad(
            typeof this._debugPreviewCamera.getEffectiveFOV === "function"
                ? this._debugPreviewCamera.getEffectiveFOV()
                : this._debugPreviewCamera.fov
        );
        const tanHalfFov = Math.tan(effectiveFov * 0.5);
        const focusDistance = Math.max(0.08, cameraPos.distanceTo(focus));
        const previewNear = Math.max(0.05, Math.min(0.18, focusDistance * 0.18));
        const previewFar = Math.max(
            previewNear + 0.18,
            Math.min(focusDistance, Math.max(this.conf.radius * 0.9, 1.25))
        );

        const makeCorners = (distance: number) => {
            const halfHeight = tanHalfFov * distance;
            const halfWidth = halfHeight * aspect;
            const center = cameraPos.clone().add(this._debugForward.clone().multiplyScalar(distance));

            return {
                center,
                rt: center.clone().add(this._debugUp.clone().multiplyScalar(halfHeight)).add(this._debugRight.clone().multiplyScalar(halfWidth)),
                lt: center.clone().add(this._debugUp.clone().multiplyScalar(halfHeight)).add(this._debugRight.clone().multiplyScalar(-halfWidth)),
                rb: center.clone().add(this._debugUp.clone().multiplyScalar(-halfHeight)).add(this._debugRight.clone().multiplyScalar(halfWidth)),
                lb: center.clone().add(this._debugUp.clone().multiplyScalar(-halfHeight)).add(this._debugRight.clone().multiplyScalar(-halfWidth)),
            };
        };

        const near = makeCorners(previewNear);
        const far = makeCorners(previewFar);

        this._debugGroup.add(this._debugFactory.makeLine(near.lt, near.rt, "#7cf7ff", 0.0028));
        this._debugGroup.add(this._debugFactory.makeLine(near.rt, near.rb, "#7cf7ff", 0.0028));
        this._debugGroup.add(this._debugFactory.makeLine(near.rb, near.lb, "#7cf7ff", 0.0028));
        this._debugGroup.add(this._debugFactory.makeLine(near.lb, near.lt, "#7cf7ff", 0.0028));

        this._debugGroup.add(this._debugFactory.makeLine(far.lt, far.rt, "#3b7bff", 0.0022));
        this._debugGroup.add(this._debugFactory.makeLine(far.rt, far.rb, "#3b7bff", 0.0022));
        this._debugGroup.add(this._debugFactory.makeLine(far.rb, far.lb, "#3b7bff", 0.0022));
        this._debugGroup.add(this._debugFactory.makeLine(far.lb, far.lt, "#3b7bff", 0.0022));

        this._debugGroup.add(this._debugFactory.makeLine(cameraPos, far.lt, "#b0c7ff", 0.0022));
        this._debugGroup.add(this._debugFactory.makeLine(cameraPos, far.rt, "#b0c7ff", 0.0022));
        this._debugGroup.add(this._debugFactory.makeLine(cameraPos, far.rb, "#b0c7ff", 0.0022));
        this._debugGroup.add(this._debugFactory.makeLine(cameraPos, far.lb, "#b0c7ff", 0.0022));
        this._debugGroup.add(this._debugFactory.makeLine(near.center, far.center, "#4da9ff", 0.0024));
    }

    private _adoptSceneCamera(camera: PerspectiveCamera, focus: Vector3) {
        const toCamera = camera.position.clone().sub(focus);
        const radius = Math.max(this.confConst.radiusMin, Math.min(this.confConst.radiusMax, toCamera.length()));
        if (radius <= 0.000001) return;

        const horizontal = Math.hypot(toCamera.x, toCamera.z);
        this.conf.radius = radius;
        this.conf.param.yaw = Math.atan2(toCamera.z, toCamera.x);
        this.conf.param.pitch = Math.atan2(toCamera.y, Math.max(0.000001, horizontal));
        this.conf.param.pitch = Math.min(
            this.confConst.pitchMax,
            Math.max(this.confConst.pitchMin, this.conf.param.pitch)
        );

        this.orbitPosPhys = camera.position.clone();
        this.posPhys = camera.position.clone();
        this.pos.copy(camera.position);
        this._resetLiftTween();
    }

    private _getCollisionLimits(
        mesh: MorphMesh,
        focus: Vector3,
        cameraPos: Vector3,
        captureSamples = true,
    ) {
        const groundMinY = this._getGroundMinY(mesh, cameraPos);
        const baseY = Math.max(cameraPos.y, groundMinY);

        return {
            groundMinY,
            baseY,
            occlusionMinY: null,
            requiredMinY: groundMinY,
        };
    }

    private _getGroundMinY(mesh: MorphMesh, cameraPos: Vector3) {
        const minGroundDistance = Math.max(
            0.001,
            this._readNumber(this.conf.collision.minGroundDistance, 0.18),
        );
        return mesh.sampleHeight(cameraPos) + minGroundDistance;
    }

    private _resolveGroundCollisionTarget(
        mesh: MorphMesh,
        focus: Vector3,
        desiredCameraPos: Vector3,
        out: Vector3,
        startOut: Vector3 = this._tmpCollisionStart,
    ) {
        startOut.copy(focus);
        const focusGroundMinY = this._getGroundMinY(mesh, startOut);
        if (startOut.y < focusGroundMinY) {
            startOut.y = focusGroundMinY;
        }

        out.copy(startOut);
        let bestT = 0;

        let low = 0;
        let high = 1;
        for (let i = 0; i < this.confConst.collisionSolveIterations; i++) {
            const t = (low + high) * 0.5;
            this._tmpCollisionPoint.lerpVectors(startOut, desiredCameraPos, t);
            const pointGroundMinY = this._getGroundMinY(mesh, this._tmpCollisionPoint);
            if (this._tmpCollisionPoint.y >= pointGroundMinY - 0.00001) {
                out.copy(this._tmpCollisionPoint);
                bestT = t;
                low = t;
            } else {
                high = t;
            }
        }

        if (bestT >= 1 - 0.0001) {
            out.copy(desiredCameraPos);
            bestT = 1;
        }

        this._lastResolvedCollisionT = bestT;

        return out;
    }

    private _getOcclusionMinY(mesh: MorphMesh, focus: Vector3, cameraPos: Vector3, captureSamples = true) {
        if (captureSamples) {
            this._collisionDebugSamples.length = 0;
        }
        if (cameraPos.distanceToSquared(focus) <= 0.000001) {
            return cameraPos.y;
        }

        const surfaceOffset = Math.max(0.001, this._readNumber(this.conf.collision.surfaceOffset, 0.08));
        const obstacleMargin = Math.max(0, this._readNumber(this.conf.collision.obstacleMargin, 0.12));
        const raySamples = Math.max(2, Math.round(this._readNumber(this.conf.collision.raySamples, 20)));
        let occlusionMinY = cameraPos.y;

        for (let i = 1; i < raySamples; i++) {
            const t = i / raySamples;
            this._tmpCollisionPoint.lerpVectors(focus, cameraPos, t);

            const surfaceY = mesh.sampleHeight(this._tmpCollisionPoint) + surfaceOffset + obstacleMargin;
            const requiredEndY = focus.y + (surfaceY - focus.y) / Math.max(t, 0.0001);
            const blocksRay = requiredEndY > cameraPos.y + 0.00001;

            if (captureSamples) {
                this._collisionDebugSamples.push({
                    t,
                    rayPoint: this._tmpCollisionPoint.clone(),
                    surfacePoint: new Vector3(this._tmpCollisionPoint.x, surfaceY, this._tmpCollisionPoint.z),
                    requiredCameraPoint: new Vector3(cameraPos.x, requiredEndY, cameraPos.z),
                    blocksRay,
                });
            }

            if (requiredEndY > occlusionMinY) {
                occlusionMinY = requiredEndY;
            }
        }

        return occlusionMinY;
    }

    private _updateLiftTween(currentY: number, targetY: number, delta: number) {
        if (targetY <= currentY + 0.00001) {
            this._resetLiftTween();
            return currentY;
        }

        const needRestart =
            !this._liftTween.active ||
            targetY > this._liftTween.toY + 0.00001 ||
            currentY < this._liftTween.fromY - 0.00001;

        if (needRestart) {
            this._liftTween.active = true;
            this._liftTween.fromY = currentY;
            this._liftTween.toY = targetY;
            this._liftTween.elapsed = 0;
        }

        const duration = Math.max(0.001, this._readNumber(this.conf.collision.approachTime, 0.12));
        this._liftTween.elapsed = Math.min(duration, this._liftTween.elapsed + delta);
        const t = easeInOutSine(this._liftTween.elapsed / duration);
        const y = this._liftTween.fromY + (this._liftTween.toY - this._liftTween.fromY) * t;

        if (this._liftTween.elapsed >= duration - 0.000001) {
            this._liftTween.active = false;
        }

        return y;
    }

    private _resetLiftTween() {
        this._liftTween.active = false;
        this._liftTween.elapsed = 0;
    }

    private _saveConfig() {
        options.Set("confCamera", this.conf);
    }

    private _logCameraSpike({
        delta,
        focus,
        orbitTarget,
        orbitFollow,
        finalCamera,
        groundClampPoint,
        groundMinY,
        hasGroundClamp,
    }: {
        delta: number;
        focus: Vector3;
        orbitTarget: Vector3;
        orbitFollow: Vector3;
        finalCamera: Vector3;
        groundClampPoint: Vector3 | null;
        groundMinY: number | null;
        hasGroundClamp: boolean;
    }) {
        if (!this.conf.log_spikes) {
            this._prevFocus.copy(focus);
            this._prevOrbitFollow.copy(orbitFollow);
            this._prevFinalCamera.copy(finalCamera);
            this._hasSpikePrevState = true;
            return;
        }

        if (!this._hasSpikePrevState) {
            this._prevFocus.copy(focus);
            this._prevOrbitFollow.copy(orbitFollow);
            this._prevFinalCamera.copy(finalCamera);
            this._hasSpikePrevState = true;
            return;
        }

        const now = performance.now();
        const cameraJump = finalCamera.distanceTo(this._prevFinalCamera);
        const orbitJump = orbitFollow.distanceTo(this._prevOrbitFollow);
        const focusJump = focus.distanceTo(this._prevFocus);
        const clampOffset = groundClampPoint ? groundClampPoint.distanceTo(orbitFollow) : 0;

        const prevViewLenSq = this._tmpPrevViewDir.copy(this._prevFocus).sub(this._prevFinalCamera).lengthSq();
        const currViewLenSq = this._tmpCurrViewDir.copy(focus).sub(finalCamera).lengthSq();
        let viewAngleDeg = 0;
        if (prevViewLenSq > 0.000001 && currViewLenSq > 0.000001) {
            viewAngleDeg = MathUtils.radToDeg(
                this._tmpPrevViewDir.normalize().angleTo(this._tmpCurrViewDir.normalize())
            );
        }

        const reasons: string[] = [];
        if (cameraJump >= this.confConst.spikePosDelta) reasons.push("camera_jump");
        if (viewAngleDeg >= this.confConst.spikeViewAngleDeg) reasons.push("view_angle");
        if (clampOffset >= this.confConst.spikeClampDelta) reasons.push("ground_clamp");

        if (
            reasons.length &&
            now - this._lastSpikeLogAt >= this.confConst.spikeLogCooldownMs
        ) {
            this._lastSpikeLogAt = now;
            const payload = {
                reason: reasons.join(","),
                dt: Number(delta.toFixed(4)),
                cameraJump: Number(cameraJump.toFixed(4)),
                orbitJump: Number(orbitJump.toFixed(4)),
                focusJump: Number(focusJump.toFixed(4)),
                viewAngleDeg: Number(viewAngleDeg.toFixed(2)),
                clampOffset: Number(clampOffset.toFixed(4)),
                groundMinY: groundMinY == null ? null : Number(groundMinY.toFixed(4)),
                hasGroundClamp,
                resolvedCollisionT: Number(this._lastResolvedCollisionT.toFixed(4)),
                collisionTPhys: this._collisionTPhys == null ? null : Number(this._collisionTPhys.toFixed(4)),
                focus: this._toXYZ(focus),
                orbitTarget: this._toXYZ(orbitTarget),
                orbitFollow: this._toXYZ(orbitFollow),
                finalCamera: this._toXYZ(finalCamera),
                groundClampPoint: this._toXYZ(groundClampPoint),
                conf: {
                    enable: this.conf.enable,
                    collision: this.conf.collision.enable,
                    collision_prior: this.conf.collision.collision_prior,
                    yaw: Number(this.conf.param.yaw.toFixed(4)),
                    pitch: Number(this.conf.param.pitch.toFixed(4)),
                    radius: Number(this.conf.radius.toFixed(4)),
                    cam_follow_t: Number(this.conf.cam_follow_t.toFixed(4)),
                },
            };

            console.warn("[HeroCamera spike]", payload);
            if (cameraJump >= 0.2 || viewAngleDeg >= 20) {
                console.warn("[HeroCamera spike json]", JSON.stringify(payload));
            }
        }

        this._prevFocus.copy(focus);
        this._prevOrbitFollow.copy(orbitFollow);
        this._prevFinalCamera.copy(finalCamera);
    }

    private _getFollowT(delta: number) {
        return this._getCurveFollowT(delta, this.conf.cam_follow_t, this.conf.cam_follow_curve);
    }

    private _getCurveFollowT(delta: number, followTime: number, curve: Curve4) {
        const safeFollowTime = Math.max(0, this._readNumber(followTime, 0));
        if (safeFollowTime <= 0.000001) {
            return 1;
        }

        // Время задаётся в секундах как "инерция подтягивания" камеры к целевой точке.
        const linearT = clamp01(1 - Math.exp(-delta / safeFollowTime));
        return evalCurve(curve, linearT);
    }

    private _toXYZ(v: Vector3 | null) {
        if (!v) return null;
        return {
            x: Number(v.x.toFixed(4)),
            y: Number(v.y.toFixed(4)),
            z: Number(v.z.toFixed(4)),
        };
    }
}
