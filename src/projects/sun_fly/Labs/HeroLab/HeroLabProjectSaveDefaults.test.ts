import BirdRuntimePreset from "../../Components/Characters/Bird/BirdRuntimePreset.json";
import WhaleRuntimePreset from "../../Components/Characters/Whale/WhaleRuntimePreset.json";

import { prepareHeroLabProjectSaveSnapshot } from "./HeroLabProjectSaveDefaults";

function assert(condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}

function readJson(snapshot: Record<string, string>, key: string) {
    const raw = snapshot[key];
    assert(typeof raw === "string", `missing ${key}`);
    return JSON.parse(raw);
}

function testDefaultResetUsesCurrentCharacterProfiles() {
    const snapshot = prepareHeroLabProjectSaveSnapshot({
        "character-bird-confCamera": "{\"radius\":999}",
        "character-whale-confHero": "{\"air_capability\":\"BROKEN\"}",
        "character-whale-bird_performance_details_config": "{\"enabled\":true}",
        "character-cheetah-confHero": "{\"keep\":\"untouched\"}",
        "Sun-Flye-HeroLab__tweakpane_ui_state__": "{}",
    }, {
        direction: "load",
        saveId: "00-default",
    });

    const birdCamera = readJson(snapshot, "character-bird-confCamera");
    const birdModel = readJson(snapshot, "character-bird-hero_confModel");
    const birdMaterial = readJson(snapshot, "character-bird-bird_performance_details_config");
    const whaleMotion = readJson(snapshot, "character-whale-confHero");
    const whaleModel = readJson(snapshot, "character-whale-hero_confModel");
    const whaleMaterial = readJson(
        snapshot,
        "character-whale-hero_lab_whale_material_details_config",
    );
    assert(
        birdCamera.radius === BirdRuntimePreset.confCamera.radius,
        "Bird reset must use the production camera preset",
    );
    assert(
        JSON.stringify(birdModel) === JSON.stringify(BirdRuntimePreset.hero_confModel)
            && JSON.stringify(birdMaterial)
                === JSON.stringify(BirdRuntimePreset.bird_performance_details_config),
        "Bird reset must keep the exact production mount and material",
    );
    assert(
        whaleMotion.air_capability === WhaleRuntimePreset.confHero.air_capability,
        "Whale reset must use the exported Hero Lab motion preset",
    );
    assert(
        whaleMotion.motion.start.enabled === false,
        "Whale code default must skip the bird-style takeoff phase",
    );
    assert(
        JSON.stringify(whaleModel) === JSON.stringify(WhaleRuntimePreset.hero_confModel)
            && JSON.stringify(whaleMaterial)
                === JSON.stringify(WhaleRuntimePreset.hero_lab_whale_material_details_config),
        "Whale reset must keep the exact exported mount and material",
    );
    assert(
        whaleMotion.landing.assist_enabled === false
            && whaleMotion.animation.auto_landing.enabled === false,
        "Whale landing helpers must stay disabled",
    );
    assert(
        !("character-whale-bird_performance_details_config" in snapshot),
        "Whale reset must remove stale Bird material config",
    );
    assert(
        snapshot["character-cheetah-confHero"] === "{\"keep\":\"untouched\"}",
        "Bird/Whale recovery must not rewrite Cheetah",
    );
    assert(
        !("Sun-Flye-HeroLab__tweakpane_ui_state__" in snapshot),
        "Project UI state must not be restored as configuration",
    );
}

function testNonDefaultSaveKeepsUserValues() {
    const source = {
        "character-whale-confHero": "{\"custom\":true}",
    };
    const snapshot = prepareHeroLabProjectSaveSnapshot(source, {
        direction: "load",
        saveId: "my-whale-study",
    });
    assert(
        snapshot["character-whale-confHero"] === source["character-whale-confHero"],
        "Named Project Saves must keep their authored character values",
    );
}

testDefaultResetUsesCurrentCharacterProfiles();
testNonDefaultSaveKeepsUserValues();

console.log("HeroLabProjectSaveDefaults tests passed");
