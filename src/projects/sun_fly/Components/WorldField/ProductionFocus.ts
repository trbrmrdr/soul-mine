import { Vector2, Vector3 } from "three";

import {
    normalizeWorldVolumeCellSize,
    worldVolumeCenteredCellIndex,
    type WorldVolumeGridWorldField,
} from "../WorldWind/WorldVolumeGrid";

/**
 * Минимальный порт мира для Production Focus: ровно те же функции, что использует
 * `WorldVolumeGrid`. Focus не импортирует concrete `WorldField` и работает как в
 * production-сцене, так и в лаборатории с identity-заглушкой.
 */
export type ProductionFocusWorldField = WorldVolumeGridWorldField;

/**
 * Read-only навигационный вход Hero. Владелец кадра (`Sun-FlayApp`) отдаёт
 * scene-позицию, скорость и, если она уже существует в runtime, revision
 * телепорта/reset/rebase. Focus не импортирует Hero и не читает камеру.
 */
export interface ProductionFocusHeroInput {
    /** Hero scene/render позиция (`posHero`). */
    readonly worldPosition: { readonly x: number; readonly y: number; readonly z: number };
    /** Hero velocity в world-space; `null`, если неизвестна. */
    readonly velocity?: { readonly x: number; readonly y: number; readonly z: number } | null;
    /** teleport/reset/rebase revision из runtime; отсутствие трактуется как `0`. */
    readonly travelRevision?: number;
}

export interface ProductionFocusCell {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

/**
 * Единый canonical Production Focus / World Navigation snapshot SunFly.
 *
 * Он описывает, где логически находится Hero внутри фиксированной карты, и служит
 * единственным источником production residency-адреса для владельцев Near/Mid/Far/
 * Preload окон. Snapshot read-only: он не владеет камерой, config или UI и не
 * является вторым runtime. Камера остаётся отдельной зависимостью frustum/visibility
 * и никогда не выбирает focus cell, stable IDs или seed.
 */
export interface ProductionFocusSnapshot {
    /** Hero scene/render позиция (совпадает с `posHero`). */
    readonly heroWorldPosition: Readonly<Vector3>;
    /** Явно названный alias scene/render позиции для C/L/R diagnostics. */
    readonly localRenderPosition: Readonly<Vector3>;
    /**
     * Canonical/unwrapped Hero layout позиция: XZ без WORLD_SCROLL presentation,
     * Y относительно `origin.y`. Одинакова для HERO_MOVE и WORLD_SCROLL в одной
     * логической точке пути.
     */
    readonly canonicalLayoutPosition: Readonly<Vector3>;
    /** Canonical Hero XYZ в world frame: `origin + canonicalLayoutPosition`. */
    readonly canonicalWorldPosition: Readonly<Vector3>;
    /** Canonical XYZ focus cell общей решётки `WorldField` (center-index контракт). */
    readonly focusCell: ProductionFocusCell;
    /** `WorldField.origin` — мировой ноль `(0,0,0)`, не переезжает к Hero/Camera. */
    readonly origin: Readonly<Vector3>;
    /**
     * Unwrapped WORLD_SCROLL смещение (`x, 0, z`). Вместе с `origin` и `cellSize`
     * задаёт layout↔world transform: `world = origin + layout + layoutScrollOffset`.
     */
    readonly layoutScrollOffset: Readonly<Vector3>;
    /**
     * Floating-origin/render rebase R. Инвариант кадра:
     * `localRenderPosition = canonicalWorldPosition - renderRebaseOffset`.
     */
    readonly renderRebaseOffset: Readonly<Vector3>;
    /** Базовый размер куба (`WorldField.chunkSize`). */
    readonly cellSize: number;
    /** Hero velocity (world-space); `(0,0,0)`, если неизвестна. */
    readonly heroVelocity: Readonly<Vector3>;
    /** teleport/reset/rebase revision из runtime; `0`, если её нет. */
    readonly travelRevision: number;
    /** `true` после первого `sample()` с валидным миром. */
    readonly valid: boolean;
}

/**
 * Каноническая реализация snapshot. `Sun-FlayApp` держит один экземпляр, один раз
 * за кадр вызывает `sample(worldField, hero)` и передаёт результат владельцам как
 * read-only `ProductionFocusSnapshot`. Все буферы переиспользуются: ноль аллокаций
 * на кадр.
 */
export class ProductionFocus implements ProductionFocusSnapshot {
    readonly heroWorldPosition = new Vector3();
    readonly canonicalLayoutPosition = new Vector3();
    readonly canonicalWorldPosition = new Vector3();
    readonly origin = new Vector3();
    readonly layoutScrollOffset = new Vector3();
    readonly renderRebaseOffset = new Vector3();
    readonly heroVelocity = new Vector3();
    cellSize = 1;
    travelRevision = 0;
    valid = false;

    private readonly _focusCell = { x: 0, y: 0, z: 0 };
    private readonly _layoutXZ = new Vector2();

    get focusCell(): ProductionFocusCell {
        return this._focusCell;
    }

    get localRenderPosition(): Readonly<Vector3> {
        return this.heroWorldPosition;
    }

    /**
     * Пересчитывает canonical focus по текущему миру и Hero. Возвращает `this` как
     * read-only snapshot для передачи владельцам.
     */
    sample(worldField: ProductionFocusWorldField, hero: ProductionFocusHeroInput): this {
        const cellSize = normalizeWorldVolumeCellSize(worldField.chunkConfig.chunkSize);
        this.cellSize = cellSize;
        this.origin.copy(worldField.origin);

        const heroPosition = hero.worldPosition;
        this.heroWorldPosition.set(heroPosition.x, heroPosition.y, heroPosition.z);

        // Unwrapped layout XZ: то же преобразование, что использует WorldVolumeGrid.
        // В WORLD_SCROLL оно уже вычитает накопленный layout scroll, поэтому одна и
        // та же логическая точка даёт одинаковые layout-координаты и cell, что и в
        // HERO_MOVE.
        worldField.worldToLayoutFieldXZ(
            this.heroWorldPosition.x,
            this.heroWorldPosition.z,
            this._layoutXZ,
        );
        const layoutY = this.heroWorldPosition.y - this.origin.y;
        this.canonicalLayoutPosition.set(this._layoutXZ.x, layoutY, this._layoutXZ.y);
        this.canonicalWorldPosition
            .copy(this.origin)
            .add(this.canonicalLayoutPosition);

        // layout→world transform восстанавливается из позиции: разница между scene и
        // layout XZ и есть unwrapped WORLD_SCROLL смещение (Y миром не скроллится).
        this.layoutScrollOffset.set(
            this.heroWorldPosition.x - this.origin.x - this._layoutXZ.x,
            0,
            this.heroWorldPosition.z - this.origin.z - this._layoutXZ.y,
        );
        this.renderRebaseOffset.set(
            -this.layoutScrollOffset.x,
            0,
            -this.layoutScrollOffset.z,
        );

        // Canonical focus cell — тот же center-index, что и WorldVolumeGrid.worldToCell.
        this._focusCell.x = worldVolumeCenteredCellIndex(this._layoutXZ.x, cellSize);
        this._focusCell.y = worldVolumeCenteredCellIndex(layoutY, cellSize);
        this._focusCell.z = worldVolumeCenteredCellIndex(this._layoutXZ.y, cellSize);

        if (hero.velocity) {
            this.heroVelocity.set(hero.velocity.x, hero.velocity.y, hero.velocity.z);
        } else {
            this.heroVelocity.set(0, 0, 0);
        }

        this.travelRevision = Number.isFinite(hero.travelRevision)
            ? (hero.travelRevision as number)
            : 0;
        this.valid = true;
        return this;
    }

    /**
     * WorldField может поднять revision при relocation того же сэмпла. App
     * обновляет только metadata до fan-out, не пересчитывая координаты.
     */
    setTravelRevision(revision: number) {
        this.travelRevision = Number.isFinite(revision) ? revision : 0;
        return this;
    }
}

export default ProductionFocus;
