import {
    BloomConfig,
    createBloomConfigDefaults,
    normalizeBloomConfig,
    normalizeBloomConfigInPlace,
} from "./Bloom/BloomConfig";
import {
    AquaConfig,
    createAquaConfigDefaults,
    normalizeAquaConfig,
    normalizeAquaConfigInPlace,
} from "./AquaEffect/AquaConfig";
import {
    createGlitchConfigDefaults,
    GlitchConfig,
    normalizeGlitchConfig,
    normalizeGlitchConfigInPlace,
} from "./Glitch/GlitchConfig";
import {
    createPencilConfigDefaults,
    normalizePencilConfig,
    normalizePencilConfigInPlace,
    PencilConfig,
} from "./PencilLines/PencilConfig";
import {
    createRecolorConfigDefaults,
    normalizeRecolorConfig,
    normalizeRecolorConfigInPlace,
    RecolorConfig,
} from "./Recolor/RecolorConfig";
import {
    createStreakConfigDefaults,
    normalizeStreakConfig,
    normalizeStreakConfigInPlace,
    StreakConfig,
} from "./Streak/StreakConfig";
import {
    createToneMappingConfigDefaults,
    normalizeToneMappingConfig,
    normalizeToneMappingConfigInPlace,
    ToneMappingConfig,
} from "./ToneMapping/ToneMappingConfig";
import {
    createSmaaConfigDefaults,
    normalizeSmaaConfig,
    normalizeSmaaConfigInPlace,
    SmaaConfig,
} from "./Smaa/SmaaConfig";

export const POST_EFFECTS_STORAGE_KEY = "post_effects_config";

export type PostEffectsConfig = {
    bloom: BloomConfig;
    pencil: PencilConfig;
    aqua: AquaConfig;
    streak: StreakConfig;
    recolor: RecolorConfig;
    glitch: GlitchConfig;
    toneMapping: ToneMappingConfig;
    smaa: SmaaConfig;
};

export function createPostEffectsConfigDefaults(): PostEffectsConfig {
    return {
        bloom: createBloomConfigDefaults(),
        pencil: createPencilConfigDefaults(),
        aqua: createAquaConfigDefaults(),
        streak: createStreakConfigDefaults(),
        recolor: createRecolorConfigDefaults(),
        glitch: createGlitchConfigDefaults(),
        toneMapping: createToneMappingConfigDefaults(),
        smaa: createSmaaConfigDefaults(),
    };
}

export function migrateLegacyPostEffectsConfig(input: Partial<PostEffectsConfig> | null, base: any) {
    const migrated: any = { ...(input ?? {}) };
    if (!migrated.bloom && base?.bloomEffect) {
        migrated.bloom = {
            enabled: base.bloomEffect.enable,
            strength: base.bloomEffect.strength,
            radius: base.bloomEffect.radius,
            threshold: base.bloomEffect.threshold,
            resolutionScale: base.bloomEffect.scaleResolution,
        };
    }
    if (!migrated.pencil && (base?.pencilEffect || base?.enablePencill != null)) {
        migrated.pencil = {
            enabled: base.enablePencill,
            resolutionScale: base.pencilEffect?.scaleResolution,
        };
    }
    if (!migrated.aqua && base?.acvaEffect) {
        migrated.aqua = {
            enabled: base.acvaEffect.enable,
            resolutionScale: base.acvaEffect.scaleResolution,
            sampleCount: base.acvaEffect.acvaEffectSampl,
        };
    }
    return migrated as Partial<PostEffectsConfig>;
}

export function normalizePostEffectsConfig(input: Partial<PostEffectsConfig> | null | undefined): PostEffectsConfig {
    return {
        bloom: normalizeBloomConfig(input?.bloom),
        pencil: normalizePencilConfig(input?.pencil),
        aqua: normalizeAquaConfig(input?.aqua),
        streak: normalizeStreakConfig(input?.streak),
        recolor: normalizeRecolorConfig(input?.recolor),
        glitch: normalizeGlitchConfig(input?.glitch),
        toneMapping: normalizeToneMappingConfig(input?.toneMapping),
        smaa: normalizeSmaaConfig(input?.smaa),
    };
}

export function normalizePostEffectsConfigInPlace(target: PostEffectsConfig) {
    normalizeBloomConfigInPlace(target.bloom);
    normalizePencilConfigInPlace(target.pencil);
    normalizeAquaConfigInPlace(target.aqua);
    normalizeStreakConfigInPlace(target.streak);
    normalizeRecolorConfigInPlace(target.recolor);
    normalizeGlitchConfigInPlace(target.glitch);
    normalizeToneMappingConfigInPlace(target.toneMapping);
    normalizeSmaaConfigInPlace(target.smaa);
    return target;
}
