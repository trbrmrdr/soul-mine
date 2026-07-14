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
    CustomBezierControl,
    DebugLegendItem,
} from "../../../../base/tweakpane/TweakpaneTools";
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
    HERO_MOTION_AIR_LIFT_INFO,
    HERO_MOTION_AIR_LIFT_MONITORS,
    HERO_MOTION_AUTOMATIC_LANDING_INFO,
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
    HERO_MOTION_START_INFO,
    HERO_MOTION_START_MONITORS,
    HERO_MOTION_WORLD_MODE_INFO,
    HERO_MOTION_GUI,
    HERO_POSE_HORIZONTAL_INFO,
    HERO_POSE_HORIZONTAL_MONITORS,
    HERO_POSE_REVERSE_BRAKE_INFO,
    HERO_POSE_REVERSE_BRAKE_MONITORS,
    HERO_POSE_VERTICAL_INFO,
    HERO_POSE_VERTICAL_MONITORS,
    HERO_POSE_YZ_DAMPING_INFO,
    HERO_POSE_YZ_DAMPING_MONITORS,
} from "./HeroMotionGuiMeta";
import {
    HERO_AIR_SUPPORT_DEBUG_LEGEND,
    HERO_CAPABILITY_DEBUG_LEGEND,
    HERO_CRUISE_DEBUG_LEGEND,
    HERO_DIVE_DEBUG_LEGEND,
    HERO_INTERACTION_DEBUG_LEGEND,
    HERO_JUMP_DEBUG_LEGEND,
    HERO_MOTION_DEBUG_LEGEND,
    HERO_START_DEBUG_LEGEND,
} from "./HeroDebugGuiMeta";
import { createHeroMotionDefaultConfig } from "./HeroMotionConfig";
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
    flightCycleFolder: FolderApi;
    startFolder: FolderApi;
    automaticLandingFolder: FolderApi;
    cameraControlFolder: FolderApi;
    cameraControlModeBinding: { element: HTMLElement };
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
    addReset(
        motionFolder,
        conf as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig() as unknown as Record<string, any>,
        "Reset Character motion",
    );
    addReset(
        fieldRootFolder,
        conf.field as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().field as unknown as Record<string, any>,
        "Reset Space field",
    );

    const capabilityFolder = motionFolder.addFolder({
        title: "Capability",
        expanded: false,
    });
    addMotionGroupDebugToggle(capabilityFolder, "motion_capability", "Capability surface markers", HERO_CAPABILITY_DEBUG_LEGEND);
    capabilityFolder.addInput(conf, "can_fly", { label: "can_fly" }).on("change", onChange);
    capabilityFolder.addInput(conf.surface, "align_h", { label: "align_h", min: 0.001, max: 8, step: 0.001 }).on("change", onChange);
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
            return { can_fly: defaults.can_fly, surface: { align_h: defaults.surface.align_h } };
        },
        "Reset Capability",
    );

    const cameraControlFolder = motionFolder.addFolder({
        title: "Camera control",
        expanded: false,
    });
    const cameraControlModeBinding = cameraControlFolder.addInput(conf.motion.control, "mode", {
        label: "mode",
        options: {
            "Level flight": "CAMERA_LEVEL",
            "Camera 3D": "CAMERA_3D",
            "Free orbit": "FREE_ORBIT",
        },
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
    addReset(
        cameraControlFolder,
        conf.motion.control as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().motion.control as unknown as Record<string, any>,
        "Reset Camera control",
    );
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
    const jumpFolder = flightCycleFolder.addFolder({
        title: "Jump",
        expanded: false,
    });
    const airLiftFolder = flightCycleFolder.addFolder({
        title: "Air Lift",
        expanded: false,
    });
    const fallFolder = flightCycleFolder.addFolder({
        title: "Dive",
        expanded: false,
    });

    const speedFolder = motionFolder.addFolder({
        title: "Cruise Speed",
        expanded: false,
    });
    addMotionGroupDebugToggle(speedFolder, "motion_cruise", "Cruise debug vectors", HERO_CRUISE_DEBUG_LEGEND);
    const cruiseBaseSpeedBinding = speedFolder.addInput(conf.motion.cruise, "base_speed", { label: "base_speed", min: 0, max: 2, step: 0.001 });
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
    boostFolder.addInput(conf.boost, "double_tap_t", { label: "double_tap_t", min: 0.05, max: 1, step: 0.01 }).on("change", onChange);
    boostFolder.addInput(conf.boost, "active_t", { label: "active_t", min: 0.1, max: 6, step: 0.01 }).on("change", onChange);
    boostFolder.addInput(conf.boost, "speed_mul", { label: "speed_mul", min: 1, max: 20, step: 0.01 }).on("change", onChange);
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

    const airSupportFolder = flightCycleFolder.addFolder({
        title: "Flight Support",
        expanded: false,
    });
    const airSupportSpeedRange = {
        speed: {
            min: conf.motion.air_support.speed_min,
            max: conf.motion.air_support.speed_full,
        },
    };
    addMotionGroupDebugToggle(airSupportFolder, "motion_air_support", "Flight support debug vectors", HERO_AIR_SUPPORT_DEBUG_LEGEND);
    addSection(airSupportFolder, "Speed lift (active for can_fly)");
    airSupportFolder.addInput(conf.motion.air_support, "support_k", { label: "support_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    airSupportFolder.addInput(conf.motion.air_support, "hold_t", { label: "vertical_damping_t", min: 0.01, max: 4, step: 0.001 }).on("change", onChange);
    addSection(airSupportFolder, "Altitude hold legacy");
    airSupportFolder.addInput(conf.motion.air_support, "enable", { label: "altitude_hold" }).on("change", onChange);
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
    airSupportFolder.addInput(conf.motion.air_support, "grace_t", { label: "grace_t", min: 0, max: 6, step: 0.001 }).on("change", onChange);
    airSupportFolder.addInput(conf.motion.air_support, "decay_t", { label: "decay_t", min: 0.01, max: 6, step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: airSupportFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: HERO_MOTION_AIR_SUPPORT_MONITORS,
        items: HERO_MOTION_AIR_SUPPORT_INFO,
    });
    addReset(
        airSupportFolder,
        conf.motion.air_support as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().motion.air_support as unknown as Record<string, any>,
        "Reset Flight Support",
    );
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
    addReset(
        airSupportReleaseLegacyFolder,
        conf.motion.air_support as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig().motion.air_support;
            return {
                post_jump_settle_enable: defaults.post_jump_settle_enable,
                post_jump_settle_t: defaults.post_jump_settle_t,
                post_jump_settle_k: defaults.post_jump_settle_k,
                post_jump_settle_gap: defaults.post_jump_settle_gap,
            };
        },
        "Reset Legacy release",
    );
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
    addReset(
        airSupportDecayLegacyFolder,
        conf.motion.air_support as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig().motion.air_support;
            return {
                decay_curve_enable: defaults.decay_curve_enable,
                decay_curve: defaults.decay_curve,
                decay_curve_preset: defaults.decay_curve_preset,
            };
        },
        "Reset Legacy decay curve",
    );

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
    addReset(
        bodyFolder,
        conf.body as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().body as unknown as Record<string, any>,
        "Reset Body response legacy",
    );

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
    addReset(
        fieldFolder,
        conf.field as unknown as Record<string, any>,
        () => {
            const defaults = createHeroMotionDefaultConfig().field;
            return {
                controller: defaults.controller,
                gravity: defaults.gravity,
                field_h: defaults.field_h,
                field_curve_mode: defaults.field_curve_mode,
                field_curve: defaults.field_curve,
                field_curve_preset: defaults.field_curve_preset,
            };
        },
        "Reset Core field",
    );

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
        "Reset Near response legacy",
    );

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
    arcadeLayerFolder.addInput(conf.field.arcade.layer, "capture_layer", { label: "capture_layer" }).on("change", onChange);
    addSection(arcadeLayerFolder, "Hold response");
    arcadeLayerFolder.addInput(conf.field.arcade.layer, "hold_k", { label: "hold_k", min: 0, max: 4, step: 0.001 }).on("change", onChange);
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
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "follow_k", { label: "follow_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "follow_t", { label: "follow_t", min: 0.01, max: 3, step: 0.001 }).on("change", onChange);
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "follow_acc_max", { label: "follow_acc_max", min: 0, max: 30, step: 0.001 }).on("change", onChange);
    addSection(arcadeSurfaceFolder, "Slope");
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "slope_k", { label: "slope_k", min: 0, max: 4, step: 0.001 }).on("change", onChange);
    addSection(arcadeSurfaceFolder, "Boundary");
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "boundary_k", { label: "boundary_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "soft_depth", { label: "soft_depth", min: 0, max: 5, step: 0.001 }).on("change", onChange);
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "pass_through_k", { label: "pass_through", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    addSection(arcadeSurfaceFolder, "Flow damping");
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "flow_drag_k", { label: "flow_drag", min: 0, max: 5, step: 0.001 }).on("change", onChange);
    arcadeSurfaceFolder.addInput(conf.field.arcade.surface, "rest_speed", { label: "rest_speed", min: 0, max: 1, step: 0.001 }).on("change", onChange);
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
        () => createHeroMotionDefaultConfig().field.arcade.surface as unknown as Record<string, any>,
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
    jumpFolder.addInput(conf.jump, "jump_2_h", { label: "jump_2_h", min: 0, max: 10, step: 0.001 }).on("change", onChange);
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
        sourceAncestors: [motionFolder, flightCycleFolder, jumpFolder],
        sourceTooltip: "Open Jump / jump_up_t",
        restoreTooltip: "Synchronize duration with Jump / jump_up_t",
        onChange,
    });
    linkTweakpaneNumberReference({
        referenceBinding: takeoffHeightReferenceBinding,
        sourceBinding: jumpHeightBinding,
        sourceAncestors: [motionFolder, flightCycleFolder, jumpFolder],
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
        "Reset Start / Takeoff",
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
    airLiftFolder.addInput(conf.jump, "air_lift_enable", { label: "enable" }).on("change", onChange);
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
                jump_2_cd: defaults.jump_2_cd,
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

    addMotionGroupDebugToggle(fallFolder, "motion_dive", "Dive debug vectors", HERO_DIVE_DEBUG_LEGEND);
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
    addReset(
        fallFolder,
        conf.fall as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().fall as unknown as Record<string, any>,
        "Reset Dive",
    );
    const landingFolder = flightCycleFolder.addFolder({
        title: "Landing Assist",
        expanded: false,
    });
    landingFolder.addInput(conf.landing, "assist_h", { label: "assist_h", min: 0, max: 5, step: 0.01 }).on("change", onChange);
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
                assist_h: defaults.assist_h,
                down_acc: defaults.down_acc,
            };
        },
        "Reset Landing assist",
    );

    const automaticLandingFolder = flightCycleFolder.addFolder({
        title: "Automatic Landing",
        expanded: false,
    });
    addSection(automaticLandingFolder, "Completion thresholds");
    automaticLandingFolder.addInput(conf.animation, "idle_speed", {
        label: "idle_speed",
        min: 0,
        max: 6,
        step: 0.001,
    }).on("change", onChange);
    automaticLandingFolder.addInput(conf.animation, "land_height", {
        label: "land_h",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onChange);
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
                    land_height: defaults.animation.land_height,
                    auto_landing: defaults.animation.auto_landing,
                },
                landing: {
                    anti_bounce_t: defaults.landing.anti_bounce_t,
                },
            };
        },
        "Reset Automatic Landing",
    );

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
        legend: HERO_INTERACTION_DEBUG_LEGEND,
        onChange,
    });
    addReset(
        interactionFolder,
        conf.interaction as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().interaction as unknown as Record<string, any>,
        "Reset Interaction",
    );

    return {
        motionFolder,
        flightCycleFolder,
        startFolder,
        automaticLandingFolder,
        cameraControlFolder,
        cameraControlModeBinding,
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
    addReset(
        yzFolder,
        yzPose as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().animation.yz_pose as unknown as Record<string, any>,
        "Reset YZ damping",
    );

    const horizontalFolder = poseFolder.addFolder({
        title: "Horizontal",
        expanded: true,
    });
    horizontalFolder.addInput(horizontalPose, "enabled", {
        label: "enabled",
    }).on("change", onChange);
    addConfigEnableBinding({
        folder: horizontalFolder,
        model: horizontalPose as unknown as Record<string, any>,
        key: "enabled",
        onChange,
        tooltip: "Horizontal procedural pose",
    });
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
        monitors: HERO_POSE_HORIZONTAL_MONITORS,
        items: HERO_POSE_HORIZONTAL_INFO,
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
        "Reset Horizontal pose",
    );

    const reverseFolder = poseFolder.addFolder({
        title: "Reverse brake",
        expanded: false,
    });
    reverseFolder.addInput(reverseBrake, "enable", {
        label: "enable",
    }).on("change", onChange);
    addConfigEnableBinding({
        folder: reverseFolder,
        model: reverseBrake as unknown as Record<string, any>,
        key: "enable",
        onChange,
        tooltip: "Reverse brake pose",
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
        "Reset Reverse brake",
    );

    const verticalFolder = poseFolder.addFolder({
        title: "Vertical",
        expanded: true,
    });
    verticalFolder.addInput(verticalPose, "enabled", {
        label: "enabled",
    }).on("change", onChange);
    addConfigEnableBinding({
        folder: verticalFolder,
        model: verticalPose as unknown as Record<string, any>,
        key: "enabled",
        onChange,
        tooltip: "Vertical procedural pose",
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
    addReset(
        verticalFolder,
        verticalPose as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().animation.vertical_pose as unknown as Record<string, any>,
        "Reset Vertical pose",
    );

    addReset(
        poseFolder,
        conf.animation as unknown as Record<string, any>,
        () => createHeroMotionDefaultConfig().animation as unknown as Record<string, any>,
        "Reset Procedural pose",
    );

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
