import { Hero } from "../../Hero/Hero";
import { HeroMotionAnimationState } from "../../Hero/HeroMotionTypes";
import { CharacterAnimationController } from "../CharacterAnimationController";
import { BirdProfile } from "./BirdProfile";
import { FolderApi } from "tweakpane";
import { WebGLRenderer } from "three";
import {
    CharacterProfile,
    shouldLoopCharacterAnimationClip,
} from "../CharacterProfile";
import { CharacterProfiles, getCharacterProfile } from "../CharacterProfiles";
import AssetLoader_sf from "../../../AssetLoader_sf";
import { options } from "../../../options";
import { addConfigDescriptionList, addConfigEnableBinding, addConfigResetButton, addMonitorList } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { BirdPerformanceDetails } from "./BirdPerformanceDetails";
import type { HeroMotionGuiHandles } from "../../Hero/HeroMotionGui";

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
    private _motionGui: HeroMotionGuiHandles | null = null;
    private _takeoffSyncFolder: FolderApi | null = null;
    private _landingSyncFolder: FolderApi | null = null;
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

    protected override initCharacterGUI(
        rootFolder: FolderApi,
        allowedCharacterIds?: readonly string[],
    ): FolderApi | null {
        this._characterFolder = rootFolder.addFolder({
            title: "Character",
            expanded: true,
        });
        this._characterFolder.addInput(this._preview, "character", {
            label: "character",
            options: this._makeCharacterOptions(allowedCharacterIds),
        }).on("change", () => {
            this.setCharacter(this._preview.character);
        });

        return this._characterFolder;
    }

    protected override initCharacterDetailsGUI(_rootFolder: FolderApi) {
        this._rebuildCharacterSettingsGUI();
    }

    protected override initCharacterMotionGUI(gui: HeroMotionGuiHandles) {
        this._motionGui = gui;
        this._rebuildCharacterMotionSettingsGUI();
    }

    private _rebuildCharacterSettingsGUI() {
        if (!this._characterFolder) return;

        this._characterSettingsFolder?.dispose();
        this._syncCharacterSettingsFromProfile();

        const folder = this._characterSettingsFolder = this._characterFolder.addFolder({
            title: "Animation & Material",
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
                    desc: "Текущая высота над поверхностью из field/phi. Порог посадки настраивается только в `Abilities / Air movement phases / Landing / Landing Prediction / land_h`.",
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
                    name: "phase / transition",
                    desc: "Role означает стабильный цикл. Transition показывает authored одноразовую последовательность from → to; step — текущий клип внутри неё.",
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
                { key: "active_clip", label: "clip" },
                { key: "phase", label: "phase" },
                { key: "transition_from", label: "from" },
                { key: "transition_to", label: "to" },
                { key: "transition_step", label: "step" },
                { key: "transition_steps", label: "steps" },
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
        const previewFolder = folder.addFolder({
            title: "Preview",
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
        const previewEnabledBinding = previewFolder.addInput(this._preview, "enabled", { label: "preview" }).on("change", onPreviewEnableChange);
        addConfigEnableBinding({
            folder: previewFolder,
            model: this._preview,
            key: "enabled",
            onChange: onPreviewEnableChange,
            tooltip: "Включает ручное preview выбранной анимации персонажа вместо автоматического цикла",
            sourceBinding: previewEnabledBinding,
        });
        previewFolder.addInput(this._preview, "clip", {
            label: "clip",
            options: clipOptions,
        }).on("change", () => {
            this._preview.enabled = true;
            this._preview.loop = shouldLoopCharacterAnimationClip(
                this._activeProfile.animations,
                this._preview.clip,
            );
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
                loop: shouldLoopCharacterAnimationClip(
                    this._activeProfile.animations,
                    this._getFirstProfileClip(this._activeProfile),
                ),
                reset: true,
            }),
            tooltip: "Reset Preview",
            onReset: () => {
                this._resumeAutoAnimation();
                options.gui?.refresh?.();
            },
        });

        if (this._activeProfile.id === BirdProfile.id) {
            this._performanceDetails.initGUI(folder);
        }
        this._rebuildCharacterMotionSettingsGUI();
    }

    private _rebuildCharacterMotionSettingsGUI() {
        if (!this._motionGui) return;

        this._takeoffSyncFolder?.dispose();
        this._landingSyncFolder?.dispose();

        const animationRuntime = this._animationController.getRuntime();
        const formatSeconds = (value: number) => Number.isFinite(Number(value))
            ? Number(value).toFixed(2)
            : "inf";
        const onChange = () => {
            this._syncAnimationControllerSettings();
            this._saveCharacterAnimationSettings();
            options.gui?.refresh?.();
        };

        const takeoffFolder = this._takeoffSyncFolder = this._motionGui.startFolder.addFolder({
            title: "Takeoff Clip Sync",
            expanded: false,
        });
        takeoffFolder.addInput(this._characterSettings, "motionSyncStartMotionAt", {
            label: "start_at",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", onChange);
        takeoffFolder.addInput(this._characterSettings, "motionSyncTimeScaleMax", {
            label: "max_scale",
            min: 1,
            max: 3,
            step: 0.01,
        }).on("change", onChange);
        addConfigDescriptionList({
            folder: takeoffFolder,
            expanded: false,
            model: animationRuntime,
            monitors: [
                { key: "sync_time_to_motion", label: "time_to_motion", format: formatSeconds },
                { key: "sync_scale", label: "sync_scale", format: (v: number) => Number(v || 0).toFixed(2) },
            ],
            items: [
                {
                    name: "start_at",
                    desc: "Нормализованная точка takeoff-клипа, где начинается активное движение. Контроллер подгоняет её к окончанию стадии Start в Takeoff & Jump.",
                },
                {
                    name: "max_scale",
                    desc: "Максимальное мягкое ускорение или замедление takeoff-клипа. Физическое duration и кривая движения остаются в Takeoff & Jump.",
                },
                {
                    name: "animation_sync",
                    desc: "Общий выключатель синхронизации находится в Landing Prediction / Landing Clip Sync и одновременно управляет takeoff и landing.",
                },
            ],
            lazyMonitors: true,
        });
        addConfigResetButton({
            folder: takeoffFolder,
            target: this._characterSettings,
            getDefaults: () => {
                const defaults = this._getCharacterSettingsDefaults();
                return {
                    motionSyncStartMotionAt: defaults.motionSyncStartMotionAt,
                    motionSyncTimeScaleMax: defaults.motionSyncTimeScaleMax,
                };
            },
            tooltip: "Reset Takeoff clip sync",
            onReset: onChange,
        });

        const landingFolder = this._landingSyncFolder = this._motionGui.automaticLandingFolder.addFolder({
            title: "Landing Clip Sync",
            expanded: false,
        });
        landingFolder.addInput(this._characterSettings, "motionSyncEnabled", {
            label: "animation_sync",
        }).on("change", onChange);
        landingFolder.addInput(this._characterSettings, "motionSyncLandContactAt", {
            label: "land_at",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", onChange);
        landingFolder.addInput(this._characterSettings, "motionSyncLandTimeScaleMax", {
            label: "max_scale",
            min: 1,
            max: 3,
            step: 0.01,
        }).on("change", onChange);
        landingFolder.addInput(this._characterSettings, "motionSyncLeadMargin", {
            label: "lead_margin",
            min: 0,
            max: 2,
            step: 0.01,
        }).on("change", onChange);
        landingFolder.addInput(this._characterSettings, "motionSyncLandNowT", {
            label: "land_now_t",
            min: 0,
            max: 2,
            step: 0.01,
        }).on("change", onChange);
        addConfigDescriptionList({
            folder: landingFolder,
            expanded: false,
            model: animationRuntime,
            monitors: [
                { key: "sync_landing", label: "sync_land" },
                { key: "sync_land_now", label: "sync_land_now" },
                { key: "sync_land_duration", label: "land_len", format: formatSeconds },
                { key: "sync_land_lead", label: "land_lead", format: formatSeconds },
                { key: "sync_active_remain", label: "loop_left", format: formatSeconds },
                { key: "sync_scale", label: "sync_scale", format: (v: number) => Number(v || 0).toFixed(2) },
            ],
            items: [
                {
                    name: "animation_sync",
                    desc: "Общий sync takeoff/landing для текущего профиля персонажа. Он меняет только timing клипов и не добавляет физическую силу.",
                },
                {
                    name: "land_at",
                    desc: "Нормализованная точка land-клипа, которая должна совпасть с реальным касанием поверхности.",
                },
                {
                    name: "max_scale",
                    desc: "Максимальный time-scale landing: подгоняет текущий loop и активный land-клип к прогнозу касания.",
                },
                {
                    name: "lead_margin / land_now_t",
                    desc: "lead_margin даёт ранний запас для pending land; land_now_t задаёт окно срочного запуска посадки.",
                },
            ],
            lazyMonitors: true,
        });
        addConfigResetButton({
            folder: landingFolder,
            target: this._characterSettings,
            getDefaults: () => {
                const defaults = this._getCharacterSettingsDefaults();
                return {
                    motionSyncEnabled: defaults.motionSyncEnabled,
                    motionSyncLandContactAt: defaults.motionSyncLandContactAt,
                    motionSyncLandTimeScaleMax: defaults.motionSyncLandTimeScaleMax,
                    motionSyncLeadMargin: defaults.motionSyncLeadMargin,
                    motionSyncLandNowT: defaults.motionSyncLandNowT,
                };
            },
            tooltip: "Reset Landing clip sync",
            onReset: onChange,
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

    override applyProjectSaveCharacter(id: string) {
        const profile = getCharacterProfile(id);
        const loadAsset = profile.id !== this._activeProfile.id;
        options.activateCommittedCharacterConfig(profile.id);
        this.loadCharacterConfigFromOptions();
        this._applyActiveProfile(profile, loadAsset, false);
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
        this._preview.loop = shouldLoopCharacterAnimationClip(
            profile.animations,
            this._preview.clip,
        );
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

    private _makeCharacterOptions(allowedCharacterIds?: readonly string[]) {
        const options: Record<string, string> = {};
        const allowed = allowedCharacterIds?.length
            ? new Set(allowedCharacterIds)
            : null;
        Object.values(CharacterProfiles).forEach((profile) => {
            if (allowed && !allowed.has(profile.id)) return;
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
