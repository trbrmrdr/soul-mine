import { FolderApi } from "tweakpane";

import {
    addConfigDescriptionList,
    addConfigResetButton,
    linkTweakpaneNumberReference,
    refreshTweakpaneBindings,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { createHeroMotionDefaultConfig } from "./HeroMotionConfig";
import { HERO_SIMPLE_PHYSICS_INFO } from "./HeroMotionGuiMeta";
import { HeroMotionConfig } from "./HeroMotionTypes";

/**
 * Фасад `Hero / Simple Physics`: ~10 игровых ползунков над существующими
 * ключами confHero. Нового решателя и второго config нет — каждый ползунок
 * является reference-binding того же объекта config, что и канонический input
 * в Abilities / Space Field (с ↗ к нему), а вторичные ключи пересчитываются
 * детерминированно от code defaults при каждом изменении главного ключа.
 */

type HeroSimplePhysicsNumberBinding = Parameters<typeof linkTweakpaneNumberReference>[0]["sourceBinding"];

export type HeroSimplePhysicsSource = {
    binding: HeroSimplePhysicsNumberBinding;
    /** Цепочка Folder от корня Pane до папки канонического input (для ↗). */
    ancestors: FolderApi[];
    tooltip: string;
};

export type HeroSimplePhysicsSources = {
    maxSpeed: HeroSimplePhysicsSource;
    accTime: HeroSimplePhysicsSource;
    jump1H: HeroSimplePhysicsSource;
    jump2H: HeroSimplePhysicsSource;
    boostMul: HeroSimplePhysicsSource;
    boostT: HeroSimplePhysicsSource;
    gravity: HeroSimplePhysicsSource;
    flowDrag: HeroSimplePhysicsSource;
    slopeK: HeroSimplePhysicsSource;
    holdK: HeroSimplePhysicsSource;
    mass: HeroSimplePhysicsSource;
};

export type HeroSimplePhysicsGuiHandles = {
    folder: FolderApi;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const finite = (value: unknown, fallback: number) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
};

/** Константы формул фасада, выведенные из code defaults confHero. */
export function createHeroSimplePhysicsConstants() {
    const d = createHeroMotionDefaultConfig();
    return {
        baseSpeedK: d.motion.cruise.base_speed / Math.max(0.0001, d.motion.cruise.max_speed),
        decTimeK: d.motion.cruise.dec_time / Math.max(0.0001, d.motion.cruise.acc_time),
        jumpUpT0: d.jump.jump_up_t,
        jumpH0: Math.max(0.0001, d.jump.jump_1_h),
        fieldDragK: d.field.drag_k / Math.max(0.0001, d.field.arcade.surface.flow_drag_k),
        inertiaT0: d.field.arcade.move.inertia_t,
        flowDrag0: d.field.arcade.surface.flow_drag_k,
        holdK0: Math.max(0.0001, d.field.arcade.layer.hold_k),
        holdT0: d.field.arcade.layer.hold_t,
        passThroughMax: 0.3,
        softDepthMax: 0.15,
        facadeMass: 1,
    };
}

export type HeroSimplePhysicsConstants = ReturnType<typeof createHeroSimplePhysicsConstants>;

/** speed → base_speed = k·max_speed. */
export function applyHeroSimpleSpeedFollowers(conf: HeroMotionConfig, k: HeroSimplePhysicsConstants) {
    const max = Math.max(0, finite(conf.motion.cruise.max_speed, 0));
    conf.motion.cruise.base_speed = max * k.baseSpeedK;
}

/** accel → dec_time = k·acc_time. */
export function applyHeroSimpleAccelFollowers(conf: HeroMotionConfig, k: HeroSimplePhysicsConstants) {
    const acc = Math.max(0.001, finite(conf.motion.cruise.acc_time, 0.001));
    conf.motion.cruise.dec_time = Math.max(0.001, acc * k.decTimeK);
}

/** jump → jump_up_t = t₀·√(h/h₀): высокий прыжок длится дольше, а не резче. */
export function applyHeroSimpleJumpFollowers(conf: HeroMotionConfig, k: HeroSimplePhysicsConstants) {
    const h = Math.max(0, finite(conf.jump.jump_1_h, 0));
    conf.jump.jump_up_t = clamp(k.jumpUpT0 * Math.sqrt(Math.max(h, 0.0001) / k.jumpH0), 0.01, 2);
}

/**
 * drag → flow_drag_k главный; field.drag_k в тех же единицах для legacy Near
 * response; inertia_t = t₀·(1+4·d₀)/(1+4·d) — анкер на defaults, чтобы default
 * drag давал ровно default inertia_t. Масса фиксируется = 1.
 */
export function applyHeroSimpleDragFollowers(conf: HeroMotionConfig, k: HeroSimplePhysicsConstants) {
    const drag = Math.max(0, finite(conf.field.arcade.surface.flow_drag_k, 0));
    conf.field.drag_k = drag * k.fieldDragK;
    conf.field.arcade.move.inertia_t = clamp(
        (k.inertiaT0 * (1 + 4 * k.flowDrag0)) / (1 + 4 * drag),
        0.001,
        4,
    );
    conf.body.mass = k.facadeMass;
}

/**
 * magnet → hold_k главный; hold_t = t₀·√(k₀/magnet); ниже default граница
 * смягчается через pass_through_k/soft_depth, выше default оба остаются 0.
 */
export function applyHeroSimpleMagnetFollowers(conf: HeroMotionConfig, k: HeroSimplePhysicsConstants) {
    const magnet = Math.max(0, finite(conf.field.arcade.layer.hold_k, 0));
    conf.field.arcade.layer.hold_t = clamp(k.holdT0 * Math.sqrt(k.holdK0 / Math.max(magnet, 0.01)), 0.01, 3);
    const soften = clamp(1 - magnet / k.holdK0, 0, 1);
    conf.field.arcade.surface.pass_through_k = k.passThroughMax * soften;
    conf.field.arcade.surface.soft_depth = k.softDepthMax * soften;
}

/** Поля confHero, которыми владеет фасад (для ↺). */
export function createHeroSimplePhysicsDefaults(): Record<string, any> {
    const d = createHeroMotionDefaultConfig();
    return {
        motion: {
            cruise: {
                base_speed: d.motion.cruise.base_speed,
                max_speed: d.motion.cruise.max_speed,
                acc_time: d.motion.cruise.acc_time,
                dec_time: d.motion.cruise.dec_time,
            },
        },
        jump: {
            jump_1_h: d.jump.jump_1_h,
            jump_2_h: d.jump.jump_2_h,
            jump_up_t: d.jump.jump_up_t,
        },
        boost: {
            speed_mul: d.boost.speed_mul,
            active_t: d.boost.active_t,
        },
        field: {
            gravity: d.field.gravity,
            drag_k: d.field.drag_k,
            arcade: {
                move: { inertia_t: d.field.arcade.move.inertia_t },
                layer: { hold_k: d.field.arcade.layer.hold_k, hold_t: d.field.arcade.layer.hold_t },
                surface: {
                    slope_k: d.field.arcade.surface.slope_k,
                    flow_drag_k: d.field.arcade.surface.flow_drag_k,
                    pass_through_k: d.field.arcade.surface.pass_through_k,
                    soft_depth: d.field.arcade.surface.soft_depth,
                },
            },
        },
        body: { mass: d.body.mass },
    };
}

export function initHeroSimplePhysicsGui({
    rootFolder,
    index,
    conf,
    sources,
    onChange,
}: {
    rootFolder: FolderApi;
    /** Позиция в rootFolder; undefined — в конец. */
    index?: number;
    conf: HeroMotionConfig;
    sources: HeroSimplePhysicsSources;
    onChange: () => void;
}): HeroSimplePhysicsGuiHandles {
    const k = createHeroSimplePhysicsConstants();
    const folderParams: Record<string, any> = {
        title: "Simple Physics (Простая физика)",
        expanded: false,
    };
    if (index != null && index >= 0) folderParams.index = index;
    const folder = rootFolder.addFolder(folderParams as any);

    // Главный ключ ползунка — тот же объект config, что и у канонического input.
    // Followers пишутся до onChange, чтобы refresh(true) нормализовал и сохранил
    // уже согласованный набор; остальные папки перечитывают модель на ev.last.
    const link = (
        binding: HeroSimplePhysicsNumberBinding,
        source: HeroSimplePhysicsSource,
        applyFollowers?: (conf: HeroMotionConfig, k: HeroSimplePhysicsConstants) => void,
    ) => {
        binding.on("change", (ev: { last?: boolean }) => {
            applyFollowers?.(conf, k);
            onChange();
            if (ev.last !== false) refreshTweakpaneBindings(folder);
        });
        linkTweakpaneNumberReference({
            referenceBinding: binding,
            sourceBinding: source.binding,
            sourceAncestors: source.ancestors,
            sourceTooltip: source.tooltip,
        });
    };

    link(
        folder.addInput(conf.motion.cruise, "max_speed", { label: "speed", min: 0, max: 10, step: 0.001 }),
        sources.maxSpeed,
        applyHeroSimpleSpeedFollowers,
    );
    link(
        folder.addInput(conf.motion.cruise, "acc_time", { label: "accel", min: 0.001, max: 4, step: 0.001 }),
        sources.accTime,
        applyHeroSimpleAccelFollowers,
    );
    link(
        folder.addInput(conf.jump, "jump_1_h", { label: "jump", min: 0, max: 10, step: 0.001 }),
        sources.jump1H,
        applyHeroSimpleJumpFollowers,
    );
    link(
        folder.addInput(conf.jump, "jump_2_h", { label: "double_jump", min: 0, max: 10, step: 0.001 }),
        sources.jump2H,
    );
    link(
        folder.addInput(conf.boost, "speed_mul", { label: "boost", min: 1, max: 20, step: 0.01 }),
        sources.boostMul,
    );
    link(
        folder.addInput(conf.boost, "active_t", { label: "boost_t", min: 0.1, max: 6, step: 0.01 }),
        sources.boostT,
    );
    link(
        folder.addInput(conf.field, "gravity", { label: "gravity", min: 0, max: 30, step: 0.001 }),
        sources.gravity,
    );
    link(
        folder.addInput(conf.field.arcade.surface, "flow_drag_k", { label: "drag", min: 0, max: 5, step: 0.001 }),
        sources.flowDrag,
        applyHeroSimpleDragFollowers,
    );
    link(
        folder.addInput(conf.field.arcade.surface, "slope_k", { label: "slope", min: 0, max: 4, step: 0.001 }),
        sources.slopeK,
    );
    link(
        folder.addInput(conf.field.arcade.layer, "hold_k", { label: "magnet", min: 0, max: 4, step: 0.001 }),
        sources.holdK,
        applyHeroSimpleMagnetFollowers,
    );
    // Скрытый активный параметр legacy вынесен явно: фасад рассчитан на 1.
    link(
        folder.addInput(conf.body, "mass", { label: "mass", min: 0.01, max: 100, step: 0.001 }),
        sources.mass,
    );

    addConfigDescriptionList({
        folder,
        expanded: false,
        items: HERO_SIMPLE_PHYSICS_INFO,
    });
    addConfigResetButton({
        folder,
        target: conf as unknown as Record<string, any>,
        getDefaults: createHeroSimplePhysicsDefaults,
        tooltip: "Reset Simple Physics (только поля фасада)",
        onReset: onChange,
    });

    return { folder };
}
