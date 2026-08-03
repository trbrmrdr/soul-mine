import { Camera, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import { options } from "../../options";
import {
    CURVE_PRESETS,
    Curve4,
    CurvePresetName,
    cloneCurve,
    curveFromUnknown,
    evalCurve,
} from "@soulmine/tp-menu/tweakpane/MotionCurve";
import { addConfigDebugToggle, addConfigDescriptionList, addConfigEnableBinding, addConfigResetButton, addCustomBezierControl, CustomBezierControl } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { HERO_DEBUG_COLORS } from "./HeroDebugColors";
import { HERO_AUTO_MOTION_DEBUG_LEGEND } from "./HeroDebugGuiMeta";
import { HeroMotionConfig, HeroMotionDebugVector } from "./HeroMotionTypes";
import {
    registerSunFlyQuickControlTarget,
    SUNFLY_QUICK_CONTROL_TARGETS,
    type SunFlyQuickControlTargetId,
} from "../QuickControls/SunFlyQuickControlNavigation";

type HeroAutoMotionInterval = {
    min: number;
    max: number;
};

type HeroAutoMotionForwardConfig = {
    enabled: boolean;
    ramp_t: HeroAutoMotionInterval;
    curve: Curve4;
    curve_preset: CurvePresetName;
};

type HeroAutoMotionSequenceConfig = {
    enabled: boolean;
    loop: boolean;
    cycle_t: number;
    edge_t: number;
    vertical: {
        enabled: boolean;
        jump_enabled: boolean;
        jump_hold: HeroAutoMotionInterval;
        jump_power: number;
        double_jump_enabled: boolean;
        double_jump_t: number;
        dive_enabled: boolean;
        dive_hold: HeroAutoMotionInterval;
        dive_power: number;
        dive_guard_h: number;
        dive_full_h: number;
        curve: Curve4;
        curve_preset: CurvePresetName;
    };
    horizontal: {
        enabled: boolean;
        left_enabled: boolean;
        left_hold: HeroAutoMotionInterval;
        right_enabled: boolean;
        right_hold: HeroAutoMotionInterval;
        side_power: number;
        curve: Curve4;
        curve_preset: CurvePresetName;
    };
};

export type HeroAutoMotionConfig = {
    enabled: boolean;
    debug: boolean;
    mix_manual: boolean;
    takeoff_on_enable: boolean;
    forward: HeroAutoMotionForwardConfig;
    sequence: HeroAutoMotionSequenceConfig;
};

export type HeroAutoMotionQuickPatch = Partial<{
    enabled: boolean;
    forward: boolean;
    sequence: boolean;
    vertical: boolean;
    jump: boolean;
    doubleJump: boolean;
    dive: boolean;
    horizontal: boolean;
}>;

export type HeroAutoMotionFrame = {
    active: boolean;
    inputDir: Vector3;
    hasShift: boolean;
    takeoffPressed: boolean;
};

type HeroAutoMotionUpdateArgs = {
    delta: number;
    manualInputDir: Vector3;
    manualHasShift: boolean;
    heroMotionConfig: HeroMotionConfig;
    heightAboveSurface?: number;
};

type HeroAutoMotionSequenceFrame = {
    active: boolean;
    phase: number;
    cycle: number;
    x: number;
    y: number;
    jumpK: number;
    doublePulse: boolean;
    diveK: number;
    diveGuardK: number;
    leftK: number;
    rightK: number;
    sideK: number;
    takeoffPulse: boolean;
    action: string;
};

export class HeroAutoMotion {
    private readonly _quickControlTargetDisposers: Array<() => void> = [];
    conf: HeroAutoMotionConfig = this._createDefaultConfig();

    private readonly _autoInputDir = new Vector3();
    private readonly _manualInputDir = new Vector3();
    private readonly _finalInputDir = new Vector3();
    private readonly _debugAutoVector = new Vector3();
    private readonly _debugManualVector = new Vector3();
    private readonly _debugFinalVector = new Vector3();
    private readonly _debugRight = new Vector3();
    private readonly _debugForward = new Vector3();
    private readonly _frame: HeroAutoMotionFrame = {
        active: false,
        inputDir: this._finalInputDir,
        hasShift: false,
        takeoffPressed: false,
    };
    // Переиспользуемый кадр sequence: без аллокации объекта каждый кадр
    private readonly _sequenceFrame: HeroAutoMotionSequenceFrame = {
        active: false,
        phase: 0,
        cycle: 0,
        x: 0,
        y: 0,
        jumpK: 0,
        doublePulse: false,
        diveK: 0,
        diveGuardK: 1,
        leftK: 0,
        rightK: 0,
        sideK: 0,
        takeoffPulse: false,
        action: "off",
    };
    private readonly _debugVectors: HeroMotionDebugVector[] = [
        { key: "auto_input", vector: this._debugAutoVector, color: HERO_DEBUG_COLORS.autoInput, radius: 0.0019 },
        { key: "manual_input", vector: this._debugManualVector, color: HERO_DEBUG_COLORS.manualInput, radius: 0.0018 },
        { key: "final_input", vector: this._debugFinalVector, color: HERO_DEBUG_COLORS.finalInput, radius: 0.0022 },
    ];
    private readonly _runtime = {
        enabled: 0,
        debug: 0,
        mix_manual: 0,
        elapsed: 0,
        auto_x: 0,
        auto_y: 0,
        auto_z: 0,
        manual_x: 0,
        manual_y: 0,
        manual_z: 0,
        final_x: 0,
        final_y: 0,
        final_z: 0,
        final_len: 0,
        ramp_k: 0,
        speed_target: 0,
        takeoff_pulse: 0,
        manual_down_k: 0,
        seq_enabled: 0,
        seq_phase: 0,
        seq_cycle: 0,
        seq_action: "off",
        seq_jump_k: 0,
        seq_double_pulse: 0,
        seq_dive_k: 0,
        seq_dive_guard_k: 1,
        seq_left_k: 0,
        seq_right_k: 0,
        seq_side_k: 0,
    };
    private _forwardCurveControl: CustomBezierControl | null = null;
    private _sequenceVerticalCurveControl: CustomBezierControl | null = null;
    private _sequenceHorizontalCurveControl: CustomBezierControl | null = null;
    private _enabledPrev = false;
    private _elapsed = 0;
    private _lastSequenceJumpCycle = -1;
    private _lastSequenceDoubleJumpCycle = -1;

    constructor() {
        const source = options.Read("hero_auto_motion", this.conf, true);
        this._applyConfig(source);
        this.refresh(false);
    }

    initGUI(rootFolder: FolderApi) {
        const folder = rootFolder.addFolder({
            title: "Auto Motion · Debug",
            expanded: false,
        });

        const onChange = () => {
            this.refresh(true);
        };

        const enabledBinding = folder.addInput(this.conf, "enabled", { label: "enabled" }).on("change", onChange);
		addConfigEnableBinding({
			folder,
			model: this.conf as unknown as Record<string, any>,
			key: "enabled",
			onChange,
			tooltip: "Включает виртуальный ввод Auto Motion для автоматического движения Hero",
			sourceBinding: enabledBinding,
        });
        folder.addInput(this.conf, "mix_manual", { label: "mix_manual" }).on("change", onChange);
        folder.addInput(this.conf, "takeoff_on_enable", { label: "takeoff" }).on("change", onChange);
        addConfigDescriptionList({
            folder,
            expanded: false,
            model: this._runtime,
            monitors: [
                { key: "enabled", label: "enabled", format: (v: number) => Number(v || 0).toFixed(0) },
                { key: "debug", label: "debug", format: (v: number) => Number(v || 0).toFixed(0) },
                { key: "mix_manual", label: "mix", format: (v: number) => Number(v || 0).toFixed(0) },
                { key: "elapsed", label: "time", format: (v: number) => Number(v || 0).toFixed(2) },
                { key: "auto_z", label: "auto_z", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "manual_x", label: "manual_x", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "manual_y", label: "manual_y", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "manual_z", label: "manual_z", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "final_x", label: "final_x", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "final_y", label: "final_y", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "final_z", label: "final_z", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "final_len", label: "final_len", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "speed_target", label: "speed", format: (v: number) => Number(v || 0).toFixed(3) },
            ],
            items: [
                {
                    name: "enabled",
                    desc: "Включает авто-ввод героя. Это не MorphMesh speed: слой генерирует команду управления, а скорость берется из Hero/Motion.",
                },
                {
                    name: "mix_manual",
                    desc: "Если включено, ручной input складывается с auto input. Итоговый final input дальше ограничивает и превращает в скорость Hero/Motion.",
                },
                {
                    name: "takeoff",
                    desc: "При первом включении отправляет один импульс взлета, как нажатие Space. Повторяется только после выключения и нового включения.",
                },
                {
                    name: "auto/manual/final",
                    desc: "Debug-значения: auto создаёт Auto Motion, manual приходит с клавиатуры/внешнего input, final уходит в HeroMotion.",
                    legend: HERO_AUTO_MOTION_DEBUG_LEGEND,
                },
                {
                    name: "auto_z",
                    desc: "Текущая нормализованная команда вперед: 0 нет команды, 1 полный forward input.",
                },
                {
                    name: "speed",
                    desc: "Оценка целевой скорости команды. Значение считается из `Abilities / Cruise Speed / max_speed`.",
                },
            ],
        });
        addConfigDebugToggle({
            folder,
            model: this.conf as unknown as Record<string, any>,
            key: "debug",
            title: "D",
            tooltip: "Auto Motion debug vectors",
            legend: HERO_AUTO_MOTION_DEBUG_LEGEND,
            onChange,
        });
        addConfigResetButton({
            folder,
            target: this.conf as unknown as Record<string, any>,
            getDefaults: () => this._createDefaultConfig() as unknown as Record<string, any>,
            tooltip: "Reset Auto Motion debug input",
            onReset: () => this.refresh(true),
        });

        const forwardFolder = folder.addFolder({
            title: "Forward",
            expanded: true,
        });
        const forwardBinding = forwardFolder.addInput(this.conf.forward, "enabled", { label: "enabled" }).on("change", onChange);
		addConfigEnableBinding({
            folder: forwardFolder,
            model: this.conf.forward as unknown as Record<string, any>,
            key: "enabled",
            onChange,
			tooltip: "Включает автоматическую подачу движения вперёд",
			sourceBinding: forwardBinding,
        });
        (forwardFolder as any).addInput(this.conf.forward, "ramp_t", {
            label: "ramp_t",
            min: 0,
            max: 6,
            step: 0.01,
        }).on("change", onChange);
        this._forwardCurveControl = addCustomBezierControl({
            folder: forwardFolder,
            model: this.conf.forward as unknown as Record<string, any>,
            curveKey: "curve",
            presetKey: "curve_preset",
            labelPreset: "curve",
            labelCurve: "curve4",
            onChange,
        });
        addConfigDescriptionList({
            folder: forwardFolder,
            expanded: false,
            model: this._runtime,
            monitors: [
                { key: "ramp_k", label: "ramp_k", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "takeoff_pulse", label: "pulse", format: (v: number) => Number(v || 0).toFixed(0) },
                { key: "manual_down_k", label: "down_k", format: (v: number) => Number(v || 0).toFixed(2) },
            ],
            items: [
                {
                    name: "enabled",
                    desc: "Разрешает автоматическую команду вперед внутри Auto Motion.",
                },
                {
                    name: "down_k",
                    desc: "Ослабление auto-forward от ручного Ctrl/down: 0 — авто-полёт полный, 1 — auto forward полностью снят ради посадки/снижения.",
                },
                {
                    name: "ramp_t",
                    desc: "Интервал времени в секундах: до min команда 0, между min/max команда набирается по curve, после max команда 1.",
                },
                {
                    name: "curve / curve4",
                    desc: "Кривая плавности набора input_z внутри ramp_t. Скорость движения не дублируется, ее задает Motion.",
                },
                {
                    name: "ramp_k",
                    desc: "Текущее значение прогресса интервала перед применением curve.",
                },
            ],
        });
        addConfigResetButton({
            folder: forwardFolder,
            target: this.conf.forward as unknown as Record<string, any>,
            getDefaults: () => this._createDefaultConfig().forward as unknown as Record<string, any>,
            tooltip: "Reset Auto Motion Forward",
            onReset: onChange,
        });

        const sequenceFolder = folder.addFolder({
            title: "Sequence",
            expanded: false,
        });
        const sequenceBinding = sequenceFolder.addInput(this.conf.sequence, "enabled", { label: "enabled" }).on("change", onChange);
		addConfigEnableBinding({
            folder: sequenceFolder,
            model: this.conf.sequence as unknown as Record<string, any>,
            key: "enabled",
            onChange,
			tooltip: "Включает повторяемый сценарий виртуального ввода",
			sourceBinding: sequenceBinding,
        });
        sequenceFolder.addInput(this.conf.sequence, "loop", { label: "loop" }).on("change", onChange);
        sequenceFolder.addInput(this.conf.sequence, "cycle_t", { label: "cycle_t", min: 0.25, max: 30, step: 0.01 }).on("change", onChange);
        sequenceFolder.addInput(this.conf.sequence, "edge_t", { label: "edge_t", min: 0, max: 2, step: 0.01 }).on("change", onChange);
        addConfigDescriptionList({
            folder: sequenceFolder,
            expanded: false,
            model: this._runtime,
            monitors: [
                { key: "seq_enabled", label: "enabled", format: (v: number) => Number(v || 0).toFixed(0) },
                { key: "seq_phase", label: "phase", format: (v: number) => Number(v || 0).toFixed(2) },
                { key: "seq_cycle", label: "cycle", format: (v: number) => Number(v || 0).toFixed(0) },
                { key: "seq_action", label: "action" },
            ],
            items: [
                {
                    name: "enabled / loop",
                    desc: "Включает повторяемый сценарий виртуального ввода. Если loop выключен, сценарий останавливается на конце cycle_t.",
                },
                {
                    name: "cycle_t",
                    desc: "Длительность одного цикла в секундах: внутри него задаются интервалы jump/dive/left/right.",
                },
                {
                    name: "edge_t",
                    desc: "Время мягкого входа/выхода interval-действий. Не меняет физику, только auto input.",
                },
                {
                    name: "action",
                    desc: "Текущий участок сценария: fly, jump, double, dive, left/right или их сочетание.",
                },
            ],
        });
        addConfigResetButton({
            folder: sequenceFolder,
            target: this.conf.sequence as unknown as Record<string, any>,
            getDefaults: () => this._createDefaultConfig().sequence as unknown as Record<string, any>,
            tooltip: "Reset Auto Motion Sequence",
            onReset: onChange,
        });

        const vertical = this.conf.sequence.vertical;
        const sequenceVerticalFolder = sequenceFolder.addFolder({
            title: "Vertical",
            expanded: true,
        });
        const verticalBinding = sequenceVerticalFolder.addInput(vertical, "enabled", { label: "enabled" }).on("change", onChange);
		addConfigEnableBinding({
            folder: sequenceVerticalFolder,
            model: vertical as unknown as Record<string, any>,
            key: "enabled",
            onChange,
			tooltip: "Включает вертикальные команды jump, double jump и dive сценария",
			sourceBinding: verticalBinding,
        });
        const jumpBinding = sequenceVerticalFolder.addInput(vertical, "jump_enabled", { label: "jump" }).on("change", onChange);
        (sequenceVerticalFolder as any).addInput(vertical, "jump_hold", {
            label: "jump_hold",
            min: 0,
            max: 30,
            step: 0.01,
        }).on("change", onChange);
        sequenceVerticalFolder.addInput(vertical, "jump_power", { label: "jump_power", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        const doubleJumpBinding = sequenceVerticalFolder.addInput(vertical, "double_jump_enabled", { label: "double" }).on("change", onChange);
        sequenceVerticalFolder.addInput(vertical, "double_jump_t", { label: "double_t", min: 0, max: 30, step: 0.01 }).on("change", onChange);
        const diveBinding = sequenceVerticalFolder.addInput(vertical, "dive_enabled", { label: "dive" }).on("change", onChange);
        (sequenceVerticalFolder as any).addInput(vertical, "dive_hold", {
            label: "dive_hold",
            min: 0,
            max: 30,
            step: 0.01,
        }).on("change", onChange);
        sequenceVerticalFolder.addInput(vertical, "dive_power", { label: "dive_power", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        sequenceVerticalFolder.addInput(vertical, "dive_guard_h", { label: "guard_h", min: 0, max: 5, step: 0.01 }).on("change", onChange);
        sequenceVerticalFolder.addInput(vertical, "dive_full_h", { label: "full_h", min: 0, max: 8, step: 0.01 }).on("change", onChange);
        this._sequenceVerticalCurveControl = addCustomBezierControl({
            folder: sequenceVerticalFolder,
            model: vertical as unknown as Record<string, any>,
            curveKey: "curve",
            presetKey: "curve_preset",
            labelPreset: "curve",
            labelCurve: "curve4",
            onChange,
        });
        addConfigDescriptionList({
            folder: sequenceVerticalFolder,
            expanded: false,
            model: this._runtime,
            monitors: [
                { key: "seq_jump_k", label: "jump_k", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "seq_double_pulse", label: "double", format: (v: number) => Number(v || 0).toFixed(0) },
                { key: "seq_dive_k", label: "dive_k", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "seq_dive_guard_k", label: "guard_k", format: (v: number) => Number(v || 0).toFixed(3) },
            ],
            items: [
                {
                    name: "jump_hold",
                    desc: "Interval, где Auto Motion удерживает auto_y вверх. В начале interval отправляется Space-pulse.",
                },
                {
                    name: "double_t",
                    desc: "Время второго Space-pulse внутри цикла. HeroMotion сам решает, будет ли это double jump/air lift.",
                },
                {
                    name: "dive_hold",
                    desc: "Interval, где Auto Motion удерживает auto_y вниз как Ctrl/down для затяжного падения.",
                },
                {
                    name: "guard_h / full_h",
                    desc: "Защита от врезания в землю: ниже guard_h auto-dive выключен, к full_h выходит на полную силу.",
                },
            ],
        });
        addConfigResetButton({
            folder: sequenceVerticalFolder,
            target: vertical as unknown as Record<string, any>,
            getDefaults: () => this._createDefaultConfig().sequence.vertical as unknown as Record<string, any>,
            tooltip: "Reset Auto Motion Vertical",
            onReset: onChange,
        });

        const horizontal = this.conf.sequence.horizontal;
        const sequenceHorizontalFolder = sequenceFolder.addFolder({
            title: "Horizontal",
            expanded: true,
        });
        const horizontalBinding = sequenceHorizontalFolder.addInput(horizontal, "enabled", { label: "enabled" }).on("change", onChange);
		addConfigEnableBinding({
            folder: sequenceHorizontalFolder,
            model: horizontal as unknown as Record<string, any>,
            key: "enabled",
            onChange,
			tooltip: "Включает горизонтальные команды left и right сценария",
			sourceBinding: horizontalBinding,
        });
        sequenceHorizontalFolder.addInput(horizontal, "left_enabled", { label: "left" }).on("change", onChange);
        (sequenceHorizontalFolder as any).addInput(horizontal, "left_hold", {
            label: "left_hold",
            min: 0,
            max: 30,
            step: 0.01,
        }).on("change", onChange);
        sequenceHorizontalFolder.addInput(horizontal, "right_enabled", { label: "right" }).on("change", onChange);
        (sequenceHorizontalFolder as any).addInput(horizontal, "right_hold", {
            label: "right_hold",
            min: 0,
            max: 30,
            step: 0.01,
        }).on("change", onChange);
        sequenceHorizontalFolder.addInput(horizontal, "side_power", { label: "side_power", min: 0, max: 1, step: 0.01 }).on("change", onChange);
        this._sequenceHorizontalCurveControl = addCustomBezierControl({
            folder: sequenceHorizontalFolder,
            model: horizontal as unknown as Record<string, any>,
            curveKey: "curve",
            presetKey: "curve_preset",
            labelPreset: "curve",
            labelCurve: "curve4",
            onChange,
        });
        addConfigDescriptionList({
            folder: sequenceHorizontalFolder,
            expanded: false,
            model: this._runtime,
            monitors: [
                { key: "seq_left_k", label: "left_k", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "seq_right_k", label: "right_k", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "seq_side_k", label: "side_k", format: (v: number) => Number(v || 0).toFixed(3) },
            ],
            items: [
                {
                    name: "left_hold / right_hold",
                    desc: "Intervals бокового auto_x. Левый даёт -X, правый +X, оба смешиваются с ручным input.",
                },
                {
                    name: "side_power",
                    desc: "Максимальная сила auto_x до общего clamp в HeroMotion.",
                },
                {
                    name: "curve / edge_t",
                    desc: "Кривая и edge_t задают мягкий вход/выход бокового действия.",
                },
            ],
        });
        addConfigResetButton({
            folder: sequenceHorizontalFolder,
            target: horizontal as unknown as Record<string, any>,
            getDefaults: () => this._createDefaultConfig().sequence.horizontal as unknown as Record<string, any>,
            tooltip: "Reset Auto Motion Horizontal",
            onReset: onChange,
        });

        this.disposeQuickControlTargets();
        const registerTarget = (
            id: SunFlyQuickControlTargetId,
            ancestors: FolderApi[],
            target: { element: HTMLElement },
        ) => {
            this._quickControlTargetDisposers.push(registerSunFlyQuickControlTarget(id, {
                root: options.gui as unknown as FolderApi,
                ancestors,
                target,
            }));
        };
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.autoMotionEnabled, [rootFolder, folder], enabledBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.autoMotionForward, [rootFolder, folder, forwardFolder], forwardBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.autoMotionSequence, [rootFolder, folder, sequenceFolder], sequenceBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.autoMotionVertical, [rootFolder, folder, sequenceFolder, sequenceVerticalFolder], verticalBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.autoMotionJump, [rootFolder, folder, sequenceFolder, sequenceVerticalFolder], jumpBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.autoMotionDoubleJump, [rootFolder, folder, sequenceFolder, sequenceVerticalFolder], doubleJumpBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.autoMotionDive, [rootFolder, folder, sequenceFolder, sequenceVerticalFolder], diveBinding);
        registerTarget(SUNFLY_QUICK_CONTROL_TARGETS.autoMotionHorizontal, [rootFolder, folder, sequenceFolder, sequenceHorizontalFolder], horizontalBinding);
    }

    disposeQuickControlTargets() {
        this._quickControlTargetDisposers.splice(0).forEach((dispose) => dispose());
    }

    update({ delta, manualInputDir, manualHasShift, heroMotionConfig, heightAboveSurface = Infinity }: HeroAutoMotionUpdateArgs) {
        const enabled = this.conf.enabled === true;
        const justEnabled = enabled && !this._enabledPrev;
        this._enabledPrev = enabled;
        this._manualInputDir.copy(manualInputDir);

        if (!enabled) {
            this._elapsed = 0;
            this._lastSequenceJumpCycle = -1;
            this._lastSequenceDoubleJumpCycle = -1;
            this._autoInputDir.set(0, 0, 0);
            this._finalInputDir.copy(this._manualInputDir);
            this._syncRuntime(0, 0, 0, false);
            this._syncSequenceRuntime(null);
            this._frame.active = false;
            this._frame.hasShift = manualHasShift;
            this._frame.takeoffPressed = false;
            return this._frame;
        }

        if (justEnabled) {
            this._elapsed = 0;
            this._lastSequenceJumpCycle = -1;
            this._lastSequenceDoubleJumpCycle = -1;
        } else {
            this._elapsed += Math.max(0, delta);
        }

        const rampK = this._getRampK(this._elapsed, this.conf.forward.ramp_t);
        let inputZ = this.conf.forward.enabled ? evalCurve(this.conf.forward.curve, rampK) : 0;
        // Ручной Ctrl/down просит посадку/снижение: авто-forward ослабляется, а не борется с ним.
        const manualDownK = Math.max(0, Math.min(1, -this._manualInputDir.y));
        inputZ *= 1 - manualDownK;
        const sequenceFrame = this._updateSequence(heightAboveSurface);
        const takeoffPressed = (justEnabled && this.conf.takeoff_on_enable === true)
            || sequenceFrame.takeoffPulse;

        this._autoInputDir.set(sequenceFrame.x, sequenceFrame.y, inputZ);
        if (this.conf.mix_manual) {
            this._finalInputDir.copy(this._autoInputDir).add(this._manualInputDir);
        } else {
            this._finalInputDir.copy(this._autoInputDir);
        }
        this._clampInputDir(this._finalInputDir);
        this._syncRuntime(1, rampK, this._getMotionCruiseSpeed(heroMotionConfig), takeoffPressed);
        this._runtime.manual_down_k = manualDownK;
        this._syncSequenceRuntime(sequenceFrame);

        this._frame.active = true;
        this._frame.hasShift = true;
        this._frame.takeoffPressed = takeoffPressed;
        return this._frame;
    }

    applyRuntimeConfig() {
        this._normalizeConfigInPlace();
    }

    refresh(save = true) {
        this.applyRuntimeConfig();
        this._forwardCurveControl?.sync();
        this._sequenceVerticalCurveControl?.sync();
        this._sequenceHorizontalCurveControl?.sync();
        if (save) {
            options.Set("hero_auto_motion", this.conf);
        }
    }

    applyQuickPatch(patch: HeroAutoMotionQuickPatch) {
        if (patch.enabled != null) this.conf.enabled = patch.enabled;
        if (patch.forward != null) this.conf.forward.enabled = patch.forward;
        if (patch.sequence != null) this.conf.sequence.enabled = patch.sequence;
        if (patch.vertical != null) this.conf.sequence.vertical.enabled = patch.vertical;
        if (patch.jump != null) this.conf.sequence.vertical.jump_enabled = patch.jump;
        if (patch.doubleJump != null) this.conf.sequence.vertical.double_jump_enabled = patch.doubleJump;
        if (patch.dive != null) this.conf.sequence.vertical.dive_enabled = patch.dive;
        if (patch.horizontal != null) this.conf.sequence.horizontal.enabled = patch.horizontal;
        this.refresh(true);
    }

    loadConfigFromOptions() {
        const source = options.Read("hero_auto_motion", this._createDefaultConfig(), true);
        this._applyConfig(this._createDefaultConfig());
        this._applyConfig(source);
        this._enabledPrev = false;
        this._elapsed = 0;
        this._lastSequenceJumpCycle = -1;
        this._lastSequenceDoubleJumpCycle = -1;
        this.refresh(false);
    }

    private _updateSequence(heightAboveSurface: number): HeroAutoMotionSequenceFrame {
        const sequence = this.conf.sequence;
        const cycleT = Math.max(0.25, sequence.cycle_t);
        const rawElapsed = Math.max(0, this._elapsed);
        const cycle = sequence.loop
            ? Math.floor(rawElapsed / cycleT)
            : 0;
        const phase = sequence.loop
            ? rawElapsed - cycle * cycleT
            : Math.min(rawElapsed, cycleT);
        const active = sequence.enabled === true && (sequence.loop || rawElapsed <= cycleT);
        const frame = this._sequenceFrame;
        frame.active = active;
        frame.phase = phase;
        frame.cycle = cycle;
        frame.x = 0;
        frame.y = 0;
        frame.jumpK = 0;
        frame.doublePulse = false;
        frame.diveK = 0;
        frame.diveGuardK = 1;
        frame.leftK = 0;
        frame.rightK = 0;
        frame.sideK = 0;
        frame.takeoffPulse = false;
        frame.action = active ? "fly" : "off";
        if (!active) {
            return frame;
        }

        const edgeT = Math.max(0, sequence.edge_t);
        const vertical = sequence.vertical;
        if (vertical.enabled) {
            if (vertical.jump_enabled) {
                frame.jumpK = this._intervalWeight(phase, vertical.jump_hold, edgeT, vertical.curve);
                if (frame.jumpK > 0) {
                    frame.y += Math.max(0, Math.min(1, vertical.jump_power)) * frame.jumpK;
                    frame.action = "jump";
                }
                const jumpPulseT = Math.max(0, Math.min(cycleT, vertical.jump_hold.min));
                if (this._shouldEmitCyclePulse(cycle, phase, jumpPulseT, "_lastSequenceJumpCycle")) {
                    frame.takeoffPulse = true;
                }
            }

            if (vertical.double_jump_enabled) {
                const doubleT = Math.max(0, Math.min(cycleT, vertical.double_jump_t));
                if (this._shouldEmitCyclePulse(cycle, phase, doubleT, "_lastSequenceDoubleJumpCycle")) {
                    frame.doublePulse = true;
                    frame.takeoffPulse = true;
                    frame.action = "double";
                }
            }

            if (vertical.dive_enabled) {
                const rawDiveK = this._intervalWeight(phase, vertical.dive_hold, edgeT, vertical.curve);
                frame.diveGuardK = this._heightGuardK(heightAboveSurface, vertical.dive_guard_h, vertical.dive_full_h);
                frame.diveK = rawDiveK * frame.diveGuardK;
                if (frame.diveK > 0) {
                    frame.y -= Math.max(0, Math.min(1, vertical.dive_power)) * frame.diveK;
                    frame.action = frame.action === "fly" ? "dive" : `${frame.action}+dive`;
                }
            }
        }

        const horizontal = sequence.horizontal;
        if (horizontal.enabled) {
            frame.leftK = horizontal.left_enabled
                ? this._intervalWeight(phase, horizontal.left_hold, edgeT, horizontal.curve)
                : 0;
            frame.rightK = horizontal.right_enabled
                ? this._intervalWeight(phase, horizontal.right_hold, edgeT, horizontal.curve)
                : 0;
            frame.sideK = Math.max(-1, Math.min(1, frame.rightK - frame.leftK));
            if (Math.abs(frame.sideK) > 0.0001) {
                frame.x += Math.max(0, Math.min(1, horizontal.side_power)) * frame.sideK;
                frame.action = frame.action === "fly"
                    ? (frame.sideK < 0 ? "left" : "right")
                    : `${frame.action}${frame.sideK < 0 ? "+left" : "+right"}`;
            }
        }

        frame.x = Math.max(-1, Math.min(1, frame.x));
        frame.y = Math.max(-1, Math.min(1, frame.y));
        return frame;
    }

    private _shouldEmitCyclePulse(
        cycle: number,
        phase: number,
        eventT: number,
        key: "_lastSequenceJumpCycle" | "_lastSequenceDoubleJumpCycle",
    ) {
        if (this[key] === cycle) return false;
        if (phase + 0.0001 < eventT) return false;
        this[key] = cycle;
        return true;
    }

    private _intervalWeight(phase: number, interval: HeroAutoMotionInterval, edgeT: number, curve: Curve4) {
        const min = Math.max(0, Number(interval?.min) || 0);
        const max = Math.max(min, Number(interval?.max) || min);
        if (max <= min + 0.0001) return 0;
        if (phase < min || phase > max) return 0;

        const duration = max - min;
        const edge = Math.max(0, Math.min(edgeT, duration * 0.5));
        if (edge <= 0.0001) return 1;
        if (phase < min + edge) {
            return evalCurve(curve, (phase - min) / edge);
        }
        if (phase > max - edge) {
            return evalCurve(curve, (max - phase) / edge);
        }
        return 1;
    }

    private _heightGuardK(height: number, guardH: number, fullH: number) {
        const safeHeight = Number.isFinite(height) ? Math.max(0, height) : Infinity;
        const minH = Math.max(0, Number(guardH) || 0);
        const maxH = Math.max(minH + 0.0001, Number(fullH) || minH + 0.0001);
        if (safeHeight <= minH) return 0;
        if (safeHeight >= maxH) return 1;
        const t = (safeHeight - minH) / (maxH - minH);
        return t * t * (3 - 2 * t);
    }

    private _syncSequenceRuntime(frame: HeroAutoMotionSequenceFrame | null) {
        if (!frame) {
            this._runtime.seq_enabled = 0;
            this._runtime.seq_phase = 0;
            this._runtime.seq_cycle = 0;
            this._runtime.seq_action = "off";
            this._runtime.seq_jump_k = 0;
            this._runtime.seq_double_pulse = 0;
            this._runtime.seq_dive_k = 0;
            this._runtime.seq_dive_guard_k = 1;
            this._runtime.seq_left_k = 0;
            this._runtime.seq_right_k = 0;
            this._runtime.seq_side_k = 0;
            return;
        }

        this._runtime.seq_enabled = frame.active ? 1 : 0;
        this._runtime.seq_phase = frame.phase;
        this._runtime.seq_cycle = frame.cycle;
        this._runtime.seq_action = frame.action;
        this._runtime.seq_jump_k = frame.jumpK;
        this._runtime.seq_double_pulse = frame.doublePulse ? 1 : 0;
        this._runtime.seq_dive_k = frame.diveK;
        this._runtime.seq_dive_guard_k = frame.diveGuardK;
        this._runtime.seq_left_k = frame.leftK;
        this._runtime.seq_right_k = frame.rightK;
        this._runtime.seq_side_k = frame.sideK;
    }

    isDebugVisible() {
        return this.conf.debug === true;
    }

    getDebugVectors(camera: Camera) {
        if (!this.isDebugVisible()) return [];
        this._inputToWorldVector(this._autoInputDir, camera, this._debugAutoVector, 0.34);
        this._inputToWorldVector(this._manualInputDir, camera, this._debugManualVector, 0.28);
        this._inputToWorldVector(this._finalInputDir, camera, this._debugFinalVector, 0.44);
        return this._debugVectors;
    }

    private _syncRuntime(enabled: number, rampK: number, cruiseSpeed: number, takeoffPressed: boolean) {
        this._runtime.enabled = enabled;
        this._runtime.debug = this.conf.debug ? 1 : 0;
        this._runtime.mix_manual = this.conf.mix_manual ? 1 : 0;
        this._runtime.elapsed = enabled ? this._elapsed : 0;
        this._runtime.auto_x = this._autoInputDir.x;
        this._runtime.auto_y = this._autoInputDir.y;
        this._runtime.auto_z = this._autoInputDir.z;
        this._runtime.manual_x = this._manualInputDir.x;
        this._runtime.manual_y = this._manualInputDir.y;
        this._runtime.manual_z = this._manualInputDir.z;
        this._runtime.final_x = this._finalInputDir.x;
        this._runtime.final_y = this._finalInputDir.y;
        this._runtime.final_z = this._finalInputDir.z;
        this._runtime.final_len = this._finalInputDir.length();
        this._runtime.ramp_k = rampK;
        const horizontalInput = Math.sqrt(
            this._finalInputDir.x * this._finalInputDir.x
            + this._finalInputDir.z * this._finalInputDir.z,
        );
        this._runtime.speed_target = Math.max(0, Math.min(1, horizontalInput)) * cruiseSpeed;
        this._runtime.takeoff_pulse = takeoffPressed ? 1 : 0;
    }

    private _inputToWorldVector(input: Vector3, camera: Camera, out: Vector3, scale: number) {
        this._debugRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
        this._debugRight.y = 0;
        if (this._debugRight.lengthSq() <= 0.000001) {
            this._debugRight.set(1, 0, 0);
        } else {
            this._debugRight.normalize();
        }

        this._debugForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
        this._debugForward.y = 0;
        if (this._debugForward.lengthSq() <= 0.000001) {
            this._debugForward.set(0, 0, 1);
        } else {
            this._debugForward.normalize();
        }

        out.set(0, 0, 0);
        out.addScaledVector(this._debugRight, input.x);
        out.addScaledVector(this._debugForward, input.z);
        out.y += input.y;
        if (out.lengthSq() > 1) {
            out.normalize();
        }
        out.multiplyScalar(scale);
        return out;
    }

    private _clampInputDir(input: Vector3) {
        input.x = Math.max(-1, Math.min(1, input.x));
        input.y = Math.max(-1, Math.min(1, input.y));
        input.z = Math.max(-1, Math.min(1, input.z));
        return input;
    }

    private _getMotionCruiseSpeed(config: HeroMotionConfig) {
        return Math.max(0, Number(config.motion?.cruise?.max_speed ?? config.move.move_speed) || 0);
    }

    private _getRampK(elapsed: number, interval: HeroAutoMotionInterval) {
        const min = Math.max(0, Number(interval?.min) || 0);
        const max = Math.max(min, Number(interval?.max) || min);
        if (elapsed <= min) return 0;
        if (max <= min + 0.0001) return 1;
        if (elapsed >= max) return 1;
        return Math.max(0, Math.min(1, (elapsed - min) / (max - min)));
    }

    private _createDefaultConfig(): HeroAutoMotionConfig {
        return {
            enabled: false,
            debug: false,
            mix_manual: true,
            takeoff_on_enable: true,
            forward: {
                enabled: true,
                ramp_t: { min: 0, max: 0.85 },
                curve: cloneCurve(CURVE_PRESETS.ease_in_out),
                curve_preset: "ease_in_out",
            },
            sequence: {
                enabled: false,
                loop: true,
                cycle_t: 9,
                edge_t: 0.22,
                vertical: {
                    enabled: true,
                    jump_enabled: true,
                    jump_hold: { min: 0.5, max: 1.45 },
                    jump_power: 1,
                    double_jump_enabled: true,
                    double_jump_t: 1.1,
                    dive_enabled: true,
                    dive_hold: { min: 4.2, max: 5.5 },
                    dive_power: 1,
                    dive_guard_h: 0.45,
                    dive_full_h: 1.4,
                    curve: cloneCurve(CURVE_PRESETS.ease_in_out),
                    curve_preset: "ease_in_out",
                },
                horizontal: {
                    enabled: true,
                    left_enabled: true,
                    left_hold: { min: 2.0, max: 3.0 },
                    right_enabled: true,
                    right_hold: { min: 6.1, max: 7.1 },
                    side_power: 0.45,
                    curve: cloneCurve(CURVE_PRESETS.ease_in_out),
                    curve_preset: "ease_in_out",
                },
            },
        };
    }

    private _applyConfig(source: any) {
        if (!source || typeof source !== "object") return;

        if ("enabled" in source) this.conf.enabled = source.enabled === true;
        if ("debug" in source) this.conf.debug = source.debug === true;
        if ("mix_manual" in source) this.conf.mix_manual = source.mix_manual !== false;
        if ("takeoff_on_enable" in source) this.conf.takeoff_on_enable = source.takeoff_on_enable !== false;

        const forward = source.forward;
        if (forward && typeof forward === "object") {
            if ("enabled" in forward) this.conf.forward.enabled = forward.enabled !== false;
            if (forward.ramp_t && typeof forward.ramp_t === "object") {
                this._applyIntervalConfig(this.conf.forward.ramp_t, forward.ramp_t);
            }
            if ("curve" in forward) {
                this.conf.forward.curve = curveFromUnknown(forward.curve, this.conf.forward.curve);
            }
            if ("curve_preset" in forward) {
                this.conf.forward.curve_preset = this._getCurvePreset(forward.curve_preset, this.conf.forward.curve_preset);
            }
        }

        const sequence = source.sequence;
        if (sequence && typeof sequence === "object") {
            if ("enabled" in sequence) this.conf.sequence.enabled = sequence.enabled === true;
            if ("loop" in sequence) this.conf.sequence.loop = sequence.loop !== false;
            if ("cycle_t" in sequence) this.conf.sequence.cycle_t = Number(sequence.cycle_t);
            if ("edge_t" in sequence) this.conf.sequence.edge_t = Number(sequence.edge_t);

            const vertical = sequence.vertical;
            if (vertical && typeof vertical === "object") {
                const target = this.conf.sequence.vertical;
                if ("enabled" in vertical) target.enabled = vertical.enabled !== false;
                if ("jump_enabled" in vertical) target.jump_enabled = vertical.jump_enabled !== false;
                if (vertical.jump_hold && typeof vertical.jump_hold === "object") {
                    this._applyIntervalConfig(target.jump_hold, vertical.jump_hold);
                }
                if ("jump_power" in vertical) target.jump_power = Number(vertical.jump_power);
                if ("double_jump_enabled" in vertical) target.double_jump_enabled = vertical.double_jump_enabled !== false;
                if ("double_jump_t" in vertical) target.double_jump_t = Number(vertical.double_jump_t);
                if ("dive_enabled" in vertical) target.dive_enabled = vertical.dive_enabled !== false;
                if (vertical.dive_hold && typeof vertical.dive_hold === "object") {
                    this._applyIntervalConfig(target.dive_hold, vertical.dive_hold);
                }
                if ("dive_power" in vertical) target.dive_power = Number(vertical.dive_power);
                if ("dive_guard_h" in vertical) target.dive_guard_h = Number(vertical.dive_guard_h);
                if ("dive_full_h" in vertical) target.dive_full_h = Number(vertical.dive_full_h);
                if ("curve" in vertical) target.curve = curveFromUnknown(vertical.curve, target.curve);
                if ("curve_preset" in vertical) {
                    target.curve_preset = this._getCurvePreset(vertical.curve_preset, target.curve_preset);
                }
            }

            const horizontal = sequence.horizontal;
            if (horizontal && typeof horizontal === "object") {
                const target = this.conf.sequence.horizontal;
                if ("enabled" in horizontal) target.enabled = horizontal.enabled !== false;
                if ("left_enabled" in horizontal) target.left_enabled = horizontal.left_enabled !== false;
                if (horizontal.left_hold && typeof horizontal.left_hold === "object") {
                    this._applyIntervalConfig(target.left_hold, horizontal.left_hold);
                }
                if ("right_enabled" in horizontal) target.right_enabled = horizontal.right_enabled !== false;
                if (horizontal.right_hold && typeof horizontal.right_hold === "object") {
                    this._applyIntervalConfig(target.right_hold, horizontal.right_hold);
                }
                if ("side_power" in horizontal) target.side_power = Number(horizontal.side_power);
                if ("curve" in horizontal) target.curve = curveFromUnknown(horizontal.curve, target.curve);
                if ("curve_preset" in horizontal) {
                    target.curve_preset = this._getCurvePreset(horizontal.curve_preset, target.curve_preset);
                }
            }
        }
    }

    private _normalizeConfigInPlace() {
        this.conf.enabled = this.conf.enabled === true;
        this.conf.debug = this.conf.debug === true;
        this.conf.mix_manual = this.conf.mix_manual !== false;
        this.conf.takeoff_on_enable = this.conf.takeoff_on_enable !== false;
        this.conf.forward.enabled = this.conf.forward.enabled !== false;
        this._normalizeIntervalConfig(this.conf.forward.ramp_t, 0, 0.85, 0, 60);
        this.conf.forward.curve = curveFromUnknown(this.conf.forward.curve, CURVE_PRESETS.ease_in_out);
        this.conf.forward.curve_preset = this._getCurvePreset(this.conf.forward.curve_preset, "ease_in_out");

        if (this.conf.forward.curve_preset !== "custom") {
            const presetCurve = CURVE_PRESETS[this.conf.forward.curve_preset];
            if (presetCurve) {
                this.conf.forward.curve = cloneCurve(presetCurve);
            }
        }

        const sequence = this.conf.sequence;
        sequence.enabled = sequence.enabled === true;
        sequence.loop = sequence.loop !== false;
        sequence.cycle_t = this._readNumber(sequence.cycle_t, 9, 0.25, 120);
        sequence.edge_t = this._readNumber(sequence.edge_t, 0.22, 0, 10);

        const vertical = sequence.vertical;
        vertical.enabled = vertical.enabled !== false;
        vertical.jump_enabled = vertical.jump_enabled !== false;
        this._normalizeIntervalConfig(vertical.jump_hold, 0.5, 1.45, 0, sequence.cycle_t);
        vertical.jump_power = this._readNumber(vertical.jump_power, 1, 0, 1);
        vertical.double_jump_enabled = vertical.double_jump_enabled !== false;
        vertical.double_jump_t = this._readNumber(vertical.double_jump_t, 1.1, 0, sequence.cycle_t);
        vertical.dive_enabled = vertical.dive_enabled !== false;
        this._normalizeIntervalConfig(vertical.dive_hold, 4.2, 5.5, 0, sequence.cycle_t);
        vertical.dive_power = this._readNumber(vertical.dive_power, 1, 0, 1);
        vertical.dive_guard_h = this._readNumber(vertical.dive_guard_h, 0.45, 0, 30);
        vertical.dive_full_h = Math.max(
            vertical.dive_guard_h + 0.001,
            this._readNumber(vertical.dive_full_h, 1.4, 0, 30),
        );
        this._normalizeCurveConfig(vertical as unknown as Record<string, any>, "curve", "curve_preset", CURVE_PRESETS.ease_in_out);

        const horizontal = sequence.horizontal;
        horizontal.enabled = horizontal.enabled !== false;
        horizontal.left_enabled = horizontal.left_enabled !== false;
        this._normalizeIntervalConfig(horizontal.left_hold, 2, 3, 0, sequence.cycle_t);
        horizontal.right_enabled = horizontal.right_enabled !== false;
        this._normalizeIntervalConfig(horizontal.right_hold, 6.1, 7.1, 0, sequence.cycle_t);
        horizontal.side_power = this._readNumber(horizontal.side_power, 0.45, 0, 1);
        this._normalizeCurveConfig(horizontal as unknown as Record<string, any>, "curve", "curve_preset", CURVE_PRESETS.ease_in_out);
    }

    private _readNumber(value: unknown, fallback: number, min: number, max: number) {
        const n = Number(value);
        if (!Number.isFinite(n)) return fallback;
        return Math.max(min, Math.min(max, n));
    }

    private _applyIntervalConfig(target: HeroAutoMotionInterval, source: any) {
        target.min = Number(source?.min);
        target.max = Number(source?.max);
    }

    private _normalizeIntervalConfig(
        target: HeroAutoMotionInterval,
        minFallback: number,
        maxFallback: number,
        minLimit: number,
        maxLimit: number,
    ) {
        target.min = this._readNumber(target.min, minFallback, minLimit, maxLimit);
        target.max = this._readNumber(target.max, maxFallback, minLimit, maxLimit);
        if (target.max < target.min) {
            target.max = target.min;
        }
    }

    private _normalizeCurveConfig(
        model: Record<string, any>,
        curveKey: string,
        presetKey: string,
        fallback: Curve4,
    ) {
        model[curveKey] = curveFromUnknown(model[curveKey], fallback);
        model[presetKey] = this._getCurvePreset(model[presetKey], "ease_in_out");
        if (model[presetKey] !== "custom") {
            const presetCurve = CURVE_PRESETS[model[presetKey] as CurvePresetName];
            if (presetCurve) {
                model[curveKey] = cloneCurve(presetCurve);
            }
        }
    }

    private _getCurvePreset(value: unknown, fallback: CurvePresetName) {
        if (value === "custom") return "custom";
        if (typeof value === "string" && value in CURVE_PRESETS) {
            return value as CurvePresetName;
        }
        return fallback;
    }
}
