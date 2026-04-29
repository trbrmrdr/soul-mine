import { Vector3 } from "three";

import { CharacterProfile } from "../CharacterProfile";

export const PlatypusProfile: CharacterProfile = {
    id: "platypus",
    label: "Platypus",
    assetName: "platypus",
    assetSrc: "assets/sun_fly/05- Platypus/ae648e2107d94387b316943e15f714fc_Textured.gltf",
    configSeed: {
        hero_confModel: {
            mount: {
                position: new Vector3(0, -0.08, 0),
                rotation: new Vector3(0, 0, 0),
                scale: 0.42,
            },
        },
    },
    animations: {
        defaultRole: "fly_forward",
        defaultFade: 0.65,
        defaultMinDuration: 0.75,
        idleVariantEvery: 8,
        roleVariantEvery: {
            fly_forward: 8,
        },
        flyLongAfter: 5,
        fastSpeed01: 0.74,
        rules: {
            idle: { loop: true, minDuration: 2.2 },
            takeoff: { loop: true, oneShot: true, minDuration: 1.4, retriggerCooldown: 0.7 },
            fly_forward: { loop: true, minDuration: 1.1 },
            fly_forward_fast: { loop: true, minDuration: 1.3 },
            fly_long: { loop: true, minDuration: 1.8 },
            fly_impulse: { loop: true, oneShot: true, minDuration: 1.2, retriggerCooldown: 0.7 },
            dive: { loop: true, oneShot: true, minDuration: 1.2, retriggerCooldown: 0.7 },
            turn_left: { loop: true, oneShot: true, minDuration: 1.0, retriggerCooldown: 0.45 },
            turn_right: { loop: true, oneShot: true, minDuration: 1.0, retriggerCooldown: 0.45 },
            land: { loop: true, oneShot: true, minDuration: 1.3 },
        },
        roleMap: {
            idle: ["float1", "float2"],
            takeoff: ["swim_start", "dive_start"],
            fly_forward: ["swim", "float1"],
            fly_forward_fast: ["swim"],
            fly_long: ["float2", "swim"],
            fly_impulse: ["dive1", "dive2"],
            rise: ["dive_end", "swim_start"],
            dive: ["dive_start", "dive1", "dive2"],
            turn_left: ["swim_L"],
            turn_right: ["swim_R"],
            brake: ["swim_end"],
            land: ["swim_end", "dive_end"],
        },
    },
};
