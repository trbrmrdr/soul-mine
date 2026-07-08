import { FolderApi } from "tweakpane";

import { addConfigDebugToggle, addConfigDescriptionList, addCustomBezierControl, CustomBezierControl } from "../../../../base/tweakpane/TweakpaneTools";
import { HeroMotionConfig } from "./HeroMotionTypes";

type HeroMotionGuiRuntime = Record<string, any>;

type InitHeroMotionGuiArgs = {
    rootFolder: FolderApi;
    worldModeFolder?: FolderApi;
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
    const fieldRootFolder = rootFolder.addFolder({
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
        items: [
            {
                name: "debug",
                desc: "Сценовый debug движения включается общей кнопкой `Character motion / D`; локальные кнопки категорий включают общий слой автоматически.",
            },
            {
                name: "colors",
                desc: "surface #30e3ff, align_h #60a5fa, land/start_h #38bdf8, hero height #3afc78, normal #2f62ff, total #ffffff.",
            },
            {
                name: "groups",
                desc: "Start #38bdf8, Cruise cyan/violet/green/white, Air support lime/yellow/red/pink, Jump yellow, Dive orange.",
            },
        ],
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
        items: [
            {
                name: "can_fly",
                desc: "Временный capability-флаг птицы: разрешает воздушный повторный подъём и hover. Позже заменим на locomotion mode для разных персонажей.",
            },
            {
                name: "align_h",
                desc: "Высота (h), в пределах которой наклон героя плавно смешивается: у земли 100% нормали поверхности, выше h — 0%.",
            },
            {
                name: "debug colors",
                desc: "Capability-маркеры: surface #30e3ff, align_h #60a5fa, hero height #3afc78, surface normal #2f62ff.",
            },
        ],
    });

    const cameraControlFolder = motionFolder.addFolder({
        title: "Camera control",
        expanded: false,
    });
    cameraControlFolder.addInput(conf.motion.control, "camera_vertical_enable", {
        label: "vertical_enable",
    }).on("change", onChange);
    cameraControlFolder.addInput(conf.motion.control, "view_forward_enable", {
        label: "view_forward",
    }).on("change", onChange);
    cameraControlFolder.addInput(conf.motion.control, "view_forward_requires_shift", {
        label: "shift_gate",
    }).on("change", onChange);
    cameraControlFolder.addInput(conf.motion.control, "auto_takeoff_on_up", {
        label: "auto_takeoff",
    }).on("change", onChange);
    cameraControlFolder.addInput(conf.motion.control, "vertical_deadzone", {
        label: "vertical_deadzone",
        min: 0,
        max: 0.95,
        step: 0.001,
    }).on("change", onChange);
    cameraControlFolder.addInput(conf.motion.control, "vertical_power", {
        label: "vertical_power",
        min: 0,
        max: 5,
        step: 0.001,
    }).on("change", onChange);
    cameraControlFolder.addInput(conf.motion.control, "view_forward_k", {
        label: "view_forward_k",
        min: 0,
        max: 3,
        step: 0.001,
    }).on("change", onChange);
    cameraControlFolder.addInput(conf.motion.control, "vertical_t", {
        label: "vertical_t",
        min: 0.001,
        max: 2,
        step: 0.001,
    }).on("change", onChange);
    cameraControlFolder.addInput(conf.motion.control, "ground_takeoff_h", {
        label: "ground_takeoff_h",
        min: 0,
        max: 3,
        step: 0.001,
    }).on("change", onChange);
    addConfigDescriptionList({
        folder: cameraControlFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: [
            { key: "camera_view_y", label: "view_y", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "camera_input_y", label: "input_y", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "camera_input_z", label: "input_z", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "camera_target_vertical", label: "target_v", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "camera_pitch", label: "camera_pitch", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "vertical_intent", label: "vertical_intent", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "vertical_intent", label: "vertical graph", view: "graph", min: -1, max: 1 },
        ],
        items: [
            {
                name: "vertical_enable",
                desc: "Добавляет мягкий вертикальный intent от pitch камеры к Space/Ctrl. Если выключено, управление работает как раньше.",
            },
            {
                name: "view_forward",
                desc: "Если включено, forward/back тоже добавляет вертикальный intent по направлению взгляда камеры. Это отдельный тестовый слой для touch/iPhone.",
            },
            {
                name: "shift_gate",
                desc: "Если включено, forward/back по pitch работает только при Shift или активном cruise/takeoff. На touch обычно оставляется выключенным.",
            },
            {
                name: "auto_takeoff",
                desc: "Если включено, положительный vertical_intent у земли запускает обычный Start/Takeoff, а не новую отдельную физику.",
            },
            {
                name: "vertical_deadzone / vertical_power / view_forward_k / vertical_t",
                desc: "Deadzone угла камеры, сила добавочного ускорения, множитель forward-view слоя и время сглаживания intent.",
            },
            {
                name: "ground_takeoff_h",
                desc: "Высота над поверхностью, в которой auto_takeoff_on_up может запустить стартовый подлёт.",
            },
        ],
    });

    const motionCurveControls: CustomBezierControl[] = [];
    const flightCycleFolder = motionFolder.addFolder({
        title: "Flight cycle",
        expanded: true,
    });
    addConfigDescriptionList({
        folder: flightCycleFolder,
        expanded: false,
        items: [
            {
                name: "thresholds",
                desc: "idle_speed и land_h задают общий цикл Bird: старт, удержание полёта, снижение и завершение посадки.",
            },
            {
                name: "Start / Air support",
                desc: "Start даёт стартовый прыжок/подлёт, Air support удерживает уже набранную высоту полёта. Landing assist вынесен отдельно и не является удержанием поверхности.",
            },
        ],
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
        monitors: [
            { key: "state", label: "state" },
            { key: "start_k", label: "start_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "start_speed", label: "idle/start_v", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "start_lift_h", label: "land/start_h", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "target_speed", label: "target", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "jump_raw_v", label: "jump_v", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "jump_camera_v", label: "cam_jump_v", format: (v: number) => Number(v || 0).toFixed(3) },
        ],
        items: [
            {
                name: "duration",
                desc: "Длительность нулевой стадии старта. За это время стартовая скорость и стартовый подъём набираются по своим графикам.",
            },
            {
                name: "idle_speed",
                desc: "Общий порог скорости старта и остановки. Start набирает эту скорость по speed_curve; land ждёт замедления до этого порога.",
            },
            {
                name: "land_h",
                desc: "Общая высота стартового подъёма и завершения посадки. Start набирает её по `Jump / jump_1_curve`; land завершается только в этой зоне.",
            },
            {
                name: "speed_curve / jump_1_curve",
                desc: "speed_curve ведёт горизонтальный старт. Форма первого вертикального подъёма вынесена в `Character motion / Jump / jump_1_curve`.",
            },
            {
                name: "debug colors",
                desc: "Start vector #38bdf8 виден во время start-фазы; land/start_h marker #38bdf8 показывает высоту старта/посадки над поверхностью.",
            },
        ],
    });

    const jumpFolder = motionFolder.addFolder({
        title: "Jump",
        expanded: false,
    });
    const fallFolder = motionFolder.addFolder({
        title: "Dive",
        expanded: false,
    });

    const speedRootFolder = motionFolder.addFolder({
        title: "Speed",
        expanded: true,
    });
    addConfigDescriptionList({
        folder: speedRootFolder,
        expanded: false,
        items: [
            {
                name: "Cruise",
                desc: "Базовая собственная горизонтальная скорость героя: набор, удержание и сброс через acc/dec curves.",
            },
            {
                name: "Boost",
                desc: "Короткий импульс поверх cruise: итоговый множитель скорости считается как 1 + (speed_mul - 1) * boost_curve_k.",
            },
        ],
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
        monitors: [
            { key: "state", label: "state" },
            { key: "cruise_k", label: "cruise_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "target_speed", label: "target", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "input_speed", label: "input", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "inertia_speed", label: "inertia", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "self_speed", label: "self", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "carrier_speed", label: "carrier", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "effective_speed", label: "effective", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "effective_speed", label: "effective graph", view: "graph", min: 0, max: 2 },
            { key: "speed01", label: "speed01", format: (v: number) => Number(v || 0).toFixed(3) },
        ],
        items: [
            {
                name: "base_speed / max_speed",
                desc: "Диапазон собственной скорости героя при удержании движения. base_speed — первый устойчивый полёт, max_speed — предел разгона без boost.",
            },
            {
                name: "acc_time / dec_time",
                desc: "Интервалы накопления и сброса cruise_k. Графики acc_curve/dec_curve управляют плавностью, а не реакция поля.",
            },
            {
                name: "inertia_t",
                desc: "Затухание горизонтальной инерции после контакта/потока. Временно живёт в Arcade Flow config, но отображается здесь как часть ощущения героя.",
            },
            {
                name: "target/input/self/carrier/effective",
                desc: "target — желаемая скорость от input/start; input — сглаженная команда; self — собственная скорость героя; carrier — MorphMesh/WorldField; effective — self + carrier + environment.",
            },
            {
                name: "debug colors",
                desc: "Cruise: input_target #35b3ff, flow #b744ff, input #30e3ff, inertia #3afc78, applied #00f5b8, effective #00ffd5, env #7dd3fc, total #ffffff.",
            },
        ],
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
        monitors: [
            { key: "boost_ready", label: "ready", format: (v: number) => Number(v || 0).toFixed(0) },
            { key: "boost_ready_speed", label: "ready_speed_now", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "boost_ready_k", label: "ready_k_now", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "boost_t", label: "boost_t", format: (v: number) => Number(v || 0).toFixed(2) },
            { key: "boost_curve_k", label: "curve_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "boost_curve_k", label: "curve graph", view: "graph", min: 0, max: 1 },
            { key: "boost_k", label: "boost_k", format: (v: number) => Number(v || 0).toFixed(3) },
        ],
        items: [
            {
                name: "double_tap_t",
                desc: "Окно двойного нажатия вперёд (KeyW/ArrowUp) в секундах. Второй тап внутри окна включает boost.",
            },
            {
                name: "active_t",
                desc: "Длительность всего boost-импульса после двойного тапа: вход к пику и спад обратно к 0 укладываются в это время.",
            },
            {
                name: "speed_mul",
                desc: "Пиковый множитель cruise-скорости. Runtime формула: boost_k = 1 + (speed_mul - 1) * boost_curve_k.",
            },
            {
                name: "require_ready / ready_speed / ready_k",
                desc: "Если require_ready включён, double tap запускает boost только когда cruise_k и собственная скорость вошли в вилку ready_speed и достигли ready_k. Если выключен, boost можно включать сразу.",
            },
            {
                name: "boost_curve / boost_curve4",
                desc: "Кривая формы импульса. Runtime применяет её к pulse-фазе: быстрый вход к пику, затем мягкий спад; Ctrl/down переводит остаток в плавный release.",
            },
        ],
    });

    const airSupportFolder = flightCycleFolder.addFolder({
        title: "Air support",
        expanded: true,
    });
    addMotionGroupDebugToggle(airSupportFolder, "motion_air_support", "Air support debug vectors");
    airSupportFolder.addInput(conf.motion.air_support, "support_k", { label: "support_k", min: 0, max: 1, step: 0.001 }).on("change", onChange);
    airSupportFolder.addInput(conf.motion.air_support, "speed_min", { label: "speed_min", min: 0, max: 2, step: 0.001 }).on("change", onChange);
    airSupportFolder.addInput(conf.motion.air_support, "speed_full", { label: "speed_full", min: 0, max: 2, step: 0.001 }).on("change", onChange);
    airSupportFolder.addInput(conf.motion.air_support, "hold_t", { label: "hold_t", min: 0.01, max: 4, step: 0.001 }).on("change", onChange);
    airSupportFolder.addInput(conf.motion.air_support, "grace_t", { label: "grace_t", min: 0, max: 6, step: 0.001 }).on("change", onChange);
    airSupportFolder.addInput(conf.motion.air_support, "decay_t", { label: "decay_t", min: 0.01, max: 6, step: 0.001 }).on("change", onChange);
    motionCurveControls.push(addCustomBezierControl({
        folder: airSupportFolder,
        model: conf.motion.air_support as unknown as Record<string, any>,
        curveKey: "decay_curve",
        presetKey: "decay_curve_preset",
        labelPreset: "decay_curve",
        labelCurve: "decay_curve4",
        onChange,
    }));
    airSupportFolder.addInput(conf.motion.camera, "jump_t", { label: "camera_jump_t", min: 0.001, max: 2, step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: airSupportFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: [
            { key: "support_speed_k", label: "speed_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "air_support_w", label: "support_w", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "air_support_w", label: "support graph", view: "graph", min: 0, max: 1 },
            { key: "air_hold_h", label: "hold_y", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "jump_camera_v", label: "cam_jump_v", format: (v: number) => Number(v || 0).toFixed(3) },
        ],
        items: [
            {
                name: "support_k",
                desc: "Сколько собственной гравитации герой компенсирует в воздухе. Это не Space Field: поле отдельно ведёт по поверхности.",
            },
            {
                name: "speed_min / speed_full",
                desc: "Диапазон скорости, где герой начинает держать набранную высоту. Учитывает собственную скорость, MorphMesh carrier speed и внешний поток.",
            },
            {
                name: "hold_t",
                desc: "Время мягкого возврата к набранной высоте полёта. Чем меньше, тем жёстче удержание и выше риск пружины.",
            },
            {
                name: "grace_t / decay_t",
                desc: "После отпускания движения герой ещё держится grace_t, затем поддержка уходит по decay_curve и он начинает садиться.",
            },
            {
                name: "camera_jump_t",
                desc: "Сглаживание jump-сигнала, который получает камера. Увеличивай, если камера дёргается при повторном подлёте.",
            },
            {
                name: "debug colors",
                desc: "Air support: air_support #a3e635, lift #ffe69b, gravity #ff5c5c, drag #ff79c6.",
            },
        ],
    });

    const proceduralPoseCurveControls = initProceduralPoseGUI(motionFolder, conf, animationRuntime, onChange);

    const bodyFolder = fieldRootFolder.addFolder({
        title: "Body legacy",
        expanded: false,
    });
    bodyFolder.addInput(conf.body, "mass", { label: "mass", min: 0.01, max: 100, step: 0.001 }).on("change", onChange);
    bodyFolder.addInput(conf.body, "contact_t", { label: "contact_t", min: 0.001, max: 2, step: 0.001 }).on("change", onChange);
    bodyFolder.addInput(conf.body, "inertia_t", { label: "inertia_t", min: 0.001, max: 4, step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: bodyFolder,
        expanded: false,
        items: [
            {
                name: "mass",
                desc: "Legacy-параметр тела для NEAR_FIELD. В ARCADE_FLOW почти не управляет ощущением веса птицы.",
            },
            {
                name: "contact_t",
                desc: "Legacy-время сглаживания контактного ответа NEAR_FIELD.",
            },
            {
                name: "inertia_t",
                desc: "Fallback legacy-инерция. В ARCADE_FLOW используется `Motion / Speed / inertia_t`.",
            },
        ],
    });

    initWorldModeGUI(worldModeFolder ?? motionFolder, conf, onChange);

    const fieldFolder = fieldRootFolder.addFolder({
        title: "Field",
        expanded: false,
    });
    fieldFolder.addInput(conf.field, "controller", {
        label: "controller",
        options: {
            NEAR_FIELD: "NEAR_FIELD",
            ARCADE_FLOW: "ARCADE_FLOW",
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
        monitors: [
            { key: "phi", label: "phi", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "target_phi", label: "ride_phi", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "field_d", label: "ride_d", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "field_w", label: "field_w", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "field_w", label: "field_w graph", view: "graph", min: 0, max: 1 },
            { key: "flow_w", label: "flow_w", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "normal_w", label: "normal_w", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "boundary_w", label: "boundary_w", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "hold_acc", label: "hold_acc", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "flow_acc", label: "flow_acc", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "speed", label: "arcade_rel_speed", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "speed_w", label: "speed_w", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "capture_w", label: "capture_w", format: (v: number) => Number(v || 0).toFixed(3) },
        ],
        items: [
            {
                name: "controller",
                desc: "Выбор runtime-ответа поля. ARCADE_FLOW — основной казуальный поток у поверхности, NEAR_FIELD — простая legacy-модель.",
            },
            {
                name: "gravity",
                desc: "Сила гравитации текущего поля. Для земли сейчас направлена вниз, позже будет приходить из sampler-а пространства.",
            },
            {
                name: "field_h",
                desc: "Высота/толщина активного поля вокруг границы. Если на подъезде к горе поток ловит поздно, первым проверяй `field_h`: вне этой высоты `field_w=0` и Arcade не ведёт по поверхности.",
            },
            {
                name: "field_mode",
                desc: "CONSTANT делает field_w равным 1 внутри высоты поля и 0 за её краем. В ARCADE_FLOW поле считается от поверхности: t=1-|phi|/field_h. Runtime-слой смотри по ride_phi/ride_d.",
            },
            {
                name: "field_curve / field_curve4",
                desc: "График плавности по высоте поля. X — нормированная близость к поверхности внутри field_h, Y — итоговый field_w для реакции поля.",
            },
        ],
    });

    const nearFieldFolder = fieldRootFolder.addFolder({
        title: "Near field legacy",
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
        items: [
            {
                name: "hold_k / hold_phi",
                desc: "Legacy-удержание NEAR_FIELD: возврат к signed-distance слою. В ARCADE_FLOW не используется.",
            },
            {
                name: "block_k / soft_depth",
                desc: "Legacy-барьер поверхности. В ARCADE_FLOW есть отдельные `boundary_k`, `soft_depth`, `pass_through_k`.",
            },
            {
                name: "stick_k / drag_k / friction_k",
                desc: "Legacy-вязкость, прилипание и трение NEAR_FIELD. В ARCADE_FLOW заменены arcade surface-параметрами.",
            },
        ],
    });

    const arcadeFlowFolder = fieldRootFolder.addFolder({
        title: "Arcade flow",
        expanded: true,
    });
    const arcadeCaptureFolder = arcadeFlowFolder.addFolder({
        title: "Arcade capture",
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
        expanded: true,
        model: fieldInfoRuntime,
        monitors: [
            { key: "field_w", label: "field_w", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "field_w", label: "field_w graph", view: "graph", min: 0, max: 1 },
            { key: "speed", label: "rel_speed", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "speed_w", label: "speed_w", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "capture_w", label: "capture_w", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "capture_w", label: "capture_w graph", view: "graph", min: 0, max: 1 },
            { key: "flow_w", label: "flow_w", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "support_acc", label: "support_acc", format: (v: number) => Number(v || 0).toFixed(3) },
        ],
        items: [
            {
                name: "enter_speed / full_speed",
                desc: "`speed_w = smoothstep(enter_speed, full_speed, rel_speed)`. Считается не только input птицы, но и `MorphMesh / WorldField speed`.",
            },
            {
                name: "capture_t / release_t",
                desc: "`capture_w` сглаженно идёт к `field_w * speed_w`. Больше release_t — птицу дольше несёт после выхода из скорости или слоя.",
            },
            {
                name: "support_k",
                desc: "Поддержка против падения внутри потока. Гасит текущую отрицательную vertical velocity, но сама не создаёт подъём из нулевой скорости.",
            },
        ],
    });

    const arcadeLayerFolder = arcadeFlowFolder.addFolder({
        title: "Arcade layer",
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
        expanded: true,
        model: fieldInfoRuntime,
        monitors: [
            { key: "target_phi", label: "ride_phi", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "field_d", label: "ride_d", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "field_w", label: "field_w", view: "graph", min: 0, max: 1 },
            { key: "normal_w", label: "normal_w", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "layer_acc", label: "layer_acc", format: (v: number) => Number(v || 0).toFixed(3) },
        ],
        items: [
            {
                name: "capture_layer",
                desc: "Если включено, поток запоминает текущую высоту входа `ride_phi`. Прыжок/нырок сдвигают этот runtime-слой; это не ручная настройка желаемой высоты.",
            },
            {
                name: "hold_k / hold_t / acc_max",
                desc: "Мягкий возврат к набранному runtime-слою `ride_phi`. Это не барьер и не потолок: `acc_max` ограничивает силу, чтобы не было пружины.",
            },
            {
                name: "escape_up / escape_down",
                desc: "Насколько легко вырываться вверх или вниз из слоя. 1 = почти не мешать выходу, 0 = слой сильно возвращает.",
            },
        ],
    });

    const arcadeSurfaceFolder = arcadeFlowFolder.addFolder({
        title: "Arcade surface",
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
        expanded: true,
        model: fieldInfoRuntime,
        monitors: [
            { key: "surface_v_y", label: "surface_v_y", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "follow_acc", label: "follow_acc", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "follow_acc", label: "follow_acc graph", view: "graph", min: -30, max: 30 },
            { key: "slope_acc", label: "slope_acc", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "boundary_w", label: "boundary_w", format: (v: number) => Number(v || 0).toFixed(3) },
        ],
        items: [
            {
                name: "follow_k / follow_t",
                desc: "Главная аркадная часть: скорость по XZ превращается в вертикальное следование форме горы. `surface_v_y` показывает, какую вертикальную скорость просит текущая форма.",
            },
            {
                name: "follow_acc_max",
                desc: "Лимит ускорения follow-части. Если `surface_v_y` просит вверх, но `follow_acc` упирается в лимит и птица врезается, увеличивай это значение или field_h.",
            },
            {
                name: "slope_k",
                desc: "Касательный разгон от гравитации вдоль склона. В Arcade применяется только при активном `flow_w`, чтобы остановившийся герой не сползал сам.",
            },
            {
                name: "boundary_k / soft_depth / pass_through",
                desc: "Граница поля для Arcade. boundary_k=1 и pass_through=0 делают землю жёсткой; pass_through=1 готовит облака/планеты, через которые можно проходить.",
            },
            {
                name: "flow_drag / rest_speed",
                desc: "Вязкость потока и порог покоя у границы. Слишком большой flow_drag будет останавливать птицу.",
            },
        ],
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
        items: [
            {
                name: "move_speed",
                desc: "Legacy-максимальная горизонтальная скорость управляющего вектора. В ARCADE_FLOW используется `Motion / Speed / cruise_speed`.",
            },
            {
                name: "acc_time",
                desc: "Legacy-время разгона до целевой скорости при нажатых клавишах.",
            },
            {
                name: "dec_time",
                desc: "Legacy-время затухания скорости после отпускания клавиш.",
            },
        ],
    });

    addMotionGroupDebugToggle(jumpFolder, "motion_jump", "Jump debug vectors");
    jumpFolder.addInput(conf.jump, "jump_1_h", { label: "jump_1_h", min: 0, max: 10, step: 0.001 }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "jump_2_h", { label: "jump_2_h", min: 0, max: 10, step: 0.001 }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "jump_up_t", { label: "jump_up_t", min: 0.01, max: 2, step: 0.001 }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "jump_2_window_t", { label: "jump_window", min: 0.01, max: 4, step: 0.001 }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "air_repeat_t", { label: "air_repeat", min: 0.01, max: 4, step: 0.001 }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "requires_shift", { label: "requires_shift" }).on("change", onChange);
    jumpFolder.addInput(conf.jump, "ground_jump_visual_t", { label: "jump_visual_t", min: 0, max: 3, step: 0.01 }).on("change", onChange);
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
    addConfigDescriptionList({
        folder: jumpFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: [
            { key: "jump_window", label: "jump_window", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "jump_raw_v", label: "jump_v", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "jump_camera_v", label: "cam_jump_v", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "jump_requested", label: "jump_requested", format: (v: number) => Number(v || 0).toFixed(0) },
            { key: "ground_jump", label: "ground_jump", format: (v: number) => Number(v || 0).toFixed(0) },
            { key: "air_jump", label: "air_jump", format: (v: number) => Number(v || 0).toFixed(0) },
            { key: "jump_event_id", label: "event_id", format: (v: number) => Number(v || 0).toFixed(0) },
            { key: "jump_event_age", label: "event_age", format: (v: number) => Number.isFinite(v) ? Number(v).toFixed(2) : "inf" },
            { key: "jump_lift_k", label: "lift_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "jump_k", label: "jump_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "jump_k", label: "jump graph", view: "graph", min: 0, max: 1 },
            { key: "double_jump_k", label: "double_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "jump_visual_t", label: "jump_visual_t", format: (v: number) => Number(v || 0).toFixed(2) },
            { key: "takeoff_anim_t", label: "takeoff_anim_t", format: (v: number) => Number(v || 0).toFixed(2) },
        ],
        items: [
            {
                name: "requires_shift",
                desc: "Совместимость: если включено, Space требует Shift. Для Bird по умолчанию выключено — Space у земли всегда запускает jump/takeoff.",
            },
            {
                name: "jump_visual_t",
                desc: "Минимальное время удержания takeoff-сигнала после ground jump, чтобы jump/takeoff клип был виден от самой поверхности.",
            },
            {
                name: "jump_requested / ground_jump / air_jump",
                desc: "Debug: свежий запрос Space, активное визуальное окно наземного прыжка и активный воздушный импульс.",
            },
            {
                name: "jump_1_h",
                desc: "Legacy/fallback высота первого ground jump. Для птицы стартовый подлёт сейчас задаёт общий `Character motion / Start / land_h`.",
            },
            {
                name: "jump_2_h",
                desc: "Высота повторного подлёта в воздухе. У летающего героя может повторяться через air_repeat, у нелетающего срабатывает как double jump в окне jump_window.",
            },
            {
                name: "jump_up_t",
                desc: "Время, за которое jump-канал набирает высоту по jump_1_curve или jump_2_curve. После этого спад ведёт физика и Air support.",
            },
            {
                name: "jump_window",
                desc: "Окно для второго нажатия у нелетающих персонажей. Если не попал в окно, double jump не сработает.",
            },
            {
                name: "air_repeat",
                desc: "Минимальный интервал между повторными воздушными подлётами у летающего героя.",
            },
            {
                name: "jump_1_curve / jump_2_curve",
                desc: "Отдельные кривые подъёма: первая для ground/start impulse, вторая для воздушного повторного подлёта. По умолчанию обе ближе к dive_arc.",
            },
            {
                name: "debug colors",
                desc: "Jump: jump #ffd047, camera-smoothed jump #fff06a.",
            },
        ],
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
        monitors: [
            { key: "dive_k", label: "dive_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "fall_k", label: "fall_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "fall_k", label: "fall graph", view: "graph", min: 0, max: 1 },
        ],
        items: [
            {
                name: "dive_acc",
                desc: "Дополнительное ускорение вниз при удержании пике. Ввод сейчас: Ctrl/down без обязательного Shift.",
            },
            {
                name: "dive_t",
                desc: "Время нарастания силы пике.",
            },
            {
                name: "dive_curve / dive_curve4",
                desc: "Кривая набора силы пике по времени удержания.",
            },
            {
                name: "debug colors",
                desc: "Dive vector #ff8a2b.",
            },
        ],
    });
    const landingFolder = motionFolder.addFolder({
        title: "Landing assist",
        expanded: false,
    });
    landingFolder.addInput(conf.landing, "assist_h", { label: "assist_h", min: 0, max: 5, step: 0.01 }).on("change", onChange);
    landingFolder.addInput(conf.landing, "decel_t", { label: "decel_t", min: 0.01, max: 3, step: 0.01 }).on("change", onChange);
    landingFolder.addInput(conf.landing, "drag_k", { label: "drag_k", min: 0, max: 10, step: 0.01 }).on("change", onChange);
    landingFolder.addInput(conf.landing, "down_acc", { label: "down_acc", min: 0, max: 10, step: 0.01 }).on("change", onChange);
    landingFolder.addInput(conf.landing, "cancel_speed", { label: "cancel_speed", min: 0, max: 3, step: 0.01 }).on("change", onChange);
    landingFolder.addInput(conf.landing, "anti_bounce_t", { label: "anti_bounce_t", min: 0, max: 3, step: 0.01 }).on("change", onChange);
    addConfigDescriptionList({
        folder: landingFolder,
        expanded: false,
        model: speedInfoRuntime,
        monitors: [
            { key: "land_assist", label: "land_assist", format: (v: number) => Number(v || 0).toFixed(0) },
            { key: "land_brake", label: "land_brake", format: (v: number) => Number(v || 0).toFixed(0) },
            { key: "land_brake_h", label: "brake_h", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "anti_bounce_t", label: "anti_bounce_t", format: (v: number) => Number(v || 0).toFixed(2) },
        ],
        items: [
            {
                name: "assist_h",
                desc: "Высота над поверхностью, где Ctrl/down становится посадочной командой. Это landing prediction/assist, не Start/Takeoff и не удержание на поверхности.",
            },
            {
                name: "decel_t / drag_k",
                desc: "Скорость гашения горизонтального движения в near-ground brake-зоне: decel_t гасит управляющую скорость, drag_k — остаточную инерцию.",
            },
            {
                name: "down_acc",
                desc: "Дополнительное мягкое ускорение вниз при активной команде посадки у земли.",
            },
            {
                name: "cancel_speed",
                desc: "Если при команде посадки удерживается forward и скорость выше этого порога, торможение посадки снимается — игрок явно улетает.",
            },
            {
                name: "anti_bounce_t",
                desc: "После касания остаточная скорость не может сама вернуть полёт в течение этого времени. Явный Space/forward/boost снимает блокировку сразу.",
            },
            {
                name: "land_assist / land_brake",
                desc: "Debug: land_assist — Ctrl/down уже в посадочной зоне; land_brake — торможение реально применяется в этом кадре; brake_h — текущий near-ground порог торможения.",
            },
        ],
    });

    const interactionFolder = motionFolder.addFolder({
        title: "Interaction",
        expanded: false,
    });
    interactionFolder.addInput(conf.interaction, "dpos", { label: "offset", step: 0.001 }).on("change", onChange);
    addConfigDescriptionList({
        folder: interactionFolder,
        expanded: false,
        items: [
            {
                name: "offset",
                desc: "Локальное смещение точки взаимодействия относительно героя.",
            },
            {
                name: "debug colors",
                desc: "Interaction point and line #ffd047.",
            },
        ],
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
        monitors: [
            { key: "yz_speed_k", label: "yz_speed_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "yz_height_k", label: "yz_height_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "yz_takeoff_k", label: "yz_takeoff_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "yz_motion_k", label: "yz_motion_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "yz_motion_k", label: "yz_motion graph", view: "graph", min: 0, max: 1 },
            { key: "y_angle_raw", label: "y_angle_raw", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "y_angle_final", label: "y_angle_final", format: (v: number) => Number(v || 0).toFixed(4) },
            { key: "z_roll_raw", label: "z_roll_raw", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "z_roll_final", label: "z_roll_final", format: (v: number) => Number(v || 0).toFixed(3) },
        ],
        items: [
            {
                name: "yz_motion_k",
                desc: "Итоговое гашение визуального Z-крена/позы: yz_motion_k = speed_k * height_k * takeoff_k, сглаженное через in_t/out_t и curve. Yaw не блокируется этим множителем, чтобы takeoff мог сразу смотреть в desired direction.",
            },
            {
                name: "min_speed / full_speed",
                desc: "Диапазон горизонтальной скорости: ниже min Y/Z выключены, к full включаются полностью.",
            },
            {
                name: "min_height / full_height",
                desc: "Диапазон высоты над поверхностью: у земли Y/Z гасятся, к full_height работают полностью.",
            },
            {
                name: "takeoff_delay",
                desc: "Задержка после начала полёта: первые takeoff_delay секунд Z-roll остаётся выключенным, затем включается через in_t. Yaw при этом уже может разворачиваться.",
            },
            {
                name: "in_t / out_t",
                desc: "Времена плавного включения и выключения yz_motion_k. out_t меньше, чтобы у земли гашение срабатывало быстро.",
            },
            {
                name: "y_angle_raw / final, z_roll_raw / final",
                desc: "Debug: raw — запрошенный поворот/крен до гашения, final — фактический шаг yaw за кадр и итоговый Z-roll модели.",
            },
        ],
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
        monitors: [
            { key: "yaw_k", label: "yaw_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "pose_k", label: "pose_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "y_src", label: "y_src" },
            { key: "y_speed", label: "y_speed", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "y_angle", label: "y_angle", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "y_turn_speed", label: "y_turn_speed", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "z_turn_now", label: "z_turn_now", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "z_roll_hold_now", label: "z_hold_now", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "z_roll_hold_raw_x", label: "z_hold_raw", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "z_roll_hold_x", label: "z_hold_sign", format: (v: number) => Number(v || 0).toFixed(0) },
            { key: "z_roll_hold_k", label: "z_hold_on", format: (v: number) => Number(v || 0).toFixed(0) },
            { key: "z_roll_now", label: "z_roll_now", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "z_roll_now", label: "z_roll graph", view: "graph", min: -0.6, max: 0.6 },
        ],
        items: [
            {
                name: "enabled",
                desc: "Включает процедурный Y-разворот и Z-крен модели от desired/effective velocity-вектора. Если выключено, Y не пересчитывается, а Z возвращается к 0.",
            },
            {
                name: "pose_k",
                desc: "Множитель X/Z позы для летающих героев. У `land_h` он 0, к `align_h` становится 1, чтобы крен и pitch не ломали старт у поверхности.",
            },
            {
                name: "yaw_k",
                desc: "Отдельный gate для Y-разворота. Сейчас держится 1 для Bird takeoff, чтобы модель могла поворачиваться по camera/input даже до набора физической скорости.",
            },
            {
                name: "y_speed",
                desc: "Interval-диапазон скорости Y-разворота. min — медленный поворот при малом угле, max — быстрый поворот при полном угле. Если поворот медленный, первым увеличивай y_speed.max.",
            },
            {
                name: "y_angle",
                desc: "Interval-диапазон угла между текущим направлением и velocity-вектором. Ниже min скорость остаётся минимальной, на max достигается y_speed.max.",
            },
            {
                name: "y_curve / y_curve4",
                desc: "Форма реакции Y-разворота внутри y_angle: X — нормированный угол, Y — доля скорости между y_speed.min и y_speed.max.",
            },
            {
                name: "z_turn_angle / z_turn_roll",
                desc: "Z-крен от фактического Y-разворота к velocity-вектору. Он умножается на pose_k и yz_motion_k, поэтому может быть выключен у стартовой высоты, пока Y-разворот уже работает.",
            },
            {
                name: "z_turn_t / z_turn_curve",
                desc: "z_turn_t — время реакции live Z-крена от Y-разворота, z_turn_curve — форма набора крена внутри z_turn_angle.",
            },
            {
                name: "z_roll_hold",
                desc: "Hold-режим Z-крена. Он не создаёт новый крен и не дотягивает модель к peak: пока A/D удерживается, блокирует спад уже набранного roll к нулю.",
            },
            {
                name: "z_hold_min",
                desc: "Минимальный модуль z_turn_now, который можно захолдить. Это deadzone против микродрожи вокруг нуля.",
            },
            {
                name: "z_release_t",
                desc: "Время мягкого снятия удержанного Z-roll после отпускания A/D или пропажи бокового input. При смене A/D внутренний live-roll подхватывает текущий видимый угол, чтобы не стартовать из скрытого нуля.",
            },
            {
                name: "z_hold_raw / z_hold_sign / z_hold_on",
                desc: "Debug: raw/sign — удерживаемое боковое направление (-1/0/1), on — сейчас итоговый z_roll_now ограничен сохранённым peak.",
            },
        ],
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
        monitors: [
            { key: "reverse_brake_k", label: "reverse_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "reverse_brake_k", label: "reverse graph", view: "graph", min: 0, max: 1 },
        ],
        items: [
            {
                name: "enable",
                desc: "Если включено, резкий input назад сначала визуально тормозит yaw-позу птицы, а не мгновенно разворачивает модель на 180 градусов.",
            },
            {
                name: "angle",
                desc: "Угол между текущим yaw птицы и новым velocity/desired направлением, после которого включается удержание.",
            },
            {
                name: "release_speed",
                desc: "Ниже этой скорости reverse-brake отпускается, и птица может спокойно развернуться.",
            },
            {
                name: "hold_k",
                desc: "Сила удержания старого визуального направления. Сам блок не переписывает скорость; у can_fly физический backward отдельно ограничен до торможения без полёта назад.",
            },
        ],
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
        monitors: [
            { key: "pose_k", label: "pose_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "vertical_speed", label: "x_vertical_v", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "x_k", label: "x_k", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "x_target", label: "x_target", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "x_now", label: "x_now", format: (v: number) => Number(v || 0).toFixed(3) },
            { key: "x_now", label: "x graph", view: "graph", min: -1.2, max: 1.2 },
            { key: "x_ground_k", label: "x_ground_k", format: (v: number) => Number(v || 0).toFixed(3) },
        ],
        items: [
            {
                name: "enabled",
                desc: "Включает процедурный X-наклон модели от фактической вертикальной скорости. Это не переключает clips, а добавляет позу поверх текущей анимации.",
            },
            {
                name: "pose_k",
                desc: "Множитель X/Z позы для летающих героев. У `land_h` он 0, к `align_h` становится 1, поэтому X-наклон не должен ломать старт у поверхности.",
            },
            {
                name: "x_up / x_down",
                desc: "Максимальные углы вокруг оси X: нос вверх при подъёме и нос вниз при снижении. Для Bird обычно x_up отрицательный, а x_down положительный.",
            },
            {
                name: "x_speed / x_k",
                desc: "Interval-диапазон вертикальной скорости. Ниже min X-наклон почти не включается, на max достигается полный x_up/x_down. x_k показывает результат после x_curve.",
            },
            {
                name: "x_curve / x_curve4",
                desc: "Форма реакции X-наклона: вертикальная скорость превращается в силу наклона между 0 и x_up/x_down. Время перехода задают x_in/x_out.",
            },
            {
                name: "x_in / x_out",
                desc: "Время входа в усиление наклона и время мягкого выхода/смены знака. При вверх-вниз модель идёт напрямую от текущего X к новому target через x_out.",
            },
            {
                name: "x_ground_h / x_ground_k",
                desc: "Защита у поверхности: при снижении X-наклон вниз гасится от land_h до x_ground_h, чтобы нормаль земли оставалась приоритетом.",
            },
            {
                name: "x_vertical_v / x_target / x_now",
                desc: "Debug: вертикальная скорость, целевой процедурный X-угол и фактический сглаженный X-угол модели.",
            },
        ],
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
    items: [
        {
            name: "world_mode",
            desc: "WORLD_SCROLL двигает поверхность/пространство вокруг героя и подходит для MorphMesh speed тестов. HERO_MOVE двигает самого героя внутри мира.",
        },
        {
            name: "camera buttons",
            desc: "Кнопки Set Camera/Hero синхронизируют позицию камеры и героя после смены режима или ручного debug-перемещения.",
        },
    ],
});
}
