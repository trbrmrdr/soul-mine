import { Camera, Scene } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer";
import { Pass } from "three/examples/jsm/postprocessing/Pass";
import { FolderApi } from "tweakpane";

import {
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    syncConfigEnableToggles,
    type ConfigEnableState,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { EffectPass as AquaPass } from "./AquaEffect/EffectPass";
import { addAquaGui } from "./AquaEffect/AquaGui";
import { addBloomGui } from "./Bloom/BloomGui";
import { BloomPass } from "./Bloom/BloomPass";
import { addGlitchGui } from "./Glitch/GlitchGui";
import { GlitchPass } from "./Glitch/GlitchPass";
import { addPencilGui } from "./PencilLines/PencilGui";
import { PencilLinesPass } from "./PencilLines/PencilLinesPass";
import {
    createPostEffectsConfigDefaults,
    migrateLegacyPostEffectsConfig,
    normalizePostEffectsConfig,
    normalizePostEffectsConfigInPlace,
    POST_EFFECTS_STORAGE_KEY,
    PostEffectsConfig,
} from "./PostEffectsConfig";
import { POST_EFFECTS_INFO } from "./PostEffectsGuiMeta";
import { addRecolorGui } from "./Recolor/RecolorGui";
import { RecolorPass } from "./Recolor/RecolorPass";
import { addStreakGui } from "./Streak/StreakGui";
import { StreakPass } from "./Streak/StreakPass";
import { addToneMappingGui } from "./ToneMapping/ToneMappingGui";
import { ToneMappingPass } from "./ToneMapping/ToneMappingPass";
import { addSmaaGui } from "./Smaa/SmaaGui";
import { SmaaPass } from "./Smaa/SmaaPass";

type EffectsOptions = {
    gui: { addFolder: (params: { title: string; expanded?: boolean }) => FolderApi };
    base?: any;
    Get: (key: string, fallback: unknown) => unknown;
    Set: (key: string, value: unknown) => unknown;
};

export class PostEffectsController {
    readonly config: PostEffectsConfig;
    readonly bloomPass: BloomPass;
    readonly pencilPass: PencilLinesPass;
    readonly aquaPass: AquaPass;
    readonly streakPass: StreakPass;
    readonly recolorPass: RecolorPass;
    readonly glitchPass: GlitchPass;
    readonly toneMappingPass: ToneMappingPass;
    readonly smaaPass: SmaaPass;
    guiFolder: FolderApi | null = null;
    readonly effectGuiFolders = new Map<keyof PostEffectsConfig, FolderApi>();

    private _composer: EffectComposer | null = null;
    private _attached = false;
    private _guiInitialized = false;
    private _enableRestoreSnapshot: Array<keyof PostEffectsConfig> = [];

    constructor(scene: Scene, getCamera: () => Camera, private readonly _options: EffectsOptions) {
        const stored = this._options.Get(POST_EFFECTS_STORAGE_KEY, null) as Partial<PostEffectsConfig> | null;
        const migrated = migrateLegacyPostEffectsConfig(stored, this._options.base);
        this.config = normalizePostEffectsConfig(migrated);

        this.streakPass = new StreakPass(this.config.streak);
        this.bloomPass = new BloomPass(this.config.bloom);
        this.pencilPass = new PencilLinesPass(scene, getCamera, this.config.pencil);
        this.aquaPass = new AquaPass({ sampleCount: this.config.aqua.sampleCount });
        this.recolorPass = new RecolorPass(scene, getCamera, this.config.recolor);
        this.glitchPass = new GlitchPass(this.config.glitch);
        this.toneMappingPass = new ToneMappingPass(this.config.toneMapping);
        this.smaaPass = new SmaaPass(this.config.smaa);
        this._syncPasses();
        this._options.Set(POST_EFFECTS_STORAGE_KEY, this.config);
    }

    attach(composer: EffectComposer, renderPass: Pass, outputPass: Pass) {
        if (this._attached && this._composer === composer) return;
        if (this._attached) this.detach();
        this._composer = composer;

        const renderIndex = composer.passes.indexOf(renderPass);
        let index = renderIndex >= 0 ? renderIndex + 1 : 0;
        for (const pass of [this.streakPass, this.bloomPass, this.pencilPass, this.aquaPass]) {
            composer.insertPass(pass, index++);
        }

        let outputIndex = composer.passes.indexOf(outputPass);
        composer.insertPass(this.recolorPass, outputIndex >= 0 ? outputIndex : composer.passes.length);
        outputIndex = composer.passes.indexOf(outputPass);
        composer.insertPass(this.glitchPass, outputIndex >= 0 ? outputIndex : composer.passes.length);
        // Tone mapping — предпоследний перед OutputPass (сжимает накопленный HDR),
        // SMAA — последний эффект (сглаживает почти финальный кадр). OutputPass делает sRGB.
        outputIndex = composer.passes.indexOf(outputPass);
        composer.insertPass(this.toneMappingPass, outputIndex >= 0 ? outputIndex : composer.passes.length);
        outputIndex = composer.passes.indexOf(outputPass);
        composer.insertPass(this.smaaPass, outputIndex >= 0 ? outputIndex : composer.passes.length);

        const width = Math.max(1, composer.renderTarget1?.width ?? 1);
        const height = Math.max(1, composer.renderTarget1?.height ?? 1);
        for (const pass of this._passes()) pass.setSize?.(width, height);
        this._syncPasses();
        this._attached = true;
    }

    initGUI(parent?: FolderApi) {
        if (this._guiInitialized) return;
        const folder = parent ?? this._options.gui.addFolder({ title: "Effects", expanded: false });
        this.guiFolder = folder;
        const changed = () => this.saveAndSync();

        const effectFolders = [
            [addBloomGui(folder, this.config.bloom, this.bloomPass.runtime, changed), this.config.bloom, "Bloom"],
            [addPencilGui(folder, this.config.pencil, this.pencilPass.runtime, changed), this.config.pencil, "Pencil"],
            [addAquaGui(folder, this.config.aqua, this.aquaPass.runtime, changed), this.config.aqua, "Aqua"],
            [addStreakGui({ parent: folder, config: this.config.streak, runtime: this.streakPass.runtime, onChange: changed }), this.config.streak, "Streak"],
            [addRecolorGui({ parent: folder, config: this.config.recolor, runtime: this.recolorPass.runtime, onChange: changed }), this.config.recolor, "Recolor"],
            [addGlitchGui({ parent: folder, config: this.config.glitch, runtime: this.glitchPass.runtime, onChange: changed }), this.config.glitch, "Glitch"],
            [addToneMappingGui({ parent: folder, config: this.config.toneMapping, runtime: this.toneMappingPass.runtime, onChange: changed }), this.config.toneMapping, "Tone Mapping"],
            [addSmaaGui({ parent: folder, config: this.config.smaa, runtime: this.smaaPass.runtime, onChange: changed }), this.config.smaa, "SMAA"],
        ] as const;
        this.effectGuiFolders.clear();
        this.effectGuiFolders.set("bloom", effectFolders[0][0]);
        this.effectGuiFolders.set("pencil", effectFolders[1][0]);
        this.effectGuiFolders.set("aqua", effectFolders[2][0]);
        this.effectGuiFolders.set("streak", effectFolders[3][0]);
        this.effectGuiFolders.set("recolor", effectFolders[4][0]);
        this.effectGuiFolders.set("glitch", effectFolders[5][0]);
        this.effectGuiFolders.set("toneMapping", effectFolders[6][0]);
        this.effectGuiFolders.set("smaa", effectFolders[7][0]);
        effectFolders.forEach(([effectFolder, config, name]) => {
            addConfigEnableToggle({
                folder: effectFolder,
                getEnabled: () => config.enabled === true,
                setEnabled: (enabled) => {
                    config.enabled = enabled;
                    changed();
                },
                tooltip: `${name} effect`,
            });
        });
        addConfigEnableToggle({
            folder,
            getEnabled: () => this.getEnableState() !== "off",
            getState: () => this.getEnableState(),
            getCount: () => this.getEnableCount(),
            setEnabled: (enabled) => this.setEnabled(enabled),
            tooltip: "Post effects",
        });

        addConfigDescriptionList({ folder, items: POST_EFFECTS_INFO });
        addConfigResetButton({
            folder,
            target: this.config,
            getDefaults: createPostEffectsConfigDefaults,
            onReset: changed,
        });
        this._guiInitialized = true;
    }

    saveAndSync(commit = true) {
        normalizePostEffectsConfigInPlace(this.config);
        this._syncPasses();
        if (commit) {
            this._options.Set(POST_EFFECTS_STORAGE_KEY, this.config);
            syncConfigEnableToggles();
        }
    }

    /** Обновляет только затронутые live-transition эффекты, без нормализации всего конфига. */
    syncRuntimePaths(paths: readonly string[]) {
        const effects = new Set(paths.map((path) => String(path || "").split(".")[0]));
        if (effects.has("streak")) this.streakPass.setConfig(this.config.streak);
        if (effects.has("bloom")) this.bloomPass.setConfig(this.config.bloom);
        if (effects.has("pencil")) this.pencilPass.setConfig(this.config.pencil);
        if (effects.has("aqua")) this.aquaPass.setConfig(this.config.aqua);
        if (effects.has("recolor")) this.recolorPass.setConfig(this.config.recolor);
        if (effects.has("glitch")) this.glitchPass.setConfig(this.config.glitch);
        if (effects.has("toneMapping")) this.toneMappingPass.setConfig(this.config.toneMapping);
        if (effects.has("smaa")) this.smaaPass.setConfig(this.config.smaa);
    }

    getEnableState(): ConfigEnableState {
        const configs = this._effectConfigs();
        const enabledCount = configs.reduce((count, config) => count + (config.enabled ? 1 : 0), 0);
        if (enabledCount === 0) return "off";
        return enabledCount === configs.length ? "on" : "mixed";
    }

    getEnableCount() {
        const configs = this._effectConfigs();
        return {
            enabled: configs.reduce((count, config) => count + (config.enabled ? 1 : 0), 0),
            total: configs.length,
        };
    }

    setEnabled(enabled: boolean) {
        const names = this._effectNames();
        if (!enabled) {
            const active = names.filter((name) => this.config[name].enabled === true);
            if (active.length > 0) this._enableRestoreSnapshot = active;
            names.forEach((name) => { this.config[name].enabled = false; });
        } else {
            const restore = this._enableRestoreSnapshot.length > 0
                ? this._enableRestoreSnapshot
                : names;
            restore.forEach((name) => { this.config[name].enabled = true; });
        }
        this.saveAndSync();
    }

    detach() {
        if (!this._composer) return;
        for (const pass of this._passes()) this._composer.removePass(pass);
        this._composer = null;
        this._attached = false;
    }

    dispose() {
        this.detach();
        this.effectGuiFolders.clear();
        this.guiFolder = null;
        for (const pass of this._passes()) pass.dispose?.();
    }

    private _passes(): Pass[] {
        return [
            this.streakPass,
            this.bloomPass,
            this.pencilPass,
            this.aquaPass,
            this.recolorPass,
            this.glitchPass,
            this.toneMappingPass,
            this.smaaPass,
        ];
    }

    private _effectNames(): Array<keyof PostEffectsConfig> {
        return ["bloom", "pencil", "aqua", "streak", "recolor", "glitch", "toneMapping", "smaa"];
    }

    private _effectConfigs() {
        return this._effectNames().map((name) => this.config[name]);
    }

    private _syncPasses() {
        this.streakPass.setConfig(this.config.streak);
        this.bloomPass.setConfig(this.config.bloom);
        this.pencilPass.setConfig(this.config.pencil);
        this.aquaPass.setConfig(this.config.aqua);
        this.recolorPass.setConfig(this.config.recolor);
        this.glitchPass.setConfig(this.config.glitch);
        this.toneMappingPass.setConfig(this.config.toneMapping);
        this.smaaPass.setConfig(this.config.smaa);
    }
}
