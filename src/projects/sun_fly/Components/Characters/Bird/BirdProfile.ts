import { Vector3 } from "three";

import { CharacterProfile } from "../CharacterProfile";

export const BirdProfile: CharacterProfile = {
    id: "bird",
    label: "Bird",
    assetName: "bird",
    assetSrc: "assets/sun_fly/bird/glb_common_kingfisher_runtime/scene.gltf",
    configSeed: {
        hero_confModel: {
            mount: {
                position: new Vector3(0, 0, 0),
                rotation: new Vector3(0, 0.3553326884892325, 0),
                scale: 1,
            },
        },
    },
    animations: {
        defaultRole: "fly_forward",
        defaultFade: 0.38,
        defaultMinDuration: 0.32,
        idleVariantEvery: 8,
        roleVariantEvery: {
            fly_forward: 7,
        },
        flyLongAfter: 4.8,
        fastSpeed01: 0.82,
        rules: {
            idle: { loop: true, minDuration: 1.6, fade: 0.55 },
            takeoff: { loop: true, oneShot: true, minDuration: 1.25, fade: 0.28, retriggerCooldown: 0.55 },
            rise: { loop: true, oneShot: true, minDuration: 0.9, fade: 0.28, retriggerCooldown: 0.55 },
            fly_impulse: { loop: true, oneShot: true, minDuration: 0.9, fade: 0.25, retriggerCooldown: 0.42 },
            dive: { loop: true, oneShot: true, minDuration: 0.85, fade: 0.25, retriggerCooldown: 0.55 },
            turn_left: { loop: true, oneShot: true, minDuration: 0.55, fade: 0.22, retriggerCooldown: 0.35 },
            turn_right: { loop: true, oneShot: true, minDuration: 0.55, fade: 0.22, retriggerCooldown: 0.35 },
            fly_forward: { loop: true, minDuration: 0.5, fade: 0.45 },
            fly_forward_fast: { loop: true, minDuration: 0.95, fade: 0.45 },
            fly_glide: { loop: true, minDuration: 1.1, fade: 0.55 },
            fly_long: { loop: true, minDuration: 1.4, fade: 0.6 },
            brake: { loop: true, minDuration: 0.65, fade: 0.45 },
        },
        roleMap: {
            idle: ["Bird|idle_C1", "Bird|idle_C2"],
            idle_alt: ["Bird|idle_A1", "Bird|idle_A2"],
            takeoff: ["Bird|fly_start_B", "Bird|fly_start_C"],
            fly_forward: ["Bird|fly_B1", "Bird|fly_B2"],
            fly_forward_fast: ["Bird|fly_B4"],
            fly_long: ["Bird|fly_B4"],
            fly_impulse: ["Bird|fly_B3", "Bird|fly_B4"],
            turn_left: ["Bird|fly_B_turn_L"],
            turn_right: ["Bird|fly_B_turn_R"],
            rise: ["Bird|fly_B3", "Bird|fly_B4"],
            dive: ["Bird|fly_B3"],
            brake: ["Bird|fly_B1"],
            land: ["Bird|fly_end_A", "Bird|fly_end_B"],
        },
    },
};
