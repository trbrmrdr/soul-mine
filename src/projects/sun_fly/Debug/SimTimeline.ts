import { addConfigDescriptionList, addConfigEnableBinding, addConfigResetButton } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { TimelinePlayerUI } from "@soulmine/tp-menu/tweakpane/TimelinePlayerUI";

export type SimTimelineConfig = {
    enable: boolean;
    paused: boolean;
    time_scale: number;
    seek_t: number;
    warmup_steps: number;
    warmup_dt: number;
    auto_pause_seek: boolean;
    current_t: number;
    ui_enable: boolean;
    ui_seek_min: number;
    ui_seek_max: number;
    ui_scrub_step: number;
};

export type SimTimelineFrame = {
    elapsed: number;
    delta: number;
    warmupSteps: number;
    warmupDelta: number;
};

type SimTimelineGUIParams = {
    gui: any;
    canvasParent: HTMLElement | null;
    onSaveConfig: () => void;
    getGuiExpanded: () => boolean;
    getDefaults?: () => SimTimelineConfig;
};

export class SimTimeline {
    private _initialized = false;
    private _elapsed = 0;
    private _pendingWarmupSteps = 0;
    private _lastConsumedSeek = 0;
    private _timelinePlayer: TimelinePlayerUI | null = null;
    private _timelineFolder: any | null = null;
    private _timelineFolderExpanded = false;
    private _onSaveConfig: (() => void) | null = null;
    private _getGuiExpanded: (() => boolean) | null = null;

    constructor(private readonly _config: SimTimelineConfig) { }

    private _saveConfig() {
        this.normalizeConfig();
        this._onSaveConfig?.();
    }

    private _syncTimelinePlayerVisibility() {
        if (!this._timelinePlayer) return;
        const folderExpanded = (this._timelineFolder?.expanded === true) || this._timelineFolderExpanded;
        const guiExpanded = this._getGuiExpanded?.() === true;
        const visible = this._config.ui_enable && (folderExpanded || guiExpanded);
        this._timelinePlayer.setVisible(visible);
        this._timelinePlayer.sync();
    }

    normalizeConfig() {
        this._config.enable = this._config.enable === true;
        this._config.paused = this._config.paused === true;
        this._config.time_scale = Math.max(0, Number(this._config.time_scale) || 0);
        this._config.seek_t = Math.max(0, Number(this._config.seek_t) || 0);
        this._config.warmup_steps = Math.max(0, Math.floor(Number(this._config.warmup_steps) || 0));
        this._config.warmup_dt = Math.max(0.0001, Number(this._config.warmup_dt) || 0.016);
        this._config.auto_pause_seek = this._config.auto_pause_seek !== false;
        this._config.current_t = Math.max(0, Number(this._config.current_t) || 0);
        this._config.ui_enable = this._config.ui_enable !== false;
        this._config.ui_seek_min = Math.max(0, Number(this._config.ui_seek_min) || 0);
        this._config.ui_seek_max = Math.max(this._config.ui_seek_min + 0.01, Number(this._config.ui_seek_max) || 120);
        this._config.ui_scrub_step = Math.max(0.001, Number(this._config.ui_scrub_step) || 1);
    }

    initGUI({
        gui,
        canvasParent,
        onSaveConfig,
        getGuiExpanded,
        getDefaults,
    }: SimTimelineGUIParams) {
        if (!gui || this._timelineFolder) return;

        this._onSaveConfig = onSaveConfig;
        this._getGuiExpanded = getGuiExpanded;
        this.normalizeConfig();

        const timelineFolder = gui.addFolder({
            title: "Timeline",
            expanded: false,
        }).on("fold", (ev) => {
            this._timelineFolderExpanded = ev.expanded === true;
            this._syncTimelinePlayerVisibility();
        });

        this._timelineFolder = timelineFolder;
        this._timelineFolderExpanded = timelineFolder.expanded === true;

        const saveTimeline = () => this._saveConfig();

        const onTimelineEnableChange = () => {
            saveTimeline();
            this._syncTimelinePlayerVisibility();
        };
        const timelineEnabledBinding = timelineFolder.addInput(this._config, "enable", { label: "enable" }).on("change", onTimelineEnableChange);
        addConfigEnableBinding({
            folder: timelineFolder,
            model: this._config as unknown as Record<string, any>,
            key: "enable",
            onChange: onTimelineEnableChange,
            tooltip: "Включает запись кадров Simulation Timeline",
            sourceBinding: timelineEnabledBinding,
        });
        timelineFolder.addInput(this._config, "paused", { label: "paused" }).on("change", saveTimeline);
        timelineFolder.addInput(this._config, "time_scale", { label: "time_scale", min: 0, max: 4, step: 0.001 }).on("change", saveTimeline);
        timelineFolder.addInput(this._config, "seek_t", { label: "seek_t", min: 0, max: 100000, step: 0.01 }).on("change", (ev) => {
            this._config.enable = true;
            this.requestSeek(Number(ev.value) || 0);
            saveTimeline();
        });
        timelineFolder.addInput(this._config, "warmup_steps", { label: "warmup_n", min: 0, max: 128, step: 1 }).on("change", saveTimeline);
        timelineFolder.addInput(this._config, "warmup_dt", { label: "warmup_dt", min: 0.0001, max: 0.1, step: 0.0001 }).on("change", saveTimeline);
        timelineFolder.addInput(this._config, "auto_pause_seek", { label: "pause_seek" }).on("change", saveTimeline);
        timelineFolder.addInput(this._config, "ui_enable", { label: "ui_en" }).on("change", () => {
            saveTimeline();
            this._syncTimelinePlayerVisibility();
        });
        timelineFolder.addInput(this._config, "ui_seek_min", { label: "ui_t_min", min: 0, max: 100000, step: 0.1 }).on("change", saveTimeline);
        timelineFolder.addInput(this._config, "ui_seek_max", { label: "ui_t_max", min: 0.01, max: 100000, step: 0.1 }).on("change", saveTimeline);
        timelineFolder.addInput(this._config, "ui_scrub_step", { label: "ui_step", min: 0.001, max: 10, step: 0.001 }).on("change", saveTimeline);
        timelineFolder.addMonitor(this._config, "current_t", { label: "sim_t", readonly: true });
        timelineFolder.addButton({ title: "seek_apply" }).on("click", () => {
            this.requestSeek(this._config.seek_t);
            saveTimeline();
        });

        addConfigDescriptionList({
            folder: timelineFolder,
            expanded: false,
            items: [
                {
                    name: "enable",
                    desc: "Включает симуляционное время. Если false, приложение работает как раньше от системного clock.",
                },
                {
                    name: "paused",
                    desc: "Пауза симуляции. Время и все dt-зависимые системы останавливаются.",
                },
                {
                    name: "time_scale",
                    desc: "Масштаб времени симуляции.",
                },
                {
                    name: "seek_t",
                    desc: "Live-перемотка времени. Значение применяется сразу, в том числе на паузе.",
                },
                {
                    name: "warmup_n / warmup_dt",
                    desc: "Количество и шаг прогревочных sub-кадров для feedback-слоёв после seek.",
                },
                {
                    name: "pause_seek",
                    desc: "Автопауза сразу после seek для удобного осмотра.",
                },
                {
                    name: "ui_en / ui_t_min / ui_t_max / ui_step",
                    desc: "Кастомный нижний плеер: показать/скрыть, диапазон шкалы времени и шаг перемотки.",
                },
            ],
        });
        if (getDefaults) {
            addConfigResetButton({
                folder: timelineFolder,
                target: this._config as unknown as Record<string, any>,
                getDefaults: () => getDefaults() as unknown as Record<string, any>,
                tooltip: "Reset Timeline",
                onReset: () => {
                    this._saveConfig();
                    this._syncTimelinePlayerVisibility();
                },
            });
        }

        if (!this._timelinePlayer && canvasParent) {
            this._timelinePlayer = new TimelinePlayerUI(this._config, {
                onSeek: (timeSeconds: number) => {
                    this._config.enable = true;
                    this.requestSeek(timeSeconds);
                    this._saveConfig();
                },
                onSeekDelta: (deltaSeconds: number) => {
                    this._config.enable = true;
                    this.requestSeek(this._config.current_t + deltaSeconds);
                    this._saveConfig();
                },
                onTogglePause: () => {
                    this._config.enable = true;
                    this._config.paused = !this._config.paused;
                    this._saveConfig();
                },
            });
            this._timelinePlayer.attach(canvasParent);
        }

        this._syncTimelinePlayerVisibility();
    }

    syncUI() {
        this._syncTimelinePlayerVisibility();
    }

    disposeUI() {
        this._timelinePlayer?.dispose();
        this._timelinePlayer = null;
        this._timelineFolder = null;
        this._timelineFolderExpanded = false;
        this._onSaveConfig = null;
        this._getGuiExpanded = null;
    }

    requestSeek(timeSeconds: number) {
        this._elapsed = Math.max(0, Number(timeSeconds) || 0);
        this._config.seek_t = this._elapsed;
        this._config.current_t = this._elapsed;
        this._pendingWarmupSteps = Math.max(0, Math.floor(Number(this._config.warmup_steps) || 0));
        this._lastConsumedSeek = this._elapsed;
        this._initialized = true;
        if (this._config.auto_pause_seek) {
            this._config.paused = true;
        }
    }

    beginFrame(baseElapsed: number, baseDelta: number): SimTimelineFrame {
        this.normalizeConfig();

        if (!this._config.enable) {
            this._initialized = false;
            this._pendingWarmupSteps = 0;
            this._config.current_t = Math.max(0, Number(baseElapsed) || 0);
            this._config.seek_t = this._config.current_t;
            this._lastConsumedSeek = this._config.seek_t;
            return {
                elapsed: baseElapsed,
                delta: baseDelta,
                warmupSteps: 0,
                warmupDelta: 0,
            };
        }

        if (!this._initialized) {
            this._elapsed = Math.max(0, Number(this._config.seek_t) || 0);
            this._lastConsumedSeek = this._elapsed;
            this._initialized = true;
        }

        const requestedSeek = Math.max(0, Number(this._config.seek_t) || 0);
        if (Math.abs(requestedSeek - this._lastConsumedSeek) > 0.000001) {
            this._elapsed = requestedSeek;
            this._pendingWarmupSteps = Math.max(0, Math.floor(Number(this._config.warmup_steps) || 0));
            this._lastConsumedSeek = requestedSeek;
            if (this._config.auto_pause_seek) {
                this._config.paused = true;
            }
        }

        const safeBaseDelta = Math.max(0, Number(baseDelta) || 0);
        const safeScale = Math.max(0, Number(this._config.time_scale) || 0);
        const simDelta = this._config.paused ? 0 : safeBaseDelta * safeScale;
        this._elapsed += simDelta;

        this._config.current_t = this._elapsed;

        const warmupSteps = this._pendingWarmupSteps;
        this._pendingWarmupSteps = 0;
        const warmupDelta = Math.max(0.0001, Number(this._config.warmup_dt) || 0.016);

        return {
            elapsed: this._elapsed,
            delta: simDelta,
            warmupSteps,
            warmupDelta,
        };
    }
}
