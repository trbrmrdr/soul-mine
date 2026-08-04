export type TouchControlMode = "FLIGHT" | "CAMERA";
export type TouchControlsDeviceMode = "auto" | "desktop" | "touch";

export type TouchControlsConfig = {
    /** Автовыбор по возможностям устройства либо явный desktop/touch override. */
    deviceMode: TouchControlsDeviceMode;
    /** Роль первого свободного касания: движение или камера. */
    mode: TouchControlMode;
    /** Диаметр обоих плавающих joystick в CSS-пикселях. */
    joystickSize: number;
    /** Диаметр главной action-кнопки; остальные slots масштабируются от него. */
    actionButtonSize: number;
};

export const TOUCH_CONTROLS_CONFIG_DEFAULTS: Readonly<TouchControlsConfig> = Object.freeze({
    deviceMode: "auto",
    mode: "FLIGHT",
    joystickSize: 112,
    actionButtonSize: 64,
});

function clamp(value: unknown, min: number, max: number, fallback: number) {
    const number = Number(value);
    return Math.max(min, Math.min(max, Number.isFinite(number) ? number : fallback));
}

function hasTouchCapabilities(
    capabilities: {
        coarsePointer: boolean;
        maxTouchPoints: number;
    },
) {
    return capabilities.coarsePointer === true
        || Math.max(0, Number(capabilities.maxTouchPoints) || 0) > 0;
}

export function resolveTouchControlsVisibility(
    deviceMode: TouchControlsDeviceMode,
    displayMode: "AUTO" | "ON" | "OFF",
    capabilities: {
        coarsePointer: boolean;
        maxTouchPoints: number;
    },
) {
    if (displayMode === "OFF") return false;
    if (deviceMode === "desktop") return false;
    if (deviceMode === "touch") return true;
    if (displayMode === "ON") return true;
    return hasTouchCapabilities(capabilities);
}

/**
 * Нормализует объект на месте, чтобы BaseOptions, Tweakpane и runtime
 * продолжали владеть одной и той же ссылкой без копий конфигурации.
 */
export function normalizeTouchControlsConfig(
    source: Partial<TouchControlsConfig> | null | undefined,
): TouchControlsConfig {
    const target = source && typeof source === "object"
        ? source as TouchControlsConfig
        : {} as TouchControlsConfig;
    target.deviceMode = target.deviceMode === "desktop" || target.deviceMode === "touch"
        ? target.deviceMode
        : "auto";
    target.mode = target.mode === "CAMERA" ? "CAMERA" : "FLIGHT";
    target.joystickSize = Math.round(clamp(
        target.joystickSize,
        80,
        200,
        TOUCH_CONTROLS_CONFIG_DEFAULTS.joystickSize,
    ));
    target.actionButtonSize = Math.round(clamp(
        target.actionButtonSize,
        44,
        96,
        TOUCH_CONTROLS_CONFIG_DEFAULTS.actionButtonSize,
    ));
    return target;
}

export type TouchControlsConfigListener = (config: Readonly<TouchControlsConfig>) => void;

/**
 * Небольшой per-app signal поверх canonical BaseOptions.base.touchControls.
 * Он не хранит вторую конфигурацию и не опрашивается в render loop.
 */
export class TouchControlsSettings {
    readonly config: TouchControlsConfig;
    private readonly _listeners = new Set<TouchControlsConfigListener>();
    private readonly _persist: TouchControlsConfigListener | null;

    constructor(
        config: Partial<TouchControlsConfig> | null | undefined,
        persist: TouchControlsConfigListener | null = null,
    ) {
        this.config = normalizeTouchControlsConfig(config);
        this._persist = persist;
    }

    subscribe(listener: TouchControlsConfigListener, emitCurrent = true) {
        this._listeners.add(listener);
        if (emitCurrent) listener(this.config);
        return () => this._listeners.delete(listener);
    }

    publish(persist = false) {
        normalizeTouchControlsConfig(this.config);
        this._listeners.forEach((listener) => listener(this.config));
        if (persist) this._persist?.(this.config);
    }

    setMode(mode: TouchControlMode, persist = true) {
        const next = mode === "CAMERA" ? "CAMERA" : "FLIGHT";
        if (this.config.mode === next) return false;
        this.config.mode = next;
        this.publish(persist);
        return true;
    }
}

export default TouchControlsSettings;
