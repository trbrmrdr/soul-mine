import { FolderApi } from "tweakpane";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableBinding,
    addConfigResetButton,
    addCustomBezierControl,
    addLabeledSectionBlade,
    linkTweakpaneNumberBindings,
    linkTweakpaneNumberReference,
    linkTweakpaneIntervalEndpointReference,
    CustomBezierControl,
    DebugLegendItem,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import {
    HERO_FIELD_ARCADE_CAPTURE_INFO,
    HERO_FIELD_ARCADE_CAPTURE_MONITORS,
    HERO_FIELD_ARCADE_LAYER_INFO,
    HERO_FIELD_ARCADE_LAYER_MONITORS,
    HERO_FIELD_ARCADE_SURFACE_INFO,
    HERO_FIELD_ARCADE_SURFACE_MONITORS,
    HERO_FIELD_BODY_LEGACY_INFO,
    HERO_FIELD_COLLIDER_INFO,
    HERO_FIELD_GRAVITY_INFO,
    HERO_FIELD_INFO,
    HERO_FIELD_MONITORS,
    HERO_FIELD_NEAR_FIELD_LEGACY_INFO,
    HERO_SPACE_FIELD_INFO,
    HERO_MOTION_GLIDE_INFO,
    HERO_MOTION_GLIDE_MONITORS,
    HERO_MOTION_TERRAIN_APPROACH_INFO,
    HERO_MOTION_TERRAIN_APPROACH_MONITORS,
    HERO_MOTION_AIR_LIFT_INFO,
    HERO_MOTION_AIR_LIFT_MONITORS,
    HERO_MOTION_AUTOMATIC_LANDING_INFO,
    HERO_MOTION_BOOST_INFO,
    HERO_MOTION_BOOST_MONITORS,
    createHeroMotionCameraDefaultInfo,
    HERO_MOTION_CAMERA_CONTROL_INFO,
    HERO_MOTION_CAMERA_CONTROL_MONITORS,
    HERO_MOTION_CAMERA_DIRECTIONAL_INFO,
    HERO_MOTION_CAMERA_DIRECTIONAL_MONITORS,
    HERO_MOTION_CAMERA_LEGACY_INFO,
    HERO_MOTION_CAMERA_LEGACY_MONITORS,
    HERO_MOTION_CAPABILITY_INFO,
    HERO_MOTION_AGILITY_INFO,
    HERO_MOTION_AGILITY_MONITORS,
    HERO_MOTION_CRUISE_INFO,
    HERO_MOTION_CRUISE_MONITORS,
    HERO_MOTION_DIVE_INFO,
    HERO_MOTION_DIVE_MONITORS,
    HERO_MOTION_AIR_MOVEMENT_PHASES_INFO,
    HERO_MOTION_INTERACTION_INFO,
    HERO_MOTION_JUMP_INFO,
    HERO_MOTION_JUMP_MONITORS,
    HERO_MOTION_LANDING_ASSIST_INFO,
    HERO_MOTION_LANDING_ASSIST_MONITORS,
    HERO_MOTION_MOVE_LEGACY_INFO,
    HERO_MOTION_ROOT_INFO,
    HERO_MOTION_START_INFO,
    HERO_MOTION_START_MONITORS,
    HERO_MOTION_WORLD_MODE_INFO,
    HERO_MOTION_GUI,
    HERO_POSE_BANK_ACTIVATION_INFO,
    HERO_POSE_BANK_ACTIVATION_MONITORS,
    HERO_POSE_HEADING_BANK_INFO,
    HERO_POSE_HEADING_MODE_CONTROL,
    HERO_POSE_HEADING_BANK_MONITORS,
    HERO_POSE_REVERSE_BRAKE_INFO,
    HERO_POSE_REVERSE_BRAKE_MONITORS,
    HERO_POSE_ROOT_INFO,
    HERO_POSE_SURFACE_GUARDS_INFO,
    HERO_POSE_SURFACE_GUARDS_MONITORS,
    HERO_POSE_VERTICAL_PITCH_INFO,
    HERO_POSE_VERTICAL_PITCH_MONITORS,
} from "./HeroMotionGuiMeta";
import {
    HERO_GLIDE_DEBUG_LEGEND,
    HERO_BOOST_DEBUG_LEGEND,
    HERO_CAPABILITY_DEBUG_LEGEND,
    HERO_CRUISE_DEBUG_LEGEND,
    HERO_DIVE_DEBUG_LEGEND,
    HERO_GAUGES_DEBUG_LEGEND,
    HERO_INTERACTION_DEBUG_LEGEND,
    HERO_JUMP_DEBUG_LEGEND,
    HERO_LANDING_DEBUG_LEGEND,
    HERO_MOTION_DEBUG_LEGEND,
    HERO_POSE_DEBUG_LEGEND,
    HERO_START_DEBUG_LEGEND,
    HERO_TERRAIN_APPROACH_DEBUG_LEGEND,
} from "./HeroDebugGuiMeta";
import { createHeroMotionDefaultConfig } from "./HeroMotionConfig";
import { HeroMotionConfig } from "./HeroMotionTypes";
import { initHeroSimplePhysicsGui } from "./HeroSimplePhysicsGui";

type HeroMotionGuiRuntime = Record<string, any>;
type HeroMotionNumberBinding = Parameters<typeof linkTweakpaneNumberReference>[0]["sourceBinding"];
type HeroMotionIntervalBinding = Parameters<typeof linkTweakpaneIntervalEndpointReference>[0]["sourceBinding"];

type ProceduralPoseSourceBindings = {
    alignHeightBinding: HeroMotionNumberBinding;
    alignHeightAncestors: FolderApi[];
    landingHeightRangeBinding: HeroMotionIntervalBinding;
    landingHeightRangeAncestors: FolderApi[];
};

type InitHeroMotionGuiArgs = {
    rootFolder: FolderApi;
    motionFolder?: FolderApi;
    worldModeFolder?: FolderApi;
    fieldRootFolder?: FolderApi;
    interactionRootFolder?: FolderApi;
    cameraControlFolder?: FolderApi;
    conf: HeroMotionConfig;
    fieldInfoRuntime: HeroMotionGuiRuntime;
    speedInfoRuntime: HeroMotionGuiRuntime;
    animationRuntime: HeroMotionGuiRuntime;
    onChange: () => void;
};

export type HeroMotionGuiHandles = {
    motionFolder: FolderApi;
    flightCycleFolder: FolderApi;
    startFolder: FolderApi;
    glideFolder: FolderApi;
    airLiftFolder: FolderApi;
    diveFolder: FolderApi;
    landingAssistFolder: FolderApi;
    automaticLandingFolder: FolderApi;
    cameraControlFolder: FolderApi;
    /** Цепочка предков cameraControlFolder под root (без самого root). */
    cameraControlAncestors: FolderApi[];
    cameraControlModeBinding: { element: HTMLElement };
    cameraControlLegacyFolder: FolderApi;
    cameraControlDirectionalFolder: FolderApi;
    reverseBrakeFolder: FolderApi;
    proceduralPoseFolder: FolderApi;
    headingBankFolder: FolderApi;
    poseHeadingModeBinding: { element: HTMLElement };
    fieldRootFolder: FolderApi;
    fieldFolder: FolderApi;
    fieldControllerBinding: { element: HTMLElement };
    gravityFolder: FolderApi;
    worldPhysicsBinding: { element: HTMLElement } | null;
    interactionFolder: FolderApi;
    interactionOffsetBinding: { disabled: boolean };
    bodyFolder: FolderApi;
    nearFieldFolder: FolderApi;
    colliderFolder: FolderApi;
    legacyMoveFolder: FolderApi;
    arcadeFlowFolder: FolderApi;
    arcadeCaptureFolder: FolderApi;
    arcadeLayerFolder: FolderApi;
    arcadeSurfaceFolder: FolderApi;
    speedFolder: FolderApi;
    /** Фасад `Hero / Simple Physics` над теми же ключами confHero. */
    simplePhysicsFolder: FolderApi;
    worldModeFolder: FolderApi;
    legacyTravelFolder: FolderApi;
    fieldCurveControl: CustomBezierControl;
    jumpCurveControl: CustomBezierControl;
    diveCurveControl: CustomBezierControl;
    proceduralPoseCurveControls: CustomBezierControl[];
};

export function initHeroMotionGui({
    rootFolder,
    motionFolder: externalMotionFolder,
    worldModeFolder,
    fieldRootFolder: externalFieldRootFolder,
    interactionRootFolder,
    cameraControlFolder: externalCameraControlFolder,
    conf,
    fieldInfoRuntime,
    speedInfoRuntime,
    animationRuntime,
    onChange,
}: InitHeroMotionGuiArgs): HeroMotionGuiHandles {
    const motionFolder = externalMotionFolder ?? rootFolder.addFolder({
        title: "Character motion",
        expanded: false,
    });
    const fieldRootFolder = externalFieldRootFolder ?? rootFolder.addFolder({
        title: "Space Field",
        expanded: false,
    });

    const addSection = (folder: FolderApi, title: string) => {
        addLabeledSectionBlade({ folder, title, accent: HERO_MOTION_GUI.accent });
    };
    const addReset = (
        folder: FolderApi,
        target: Record<string, any>,
        getDefaults: () => Record<string, any>,
        tooltip: string,
        onReset: () => void = onChange,
    ) => {
        addConfigResetButton({ folder, target, getDefaults, tooltip, onReset });
    };
    const addMotionGroupDebugToggle = (
        folder: FolderApi,
        key: string,
        tooltip: string,
        legend: readonly DebugLegendItem[],
    ) => {
        addConfigDebugToggle({
            folder,
            model: conf.debug as unknown as Record<string, any>,
            key,
            title: "D",
            tooltip,
            legend,
            onChange: (enabled) => {
                if (enabled) {
                    conf.debug.motion = true;
                }
                onChange();
            },
        });
    };
    const jumpDebugLegend = HERO_JUMP_DEBUG_LEGEND.map((item): DebugLegendItem => {
        if (item.id !== "jump" && item.id !== "jump_camera") return item;
        const channelKey = item.id;
        return {
            ...item,
            channel: {
                isEnabled: () => conf.debug.motion_jump_channels[channelKey] !== false,
                setEnabled: (enabled) => {
                    conf.debug.motion_jump_channels[channelKey] = enabled;
                    onChange();
                },
            },
        };
    });
    const terrainApproachDebugLegend = HERO_TERRAIN_APPROACH_DEBUG_LEGEND.map((item): DebugLegendItem => {
        const channelKey: keyof HeroMotionConfig["debug"]["motion_terrain_approach_channels"] =
            item.id === "free_path" || item.id === "surface" || item.id === "clearance"
                || item.id === "radius" || item.id === "timing"
                ? item.id
                : "planned_path";
        return {
            ...item,
            channel: {
                isEnabled: () => conf.debug.motion_terrain_approach_channels[channelKey] !== false,
                setEnabled: (enabled) => {
                    conf.debug.motion_terrain_approach_channels[channelKey] = enabled;
                    onChange();
                },
            },
        };
    });

    addConfigDescriptionList({
        folder: motionFolder,
        expanded: false,
        items: HERO_MOTION_ROOT_INFO,
    });
    addConfigDebugToggle({
        folder: motionFolder,
        model: conf.debug as unknown as Record<string, any>,
        key: "motion",
        title: "D",
        tooltip: "Motion debug vectors",
        legend: HERO_MOTION_DEBUG_LEGEND,
        onChange,
    });
    addConfigEnableBinding({
        folder: fieldRootFolder,
        model: conf.field as unknown as Record<string, any>,
        key: "enabled",
        onChange,
        tooltip: "Включает воздействие Space Field на героя; настройки и debug-отображения сохраняются",
    });
    addConfigDescriptionList({
        folder: fieldRootFolder,
        expanded: false,
        items: HERO_SPACE_FIELD_INFO,
    });
    addReset(
        motionFolder,
        conf as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig() as unknown as Record<string, any>,
        "Reset Abilities (Character motion)",
    );
    addReset(
        fieldRootFolder,
        conf.field as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().field as unknown as Record<string, any>,
        "Reset Space Field",
    );

    const capabilityFolder = motionFolder.addFolder({
        title: "Capability",
        expanded: false,
    });
    addMotionGroupDebugToggle(capabilityFolder, "motion_capability", "Capability surface markers", HERO_CAPABILITY_DEBUG_LEGEND);
    capabilityFolder.addInput(conf, "air_capability", {
        label: "air_capability",
        options: {
            "Jump only": "JUMP_ONLY",
            "Glide": "GLIDE",
            "Powered flight": "POWERED_FLIGHT",
        },
    }).on("change", onChange);
    const alignHeightBinding = capabilityFolder.addInput(conf.surface, "align_h", {
        label: "align_h",
        min: 0.001,
        max: 8,
        step: 0.001,
    });
    addConfigDescriptionList({
        folder: capabilityFolder,
        expanded: false,
        items: HERO_MOTION_CAPABILITY_INFO,
    });
    addReset(
        capabilityFolder,
        conf as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig();
            return {
                air_capability: defaults.air_capability,
                surface: { align_h: defaults.surface.align_h },
            };
        },
        "Reset Capability",
    );

    const cameraControlDefaults = createHeroMotionDefaultConfig().motion.control;
    const cameraDefaultInfo = createHeroMotionCameraDefaultInfo(cameraControlDefaults);
    // Canonical config остаётся у HeroMotion; сама папка может жить на уровне Hero рядом с Camera.
    const cameraControlFolder = externalCameraControlFolder ?? motionFolder.addFolder({
        title: "Camera control",
        expanded: false,
    });
    const cameraControlAncestors = externalCameraControlFolder
        ? [cameraControlFolder]
        : [motionFolder, cameraControlFolder];
    const cameraControlModeBinding = cameraControlFolder.addInput(conf.motion.control, "mode", {
        label: "mode",
        options: {
            "Level flight": "CAMERA_LEVEL",
            "Camera 3D": "CAMERA_3D",
            "Free orbit": "FREE_ORBIT",
        },
    }).on("change", onChange);
    cameraControlFolder.addInput(conf.motion.control, "camera_3d_model", {
        label: "camera_3d_model",
        options: {
            "Legacy": "LEGACY",
            "Directional": "DIRECTIONAL",
        },
    }).on("change", onChange);
    addConfigDescriptionList({
        folder: cameraControlFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_CAMERA_CONTROL_MONITORS,
        items: [...HERO_MOTION_CAMERA_CONTROL_INFO, cameraDefaultInfo.control],
        lazyMonitors: true,
    });
    addReset(
        cameraControlFolder,
        conf.motion.control as unknown as Record<string, any>,
        () => ({
            mode: cameraControlDefaults.mode,
            camera_3d_model: cameraControlDefaults.camera_3d_model,
        }),
        "Reset Camera control mode and model",
    );

    const cameraControlLegacyFolder = cameraControlFolder.addFolder({
        title: "Legacy Camera 3D",
        expanded: false,
    });
    cameraControlLegacyFolder.addInput(conf.motion.control, "vertical_deadzone", {
        label: "deadzone",
        min: 0,
        max: 0.95,
        step: 0.001,
    }).on("change", onChange);
    cameraControlLegacyFolder.addInput(conf.motion.control, "vertical_power", {
        label: "vertical_speed",
        min: 0,
        max: 5,
        step: 0.001,
    }).on("change", onChange);
    cameraControlLegacyFolder.addInput(conf.motion.control, "vertical_t", {
        label: "response_t",
        min: 0.001,
        max: 2,
        step: 0.001,
    }).on("change", onChange);
    addConfigDescriptionList({
        folder: cameraControlLegacyFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_CAMERA_LEGACY_MONITORS,
        items: [...HERO_MOTION_CAMERA_LEGACY_INFO, cameraDefaultInfo.legacy],
        lazyMonitors: true,
    });
    addReset(
        cameraControlLegacyFolder,
        conf.motion.control as unknown as Record<string, any>,
        () => ({
            vertical_deadzone: cameraControlDefaults.vertical_deadzone,
            vertical_power: cameraControlDefaults.vertical_power,
            vertical_t: cameraControlDefaults.vertical_t,
        }),
        "Reset Legacy Camera 3D",
    );

    const cameraControlDirectionalFolder = cameraControlFolder.addFolder({
        title: "Directional Camera 3D",
        expanded: true,
    });
    const directional = conf.motion.control.directional;
    cameraControlDirectionalFolder.addInput(directional, "neutral_pitch", {
        label: "neutral_pitch",
        min: -Math.PI * 0.5,
        max: Math.PI * 0.5,
        step: 0.001,
    }).on("change", onChange);
    cameraControlDirectionalFolder.addInput(directional, "pitch_deadzone", {
        label: "pitch_deadzone",
        min: 0,
        max: Math.PI * 0.5,
        step: 0.001,
    }).on("change", onChange);
    cameraControlDirectionalFolder.addInput(directional, "flight_pitch_range", {
        label: "flight_pitch",
        min: -Math.PI * 0.5,
        max: Math.PI * 0.5,
        step: 0.001,
    }).on("change", onChange);
    cameraControlDirectionalFolder.addInput(directional, "response_t", {
        label: "response_t",
        min: 0.001,
        max: 2,
        step: 0.001,
    }).on("change", onChange);
    const cameraDirectionalCurveControl = addCustomBezierControl({
        folder: cameraControlDirectionalFolder,
        model: directional as unknown as Record<string, any>,
        curveKey: "pitch_curve",
        presetKey: "pitch_curve_preset",
        labelPreset: "pitch_curve",
        labelCurve: "pitch_curve4",
        onChange,
    });
    addConfigDescriptionList({
        folder: cameraControlDirectionalFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_CAMERA_DIRECTIONAL_MONITORS,
        items: [...HERO_MOTION_CAMERA_DIRECTIONAL_INFO, cameraDefaultInfo.directional],
        lazyMonitors: true,
    });
    addReset(
        cameraControlDirectionalFolder,
        directional as unknown as Record<string, any>,
        () => cameraControlDefaults.directional as unknown as Record<string, any>,
        "Reset Directional Camera 3D",
        () => {
            onChange();
            cameraDirectionalCurveControl.sync();
        },
    );
    const motionCurveControls: CustomBezierControl[] = [cameraDirectionalCurveControl];
    const flightCycleFolder = motionFolder.addFolder({
        title: "Air movement phases",
        expanded: true,
    });
    addMotionGroupDebugToggle(flightCycleFolder, "motion_gauges", "Phase gauges (стек шкал фаз у героя)", HERO_GAUGES_DEBUG_LEGEND);
    addConfigDescriptionList({
        folder: flightCycleFolder,
        expanded: false,
        items: HERO_MOTION_AIR_MOVEMENT_PHASES_INFO,
    });
    // Takeoff и Jump используют общий импульс, но имеют независимые enable.
    // Поэтому общий контейнер не может принадлежать conf.motion.start:
    // выключенный forward-start не должен блокировать ground/double jump.
    const takeoffJumpFolder = flightCycleFolder.addFolder({
        title: "Takeoff & Jump",
        expanded: true,
    });
    const startFolder = takeoffJumpFolder.addFolder({
        title: "Forward Takeoff",
        expanded: true,
    });
    addConfigEnableBinding({
        folder: startFolder,
        model: conf.motion.start as unknown as Record<string, any>,
        key: "enabled",
        onChange,
        tooltip: "Включает стартовую фазу разгона и forward takeoff с места",
    });
    addMotionGroupDebugToggle(startFolder, "motion_start", "Start debug vectors", HERO_START_DEBUG_LEGEND);
    addSection(startFolder, "Linked motion sources");
    const takeoffHeightReferenceBinding = startFolder.addInput(conf.jump, "jump_1_h", {
        label: "takeoff_h",
        min: 0,
        max: 10,
        step: 0.001,
    });
    const startSpeedReferenceBinding = startFolder.addInput(conf.motion.cruise, "base_speed", {
        label: "start_speed",
        min: 0,
        max: 2,
        step: 0.001,
    });
    addSection(startFolder, "Timing and curve");
    const startDurationBinding = startFolder.addInput(conf.motion.start, "duration", {
        label: "duration",
        min: 0.01,
        max: 4,
        step: 0.001,
    });
    motionCurveControls.push(addCustomBezierControl({
        folder: startFolder,
        model: conf.motion.start as unknown as Record<string, any>,
        curveKey: "speed_curve",
        presetKey: "speed_curve_preset",
        labelPreset: "speed_curve",
        labelCurve: "speed_curve4",
        onChange,
    }));
    addConfigDescriptionList({
        folder: startFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_START_MONITORS,
        items: HERO_MOTION_START_INFO,
    });
    const jumpFolder = takeoffJumpFolder.addFolder({
        title: "Jump",
        expanded: false,
    });
    addConfigEnableBinding({
        folder: jumpFolder,
        model: conf.jump as unknown as Record<string, any>,
        key: "enabled",
        onChange,
        tooltip: "Включает вертикальные jump-импульсы: ground jump, double jump и takeoff-подъём",
    });
    const airLiftFolder = flightCycleFolder.addFolder({
        title: "Air Lift",
        expanded: false,
    });
    const diveFolder = flightCycleFolder.addFolder({
        title: "Dive",
        expanded: false,
    });
    addConfigEnableBinding({
        folder: diveFolder,
        model: conf.fall as unknown as Record<string, any>,
        key: "dive_enabled",
        onChange,
        tooltip: "Включает ускорение управляемого пике по Ctrl/down; Landing Assist остаётся отдельной функцией",
    });
    const proceduralPoseFolder = motionFolder.addFolder({
        title: "Procedural Pose",
        expanded: false,
    });
    addMotionGroupDebugToggle(proceduralPoseFolder, "motion_pose", "Pose speed sector (сектор порога скорости Bank activation)", HERO_POSE_DEBUG_LEGEND);

    const speedFolder = motionFolder.addFolder({
        title: "Cruise Speed",
        expanded: false,
    });
    addMotionGroupDebugToggle(speedFolder, "motion_cruise", "Cruise debug vectors", HERO_CRUISE_DEBUG_LEGEND);
    const cruiseBaseSpeedBinding = speedFolder.addInput(conf.motion.cruise, "base_speed", { label: "base_speed", min: 0, max: 2, step: 0.001 });
    const cruiseMaxSpeedBinding = speedFolder.addInput(conf.motion.cruise, "max_speed", { label: "max_speed", min: 0, max: 10, step: 0.001 });
    cruiseMaxSpeedBinding.on("change", onChange);
    const cruiseAccTimeBinding = speedFolder.addInput(conf.motion.cruise, "acc_time", { label: "acc_time", min: 0.001, max: 4, step: 0.001 });
    cruiseAccTimeBinding.on("change", onChange);
    speedFolder.addInput(conf.motion.cruise, "dec_time", { label: "dec_time", min: 0.001, max: 4, step: 0.001 }).on("change", onChange);
    motionCurveControls.push(addCustomBezierControl({
        folder: speedFolder,
        model: conf.motion.cruise as unknown as Record<string, any>,
        curveKey: "acc_curve",
        presetKey: "acc_curve_preset",
        labelPreset: "acc_curve",
        labelCurve: "acc_curve4",
        onChange,
    }));
    motionCurveControls.push(addCustomBezierControl({
        folder: speedFolder,
        model: conf.motion.cruise as unknown as Record<string, any>,
        curveKey: "dec_curve",
        presetKey: "dec_curve_preset",
        labelPreset: "dec_curve",
        labelCurve: "dec_curve4",
        onChange,
    }));
    speedFolder.addInput(conf.field.arcade.move, "inertia_t", { label: "inertia_t", min: 0.001, max: 4, step: 0.001 }).on("change", onChange);
    const agilityFolder = speedFolder.addFolder({
        title: "Agility",
        expanded: false,
    });
    addConfigEnableBinding({
        folder: agilityFolder,
        model: conf.motion.agility as unknown as Record<string, any>,
        key: "enabled",
        onChange,
        tooltip: "Масштабирует время отклика направления от текущей скорости: медленная птица вертлявая, быстрая — инертная",
    });
    agilityFolder.addInput(conf.motion.agility, "speed_range", {
        label: "speed_range",
        min: 0,
        max: 10,
        step: 0.001,
    }).on("change", onChange);
    agilityFolder.addInput(conf.motion.agility, "response_mul", {
        label: "response_mul",
        min: 0.05,
        max: 10,
        step: 0.01,
    }).on("change", onChange);
    motionCurveControls.push(addCustomBezierControl({
        folder: agilityFolder,
        model: conf.motion.agility as unknown as Record<string, any>,
        curveKey: "curve",
        presetKey: "curve_preset",
        labelPreset: "agility_curve",
        labelCurve: "agility_curve4",
        onChange,
    }));
    addConfigDescriptionList({
        folder: agilityFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_AGILITY_MONITORS,
        items: HERO_MOTION_AGILITY_INFO,
    });
    addReset(
        agilityFolder,
        conf.motion.agility as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().motion.agility as unknown as Record<string, any>,
        "Reset Agility",
    );
    addConfigDescriptionList({
        folder: speedFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_CRUISE_MONITORS,
        items: HERO_MOTION_CRUISE_INFO,
    });
    addReset(
        speedFolder,
        conf as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig();
            return {
                motion: { cruise: defaults.motion.cruise },
                field: { arcade: { move: { inertia_t: defaults.field.arcade.move.inertia_t } } },
            };
        },
        "Reset Cruise",
    );

    const boostFolder = motionFolder.addFolder({
        title: "Boost",
        expanded: false,
    });
    addConfigEnableBinding({
        folder: boostFolder,
        model: conf.boost as unknown as Record<string, any>,
        key: "enabled",
        onChange,
        tooltip: "Включает временный множитель Cruise-скорости по double-tap/явной команде",
    });
    addMotionGroupDebugToggle(boostFolder, "motion_boost", "Boost gauge (шкала готовности и прогресса boost)", HERO_BOOST_DEBUG_LEGEND);
    boostFolder.addInput(conf.boost, "double_tap_t", { label: "double_tap_t", min: 0.05, max: 1, step: 0.01 }).on("change", onChange);
    const boostActiveTimeBinding = boostFolder.addInput(conf.boost, "active_t", { label: "active_t", min: 0.1, max: 6, step: 0.01 });
    boostActiveTimeBinding.on("change", onChange);
    const boostSpeedMulBinding = boostFolder.addInput(conf.boost, "speed_mul", { label: "speed_mul", min: 1, max: 20, step: 0.01 });
    boostSpeedMulBinding.on("change", onChange);
    boostFolder.addInput(conf.boost, "requires_cruise_ready", { label: "require_ready" }).on("change", onChange);
    boostFolder.addInput(conf.boost, "ready_speed", { label: "ready_speed", min: 0, max: 2, step: 0.001 }).on("change", onChange);
    boostFolder.addInput(conf.boost, "ready_k", { label: "ready_k", min: 0, max: 1, step: 0.01 }).on("change", onChange);
    motionCurveControls.push(addCustomBezierControl({
        folder: boostFolder,
        model: conf.boost as unknown as Record<string, any>,
        curveKey: "boost_curve",
        presetKey: "boost_curve_preset",
        labelPreset: "boost_curve",
        labelCurve: "boost_curve4",
        onChange,
    }));
    addConfigDescriptionList({
        folder: boostFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_BOOST_MONITORS,
        items: HERO_MOTION_BOOST_INFO,
    });
    addReset(
        boostFolder,
        conf.boost as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().boost as unknown as Record<string, any>,
        "Reset Boost",
    );

    const glideFolder = flightCycleFolder.addFolder({
        title: "Glide",
        expanded: false,
    });
    addConfigEnableBinding({
        folder: glideFolder,
        model: conf.motion.glide as unknown as Record<string, any>,
        key: "enabled",
        onChange,
        tooltip: "Включает зависящее от скорости ослабление падения (Character Glide)",
    });
    addMotionGroupDebugToggle(glideFolder, "motion_glide", "Glide debug vectors", HERO_GLIDE_DEBUG_LEGEND);
    addSection(glideFolder, "Speed response");
    glideFolder.addInput(conf.motion.glide, "support_k", {
        label: "support_k",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onChange);
    glideFolder.addInput(conf.motion.glide, "speed_range", {
        label: "speed_range",
        min: 0,
        max: 10,
        step: 0.001,
    }).on("change", onChange);
    glideFolder.addInput(conf.motion.glide, "vertical_damping_t", {
        label: "vertical_damping_t",
        min: 0.01,
        max: 4,
        step: 0.001,
    }).on("change", onChange);
    const terrainApproachFolder = glideFolder.addFolder({
        title: "Terrain Approach",
        expanded: true,
    });
    addConfigEnableBinding({
        folder: terrainApproachFolder,
        model: conf.motion.glide.terrain_approach as unknown as Record<string, any>,
        key: "enable",
        onChange,
        tooltip: "Включает подготовку траектории Hero к приближению поверхности",
    });
    addConfigDebugToggle({
        folder: terrainApproachFolder,
        model: conf.debug as unknown as Record<string, any>,
        key: "motion_terrain_approach",
        title: "D",
        tooltip: "Terrain Approach trajectory exercise",
        legend: terrainApproachDebugLegend,
        onChange: (enabled) => {
            if (enabled) conf.debug.motion = true;
            onChange();
        },
    });
    terrainApproachFolder.addInput(conf.motion.glide.terrain_approach, "clearance_h", {
        label: "clearance_h",
        min: 0,
        max: 5,
        step: 0.001,
    }).on("change", onChange);
    terrainApproachFolder.addInput(conf.motion.glide.terrain_approach, "curve_strength", {
        label: "curve_strength",
        min: 0.1,
        max: 100,
        step: 0.1,
    }).on("change", onChange);
    addConfigDescriptionList({
        folder: terrainApproachFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_TERRAIN_APPROACH_MONITORS,
        items: HERO_MOTION_TERRAIN_APPROACH_INFO,
        lazyMonitors: true,
    });
    addReset(
        terrainApproachFolder,
        conf.motion.glide.terrain_approach as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().motion.glide.terrain_approach as unknown as Record<string, any>,
        "Reset Terrain Approach",
    );
    addConfigDescriptionList({
        folder: glideFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_GLIDE_MONITORS,
        items: HERO_MOTION_GLIDE_INFO,
    });
    addReset(
        glideFolder,
        conf.motion.glide as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().motion.glide as unknown as Record<string, any>,
        "Reset Glide",
    );

    // Обе посадочные помощи собраны в одной фазе Landing: вертикальный assist и прогноз подлёта.
    const landingRootFolder = flightCycleFolder.addFolder({
        title: "Landing",
        expanded: false,
    });
    const landingFolder = landingRootFolder.addFolder({
        title: "Landing Assist",
        expanded: false,
    });
    addConfigEnableBinding({
        folder: landingFolder,
        model: conf.landing as unknown as Record<string, any>,
        key: "assist_enabled",
        onChange,
        tooltip: "Включает вертикальную помощь посадки в height window при Ctrl/down",
    });
    addMotionGroupDebugToggle(landingFolder, "motion_landing", "Landing gauge (линейка высоты посадки)", HERO_LANDING_DEBUG_LEGEND);
    const automaticLandingFolder = landingRootFolder.addFolder({
        title: "Landing Prediction",
        expanded: false,
    });
    addConfigEnableBinding({
        folder: automaticLandingFolder,
        model: conf.animation.auto_landing as unknown as Record<string, any>,
        key: "enabled",
        onChange,
        tooltip: "Включает прогноз посадки: ранний landing-клип при подлёте к поверхности",
    });
    addSection(landingFolder, "Height window");
    const landingHeightRangeBinding = landingFolder.addInput(conf.landing, "height_range", {
        label: "height_range",
        min: 0,
        max: 5,
        step: 0.001,
    });
    landingHeightRangeBinding.on("change", onChange);

    addSection(automaticLandingFolder, "Completion thresholds");
    automaticLandingFolder.addInput(conf.animation, "idle_speed", {
        label: "idle_speed",
        min: 0,
        max: 6,
        step: 0.001,
    }).on("change", onChange);
    const automaticLandHeightReferenceBinding = automaticLandingFolder.addInput(
        conf.landing.height_range,
        "min",
        {
            label: "land_h",
            min: 0,
            max: 5,
            step: 0.001,
        },
    );
    const automaticLandHeightReference = linkTweakpaneIntervalEndpointReference({
        referenceBinding: automaticLandHeightReferenceBinding,
        sourceBinding: landingHeightRangeBinding,
        rangeModel: conf.landing.height_range,
        endpoint: "min",
        sourceAncestors: [motionFolder, flightCycleFolder, landingRootFolder, landingFolder],
        sourceTooltip: "Open Landing Assist / height_range min",
        onChange,
    });

    const proceduralPoseGui = initProceduralPoseGUI(
        motionFolder,
        conf,
        animationRuntime,
        onChange,
        {
            alignHeightBinding,
            alignHeightAncestors: [motionFolder, capabilityFolder],
            landingHeightRangeBinding,
            landingHeightRangeAncestors: [motionFolder, flightCycleFolder, landingRootFolder, landingFolder],
        },
        proceduralPoseFolder,
    );

    const bodyFolder = fieldRootFolder.addFolder({
        title: "Body response legacy",
        expanded: false,
    });
    const bodyMassBinding = bodyFolder.addInput(conf.body, "mass", { label: "mass", min: 0.01, max: 100, step: 0.001 });
    bodyMassBinding.on("change", onChange);
    bodyFolder.addInput(conf.body, "contact_t", { label: "contact_t", min: 0.001, max: 2, step: 0.001 }).on("change", onChange);
    bodyFolder.addInput(conf.body, "inertia_t", { label: "inertia_t", min: 0.001, max: 4, step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: bodyFolder,
        expanded: false,
        items: HERO_FIELD_BODY_LEGACY_INFO,
    });
    addReset(
        bodyFolder,
        conf.body as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().body as unknown as Record<string, any>,
        "Reset Body response legacy",
    );

    const legacyTravelFolder = initWorldModeGUI(worldModeFolder ?? motionFolder, conf, onChange);

    const fieldFolder = fieldRootFolder.addFolder({
        title: "Core",
        expanded: false,
    });
    const fieldControllerBinding = fieldFolder.addInput(conf.field, "controller", {
        label: "response",
        options: {
            "Collider only": "COLLIDER_ONLY",
            "Surface arcade": "ARCADE_FLOW",
            "Near field legacy": "NEAR_FIELD",
        },
    }).on("change", onChange);
    fieldFolder.addInput(conf.field, "field_h", { label: "field_h", min: 0.001, max: 5, step: 0.001 }).on("change", onChange);
    fieldFolder.addInput(conf.field, "field_curve_mode", {
        label: "field_mode",
        options: {
            CONSTANT: "CONSTANT",
            CURVE: "CURVE",
        },
    }).on("change", onChange);
    const fieldCurveControl = addCustomBezierControl({
        folder: fieldFolder,
        model: conf.field as unknown as Record<string, any>,
        curveKey: "field_curve",
        presetKey: "field_curve_preset",
        labelPreset: "field_curve",
        labelCurve: "field_curve4",
        onChange,
    });
    addConfigDescriptionList({
        folder: fieldFolder,
        expanded: false,
        model: fieldInfoRuntime,
        monitors: HERO_FIELD_MONITORS,
        items: HERO_FIELD_INFO,
    });
    addReset(
        fieldFolder,
        conf.field as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig().field;
            return {
                controller: defaults.controller,
                field_h: defaults.field_h,
                field_curve_mode: defaults.field_curve_mode,
                field_curve: defaults.field_curve,
                field_curve_preset: defaults.field_curve_preset,
            };
        },
        "Reset Core",
    );

    const gravityFolder = fieldRootFolder.addFolder({
        title: "World Physics",
        expanded: false,
    });
    const worldPhysicsBinding = addConfigEnableBinding({
        folder: gravityFolder,
        model: conf.field as unknown as Record<string, any>,
        key: "world_physics_enabled",
        onChange,
        tooltip: "Включает гравитацию и пассивную вертикальную физику мира",
    });
    const gravityBinding = gravityFolder.addInput(conf.field, "gravity", {
        label: "gravity",
        min: 0,
        max: 30,
        step: 0.001,
    });
    gravityBinding.on("change", onChange);
    addConfigDescriptionList({
        folder: gravityFolder,
        expanded: false,
        items: HERO_FIELD_GRAVITY_INFO,
    });
    addReset(
        gravityFolder,
        conf.field as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig().field;
            return {
                world_physics_enabled: defaults.world_physics_enabled,
                gravity: defaults.gravity,
            };
        },
        "Reset World Physics",
    );

    const nearFieldFolder = fieldRootFolder.addFolder({
        title: "Near",
        expanded: false,
    });
    nearFieldFolder.addInput(conf.field, "hold_k", { label: "hold_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    nearFieldFolder.addInput(conf.field, "hold_target_phi", { label: "hold_phi", min: -5, max: 5, step: 0.001 }).on("change", onChange);
    nearFieldFolder.addInput(conf.field, "block_k", { label: "block_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    nearFieldFolder.addInput(conf.field, "soft_depth", { label: "soft_depth", min: 0, max: 5, step: 0.001 }).on("change", onChange);
    nearFieldFolder.addInput(conf.field, "stick_k", { label: "stick_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    nearFieldFolder.addInput(conf.field, "drag_k", { label: "drag_k", min: 0, max: 5, step: 0.001 }).on("change", onChange);
    nearFieldFolder.addInput(conf.field, "friction_k", { label: "friction_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: nearFieldFolder,
        expanded: false,
        items: HERO_FIELD_NEAR_FIELD_LEGACY_INFO,
    });
    addReset(
        nearFieldFolder,
        conf.field as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig().field;
            return {
                hold_k: defaults.hold_k,
                hold_target_phi: defaults.hold_target_phi,
                block_k: defaults.block_k,
                soft_depth: defaults.soft_depth,
                stick_k: defaults.stick_k,
                drag_k: defaults.drag_k,
                friction_k: defaults.friction_k,
            };
        },
        "Reset Near",
    );

    const colliderFolder = fieldRootFolder.addFolder({
        title: "Collider",
        expanded: true,
    });
    colliderFolder.addInput(conf.field.arcade.surface, "boundary_k", {
        label: "boundary_k",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onChange);
    colliderFolder.addInput(conf.field.arcade.surface, "soft_depth", {
        label: "soft_depth",
        min: 0,
        max: 5,
        step: 0.001,
    }).on("change", onChange);
    colliderFolder.addInput(conf.field.arcade.surface, "pass_through_k", {
        label: "pass_through",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onChange);
    colliderFolder.addInput(conf.field.arcade.surface, "rest_speed", {
        label: "rest_speed",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onChange);
    addConfigDescriptionList({
        folder: colliderFolder,
        expanded: false,
        items: HERO_FIELD_COLLIDER_INFO,
    });
    addReset(
        colliderFolder,
        conf.field.arcade.surface as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig().field.arcade.surface;
            return {
                boundary_k: defaults.boundary_k,
                soft_depth: defaults.soft_depth,
                pass_through_k: defaults.pass_through_k,
                rest_speed: defaults.rest_speed,
            };
        },
        "Reset Collider",
    );

    const arcadeFlowFolder = fieldRootFolder.addFolder({
        title: "Surface arcade response",
        expanded: true,
    });
    const arcadeCaptureFolder = arcadeFlowFolder.addFolder({
        title: "Capture",
        expanded: true,
    });
    addConfigEnableBinding({
        folder: arcadeCaptureFolder,
        model: conf.field.arcade.capture as unknown as Record<string, any>,
        key: "enabled",
        onChange,
        tooltip: "Включает захват Surface Arcade; Collider остаётся активным",
    });
    arcadeCaptureFolder.addInput(conf.field.arcade.capture, "enter_speed", { label: "enter_speed", min: 0, max: 2, step: 0.001 }).on("change", onChange);
    arcadeCaptureFolder.addInput(conf.field.arcade.capture, "full_speed", { label: "full_speed", min: 0, max: 2, step: 0.001 }).on("change", onChange);
    addSection(arcadeCaptureFolder, "Response timing");
    arcadeCaptureFolder.addInput(conf.field.arcade.capture, "capture_t", { label: "capture_t", min: 0.001, max: 3, step: 0.001 }).on("change", onChange);
    arcadeCaptureFolder.addInput(conf.field.arcade.capture, "release_t", { label: "release_t", min: 0.001, max: 3, step: 0.001 }).on("change", onChange);
    addSection(arcadeCaptureFolder, "Support");
    arcadeCaptureFolder.addInput(conf.field.arcade.capture, "support_k", { label: "support_k", min: 0, max: 3, step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: arcadeCaptureFolder,
        // Свёрнуто по умолчанию: раскрытые graph-мониторы тикают постоянно
        expanded: false,
        model: fieldInfoRuntime,
        monitors: HERO_FIELD_ARCADE_CAPTURE_MONITORS,
        items: HERO_FIELD_ARCADE_CAPTURE_INFO,
    });
    addReset(
        arcadeCaptureFolder,
        conf.field.arcade.capture as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().field.arcade.capture as unknown as Record<string, any>,
        "Reset Capture",
    );

    const arcadeLayerFolder = arcadeFlowFolder.addFolder({
        title: "Layer hold",
        expanded: true,
    });
    addConfigEnableBinding({
        folder: arcadeLayerFolder,
        model: conf.field.arcade.layer as unknown as Record<string, any>,
        key: "capture_layer",
        onChange,
        tooltip: "Включает удержание runtime-слоя после захвата",
    });
    addSection(arcadeLayerFolder, "Hold response");
    const layerHoldKBinding = arcadeLayerFolder.addInput(conf.field.arcade.layer, "hold_k", { label: "hold_k", min: 0, max: 4, step: 0.001 });
    layerHoldKBinding.on("change", onChange);
    arcadeLayerFolder.addInput(conf.field.arcade.layer, "hold_t", { label: "hold_t", min: 0.01, max: 3, step: 0.001 }).on("change", onChange);
    arcadeLayerFolder.addInput(conf.field.arcade.layer, "acc_max", { label: "acc_max", min: 0, max: 30, step: 0.001 }).on("change", onChange);
    addSection(arcadeLayerFolder, "Escape");
    arcadeLayerFolder.addInput(conf.field.arcade.layer, "escape_up_k", { label: "escape_up", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    arcadeLayerFolder.addInput(conf.field.arcade.layer, "escape_down_k", { label: "escape_down", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: arcadeLayerFolder,
        expanded: false,
        model: fieldInfoRuntime,
        monitors: HERO_FIELD_ARCADE_LAYER_MONITORS,
        items: HERO_FIELD_ARCADE_LAYER_INFO,
    });
    addReset(
        arcadeLayerFolder,
        conf.field.arcade.layer as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().field.arcade.layer as unknown as Record<string, any>,
        "Reset Layer hold",
    );

    const arcadeSurfaceFolder = arcadeFlowFolder.addFolder({
        title: "Surface follow",
        expanded: true,
    });
    addConfigEnableBinding({
        folder: arcadeSurfaceFolder,
        model: conf.field.arcade.surface as unknown as Record<string, any>,
        key: "enabled",
        onChange,
        tooltip: "Включает follow, slope и damping; Collider остаётся активным",
    });
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "follow_k", { label: "follow_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "follow_t", { label: "follow_t", min: 0.01, max: 3, step: 0.001 }).on("change", onChange);
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "follow_acc_max", { label: "follow_acc_max", min: 0, max: 30, step: 0.001 }).on("change", onChange);
    addSection(arcadeSurfaceFolder, "Slope");
    const surfaceSlopeKBinding = arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "slope_k", { label: "slope_k", min: 0, max: 4, step: 0.001 });
    surfaceSlopeKBinding.on("change", onChange);
    addSection(arcadeSurfaceFolder, "Flow damping");
    const surfaceFlowDragBinding = arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "flow_drag_k", { label: "flow_drag", min: 0, max: 5, step: 0.001 });
    surfaceFlowDragBinding.on("change", onChange);
    addConfigDescriptionList({
        folder: arcadeSurfaceFolder,
        expanded: false,
        model: fieldInfoRuntime,
        monitors: HERO_FIELD_ARCADE_SURFACE_MONITORS,
        items: HERO_FIELD_ARCADE_SURFACE_INFO,
    });
    addReset(
        arcadeSurfaceFolder,
        conf.field.arcade.surface as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig().field.arcade.surface;
            return {
                enabled: defaults.enabled,
                follow_k: defaults.follow_k,
                follow_t: defaults.follow_t,
                follow_acc_max: defaults.follow_acc_max,
                slope_k: defaults.slope_k,
                flow_drag_k: defaults.flow_drag_k,
            };
        },
        "Reset Surface follow",
    );

    const moveFolder = motionFolder.addFolder({
        title: "Move legacy",
        expanded: false,
    });
    moveFolder.addInput(conf.move, "move_speed", { label: "move_speed", min: 0, step: 0.001 }).on("change", onChange);
    moveFolder.addInput(conf.move, "acc_time", { label: "acc_time", min: 0.001, max: 6, step: 0.001 }).on("change", onChange);
    moveFolder.addInput(conf.move, "dec_time", { label: "dec_time", min: 0.001, max: 6, step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: moveFolder,
        expanded: false,
        items: HERO_MOTION_MOVE_LEGACY_INFO,
    });
    addReset(
        moveFolder,
        conf.move as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().move as unknown as Record<string, any>,
        "Reset Move legacy",
    );

    addMotionGroupDebugToggle(jumpFolder, "motion_jump", "Jump debug vectors", jumpDebugLegend);
    const jumpHeightBinding = jumpFolder.addInput(conf.jump, "jump_1_h", { label: "jump_1_h", min: 0, max: 10, step: 0.001 });
    const jump2HeightBinding = jumpFolder.addInput(conf.jump, "jump_2_h", { label: "jump_2_h", min: 0, max: 10, step: 0.001 });
    jump2HeightBinding.on("change", onChange);
    const jumpUpTimeBinding = jumpFolder.addInput(conf.jump, "jump_up_t", {
        label: "jump_up_t",
        min: 0.01,
        max: 2,
        step: 0.001,
    });
    const startDurationLink = linkTweakpaneNumberBindings({
        targetBinding: startDurationBinding,
        targetModel: conf.motion.start as unknown as Record<string, any>,
        targetKey: "duration",
        sourceBinding: jumpUpTimeBinding,
        sourceModel: conf.jump as unknown as Record<string, any>,
        sourceKey: "jump_up_t",
        linkModel: conf.motion.start as unknown as Record<string, any>,
        linkKey: "sync_jump_t",
        sourceAncestors: [motionFolder, flightCycleFolder, takeoffJumpFolder, jumpFolder],
        sourceTooltip: "Open Jump / jump_up_t",
        restoreTooltip: "Synchronize duration with Jump / jump_up_t",
        onChange,
    });
    linkTweakpaneNumberReference({
        referenceBinding: takeoffHeightReferenceBinding,
        sourceBinding: jumpHeightBinding,
        sourceAncestors: [motionFolder, flightCycleFolder, takeoffJumpFolder, jumpFolder],
        sourceTooltip: "Open Jump / jump_1_h",
        onChange,
    });
    linkTweakpaneNumberReference({
        referenceBinding: startSpeedReferenceBinding,
        sourceBinding: cruiseBaseSpeedBinding,
        sourceAncestors: [motionFolder, speedFolder],
        sourceTooltip: "Open Cruise Speed / base_speed",
        onChange,
    });
    addReset(
        startFolder,
        conf.motion.start as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().motion.start as unknown as Record<string, any>,
        "Reset Forward Takeoff",
        () => {
            startDurationLink.syncFromSource();
            onChange();
        },
    );
    jumpFolder.addInput(conf.jump, "jump_2_window_t", { label: "jump_window", min: 0.01, max: 4, step: 0.001 }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "air_repeat_t", { label: "air_repeat", min: 0.01, max: 4, step: 0.001 }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "requires_shift", { label: "requires_shift" }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "ground_jump_visual_t", { label: "jump_visual_t", min: 0, max: 3, step: 0.01 }).on("change", onChange);
    addSection(jumpFolder, "Jump curves");
    const jumpCurveControl = addCustomBezierControl({
        folder: jumpFolder,
        model: conf.jump as unknown as Record<string, any>,
        curveKey: "jump_1_curve",
        presetKey: "jump_1_curve_preset",
        labelPreset: "jump_1_curve",
        labelCurve: "jump_1_curve4",
        onChange,
    });
    motionCurveControls.push(addCustomBezierControl({
        folder: jumpFolder,
        model: conf.jump as unknown as Record<string, any>,
        curveKey: "jump_2_curve",
        presetKey: "jump_2_curve_preset",
        labelPreset: "jump_2_curve",
        labelCurve: "jump_2_curve4",
        onChange,
    }));
    const airLiftEnabledBinding = airLiftFolder.addInput(conf.jump, "air_lift_enable", { label: "enable" }).on("change", onChange);
    addConfigEnableBinding({
        folder: airLiftFolder,
        model: conf.jump as unknown as Record<string, any>,
        key: "air_lift_enable",
        onChange,
        tooltip: "Включает удерживаемый подъём после воздушного прыжка",
        sourceBinding: airLiftEnabledBinding,
    });
    airLiftFolder.addInput(conf.jump, "air_lift_speed", { label: "speed", min: 0, max: 8, step: 0.001 }).on("change", onChange);
    airLiftFolder.addInput(conf.jump, "air_lift_t", { label: "acc_t", min: 0.01, max: 3, step: 0.001 }).on("change", onChange);
    motionCurveControls.push(addCustomBezierControl({
        folder: airLiftFolder,
        model: conf.jump as unknown as Record<string, any>,
        curveKey: "air_lift_curve",
        presetKey: "air_lift_curve_preset",
        labelPreset: "acc_curve",
        labelCurve: "acc_curve4",
        onChange,
    }));
    addSection(airLiftFolder, "Release");
    airLiftFolder.addInput(conf.jump, "air_lift_release_t", { label: "release_t", min: 0.01, max: 3, step: 0.001 }).on("change", onChange);
    motionCurveControls.push(addCustomBezierControl({
        folder: airLiftFolder,
        model: conf.jump as unknown as Record<string, any>,
        curveKey: "air_lift_release_curve",
        presetKey: "air_lift_release_curve_preset",
        labelPreset: "release_curve",
        labelCurve: "release_curve4",
        onChange,
    }));
    addConfigDescriptionList({
        folder: jumpFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_JUMP_MONITORS,
        items: HERO_MOTION_JUMP_INFO,
    });
    addReset(
        jumpFolder,
        conf.jump as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig().jump;
            return {
                jump_1_h: defaults.jump_1_h,
                jump_2_h: defaults.jump_2_h,
                jump_up_t: defaults.jump_up_t,
                jump_2_window_t: defaults.jump_2_window_t,
                air_repeat_t: defaults.air_repeat_t,
                requires_shift: defaults.requires_shift,
                ground_jump_visual_t: defaults.ground_jump_visual_t,
                jump_curve: defaults.jump_curve,
                jump_curve_preset: defaults.jump_curve_preset,
                jump_1_curve: defaults.jump_1_curve,
                jump_1_curve_preset: defaults.jump_1_curve_preset,
                jump_2_curve: defaults.jump_2_curve,
                jump_2_curve_preset: defaults.jump_2_curve_preset,
            };
        },
        "Reset Jump",
        () => {
            startDurationLink.syncFromSource();
            onChange();
        },
    );
    addConfigDescriptionList({
        folder: airLiftFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_AIR_LIFT_MONITORS,
        items: HERO_MOTION_AIR_LIFT_INFO,
        lazyMonitors: true,
    });
    addReset(
        airLiftFolder,
        conf.jump as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig().jump;
            return {
                air_lift_enable: defaults.air_lift_enable,
                air_lift_speed: defaults.air_lift_speed,
                air_lift_t: defaults.air_lift_t,
                air_lift_release_t: defaults.air_lift_release_t,
                air_lift_curve: defaults.air_lift_curve,
                air_lift_curve_preset: defaults.air_lift_curve_preset,
                air_lift_release_curve: defaults.air_lift_release_curve,
                air_lift_release_curve_preset: defaults.air_lift_release_curve_preset,
            };
        },
        "Reset Air Lift",
    );

    addMotionGroupDebugToggle(diveFolder, "motion_dive", "Dive debug vectors", HERO_DIVE_DEBUG_LEGEND);
    diveFolder.addInput(conf.fall, "dive_acc", { label: "dive_acc", min: 0, max: 30, step: 0.001 }).on("change", onChange);
    diveFolder.addInput(conf.fall, "dive_t", { label: "dive_t", min: 0.01, max: 4, step: 0.001 }).on("change", onChange);
    const diveCurveControl = addCustomBezierControl({
        folder: diveFolder,
        model: conf.fall as unknown as Record<string, any>,
        curveKey: "dive_curve",
        presetKey: "dive_curve_preset",
        labelPreset: "dive_curve",
        labelCurve: "dive_curve4",
        onChange,
    });
    addConfigDescriptionList({
        folder: diveFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_DIVE_MONITORS,
        items: HERO_MOTION_DIVE_INFO,
    });
    addReset(
        diveFolder,
        conf.fall as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().fall as unknown as Record<string, any>,
        "Reset Dive",
    );
    addSection(landingFolder, "Descent force");
    landingFolder.addInput(conf.landing, "down_acc", { label: "down_acc", min: 0, max: 10, step: 0.01 }).on("change", onChange);
    addConfigDescriptionList({
        folder: landingFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_LANDING_ASSIST_MONITORS,
        items: HERO_MOTION_LANDING_ASSIST_INFO,
    });
    addReset(
        landingFolder,
        conf.landing as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig().landing;
            return {
                height_range: defaults.height_range,
                down_acc: defaults.down_acc,
            };
        },
        "Reset Landing assist",
        () => {
            onChange();
            automaticLandHeightReference.refresh();
            proceduralPoseGui.landingHeightReferences.forEach((reference) => reference.refresh());
        },
    );

    addSection(automaticLandingFolder, "Prediction");
    (automaticLandingFolder as any).addInput(conf.animation.auto_landing, "predict_t", {
        label: "predict_t",
        min: 0,
        max: 10,
        step: 0.01,
    }).on("change", onChange);
    automaticLandingFolder.addInput(conf.landing, "anti_bounce_t", {
        label: "anti_bounce_t",
        min: 0,
        max: 3,
        step: 0.01,
    }).on("change", onChange);
    addConfigDescriptionList({
        folder: automaticLandingFolder,
        expanded: false,
        model: animationRuntime,
        monitors: [
            { key: "landing_predicted", label: "predict_land" },
            { key: "landing_blocked", label: "blocked" },
            { key: "landing_source", label: "source" },
            { key: "landing_reason", label: "reason" },
            { key: "time_to_land", label: "time_to_land", format: (v: number) => Number.isFinite(Number(v)) ? Number(v).toFixed(2) : "inf" },
            { key: "time_to_idle", label: "time_to_idle", format: (v: number) => Number.isFinite(Number(v)) ? Number(v).toFixed(2) : "inf" },
        ],
        items: HERO_MOTION_AUTOMATIC_LANDING_INFO,
        lazyMonitors: true,
    });
    addReset(
        automaticLandingFolder,
        conf as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig();
            return {
                animation: {
                    idle_speed: defaults.animation.idle_speed,
                    auto_landing: defaults.animation.auto_landing,
                },
                landing: {
                    anti_bounce_t: defaults.landing.anti_bounce_t,
                },
            };
        },
        "Reset Landing Prediction",
    );

    const interactionFolder = (interactionRootFolder ?? motionFolder).addFolder({
        title: interactionRootFolder ? "Legacy contact offset" : "Interaction point",
        expanded: false,
    });
    const interactionOffsetBinding = interactionFolder.addInput(
        conf.interaction,
        "dpos",
        { label: "offset", step: 0.001 },
    ).on("change", onChange);
    addConfigDescriptionList({
        folder: interactionFolder,
        expanded: false,
        items: HERO_MOTION_INTERACTION_INFO,
    });
    addConfigDebugToggle({
        folder: interactionFolder,
        model: conf.debug as unknown as Record<string, any>,
        key: "interaction",
        title: "D",
        tooltip: "Interaction debug point",
        legend: HERO_INTERACTION_DEBUG_LEGEND,
        onChange,
    });
    addReset(
        interactionFolder,
        conf.interaction as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().interaction as unknown as Record<string, any>,
        "Reset Interaction",
    );

    // Фасад строится последним: ему нужны канонические биндинги всех папок,
    // а место в Hero (перед Abilities) задаётся index при создании Folder.
    const motionFolderIndex = rootFolder.children.indexOf(motionFolder);
    const simplePhysicsGui = initHeroSimplePhysicsGui({
        rootFolder,
        index: motionFolderIndex >= 0 ? motionFolderIndex : undefined,
        conf,
        onChange,
        sources: {
            maxSpeed: { binding: cruiseMaxSpeedBinding, ancestors: [motionFolder, speedFolder], tooltip: "Open Cruise Speed / max_speed" },
            accTime: { binding: cruiseAccTimeBinding, ancestors: [motionFolder, speedFolder], tooltip: "Open Cruise Speed / acc_time" },
            jump1H: { binding: jumpHeightBinding, ancestors: [motionFolder, flightCycleFolder, takeoffJumpFolder, jumpFolder], tooltip: "Open Jump / jump_1_h" },
            jump2H: { binding: jump2HeightBinding, ancestors: [motionFolder, flightCycleFolder, takeoffJumpFolder, jumpFolder], tooltip: "Open Jump / jump_2_h" },
            boostMul: { binding: boostSpeedMulBinding, ancestors: [motionFolder, boostFolder], tooltip: "Open Boost / speed_mul" },
            boostT: { binding: boostActiveTimeBinding, ancestors: [motionFolder, boostFolder], tooltip: "Open Boost / active_t" },
            gravity: { binding: gravityBinding, ancestors: [fieldRootFolder, gravityFolder], tooltip: "Open World Physics / gravity" },
            flowDrag: { binding: surfaceFlowDragBinding, ancestors: [fieldRootFolder, arcadeFlowFolder, arcadeSurfaceFolder], tooltip: "Open Surface follow / flow_drag" },
            slopeK: { binding: surfaceSlopeKBinding, ancestors: [fieldRootFolder, arcadeFlowFolder, arcadeSurfaceFolder], tooltip: "Open Surface follow / slope_k" },
            holdK: { binding: layerHoldKBinding, ancestors: [fieldRootFolder, arcadeFlowFolder, arcadeLayerFolder], tooltip: "Open Layer hold / hold_k" },
            mass: { binding: bodyMassBinding, ancestors: [fieldRootFolder, bodyFolder], tooltip: "Open Body response legacy / mass" },
        },
    });

    return {
        motionFolder,
        flightCycleFolder,
        startFolder,
        glideFolder,
        airLiftFolder,
        diveFolder,
        landingAssistFolder: landingFolder,
        automaticLandingFolder,
        cameraControlFolder,
        cameraControlAncestors,
        cameraControlModeBinding,
        cameraControlLegacyFolder,
        cameraControlDirectionalFolder,
        reverseBrakeFolder: proceduralPoseGui.reverseBrakeFolder,
        proceduralPoseFolder: proceduralPoseGui.poseFolder,
        headingBankFolder: proceduralPoseGui.headingBankFolder,
        poseHeadingModeBinding: proceduralPoseGui.headingModeBinding,
        fieldRootFolder,
        fieldFolder,
        fieldControllerBinding,
        gravityFolder,
        worldPhysicsBinding,
        interactionFolder,
        interactionOffsetBinding,
        bodyFolder,
        nearFieldFolder,
        colliderFolder,
        legacyMoveFolder: moveFolder,
        arcadeFlowFolder,
        arcadeCaptureFolder,
        arcadeLayerFolder,
        arcadeSurfaceFolder,
        speedFolder,
        simplePhysicsFolder: simplePhysicsGui.folder,
        worldModeFolder: worldModeFolder ?? motionFolder,
        legacyTravelFolder,
        fieldCurveControl,
        jumpCurveControl,
        diveCurveControl,
        proceduralPoseCurveControls: [...motionCurveControls, ...proceduralPoseGui.controls],
    };
}

function initProceduralPoseGUI(
    motionFolder: FolderApi,
    conf: HeroMotionConfig,
    animationRuntime: HeroMotionGuiRuntime,
    onChange: () => void,
    sourceBindings: ProceduralPoseSourceBindings,
    externalPoseFolder?: FolderApi,
) {
    const addSection = (folder: FolderApi, title: string) => {
        addLabeledSectionBlade({ folder, title, accent: HERO_MOTION_GUI.accent });
    };
    const addReset = (
        folder: FolderApi,
        target: Record<string, any>,
        getDefaults: () => Record<string, any>,
        tooltip: string,
    ) => {
        addConfigResetButton({ folder, target, getDefaults, tooltip, onReset: onChange });
    };
    const controls: CustomBezierControl[] = [];
    const poseFolder = externalPoseFolder ?? motionFolder.addFolder({
        title: "Procedural Pose",
        expanded: false,
    });
    const horizontalPose = conf.animation.horizontal_pose;
    const reverseBrake = conf.animation.reverse_brake;
    const verticalPose = conf.animation.vertical_pose;
    const yzPose = conf.animation.yz_pose;

    addConfigDescriptionList({
        folder: poseFolder,
        expanded: false,
        items: HERO_POSE_ROOT_INFO,
    });

    const surfaceGuardsFolder = poseFolder.addFolder({
        title: "Surface guards",
        expanded: true,
    });
    const landHeightReferenceBinding = surfaceGuardsFolder.addInput(conf.landing.height_range, "min", {
        label: "land_h",
        min: 0,
        max: 5,
        step: 0.001,
    });
    const alignHeightReferenceBinding = surfaceGuardsFolder.addInput(conf.surface, "align_h", {
        label: "align_h",
        min: 0.001,
        max: 8,
        step: 0.001,
    });
    const poseLandHeightReference = linkTweakpaneIntervalEndpointReference({
        referenceBinding: landHeightReferenceBinding,
        sourceBinding: sourceBindings.landingHeightRangeBinding,
        rangeModel: conf.landing.height_range,
        endpoint: "min",
        sourceAncestors: sourceBindings.landingHeightRangeAncestors,
        sourceTooltip: "Open Landing Assist / height_range min",
        onChange,
    });
    linkTweakpaneNumberReference({
        referenceBinding: alignHeightReferenceBinding,
        sourceBinding: sourceBindings.alignHeightBinding,
        sourceAncestors: sourceBindings.alignHeightAncestors,
        sourceTooltip: "Open Capability / align_h",
        onChange,
    });
    addConfigDescriptionList({
        folder: surfaceGuardsFolder,
        expanded: false,
        model: animationRuntime,
        monitors: HERO_POSE_SURFACE_GUARDS_MONITORS,
        items: HERO_POSE_SURFACE_GUARDS_INFO,
        lazyMonitors: true,
    });

    const yzFolder = poseFolder.addFolder({
        title: "Bank activation",
        expanded: true,
    });
    yzFolder.addInput(yzPose, "min_speed", { label: "min_speed", min: 0, max: 2, step: 0.001 }).on("change", onChange);
    yzFolder.addInput(yzPose, "full_speed", { label: "full_speed", min: 0, max: 3, step: 0.001 }).on("change", onChange);
    yzFolder.addInput(yzPose, "min_height", { label: "min_height", min: 0, max: 2, step: 0.001 }).on("change", onChange);
    yzFolder.addInput(yzPose, "full_height", { label: "full_height", min: 0, max: 3, step: 0.001 }).on("change", onChange);
    yzFolder.addInput(yzPose, "takeoff_delay", { label: "takeoff_delay", min: 0, max: 2, step: 0.01 }).on("change", onChange);
    yzFolder.addInput(yzPose, "in_t", { label: "in_t", min: 0.001, max: 2, step: 0.001 }).on("change", onChange);
    yzFolder.addInput(yzPose, "out_t", { label: "out_t", min: 0.001, max: 2, step: 0.001 }).on("change", onChange);
    controls.push(addCustomBezierControl({
        folder: yzFolder,
        model: yzPose as unknown as Record<string, any>,
        curveKey: "curve",
        presetKey: "curve_preset",
        labelPreset: "curve",
        labelCurve: "curve4",
        onChange,
    }));
    addConfigDescriptionList({
        folder: yzFolder,
        expanded: false,
        model: animationRuntime,
        monitors: HERO_POSE_BANK_ACTIVATION_MONITORS,
        items: HERO_POSE_BANK_ACTIVATION_INFO,
        lazyMonitors: true,
    });
    addReset(
        yzFolder,
        yzPose as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().animation.yz_pose as unknown as Record<string, any>,
        "Reset Bank activation",
    );

    const horizontalFolder = poseFolder.addFolder({
        title: "Heading & Bank",
        expanded: true,
    });
		const horizontalEnabledBinding = horizontalFolder.addInput(horizontalPose, "enabled", {
			label: "enabled",
		}).on("change", onChange);
    addConfigEnableBinding({
        folder: horizontalFolder,
        model: horizontalPose as unknown as Record<string, any>,
        key: "enabled",
        onChange,
			tooltip: "Включает визуальные yaw и bank реакции модели на направление движения",
			sourceBinding: horizontalEnabledBinding,
    });
    const headingModeBinding = horizontalFolder.addInput(horizontalPose, "heading_mode", {
        label: HERO_POSE_HEADING_MODE_CONTROL.label,
        options: HERO_POSE_HEADING_MODE_CONTROL.options,
    }).on("change", onChange);
    addSection(horizontalFolder, "Yaw response");
    horizontalFolder.addInput(conf.animation, "y_speed_range", {
        label: "y_speed",
        min: 0.01,
        max: 30,
        step: 0.01,
    }).on("change", onChange);
    horizontalFolder.addInput(conf.animation, "y_angle_range", {
        label: "y_angle",
        min: 0,
        max: Math.PI,
        step: 0.01,
    }).on("change", onChange);
    controls.push(addCustomBezierControl({
        folder: horizontalFolder,
        model: conf.animation as unknown as Record<string, any>,
        curveKey: "y_curve",
        presetKey: "y_curve_preset",
        labelPreset: "y_curve",
        labelCurve: "y_curve4",
        onChange,
    }));
    addSection(horizontalFolder, "Turn roll");
    horizontalFolder.addInput(conf.animation, "z_turn_angle_range", {
        label: "z_turn_angle",
        min: 0,
        max: Math.PI,
        step: 0.01,
    }).on("change", onChange);
    horizontalFolder.addInput(conf.animation, "z_turn_roll", {
        label: "z_turn_roll",
        min: -1.2,
        max: 1.2,
        step: 0.01,
    }).on("change", onChange);
    horizontalFolder.addInput(conf.animation, "z_turn_t", {
        label: "z_turn_t",
        min: 0.001,
        max: 2,
        step: 0.001,
    }).on("change", onChange);
    controls.push(addCustomBezierControl({
        folder: horizontalFolder,
        model: conf.animation as unknown as Record<string, any>,
        curveKey: "z_turn_curve",
        presetKey: "z_turn_curve_preset",
        labelPreset: "z_turn_curve",
        labelCurve: "z_turn_curve4",
        onChange,
    }));
    addSection(horizontalFolder, "Roll hold");
    horizontalFolder.addInput(horizontalPose, "z_roll_hold", {
        label: "z_roll_hold",
    }).on("change", onChange);
    horizontalFolder.addInput(horizontalPose, "z_roll_hold_min", {
        label: "z_hold_min",
        min: 0,
        max: 1.2,
        step: 0.01,
    }).on("change", onChange);
    horizontalFolder.addInput(horizontalPose, "z_roll_release_t", {
        label: "z_release_t",
        min: 0.001,
        max: 3,
        step: 0.001,
    }).on("change", onChange);
    addConfigDescriptionList({
        folder: horizontalFolder,
        expanded: false,
        model: animationRuntime,
        monitors: HERO_POSE_HEADING_BANK_MONITORS,
        items: HERO_POSE_HEADING_BANK_INFO,
    });
    addReset(
        horizontalFolder,
        conf.animation as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig().animation;
            return {
                horizontal_pose: defaults.horizontal_pose,
                y_speed_range: defaults.y_speed_range,
                y_angle_range: defaults.y_angle_range,
                y_curve: defaults.y_curve,
                y_curve_preset: defaults.y_curve_preset,
                z_turn_angle_range: defaults.z_turn_angle_range,
                z_turn_roll: defaults.z_turn_roll,
                z_turn_t: defaults.z_turn_t,
                z_turn_curve: defaults.z_turn_curve,
                z_turn_curve_preset: defaults.z_turn_curve_preset,
            };
        },
        "Reset Heading & Bank",
    );

    const reverseFolder = poseFolder.addFolder({
        title: "Reverse Brake Pose",
        expanded: false,
    });
    addConfigEnableBinding({
        folder: reverseFolder,
        model: reverseBrake as unknown as Record<string, any>,
        key: "enable",
        onChange,
        tooltip: "Включает позу торможения модели при движении назад",
    });
    reverseFolder.addInput(reverseBrake, "angle", {
        label: "angle",
        min: 0,
        max: Math.PI,
        step: 0.01,
    }).on("change", onChange);
    reverseFolder.addInput(reverseBrake, "release_speed", {
        label: "release_speed",
        min: 0,
        max: 3,
        step: 0.001,
    }).on("change", onChange);
    reverseFolder.addInput(reverseBrake, "hold_k", {
        label: "hold_k",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onChange);
    addConfigDescriptionList({
        folder: reverseFolder,
        expanded: false,
        model: animationRuntime,
        monitors: HERO_POSE_REVERSE_BRAKE_MONITORS,
        items: HERO_POSE_REVERSE_BRAKE_INFO,
    });
    addReset(
        reverseFolder,
        reverseBrake as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().animation.reverse_brake as unknown as Record<string, any>,
        "Reset Reverse Brake Pose",
    );

    const verticalFolder = poseFolder.addFolder({
        title: "Vertical speed → Pitch",
        expanded: true,
    });
		const verticalEnabledBinding = verticalFolder.addInput(verticalPose, "enabled", {
			label: "enabled",
		}).on("change", onChange);
    addConfigEnableBinding({
        folder: verticalFolder,
        model: verticalPose as unknown as Record<string, any>,
        key: "enabled",
        onChange,
			tooltip: "Включает визуальный pitch модели от resolved вертикальной скорости",
			sourceBinding: verticalEnabledBinding,
    });
    addSection(verticalFolder, "Pitch limits");
    verticalFolder.addInput(verticalPose, "x_up", {
        label: "x_up",
        min: -1.2,
        max: 1.2,
        step: 0.01,
    }).on("change", onChange);
    verticalFolder.addInput(verticalPose, "x_down", {
        label: "x_down",
        min: -1.2,
        max: 1.2,
        step: 0.01,
    }).on("change", onChange);
    addSection(verticalFolder, "Speed mapping");
    verticalFolder.addInput(verticalPose, "x_speed_range", {
        label: "x_speed",
        min: 0,
        max: 8,
        step: 0.001,
    }).on("change", onChange);
    controls.push(addCustomBezierControl({
        folder: verticalFolder,
        model: verticalPose as unknown as Record<string, any>,
        curveKey: "x_curve",
        presetKey: "x_curve_preset",
        labelPreset: "x_curve",
        labelCurve: "x_curve4",
        onChange,
    }));
    addSection(verticalFolder, "Ground safety");
    const pitchGroundHeightReferenceBinding = verticalFolder.addInput(conf.landing.height_range, "max", {
        label: "height_max",
        min: 0,
        max: 5,
        step: 0.001,
    });
    const poseGroundHeightReference = linkTweakpaneIntervalEndpointReference({
        referenceBinding: pitchGroundHeightReferenceBinding,
        sourceBinding: sourceBindings.landingHeightRangeBinding,
        rangeModel: conf.landing.height_range,
        endpoint: "max",
        sourceAncestors: sourceBindings.landingHeightRangeAncestors,
        sourceTooltip: "Open Landing Assist / height_range max",
        onChange,
    });
    addSection(verticalFolder, "Response timing");
    verticalFolder.addInput(verticalPose, "x_in", {
        label: "x_in",
        min: 0.001,
        max: 2,
        step: 0.001,
    }).on("change", onChange);
    verticalFolder.addInput(verticalPose, "x_out", {
        label: "x_out",
        min: 0.001,
        max: 3,
        step: 0.001,
    }).on("change", onChange);
    addConfigDescriptionList({
        folder: verticalFolder,
        expanded: false,
        model: animationRuntime,
        monitors: HERO_POSE_VERTICAL_PITCH_MONITORS,
        items: HERO_POSE_VERTICAL_PITCH_INFO,
        lazyMonitors: true,
    });
    addReset(
        verticalFolder,
        verticalPose as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().animation.vertical_pose as unknown as Record<string, any>,
        "Reset Vertical speed → Pitch",
    );

    addReset(
        poseFolder,
        conf.animation as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig().animation;
            return {
                yz_pose: defaults.yz_pose,
                y_angle_range: defaults.y_angle_range,
                y_speed_range: defaults.y_speed_range,
                y_curve: defaults.y_curve,
                y_curve_preset: defaults.y_curve_preset,
                z_turn_angle_range: defaults.z_turn_angle_range,
                z_turn_roll: defaults.z_turn_roll,
                z_turn_t: defaults.z_turn_t,
                z_turn_curve: defaults.z_turn_curve,
                z_turn_curve_preset: defaults.z_turn_curve_preset,
                horizontal_pose: defaults.horizontal_pose,
                reverse_brake: defaults.reverse_brake,
                vertical_pose: defaults.vertical_pose,
            };
        },
        "Reset Procedural Pose",
    );

    return {
        controls,
        landingHeightReferences: [poseLandHeightReference, poseGroundHeightReference],
        reverseBrakeFolder: reverseFolder,
        poseFolder,
        headingBankFolder: horizontalFolder,
        headingModeBinding,
    };
}

function initWorldModeGUI(folder: FolderApi, conf: HeroMotionConfig, onChange: () => void) {
    const legacyFolder = folder.addFolder({
        title: "Legacy Travel Modes",
        expanded: false,
    });
    legacyFolder.addInput(conf.move, "world_motion", {
        label: "raw travel mode",
        options: {
            "WORLD_SCROLL · legacy": "WORLD_SCROLL",
            "HERO_MOVE · raw legacy": "HERO_MOVE",
        },
    }).on("change", onChange);
    addConfigDescriptionList({
        folder: legacyFolder,
        expanded: false,
        items: HERO_MOTION_WORLD_MODE_INFO,
    });
    addConfigResetButton({
        folder: legacyFolder,
        target: conf.move as unknown as Record<string, any>,
        getDefaults: () => ({
            world_motion: createHeroMotionDefaultConfig().move.world_motion,
        }),
        tooltip: "Reset legacy Travel Mode to default",
        onReset: onChange,
    });
    return legacyFolder;
}
