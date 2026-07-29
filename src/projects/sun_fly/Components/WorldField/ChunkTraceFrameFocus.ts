import type { ProductionFocusSnapshot } from "./ProductionFocus";

/**
 * Презентационный канал canonical Production Focus кадра для debug-хостов,
 * которые НЕ входят в per-frame fan-out `Sun-FlayApp` (Hero Lattice в
 * WorldField debug-слое). Контракт («Единая презентация чанков»):
 *
 * - publish — одна запись ссылки в поле модуля, ноль аллокаций; вызывается из
 *   уже существующих `setProductionFocus(...)` владельцев (Morph, Grass,
 *   WorldWind) тем же снапшотом кадра. `Sun-FlayApp` держит ОДИН экземпляр
 *   `ProductionFocus` и мутирует его in-place, поэтому ссылка остаётся свежей;
 * - канал читают ТОЛЬКО presentation-слои (trace). Residency, retained
 *   records, seeds, lifecycle и frustum к нему не подключаются;
 * - в конфигурациях без публикующих владельцев (лаборатории) канал пуст:
 *   потребитель обязан вести себя как «без валидного Hero» (world fallback).
 */
let frameFocus: ProductionFocusSnapshot | null = null;

export const publishChunkTraceFrameFocus = (
    focus: ProductionFocusSnapshot | null,
): void => {
    frameFocus = focus;
};

export const readChunkTraceFrameFocus = (): ProductionFocusSnapshot | null => frameFocus;
