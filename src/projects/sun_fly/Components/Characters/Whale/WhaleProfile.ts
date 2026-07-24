import { CharacterAnimationRole, CharacterProfile } from "../CharacterProfile";
import WhaleRuntimePreset from "./WhaleRuntimePreset.json";

const WHALE_SWIM_ROLES: CharacterAnimationRole[] = [
    "fly_forward",
    "fly_forward_fast",
    "fly_long",
];

export const WhaleProfile: CharacterProfile = {
    id: "whale",
    label: "Humpback Whale",
    assetName: "whale",
    assetSrc: "assets/sun_fly/04- Humpback.Whale/runtime/whale_runtime.gltf",
    // Единственный code-default кита — проверенный экспорт Hero Lab.
    // Whale сохраняет POWERED_FLIGHT/Air Lift/Dive/Glide, но не изображает
    // птичий takeoff/landing: основной swim-loop начинается сразу, а посадочные
    // помощники и prediction остаются независимо выключенными.
    configSeed: {
        ...WhaleRuntimePreset,
        confHero: {
            ...WhaleRuntimePreset.confHero,
            motion: {
                ...WhaleRuntimePreset.confHero.motion,
                start: {
                    ...WhaleRuntimePreset.confHero.motion.start,
                    enabled: false,
                },
            },
            landing: {
                ...WhaleRuntimePreset.confHero.landing,
                assist_enabled: false,
            },
            animation: {
                ...WhaleRuntimePreset.confHero.animation,
                auto_landing: {
                    ...WhaleRuntimePreset.confHero.animation.auto_landing,
                    enabled: false,
                },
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
            fly_forward: { loop: true, fade: 0.7 },
            fly_forward_fast: { loop: true, fade: 0.7 },
            fly_long: { loop: true, fade: 0.85 },
            fly_impulse: { loop: true, oneShot: true, fade: 0.55, retriggerCooldown: 0.8 },
            dive: { loop: true, oneShot: true, fade: 0.55, retriggerCooldown: 0.8 },
            turn_left: { loop: true, fade: 0.55, retriggerCooldown: 0.7 },
            turn_right: { loop: true, fade: 0.55, retriggerCooldown: 0.7 },
        },
        roleMap: {
            idle: ["idle1"],
            fly_forward: ["swim1", "swim2"],
            fly_forward_fast: ["swim3"],
            fly_long: ["swim2", "swim3"],
            fly_impulse: ["leap1", "leap2", "leap3"],
            rise: ["leap1", "leap2"],
            dive: ["leap3"],
            turn_left: ["turn_L_swim1", "turn_L_swim2"],
            turn_right: ["turn_R_swim1", "turn_R_swim2"],
        },
        // Все authored клипы встречаются в общей нейтральной фазе, но Start/End
        // являются отдельными одноразовыми переходами, а не вариантами loop.
        // Многошаговые рёбра нужны для смены направления или остановки прямо
        // из поворота: физика реагирует сразу, клипы доигрывает общий controller.
        transitions: [
            { from: "idle", to: WHALE_SWIM_ROLES, clips: ["swim_start"], fade: 0.55 },
            { from: WHALE_SWIM_ROLES, to: "idle", clips: ["swim_end"], fade: 0.55 },
            { from: WHALE_SWIM_ROLES, to: "turn_left", clips: ["turn_L_start"], fade: 0.55 },
            { from: WHALE_SWIM_ROLES, to: "turn_right", clips: ["turn_R_start"], fade: 0.55 },
            { from: "turn_left", to: WHALE_SWIM_ROLES, clips: ["turn_L_end"], fade: 0.55 },
            { from: "turn_right", to: WHALE_SWIM_ROLES, clips: ["turn_R_end"], fade: 0.55 },
            {
                from: "idle",
                to: "turn_left",
                clips: ["swim_start", "turn_L_start"],
                fade: 0.55,
            },
            {
                from: "idle",
                to: "turn_right",
                clips: ["swim_start", "turn_R_start"],
                fade: 0.55,
            },
            {
                from: "turn_left",
                to: "idle",
                clips: ["turn_L_end", "swim_end"],
                fade: 0.55,
            },
            {
                from: "turn_right",
                to: "idle",
                clips: ["turn_R_end", "swim_end"],
                fade: 0.55,
            },
            {
                from: "turn_left",
                to: "turn_right",
                clips: ["turn_L_end", "turn_R_start"],
                fade: 0.55,
            },
            {
                from: "turn_right",
                to: "turn_left",
                clips: ["turn_R_end", "turn_L_start"],
                fade: 0.55,
            },
        ],
    },
};
