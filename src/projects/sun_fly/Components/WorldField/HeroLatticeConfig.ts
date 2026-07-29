import type { ConfigDescriptionItem } from "../../../../base/tweakpane/TweakpaneTools";
import {
    CHUNK_TRACE_GRID_ANCHOR_DEFAULT,
    normalizeChunkTraceGridAnchor,
    type ChunkTraceGridAnchorMode,
} from "./ChunkTraceGridAnchor";

/**
 * Config общей бледной решётки героя (Hero Lattice, «Единая презентация
 * чанков» CHUNK_SYSTEM.md). Решётка — НЕ владелец: у неё нет residency,
 * records и seed; окна N/M/F/Preload — чисто презентационные и хранятся под
 * собственным storage-ключом. Default окна = IslandField 5/9/15/17
 * («средний владелец»: единственный owner с чистыми 4 XYZ-зонами).
 */
export const HERO_LATTICE_CONFIG_STORAGE_KEY = "hero_lattice_config";

export type HeroLatticeConfig = {
    schema_version: 1;
    /** D решётки. Default off: Debug Off — нулевая стоимость. */
    enabled: boolean;
    /** Полные нечётные окна зон, в клетках базового куба (XYZ-кубы). */
    windows: {
        near: number;
        mid: number;
        far: number;
        preload: number;
    };
    debug: {
        grid_anchor: ChunkTraceGridAnchorMode;
        show_focus_cell: boolean;
        /** Поле показано disabled: окна решётки уже строятся от героя по XYZ. */
        effective_zones: boolean;
        height_offset: number;
    };
};

export function createHeroLatticeConfig(): HeroLatticeConfig {
    return {
        schema_version: 1,
        enabled: false,
        windows: { near: 5, mid: 9, far: 15, preload: 17 },
        debug: {
            grid_anchor: CHUNK_TRACE_GRID_ANCHOR_DEFAULT,
            show_focus_cell: true,
            effective_zones: false,
            height_offset: 0,
        },
    };
}

const toOddWindow = (value: unknown, fallback: number, min: number) => {
    const raw = Number(value);
    const rounded = Number.isFinite(raw) ? Math.round(raw) : fallback;
    const clamped = Math.max(min, Math.min(129, rounded));
    return clamped % 2 === 1 ? clamped : clamped + 1;
};

/**
 * In-place normalize (identity `windows`/`debug` сохраняется — Tweakpane
 * биндинги живут на вложенных объектах): типы, нечётность окон и порядок
 * near ≤ mid ≤ far ≤ preload.
 */
export function normalizeHeroLatticeConfigInPlace(config: HeroLatticeConfig): HeroLatticeConfig {
    const defaults = createHeroLatticeConfig();
    config.schema_version = 1;
    config.enabled = config.enabled === true;
    const windows = (config.windows ??= { ...defaults.windows });
    windows.near = toOddWindow(windows.near, defaults.windows.near, 1);
    windows.mid = Math.max(windows.near, toOddWindow(windows.mid, defaults.windows.mid, 1));
    windows.far = Math.max(windows.mid, toOddWindow(windows.far, defaults.windows.far, 1));
    windows.preload = Math.max(windows.far, toOddWindow(windows.preload, defaults.windows.preload, 1));
    const debug = (config.debug ??= { ...defaults.debug });
    debug.grid_anchor = normalizeChunkTraceGridAnchor(debug.grid_anchor);
    debug.show_focus_cell = debug.show_focus_cell !== false;
    debug.effective_zones = debug.effective_zones === true;
    debug.height_offset = Number.isFinite(Number(debug.height_offset))
        ? Number(debug.height_offset)
        : defaults.debug.height_offset;
    return config;
}

/** ⓘ секции Hero Lattice (WorldField.initGUI, «Единая презентация чанков»). */
export const HERO_LATTICE_INFO: ConfigDescriptionItem[] = [
    {
        name: "Hero Lattice",
        label: "Решётка героя",
        desc: "Общая бледная клеточная решётка вокруг canonical Hero (XZ и Y, кубы): подложка единой презентации чанков. Владельцы рисуют поверх неё свои насыщенные highlight-слои (окна residency). Один инстанс на приложение; residency, records и seed решётка не имеет и ни у кого не читает.",
        bullets: [
            "Окна N/M/F/Preload — собственные презентационные (default 5/9/15/17, как у среднего владельца IslandField); цвета — CHUNK_TIER_COLORS, альфа — общий токен CHUNK_TRACE_LATTICE_ALPHA.",
            "Near-окно — полная XYZ-разлиновка (Y-уровни = её XZ-срезы), Mid — грани, Far/Preload — рамки.",
            "Белый focus-бокс клетки героя — общий латч (Schmitt 0.15).",
            "Canonical focus приходит презентационным каналом кадра (ChunkTraceFrameFocus); без снапшота решётка стоит на layout-нуле в режиме world.",
            "D Off — нулевая стоимость; движение героя и WORLD_SCROLL — transform-only, rebuild только по state key (окна/якорь).",
        ],
    },
];
