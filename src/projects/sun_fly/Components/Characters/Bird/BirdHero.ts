import { Hero } from "../../Hero/Hero";
import { HeroMotionAnimationState } from "../../Hero/HeroMotionTypes";
import { CharacterAnimationController } from "../CharacterAnimationController";
import { BirdProfile } from "./BirdProfile";
import { FolderApi } from "tweakpane";
import { WebGLRenderer } from "three";
import { CharacterProfile } from "../CharacterProfile";
import { CharacterProfiles, getCharacterProfile } from "../CharacterProfiles";
import AssetLoader_sf from "../../../AssetLoader_sf";
import { options } from "../../../options";
import { addConfigDescriptionList, addConfigEnableBinding, addConfigResetButton, addMonitorList } from "../../../../../base/tweakpane/TweakpaneTools";
import { BirdPerformanceDetails } from "./BirdPerformanceDetails";
import { createHeroMotionDefaultConfig } from "../../Hero/HeroMotionConfig";

export class BirdHero extends Hero {
    private _activeProfile: CharacterProfile = BirdProfile;
    private readonly _animationController = new CharacterAnimationController(
        this._activeProfile.animations,
        this,
    );
    private readonly _performanceDetails = new BirdPerformanceDetails();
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
        motionSyncLandTimeScaleMax: BirdProfile.animations.motionSync?.landTimeScaleMax ?? 1.6,
        motionSyncLeadMargin: BirdProfile.animations.motionSync?.leadMargin ?? 0.08,
        motionSyncLandNowT: BirdProfile.animations.motionSync?.landNowT ?? 0.12,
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

    setRenderer(renderer: WebGLRenderer | null) {
        this._performanceDetails.setRenderer(renderer);
    }

    override loadModel(object: any) {
        this._performanceDetails.detach();
        super.loadModel(object);
        if (this._activeProfile.id === BirdProfile.id) {
            this._performanceDetails.attach(object);
        }
        this._resumeAutoAnimation();
    }

    override saveCharacterConfig() {
        super.saveCharacterConfig();
        if (this._activeProfile.id === BirdProfile.id) {
            this._performanceDetails.save();
        }
    }

    override dispose() {
        this._performanceDetails.dispose();
        super.dispose();
    }

    protected override updateCharacterAnimation(state: HeroMotionAnimationState, delta: number) {
        this._lastAnimationState = state;
        if (this._preview.enabled) return;
        this._animationController.update(state, delta);
    }

    protected override initCharacterGUI(rootFolder: FolderApi): FolderApi | null {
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
        return this._characterFolder;
    }

    private _rebuildCharacterSettingsGUI() {
        if (!this._characterFolder) return;

        this._characterSettingsFolder?.dispose();
        this._syncCharacterSettingsFromProfile();

        const folder = this._characterSettingsFolder = this._characterFolder.addFolder({
            title: "Hero settings",
            expanded: true,
        });
        const resetSettings = () => {
            this._syncAnimationControllerSettings();
            this._saveCharacterAnimationSettings();
            options.gui?.refresh?.();
        };
        addConfigResetButton({
            folder,
            target: this._characterSettings,
            getDefaults: () => this._getCharacterSettingsDefaults(),
            tooltip: "Reset Hero settings",
            onReset: resetSettings,
        });

        const animationFolder = folder.addFolder({
            title: "Animation",
            expanded: true,
        });
        const autoLanding = this.confHero.animation.auto_landing;
        const motionRuntime = this.getMotionAnimationRuntime();
        const animationRuntime = this._animationController.getRuntime();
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
        const animationInfoFolder = addConfigDescriptionList({
            folder: animationFolder,
            expanded: false,
            model: motionRuntime,
            monitors: [
                { key: "state", label: "state" },
                { key: "speed", label: "anim_speed", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "height", label: "height", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "speed", label: "anim_speed graph", view: "graph", min: 0, max: 6 },
            ],
            items: [
                {
                    name: "height",
                    desc: "Текущая высота над поверхностью из field/phi. Порог посадки настраивается только в `Character motion / Start / land_h`.",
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
        addMonitorList({
            folder: animationInfoFolder,
            model: animationRuntime,
            items: [
                { key: "active_role", label: "role" },
                { key: "pending_role", label: "pending" },
                { key: "clip_time", label: "clip_t", format: (v: number) => Number(v || 0).toFixed(2) },
                { key: "clip_duration", label: "clip_len", format: (v: number) => Number(v || 0).toFixed(2) },
                { key: "time_scale", label: "time_scale", format: (v: number) => Number(v || 0).toFixed(2) },
            ],
        });
        addConfigResetButton({
            folder: animationFolder,
            target: this._characterSettings,
            getDefaults: () => {
                const defaults = this._getCharacterSettingsDefaults();
                return {
                    transitionFastFinishEnabled: defaults.transitionFastFinishEnabled,
                    transitionFastFinishSpeed: defaults.transitionFastFinishSpeed,
                    transitionFastFinishMinRemaining: defaults.transitionFastFinishMinRemaining,
                };
            },
            tooltip: "Reset Animation settings",
            onReset: resetSettings,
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
        motionSyncFolder.addInput(this._characterSettings, "motionSyncLandTimeScaleMax", {
            label: "land_max_scale",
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
        motionSyncFolder.addInput(this._characterSettings, "motionSyncLandNowT", {
            label: "land_now_t",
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
        const motionSyncInfoFolder = addConfigDescriptionList({
            folder: motionSyncFolder,
            expanded: false,
            model: motionRuntime,
            monitors: [
                { key: "landing_predicted", label: "predict_land" },
                { key: "landing_blocked", label: "blocked" },
                { key: "landing_source", label: "source" },
                { key: "landing_reason", label: "reason" },
                { key: "time_to_land", label: "time_to_land", format: formatSeconds },
                { key: "time_to_idle", label: "time_to_idle", format: formatSeconds },
                { key: "landing_flow_w", label: "flow_w", format: (v: number) => Number(v || 0).toFixed(3) },
                { key: "landing_capture_w", label: "capture_w", format: (v: number) => Number(v || 0).toFixed(3) },
            ],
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
                    desc: "Нормализованная точка takeoff-клипа, где начинается активное движение. Активный takeoff мягко масштабируется, чтобы эта точка совпала с концом стадии Character motion / Start.",
                },
                {
                    name: "max_scale",
                    desc: "Максимальное мягкое ускорение клипа для takeoff-sync. Landing использует отдельный land_max_scale, чтобы посадку можно было подгонять агрессивнее, не ломая takeoff.",
                },
                {
                    name: "land_max_scale",
                    desc: "Максимальный time-scale для landing: ускорение текущего fly/brake loop при pending land/brake и подгонка активного land-клипа так, чтобы land_at совпал с реальным касанием.",
                },
                {
                    name: "lead_margin",
                    desc: "Дополнительный запас в секундах для раннего решения о pending land.",
                },
                {
                    name: "land_now_t",
                    desc: "Порог срочной посадки в секундах: если time_to_land <= land_lead + land_now_t (или касание уже произошло), land стартует сразу с обычным fade роли, не дожидаясь конца текущего loop. Debug: sync_land_now.",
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
        addMonitorList({
            folder: motionSyncInfoFolder,
            model: animationRuntime,
            items: [
                { key: "sync_landing", label: "sync_land" },
                { key: "sync_land_now", label: "sync_land_now" },
                { key: "sync_time_to_motion", label: "time_to_motion_start", format: formatSeconds },
                { key: "sync_land_duration", label: "land_len", format: formatSeconds },
                { key: "sync_land_lead", label: "land_lead", format: formatSeconds },
                { key: "sync_active_remain", label: "loop_left", format: formatSeconds },
                { key: "sync_scale", label: "sync_scale", format: (v: number) => Number(v || 0).toFixed(2) },
            ],
        });
        addConfigResetButton({
            folder: motionSyncFolder,
            target: autoLanding as unknown as Record<string, any>,
            getDefaults: () => createHeroMotionDefaultConfig().animation.auto_landing as unknown as Record<string, any>,
            tooltip: "Reset Auto Landing",
            onReset: () => {
                const defaults = this._getCharacterSettingsDefaults();
                this._characterSettings.motionSyncEnabled = defaults.motionSyncEnabled;
                this._characterSettings.motionSyncLandContactAt = defaults.motionSyncLandContactAt;
                this._characterSettings.motionSyncStartMotionAt = defaults.motionSyncStartMotionAt;
                this._characterSettings.motionSyncTimeScaleMax = defaults.motionSyncTimeScaleMax;
                this._characterSettings.motionSyncLandTimeScaleMax = defaults.motionSyncLandTimeScaleMax;
                this._characterSettings.motionSyncLeadMargin = defaults.motionSyncLeadMargin;
                this._characterSettings.motionSyncLandNowT = defaults.motionSyncLandNowT;
                resetSettings();
                this.refreshHeroMotionConfig(true);
            },
        });

        const previewFolder = folder.addFolder({
            title: "Animation preview",
            expanded: true,
        });
        const clipOptions = this._makeClipOptions();

        const onPreviewEnableChange = () => {
            if (this._preview.enabled) {
                this._playPreviewClip();
            } else {
                this._resumeAutoAnimation();
            }
        };
        previewFolder.addInput(this._preview, "enabled", { label: "preview" }).on("change", onPreviewEnableChange);
        addConfigEnableBinding({ folder: previewFolder, model: this._preview, key: "enabled", onChange: onPreviewEnableChange, tooltip: "Animation preview" });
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
        addConfigResetButton({
            folder: previewFolder,
            target: this._preview,
            getDefaults: () => ({
                character: this._activeProfile.id,
                enabled: false,
                clip: this._getFirstProfileClip(this._activeProfile),
                loop: true,
                reset: true,
            }),
            tooltip: "Reset Animation preview",
            onReset: () => {
                this._resumeAutoAnimation();
                options.gui?.refresh?.();
            },
        });

        if (this._activeProfile.id === BirdProfile.id) {
            this._performanceDetails.initGUI(folder);
        }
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
        if (profile.id === BirdProfile.id) {
            this._performanceDetails.loadConfigFromOptions();
        }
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
            motionSyncLandTimeScaleMax: this._activeProfile.animations.motionSync?.landTimeScaleMax ?? 1.6,
            motionSyncLeadMargin: this._activeProfile.animations.motionSync?.leadMargin ?? 0.08,
            motionSyncLandNowT: this._activeProfile.animations.motionSync?.landNowT ?? 0.12,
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
        this._characterSettings.motionSyncLandTimeScaleMax = this._readNumberInRange(
            stored.motionSyncLandTimeScaleMax,
            this._activeProfile.animations.motionSync?.landTimeScaleMax ?? 1.6,
            1,
            3,
        );
        this._characterSettings.motionSyncLeadMargin = this._readNumberInRange(
            stored.motionSyncLeadMargin,
            this._activeProfile.animations.motionSync?.leadMargin ?? 0.08,
            0,
            2,
        );
        this._characterSettings.motionSyncLandNowT = this._readNumberInRange(
            stored.motionSyncLandNowT,
            this._activeProfile.animations.motionSync?.landNowT ?? 0.12,
            0,
            2,
        );
        this._syncAnimationControllerSettings();
    }

    private _getCharacterSettingsDefaults() {
        const motionSync = this._activeProfile.animations.motionSync;
        return {
            fade: this._activeProfile.animations.defaultFade ?? 0.35,
            transitionFastFinishEnabled: false,
            transitionFastFinishSpeed: 2,
            transitionFastFinishMinRemaining: 0.18,
            motionSyncEnabled: motionSync?.enabled === true,
            motionSyncLandContactAt: motionSync?.landContactAt ?? 0.58,
            motionSyncStartMotionAt: motionSync?.startMotionAt ?? 0.42,
            motionSyncTimeScaleMax: motionSync?.syncTimeScaleMax ?? 1.22,
            motionSyncLandTimeScaleMax: motionSync?.landTimeScaleMax ?? 1.6,
            motionSyncLeadMargin: motionSync?.leadMargin ?? 0.08,
            motionSyncLandNowT: motionSync?.landNowT ?? 0.12,
        };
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
            motionSyncLandTimeScaleMax: this._characterSettings.motionSyncLandTimeScaleMax,
            motionSyncLeadMargin: this._characterSettings.motionSyncLeadMargin,
            motionSyncLandNowT: this._characterSettings.motionSyncLandNowT,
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
            motionSyncLandTimeScaleMax: this._characterSettings.motionSyncLandTimeScaleMax,
            motionSyncLeadMargin: this._characterSettings.motionSyncLeadMargin,
            motionSyncLandNowT: this._characterSettings.motionSyncLandNowT,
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
