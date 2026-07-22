import {
    HERO_ENERGY_ACTIONS,
    type HeroEnergyAction,
    type HeroEnergyActionPort,
} from "../Hero/HeroEnergyActionPort";
import type { EnergyFlow } from "./EnergyFlow";

export type EnergyFlowHeroEnergyActionAdapterOptions = {
    flow: EnergyFlow;
    /** Canonical boost cost remains owned by EnergyFlow config/composition. */
    getBoostCost: () => number;
};

/**
 * Project adapter между generic Hero action и gameplay-owner EnergyFlow.
 * Выключенный EnergyFlow намеренно сохраняет прежний безлимитный boost.
 */
export class EnergyFlowHeroEnergyActionAdapter implements HeroEnergyActionPort {
    readonly kind = "hero_energy_action_port" as const;

    constructor(private readonly _options: EnergyFlowHeroEnergyActionAdapterOptions) {}

    canPerform(action: HeroEnergyAction) {
        if (action !== HERO_ENERGY_ACTIONS.boost) return false;
        if (!this._options.flow.config.enabled) return true;
        return this._options.flow.hasEnergy(this._getBoostCost());
    }

    tryConsume(action: HeroEnergyAction) {
        if (action !== HERO_ENERGY_ACTIONS.boost) return false;
        if (!this._options.flow.config.enabled) return true;
        return this._options.flow.tryConsumeEnergy(this._getBoostCost());
    }

    private _getBoostCost() {
        const cost = Number(this._options.getBoostCost());
        return Number.isFinite(cost) ? Math.max(0, cost) : 0;
    }
}
