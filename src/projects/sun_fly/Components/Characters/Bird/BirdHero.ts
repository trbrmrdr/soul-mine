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
    };
    private _characterFolder: FolderApi | null = null;
    private _characterSettingsFolder: FolderApi | null = null;
    private _assetRequestId = 0;

    constructor(initialProfile: CharacterProfile = BirdProfile) {
        super();
        this.name = "BirdHero";
        this._applyActiveProfile(initialProfile, false, false);
    }

    override loadModel(object: any) {
        super.loadModel(object);
        this._animationController.reset();
        this._animationController.playRole("idle");
    }

    protected override updateCharacterAnimation(state: HeroMotionAnimationState, delta: number) {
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
        animationFolder.addInput(this.confHero.animation, "turn_speed", {
            label: "rotate",
            min: 0.01,
            max: 20,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        animationFolder.addInput(this.confHero.animation, "turn_fast_speed", {
            label: "fast_rotate",
            min: 0.01,
            max: 30,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        animationFolder.addInput(this.confHero.animation, "turn_fast_angle", {
            label: "fast_angle",
            min: 0.01,
            max: Math.PI,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        animationFolder.addInput(this.confHero.animation, "bank_angle", {
            label: "bank",
            min: -1.2,
            max: 1.2,
            step: 0.01,
        }).on("change", () => {
            this.refreshHeroMotionConfig(true);
        });
        animationFolder.addInput(this.confHero.animation, "bank_smooth", {
            label: "bank_smooth",
            min: 0.01,
            max: 20,
            step: 0.01,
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

        const previewFolder = folder.addFolder({
            title: "Animation preview",
            expanded: true,
        });
        const clipOptions = this._makeClipOptions();

        previewFolder.addInput(this._preview, "enabled", { label: "preview" }).on("change", () => {
            if (this._preview.enabled) {
                this._playPreviewClip();
            } else {
                this._animationController.reset();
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
            this._animationController.reset();
        });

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
        this._syncAnimationControllerSettings();
    }

    private _syncAnimationControllerSettings() {
        this._animationController.setFadeOverride(null);
        this._animationController.setTransitionOptions({
            fastFinishEnabled: this._characterSettings.transitionFastFinishEnabled,
            fastFinishSpeed: this._characterSettings.transitionFastFinishSpeed,
            fastFinishMinRemaining: this._characterSettings.transitionFastFinishMinRemaining,
        });
    }

    private _saveCharacterAnimationSettings() {
        options.Set("character_animation_config", {
            transitionFastFinishEnabled: this._characterSettings.transitionFastFinishEnabled,
            transitionFastFinishSpeed: this._characterSettings.transitionFastFinishSpeed,
            transitionFastFinishMinRemaining: this._characterSettings.transitionFastFinishMinRemaining,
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
