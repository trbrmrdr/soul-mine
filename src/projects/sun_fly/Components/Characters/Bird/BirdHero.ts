import { Hero } from "../../Hero/Hero";
import { HeroMotionAnimationState } from "../../Hero/HeroMotionTypes";
import { CharacterAnimationController } from "../CharacterAnimationController";
import { BirdProfile } from "./BirdProfile";
import { FolderApi } from "tweakpane";
import { CharacterProfile } from "../CharacterProfile";
import { CharacterProfiles, getCharacterProfile } from "../CharacterProfiles";
import AssetLoader_sf from "../../../AssetLoader_sf";
import { options } from "../../../options";
import { addConfigDescriptionList } from "../../../../../base/tweakpane/TweakpaneTools";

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
        animationFolder.addMonitor(motionRuntime, "speed", {
            label: "anim_speed graph",
            view: "graph",
            min: 0,
            max: 6,
        });
        animationFolder.addMonitor(motionRuntime, "height", {
            label: "height",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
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

        const proceduralMotionFolder = animationFolder.addFolder({
            title: "Procedural motion",
            expanded: false,
        });
        addConfigDescriptionList({
            folder: proceduralMotionFolder,
            expanded: false,
            items: [
                {
                    name: "Horizontal / Vertical",
                    desc: "Процедурная поза модели поверх текущих clips. Horizontal отвечает за yaw/bank от движения, Vertical — за pitch от подъёма и снижения.",
                },
            ],
        });

        const horizontalFolder = proceduralMotionFolder.addFolder({
            title: "Horizontal",
            expanded: true,
        });
        horizontalFolder.addInput(horizontalPose, "enabled", {
            label: "enabled",
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        horizontalFolder.addInput(this.confHero.animation, "turn_speed", {
            label: "rotate",
            min: 0.01,
            max: 20,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        horizontalFolder.addInput(this.confHero.animation, "turn_fast_speed", {
            label: "fast_rotate",
            min: 0.01,
            max: 30,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        horizontalFolder.addInput(this.confHero.animation, "turn_fast_angle", {
            label: "fast_angle",
            min: 0.01,
            max: Math.PI,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        horizontalFolder.addInput(this.confHero.animation, "bank_angle", {
            label: "bank",
            min: -1.2,
            max: 1.2,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        horizontalFolder.addInput(this.confHero.animation, "bank_smooth", {
            label: "bank_smooth",
            min: 0.01,
            max: 20,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        horizontalFolder.addMonitor(motionRuntime, "yaw_source", {
            label: "yaw_src",
            readonly: true,
        });
        horizontalFolder.addMonitor(motionRuntime, "yaw_speed", {
            label: "yaw_speed",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        horizontalFolder.addMonitor(motionRuntime, "turn_angle", {
            label: "turn_angle",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        horizontalFolder.addMonitor(motionRuntime, "turn_speed", {
            label: "turn_speed",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        horizontalFolder.addMonitor(motionRuntime, "bank", {
            label: "bank_now",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        horizontalFolder.addMonitor(motionRuntime, "bank", {
            label: "bank graph",
            view: "graph",
            min: -1.2,
            max: 1.2,
        });
        addConfigDescriptionList({
            folder: horizontalFolder,
            expanded: false,
            items: [
                {
                    name: "enabled",
                    desc: "Включает процедурный горизонтальный разворот и крен модели от фактического velocity-вектора. Если выключено, yaw не пересчитывается, а bank плавно возвращается к 0.",
                },
                {
                    name: "rotate",
                    desc: "Базовая скорость визуального разворота модели к фактическому velocity-вектору. Малые углы используют в основном это значение.",
                },
                {
                    name: "fast_rotate",
                    desc: "Максимальная скорость разворота при большом угле между текущим направлением модели и velocity-вектором.",
                },
                {
                    name: "fast_angle",
                    desc: "Угол в радианах, на котором разворот достигает fast_rotate. Чем меньше значение, тем раньше модель начинает разворачиваться быстро.",
                },
                {
                    name: "bank",
                    desc: "Максимальный визуальный крен модели при повороте. Отрицательное значение меняет сторону крена.",
                },
                {
                    name: "bank_smooth",
                    desc: "Скорость сглаживания крена. Больше значение быстрее догоняет целевой крен, меньше значение делает крен тяжелее и мягче.",
                },
                {
                    name: "yaw_src / yaw_speed / turn_angle / bank_now",
                    desc: "Debug текущего источника разворота, скорости yaw, остаточного угла до цели и фактического крена модели.",
                },
            ],
        });

        const verticalFolder = proceduralMotionFolder.addFolder({
            title: "Vertical",
            expanded: true,
        });
        verticalFolder.addInput(verticalPose, "enabled", {
            label: "enabled",
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        verticalFolder.addInput(verticalPose, "up_angle", {
            label: "pitch_up",
            min: -1.2,
            max: 1.2,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        verticalFolder.addInput(verticalPose, "down_angle", {
            label: "pitch_down",
            min: -1.2,
            max: 1.2,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        verticalFolder.addInput(verticalPose, "full_v", {
            label: "pitch_v",
            min: 0.001,
            max: 8,
            step: 0.001,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        verticalFolder.addInput(verticalPose, "in_t", {
            label: "pitch_in",
            min: 0.001,
            max: 2,
            step: 0.001,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        verticalFolder.addInput(verticalPose, "out_t", {
            label: "pitch_out",
            min: 0.001,
            max: 3,
            step: 0.001,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        verticalFolder.addInput(verticalPose, "ground_h", {
            label: "pitch_ground_h",
            min: 0,
            max: 3,
            step: 0.001,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        verticalFolder.addMonitor(motionRuntime, "vertical_speed", {
            label: "vertical_v",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        verticalFolder.addMonitor(motionRuntime, "pitch_v01", {
            label: "pitch_k",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        verticalFolder.addMonitor(motionRuntime, "pitch_target", {
            label: "pitch_t",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        verticalFolder.addMonitor(motionRuntime, "pitch", {
            label: "pitch_now",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        verticalFolder.addMonitor(motionRuntime, "pitch", {
            label: "pitch graph",
            view: "graph",
            min: -1.2,
            max: 1.2,
        });
        verticalFolder.addMonitor(motionRuntime, "pitch_ground", {
            label: "ground_k",
            readonly: true,
            format: (v: number) => Number(v || 0).toFixed(3),
        });
        addConfigDescriptionList({
            folder: verticalFolder,
            expanded: false,
            items: [
                {
                    name: "enabled",
                    desc: "Включает процедурный вертикальный наклон модели от фактической vertical_v. Это не переключает clips, а добавляет позу поверх текущей анимации.",
                },
                {
                    name: "pitch_up / pitch_down",
                    desc: "Максимальные углы модели при подъёме и снижении. Для Bird обычно pitch_up отрицательный, а pitch_down положительный.",
                },
                {
                    name: "pitch_v / pitch_k",
                    desc: "Вертикальная скорость полного наклона и текущий множитель: pitch_k = abs(vertical_v) / pitch_v.",
                },
                {
                    name: "pitch_in / pitch_out",
                    desc: "Время входа в наклон и время возврата к горизонту. Вход обычно быстрее, выход мягче.",
                },
                {
                    name: "pitch_ground_h / ground_k",
                    desc: "Защита у поверхности: при снижении down-pitch гасится от land_h до pitch_ground_h, чтобы нормаль земли оставалась приоритетом.",
                },
                {
                    name: "vertical_v / pitch_t / pitch_now",
                    desc: "Debug: вертикальная скорость, целевой процедурный угол и фактический сглаженный угол модели.",
                },
            ],
        });

        const formatSeconds = (v: number) => Number.isFinite(Number(v)) ? Number(v).toFixed(2) : "inf";
        const motionSyncFolder = folder.addFolder({
            title: "Motion sync",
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
        motionSyncFolder.addMonitor(motionRuntime, "landing_predicted", {
            label: "predict_land",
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
                    name: "time_to_land",
                    desc: "Прогноз HeroMotion: через сколько секунд текущая высота дойдёт до land_h при текущей вертикальной скорости и gravity.",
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
