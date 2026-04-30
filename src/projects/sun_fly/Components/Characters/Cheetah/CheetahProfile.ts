import { Vector3 } from "three";

import { CharacterProfile } from "../CharacterProfile";

export const CheetahProfile: CharacterProfile = {
    id: "cheetah",
    label: "Cheetah",
    assetName: "cheetah",
    assetSrc: "assets/sun_fly/08- Cheetah/runtime/cheetah_runtime.gltf",
    configSeed: {
        hero_confModel: {
            mount: {
                position: new Vector3(0, -0.02, 0),
                rotation: new Vector3(0, 0, 0),
                scale: 0.32,
            },
        },
        confHero: {
            can_fly: false,
            surface: {
                align_h: 0.72,
            },
            field: {
                gravity: 3.8,
                near_h: 0.4,
                block_k: 1,
                soft_depth: 0,
                stick_k: 0.26,
                drag_k: 0.08,
                friction_k: 0.42,
            },
            move: {
                world_motion: "WORLD_SCROLL",
                move_speed: 2.2,
                acc_time: 0.28,
                dec_time: 0.38,
            },
            jump: {
                jump_1_h: 0.34,
                jump_2_h: 0,
                jump_up_t: 0.18,
                jump_2_cd: 0.65,
            },
            fall: {
                hover_k: 0,
                dive_acc: 1.2,
                dive_t: 0.18,
            },
            body: {
                mass: 5.2,
                contact_t: 0.12,
                inertia_t: 0.58,
            },
            interaction: {
                dpos: new Vector3(0, 0.08, 0.16),
            },
        },
    },
    animations: {
        defaultRole: "fly_forward",
        defaultFade: 0.42,
        idleVariantEvery: 7,
        roleVariantEvery: {
            fly_forward: 0,
        },
        flyLongAfter: 3.8,
        fastSpeed01: 0.68,
        rules: {
            idle: { loop: true, fade: 0.45 },
            takeoff: { loop: false, oneShot: true, fade: 0.25, retriggerCooldown: 0.45 },
            fly_forward: { loop: true, fade: 0.36 },
            fly_forward_fast: { loop: true, fade: 0.32 },
            fly_long: { loop: true, fade: 0.36 },
            fly_impulse: { loop: false, oneShot: true, fade: 0.22, retriggerCooldown: 0.45 },
            rise: { loop: true, fade: 0.25 },
            dive: { loop: true, fade: 0.25 },
            turn_left: { loop: true, fade: 0.28 },
            turn_right: { loop: true, fade: 0.28 },
            brake: { loop: false, oneShot: true, fade: 0.28 },
            land: { loop: false, oneShot: true, fade: 0.28 },
        },
        roleMap: {
            idle: ["_idle1_cheetah", "_idle2_cheetah"],
            idle_alt: ["_idle3_cheetah", "_sit1_cheetah", "_sit2_cheetah"],
            takeoff: ["_run_start_cheetah"],
            fly_forward: ["_walk_cheetah"],
            fly_forward_fast: ["_run1_cheetah", "_run2_cheetah"],
            fly_long: ["_run1_cheetah", "_run2_cheetah"],
            fly_impulse: ["_run_start_cheetah"],
            rise: ["_run1_cheetah"],
            dive: ["_run1_cheetah"],
            turn_left: ["_run_turnL_cheetah"],
            turn_right: ["_run_turnR_cheetah"],
            brake: ["_walk_end_cheetah", "_run_end_cheetah"],
            land: ["_walk_end_cheetah", "_sit_start_cheetah"],
        },
    },
};
