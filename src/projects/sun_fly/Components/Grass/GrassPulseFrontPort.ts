import type { GrassPulsePropagationField } from "./GrassPulsePropagationField";

/**
 * Read-only порт фронта закраски Island Influence (Grass owner → consumers).
 * Consumer (розы) видит клетки, куда волна дошла за интервал времени, и может
 * рождать эффект «по фронту»; в траву ничего не пишет.
 */
export interface GrassPulseFrontPort {
    readonly kind: "grass_pulse_front_port";
    readonly available: boolean;
    readonly unavailableReason: string | null;
    /** Сторона клетки поля, world units. */
    readonly cellSize: number;
    /**
     * Обход клеток с приходом фронта в (sinceElapsed, untilElapsed]; strength 0..1.
     * Возвращает число посещённых клеток.
     */
    forEachArrivedBetween(
        sinceElapsed: number,
        untilElapsed: number,
        visit: (fieldX: number, fieldZ: number, strength: number) => void,
    ): number;
}

export type GrassPulseFrontPortSource = {
    getField: () => GrassPulsePropagationField;
    /** Причина недоступности или null, если Island Influence живёт. */
    getUnavailableReason: () => string | null;
};

export function createGrassPulseFrontPort(source: GrassPulseFrontPortSource): GrassPulseFrontPort {
    return {
        kind: "grass_pulse_front_port",
        get available() {
            return source.getUnavailableReason() === null && source.getField().ready;
        },
        get unavailableReason() {
            const reason = source.getUnavailableReason();
            if (reason) return reason;
            return source.getField().ready ? null : "Поле Island Influence ещё не построено";
        },
        get cellSize() {
            return source.getField().cellSize;
        },
        forEachArrivedBetween(sinceElapsed, untilElapsed, visit) {
            if (source.getUnavailableReason() !== null) return 0;
            return source.getField().forEachArrivedBetween(sinceElapsed, untilElapsed, visit);
        },
    };
}
