import { Camera, Group, Material } from "three";
import { FolderApi } from "tweakpane";

import options from "../options";
import {
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    addCustomBezierControl,
    type CustomBezierControl,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import {
    cloneCurve,
    CURVE_PRESETS,
    type CurvePresetName,
} from "@soulmine/tp-menu/tweakpane/MotionCurve";
import { addConfigSectionBlade } from "@soulmine/tp-menu/tweakpane/TweakpaneSectionTools";
import {
    createSkyBoxConfigDefaults,
    normalizeSkyBoxConfigInPlace,
    type SkyBoxConfig,
    type SkyBoxRenderType,
    type SkyBoxStarVolumeConfig,
} from "./SkyBoxConfig";
import {
    SkyBoxOriginalRenderer,
    type SkyBoxMotionSource,
    type SkyBoxWorldSource,
} from "./SkyBox/SkyBoxOriginalRenderer";
import { SkyBoxStarVolumeRenderer } from "./SkyBox/SkyBoxStarVolumeRenderer";
import {
    registerSunFlyQuickControlTarget,
    SUNFLY_QUICK_CONTROL_TARGETS,
    type SunFlyQuickControlTargetId,
} from "./QuickControls/SunFlyQuickControlNavigation";
import {
    SKY_BOX_APPEARANCE_INFO,
    SKY_BOX_GUI,
    SKY_BOX_HERO_INFO,
    SKY_BOX_MOTION_INFO,
    SKY_BOX_MORPH_INFO,
    SKY_BOX_MORPH_PATH_INFO,
    SKY_BOX_MORPH_SOURCE_INFO,
    SKY_BOX_ORIGINAL_INFO,
    SKY_BOX_OPTIMIZATION_INFO,
    SKY_BOX_OPTIMIZATION_MONITORS,
    SKY_BOX_ROOT_INFO,
    SKY_BOX_RUNTIME_INFO,
    SKY_BOX_STAR_FIELD_INFO,
    SKY_BOX_STAR_MORPH_INFO,
    SKY_BOX_VOLUME_DEBUG_INFO,
    SKY_BOX_VOLUME_DIRECTION_INFO,
    SKY_BOX_VOLUME_DIRECTION_MONITORS,
    SKY_BOX_VOLUME_MOTION_MONITORS,
    SKY_BOX_VOLUME_RESPONSE_INFO,
    SKY_BOX_VOLUME_SHAPE_INFO,
    SKY_BOX_VOLUME_SPEED_MONITORS,
    SKY_BOX_VOLUME_STARS_INFO,
    SKY_BOX_VOLUME_WARP_INFO,
} from "./SkyBoxGuiMeta";

export type { SkyBoxMotionSource, SkyBoxWorldSource } from "./SkyBox/SkyBoxOriginalRenderer";
export type { SkyBoxConfig, SkyBoxRenderType } from "./SkyBoxConfig";

type SkyBoxConstructorOptions = {
    defaultType?: SkyBoxRenderType;
};

export type SkyBoxVolumeConfigPatch = Partial<SkyBoxStarVolumeConfig>;

export class SkyBox extends Group {
    static guiFolder: FolderApi | null = null;

    readonly config: SkyBoxConfig;
    readonly materials: Material[];

    private readonly _defaultType: SkyBoxRenderType;
    private readonly _originalRenderer: SkyBoxOriginalRenderer;
    private readonly _volumeRenderer: SkyBoxStarVolumeRenderer;
    private _originalFolder: FolderApi | null = null;
    private _volumeFolder: FolderApi | null = null;
    private _morphFolder: FolderApi | null = null;
    private readonly _manualBindings: any[] = [];
    private readonly _hybridBindings: any[] = [];
    private readonly _randomSourceBindings: any[] = [];
    private readonly _nightGridBindings: any[] = [];
    private readonly _curvedPathBindings: any[] = [];
    private readonly _flowBindings: any[] = [];
    private readonly _curveControls: CustomBezierControl[] = [];
    private readonly _quickControlTargetDisposers: Array<() => void> = [];

    get shaderMat() {
        return this._originalRenderer.shaderMat;
    }

    get skyboxMesh() {
        return this._originalRenderer.skyboxMesh;
    }

    get guiFolder() {
        return SkyBox.guiFolder;
    }

    get starGuiFolder() {
        return this._volumeFolder;
    }

    get ownsStarField() {
        return this.config.sky.enabled !== false
            && (this.config.sky.type === "star_volume" || this.config.sky.type === "star_morph");
    }

    get usesEmissionBackgroundComposition() {
        return this.ownsStarField;
    }

    getStarRuntime() {
        return this._volumeRenderer.runtime;
    }

    constructor({ defaultType = "original" }: SkyBoxConstructorOptions = {}) {
        super();
        this._defaultType = defaultType;
        const defaults = createSkyBoxConfigDefaults(defaultType);
        const savedConfig = options.Get("sky_box_config", null) as Partial<SkyBoxConfig> | null;
        const loadedConfig = options.Read("sky_box_config", defaults, true) as SkyBoxConfig;
        const savedVolume = savedConfig?.sky?.volume as any;
        const legacyResponse = savedVolume?.effectTimeRange;
        if (
            legacyResponse
            && savedVolume?.effectRiseTime == null
            && savedVolume?.effectFallTime == null
        ) {
            loadedConfig.sky.volume.effectRiseTime = Number(legacyResponse.max);
            loadedConfig.sky.volume.effectFallTime = Number(legacyResponse.min);
        }
        this.config = normalizeSkyBoxConfigInPlace(loadedConfig, defaultType);
        options.Set("sky_box_config", this.config);

        this._originalRenderer = new SkyBoxOriginalRenderer(this.config.sky);
        this._volumeRenderer = new SkyBoxStarVolumeRenderer(this.config.sky.volume);
        this.materials = [
            this._originalRenderer.shaderMat,
            this._volumeRenderer.starMaterial,
            this._volumeRenderer.curveMaterial,
        ];
        this.add(this._originalRenderer, this._volumeRenderer);
        this._syncRenderType();
    }

    saveConfig() {
        normalizeSkyBoxConfigInPlace(this.config, this._defaultType);
        options.Set("sky_box_config", this.config);
        this._syncRenderType();
        this._syncGuiVisibility();
    }

    setEnabled(enabled: boolean, commit = true) {
        this.config.sky.enabled = enabled;
        this._applyRuntimeConfig(commit);
    }

    setRenderType(type: SkyBoxRenderType, commit = true) {
        this.config.sky.type = type;
        this.config.sky.enabled = true;
        this._applyRuntimeConfig(commit);
    }

    applyVolumeConfigPatch(patch: SkyBoxVolumeConfigPatch, commit = true) {
        const target = this.config.sky.volume as unknown as Record<string, any>;
        Object.entries(patch as Record<string, any>).forEach(([key, value]) => {
            if (value === undefined) return;
            const current = target[key];
            if (Array.isArray(current) && Array.isArray(value)) {
                current.splice(0, current.length, ...value);
                return;
            }
            if (
                current
                && value
                && typeof current === "object"
                && typeof value === "object"
            ) {
                Object.assign(current, value);
                return;
            }
            target[key] = value;
        });

        normalizeSkyBoxConfigInPlace(this.config, this._defaultType);
        this._syncRenderType();
        if (!commit) return;
        this._syncGuiVisibility();
        options.Set("sky_box_config", this.config);
        if (SkyBox.guiFolder) this._refreshGui(SkyBox.guiFolder);
    }

    setEffectCurvePreset(preset: CurvePresetName, commit = true) {
        const patch: SkyBoxVolumeConfigPatch = { effectCurvePreset: preset };
        if (preset !== "custom") {
            patch.effectCurve = cloneCurve(CURVE_PRESETS[preset] ?? CURVE_PRESETS.ease_in_out);
        }
        this.applyVolumeConfigPatch(patch, commit);
    }

    fitActivationSpeedToMotionLimits(commit = true) {
        const cruiseSpeed = Math.max(0, this._volumeRenderer.runtime.cruise_speed);
        if (cruiseSpeed <= 0.0001) return false;
        const boostReference = Math.max(cruiseSpeed, this._volumeRenderer.runtime.boost_speed);
        const fullSpeed = boostReference > cruiseSpeed + 0.0001
            ? boostReference
            : Math.max(cruiseSpeed + 0.05, cruiseSpeed * 1.25);
        this.applyVolumeConfigPatch({
            effectSpeedRange: { min: cruiseSpeed, max: fullSpeed },
        }, commit);
        return true;
    }

    setNightFactor(value: number) {
        this._volumeRenderer.setNightFactor(value);
    }

    private _applyRuntimeConfig(commit: boolean) {
        normalizeSkyBoxConfigInPlace(this.config, this._defaultType);
        this._syncRenderType();
        this._syncGuiVisibility();
        if (!commit) return;
        options.Set("sky_box_config", this.config);
        if (SkyBox.guiFolder) this._refreshGui(SkyBox.guiFolder);
    }

    private _syncRenderType() {
        const enabled = this.config.sky.enabled !== false;
        const volumeActive = this.config.sky.type === "star_volume" || this.config.sky.type === "star_morph";
        this.visible = enabled;
        this._originalRenderer.visible = enabled && this.config.sky.type === "original";
        this._volumeRenderer.visible = enabled && volumeActive;
        this._volumeRenderer.setMorphProfile(this.config.sky.type === "star_morph");
    }

    private _syncGuiVisibility() {
        const originalActive = this.config.sky.type === "original";
        if (this._originalFolder) {
            this._originalFolder.hidden = !originalActive;
            this._originalFolder.disabled = !originalActive;
        }
        if (this._volumeFolder) {
            this._volumeFolder.hidden = originalActive;
            this._volumeFolder.disabled = originalActive;
        }
        if (this._morphFolder) {
            const morphActive = this.config.sky.type === "star_morph";
            this._morphFolder.hidden = !morphActive;
            this._morphFolder.disabled = !morphActive;
        }
        const manualActive = this.config.sky.volume.followHero !== true;
        this._manualBindings.forEach((binding) => {
            binding.hidden = !manualActive;
            binding.disabled = !manualActive;
        });
        const volume = this.config.sky.volume;
        const morphActive = this.config.sky.type === "star_morph";
        const nightGridActive = morphActive && volume.starSource === "night_grid";
        const randomSourceActive = !morphActive || !nightGridActive;
        this._randomSourceBindings.forEach((binding) => {
            binding.hidden = !randomSourceActive;
            binding.disabled = !randomSourceActive;
        });
        this._nightGridBindings.forEach((binding) => {
            binding.hidden = !nightGridActive;
            binding.disabled = !nightGridActive;
        });
        const curvedPathActive = morphActive && volume.trailPathMode !== "straight";
        this._curvedPathBindings.forEach((binding) => {
            binding.hidden = !curvedPathActive;
            binding.disabled = !curvedPathActive;
        });
        const flowActive = curvedPathActive && volume.trailPathMode === "flow";
        this._flowBindings.forEach((binding) => {
            binding.hidden = !flowActive;
            binding.disabled = !flowActive;
        });
        const hybridActive = randomSourceActive && volume.spatialMode === "hybrid";
        this._hybridBindings.forEach((binding) => {
            binding.hidden = !hybridActive;
            binding.disabled = !hybridActive;
        });
    }

    private _refreshGui(gui: FolderApi) {
        this._curveControls.forEach((control) => control.sync());
        this._syncGuiVisibility();
        (gui as any).refresh?.();
    }

    initGUI(parentFolder: FolderApi = options.gui as unknown as FolderApi, parentAncestors: FolderApi[] = []) {
        this._quickControlTargetDisposers.splice(0).forEach((dispose) => dispose());
        const gui = SkyBox.guiFolder = parentFolder.addFolder({
            title: SKY_BOX_GUI.folder,
            expanded: false,
        });
        const sky = this.config.sky;
        const volume = sky.volume;
        const saveAndRefresh = () => {
            this.saveConfig();
            this._refreshGui(gui);
        };
		const defaults = () => createSkyBoxConfigDefaults(this._defaultType).sky;

        addConfigDescriptionList({
            folder: gui,
            expanded: false,
            items: SKY_BOX_ROOT_INFO,
        });

        addConfigResetButton({
            folder: gui,
            target: sky as unknown as Record<string, any>,
            getDefaults: () => defaults() as unknown as Record<string, any>,
            tooltip: "Сбросить все настройки SkyBox",
            onReset: saveAndRefresh,
        });
        addConfigSectionBlade({
            folder: gui,
            title: "Runtime",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_RUNTIME_INFO },
            reset: {
                target: sky as unknown as Record<string, any>,
                getDefaults: () => ({ enabled: true, type: this._defaultType }),
                tooltip: "Сбросить режим работы SkyBox",
                onReset: saveAndRefresh,
            },
		});
		const enabledBinding = gui.addInput(sky, "enabled", { label: "enabled" }).on("change", saveAndRefresh);
		addConfigEnableToggle({
			folder: gui,
			getEnabled: () => sky.enabled !== false,
			setEnabled: (enabled) => {
				sky.enabled = enabled;
				saveAndRefresh();
			},
			tooltip: "Показывает или скрывает SkyBox и его звёзды; настройки остаются доступными",
			sourceBinding: enabledBinding,
		});
        const typeBinding = gui.addInput(sky, "type", {
            label: "type",
            options: {
                Original: "original",
                "Star volume": "star_volume",
                "Star morph": "star_morph",
            },
        }).on("change", saveAndRefresh);

        const original = this._originalFolder = gui.addFolder({ title: "Original", expanded: false });
        addConfigDescriptionList({ folder: original, expanded: false, items: SKY_BOX_ORIGINAL_INFO });
        addConfigResetButton({
            folder: original,
            target: sky as unknown as Record<string, any>,
            getDefaults: () => {
                const value = defaults();
                return {
                    glow: value.glow,
                    count: value.count,
                    saturation: value.saturation,
                    length: value.length,
                    width: value.width,
                    speed: value.speed,
                    angle: value.angle,
                    followHero: value.followHero,
                    followGlowDelta: value.followGlowDelta,
                    followSpeedDelta: value.followSpeedDelta,
                };
            },
            tooltip: "Сбросить все настройки режима Original",
            onReset: saveAndRefresh,
        });
        addConfigSectionBlade({
            folder: original,
            title: "Appearance",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_APPEARANCE_INFO },
            reset: {
                target: sky as unknown as Record<string, any>,
                getDefaults: () => {
                    const value = defaults();
                    return {
                        glow: value.glow,
                        count: value.count,
                        saturation: value.saturation,
                        length: value.length,
                        width: value.width,
                    };
                },
                tooltip: "Сбросить внешний вид режима Original",
                onReset: saveAndRefresh,
            },
        });
        original.addInput(sky, "glow", { min: 0, max: 8, step: 0.01 }).on("change", this.saveConfig.bind(this));
        original.addInput(sky, "count", { min: 16, max: 2048, step: 1 }).on("change", this.saveConfig.bind(this));
        original.addInput(sky, "saturation", { min: 0, max: 3, step: 0.01 }).on("change", this.saveConfig.bind(this));
        original.addInput(sky, "length", { min: 0.1, max: 5, step: 0.01 }).on("change", this.saveConfig.bind(this));
        original.addInput(sky, "width", { min: 0.1, max: 5, step: 0.01 }).on("change", this.saveConfig.bind(this));

        addConfigSectionBlade({
            folder: original,
            title: "Motion",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_MOTION_INFO },
            reset: {
                target: sky as unknown as Record<string, any>,
                getDefaults: () => ({ speed: defaults().speed, angle: defaults().angle }),
                tooltip: "Сбросить движение режима Original",
                onReset: saveAndRefresh,
            },
        });
        original.addInput(sky, "speed", { min: 0, max: 5, step: 0.01 }).on("change", this.saveConfig.bind(this));
        original.addInput(sky, "angle", { min: -180, max: 180, step: 0.1 }).on("change", this.saveConfig.bind(this));

        addConfigSectionBlade({
            folder: original,
            title: "Hero response",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_HERO_INFO },
            reset: {
                target: sky as unknown as Record<string, any>,
                getDefaults: () => ({
                    followHero: defaults().followHero,
                    followGlowDelta: defaults().followGlowDelta,
                    followSpeedDelta: defaults().followSpeedDelta,
                }),
                tooltip: "Сбросить реакцию режима Original на Hero",
                onReset: saveAndRefresh,
            },
        });
        original.addInput(sky, "followHero", { label: "follow hero" }).on("change", this.saveConfig.bind(this));
        original.addInput(sky, "followGlowDelta", { label: "glow delta", min: 0, max: 1, step: 0.01 }).on("change", this.saveConfig.bind(this));
        original.addInput(sky, "followSpeedDelta", { label: "speed delta", min: 0, max: 5, step: 0.01 }).on("change", this.saveConfig.bind(this));

        const starVolume = this._volumeFolder = gui.addFolder({ title: "Star Field", expanded: true });
        addConfigDescriptionList({
            folder: starVolume,
            expanded: false,
            items: [...SKY_BOX_STAR_FIELD_INFO, ...SKY_BOX_OPTIMIZATION_INFO],
            model: this._volumeRenderer.runtime,
            monitors: SKY_BOX_OPTIMIZATION_MONITORS,
        });
        addConfigResetButton({
            folder: starVolume,
            target: volume as unknown as Record<string, any>,
            getDefaults: () => defaults().volume as unknown as Record<string, any>,
            tooltip: "Сбросить все настройки Star Field",
            onReset: saveAndRefresh,
        });
        addConfigSectionBlade({
            folder: starVolume,
            title: "Stars",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_VOLUME_STARS_INFO },
            reset: {
                target: volume as unknown as Record<string, any>,
                getDefaults: () => {
                    const value = defaults().volume;
                    return {
                        seed: value.seed,
                        count: value.count,
                        volumeSize: value.volumeSize,
                        spatialMode: value.spatialMode,
                        backdropShare: value.backdropShare,
                        sizeRange: value.sizeRange,
                        brightnessRange: value.brightnessRange,
                        twinkle: value.twinkle,
                    };
                },
                tooltip: "Сбросить раскладку и параметры звёзд",
                onReset: saveAndRefresh,
            },
        });
        this._randomSourceBindings.push(
            starVolume.addInput(volume, "spatialMode", {
                label: "layout",
                options: {
                    Backdrop: "backdrop",
                    Volume: "volume",
                    Hybrid: "hybrid",
                },
            }).on("change", saveAndRefresh),
        );
        const backdropShareBinding = starVolume.addInput(volume, "backdropShare", {
            label: "backdrop share",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", this.saveConfig.bind(this));
        this._hybridBindings.push(backdropShareBinding);
        this._randomSourceBindings.push(backdropShareBinding);
        starVolume.addInput(volume, "seed", { min: 1, max: 999999, step: 1 }).on("change", this.saveConfig.bind(this));
        const countBinding = starVolume.addInput(volume, "count", { min: 64, max: 16384, step: 1 }).on("change", this.saveConfig.bind(this));
        this._randomSourceBindings.push(
            starVolume.addInput(volume, "volumeSize", { label: "volume", min: 80, max: 2000, step: 1 }).on("change", this.saveConfig.bind(this)),
        );
        starVolume.addInput(volume, "sizeRange", { label: "size", min: 0.2, max: 8, step: 0.01 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "brightnessRange", { label: "brightness", min: 0.02, max: 4, step: 0.01 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "twinkle", { min: 0, max: 1, step: 0.01 }).on("change", this.saveConfig.bind(this));

        addConfigSectionBlade({
            folder: starVolume,
            title: "Shape / light",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_VOLUME_SHAPE_INFO },
            reset: {
                target: volume as unknown as Record<string, any>,
                getDefaults: () => {
                    const value = defaults().volume;
                    return {
                        softness: value.softness,
                        headBrightness: value.headBrightness,
                        exposure: value.exposure,
                    };
                },
                tooltip: "Сбросить форму и яркость звёзд",
                onReset: saveAndRefresh,
            },
        });
        starVolume.addInput(volume, "softness", { min: 0, max: 1, step: 0.01 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "headBrightness", { label: "head", min: 0, max: 1.5, step: 0.01 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "exposure", { min: 0.05, max: 4, step: 0.01 }).on("change", this.saveConfig.bind(this));

        addConfigSectionBlade({
            folder: starVolume,
            title: "Star profile",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_MORPH_INFO },
            reset: {
                target: volume as unknown as Record<string, any>,
                getDefaults: () => {
                    const value = defaults().volume;
                    return {
                        starVisualMode: value.starVisualMode,
                        softStarShare: value.softStarShare,
                        crossStarShare: value.crossStarShare,
                        idleShimmer: value.idleShimmer,
                        warpShare: value.warpShare,
                        morphRayLengthRange: value.morphRayLengthRange,
                        morphRayWidth: value.morphRayWidth,
                        morphRayShare: value.morphRayShare,
                        morphRayFadeRange: value.morphRayFadeRange,
                        morphTrailWidth: value.morphTrailWidth,
                        morphTipBrightness: value.morphTipBrightness,
                    };
                },
                tooltip: "Сбросить профиль формы звёзд",
                onReset: saveAndRefresh,
            },
        });
        const starVisualModeBinding = starVolume.addInput(volume, "starVisualMode", {
            label: "star profile",
            options: {
                Classic: "classic",
                "Points -> laser": "points_laser",
            },
        }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "softStarShare", {
            label: "soft share",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "crossStarShare", {
            label: "cross share",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "idleShimmer", {
            label: "idle shimmer",
            min: 0,
            max: 3,
            step: 0.01,
        }).on("change", this.saveConfig.bind(this));
        const warpShareBinding = starVolume.addInput(volume, "warpShare", {
            label: "moving share",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "morphRayLengthRange", {
            label: "ray length",
            min: 0.5,
            max: 12,
            step: 0.01,
        }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "morphRayWidth", {
            label: "ray width",
            min: 0.04,
            max: 0.8,
            step: 0.001,
        }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "morphRayShare", {
            label: "long ray share",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "morphRayFadeRange", {
            label: "ray fade",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "morphTrailWidth", {
            label: "trail / star",
            min: 0.08,
            max: 1.5,
            step: 0.01,
        }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "morphTipBrightness", {
            label: "tip light",
            min: 0.25,
            max: 3,
            step: 0.01,
        }).on("change", this.saveConfig.bind(this));

        const starMorph = this._morphFolder = starVolume.addFolder({ title: "Star Morph", expanded: true });
        addConfigDescriptionList({ folder: starMorph, expanded: false, items: SKY_BOX_STAR_MORPH_INFO });
        addConfigResetButton({
            folder: starMorph,
            target: volume as unknown as Record<string, any>,
            getDefaults: () => {
                const value = defaults().volume;
                return {
                    starSource: value.starSource,
                    nightGridDensity: value.nightGridDensity,
                    nightGridScale: value.nightGridScale,
                    nightGridIntensity: value.nightGridIntensity,
                    trailPathMode: value.trailPathMode,
                    trailQuality: value.trailQuality,
                    historyTime: value.historyTime,
                    curveStrength: value.curveStrength,
                    waveAmplitudeRange: value.waveAmplitudeRange,
                    waveFrequencyRange: value.waveFrequencyRange,
                };
            },
            tooltip: "Сбросить источник и траекторию Star Morph",
            onReset: saveAndRefresh,
        });
        addConfigSectionBlade({
            folder: starMorph,
            title: "Morph source",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_MORPH_SOURCE_INFO },
            reset: {
                target: volume as unknown as Record<string, any>,
                getDefaults: () => {
                    const value = defaults().volume;
                    return {
                        starSource: value.starSource,
                        nightGridDensity: value.nightGridDensity,
                        nightGridScale: value.nightGridScale,
                        nightGridIntensity: value.nightGridIntensity,
                    };
                },
                tooltip: "Сбросить источник Star Morph",
                onReset: saveAndRefresh,
            },
        });
        const starSourceBinding = starMorph.addInput(volume, "starSource", {
            label: "star source",
            options: {
                "Night grid": "night_grid",
                "Volume random": "random",
            },
        }).on("change", saveAndRefresh);
        this._nightGridBindings.push(
            starMorph.addInput(volume, "nightGridDensity", {
                label: "grid density",
                min: 0,
                max: 1,
                step: 0.001,
            }).on("change", this.saveConfig.bind(this)),
            starMorph.addInput(volume, "nightGridScale", {
                label: "grid scale",
                min: 0.2,
                max: 1.5,
                step: 0.01,
            }).on("change", this.saveConfig.bind(this)),
            starMorph.addInput(volume, "nightGridIntensity", {
                label: "grid intensity",
                min: 0,
                max: 4,
                step: 0.01,
            }).on("change", this.saveConfig.bind(this)),
        );
        addConfigSectionBlade({
            folder: starMorph,
            title: "Trail path",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_MORPH_PATH_INFO },
            reset: {
                target: volume as unknown as Record<string, any>,
                getDefaults: () => {
                    const value = defaults().volume;
                    return {
                        trailPathMode: value.trailPathMode,
                        trailQuality: value.trailQuality,
                        historyTime: value.historyTime,
                        curveStrength: value.curveStrength,
                        waveAmplitudeRange: value.waveAmplitudeRange,
                        waveFrequencyRange: value.waveFrequencyRange,
                    };
                },
                tooltip: "Сбросить траекторию шлейфа Star Morph",
                onReset: saveAndRefresh,
            },
        });
        const trailPathBinding = starMorph.addInput(volume, "trailPathMode", {
            label: "trail path",
            options: {
                Straight: "straight",
                "Motion history": "history",
                Flow: "flow",
            },
        }).on("change", saveAndRefresh);
        this._curvedPathBindings.push(
            starMorph.addInput(volume, "trailQuality", {
                label: "segments",
                options: { "Low · 4": "low", "Balanced · 6": "balanced", "High · 8": "high" },
            }).on("change", this.saveConfig.bind(this)),
            starMorph.addInput(volume, "historyTime", {
                label: "history time",
                min: 0.1,
                max: 4,
                step: 0.01,
            }).on("change", this.saveConfig.bind(this)),
            starMorph.addInput(volume, "curveStrength", {
                label: "history mix",
                min: 0,
                max: 1,
                step: 0.01,
            }).on("change", this.saveConfig.bind(this)),
        );
        this._flowBindings.push(
            starMorph.addInput(volume, "waveAmplitudeRange", {
                label: "wave amplitude",
                min: 0,
                max: 0.2,
                step: 0.001,
            }).on("change", this.saveConfig.bind(this)),
            starMorph.addInput(volume, "waveFrequencyRange", {
                label: "wave frequency",
                min: 0.1,
                max: 3,
                step: 0.01,
            }).on("change", this.saveConfig.bind(this)),
        );

        addConfigSectionBlade({
            folder: starVolume,
            title: "Speed -> Warp",
            accent: SKY_BOX_GUI.accent,
            info: {
                items: SKY_BOX_VOLUME_RESPONSE_INFO,
                model: this._volumeRenderer.runtime,
                monitors: SKY_BOX_VOLUME_SPEED_MONITORS,
            },
            reset: {
                target: volume as unknown as Record<string, any>,
                getDefaults: () => {
                    const value = defaults().volume;
                    return {
                        followHero: value.followHero,
                        manualEffect: value.manualEffect,
                        manualYaw: value.manualYaw,
                        manualPitch: value.manualPitch,
                        inputScale: value.inputScale,
                        effectSpeedRange: value.effectSpeedRange,
                        effectRiseTime: value.effectRiseTime,
                        effectFallTime: value.effectFallTime,
                        effectCurve: value.effectCurve,
                        effectCurvePreset: value.effectCurvePreset,
                    };
                },
                tooltip: "Сбросить реакцию Speed -> Warp",
                onReset: saveAndRefresh,
            },
        });
        const fitActivationButton = starVolume.addButton({ title: "Fit to Hero" }).on("click", () => {
            this.fitActivationSpeedToMotionLimits(true);
            this._refreshGui(gui);
        });
        fitActivationButton.element.title = "Подогнать диапазон активации под текущие скорости Hero cruise и boost";
        starVolume.addInput(volume, "followHero", { label: "follow hero" }).on("change", saveAndRefresh);
        this._manualBindings.push(
            starVolume.addInput(volume, "manualEffect", { label: "manual effect", min: 0, max: 1, step: 0.001 }).on("change", this.saveConfig.bind(this)),
            starVolume.addInput(volume, "manualYaw", { label: "manual yaw", min: -180, max: 180, step: 0.1 }).on("change", this.saveConfig.bind(this)),
            starVolume.addInput(volume, "manualPitch", { label: "manual pitch", min: -89, max: 89, step: 0.1 }).on("change", this.saveConfig.bind(this)),
        );
        starVolume.addInput(volume, "inputScale", { label: "input scale", min: 0, max: 10, step: 0.001 }).on("change", this.saveConfig.bind(this));
        const effectSpeedBinding = starVolume.addInput(volume, "effectSpeedRange", { label: "activation speed", min: 0, max: 20, step: 0.001 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "effectRiseTime", { label: "rise time", min: 0.01, max: 8, step: 0.01 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "effectFallTime", { label: "fall time", min: 0.01, max: 8, step: 0.01 }).on("change", this.saveConfig.bind(this));
        this._curveControls.push(addCustomBezierControl({
            folder: starVolume,
            model: volume as unknown as Record<string, any>,
            curveKey: "effectCurve",
            presetKey: "effectCurvePreset",
            labelPreset: "effect curve",
            labelCurve: "effect ramp",
            onChange: this.saveConfig.bind(this),
        }));

        addConfigSectionBlade({
            folder: starVolume,
            title: "Direction",
            accent: SKY_BOX_GUI.accent,
            info: {
                items: SKY_BOX_VOLUME_DIRECTION_INFO,
                model: this._volumeRenderer.runtime,
                monitors: SKY_BOX_VOLUME_DIRECTION_MONITORS,
            },
            reset: {
                target: volume as unknown as Record<string, any>,
                getDefaults: () => {
                    const value = defaults().volume;
                    return {
                        directionFollowTime: value.directionFollowTime,
                        directionCurve: value.directionCurve,
                        directionCurvePreset: value.directionCurvePreset,
                    };
                },
                tooltip: "Сбросить сглаживание направления",
                onReset: saveAndRefresh,
            },
        });
        starVolume.addInput(volume, "directionFollowTime", { label: "direction time", min: 0.01, max: 8, step: 0.01 }).on("change", this.saveConfig.bind(this));
        this._curveControls.push(addCustomBezierControl({
            folder: starVolume,
            model: volume as unknown as Record<string, any>,
            curveKey: "directionCurve",
            presetKey: "directionCurvePreset",
            labelPreset: "direction curve",
            labelCurve: "direction ramp",
            onChange: this.saveConfig.bind(this),
        }));

        addConfigSectionBlade({
            folder: starVolume,
            title: "Trail / color",
            accent: SKY_BOX_GUI.accent,
            info: { items: SKY_BOX_VOLUME_WARP_INFO },
            reset: {
                target: volume as unknown as Record<string, any>,
                getDefaults: () => {
                    const value = defaults().volume;
                    return {
                        travelSpeedRange: value.travelSpeedRange,
                        trailLengthRange: value.trailLengthRange,
                        streakWidth: value.streakWidth,
                        glow: value.glow,
                        rgbSpreadRange: value.rgbSpreadRange,
                        saturation: value.saturation,
                        colorMode: value.colorMode,
                    };
                },
                tooltip: "Сбросить параметры шлейфа и цвета",
                onReset: saveAndRefresh,
            },
        });
        starVolume.addInput(volume, "travelSpeedRange", { label: "travel speed", min: 0, max: 1200, step: 1 }).on("change", this.saveConfig.bind(this));
        const trailLengthBinding = starVolume.addInput(volume, "trailLengthRange", { label: "trail length", min: 0, max: 500, step: 1 }).on("change", this.saveConfig.bind(this));
        const streakWidthBinding = starVolume.addInput(volume, "streakWidth", { label: "width", min: 0.2, max: 5, step: 0.01 }).on("change", this.saveConfig.bind(this));
        const glowBinding = starVolume.addInput(volume, "glow", { min: 0, max: 4, step: 0.01 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "rgbSpreadRange", { label: "rgb spread", min: 0, max: 3, step: 0.001 }).on("change", this.saveConfig.bind(this));
        starVolume.addInput(volume, "saturation", { min: 0, max: 2, step: 0.01 }).on("change", this.saveConfig.bind(this));
        const colorBinding = starVolume.addInput(volume, "colorMode", {
            label: "color",
            options: { Mix: "mixed", Spectrum: "spectrum", Classic: "classic" },
        }).on("change", this.saveConfig.bind(this));

        const registerQuickTarget = (
            id: SunFlyQuickControlTargetId,
            targetAncestors: FolderApi[],
            target: { element: HTMLElement },
        ) => {
            this._quickControlTargetDisposers.push(registerSunFlyQuickControlTarget(id, {
                root: options.gui as unknown as FolderApi,
                ancestors: [...parentAncestors, ...targetAncestors],
                target,
            }));
        };
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.skyEnabled, [gui], enabledBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.skyType, [gui], typeBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.skyCount, [gui, starVolume], countBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.skyStarProfile, [gui, starVolume], starVisualModeBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.skyStarSource, [gui, starVolume, starMorph], starSourceBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.skyWarpShare, [gui, starVolume], warpShareBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.skyTrailPath, [gui, starVolume, starMorph], trailPathBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.skyEffectSpeed, [gui, starVolume], effectSpeedBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.skyTrailLength, [gui, starVolume], trailLengthBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.skyStreakWidth, [gui, starVolume], streakWidthBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.skyGlow, [gui, starVolume], glowBinding);
        registerQuickTarget(SUNFLY_QUICK_CONTROL_TARGETS.skyColor, [gui, starVolume], colorBinding);

        addConfigSectionBlade({
            folder: starVolume,
            title: "Debug",
            accent: SKY_BOX_GUI.accent,
            info: {
                items: SKY_BOX_VOLUME_DEBUG_INFO,
                model: this._volumeRenderer.runtime,
                monitors: SKY_BOX_VOLUME_MOTION_MONITORS,
            },
            reset: {
                target: volume as unknown as Record<string, any>,
                getDefaults: () => ({ debugMode: defaults().volume.debugMode }),
                tooltip: "Сбросить shader debug-режим",
                onReset: saveAndRefresh,
            },
        });
        starVolume.addInput(volume, "debugMode", {
            label: "debug",
            options: { Final: 0, Stars: 1, Trails: 2, Doppler: 3, Rays: 4, Static: 5, Moving: 6 },
        }).on("change", this.saveConfig.bind(this));

        this._syncGuiVisibility();
    }

    update(
        delta: number,
        hero?: SkyBoxMotionSource | null,
        camera?: Camera | null,
        world?: SkyBoxWorldSource | null,
    ) {
        this._syncRenderType();
        if (!this.visible) {
            this._originalRenderer.syncMotionState(hero, world);
            return;
        }

        if (this.config.sky.type === "original") {
            this._originalRenderer.update(delta, hero, camera, world);
            return;
        }

        this._originalRenderer.syncMotionState(hero, world);
        if (camera) {
            this._volumeRenderer.update(delta, camera, hero);
        }
    }

    dispose() {
        this._quickControlTargetDisposers.splice(0).forEach((dispose) => dispose());
        this._originalRenderer.dispose();
        this._volumeRenderer.dispose();
        this.removeFromParent();
    }
}
