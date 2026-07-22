import { Vector3 } from "three";

export const HERO_ENERGY_ACTIONS = {
    boost: "boost",
} as const;

export type HeroEnergyAction = typeof HERO_ENERGY_ACTIONS[keyof typeof HERO_ENERGY_ACTIONS];

/**
 * Узкий gameplay-порт расходуемой энергии. Hero знает только имя действия;
 * стоимость и фактический запас остаются у подключённого владельца энергии.
 */
export interface HeroEnergyActionPort {
    readonly kind: "hero_energy_action_port";
    /** Read-only readiness query; UI/runtime may call it more than once per frame. */
    canPerform(action: HeroEnergyAction): boolean;
    /** Exactly-once attempt made only when Hero accepts an action start. */
    tryConsume(action: HeroEnergyAction): boolean;
}

export type HeroEnergyActionInput = HeroEnergyActionPort | null | undefined;

/** Отсутствующий provider сохраняет прежнее безлимитное поведение Hero. */
export const HERO_UNLIMITED_ENERGY_ACTION_PORT: HeroEnergyActionPort = {
    kind: "hero_energy_action_port",
    canPerform: () => true,
    tryConsume: () => true,
};

export function resolveHeroEnergyActionPort(input: HeroEnergyActionInput): HeroEnergyActionPort {
    return input?.kind === "hero_energy_action_port"
        ? input
        : HERO_UNLIMITED_ENERGY_ACTION_PORT;
}

/**
 * Стабильный read-only кадр принятого boost-события для визуальных adapters.
 * Ссылка и Vector3 сохраняются; eventId меняется только при новом принятом boost.
 */
export type HeroBoostEventSnapshot = Readonly<{
    eventId: number;
    active: boolean;
    origin: Vector3;
    direction: Vector3;
    durationSeconds: number;
    progress: number;
    strength: number;
}>;

export function createHeroBoostEventSnapshot() {
    return {
        eventId: 0,
        active: false,
        origin: new Vector3(),
        direction: new Vector3(0, 0, 1),
        durationSeconds: 0,
        progress: 1,
        strength: 0,
    };
}
