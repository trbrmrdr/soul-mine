import { Hero } from "../../Hero/Hero";
import { HeroMotionAnimationState } from "../../Hero/HeroMotionTypes";
import { CharacterAnimationController } from "../CharacterAnimationController";
import { BirdProfile } from "./BirdProfile";
import { FolderApi } from "tweakpane";
import { CharacterProfile } from "../CharacterProfile";
import { CharacterProfiles, getCharacterProfile } from "../CharacterProfiles";
import AssetLoader_sf from "../../../AssetLoader_sf";
import { options } from "../../../options";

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
        minDuration: BirdProfile.animations.defaultMinDuration ?? 0.35,
    };
    private _characterFolder: FolderApi | null = null;
    private _characterSettingsFolder: FolderApi | null = null;
    private _lastAnimationState: HeroMotionAnimationState | null = null;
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
        this._lastAnimationState = state;
        if (this._preview.enabled) return;
        this._animationController.update(state, delta);
    }

    protected override onTurnLeft() {
        if (this._lastAnimationState?.grounded !== false) return;
        this._animationController.playRole("turn_left");
    }

    protected override onTurnRight() {
        if (this._lastAnimationState?.grounded !== false) return;
        this._animationController.playRole("turn_right");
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
        animationFolder.addInput(this._characterSettings, "fade", {
            label: "fade",
            min: 0.01,
            max: 3,
            step: 0.01,
        }).on("change", () => {
            this._activeProfile.animations.defaultFade = this._characterSettings.fade;
            this._animationController.setFadeOverride(this._characterSettings.fade);
            options.Set("character_animation_config", {
                fade: this._characterSettings.fade,
                minDuration: this._characterSettings.minDuration,
            });
        });
        animationFolder.addInput(this._characterSettings, "minDuration", {
            label: "hold",
            min: 0,
            max: 6,
            step: 0.05,
        }).on("change", () => {
            this._activeProfile.animations.defaultMinDuration = this._characterSettings.minDuration;
            options.Set("character_animation_config", {
                fade: this._characterSettings.fade,
                minDuration: this._characterSettings.minDuration,
            });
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
        this._animationController.setFadeOverride(profile.animations.defaultFade ?? null);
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
            fade: this._activeProfile.animations.defaultFade ?? 0.35,
            minDuration: this._activeProfile.animations.defaultMinDuration ?? 0.35,
        }, true);
        this._characterSettings.fade = Number(stored.fade ?? this._activeProfile.animations.defaultFade ?? 0.35);
        this._characterSettings.minDuration = Number(stored.minDuration ?? this._activeProfile.animations.defaultMinDuration ?? 0.35);
        this._activeProfile.animations.defaultFade = this._characterSettings.fade;
        this._activeProfile.animations.defaultMinDuration = this._characterSettings.minDuration;
        this._animationController.setFadeOverride(this._characterSettings.fade);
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
