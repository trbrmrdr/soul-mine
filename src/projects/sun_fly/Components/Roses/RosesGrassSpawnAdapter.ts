import { Vector3 } from "three";

import type { Roses } from "./Roses";

/**
 * Рост роз от касания травы — схема False Earth «impact → закраска травы →
 * рост цветов → увядание». Два источника (Roses-side consumer, в траву ничего
 * не пишет; adapter создаёт интегратор):
 *
 * - `wave` — фронт закраски Island Influence (Grass pulse front port): розы
 *   рождаются в клетках, куда волна дошла за последний тик, с вероятностью
 *   `wave_chance` — вырастают «волной» вместе с цветом и потом увядают;
 * - `touch` — production-контакт травы (Grass energy surface port: точка,
 *   радиус, фактический stamp): burst-ы вдоль пути контакта, не чаще cooldown
 *   и не ближе min_distance.
 *
 * Дальше розы живут обычным lifecycle grow → hold → die.
 */

/** Структурный срез GrassEnergySurfacePort (Components/Grass/GrassEnergyPorts.ts). */
export type RosesGrassSurfaceSource = {
    readonly available: boolean;
    readonly unavailableReason: string | null;
    getSnapshot(): {
        readonly contact: {
            readonly available: boolean;
            readonly active: boolean;
            readonly unavailableReason: string | null;
            readonly worldPosition: Vector3;
            readonly radius: number;
            /** Максимальный фактический production stamp за update травы (0..1). */
            readonly strength: number;
            readonly pressure: number;
        };
    };
};

/** Структурный срез GrassPulseFrontPort (Components/Grass/GrassPulseFrontPort.ts). */
export type RosesGrassFrontSource = {
    readonly available: boolean;
    readonly unavailableReason: string | null;
    readonly cellSize: number;
    forEachArrivedBetween(
        sinceElapsed: number,
        untilElapsed: number,
        visit: (fieldX: number, fieldZ: number, strength: number) => void,
    ): number;
};

const WAVE_TICK_S = 0.08;

export class RosesGrassContactSpawner {
    private _surface: RosesGrassSurfaceSource | null;
    private _front: RosesGrassFrontSource | null;
    private _cooldown = 0;
    private _hasLast = false;
    private readonly _last = new Vector3();
    private _bursts = 0;
    private _frontSince: number | null = null;
    private _frontAccumulator = 0;
    private _seed = 0x9e3779b9;

    constructor(
        private readonly _roses: Roses,
        surface: RosesGrassSurfaceSource | null = null,
        front: RosesGrassFrontSource | null = null,
    ) {
        this._surface = surface;
        this._front = front;
    }

    setSurfaceSource(source: RosesGrassSurfaceSource | null) {
        this._surface = source;
    }

    setFrontSource(source: RosesGrassFrontSource | null) {
        this._front = source;
    }

    /** Сбрасывает путь и счётчики (например, при телепорте героя). */
    reset() {
        this._cooldown = 0;
        this._hasLast = false;
        this._bursts = 0;
        this._frontSince = null;
        this._frontAccumulator = 0;
        this._roses.runtimeState.contact_bursts = 0;
    }

    /**
     * @param delta   секунды кадра;
     * @param elapsed непрерывные секунды приложения (шкала фронта травы).
     * Вызывать после `roses.update`.
     */
    update(delta: number, elapsed: number) {
        const roses = this._roses;
        const config = roses.config;
        const state = roses.runtimeState;
        const settings = config.contact_spawn;
        if (!config.enabled || !settings.enabled) {
            state.grass_source = settings.enabled ? "розы выключены" : "выключено";
            this._hasLast = false;
            this._frontSince = null;
            return;
        }
        if (settings.mode === "wave") {
            this._updateWave(Math.max(0, delta), elapsed);
        } else {
            this._frontSince = null;
            this._updateTouch(Math.max(0, delta));
        }
    }

    private _updateWave(delta: number, elapsed: number) {
        const roses = this._roses;
        const state = roses.runtimeState;
        const settings = roses.config.contact_spawn;
        const front = this._front;
        if (!front) {
            state.grass_source = "wave · нет порта фронта";
            return;
        }
        if (!front.available) {
            state.grass_source = `wave · ${front.unavailableReason ?? "фронт недоступен"}`;
            this._frontSince = elapsed;
            return;
        }
        if (this._frontSince == null || elapsed < this._frontSince) this._frontSince = elapsed;
        this._frontAccumulator += delta;
        if (this._frontAccumulator < WAVE_TICK_S) {
            state.grass_source = "wave · фронт ок";
            return;
        }
        this._frontAccumulator = 0;
        const since = this._frontSince;
        this._frontSince = elapsed;
        const capacity = Math.max(1, state.capacity);
        const budget = Math.floor(capacity * settings.pool_share) - state.alive;
        if (budget <= 0) {
            state.grass_source = `wave · пул заполнен (${state.alive}/${capacity})`;
            return;
        }
        const jitter = Math.max(0, front.cellSize) * 0.45;
        let spawned = 0;
        let cells = 0;
        front.forEachArrivedBetween(since, elapsed, (fieldX, fieldZ, strength) => {
            cells++;
            if (spawned >= budget) return;
            if (strength < settings.wave_min_strength) return;
            if (this._random() > settings.wave_chance) return;
            const fx = fieldX + (this._random() - 0.5) * 2 * jitter;
            const fz = fieldZ + (this._random() - 0.5) * 2 * jitter;
            if (roses.spawnAtField(fx, fz)) spawned++;
        });
        if (spawned > 0) {
            this._bursts += spawned;
            state.contact_bursts = this._bursts;
            state.last_burst = spawned;
        }
        state.grass_source = cells > 0 ? `wave · фронт: ${cells} кл., +${spawned}` : "wave · фронт ок";
    }

    private _updateTouch(delta: number) {
        const roses = this._roses;
        const state = roses.runtimeState;
        const settings = roses.config.contact_spawn;
        const source = this._surface;
        if (!source) {
            state.grass_source = "touch · нет порта";
            return;
        }
        if (!source.available) {
            state.grass_source = `touch · ${source.unavailableReason ?? "порт недоступен"}`;
            return;
        }
        const contact = source.getSnapshot().contact;
        if (!contact.available) {
            state.grass_source = `touch · ${contact.unavailableReason ?? "контакт недоступен"}`;
            return;
        }
        this._cooldown = Math.max(0, this._cooldown - delta);
        if (!contact.active) {
            state.grass_source = "touch · нет контакта";
            // Новый заход на траву начинает новый путь: первый burst без дистанции.
            this._hasLast = false;
            return;
        }
        const stamp = Math.max(contact.strength, 0);
        if (stamp < settings.pressure_threshold) {
            state.grass_source = `touch · stamp ${stamp.toFixed(2)} < порога`;
            return;
        }
        state.grass_source = `touch · stamp ${stamp.toFixed(2)}`;
        if (this._cooldown > 0) return;
        const position = contact.worldPosition;
        if (this._hasLast && settings.min_distance > 0) {
            const dx = position.x - this._last.x;
            const dz = position.z - this._last.z;
            if (dx * dx + dz * dz < settings.min_distance * settings.min_distance) return;
        }
        const capacity = Math.max(1, state.capacity);
        if (state.alive >= capacity * settings.pool_share) {
            state.grass_source = `touch · пул заполнен (${state.alive}/${capacity})`;
            return;
        }
        const radius = Math.max(0.05, contact.radius) * settings.radius_scale;
        const spawned = roses.spawnBurst(position.x, position.z, radius, settings.count);
        this._cooldown = settings.cooldown_s;
        this._last.copy(position);
        this._hasLast = true;
        if (spawned > 0) {
            this._bursts += 1;
            state.contact_bursts = this._bursts;
        }
    }

    /** Детерминированный LCG: розы волны воспроизводимы между запусками. */
    private _random() {
        this._seed = (Math.imul(this._seed, 1664525) + 1013904223) >>> 0;
        return this._seed / 4294967296;
    }
}

export function createRosesGrassContactSpawner(
    roses: Roses,
    surface: RosesGrassSurfaceSource | null = null,
    front: RosesGrassFrontSource | null = null,
) {
    return new RosesGrassContactSpawner(roses, surface, front);
}
