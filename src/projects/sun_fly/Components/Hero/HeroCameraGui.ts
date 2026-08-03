import { FolderApi } from "tweakpane";

import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    addCustomBezierControl,
    addLabeledSectionBlade,
    CustomBezierControl,
    registerTweakpaneEditableGizmo,
    type DebugLegendItem,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { registerTweakpaneSerializableValue } from "@soulmine/tp-menu/tweakpane/TweakpaneFolderClipboard";
import {
    createHeroCameraConfigDefaults,
    type HeroCameraActorExclusionConfig,
    type HeroCameraDebugChannelId,
    HeroCameraConfig,
} from "./HeroCameraConfig";
import {
    HERO_CAMERA_ACTOR_EXCLUSION_INFO,
    HERO_CAMERA_ACTOR_BONE_VOLUME_INFO,
    HERO_CAMERA_DEBUG_ACTOR_EXCLUSION_LEGEND,
    HERO_CAMERA_DEBUG_COLLISION_LEGEND,
    HERO_CAMERA_DEBUG_FOCUS_SPRING_LEGEND,
    HERO_CAMERA_DEBUG_FOCUS_LEGEND,
    HERO_CAMERA_DEBUG_OPERATOR_SPRING_LEGEND,
    HERO_CAMERA_DEBUG_RIDER_LEGEND,
    HERO_CAMERA_DEBUG_ROOT_LEGEND,
    HERO_CAMERA_DEBUG_SPRING_ARM_LEGEND,
    HERO_CAMERA_DEBUG_SOCKET_LEGEND,
    HERO_CAMERA_COLLISION_INFO,
    HERO_CAMERA_FOCUS_GRIP_INFO,
    HERO_CAMERA_FOCUS_MONITORS,
    HERO_CAMERA_FOCUS_POSITION_INFO,
    HERO_CAMERA_FOCUS_RAIL_INFO,
    HERO_CAMERA_FOCUS_REACTION_INFO,
    HERO_CAMERA_FOCUS_SAFETY_INFO,
    HERO_CAMERA_FOLLOW_INFO,
    HERO_CAMERA_FOCUS_SPRING_MONITORS,
    HERO_CAMERA_JUMP_INFO,
    HERO_CAMERA_JUMP_SIGNAL_INFO,
    HERO_CAMERA_JUMP_SIGNAL_MONITORS,
    HERO_CAMERA_LEGACY_INFO,
    HERO_CAMERA_LAB_INFO,
    HERO_CAMERA_OPERATOR_SPRING_MONITORS,
    HERO_CAMERA_ORBIT_INPUT_INFO,
    HERO_CAMERA_AIM_INFO,
    HERO_CAMERA_RIDER_ANCHOR_INFO,
    HERO_CAMERA_RIG_DIVE_INFO,
    HERO_CAMERA_RIG_LIFT_INFO,
    HERO_CAMERA_RIG_RIDE_INFO,
    HERO_CAMERA_ROOT_INFO,
    HERO_CAMERA_SOCKET_INFO,
    HERO_CAMERA_SPRING_RIG_INFO,
    HERO_CAMERA_ZOOM_INPUT_INFO,
} from "./HeroCameraGuiMeta";
import { HERO_CAMERA_DEBUG_COLORS } from "./HeroCameraDebugColors";
import type { HeroCameraBonePicker } from "./HeroCameraBonePicker";
import type { HeroCameraActorEditorMode } from "./HeroCameraActorExclusion";
import { HERO_CAMERA_EDITABLE_TRANSFORMS } from "./HeroCameraEditableTransforms";

const COLORS = HERO_CAMERA_DEBUG_COLORS;

// Tweakpane-wiring камеры героя. Runtime-класс HeroCamera передаёт сюда
// config, monitor-модели и колбэки; обратно получает handles папок и
// bezier-контролы, которые нужно синкать в refresh().
//
// Структура групп (arcade rider camera):
// Рабочий путь: Socket / Spring Arm / Input / Spring Rig / Camera Lab /
// Collision. Rider/Focus/Motion/Legacy остаются скрытым rollback-путём.

export type HeroCameraGuiHandles = {
    cameraFolder: FolderApi;
    previewBinding: { element: HTMLElement };
    worldDebugTarget: { element: HTMLElement };
    followFolder: FolderApi;
    collisionFolder: FolderApi;
    riderSoftCurveControl: CustomBezierControl;
    focusVerticalCurveControl: CustomBezierControl;
    jumpReturnCurveControl: CustomBezierControl;
    syncRadiusRange: () => void;
    syncLegacyVisibility: () => void;
    syncBonePicker: () => void;
    syncSocketOffset: () => void;
    syncActorExclusion: () => void;
    syncWorldDebug: () => void;
};

export function initHeroCameraGui({
    rootFolder,
    conf,
    confConst,
    zoomInputDebug,
    orbitInputDebug,
    springRigDebug,
    focusDebug,
    jumpCameraDebug,
    jumpSignalDebug,
    surfaceCollisionAvailability,
    actorExclusionDefaults,
    actorExclusionRuntime,
    actorExclusionEditor,
    socketEditor,
    bonePicker,
    onCameraChange,
    onActorEditorModeChange,
    onActorBoneFollowChange,
    onSocketEditorActiveChange,
    onCameraFold,
}: {
    rootFolder: FolderApi;
    conf: HeroCameraConfig;
    confConst: {
        pitchMin: number;
        pitchMax: number;
        radiusMin: number;
        radiusMax: number;
    };
    zoomInputDebug: Record<string, number>;
    orbitInputDebug: Record<string, number>;
    springRigDebug: Record<string, number>;
    focusDebug: Record<string, number>;
    jumpCameraDebug: Record<string, number>;
    jumpSignalDebug: Record<string, number>;
    surfaceCollisionAvailability: Record<string, boolean | string | null>;
    actorExclusionDefaults: HeroCameraActorExclusionConfig;
    actorExclusionRuntime: {
        source: "ROOT" | "BONES";
        reason: string;
    };
    actorExclusionEditor: {
        mode: HeroCameraActorEditorMode;
    };
    socketEditor: {
        active: boolean;
    };
    bonePicker: HeroCameraBonePicker | null;
    onCameraChange: () => void;
    onActorEditorModeChange: (mode: HeroCameraActorEditorMode) => void;
    onActorBoneFollowChange: (enabled: boolean) => void;
    onSocketEditorActiveChange: (active: boolean) => void;
    onCameraFold: () => void;
}): HeroCameraGuiHandles {
    let syncLegacyVisibility = () => {};
    const bindDebugLegend = (legend: readonly DebugLegendItem[]) => legend.map((item) => {
        const id = item.id as HeroCameraDebugChannelId;
        return {
            ...item,
            channel: {
                isEnabled: () => conf.debug.channels[id] !== false,
                setEnabled: (enabled: boolean) => {
                    if (conf.debug.channels[id] === enabled) return;
                    conf.debug.channels[id] = enabled;
                    onCameraChange();
                },
            },
        } as DebugLegendItem;
    });
    const cameraFolder = rootFolder.addFolder({
        title: "Camera",
        expanded: false
    }).on("fold", () => {
        onCameraFold();
    });
    const cameraEnabledBinding = cameraFolder.addInput(conf, "enable").on("change", onCameraChange);
    addConfigEnableToggle({
        folder: cameraFolder,
        getEnabled: () => conf.enable === true,
        setEnabled: (enabled) => {
            conf.enable = enabled;
            onCameraChange();
        },
        tooltip: "Включает игровую камеру героя и её runtime-обновление",
        sourceBinding: cameraEnabledBinding,
    });

    const previewBinding = cameraFolder.addInput(conf.debug, "preview", { label: "debug_preview" }).on("change", onCameraChange);
    addConfigDescriptionList({
        folder: cameraFolder,
        expanded: false,
        items: HERO_CAMERA_ROOT_INFO,
    });
    const worldDebugControl = addConfigDebugToggle({
        folder: cameraFolder,
        model: conf.debug as unknown as Record<string, any>,
        key: "camera",
        title: "D",
        tooltip: "Camera debug preview",
        legend: bindDebugLegend(HERO_CAMERA_DEBUG_ROOT_LEGEND),
        onChange: onCameraChange,
    });

    // ── Socket: точка крепления подвеса на модели ────────────────────────
    const socketFolder = cameraFolder.addFolder({
        title: "Socket",
        expanded: false,
    });
    // Bone picker is intentionally not a list input, but its persistent value
    // must still participate in Folder JSON copy/paste alongside focus_offset.
    registerTweakpaneSerializableValue(
        socketFolder,
        conf as unknown as Record<string, any>,
        "socket_bone",
    );
    const socketOffsetBinding = socketFolder.addInput(conf, "focus_offset", {
        label: "focus_offset",
        step: 0.01,
    }).on("change", onCameraChange);
    const socketGizmo = registerTweakpaneEditableGizmo({
        input: socketOffsetBinding,
        metadata: HERO_CAMERA_EDITABLE_TRANSFORMS.socket,
        isActive: () => socketEditor.active && actorExclusionEditor.mode === "OFF",
        isAvailable: () => conf.debug.socket === true,
        setActive: onSocketEditorActiveChange,
    });
    addConfigDebugToggle({
        folder: socketFolder,
        model: conf.debug as unknown as Record<string, any>,
        key: "socket",
        title: "D",
        tooltip: "Показать и редактировать camera socket в сцене",
        legend: HERO_CAMERA_DEBUG_SOCKET_LEGEND,
        onChange: onCameraChange,
    });
    addConfigResetButton({
        folder: socketFolder,
        target: conf as unknown as Record<string, any>,
        getDefaults: () => {
            const defaults = createHeroCameraConfigDefaults();
            return {
                socket_bone: defaults.socket_bone,
                focus_offset: defaults.focus_offset,
            };
        },
        tooltip: "Сбросить Camera Socket к Object origin без offset",
        onReset: () => {
            onCameraChange();
            syncBonePicker();
        },
    });
    addLabeledSectionBlade({
        folder: socketFolder,
        title: "Bone socket",
        accent: COLORS.springRig.focusTarget,
    });
    const bonePickerRuntime = { selected_bone: "Object origin" };
    const selectedBoneMonitor = socketFolder.addMonitor(bonePickerRuntime, "selected_bone", {
        label: "selected_bone",
        interval: 1000,
    });
    const mainBonesButton = socketFolder.addButton({ title: "Main bones" }).on("click", () => {
        bonePicker?.toggle("MAIN");
    });
    const mainBonesTooltip = "Показать поверх персонажа основные кости; повторный клик закрывает picker";
    mainBonesButton.element.title = mainBonesTooltip;
    const allBonesButton = socketFolder.addButton({ title: "All bones" }).on("click", () => {
        bonePicker?.toggle("ALL");
    });
    const allBonesTooltip = "Показать поверх персонажа все кости; режим существует только пока picker открыт";
    allBonesButton.element.title = allBonesTooltip;
    const animationPauseButton = socketFolder.addButton({ title: "Pause animation" }).on("click", () => {
        bonePicker?.toggleAnimationPause();
    });
    animationPauseButton.element.title = "Остановить только skeletal-анимацию персонажа, чтобы выбрать движущуюся кость";
    const objectOriginButton = socketFolder.addButton({ title: "Object origin" }).on("click", () => {
        bonePicker?.useObjectOrigin();
    });
    objectOriginButton.element.title = "Вернуть стабильный socket к логическому origin героя";
    const syncBonePicker = () => {
        const snapshot = bonePicker?.snapshot ?? null;
        bonePickerRuntime.selected_bone = conf.socket_bone
            ? bonePicker?.getBoneLabel(conf.socket_bone) ?? `${conf.socket_bone} · missing`
            : "Object origin";
        try {
            (selectedBoneMonitor as any)?.refresh?.();
        } catch (_) {
            // noop
        }

        const available = snapshot?.available === true;
        mainBonesButton.disabled = !available;
        allBonesButton.disabled = !available;
        animationPauseButton.disabled = !available || snapshot?.active !== true;
        objectOriginButton.disabled = !bonePicker || conf.socket_bone.length === 0;
        mainBonesButton.title = snapshot?.active
            && snapshot.target === "SOCKET"
            && snapshot.scope === "MAIN"
            ? `● Main bones (${snapshot.mainCount})`
            : `Main bones (${snapshot?.mainCount ?? 0})`;
        allBonesButton.title = snapshot?.active
            && snapshot.target === "SOCKET"
            && snapshot.scope === "ALL"
            ? `● All bones (${snapshot.allCount})`
            : `All bones (${snapshot?.allCount ?? 0})`;
        animationPauseButton.title = snapshot?.animationPaused
            ? "▶ Resume animation"
            : "⏸ Pause animation";
        animationPauseButton.element.setAttribute(
            "aria-pressed",
            snapshot?.animationPaused ? "true" : "false",
        );
        if (!available) {
            const reason = snapshot?.reason ?? "Bone picker доступен после загрузки скелетной модели";
            mainBonesButton.element.title = reason;
            allBonesButton.element.title = reason;
        } else {
            mainBonesButton.element.title = mainBonesTooltip;
            allBonesButton.element.title = allBonesTooltip;
        }
    };
    syncBonePicker();
    addConfigDescriptionList({
        folder: socketFolder,
        expanded: false,
        items: HERO_CAMERA_SOCKET_INFO,
    });

    // ── Spring Arm: длина/углы штанги + camera lag ───────────────────────
    // Этот фолдер возвращается как followFolder: его refresh'ит wheel/pinch
    // zoom (onZoomRadiusApplied), radius-инпут обязан быть внутри.
    const springArmFolder = cameraFolder.addFolder({
        title: "Spring Arm",
        expanded: false,
    });
    springArmFolder.addInput(conf, "radius", {
        min: confConst.radiusMin,
        max: confConst.radiusMax,
        step: 0.01
    }).on("change", onCameraChange);
    const radiusRangeModel = {
        limits: {
            min: conf.radius_min,
            max: conf.radius_max,
        },
    };
    const radiusRangeInput = springArmFolder.addInput(radiusRangeModel, "limits", {
        label: "radius_limits",
        min: confConst.radiusMin,
        max: confConst.radiusMax,
        step: 0.001,
    }).on("change", (ev) => {
        conf.radius_min = Math.min(ev.value.min, ev.value.max);
        conf.radius_max = Math.max(ev.value.min, ev.value.max);
        conf.radius = Math.min(conf.radius_max, Math.max(conf.radius_min, conf.radius));
        onCameraChange();
    });
    springArmFolder.addInput(conf.param, "yaw", {
        min: -Math.PI * 2,
        max: Math.PI * 2,
        step: 0.001
    }).on("change", onCameraChange);
    springArmFolder.addInput(conf.param, "pitch", {
        min: confConst.pitchMin,
        max: confConst.pitchMax,
        step: 0.001
    }).on("change", onCameraChange);
    addConfigDescriptionList({
        folder: springArmFolder,
        expanded: false,
        items: HERO_CAMERA_FOLLOW_INFO,
    });
    addConfigDebugToggle({
        folder: springArmFolder,
        model: conf.debug as unknown as Record<string, any>,
        key: "follow",
        title: "D",
        tooltip: "Spring arm / follow debug",
        legend: bindDebugLegend(HERO_CAMERA_DEBUG_SPRING_ARM_LEGEND),
        onChange: onCameraChange,
    });

    // ── Input: ручной ввод (zoom/orbit) ──────────────────────────────────
    const inputFolder = cameraFolder.addFolder({
        title: "Input",
        expanded: false,
    });
    const zoomInputFolder = inputFolder.addFolder({
        title: "Zoom input",
        expanded: false,
    });
    zoomInputFolder.addInput(conf, "zoom_t", {
        label: "zoom_t",
        min: 0,
        max: 2,
        step: 0.001
    }).on("change", onCameraChange);
    zoomInputFolder.addInput(conf.zoom_input, "sensitivity", {
        label: "sensitivity",
        min: 0,
        max: 0.5,
        step: 0.001,
    }).on("change", onCameraChange);
    zoomInputFolder.addInput(conf.zoom_input, "pinch_k", {
        label: "pinch_k",
        min: 0,
        max: 12,
        step: 0.001,
    }).on("change", onCameraChange);
    addConfigDescriptionList({
        folder: zoomInputFolder,
        expanded: false,
        model: zoomInputDebug,
        monitors: [
            { key: "radius_target", label: "target", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "radius_anchor", label: "anchor", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "wheel_step", label: "wheel", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "pinch_step", label: "pinch", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "touch_device", label: "touch", format: (v: number) => Number(v || 0).toFixed(0) },
        ],
        items: HERO_CAMERA_ZOOM_INPUT_INFO,
    });
    const orbitInputFolder = inputFolder.addFolder({
        title: "Orbit input",
        expanded: false,
    });
    const orbitInputEnabledBinding = orbitInputFolder.addInput(conf.orbit_input, "enable", { label: "enable" }).on("change", onCameraChange);
    addConfigEnableToggle({
        folder: orbitInputFolder,
        getEnabled: () => conf.orbit_input.enable === true,
        setEnabled: (enabled) => {
            conf.orbit_input.enable = enabled;
            onCameraChange();
        },
        tooltip: "Включает сглаженную обработку orbit-input камеры",
        sourceBinding: orbitInputEnabledBinding,
    });
    orbitInputFolder.addInput(conf.orbit_input, "mode", {
        label: "mode",
        options: {
            ALWAYS: "ALWAYS",
            TOUCH_ONLY: "TOUCH_ONLY",
            DESKTOP_ONLY: "DESKTOP_ONLY",
        },
    }).on("change", onCameraChange);
    orbitInputFolder.addInput(conf.orbit_input, "yaw_t", {
        label: "yaw_t",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    orbitInputFolder.addInput(conf.orbit_input, "pitch_t", {
        label: "pitch_t",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    orbitInputFolder.addInput(conf.orbit_input, "yaw_max_speed", {
        label: "yaw_max_v",
        min: 0,
        max: 30,
        step: 0.01,
    }).on("change", onCameraChange);
    orbitInputFolder.addInput(conf.orbit_input, "pitch_max_speed", {
        label: "pitch_max_v",
        min: 0,
        max: 30,
        step: 0.01,
    }).on("change", onCameraChange);
    addConfigDescriptionList({
        folder: orbitInputFolder,
        expanded: false,
        model: orbitInputDebug,
        monitors: [
            { key: "yaw_target", label: "yaw_target", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "yaw_anchor", label: "yaw_anchor", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "yaw_error", label: "yaw_error", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "pitch_target", label: "pitch_target", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "pitch_anchor", label: "pitch_anchor", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "pitch_error", label: "pitch_error", format: (v: number) => Number(v || 0).toFixed(3) },
        ],
        items: HERO_CAMERA_ORBIT_INPUT_INFO,
    });

    // ── Spring Rig: независимые bounded springs Focus / Operator ─────────
    const springRigFolder = cameraFolder.addFolder({
        title: "Spring Rig",
        expanded: true,
    });
    const onSpringRigEnableChange = () => {
        syncLegacyVisibility();
        onCameraChange();
    };
    const springRigEnabledBinding = springRigFolder.addInput(conf.spring_rig, "enable", { label: "enable" }).on("change", onSpringRigEnableChange);
    addConfigEnableToggle({
        folder: springRigFolder,
        getEnabled: () => conf.spring_rig.enable === true,
        setEnabled: (enabled) => {
            conf.spring_rig.enable = enabled;
            onSpringRigEnableChange();
        },
        tooltip: "Включает bounded springs фокуса и позиции оператора",
        sourceBinding: springRigEnabledBinding,
    });
    addConfigDescriptionList({
        folder: springRigFolder,
        expanded: false,
        items: HERO_CAMERA_SPRING_RIG_INFO,
    });

    const focusSpringFolder = springRigFolder.addFolder({
        title: "Focus Spring",
        expanded: true,
    });
    focusSpringFolder.addInput(conf.spring_rig.focus, "radius", {
        label: "max_lag",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    focusSpringFolder.addInput(conf.spring_rig.focus, "smooth_t", {
        label: "smooth_t",
        min: 0,
        max: 1.5,
        step: 0.001,
    }).on("change", onCameraChange);
    addConfigResetButton({
        folder: focusSpringFolder,
        target: conf.spring_rig.focus as unknown as Record<string, any>,
        getDefaults: () => createHeroCameraConfigDefaults().spring_rig.focus as unknown as Record<string, any>,
        tooltip: "Reset Focus Spring",
        onReset: onCameraChange,
    });
    addConfigDescriptionList({
        folder: focusSpringFolder,
        expanded: false,
        items: [],
        model: springRigDebug,
        monitors: HERO_CAMERA_FOCUS_SPRING_MONITORS,
        lazyMonitors: true,
    });
    addConfigDebugToggle({
        folder: focusSpringFolder,
        model: conf.spring_rig.focus as unknown as Record<string, any>,
        key: "debug",
        title: "D",
        tooltip: "Focus Spring target, point, lag and max-lag sphere",
        legend: bindDebugLegend(HERO_CAMERA_DEBUG_FOCUS_SPRING_LEGEND),
        onChange: onCameraChange,
    });

    const operatorSpringFolder = springRigFolder.addFolder({
        title: "Operator Spring",
        expanded: true,
    });
    operatorSpringFolder.addInput(conf.spring_rig.operator, "radius", {
        label: "max_lag",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    operatorSpringFolder.addInput(conf.spring_rig.operator, "smooth_t", {
        label: "smooth_t",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    addConfigResetButton({
        folder: operatorSpringFolder,
        target: conf.spring_rig.operator as unknown as Record<string, any>,
        getDefaults: () => createHeroCameraConfigDefaults().spring_rig.operator as unknown as Record<string, any>,
        tooltip: "Reset Operator Spring",
        onReset: onCameraChange,
    });
    addConfigDescriptionList({
        folder: operatorSpringFolder,
        expanded: false,
        items: [],
        model: springRigDebug,
        monitors: HERO_CAMERA_OPERATOR_SPRING_MONITORS,
        lazyMonitors: true,
    });
    addConfigDebugToggle({
        folder: operatorSpringFolder,
        model: conf.spring_rig.operator as unknown as Record<string, any>,
        key: "debug",
        title: "D",
        tooltip: "Operator Spring target, point, lag and max-lag sphere",
        legend: bindDebugLegend(HERO_CAMERA_DEBUG_OPERATOR_SPRING_LEGEND),
        onChange: onCameraChange,
    });

    const cameraLabFolder = springRigFolder.addFolder({
        title: "Camera Lab",
        expanded: true,
    });
    const cameraLabEnabledBinding = cameraLabFolder.addInput(conf.camera_lab, "enable", { label: "enable" }).on("change", onCameraChange);
    addConfigEnableToggle({
        folder: cameraLabFolder,
        getEnabled: () => conf.camera_lab.enable === true,
        setEnabled: (enabled) => {
            conf.camera_lab.enable = enabled;
            onCameraChange();
        },
        tooltip: "Включает экспериментальную композицию Camera Lab",
        sourceBinding: cameraLabEnabledBinding,
    });
    addLabeledSectionBlade({
        folder: cameraLabFolder,
        title: "Base",
        accent: COLORS.springRig.focusPoint,
        tooltip: "Ручной input и две базовые пружины",
    });
    cameraLabFolder.addInput(conf.camera_lab, "input_smoothing", { label: "input" }).on("change", onCameraChange);
    cameraLabFolder.addInput(conf.camera_lab, "focus_spring", { label: "focus" }).on("change", onCameraChange);
    cameraLabFolder.addInput(conf.camera_lab, "operator_spring", { label: "operator" }).on("change", onCameraChange);
    addLabeledSectionBlade({
        folder: cameraLabFolder,
        title: "Effects / Safety",
        accent: COLORS.collision.groundClamp,
        tooltip: "Добавочные реакции включаются по одной после Base",
    });
    cameraLabFolder.addInput(conf.camera_lab, "controlled_motion", { label: "controlled" }).on("change", onCameraChange);
    cameraLabFolder.addInput(conf.camera_lab, "external_motion", { label: "external" }).on("change", onCameraChange);
    cameraLabFolder.addInput(conf.camera_lab, "collision", { label: "collision" }).on("change", onCameraChange);
    addConfigResetButton({
        folder: cameraLabFolder,
        target: conf.camera_lab as unknown as Record<string, any>,
        getDefaults: () => createHeroCameraConfigDefaults().camera_lab as unknown as Record<string, any>,
        tooltip: "Reset Camera Lab",
        onReset: onCameraChange,
    });
    addConfigDescriptionList({
        folder: cameraLabFolder,
        expanded: false,
        items: HERO_CAMERA_LAB_INFO,
    });

    // ── Rider Composition: Dead / Soft / Hard zones ──────────────────────
    const riderFolder = cameraFolder.addFolder({
        title: "Rider Composition",
        expanded: false,
    });
    const riderEnabledBinding = riderFolder.addInput(conf.rider_anchor, "enable", { label: "enable" }).on("change", onCameraChange);
    addConfigEnableToggle({
        folder: riderFolder,
        getEnabled: () => conf.rider_anchor.enable === true,
        setEnabled: (enabled) => {
            conf.rider_anchor.enable = enabled;
            onCameraChange();
        },
        tooltip: "Включает rider-композицию с Dead, Soft и Hard Zone",
        sourceBinding: riderEnabledBinding,
    });
    addLabeledSectionBlade({
        folder: riderFolder,
        title: "Dead Zone",
        accent: COLORS.rider.rest,
        tooltip: "Внутренняя зона композиции без движения camera anchor",
    });
    riderFolder.addInput(conf.rider_anchor, "forward", {
        label: "forward",
        min: 0,
        max: 0.5,
        step: 0.001,
    }).on("change", onCameraChange);
    riderFolder.addInput(conf.rider_anchor, "back", {
        label: "back",
        min: 0,
        max: 0.5,
        step: 0.001,
    }).on("change", onCameraChange);
    riderFolder.addInput(conf.rider_anchor, "side", {
        label: "side",
        min: 0,
        max: 0.5,
        step: 0.001,
    }).on("change", onCameraChange);
    riderFolder.addInput(conf.rider_anchor, "up", {
        label: "up",
        min: 0,
        max: 0.5,
        step: 0.001,
    }).on("change", onCameraChange);
    riderFolder.addInput(conf.rider_anchor, "down", {
        label: "down",
        min: 0,
        max: 0.5,
        step: 0.001,
    }).on("change", onCameraChange);
    addLabeledSectionBlade({
        folder: riderFolder,
        title: "Soft / Hard Zone",
        accent: COLORS.rider.hard,
        tooltip: "Вязкий follow и внешняя граница композиции",
    });
    riderFolder.addInput(conf.rider_anchor, "hard_scale", {
        label: "hard_scale",
        min: 1.01,
        max: 6,
        step: 0.01,
    }).on("change", onCameraChange);
    const riderSoftCurveControl = addCustomBezierControl({
        folder: riderFolder,
        model: conf.rider_anchor as unknown as Record<string, any>,
        curveKey: "soft_curve",
        presetKey: "soft_curve_preset",
        labelPreset: "soft_curve",
        labelCurve: "soft_curve4",
        onChange: onCameraChange,
    });

    addLabeledSectionBlade({
        folder: riderFolder,
        title: "Response",
        accent: COLORS.rider.external,
        tooltip: "Раздельная вязкость управляемого и внешнего движения",
    });
    riderFolder.addInput(conf.rider_anchor, "controlled_follow_t", {
        label: "controlled_t",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    riderFolder.addInput(conf.rider_anchor, "external_follow_t", {
        label: "external_t",
        min: 0,
        max: 3,
        step: 0.001,
    }).on("change", onCameraChange);
    riderFolder.addInput(conf.rider_anchor, "max_step", {
        label: "max_step",
        min: 0,
        max: 12,
        step: 0.01,
    }).on("change", onCameraChange);
    addLabeledSectionBlade({
        folder: riderFolder,
        title: "Body Follower",
        accent: COLORS.rider.external,
        tooltip: "Позиционный damping камеры за anchor + предел отставания",
    });
    riderFolder.addInput(conf.rider_anchor, "damping_t", {
        label: "damping_t",
        min: 0,
        max: 0.5,
        step: 0.001,
    }).on("change", onCameraChange);
    riderFolder.addInput(conf.rider_anchor, "max_lag", {
        label: "max_lag",
        min: 0,
        max: 2,
        step: 0.01,
    }).on("change", onCameraChange);
    addConfigDescriptionList({
        folder: riderFolder,
        expanded: false,
        model: focusDebug,
        monitors: [
            { key: "rider_mode", label: "mode", format: (v: number) => Number(v || 0).toFixed(0) },
            { key: "rider_inside", label: "inside", format: (v: number) => Number(v || 0).toFixed(0) },
            { key: "rider_gap_forward", label: "gap_forward", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "rider_gap_side", label: "gap_side", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "rider_gap_y", label: "gap_y", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "rider_gap_norm", label: "gap_norm", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "rider_soft_k", label: "soft_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "rider_hard_k", label: "hard", format: (v: number) => Number(v || 0).toFixed(0) },
            { key: "rider_hard_correction", label: "hard_over", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "rider_controlled_k", label: "controlled_k", format: (v: number) => Number(v || 0).toFixed(3) },
        ],
        items: HERO_CAMERA_RIDER_ANCHOR_INFO,
    });
    addConfigDebugToggle({
        folder: riderFolder,
        model: conf.rider_anchor as unknown as Record<string, any>,
        key: "debug",
        title: "D",
        tooltip: "Rider frame world debug (oriented volume, gap, bird axes)",
        legend: bindDebugLegend(HERO_CAMERA_DEBUG_RIDER_LEGEND),
        onChange: onCameraChange,
    });

    // ── Aim Composer: независимая точка взгляда ──────────────────────────
    const aimFolder = cameraFolder.addFolder({
        title: "Aim",
        expanded: false,
    });
    aimFolder.addInput(conf.aim, "damping_t", {
        label: "damping_t",
        min: 0,
        max: 0.5,
        step: 0.001,
    }).on("change", onCameraChange);
    aimFolder.addInput(conf.aim, "damping_y_t", {
        label: "damping_y_t",
        min: 0,
        max: 0.8,
        step: 0.001,
    }).on("change", onCameraChange);
    aimFolder.addInput(conf.aim, "anticipation_k", {
        label: "anticipation_k",
        min: 0,
        max: 0.5,
        step: 0.001,
    }).on("change", onCameraChange);
    aimFolder.addInput(conf.aim, "anticipation_max", {
        label: "anticipation_max",
        min: 0,
        max: 0.5,
        step: 0.001,
    }).on("change", onCameraChange);
    addConfigDescriptionList({
        folder: aimFolder,
        expanded: false,
        model: focusDebug,
        monitors: [
            { key: "aim_lag", label: "aim_lag", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "intent_applied_k", label: "intent_applied", format: (v: number) => Number(v || 0).toFixed(2) },
            { key: "surface_constrained", label: "surf_constr", format: (v: number) => Number(v || 0).toFixed(0) },
            { key: "resolved_vy", label: "resolved_vy", format: (v: number) => Number(v || 0).toFixed(3) },
        ],
        items: HERO_CAMERA_AIM_INFO,
    });

    // ── Focus Rail: mode-машина + общий вертикальный сигнал ─────────────
    const focusFolder = cameraFolder.addFolder({
        title: "Focus Rail",
        expanded: false,
    });
    const focusEnabledBinding = focusFolder.addInput(conf.focus, "enable", { label: "enable" }).on("change", onCameraChange);
    addConfigEnableToggle({
        folder: focusFolder,
        getEnabled: () => conf.focus.enable === true,
        setEnabled: (enabled) => {
            conf.focus.enable = enabled;
            onCameraChange();
        },
        tooltip: "Включает сглаженный Focus Rail камеры",
        sourceBinding: focusEnabledBinding,
    });
    addConfigResetButton({
        folder: focusFolder,
        target: conf.focus as unknown as Record<string, any>,
        getDefaults: () => createHeroCameraConfigDefaults().focus as unknown as Record<string, any>,
        tooltip: "Reset Focus to defaults",
        onReset: () => {
            onCameraChange();
        },
    });
    focusFolder.addInput(conf.focus, "xz_t", {
        label: "xz_t",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    focusFolder.addInput(conf.focus, "ground_h", {
        label: "ground_h",
        min: 0.001,
        max: 3,
        step: 0.001,
    }).on("change", onCameraChange);
    focusFolder.addInput(conf.focus, "vertical_deadzone", {
        label: "vertical_deadzone",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    focusFolder.addInput(conf.focus, "vertical_full_v", {
        label: "vertical_full_v",
        min: 0.001,
        max: 8,
        step: 0.001,
    }).on("change", onCameraChange);
    focusFolder.addInput(conf.focus, "vertical_signal_t", {
        label: "vertical_signal_t",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    addConfigDescriptionList({
        folder: focusFolder,
        expanded: false,
        items: HERO_CAMERA_FOCUS_RAIL_INFO,
        model: focusDebug,
        monitors: HERO_CAMERA_FOCUS_MONITORS,
    });
    addConfigDebugToggle({
        folder: focusFolder,
        model: conf.debug as unknown as Record<string, any>,
        key: "focus",
        title: "D",
        tooltip: "Focus rail debug",
        legend: bindDebugLegend(HERO_CAMERA_DEBUG_FOCUS_LEGEND),
        onChange: onCameraChange,
    });

    // ── Motion Rig: Lift / Dive / Ride / Advanced Signal ─────────────────
    const rigFolder = cameraFolder.addFolder({
        title: "Motion Rig",
        expanded: false,
    });
    const motionRigEnabledBinding = rigFolder.addInput(conf.vertical_rig, "enable", { label: "enable" }).on("change", onCameraChange);
    addConfigEnableToggle({
        folder: rigFolder,
        getEnabled: () => conf.vertical_rig.enable === true,
        setEnabled: (enabled) => {
            conf.vertical_rig.enable = enabled;
            onCameraChange();
        },
        tooltip: "Включает реакцию камеры на подъём, падение и ride-движение",
        sourceBinding: motionRigEnabledBinding,
    });
    rigFolder.addInput(conf.vertical_rig, "strength", {
        label: "strength",
        min: 0,
        max: 2,
        step: 0.01,
    }).on("change", onCameraChange);
    rigFolder.addInput(conf.vertical_rig, "return_t", {
        label: "return_t",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    const jumpReturnCurveControl = addCustomBezierControl({
        folder: rigFolder,
        model: conf.vertical_rig as unknown as Record<string, any>,
        curveKey: "return_curve",
        presetKey: "return_curve_preset",
        labelPreset: "return_curve",
        labelCurve: "return_curve4",
        onChange: onCameraChange,
    });
    rigFolder.addInput(conf.vertical_rig, "return_hold_t", {
        label: "return_hold_t",
        min: 0,
        max: 0.5,
        step: 0.001,
    }).on("change", onCameraChange);

    const rigLiftFolder = rigFolder.addFolder({
        title: "Lift",
        expanded: true,
    });
    rigLiftFolder.addInput(conf.vertical_rig, "lift_k", {
        label: "lift_k",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    rigLiftFolder.addInput(conf.vertical_rig, "lift_lag_t", {
        label: "lag_t",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    rigLiftFolder.addInput(conf.vertical_rig, "lift_y_max", {
        label: "y_max",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    rigLiftFolder.addInput(conf.vertical_rig, "lift_in_t", {
        label: "in_t",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    addConfigDescriptionList({
        folder: rigLiftFolder,
        expanded: false,
        items: HERO_CAMERA_RIG_LIFT_INFO,
    });

    const rigDiveFolder = rigFolder.addFolder({
        title: "Dive",
        expanded: true,
    });
    rigDiveFolder.addInput(conf.vertical_rig, "dive_k", {
        label: "dive_k",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    rigDiveFolder.addInput(conf.vertical_rig, "dive_lag_t", {
        label: "lag_t",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    rigDiveFolder.addInput(conf.vertical_rig, "dive_y_max", {
        label: "y_max",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    rigDiveFolder.addInput(conf.vertical_rig, "dive_in_t", {
        label: "in_t",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    addConfigDescriptionList({
        folder: rigDiveFolder,
        expanded: false,
        items: HERO_CAMERA_RIG_DIVE_INFO,
    });

    const rigSignalFolder = rigFolder.addFolder({
        title: "Advanced Signal",
        expanded: false,
    });
    rigSignalFolder.addInput(conf.vertical_rig, "signal_enable", {
        label: "enable",
    }).on("change", onCameraChange);
    rigSignalFolder.addInput(conf.vertical_rig, "signal_t", {
        label: "signal_t",
        min: 0.001,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    addConfigDescriptionList({
        folder: rigSignalFolder,
        expanded: false,
        model: jumpSignalDebug,
        monitors: HERO_CAMERA_JUMP_SIGNAL_MONITORS,
        items: HERO_CAMERA_JUMP_SIGNAL_INFO,
    });

    addConfigDescriptionList({
        folder: rigFolder,
        expanded: false,
        model: jumpCameraDebug,
        monitors: [
            { key: "focus_gap", label: "focus_gap", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "target_y", label: "target_y", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "offset_y", label: "offset_y", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "jump_k", label: "lift_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "dive_k", label: "dive_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "fall_k", label: "fall_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "ride_k", label: "ride_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "rig_mode", label: "rig_mode", format: (v: number) => Number(v || 0).toFixed(0) },
            { key: "return_hold", label: "return_hold", format: (v: number) => Number(v || 0).toFixed(3) },
        ],
        items: HERO_CAMERA_JUMP_INFO,
    });

    // ── Collision: один spring-arm solver + Debug ────────────────────────
    const cameraCollisionFolder = cameraFolder.addFolder({
        title: "Collision",
        expanded: false
    });
    const collisionEnabledBinding = cameraCollisionFolder.addInput(conf.collision, "enable", { label: "enable" }).on("change", onCameraChange);
    addConfigEnableToggle({
        folder: cameraCollisionFolder,
        getEnabled: () => conf.collision.enable === true,
        setEnabled: (enabled) => {
            conf.collision.enable = enabled;
            onCameraChange();
        },
        tooltip: "Включает spring-arm collision solver камеры",
        sourceBinding: collisionEnabledBinding,
    });
    cameraCollisionFolder.addInput(conf.collision, "strategy", {
        label: "strategy",
        options: {
            "Rider hybrid": "RIDER_HYBRID",
            "Pull in": "PULL_IN",
        },
    }).on("change", onCameraChange);
    addLabeledSectionBlade({
        folder: cameraCollisionFolder,
        title: "Surface query",
        accent: COLORS.collision.raySafe,
        tooltip: "Heightfield endpoint and socket-to-camera arm checks",
    });
    cameraCollisionFolder.addInput(conf.collision, "surface_enable", { label: "surface" }).on("change", onCameraChange);
    cameraCollisionFolder.addInput(conf.collision, "ray_enable", { label: "arm sweep" }).on("change", onCameraChange);
    cameraCollisionFolder.addInput(conf.collision, "margin", {
        label: "margin",
        min: 0.001, max: 2, step: 0.001
    }).on("change", onCameraChange);
    cameraCollisionFolder.addInput(conf.collision, "raySamples", {
        label: "arm samples",
        min: 2, max: 64, step: 1
    }).on("change", onCameraChange);
    addLabeledSectionBlade({
        folder: cameraCollisionFolder,
        title: "Response",
        accent: COLORS.camera.safe,
        tooltip: "Collision release without changing the requested orbit",
    });
    cameraCollisionFolder.addInput(conf.collision, "pull_out_t", {
        label: "pull_out_t",
        min: 0,
        max: 3,
        step: 0.001,
    }).on("change", onCameraChange);

    const actorExclusionFolder = cameraCollisionFolder.addFolder({
        title: "Actor Exclusion",
        expanded: false,
    });
    const actorExclusionEnabledBinding = actorExclusionFolder.addInput(conf.collision.actor_exclusion, "enable", {
        label: "enable",
    }).on("change", onCameraChange);
    addConfigEnableToggle({
        folder: actorExclusionFolder,
        getEnabled: () => conf.collision.actor_exclusion.enable === true,
        setEnabled: (enabled) => {
            conf.collision.actor_exclusion.enable = enabled;
            onCameraChange();
        },
        tooltip: "Включает защитный объём, не позволяющий камере войти в модель героя",
        sourceBinding: actorExclusionEnabledBinding,
    });
    addLabeledSectionBlade({
        folder: actorExclusionFolder,
        title: "Transform",
        accent: COLORS.springArm.actorExclusion,
        tooltip: "One camera-only oriented volume in Root or Bone frame",
    });
    const actorExclusion = conf.collision.actor_exclusion;
    const actorCenterBinding = actorExclusionFolder.addInput(actorExclusion, "center_offset", {
        label: "center_offset",
        step: 0.001,
    }).on("change", onCameraChange);
    const actorRotationBinding = actorExclusionFolder.addInput(actorExclusion, "rotation_offset", {
        label: "rotation_offset",
        step: 0.01,
    }).on("change", onCameraChange);
    const actorRadiusBinding = actorExclusionFolder.addInput(actorExclusion, "radius", {
        label: "radius_xyz",
        min: 0.001,
        max: 10,
        step: 0.001,
    }).on("change", onCameraChange);
    const actorCenterGizmo = registerTweakpaneEditableGizmo({
        input: actorCenterBinding,
        metadata: HERO_CAMERA_EDITABLE_TRANSFORMS.actorCenter,
        isActive: () => actorExclusionEditor.mode === "MOVE",
        isAvailable: () => actorExclusion.enable && actorExclusion.debug,
        setActive: (active) => onActorEditorModeChange(active ? "MOVE" : "OFF"),
    });
    const actorRotationGizmo = registerTweakpaneEditableGizmo({
        input: actorRotationBinding,
        metadata: HERO_CAMERA_EDITABLE_TRANSFORMS.actorRotation,
        isActive: () => actorExclusionEditor.mode === "ROTATE",
        isAvailable: () => actorExclusion.enable && actorExclusion.debug,
        setActive: (active) => onActorEditorModeChange(active ? "ROTATE" : "OFF"),
    });
    const actorRadiusGizmo = registerTweakpaneEditableGizmo({
        input: actorRadiusBinding,
        metadata: HERO_CAMERA_EDITABLE_TRANSFORMS.actorRadius,
        isActive: () => actorExclusionEditor.mode === "SCALE",
        isAvailable: () => actorExclusion.enable && actorExclusion.debug,
        setActive: (active) => onActorEditorModeChange(active ? "SCALE" : "OFF"),
    });

    const actorBoneFolder = actorExclusionFolder.addFolder({
        title: "Bone Volume",
        expanded: false,
    });
    // Controlled accessor, а не mirror-config: Tweakpane читает каноническое
    // значение, но запись всегда проходит через HeroCamera frame transition.
    // Прямая binding-мутация теряла старый Root/Bones frame до rebase.
    const actorBoneFollowControl = {
        get enable() {
            return actorExclusion.bone_volume.enable;
        },
        set enable(enabled: boolean) {
            onActorBoneFollowChange(enabled === true);
        },
    };
    const actorBoneFollowBinding = actorBoneFolder.addInput(actorBoneFollowControl, "enable", {
        label: "bone follow",
    });
    registerTweakpaneSerializableValue(
        actorBoneFolder,
        actorExclusion.bone_volume as unknown as Record<string, any>,
        "start_bone",
    );
    registerTweakpaneSerializableValue(
        actorBoneFolder,
        actorExclusion.bone_volume as unknown as Record<string, any>,
        "end_bone",
    );
    const actorBoneRuntime = {
        start_bone: "Not selected",
        end_bone: "Not selected",
    };
    const actorSourceMonitor = actorBoneFolder.addMonitor(actorExclusionRuntime, "source", {
        label: "active frame",
        interval: 250,
    });
    const actorReasonMonitor = actorBoneFolder.addMonitor(actorExclusionRuntime, "reason", {
        label: "status",
        interval: 250,
    });
    const actorStartMonitor = actorBoneFolder.addMonitor(actorBoneRuntime, "start_bone", {
        label: "start bone",
        interval: 1000,
    });
    const actorEndMonitor = actorBoneFolder.addMonitor(actorBoneRuntime, "end_bone", {
        label: "end bone",
        interval: 1000,
    });
    const actorStartMainButton = actorBoneFolder.addButton({ title: "Start · Main" }).on("click", () => {
        bonePicker?.toggle("MAIN", "ACTOR_START");
    });
    const actorStartAllButton = actorBoneFolder.addButton({ title: "Start · All" }).on("click", () => {
        bonePicker?.toggle("ALL", "ACTOR_START");
    });
    const actorStartClearButton = actorBoneFolder.addButton({ title: "Start · Clear" }).on("click", () => {
        bonePicker?.clearSelection("ACTOR_START");
    });
    const actorEndMainButton = actorBoneFolder.addButton({ title: "End · Main" }).on("click", () => {
        bonePicker?.toggle("MAIN", "ACTOR_END");
    });
    const actorEndAllButton = actorBoneFolder.addButton({ title: "End · All" }).on("click", () => {
        bonePicker?.toggle("ALL", "ACTOR_END");
    });
    const actorEndClearButton = actorBoneFolder.addButton({ title: "End · Clear" }).on("click", () => {
        bonePicker?.clearSelection("ACTOR_END");
    });
    const actorPauseButton = actorBoneFolder.addButton({ title: "Pause animation" }).on("click", () => {
        bonePicker?.toggleAnimationPause();
    });
    addConfigDescriptionList({
        folder: actorBoneFolder,
        expanded: false,
        items: HERO_CAMERA_ACTOR_BONE_VOLUME_INFO,
    });

    addConfigResetButton({
        folder: actorExclusionFolder,
        target: actorExclusion as unknown as Record<string, any>,
        getDefaults: () => actorExclusionDefaults as unknown as Record<string, any>,
        tooltip: "Сбросить единый Actor Volume и отключить Bone Volume",
        onReset: () => {
            onActorEditorModeChange("OFF");
            onCameraChange();
        },
    });
    addConfigDescriptionList({
        folder: actorExclusionFolder,
        expanded: false,
        items: HERO_CAMERA_ACTOR_EXCLUSION_INFO,
    });
    addConfigDebugToggle({
        folder: actorExclusionFolder,
        model: actorExclusion as unknown as Record<string, any>,
        key: "debug",
        title: "D",
        tooltip: "Actor Exclusion world debug",
        legend: bindDebugLegend(HERO_CAMERA_DEBUG_ACTOR_EXCLUSION_LEGEND),
        onChange: onCameraChange,
    });

    const syncActorExclusion = () => {
        const snapshot = bonePicker?.snapshot ?? null;
        const available = snapshot?.available === true;
        const pickerActive = snapshot?.active === true;
        actorBoneRuntime.start_bone = actorExclusion.bone_volume.start_bone
            ? bonePicker?.getBoneLabel(actorExclusion.bone_volume.start_bone)
                ?? `${actorExclusion.bone_volume.start_bone} · missing`
            : "Not selected";
        actorBoneRuntime.end_bone = actorExclusion.bone_volume.end_bone
            ? bonePicker?.getBoneLabel(actorExclusion.bone_volume.end_bone)
                ?? `${actorExclusion.bone_volume.end_bone} · missing`
            : "Not selected";
        [actorSourceMonitor, actorReasonMonitor, actorStartMonitor, actorEndMonitor].forEach((monitor) => {
            try {
                (monitor as any)?.refresh?.();
            } catch (_) {
                // noop
            }
        });
        [
            actorCenterBinding,
            actorRotationBinding,
            actorRadiusBinding,
            actorBoneFollowBinding,
        ].forEach((binding) => {
            try {
                (binding as any)?.refresh?.();
            } catch (_) {
                // noop
            }
        });

        socketGizmo.sync();
        actorStartMainButton.disabled = !available;
        actorStartAllButton.disabled = !available;
        actorEndMainButton.disabled = !available;
        actorEndAllButton.disabled = !available;
        actorStartClearButton.disabled = !bonePicker || actorExclusion.bone_volume.start_bone.length === 0;
        actorEndClearButton.disabled = !bonePicker || actorExclusion.bone_volume.end_bone.length === 0;
        actorPauseButton.disabled = !available || !pickerActive;
        actorPauseButton.title = snapshot?.animationPaused
            ? "▶ Resume animation"
            : "⏸ Pause animation";
        actorStartMainButton.title = pickerActive
            && snapshot?.target === "ACTOR_START"
            && snapshot.scope === "MAIN"
            ? "● Start · Main"
            : "Start · Main";
        actorStartAllButton.title = pickerActive
            && snapshot?.target === "ACTOR_START"
            && snapshot.scope === "ALL"
            ? "● Start · All"
            : "Start · All";
        actorEndMainButton.title = pickerActive
            && snapshot?.target === "ACTOR_END"
            && snapshot.scope === "MAIN"
            ? "● End · Main"
            : "End · Main";
        actorEndAllButton.title = pickerActive
            && snapshot?.target === "ACTOR_END"
            && snapshot.scope === "ALL"
            ? "● End · All"
            : "End · All";
        actorCenterBinding.disabled = !actorExclusion.enable;
        actorRotationBinding.disabled = !actorExclusion.enable;
        actorRadiusBinding.disabled = !actorExclusion.enable;
        actorCenterGizmo.sync();
        actorRotationGizmo.sync();
        actorRadiusGizmo.sync();
    };
    syncActorExclusion();

    addConfigDescriptionList({
        folder: cameraCollisionFolder,
        expanded: false,
        model: surfaceCollisionAvailability,
        monitors: [
            { key: "available", label: "surface_available" },
            { key: "active", label: "solver_active" },
            { key: "reason", label: "availability" },
        ],
        items: HERO_CAMERA_COLLISION_INFO,
    });
    addConfigDebugToggle({
        folder: cameraCollisionFolder,
        model: conf.debug as unknown as Record<string, any>,
        key: "collision",
        title: "D",
        tooltip: "Camera collision debug",
        legend: bindDebugLegend(HERO_CAMERA_DEBUG_COLLISION_LEGEND),
        onChange: onCameraChange,
    });

    // ── Legacy Advanced: вытесненные слои, живы только для legacy-пути ───
    const legacyFolder = cameraFolder.addFolder({
        title: "Legacy Advanced",
        expanded: false,
    });
    addConfigDescriptionList({
        folder: legacyFolder,
        expanded: false,
        items: HERO_CAMERA_LEGACY_INFO,
    });

    const legacyStabilityFolder = legacyFolder.addFolder({
        title: "Focus stability",
        expanded: false,
    });
    legacyStabilityFolder.addInput(conf.focus, "anchor_enable", {
        label: "anchor",
    }).on("change", onCameraChange);
    legacyStabilityFolder.addInput(conf.focus, "anchor_t", {
        label: "anchor_t",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    legacyStabilityFolder.addInput(conf.focus, "stability_enable", {
        label: "stability",
    }).on("change", onCameraChange);
    legacyStabilityFolder.addInput(conf.focus, "stability_px", {
        label: "stability_px",
        min: 0,
        max: 240,
        step: 1,
    }).on("change", onCameraChange);
    legacyStabilityFolder.addInput(conf.focus, "stability_hysteresis_k", {
        label: "hysteresis_k",
        min: 1,
        max: 4,
        step: 0.01,
    }).on("change", onCameraChange);
    legacyStabilityFolder.addInput(conf.focus, "y_deadzone", {
        label: "y_deadzone",
        min: 0,
        max: 0.5,
        step: 0.001,
    }).on("change", onCameraChange);
    addConfigDescriptionList({
        folder: legacyStabilityFolder,
        expanded: false,
        items: HERO_CAMERA_FOCUS_POSITION_INFO,
    });

    const legacyYFollowFolder = legacyFolder.addFolder({
        title: "Y follow (legacy)",
        expanded: false,
    });
    legacyYFollowFolder.addInput(conf.focus, "rise_y_t", {
        label: "rise_y_t",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    legacyYFollowFolder.addInput(conf.focus, "fall_y_t", {
        label: "fall_y_t",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    legacyYFollowFolder.addInput(conf.focus, "world_y_t", {
        label: "world_y_t",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    legacyYFollowFolder.addInput(conf.focus, "ground_y_t", {
        label: "ground_y_t",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    addConfigDescriptionList({
        folder: legacyYFollowFolder,
        expanded: false,
        items: HERO_CAMERA_FOCUS_GRIP_INFO,
    });

    const legacyReactionFolder = legacyFolder.addFolder({
        title: "Reaction",
        expanded: false,
    });
    legacyReactionFolder.addInput(conf.focus, "vertical_t", {
        label: "vertical_t",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    legacyReactionFolder.addInput(conf.focus, "vertical_hold_t", {
        label: "vertical_hold_t",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    legacyReactionFolder.addInput(conf.focus, "vertical_release_t", {
        label: "vertical_release_t",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    const focusVerticalCurveControl = addCustomBezierControl({
        folder: legacyReactionFolder,
        model: conf.focus as unknown as Record<string, any>,
        curveKey: "vertical_curve",
        presetKey: "vertical_curve_preset",
        labelPreset: "vertical_curve",
        labelCurve: "vertical_curve4",
        onChange: onCameraChange,
    });
    legacyReactionFolder.addInput(conf.focus, "rise_focus_y", {
        label: "rise_focus_y",
        min: -1,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    legacyReactionFolder.addInput(conf.focus, "fall_focus_y", {
        label: "fall_focus_y",
        min: -1,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    addConfigDescriptionList({
        folder: legacyReactionFolder,
        expanded: false,
        items: HERO_CAMERA_FOCUS_REACTION_INFO,
    });

    const legacySafetyFolder = legacyFolder.addFolder({
        title: "Safety",
        expanded: false,
    });
    legacySafetyFolder.addInput(conf.focus, "auto_pitch_floor", {
        label: "auto_pitch_floor",
    }).on("change", onCameraChange);
    legacySafetyFolder.addInput(conf.focus, "pitch_clearance", {
        label: "pitch_clearance",
        min: 0,
        max: 0.5,
        step: 0.001,
    }).on("change", onCameraChange);
    addConfigDescriptionList({
        folder: legacySafetyFolder,
        expanded: false,
        items: HERO_CAMERA_FOCUS_SAFETY_INFO,
    });

    const legacyFallFolder = legacyFolder.addFolder({
        title: "Rig Fall",
        expanded: false,
    });
    legacyFallFolder.addInput(conf.vertical_rig, "fall_enable", {
        label: "enable",
    }).on("change", onCameraChange);
    legacyFallFolder.addInput(conf.vertical_rig, "fall_follow_k", {
        label: "follow_k",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);
    legacyFallFolder.addInput(conf.vertical_rig, "fall_y_max", {
        label: "y_max",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    legacyFallFolder.addInput(conf.vertical_rig, "fall_in_t", {
        label: "in_t",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    legacyFallFolder.addInput(conf.vertical_rig, "fall_return_t", {
        label: "return_t",
        min: 0,
        max: 2,
        step: 0.001,
    }).on("change", onCameraChange);

    const legacyCameraFollowFolder = legacyFolder.addFolder({
        title: "Camera follow (legacy)",
        expanded: false,
    });
    legacyCameraFollowFolder.addInput(conf, "cam_follow_t", {
        label: "cam_follow_t",
        min: 0,
        max: 3,
        step: 0.001
    }).on("change", onCameraChange);

    const legacyRideFolder = legacyFolder.addFolder({
        title: "Rig Ride (legacy)",
        expanded: false,
    });
    legacyRideFolder.addInput(conf.vertical_rig, "ride_enable", {
        label: "enable",
    }).on("change", onCameraChange);
    legacyRideFolder.addInput(conf.vertical_rig, "ride_k", {
        label: "ride_k",
        min: 0,
        max: 0.5,
        step: 0.001,
    }).on("change", onCameraChange);
    legacyRideFolder.addInput(conf.vertical_rig, "ride_y_max", {
        label: "y_max",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    legacyRideFolder.addInput(conf.vertical_rig, "ride_t", {
        label: "ride_t",
        min: 0,
        max: 1,
        step: 0.001,
    }).on("change", onCameraChange);
    addConfigDescriptionList({
        folder: legacyRideFolder,
        expanded: false,
        items: HERO_CAMERA_RIG_RIDE_INFO,
    });

    syncLegacyVisibility = () => {
        const hidden = conf.spring_rig.enable === true;
        riderFolder.hidden = hidden;
        aimFolder.hidden = hidden;
        focusFolder.hidden = hidden;
        rigFolder.hidden = hidden;
        legacyFolder.hidden = hidden;
    };
    syncLegacyVisibility();

    return {
        cameraFolder,
        previewBinding,
        worldDebugTarget: worldDebugControl ?? cameraFolder,
        followFolder: springArmFolder,
        collisionFolder: cameraCollisionFolder,
        riderSoftCurveControl,
        focusVerticalCurveControl,
        jumpReturnCurveControl,
        syncLegacyVisibility,
        syncBonePicker,
        syncActorExclusion,
        syncWorldDebug: () => worldDebugControl?.sync(),
        syncSocketOffset: () => {
            try {
                (socketOffsetBinding as any)?.refresh?.();
            } catch (_) {
                // noop
            }
            socketGizmo.sync();
        },
        syncRadiusRange: () => {
            radiusRangeModel.limits.min = conf.radius_min;
            radiusRangeModel.limits.max = conf.radius_max;
            try {
                (radiusRangeInput as any)?.refresh?.();
            } catch (_) {
                // noop
            }
        },
    };
}
