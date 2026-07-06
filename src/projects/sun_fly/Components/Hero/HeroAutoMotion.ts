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
} from "../../../../base/tweakpane/MotionCurve";
import { addConfigDebugToggle, addConfigDescriptionList, addCustomBezierControl, CustomBezierControl } from "../../../../base/tweakpane/TweakpaneTools";
import { HeroMotionConfig, HeroMotionDebugVector } from "./HeroMotionTypes";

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

export type HeroAutoMotionConfig = {
    enabled: boolean;
    debug: boolean;
    mix_manual: boolean;
    takeoff_on_enable: boolean;
    forward: HeroAutoMotionForwardConfig;
};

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
};

export class HeroAutoMotion {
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
    private readonly _debugVectors: HeroMotionDebugVector[] = [
        { key: "auto_input", vector: this._debugAutoVector, color: "#5eead4", radius: 0.0019 },
        { key: "manual_input", vector: this._debugManualVector, color: "#facc15", radius: 0.0018 },
        { key: "final_input", vector: this._debugFinalVector, color: "#ffffff", radius: 0.0022 },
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
    };
    private _forwardCurveControl: CustomBezierControl | null = null;
    private _enabledPrev = false;
    private _elapsed = 0;

    constructor() {
        const source = options.Read("hero_auto_motion", this.conf, true);
        this._applyConfig(source);
        this.refresh(false);
    }

    initGUI(rootFolder: FolderApi) {
        const folder = rootFolder.addFolder({
            title: "Auto Motion",
            expanded: false,
        });

        const onChange = () => {
            this.refresh(true);
        };

        folder.addInput(this.conf, "enabled", { label: "enabled" }).on("change", onChange);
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
                    desc: "Debug-значения: auto создаёт Auto Motion, manual приходит с клавиатуры/внешнего input, final уходит в HeroMotion. Цвета в сцене: auto #5eead4, manual #facc15, final #ffffff.",
                },
                {
                    name: "auto_z",
                    desc: "Текущая нормализованная команда вперед: 0 нет команды, 1 полный forward input.",
                },
                {
                    name: "speed",
                    desc: "Оценка целевой скорости команды. Значение считается из `Character motion / Cruise / max_speed`.",
                },
            ],
        });
        addConfigDebugToggle({
            folder,
            model: this.conf as unknown as Record<string, any>,
            key: "debug",
            title: "D",
            tooltip: "Auto Motion debug vectors",
            onChange,
        });

        const forwardFolder = folder.addFolder({
            title: "Forward",
            expanded: true,
        });
        forwardFolder.addInput(this.conf.forward, "enabled", { label: "enabled" }).on("change", onChange);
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
    }

    update({ delta, manualInputDir, manualHasShift, heroMotionConfig }: HeroAutoMotionUpdateArgs) {
        const enabled = this.conf.enabled === true;
        const justEnabled = enabled && !this._enabledPrev;
        this._enabledPrev = enabled;
        this._manualInputDir.copy(manualInputDir);

        if (!enabled) {
            this._elapsed = 0;
            this._autoInputDir.set(0, 0, 0);
            this._finalInputDir.copy(this._manualInputDir);
            this._syncRuntime(0, 0, 0, false);
            this._frame.active = false;
            this._frame.hasShift = manualHasShift;
            this._frame.takeoffPressed = false;
            return this._frame;
        }

        if (justEnabled) {
            this._elapsed = 0;
        } else {
            this._elapsed += Math.max(0, delta);
        }

        const rampK = this._getRampK(this._elapsed, this.conf.forward.ramp_t);
        let inputZ = this.conf.forward.enabled ? evalCurve(this.conf.forward.curve, rampK) : 0;
        // Ручной Ctrl/down просит посадку/снижение: авто-forward ослабляется, а не борется с ним.
        const manualDownK = Math.max(0, Math.min(1, -this._manualInputDir.y));
        inputZ *= 1 - manualDownK;
        const takeoffPressed = justEnabled && this.conf.takeoff_on_enable === true;

        this._autoInputDir.set(0, 0, inputZ);
        if (this.conf.mix_manual) {
            this._finalInputDir.copy(this._autoInputDir).add(this._manualInputDir);
        } else {
            this._finalInputDir.copy(this._autoInputDir);
        }
        this._clampInputDir(this._finalInputDir);
        this._syncRuntime(1, rampK, this._getMotionCruiseSpeed(heroMotionConfig), takeoffPressed);
        this._runtime.manual_down_k = manualDownK;

        this._frame.active = true;
        this._frame.hasShift = true;
        this._frame.takeoffPressed = takeoffPressed;
        return this._frame;
    }

    refresh(save = true) {
        this._normalizeConfigInPlace();
        this._forwardCurveControl?.sync();
        if (save) {
            options.Set("hero_auto_motion", this.conf);
        }
    }

    loadConfigFromOptions() {
        const source = options.Read("hero_auto_motion", this._createDefaultConfig(), true);
        this._applyConfig(this._createDefaultConfig());
        this._applyConfig(source);
        this._enabledPrev = false;
        this._elapsed = 0;
        this.refresh(false);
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
                this.conf.forward.ramp_t.min = Number(forward.ramp_t.min);
                this.conf.forward.ramp_t.max = Number(forward.ramp_t.max);
            }
            if ("curve" in forward) {
                this.conf.forward.curve = curveFromUnknown(forward.curve, this.conf.forward.curve);
            }
            if ("curve_preset" in forward) {
                this.conf.forward.curve_preset = this._getCurvePreset(forward.curve_preset, this.conf.forward.curve_preset);
            }
        }
    }

    private _normalizeConfigInPlace() {
        this.conf.enabled = this.conf.enabled === true;
        this.conf.debug = this.conf.debug === true;
        this.conf.mix_manual = this.conf.mix_manual !== false;
        this.conf.takeoff_on_enable = this.conf.takeoff_on_enable !== false;
        this.conf.forward.enabled = this.conf.forward.enabled !== false;
        this.conf.forward.ramp_t.min = this._readNumber(this.conf.forward.ramp_t.min, 0, 0, 60);
        this.conf.forward.ramp_t.max = this._readNumber(this.conf.forward.ramp_t.max, 0.85, 0, 60);
        if (this.conf.forward.ramp_t.max < this.conf.forward.ramp_t.min) {
            this.conf.forward.ramp_t.max = this.conf.forward.ramp_t.min;
        }
        this.conf.forward.curve = curveFromUnknown(this.conf.forward.curve, CURVE_PRESETS.ease_in_out);
        this.conf.forward.curve_preset = this._getCurvePreset(this.conf.forward.curve_preset, "ease_in_out");

        if (this.conf.forward.curve_preset !== "custom") {
            const presetCurve = CURVE_PRESETS[this.conf.forward.curve_preset];
            if (presetCurve) {
                this.conf.forward.curve = cloneCurve(presetCurve);
            }
        }
    }

    private _readNumber(value: unknown, fallback: number, min: number, max: number) {
        const n = Number(value);
        if (!Number.isFinite(n)) return fallback;
        return Math.max(min, Math.min(max, n));
    }

    private _getCurvePreset(value: unknown, fallback: CurvePresetName) {
        if (value === "custom") return "custom";
        if (typeof value === "string" && value in CURVE_PRESETS) {
            return value as CurvePresetName;
        }
        return fallback;
    }
}
