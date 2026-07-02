import { Hero } from "../../Hero/Hero";
import { HeroMotionAnimationState } from "../../Hero/HeroMotionTypes";
import { CharacterAnimationController } from "../CharacterAnimationController";
import { BirdProfile } from "./BirdProfile";
import { FolderApi } from "tweakpane";
import { CharacterProfile } from "../CharacterProfile";
import { CharacterProfiles, getCharacterProfile } from "../CharacterProfiles";
import AssetLoader_sf from "../../../AssetLoader_sf";
import { options } from "../../../options";
import { addConfigDescriptionList, addCustomBezierControl } from "../../../../../base/tweakpane/TweakpaneTools";

export class BirdHero extends Hero {
    private _activeProfile: CharacterProfile = BirdProfile;
    private readonly _animationController = new CharacterAnimationController(
        this._activeProfile.animations,
        this,
    );
    private readonly _preview = {
        character: BirdProfile.id,
        enabled: false,
        clip: "Bird|idle_C1",
        loop: true,
        reset: true,
    };
    private readonly _characterSettings = {
        fade: BirdProfile.animations.defaultFade ?? 0.35,
        transitionFastFinishEnabled: false,
        transitionFastFinishSpeed: 2,
        transitionFastFinishMinRemaining: 0.18,
        motionSyncEnabled: BirdProfile.animations.motionSync?.enabled === true,
        motionSyncLandContactAt: BirdProfile.animations.motionSync?.landContactAt ?? 0.58,
        motionSyncStartMotionAt: BirdProfile.animations.motionSync?.startMotionAt ?? 0.42,
        motionSyncTimeScaleMax: BirdProfile.animations.motionSync?.syncTimeScaleMax ?? 1.22,
        motionSyncLeadMargin: BirdProfile.animations.motionSync?.leadMargin ?? 0.08,
    };
    private _characterFolder: FolderApi | null = null;
    private _characterSettingsFolder: FolderApi | null = null;
    private _assetRequestId = 0;
    private _lastAnimationState: HeroMotionAnimationState | null = null;

    constructor(initialProfile: CharacterProfile = BirdProfile) {
        super();
        this.name = "BirdHero";
        this._applyActiveProfile(initialProfile, false, false);
    }

    override loadModel(object: any) {
        super.loadModel(object);
        this._resumeAutoAnimation();
    }

    protected override updateCharacterAnimation(state: HeroMotionAnimationState, delta: number) {
        this._lastAnimationState = state;
        if (this._preview.enabled) return;
        this._animationController.update(state, delta);
    }

    protected override initCharacterGUI(rootFolder: FolderApi) {
        this._characterFolder = rootFolder.addFolder({
            title: "Character",
            expanded: true,
        });
        this._characterFolder.addInput(this._preview, "character", {
            label: "character",
            options: this._makeCharacterOptions(),
        }).on("change", () => {
            this.setCharacter(this._preview.character);
        });

        this._rebuildCharacterSettingsGUI();
    }

    private _rebuildCharacterSettingsGUI() {
        if (!this._characterFolder) return;

        this._characterSettingsFolder?.dispose();
        this._syncCharacterSettingsFromProfile();

        const folder = this._characterSettingsFolder = this._characterFolder.addFolder({
            title: `${this._activeProfile.label} Settings`,
            expanded: true,
        });

        const animationFolder = folder.addFolder({
            title: "Animation",
            expanded: true,
        });
        const horizontalPose = this.confHero.animation.horizontal_pose;
        const verticalPose = this.confHero.animation.vertical_pose;
        const autoLanding = this.confHero.animation.auto_landing;
        const addSeparator = (target: FolderApi) => {
            (target as any).addSeparator?.();
        };
        animationFolder.addInput(this.confHero.animation, "idle_speed", {
            label: "idle_speed",
            min: 0,
            max: 6,
            step: 0.001,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        animationFolder.addInput(this.confHero.animation, "land_height", {
            label: "land_h",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        addSeparator(animationFolder);
        const motionRuntime = this.getMotionAnimationRuntime();
        animationFolder.addMonitor(motionRuntime, "state", {
            label: "state",
            readonly: true,
        });
        animationFolder.addMonitor(motionRuntime, "speed", {
            label: "anim_speed",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        animationFolder.addMonitor(motionRuntime, "height", {
            label: "height",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        addSeparator(animationFolder);
        const animationRuntime = this._animationController.getRuntime();
        animationFolder.addMonitor(animationRuntime, "active_role", {
            label: "role",
            readonly: true,
        });
        animationFolder.addMonitor(animationRuntime, "pending_role", {
            label: "pending",
            readonly: true,
        });
        animationFolder.addMonitor(animationRuntime, "clip_time", {
            label: "clip_t",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(2),
        });
        animationFolder.addMonitor(animationRuntime, "clip_duration", {
            label: "clip_len",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(2),
        });
        addSeparator(animationFolder);
        animationFolder.addInput(this._characterSettings, "transitionFastFinishEnabled", {
            label: "fast_finish",
        }).on("change", () => {
            this._syncAnimationControllerSettings();
            this._saveCharacterAnimationSettings();
        });
        animationFolder.addInput(this._characterSettings, "transitionFastFinishSpeed", {
            label: "finish_speed",
            min: 1,
            max: 8,
            step: 0.1,
        }).on("change", () => {
            this._syncAnimationControllerSettings();
            this._saveCharacterAnimationSettings();
        });
        animationFolder.addInput(this._characterSettings, "transitionFastFinishMinRemaining", {
            label: "min_remain",
            min: 0,
            max: 2,
            step: 0.01,
        }).on("change", () => {
            this._syncAnimationControllerSettings();
            this._saveCharacterAnimationSettings();
        });
        addConfigDescriptionList({
            folder: animationFolder,
            expanded: false,
            model: motionRuntime,
            monitors: [
                { key: "speed", label: "anim_speed graph", view: "graph", min: 0, max: 6 },
            ],
            items: [
                {
                    name: "idle_speed",
                    desc: "Горизонтальная скорость, ниже которой Bird считается остановившейся. Для land дополнительно нужна высота не выше land_h.",
                },
                {
                    name: "land_h",
                    desc: "Высота над поверхностью, с которой разрешено запускать land. Если скорость упала, но height выше этого значения, Bird остаётся в полёте/падении и не включает посадку.",
                },
                {
                    name: "height",
                    desc: "Текущая высота над поверхностью из field/phi. Используется вместе с land_h, чтобы посадка не включалась в воздухе.",
                },
                {
                    name: "state",
                    desc: "Текущее animation speed-state: idle, takeoff, fly или land. Это результат скорости и высоты, а не прямое состояние клавиш.",
                },
                {
                    name: "anim_speed",
                    desc: "Фактическая горизонтальная скорость анимации: движение героя, инерция, surface/world flow и environment.",
                },
                {
                    name: "role / pending",
                    desc: "Активная роль анимации и ожидающая роль. Pending включается на границе loop или конце one-shot, если роль не имеет immediate interrupt.",
                },
                {
                    name: "clip_t / clip_len",
                    desc: "Текущее время активного клипа и его длительность. Нужны для проверки, что loop доигрывается до перехода.",
                },
                {
                    name: "fast_finish",
                    desc: "Тестовый режим: ожидающий переход не режет loop, а ускоряет доигрывание текущего цикла.",
                },
                {
                    name: "finish_speed",
                    desc: "Множитель скорости текущего loop при включенном fast_finish.",
                },
                {
                    name: "min_remain",
                    desc: "Минимальный остаток loop-а в секундах. Если до конца осталось меньше, fast_finish не ускоряет клип.",
                },
            ],
        });
        // addSeparator(animationFolder);

        const horizontalFolder = folder.addFolder({
            title: "Horizontal",
            expanded: true,
        });
        horizontalFolder.addInput(horizontalPose, "enabled", {
            label: "enabled",
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        addSeparator(horizontalFolder);
        horizontalFolder.addInput(this.confHero.animation, "y_speed_range", {
            label: "y_speed",
            min: 0.01,
            max: 30,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        horizontalFolder.addInput(this.confHero.animation, "y_angle_range", {
            label: "y_angle",
            min: 0,
            max: Math.PI,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        addCustomBezierControl({
            folder: horizontalFolder,
            model: this.confHero.animation as unknown as Record<string, any>,
            curveKey: "y_curve",
            presetKey: "y_curve_preset",
            labelPreset: "y_curve",
            labelCurve: "y_curve4",
            onChange: () => {
                this.refreshHeroMotionConfig(true);
            },
        });
        addSeparator(horizontalFolder);
        horizontalFolder.addInput(this.confHero.animation, "z_turn_angle_range", {
            label: "z_turn_angle",
            min: 0,
            max: Math.PI,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        horizontalFolder.addInput(this.confHero.animation, "z_turn_roll", {
            label: "z_turn_roll",
            min: -1.2,
            max: 1.2,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        horizontalFolder.addInput(this.confHero.animation, "z_turn_t", {
            label: "z_turn_t",
            min: 0.001,
            max: 2,
            step: 0.001,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        addCustomBezierControl({
            folder: horizontalFolder,
            model: this.confHero.animation as unknown as Record<string, any>,
            curveKey: "z_turn_curve",
            presetKey: "z_turn_curve_preset",
            labelPreset: "z_turn_curve",
            labelCurve: "z_turn_curve4",
            onChange: () => {
                this.refreshHeroMotionConfig(true);
            },
        });
        addSeparator(horizontalFolder);
        horizontalFolder.addInput(horizontalPose, "z_strafe", {
            label: "z_strafe",
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        horizontalFolder.addInput(horizontalPose, "z_strafe_range", {
            label: "z_strafe_range",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        horizontalFolder.addInput(horizontalPose, "z_strafe_roll", {
            label: "z_strafe_roll",
            min: -1.2,
            max: 1.2,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        horizontalFolder.addInput(horizontalPose, "z_strafe_t", {
            label: "z_strafe_t",
            min: 0.001,
            max: 2,
            step: 0.001,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        addCustomBezierControl({
            folder: horizontalFolder,
            model: horizontalPose as unknown as Record<string, any>,
            curveKey: "z_strafe_curve",
            presetKey: "z_strafe_curve_preset",
            labelPreset: "z_strafe_curve",
            labelCurve: "z_strafe_curve4",
            onChange: () => {
                this.refreshHeroMotionConfig(true);
            },
        });
        addConfigDescriptionList({
            folder: horizontalFolder,
            expanded: false,
            model: motionRuntime,
            monitors: [
                { key: "y_src", label: "y_src" },
                { key: "y_speed", label: "y_speed", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "y_angle", label: "y_angle", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "y_turn_speed", label: "y_turn_speed", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "z_turn_now", label: "z_turn_now", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "z_strafe_now", label: "z_strafe_now", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "z_strafe_x", label: "z_strafe_x", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "z_strafe_k", label: "z_strafe_k", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "z_roll_now", label: "z_roll_now", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "z_roll_now", label: "z_roll graph", view: "graph", min: -0.6, max: 0.6 },
            ],
            items: [
                {
                    name: "enabled",
                    desc: "Включает процедурный горизонтальный разворот и крен модели от фактического velocity-вектора. Если выключено, Y не пересчитывается, а Z плавно возвращается к 0.",
                },
                {
                    name: "y_speed",
                    desc: "Interval-диапазон скорости Y-разворота. min — медленный поворот при малом угле, max — быстрый поворот при полном угле.",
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
                    desc: "Z-крен от фактического Y-разворота к velocity-вектору. z_turn_angle задаёт диапазон угла Y-ошибки, z_turn_roll — максимальный Z-крен от этого разворота.",
                },
                {
                    name: "z_turn_t / z_turn_curve",
                    desc: "z_turn_t — время реакции Z-крена от Y-разворота, z_turn_curve — форма набора крена внутри z_turn_angle. Это не меняет скорость Y-поворота.",
                },
                {
                    name: "z_strafe / z_strafe_range / z_strafe_roll / z_strafe_t",
                    desc: "Удерживаемый Z-крен от боковой части управляющего input-вектора. z_strafe_range задаёт dead-zone и полный крен по z_strafe_k = abs(input.x) / length(input.xz). Поворот камеры сам по себе не включает этот крен.",
                },
                {
                    name: "z_strafe_curve / z_strafe_curve4",
                    desc: "Форма реакции Z-крена от strafe-намерения внутри z_strafe_range. W+D или D удерживают крен, W и поворот камеры оставляют его выключенным.",
                },
                {
                    name: "y_src / y_speed / y_angle / z_strafe_k / z_roll_now",
                    desc: "Debug внутри этого Info: источник Y-разворота, скорость/угол Y, боковая доля input-вектора, Z-крен от Y-turn, Z-крен от strafe и итоговый Z roll модели.",
                },
            ],
        });

        const verticalFolder = folder.addFolder({
            title: "Vertical",
            expanded: true,
        });
        verticalFolder.addInput(verticalPose, "enabled", {
            label: "enabled",
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        addSeparator(verticalFolder);
        verticalFolder.addInput(verticalPose, "x_up", {
            label: "x_up",
            min: -1.2,
            max: 1.2,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        verticalFolder.addInput(verticalPose, "x_down", {
            label: "x_down",
            min: -1.2,
            max: 1.2,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        addSeparator(verticalFolder);
        verticalFolder.addInput(verticalPose, "x_speed_range", {
            label: "x_speed",
            min: 0,
            max: 8,
            step: 0.001,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        addCustomBezierControl({
            folder: verticalFolder,
            model: verticalPose as unknown as Record<string, any>,
            curveKey: "x_curve",
            presetKey: "x_curve_preset",
            labelPreset: "x_curve",
            labelCurve: "x_curve4",
            onChange: () => {
                this.refreshHeroMotionConfig(true);
            },
        });
        addSeparator(verticalFolder);
        verticalFolder.addInput(verticalPose, "x_in", {
            label: "x_in",
            min: 0.001,
            max: 2,
            step: 0.001,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        verticalFolder.addInput(verticalPose, "x_out", {
            label: "x_out",
            min: 0.001,
            max: 3,
            step: 0.001,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        verticalFolder.addInput(verticalPose, "x_ground_h", {
            label: "x_ground_h",
            min: 0,
            max: 3,
            step: 0.001,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        addConfigDescriptionList({
            folder: verticalFolder,
            expanded: false,
            model: motionRuntime,
            monitors: [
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
                    desc: "Время входа в усиление наклона и время мягкого выхода/смены знака. При вверх→вниз модель идёт напрямую от текущего X к новому target через x_out.",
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

        const formatSeconds = (v: number) => Number.isFinite(Number(v)) ? Number(v).toFixed(2) : "inf";
        const motionSyncFolder = folder.addFolder({
            title: "Auto Landing",
            expanded: true,
        });
        motionSyncFolder.addInput(this._characterSettings, "motionSyncEnabled", {
            label: "sync",
        }).on("change", () => {
            this._syncAnimationControllerSettings();
            this._saveCharacterAnimationSettings();
        });
        motionSyncFolder.addInput(this._characterSettings, "motionSyncLandContactAt", {
            label: "land_at",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", () => {
            this._syncAnimationControllerSettings();
            this._saveCharacterAnimationSettings();
        });
        motionSyncFolder.addInput(this._characterSettings, "motionSyncStartMotionAt", {
            label: "start_at",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", () => {
            this._syncAnimationControllerSettings();
            this._saveCharacterAnimationSettings();
        });
        motionSyncFolder.addInput(this._characterSettings, "motionSyncTimeScaleMax", {
            label: "max_scale",
            min: 1,
            max: 3,
            step: 0.01,
        }).on("change", () => {
            this._syncAnimationControllerSettings();
            this._saveCharacterAnimationSettings();
        });
        motionSyncFolder.addInput(this._characterSettings, "motionSyncLeadMargin", {
            label: "lead_margin",
            min: 0,
            max: 2,
            step: 0.01,
        }).on("change", () => {
            this._syncAnimationControllerSettings();
            this._saveCharacterAnimationSettings();
        });
        (motionSyncFolder as any).addInput(autoLanding, "predict_t", {
            label: "predict_t",
            min: 0,
            max: 10,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        addSeparator(motionSyncFolder);
        motionSyncFolder.addMonitor(motionRuntime, "landing_predicted", {
            label: "predict_land",
            readonly: true,
        });
        motionSyncFolder.addMonitor(motionRuntime, "landing_blocked", {
            label: "blocked",
            readonly: true,
        });
        motionSyncFolder.addMonitor(motionRuntime, "landing_source", {
            label: "source",
            readonly: true,
        });
        motionSyncFolder.addMonitor(motionRuntime, "landing_reason", {
            label: "reason",
            readonly: true,
        });
        motionSyncFolder.addMonitor(motionRuntime, "time_to_land", {
            label: "time_to_land",
            readonly: true,
            format: formatSeconds,
        });
        motionSyncFolder.addMonitor(motionRuntime, "time_to_idle", {
            label: "time_to_idle",
            readonly: true,
            format: formatSeconds,
        });
        motionSyncFolder.addMonitor(motionRuntime, "landing_flow_w", {
            label: "flow_w",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        motionSyncFolder.addMonitor(motionRuntime, "landing_capture_w", {
            label: "capture_w",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        addSeparator(motionSyncFolder);
        motionSyncFolder.addMonitor(animationRuntime, "sync_landing", {
            label: "sync_land",
            readonly: true,
        });
        motionSyncFolder.addMonitor(animationRuntime, "sync_land_duration", {
            label: "land_len",
            readonly: true,
            format: formatSeconds,
        });
        motionSyncFolder.addMonitor(animationRuntime, "sync_land_lead", {
            label: "land_lead",
            readonly: true,
            format: formatSeconds,
        });
        motionSyncFolder.addMonitor(animationRuntime, "sync_active_remain", {
            label: "loop_left",
            readonly: true,
            format: formatSeconds,
        });
        motionSyncFolder.addMonitor(animationRuntime, "sync_scale", {
            label: "sync_scale",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(2),
        });
        addConfigDescriptionList({
            folder: motionSyncFolder,
            expanded: false,
            items: [
                {
                    name: "sync",
                    desc: "Включает раннюю подготовку land по прогнозу движения. Физика только отдаёт time_to_land, клип выбирает CharacterAnimationController.",
                },
                {
                    name: "land_at",
                    desc: "Нормализованная точка land-клипа, где ожидается касание поверхности. 0.58 значит контакт примерно на 58% длины land.",
                },
                {
                    name: "start_at",
                    desc: "Нормализованная точка takeoff-клипа, от которой в будущем можно синхронизировать старт физического движения вперёд.",
                },
                {
                    name: "max_scale",
                    desc: "Максимальное мягкое ускорение текущего loop-а, если до земли осталось меньше, чем loop_left + land_lead.",
                },
                {
                    name: "lead_margin",
                    desc: "Дополнительный запас в секундах для раннего решения о pending land.",
                },
                {
                    name: "predict_t",
                    desc: "Interval-окно автоприземления в секундах. Если прогноз time_to_land попал между min и max, CharacterAnimationController может заранее поставить land в pending.",
                },
                {
                    name: "blocked / source / reason",
                    desc: "Debug причины: blocked=1 запрещает ранний land; source показывает способ прогноза (contact, gravity, arcade_flow), reason показывает блокировку или результат расчета.",
                },
                {
                    name: "time_to_land",
                    desc: "Прогноз HeroMotion: через сколько секунд текущая высота дойдёт до land_h. Для ARCADE_FLOW учитывается поле захвата/поддержки, а не только gravity.",
                },
                {
                    name: "flow_w / capture_w",
                    desc: "Вес Arcade Flow и вес захвата слоя. Если они удерживают героя над поверхностью, автоприземление может быть заблокировано reason=flow_support.",
                },
                {
                    name: "loop_left / land_lead",
                    desc: "Контроллер сравнивает остаток текущего loop-а и lead land-клипа с time_to_land, чтобы не запускать лишний fly loop перед посадкой.",
                },
            ],
        });

        const previewFolder = folder.addFolder({
            title: "Animation preview",
            expanded: true,
        });
        const clipOptions = this._makeClipOptions();

        previewFolder.addInput(this._preview, "enabled", { label: "preview" }).on("change", () => {
            if (this._preview.enabled) {
                this._playPreviewClip();
            } else {
                this._resumeAutoAnimation();
            }
        });
        previewFolder.addInput(this._preview, "clip", {
            label: "clip",
            options: clipOptions,
        }).on("change", () => {
            this._preview.enabled = true;
            this._playPreviewClip();
        });
        previewFolder.addInput(this._preview, "loop", { label: "loop" });
        previewFolder.addInput(this._preview, "reset", { label: "reset" });
        previewFolder.addButton({ title: "play clip" }).on("click", () => {
            this._preview.enabled = true;
            this._playPreviewClip();
        });
        previewFolder.addButton({ title: "resume auto" }).on("click", () => {
            this._preview.enabled = false;
            this._resumeAutoAnimation();
        });

    }

    private _resumeAutoAnimation() {
        this._animationController.reset();
        if (this._preview.enabled || !this._lastAnimationState) return;
        this._animationController.update(this._lastAnimationState, 0);
    }

    private _playPreviewClip() {
        this.setAction(this._preview.clip, this._characterSettings.fade, this._preview.reset, this._preview.loop);
    }

    private setCharacter(id: string) {
        const profile = getCharacterProfile(id);
        this._applyActiveProfile(profile, true, true);
    }

    private _applyActiveProfile(profile: CharacterProfile, loadAsset: boolean, switchConfig: boolean) {
        if (switchConfig && profile.id !== this._activeProfile.id) {
            this.saveCharacterConfig();
            options.useCharacterConfig(profile.id, profile.configSeed ?? {});
            this.loadCharacterConfigFromOptions();
        }

        this._activeProfile = profile;
        this.setCharacterProfile(profile);
        this._preview.character = profile.id;
        this._preview.clip = this._getFirstProfileClip(profile);
        this._preview.enabled = false;
        this._animationController.setProfile(profile.animations);
        this._animationController.setFadeOverride(null);
        this._rebuildCharacterSettingsGUI();

        if (!loadAsset) return;

        const asset = AssetLoader_sf.assets[profile.assetName];
        if (asset) {
            this._assetRequestId++;
            this.loadModel(asset);
            return;
        }

        const requestId = ++this._assetRequestId;
        AssetLoader_sf.loadCharacter(profile.id)
            .then((loadedAsset) => {
                if (requestId !== this._assetRequestId) return;
                if (this._activeProfile.id !== profile.id) return;
                this.loadModel(loadedAsset);
            })
            .catch((err) => {
                console.warn(`[Character] asset is not loaded: ${profile.assetName}`, err);
            });
    }

    private _syncCharacterSettingsFromProfile() {
        const stored = options.Read("character_animation_config", {
            transitionFastFinishEnabled: false,
            transitionFastFinishSpeed: 2,
            transitionFastFinishMinRemaining: 0.18,
            motionSyncEnabled: this._activeProfile.animations.motionSync?.enabled === true,
            motionSyncLandContactAt: this._activeProfile.animations.motionSync?.landContactAt ?? 0.58,
            motionSyncStartMotionAt: this._activeProfile.animations.motionSync?.startMotionAt ?? 0.42,
            motionSyncTimeScaleMax: this._activeProfile.animations.motionSync?.syncTimeScaleMax ?? 1.22,
            motionSyncLeadMargin: this._activeProfile.animations.motionSync?.leadMargin ?? 0.08,
        }, true);
        this._characterSettings.fade = this._activeProfile.animations.defaultFade ?? 0.35;
        this._characterSettings.transitionFastFinishEnabled = stored.transitionFastFinishEnabled === true;
        this._characterSettings.transitionFastFinishSpeed = this._readNumberInRange(
            stored.transitionFastFinishSpeed,
            2,
            1,
            8,
        );
        this._characterSettings.transitionFastFinishMinRemaining = this._readNumberInRange(
            stored.transitionFastFinishMinRemaining,
            0.18,
            0,
            2,
        );
        this._characterSettings.motionSyncEnabled = stored.motionSyncEnabled !== false
            && this._activeProfile.animations.motionSync?.enabled === true;
        this._characterSettings.motionSyncLandContactAt = this._readNumberInRange(
            stored.motionSyncLandContactAt,
            this._activeProfile.animations.motionSync?.landContactAt ?? 0.58,
            0,
            1,
        );
        this._characterSettings.motionSyncStartMotionAt = this._readNumberInRange(
            stored.motionSyncStartMotionAt,
            this._activeProfile.animations.motionSync?.startMotionAt ?? 0.42,
            0,
            1,
        );
        this._characterSettings.motionSyncTimeScaleMax = this._readNumberInRange(
            stored.motionSyncTimeScaleMax,
            this._activeProfile.animations.motionSync?.syncTimeScaleMax ?? 1.22,
            1,
            3,
        );
        this._characterSettings.motionSyncLeadMargin = this._readNumberInRange(
            stored.motionSyncLeadMargin,
            this._activeProfile.animations.motionSync?.leadMargin ?? 0.08,
            0,
            2,
        );
        this._syncAnimationControllerSettings();
    }

    private _syncAnimationControllerSettings() {
        this._animationController.setFadeOverride(null);
        this._animationController.setTransitionOptions({
            fastFinishEnabled: this._characterSettings.transitionFastFinishEnabled,
            fastFinishSpeed: this._characterSettings.transitionFastFinishSpeed,
            fastFinishMinRemaining: this._characterSettings.transitionFastFinishMinRemaining,
            motionSyncEnabled: this._characterSettings.motionSyncEnabled,
            motionSyncLandContactAt: this._characterSettings.motionSyncLandContactAt,
            motionSyncStartMotionAt: this._characterSettings.motionSyncStartMotionAt,
            motionSyncTimeScaleMax: this._characterSettings.motionSyncTimeScaleMax,
            motionSyncLeadMargin: this._characterSettings.motionSyncLeadMargin,
        });
    }

    private _saveCharacterAnimationSettings() {
        options.Set("character_animation_config", {
            transitionFastFinishEnabled: this._characterSettings.transitionFastFinishEnabled,
            transitionFastFinishSpeed: this._characterSettings.transitionFastFinishSpeed,
            transitionFastFinishMinRemaining: this._characterSettings.transitionFastFinishMinRemaining,
            motionSyncEnabled: this._characterSettings.motionSyncEnabled,
            motionSyncLandContactAt: this._characterSettings.motionSyncLandContactAt,
            motionSyncStartMotionAt: this._characterSettings.motionSyncStartMotionAt,
            motionSyncTimeScaleMax: this._characterSettings.motionSyncTimeScaleMax,
            motionSyncLeadMargin: this._characterSettings.motionSyncLeadMargin,
        });
    }

    private _readNumberInRange(value: unknown, fallback: number, min: number, max: number) {
        const next = Number(value);
        if (!Number.isFinite(next)) return fallback;
        return Math.max(min, Math.min(max, next));
    }

    private _getFirstProfileClip(profile: CharacterProfile) {
        const idle = profile.animations.roleMap.idle?.[0];
        if (idle) return idle;
        const defaultClip = profile.animations.roleMap[profile.animations.defaultRole]?.[0];
        if (defaultClip) return defaultClip;
        const first = Object.values(profile.animations.roleMap).find((clips) => !!clips?.length)?.[0];
        return first ?? "";
    }

    private _makeCharacterOptions() {
        const options: Record<string, string> = {};
        Object.values(CharacterProfiles).forEach((profile) => {
            options[profile.label] = profile.id;
        });
        return options;
    }

    private _makeClipOptions() {
        const options: Record<string, string> = {};
        const seen = new Set<string>();
        Object.entries(this._activeProfile.animations.roleMap).forEach(([role, clips]) => {
            (clips ?? []).forEach((clip) => {
                if (seen.has(clip)) return;
                seen.add(clip);
                options[`${role}: ${clip}`] = clip;
            });
        });
        return options;
    }
}
