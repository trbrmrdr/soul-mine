import { Camera, Scene } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer";
import { Pass } from "three/examples/jsm/postprocessing/Pass";
import { FolderApi } from "tweakpane";

import { addConfigDescriptionList, addConfigResetButton } from "../tweakpane/TweakpaneTools";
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

    private _composer: EffectComposer | null = null;
    private _attached = false;
    private _guiInitialized = false;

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

        const width = Math.max(1, composer.renderTarget1?.width ?? 1);
        const height = Math.max(1, composer.renderTarget1?.height ?? 1);
        for (const pass of this._passes()) pass.setSize?.(width, height);
        this._syncPasses();
        this._attached = true;
    }

    initGUI(parent?: FolderApi) {
        if (this._guiInitialized) return;
        const folder = parent ?? this._options.gui.addFolder({ title: "Effects", expanded: false });
        const changed = () => this.saveAndSync();

        addBloomGui(folder, this.config.bloom, this.bloomPass.runtime, changed);
        addPencilGui(folder, this.config.pencil, this.pencilPass.runtime, changed);
        addAquaGui(folder, this.config.aqua, this.aquaPass.runtime, changed);
        addStreakGui({ parent: folder, config: this.config.streak, runtime: this.streakPass.runtime, onChange: changed });
        addRecolorGui({ parent: folder, config: this.config.recolor, runtime: this.recolorPass.runtime, onChange: changed });
        addGlitchGui({ parent: folder, config: this.config.glitch, runtime: this.glitchPass.runtime, onChange: changed });

        addConfigDescriptionList({ folder, items: POST_EFFECTS_INFO });
        addConfigResetButton({
            folder,
            target: this.config,
            getDefaults: createPostEffectsConfigDefaults,
            onReset: changed,
        });
        this._guiInitialized = true;
    }

    saveAndSync() {
        normalizePostEffectsConfigInPlace(this.config);
        this._options.Set(POST_EFFECTS_STORAGE_KEY, this.config);
        this._syncPasses();
    }

    detach() {
        if (!this._composer) return;
        for (const pass of this._passes()) this._composer.removePass(pass);
        this._composer = null;
        this._attached = false;
    }

    dispose() {
        this.detach();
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
        ];
    }

    private _syncPasses() {
        this.streakPass.setConfig(this.config.streak);
        this.bloomPass.setConfig(this.config.bloom);
        this.pencilPass.setConfig(this.config.pencil);
        this.aquaPass.enabled = this.config.aqua.enabled;
        this.aquaPass.setScaleResolution(this.config.aqua.resolutionScale);
        this.aquaPass.setSampleCount(this.config.aqua.sampleCount);
        this.recolorPass.setConfig(this.config.recolor);
        this.glitchPass.setConfig(this.config.glitch);
    }
}
