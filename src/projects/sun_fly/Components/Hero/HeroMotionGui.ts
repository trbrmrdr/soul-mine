import { FolderApi } from "tweakpane";

import { addConfigDebugToggle, addConfigDescriptionList, addCustomBezierControl, CustomBezierControl } from "../../../../base/tweakpane/TweakpaneTools";
import {
    HERO_FIELD_ARCADE_CAPTURE_INFO,
    HERO_FIELD_ARCADE_CAPTURE_MONITORS,
    HERO_FIELD_ARCADE_LAYER_INFO,
    HERO_FIELD_ARCADE_LAYER_MONITORS,
    HERO_FIELD_ARCADE_SURFACE_INFO,
    HERO_FIELD_ARCADE_SURFACE_MONITORS,
    HERO_FIELD_BODY_LEGACY_INFO,
    HERO_FIELD_INFO,
    HERO_FIELD_MONITORS,
    HERO_FIELD_NEAR_FIELD_LEGACY_INFO,
    HERO_MOTION_AIR_SUPPORT_INFO,
    HERO_MOTION_AIR_SUPPORT_LEGACY_DECAY_INFO,
    HERO_MOTION_AIR_SUPPORT_LEGACY_RELEASE_INFO,
    HERO_MOTION_AIR_SUPPORT_LEGACY_RELEASE_MONITORS,
    HERO_MOTION_AIR_SUPPORT_MONITORS,
    HERO_MOTION_BOOST_INFO,
    HERO_MOTION_BOOST_MONITORS,
    HERO_MOTION_CAMERA_CONTROL_INFO,
    HERO_MOTION_CAMERA_CONTROL_MONITORS,
    HERO_MOTION_CAPABILITY_INFO,
    HERO_MOTION_CRUISE_INFO,
    HERO_MOTION_CRUISE_MONITORS,
    HERO_MOTION_DIVE_INFO,
    HERO_MOTION_DIVE_MONITORS,
    HERO_MOTION_FLIGHT_CYCLE_INFO,
    HERO_MOTION_INTERACTION_INFO,
    HERO_MOTION_JUMP_INFO,
    HERO_MOTION_JUMP_MONITORS,
    HERO_MOTION_LANDING_ASSIST_INFO,
    HERO_MOTION_LANDING_ASSIST_MONITORS,
    HERO_MOTION_MOVE_LEGACY_INFO,
    HERO_MOTION_ROOT_INFO,
    HERO_MOTION_SPEED_ROOT_INFO,
    HERO_MOTION_START_INFO,
    HERO_MOTION_START_MONITORS,
    HERO_MOTION_WORLD_MODE_INFO,
    HERO_POSE_HORIZONTAL_INFO,
    HERO_POSE_HORIZONTAL_MONITORS,
    HERO_POSE_REVERSE_BRAKE_INFO,
    HERO_POSE_REVERSE_BRAKE_MONITORS,
    HERO_POSE_VERTICAL_INFO,
    HERO_POSE_VERTICAL_MONITORS,
    HERO_POSE_YZ_DAMPING_INFO,
    HERO_POSE_YZ_DAMPING_MONITORS,
} from "./HeroMotionGuiMeta";
import { HeroMotionConfig } from "./HeroMotionTypes";

type HeroMotionGuiRuntime = Record<string, any>;

type InitHeroMotionGuiArgs = {
    rootFolder: FolderApi;
    worldModeFolder?: FolderApi;
    fieldRootFolder?: FolderApi;
    conf: HeroMotionConfig;
    fieldInfoRuntime: HeroMotionGuiRuntime;
    speedInfoRuntime: HeroMotionGuiRuntime;
    animationRuntime: HeroMotionGuiRuntime;
    onChange: () => void;
};

export type HeroMotionGuiHandles = {
    motionFolder: FolderApi;
    fieldRootFolder: FolderApi;
    interactionFolder: FolderApi;
    bodyFolder: FolderApi;
    nearFieldFolder: FolderApi;
    legacyMoveFolder: FolderApi;
    arcadeFlowFolder: FolderApi;
    speedFolder: FolderApi;
    worldModeFolder: FolderApi;
    fieldCurveControl: CustomBezierControl;
    jumpCurveControl: CustomBezierControl;
    diveCurveControl: CustomBezierControl;
    proceduralPoseCurveControls: CustomBezierControl[];
};

export function initHeroMotionGui({
    rootFolder,
    worldModeFolder,
    fieldRootFolder: externalFieldRootFolder,
    conf,
    fieldInfoRuntime,
    speedInfoRuntime,
    animationRuntime,
    onChange,
}: InitHeroMotionGuiArgs): HeroMotionGuiHandles {
    const motionFolder = rootFolder.addFolder({
        title: "Character motion",
        expanded: false,
    });
    const fieldRootFolder = externalFieldRootFolder ?? rootFolder.addFolder({
        title: "Space field",
        expanded: false,
    });

    const addSeparator = (target: FolderApi) => {
        (target as any).addSeparator?.();
    };
    const addMotionGroupDebugToggle = (folder: FolderApi, key: string, tooltip: string) => {
        addConfigDebugToggle({
            folder,
            model: conf.debug as unknown as Record<string, any>,
            key,
            title: "D",
            tooltip,
            onChange: (enabled) => {
                if (enabled) {
                    conf.debug.motion = true;
                }
                onChange();
            },
        });
    };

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
        onChange,
    });

    const capabilityFolder = motionFolder.addFolder({
        title: "Capability",
        expanded: false,
    });
    addMotionGroupDebugToggle(capabilityFolder, "motion_capability", "Capability surface markers");
    capabilityFolder.addInput(conf, "can_fly", { label: "can_fly" }).on("change", onChange);
    capabilityFolder.addInput(conf.surface, "align_h", { label: "align_h", min: 0.001, max: 8, step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: capabilityFolder,
        expanded: false,
        items: HERO_MOTION_CAPABILITY_INFO,
    });

    const cameraControlFolder = motionFolder.addFolder({
        title: "Camera control",
        expanded: false,
    });
    cameraControlFolder.addInput(conf.motion.control, "camera_vertical_enable", {
        label: "enable",
    }).on("change", onChange);
    cameraControlFolder.addInput(conf.motion.control, "vertical_deadzone", {
        label: "deadzone",
        min: 0,
        max: 0.95,
        step: 0.001,
    }).on("change", onChange);
    cameraControlFolder.addInput(conf.motion.control, "vertical_power", {
        label: "vertical_speed",
        min: 0,
        max: 5,
        step: 0.001,
    }).on("change", onChange);
    cameraControlFolder.addInput(conf.motion.control, "vertical_t", {
        label: "response_t",
        min: 0.001,
        max: 2,
        step: 0.001,
    }).on("change", onChange);
    addConfigDescriptionList({
        folder: cameraControlFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_CAMERA_CONTROL_MONITORS,
        items: HERO_MOTION_CAMERA_CONTROL_INFO,
    });
    const motionCurveControls: CustomBezierControl[] = [];
    const flightCycleFolder = motionFolder.addFolder({
        title: "Flight cycle",
        expanded: true,
    });
    addConfigDescriptionList({
        folder: flightCycleFolder,
        expanded: false,
        items: HERO_MOTION_FLIGHT_CYCLE_INFO,
    });
    const startFolder = flightCycleFolder.addFolder({
        title: "Start / Takeoff",
        expanded: true,
    });
    addMotionGroupDebugToggle(startFolder, "motion_start", "Start debug vectors");
    startFolder.addInput(conf.motion.start, "duration", { label: "duration", min: 0.01, max: 4, step: 0.001 }).on("change", onChange);
    startFolder.addInput(conf.animation, "idle_speed", { label: "idle_speed", min: 0, max: 6, step: 0.001 }).on("change", onChange);
    startFolder.addInput(conf.animation, "land_height", { label: "land_h", min: 0, max: 1, step: 0.001 }).on("change", onChange);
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

    const verticalCommandsFolder = flightCycleFolder.addFolder({
        title: "Vertical commands",
        expanded: false,
    });
    const jumpFolder = verticalCommandsFolder.addFolder({
        title: "Jump",
        expanded: true,
    });
    const fallFolder = verticalCommandsFolder.addFolder({
        title: "Dive",
        expanded: true,
    });

    const speedRootFolder = motionFolder.addFolder({
        title: "Speed",
        expanded: true,
    });
    addConfigDescriptionList({
        folder: speedRootFolder,
        expanded: false,
        items: HERO_MOTION_SPEED_ROOT_INFO,
    });
    const speedFolder = speedRootFolder.addFolder({
        title: "Cruise",
        expanded: true,
    });
    addMotionGroupDebugToggle(speedFolder, "motion_cruise", "Cruise debug vectors");
    speedFolder.addInput(conf.motion.cruise, "base_speed", { label: "base_speed", min: 0, max: 2, step: 0.001 }).on("change", onChange);
    speedFolder.addInput(conf.motion.cruise, "max_speed", { label: "max_speed", min: 0, max: 10, step: 0.001 }).on("change", onChange);
    speedFolder.addInput(conf.motion.cruise, "acc_time", { label: "acc_time", min: 0.001, max: 4, step: 0.001 }).on("change", onChange);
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
    addConfigDescriptionList({
        folder: speedFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_CRUISE_MONITORS,
        items: HERO_MOTION_CRUISE_INFO,
    });

    const boostFolder = speedRootFolder.addFolder({
        title: "Boost",
        expanded: false,
    });
    boostFolder.addInput(conf.boost, "double_tap_t", { label: "double_tap_t", min: 0.05, max: 1, step: 0.01 }).on("change", onChange);
    boostFolder.addInput(conf.boost, "active_t", { label: "active_t", min: 0.1, max: 6, step: 0.01 }).on("change", onChange);
    boostFolder.addInput(conf.boost, "speed_mul", { label: "speed_mul", min: 1, max: 4, step: 0.01 }).on("change", onChange);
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

    const airSupportFolder = flightCycleFolder.addFolder({
        title: "Air support legacy",
        expanded: false,
    });
    const airSupportSpeedRange = {
        speed: {
            min: conf.motion.air_support.speed_min,
            max: conf.motion.air_support.speed_full,
        },
    };
    addMotionGroupDebugToggle(airSupportFolder, "motion_air_support", "Air support debug vectors");
    airSupportFolder.addInput(conf.motion.air_support, "enable", { label: "enable" }).on("change", onChange);
    airSupportFolder.addInput(conf.motion.air_support, "support_k", { label: "support_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    (airSupportFolder as any).addInput(airSupportSpeedRange, "speed", {
        label: "speed_range",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", () => {
        const min = Math.max(0, Number(airSupportSpeedRange.speed.min) || 0);
        const max = Math.max(min + 0.001, Number(airSupportSpeedRange.speed.max) || min + 0.001);
        conf.motion.air_support.speed_min = min;
        conf.motion.air_support.speed_full = max;
        onChange();
        airSupportSpeedRange.speed.min = conf.motion.air_support.speed_min;
        airSupportSpeedRange.speed.max = conf.motion.air_support.speed_full;
    });
    airSupportFolder.addInput(conf.motion.air_support, "hold_t", { label: "hold_t", min: 0.01, max: 4, step: 0.001 }).on("change", onChange);
    airSupportFolder.addInput(conf.motion.air_support, "grace_t", { label: "grace_t", min: 0, max: 6, step: 0.001 }).on("change", onChange);
    airSupportFolder.addInput(conf.motion.air_support, "decay_t", { label: "decay_t", min: 0.01, max: 6, step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: airSupportFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_AIR_SUPPORT_MONITORS,
        items: HERO_MOTION_AIR_SUPPORT_INFO,
    });
    const airSupportReleaseLegacyFolder = airSupportFolder.addFolder({
        title: "Legacy release",
        expanded: false,
    });
    airSupportReleaseLegacyFolder.addInput(conf.motion.air_support, "post_jump_settle_enable", { label: "enable" }).on("change", onChange);
    airSupportReleaseLegacyFolder.addInput(conf.motion.air_support, "post_jump_settle_t", { label: "settle_t", min: 0.001, max: 2, step: 0.001 }).on("change", onChange);
    airSupportReleaseLegacyFolder.addInput(conf.motion.air_support, "post_jump_settle_k", { label: "settle_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    airSupportReleaseLegacyFolder.addInput(conf.motion.air_support, "post_jump_settle_gap", { label: "settle_gap", min: 0, max: 0.5, step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: airSupportReleaseLegacyFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_AIR_SUPPORT_LEGACY_RELEASE_MONITORS,
        items: HERO_MOTION_AIR_SUPPORT_LEGACY_RELEASE_INFO,
    });
    const airSupportDecayLegacyFolder = airSupportFolder.addFolder({
        title: "Legacy decay curve",
        expanded: false,
    });
    airSupportDecayLegacyFolder.addInput(conf.motion.air_support, "decay_curve_enable", { label: "enable" }).on("change", onChange);
    motionCurveControls.push(addCustomBezierControl({
        folder: airSupportDecayLegacyFolder,
        model: conf.motion.air_support as unknown as Record<string, any>,
        curveKey: "decay_curve",
        presetKey: "decay_curve_preset",
        labelPreset: "decay_curve",
        labelCurve: "decay_curve4",
        onChange,
    }));
    addConfigDescriptionList({
        folder: airSupportDecayLegacyFolder,
        expanded: false,
        items: HERO_MOTION_AIR_SUPPORT_LEGACY_DECAY_INFO,
    });

    const proceduralPoseCurveControls = initProceduralPoseGUI(motionFolder, conf, animationRuntime, onChange);

    const bodyFolder = fieldRootFolder.addFolder({
        title: "Body response legacy",
        expanded: false,
    });
    bodyFolder.addInput(conf.body, "mass", { label: "mass", min: 0.01, max: 100, step: 0.001 }).on("change", onChange);
    bodyFolder.addInput(conf.body, "contact_t", { label: "contact_t", min: 0.001, max: 2, step: 0.001 }).on("change", onChange);
    bodyFolder.addInput(conf.body, "inertia_t", { label: "inertia_t", min: 0.001, max: 4, step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: bodyFolder,
        expanded: false,
        items: HERO_FIELD_BODY_LEGACY_INFO,
    });

    initWorldModeGUI(worldModeFolder ?? motionFolder, conf, onChange);

    const fieldFolder = fieldRootFolder.addFolder({
        title: "Core field",
        expanded: false,
    });
    fieldFolder.addInput(conf.field, "controller", {
        label: "response",
        options: {
            "Surface arcade": "ARCADE_FLOW",
            "Near field legacy": "NEAR_FIELD",
        },
    }).on("change", onChange);
    fieldFolder.addInput(conf.field, "gravity", { label: "gravity", min: 0, max: 30, step: 0.001 }).on("change", onChange);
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

    const nearFieldFolder = fieldRootFolder.addFolder({
        title: "Near response legacy",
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

    const arcadeFlowFolder = fieldRootFolder.addFolder({
        title: "Surface arcade response",
        expanded: true,
    });
    const arcadeCaptureFolder = arcadeFlowFolder.addFolder({
        title: "Capture",
        expanded: true,
    });
    arcadeCaptureFolder.addInput(conf.field.arcade.capture, "enter_speed", { label: "enter_speed", min: 0, max: 2, step: 0.001 }).on("change", onChange);
    arcadeCaptureFolder.addInput(conf.field.arcade.capture, "full_speed", { label: "full_speed", min: 0, max: 2, step: 0.001 }).on("change", onChange);
    addSeparator(arcadeCaptureFolder);
    arcadeCaptureFolder.addInput(conf.field.arcade.capture, "capture_t", { label: "capture_t", min: 0.001, max: 3, step: 0.001 }).on("change", onChange);
    arcadeCaptureFolder.addInput(conf.field.arcade.capture, "release_t", { label: "release_t", min: 0.001, max: 3, step: 0.001 }).on("change", onChange);
    addSeparator(arcadeCaptureFolder);
    arcadeCaptureFolder.addInput(conf.field.arcade.capture, "support_k", { label: "support_k", min: 0, max: 3, step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: arcadeCaptureFolder,
        // Свёрнуто по умолчанию: раскрытые graph-мониторы тикают постоянно
        expanded: false,
        model: fieldInfoRuntime,
        monitors: HERO_FIELD_ARCADE_CAPTURE_MONITORS,
        items: HERO_FIELD_ARCADE_CAPTURE_INFO,
    });

    const arcadeLayerFolder = arcadeFlowFolder.addFolder({
        title: "Layer hold",
        expanded: true,
    });
    arcadeLayerFolder.addInput(conf.field.arcade.layer, "capture_layer", { label: "capture_layer" }).on("change", onChange);
    addSeparator(arcadeLayerFolder);
    arcadeLayerFolder.addInput(conf.field.arcade.layer, "hold_k", { label: "hold_k", min: 0, max: 4, step: 0.001 }).on("change", onChange);
    arcadeLayerFolder.addInput(conf.field.arcade.layer, "hold_t", { label: "hold_t", min: 0.01, max: 3, step: 0.001 }).on("change", onChange);
    arcadeLayerFolder.addInput(conf.field.arcade.layer, "acc_max", { label: "acc_max", min: 0, max: 30, step: 0.001 }).on("change", onChange);
    addSeparator(arcadeLayerFolder);
    arcadeLayerFolder.addInput(conf.field.arcade.layer, "escape_up_k", { label: "escape_up", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    arcadeLayerFolder.addInput(conf.field.arcade.layer, "escape_down_k", { label: "escape_down", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: arcadeLayerFolder,
        expanded: false,
        model: fieldInfoRuntime,
        monitors: HERO_FIELD_ARCADE_LAYER_MONITORS,
        items: HERO_FIELD_ARCADE_LAYER_INFO,
    });

    const arcadeSurfaceFolder = arcadeFlowFolder.addFolder({
        title: "Surface follow",
        expanded: true,
    });
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "follow_k", { label: "follow_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "follow_t", { label: "follow_t", min: 0.01, max: 3, step: 0.001 }).on("change", onChange);
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "follow_acc_max", { label: "follow_acc_max", min: 0, max: 30, step: 0.001 }).on("change", onChange);
    addSeparator(arcadeSurfaceFolder);
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "slope_k", { label: "slope_k", min: 0, max: 4, step: 0.001 }).on("change", onChange);
    addSeparator(arcadeSurfaceFolder);
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "boundary_k", { label: "boundary_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "soft_depth", { label: "soft_depth", min: 0, max: 5, step: 0.001 }).on("change", onChange);
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "pass_through_k", { label: "pass_through", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    addSeparator(arcadeSurfaceFolder);
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "flow_drag_k", { label: "flow_drag", min: 0, max: 5, step: 0.001 }).on("change", onChange);
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "rest_speed", { label: "rest_speed", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: arcadeSurfaceFolder,
        expanded: false,
        model: fieldInfoRuntime,
        monitors: HERO_FIELD_ARCADE_SURFACE_MONITORS,
        items: HERO_FIELD_ARCADE_SURFACE_INFO,
    });

    const moveFolder = speedRootFolder.addFolder({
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

    addMotionGroupDebugToggle(jumpFolder, "motion_jump", "Jump debug vectors");
    jumpFolder.addInput(conf.jump, "jump_1_h", { label: "jump_1_h", min: 0, max: 10, step: 0.001 }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "jump_2_h", { label: "jump_2_h", min: 0, max: 10, step: 0.001 }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "jump_up_t", { label: "jump_up_t", min: 0.01, max: 2, step: 0.001 }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "jump_2_window_t", { label: "jump_window", min: 0.01, max: 4, step: 0.001 }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "air_repeat_t", { label: "air_repeat", min: 0.01, max: 4, step: 0.001 }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "requires_shift", { label: "requires_shift" }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "ground_jump_visual_t", { label: "jump_visual_t", min: 0, max: 3, step: 0.01 }).on("change", onChange);
    addSeparator(jumpFolder);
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
    addSeparator(jumpFolder);
    jumpFolder.addInput(conf.jump, "air_lift_enable", { label: "air_lift" }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "air_lift_speed", { label: "air_lift_v", min: 0, max: 8, step: 0.001 }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "air_lift_t", { label: "air_lift_t", min: 0.01, max: 3, step: 0.001 }).on("change", onChange);
    motionCurveControls.push(addCustomBezierControl({
        folder: jumpFolder,
        model: conf.jump as unknown as Record<string, any>,
        curveKey: "air_lift_curve",
        presetKey: "air_lift_curve_preset",
        labelPreset: "air_lift_curve",
        labelCurve: "air_lift_curve4",
        onChange,
    }));
    addSeparator(jumpFolder);
    jumpFolder.addInput(conf.jump, "air_lift_release_t", { label: "lift_release_t", min: 0.01, max: 3, step: 0.001 }).on("change", onChange);
    motionCurveControls.push(addCustomBezierControl({
        folder: jumpFolder,
        model: conf.jump as unknown as Record<string, any>,
        curveKey: "air_lift_release_curve",
        presetKey: "air_lift_release_curve_preset",
        labelPreset: "lift_release_curve",
        labelCurve: "lift_release_curve4",
        onChange,
    }));
    addConfigDescriptionList({
        folder: jumpFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_JUMP_MONITORS,
        items: HERO_MOTION_JUMP_INFO,
    });

    addMotionGroupDebugToggle(fallFolder, "motion_dive", "Dive debug vectors");
    fallFolder.addInput(conf.fall, "dive_acc", { label: "dive_acc", min: 0, max: 30, step: 0.001 }).on("change", onChange);
    fallFolder.addInput(conf.fall, "dive_t", { label: "dive_t", min: 0.01, max: 4, step: 0.001 }).on("change", onChange);
    const diveCurveControl = addCustomBezierControl({
        folder: fallFolder,
        model: conf.fall as unknown as Record<string, any>,
        curveKey: "dive_curve",
        presetKey: "dive_curve_preset",
        labelPreset: "dive_curve",
        labelCurve: "dive_curve4",
        onChange,
    });
    addConfigDescriptionList({
        folder: fallFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_DIVE_MONITORS,
        items: HERO_MOTION_DIVE_INFO,
    });
    const landingFolder = flightCycleFolder.addFolder({
        title: "Landing assist",
        expanded: false,
    });
    landingFolder.addInput(conf.landing, "assist_h", { label: "assist_h", min: 0, max: 5, step: 0.01 }).on("change", onChange);
    landingFolder.addInput(conf.landing, "down_acc", { label: "down_acc", min: 0, max: 10, step: 0.01 }).on("change", onChange);
    landingFolder.addInput(conf.landing, "anti_bounce_t", { label: "anti_bounce_t", min: 0, max: 3, step: 0.01 }).on("change", onChange);
    addConfigDescriptionList({
        folder: landingFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_LANDING_ASSIST_MONITORS,
        items: HERO_MOTION_LANDING_ASSIST_INFO,
    });

    const interactionFolder = motionFolder.addFolder({
        title: "Interaction",
        expanded: false,
    });
    interactionFolder.addInput(conf.interaction, "dpos", { label: "offset", step: 0.001 }).on("change", onChange);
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
        onChange,
    });

    return {
        motionFolder,
        fieldRootFolder,
        interactionFolder,
        bodyFolder,
        nearFieldFolder,
        legacyMoveFolder: moveFolder,
        arcadeFlowFolder,
        speedFolder,
        worldModeFolder: worldModeFolder ?? motionFolder,
        fieldCurveControl,
        jumpCurveControl,
        diveCurveControl,
        proceduralPoseCurveControls: [...motionCurveControls, ...proceduralPoseCurveControls],
    };
}

function initProceduralPoseGUI(
    motionFolder: FolderApi,
    conf: HeroMotionConfig,
    animationRuntime: HeroMotionGuiRuntime,
    onChange: () => void,
) {
    const addSeparator = (target: FolderApi) => {
        (target as any).addSeparator?.();
    };
    const controls: CustomBezierControl[] = [];
    const poseFolder = motionFolder.addFolder({
        title: "Procedural pose",
        expanded: false,
    });
    const horizontalPose = conf.animation.horizontal_pose;
    const reverseBrake = conf.animation.reverse_brake;
    const verticalPose = conf.animation.vertical_pose;
    const yzPose = conf.animation.yz_pose;

    const yzFolder = poseFolder.addFolder({
        title: "YZ damping",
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
        monitors: HERO_POSE_YZ_DAMPING_MONITORS,
        items: HERO_POSE_YZ_DAMPING_INFO,
    });

    const horizontalFolder = poseFolder.addFolder({
        title: "Horizontal",
        expanded: true,
    });
    horizontalFolder.addInput(horizontalPose, "enabled", {
        label: "enabled",
    }).on("change", onChange);
    addSeparator(horizontalFolder);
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
    addSeparator(horizontalFolder);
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
    addSeparator(horizontalFolder);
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
        monitors: HERO_POSE_HORIZONTAL_MONITORS,
        items: HERO_POSE_HORIZONTAL_INFO,
    });

    const reverseFolder = poseFolder.addFolder({
        title: "Reverse brake",
        expanded: false,
    });
    reverseFolder.addInput(reverseBrake, "enable", {
        label: "enable",
    }).on("change", onChange);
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

    const verticalFolder = poseFolder.addFolder({
        title: "Vertical",
        expanded: true,
    });
    verticalFolder.addInput(verticalPose, "enabled", {
        label: "enabled",
    }).on("change", onChange);
    addSeparator(verticalFolder);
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
    addSeparator(verticalFolder);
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
    addSeparator(verticalFolder);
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
    verticalFolder.addInput(verticalPose, "x_ground_h", {
        label: "x_ground_h",
        min: 0,
        max: 3,
        step: 0.001,
    }).on("change", onChange);
    addConfigDescriptionList({
        folder: verticalFolder,
        expanded: false,
        model: animationRuntime,
        monitors: HERO_POSE_VERTICAL_MONITORS,
        items: HERO_POSE_VERTICAL_INFO,
    });

    return controls;
}

function initWorldModeGUI(folder: FolderApi, conf: HeroMotionConfig, onChange: () => void) {
folder.addInput(conf.move, "world_motion", {
    label: "world_mode",
    options: {
        WORLD_SCROLL: "WORLD_SCROLL",
        HERO_MOVE: "HERO_MOVE",
    },
}).on("change", onChange);
addConfigDescriptionList({
    folder,
    expanded: false,
    items: HERO_MOTION_WORLD_MODE_INFO,
});
}
