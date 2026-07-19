import { Vector3 } from "three";

import { CharacterProfile } from "../CharacterProfile";

export const WhaleProfile: CharacterProfile = {
    id: "whale",
    label: "Humpback Whale",
    assetName: "whale",
    assetSrc: "assets/sun_fly/04- Humpback.Whale/runtime/whale_runtime.gltf",
    configSeed: {
        hero_confModel: {
            mount: {
                position: new Vector3(0, 0, 0),
                rotation: new Vector3(0, 0, 0),
                scale: 0.08,
            },
        },
        // Сид накладывается deep-merge поверх значений активного персонажа (птицы)
        // только при первом создании namespace кита: здесь лежат лишь «китовые»
        // отличия, остальной confHero наследуется. Правится дальше в Hero Lab.
        confHero: {
            air_capability: "POWERED_FLIGHT",
            move: {
                world_motion: "WORLD_SCROLL",
                acc_time: 0.9,
                dec_time: 1.4,
            },
            motion: {
                cruise: {
                    acc_time: 1.15,
                    dec_time: 1.7,
                    inertia_t: 1.35,
                },
            },
            body: {
                mass: 6.5,
                contact_t: 0.3,
                inertia_t: 1.25,
            },
        },
    },
    animations: {
        defaultRole: "fly_forward",
        defaultFade: 0.55,
        idleVariantEvery: 10,
        roleVariantEvery: {
            fly_forward: 12,
        },
        flyLongAfter: 6,
        fastSpeed01: 0.78,
        rules: {
            idle: { loop: true, fade: 0.75 },
            takeoff: { loop: true, oneShot: true, fade: 0.55, retriggerCooldown: 0.8 },
            fly_forward: { loop: true, fade: 0.7 },
            fly_forward_fast: { loop: true, fade: 0.7 },
            fly_long: { loop: true, fade: 0.85 },
            fly_impulse: { loop: true, oneShot: true, fade: 0.55, retriggerCooldown: 0.8 },
            dive: { loop: true, oneShot: true, fade: 0.55, retriggerCooldown: 0.8 },
            turn_left: { loop: true, oneShot: true, fade: 0.55, retriggerCooldown: 0.7 },
            turn_right: { loop: true, oneShot: true, fade: 0.55, retriggerCooldown: 0.7 },
            land: { loop: true, oneShot: true, fade: 0.65 },
        },
        roleMap: {
            idle: ["idle1"],
            takeoff: ["swim_start"],
            fly_forward: ["swim1", "swim2"],
            fly_forward_fast: ["swim3"],
            fly_long: ["swim2", "swim3"],
            fly_impulse: ["leap1", "leap2", "leap3"],
            rise: ["leap1", "leap2"],
            dive: ["leap3"],
            turn_left: ["turn_L_start", "turn_L_swim1", "turn_L_swim2"],
            turn_right: ["turn_R_start", "turn_R_swim1", "turn_R_swim2"],
            land: ["swim_end"],
        },
    },
};
