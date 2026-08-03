import type { Curve4, CurvePresetName } from "@soulmine/tp-menu/tweakpane/MotionCurve";
import type { DebugLegendShape } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

// Общий декларативный debug-контракт Soulmine.
// Здесь только типы и чистые формулы нормализации: renderer-ов, пулов и привязок
// к владельцам в этом файле нет. Правила применения, таблица kind → примитив и
// порядок внедрения: src/base/debug/DEBUG_GIZMO_RULES.ru.md.
//
// Контракт разделяет три слоя:
// 1. static metadata (DebugGizmoMeta) — создаётся один раз рядом с GuiMeta владельца;
// 2. read-only runtime snapshot (DebugGizmoOwnerSnapshot) — заполняется владельцем
//    только при включённом debug, буферы переиспользуются без аллокаций на кадр;
// 3. renderer — отдельный будущий слой; он читает 1 и 2 и не пишет ни в один из них.

// ---------------------------------------------------------------------------
// Read-only геометрические значения.
// Структурно совместимы с three Vector3/Quaternion: владелец может отдавать свои
// постоянные буферы, а потребитель обязан читать без мутации (при необходимости copy()).
// ---------------------------------------------------------------------------

export type DebugGizmoVec3 = {
    readonly x: number;
    readonly y: number;
    readonly z: number;
};

export type DebugGizmoQuat = {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly w: number;
};

// ---------------------------------------------------------------------------
// Пространства
// ---------------------------------------------------------------------------

/**
 * Система координат, в которой заданы значения датума.
 * - WORLD — мировые координаты; вектора сил, chunk bounds, region trace.
 * - OWNER_LOCAL — полный базис актора (yaw/pitch/bank, Euler YXZ визуальной позы);
 *   оси Actor fwd/right/up.
 * - OWNER_YAW — горизонтальный базис только по yaw владельца; сектора порогов и
 *   угловые дуги в плоскостях курса (yaw/pitch/bank-плоскость строится из yaw).
 * - CAMERA_BILLBOARD — плоскость экрана камеры; стек линеек рядом с владельцем.
 * - SURFACE_TANGENT — касательная плоскость поверхности в точке anchor
 *   (нормаль из production sampler WorldField); контактные метки, grass meter.
 * - CHUNK_LOCAL — field/chunk-space решётки WorldField (layout trace, sub-chunks,
 *   residency); в world переводится общим layout transform владельца решётки.
 * - MAP_2D — нормированные координаты viewport Debug Map Dock; датум рисует
 *   специализированный map-backend, а не сценовый gizmo.
 */
export type DebugGizmoSpace =
    | "WORLD"
    | "OWNER_LOCAL"
    | "OWNER_YAW"
    | "CAMERA_BILLBOARD"
    | "SURFACE_TANGENT"
    | "CHUNK_LOCAL"
    | "MAP_2D";

// ---------------------------------------------------------------------------
// Семантика величины
// ---------------------------------------------------------------------------

/**
 * Semantic kind — что за величина, а не как её рисовать.
 * Отображение фиксировано правилами (DEBUG_GIZMO_RULES.ru.md, раздел «kind → примитив»):
 * vector → стрелка, phase → шкала прогресса, scalar → линейка/сектор порога,
 * angle → знаковая дуга, interval → окно с границами, point → точка,
 * bounds → объём, count → заполнение бюджета, path → полилиния/контур/frustum.
 * Голое число без объявленного kind + unit + range не визуализируется.
 */
export type DebugGizmoKind =
    | "vector"
    | "phase"
    | "scalar"
    | "angle"
    | "interval"
    | "point"
    | "bounds"
    | "count"
    | "path";

/**
 * Единица величины. Нормализация к 0..1 выполняется только по объявленному
 * range и только в одном месте (продюсер или renderer — см. правила), поэтому
 * unit обязан быть честным: radians не выдаются за normalized и наоборот.
 */
export type DebugGizmoUnit =
    | "world_units"
    | "world_units_per_s"
    | "world_units_per_s2"
    | "radians"
    | "radians_per_s"
    | "seconds"
    | "normalized"
    | "signed_normalized"
    | "count"
    | "ratio";

/**
 * Класс стоимости датума. При выключенном `D` владельца не выполняется никакой
 * класс: ни sampling, ни update, ни обход истории.
 * - free — копия уже существующего runtime-значения, ноль дополнительных вычислений;
 * - cheap — маленький фиксированный набор формул на кадр (сглаживание, нормализация);
 * - sampled — дополнительный sampling мира/поля; обязан идти через явный бюджет
 *   владельца (пример: sample_node_budget Space Field);
 * - dense — плотные поля/карты; исполняются только специализированным backend
 *   (instanced buffers, surface layers, Debug Map provider), но публикуют те же
 *   metadata и каналы, что и обычные датумы.
 */
export type DebugGizmoCostClass = "free" | "cheap" | "sampled" | "dense";

// ---------------------------------------------------------------------------
// Anchor, диапазон, тики, кривая
// ---------------------------------------------------------------------------

/**
 * Политика привязки датума к месту в сцене. Разрешённые точки координат несёт
 * снапшот; anchor объявляет, от чего они отсчитываются.
 * - owner_origin — от origin владельца (offset — в системе space датума);
 * - world_point — датум сам несёт мировые координаты (point/bounds/path);
 * - surface_point — от проекции origin владельца на поверхность WorldField;
 * - chunk_cell — от клетки решётки; координаты датума заданы в CHUNK_LOCAL;
 * - screen_stack — слот в billboard-стеке шкал владельца (CAMERA_BILLBOARD);
 * - map_uv — привязка внутри 2D-карты (MAP_2D).
 */
export type DebugGizmoAnchor =
    | { readonly kind: "owner_origin"; readonly offset?: DebugGizmoVec3 }
    | { readonly kind: "world_point" }
    | { readonly kind: "surface_point"; readonly offset?: DebugGizmoVec3 }
    | { readonly kind: "chunk_cell" }
    | { readonly kind: "screen_stack"; readonly slot: number }
    | { readonly kind: "map_uv" };

/** Диапазон в единицах unit датума; для angle — окно радиан вокруг нуля (min <= 0 <= max). */
export type DebugGizmoRange = {
    readonly min: number;
    readonly max: number;
};

/**
 * Базис решётки для CHUNK_LOCAL-датумов: world = origin + value * cellSize.
 * Владелец решётки публикует его в снапшоте; renderer не читает WorldField сам.
 */
export type DebugGizmoChunkBasis = {
    readonly origin: DebugGizmoVec3;
    readonly cellSize: number;
};

/** Порог/опорная точка в единицах unit датума; нормализация по range — в одном месте. */
export type DebugGizmoTick = {
    readonly value: number;
    readonly label?: string;
};

/**
 * Декларация функции плавности датума. Кривая применяется к НОРМАЛИЗОВАННОЙ
 * фазе 0..1 ровно один раз: либо продюсер публикует уже сглаженное значение
 * (`eased`/`response`), либо renderer применяет объявленную здесь кривую.
 * Оба варианта одновременно запрещены — это создаёт двойной ease и «залипание».
 */
export type DebugGizmoCurveRef = {
    readonly curve: Curve4 | CurvePresetName;
    /** Человекочитаемая формула для Info: например "smoothstep(spd_from, spd_to, speed)". */
    readonly formula?: string;
};

// ---------------------------------------------------------------------------
// Static metadata
// ---------------------------------------------------------------------------

/**
 * Статическое описание одного debug-датума. Создаётся один раз (рядом с GuiMeta
 * владельца) и не меняется на кадр. По `key` живут пул renderer-а, канал легенды
 * и coverage ledger, поэтому ключ — контракт: не переименовывается, новый смысл
 * получает новый key.
 */
export type DebugGizmoMeta = {
    /** Стабильный смысловой ключ датума (snake_case, как ключи векторов Hero). */
    readonly key: string;
    readonly kind: DebugGizmoKind;
    readonly space: DebugGizmoSpace;
    readonly anchor: DebugGizmoAnchor;
    readonly unit: DebugGizmoUnit;
    /** Общий color token владельца (HeroDebugColors и аналоги); локальные HEX запрещены. */
    readonly color: string | (() => string);
    readonly cost: DebugGizmoCostClass;
    /** Короткая подпись для легенды/Info; English/config-key primary. */
    readonly label?: string;
    /** Что именно рисуется; идёт в DebugLegendItem.description. */
    readonly description?: string;
    /**
     * Диагностическая принадлежность (какой подсистеме принадлежит смысл).
     * Никогда не читается runtime/солвером — как `owner` у SpaceFieldDebugVector.
     */
    readonly owner?: string;
    /**
     * Ключ независимо выключаемого канала в debug-config владельца
     * (мост к DebugLegendItem.channel). Отсутствие ключа = датум виден вместе
     * с групповым `D` без отдельного канала.
     */
    readonly channelKey?: string;
    /** Форма маркера в легенде; согласована с DebugLegendShape TweakpaneTools. */
    readonly legendShape?: DebugLegendShape;
    /** Статический диапазон, если известен заранее; динамический — в датуме. */
    readonly range?: DebugGizmoRange;
    /** Статические пороги; динамические — в датуме. */
    readonly ticks?: readonly DebugGizmoTick[];
    /** Функция плавности датума (см. DebugGizmoCurveRef — применяется один раз). */
    readonly curve?: DebugGizmoCurveRef;
    /**
     * Стилевой множитель толщины/размера примитива (акцент важных датумов,
     * как радиусы векторов Hero). Данные не масштабирует; default 1.
     */
    readonly emphasis?: number;
    /**
     * Опциональное осевое X/Y/Z-разложение вектора: renderer дополнительно
     * рисует три компонентные стрелки цветами осей в объявленном базисе.
     * Только для kind="vector".
     */
    readonly axisDecomposition?: "world" | "owner_yaw" | "owner_local";
    /**
     * Подсказка dense-backend для cost="dense": например "field_vector_buffer",
     * "field_surface_layers", "debug_map_dock". Декларация, а не переключатель
     * реализации: backend выбирает владелец решётки/карты.
     */
    readonly backendHint?: string;
};

/** Полный статический набор датумов одного владельца. */
export type DebugGizmoSetMeta = {
    /** Стабильный id владельца ("hero_motion", "space_field", "grass_interaction", ...). */
    readonly ownerId: string;
    /** Accent владельца из его GuiMeta; используется легендой и заголовками. */
    readonly accent?: string;
    readonly items: readonly DebugGizmoMeta[];
};

// ---------------------------------------------------------------------------
// Read-only runtime snapshot
// ---------------------------------------------------------------------------

/** Направленная величина: рисуется стрелкой (основание — полная длина, заполнение — progress). */
export type DebugVectorDatum = {
    readonly kind: "vector";
    /** Полный вектор (НЕ нормированный) в системе space. */
    readonly value: DebugGizmoVec3;
    /** Точка приложения, если она не совпадает с anchor. */
    readonly origin?: DebugGizmoVec3;
    /** Заполнение стрелки 0..1 (прогресс фазы силы); отсутствие = 1. */
    readonly progress?: number;
};

/**
 * Фаза во времени. Продюсер обязан один раз свести elapsed + duration к
 * progress (computePhaseProgress); сырые счётчики публикуются только как
 * справка для мониторов и не нормализуются повторно ниже по цепочке.
 */
export type DebugPhaseDatum = {
    readonly kind: "phase";
    /** clamp01(elapsed / duration) — единственная нормализация фазы. */
    readonly progress: number;
    /** Прогресс после функции плавности; задаётся ТОЛЬКО если meta.curve не объявлена. */
    readonly eased?: number;
    /** Неактивная фаза рисуется приглушённо, но не скрывается каналом. */
    readonly active: boolean;
    readonly elapsed?: number;
    readonly duration?: number;
};

/**
 * Скалярная величина внутри диапазона (порог скорости/высоты и т.п.).
 * Эффективный диапазон = datum.range ?? meta.range; без диапазона скаляр
 * не визуализируется (число без семантики запрещено).
 */
export type DebugScalarDatum = {
    readonly kind: "scalar";
    /** Сырое значение в единицах unit; маркер шкалы. */
    readonly current: number;
    /**
     * Нормализованный отклик функции 0..1 (например speed_k = smoothstep(...)) —
     * то, чем реально управляет поле; заполнение шкалы. Отсутствие = нормализация
     * current по эффективному диапазону.
     */
    readonly response?: number | null;
    readonly target?: number | null;
    readonly range?: DebugGizmoRange;
    /** Динамические пороги в единицах unit. */
    readonly ticks?: readonly number[];
};

/** Плоскость дуги для OWNER_YAW: строится из yaw владельца (см. HeroMotionDebugRenderer). */
export type DebugArcPlane = "yaw" | "pitch" | "bank";

/**
 * Знаковый угол: всегда рисуется угловой дугой в своей плоскости вращения
 * (angle → arc), а не плоским сектором или числом.
 */
export type DebugAngleDatum = {
    readonly kind: "angle";
    /** Текущий угол в радианах со знаком внутри окна. */
    readonly value: number;
    /** Окно радиан вокруг нулевой метки: min <= 0 <= max. */
    readonly window: DebugGizmoRange;
    /** Плоскость дуги: именованная (OWNER_YAW) либо кватернион локальной XY-плоскости. */
    readonly plane: DebugArcPlane | DebugGizmoQuat;
    readonly target?: number | null;
    /** Опорные углы в радианах. */
    readonly ticks?: readonly number[];
};

/**
 * Окно значений как самостоятельная величина (start..full, height_range):
 * границы рисуются тиками/границами шкалы, current — справочный маркер внутри.
 */
export type DebugIntervalDatum = {
    readonly kind: "interval";
    /** Само окно в единицах unit. */
    readonly range: DebugGizmoRange;
    readonly current?: number | null;
    /** Нормализованный отклик окна 0..1, если он уже вычислен runtime-ом. */
    readonly response?: number | null;
};

/** Точка в системе space (anchor, seed, sample, узел решётки). */
export type DebugPointDatum = {
    readonly kind: "point";
    readonly position: DebugGizmoVec3;
    /** Размер в world units; отсутствие = стиль renderer-а. */
    readonly size?: number;
};

/**
 * Объём/зона действия: радиус и extents всегда сводятся к bounds
 * (radius → shape:"sphere", extents.x = radius), а не к голому числу.
 */
export type DebugBoundsDatum = {
    readonly kind: "bounds";
    readonly center: DebugGizmoVec3;
    /** Полуразмеры по осям space; для сферы все оси равны радиусу. */
    readonly extents: DebugGizmoVec3;
    readonly shape?: "box" | "sphere" | "cylinder";
    readonly rotation?: DebugGizmoQuat;
};

/** Количество против бюджета (records, nodes, pool usage); заполнение = current / capacity. */
export type DebugCountDatum = {
    readonly kind: "count";
    readonly current: number;
    /** Бюджет/cap владельца; null = бюджета нет, показывается только число. */
    readonly capacity?: number | null;
};

/**
 * Полилиния/контур/frustum. points — переиспользуемый буфер владельца:
 * читать без записи; length может меняться, сами Vec3 переиспользуются.
 * Для form="frustum" — ровно 8 углов: near(4) затем far(4), обход против
 * часовой стрелки при взгляде из камеры.
 */
export type DebugPathDatum = {
    readonly kind: "path";
    readonly form: "polyline" | "loop" | "frustum";
    readonly points: readonly DebugGizmoVec3[];
};

export type DebugGizmoDatum =
    | DebugVectorDatum
    | DebugPhaseDatum
    | DebugScalarDatum
    | DebugAngleDatum
    | DebugIntervalDatum
    | DebugPointDatum
    | DebugBoundsDatum
    | DebugCountDatum
    | DebugPathDatum;

/** Один опубликованный датум кадра; key совпадает с meta.key. */
export type DebugGizmoSnapshot = {
    readonly key: string;
    /**
     * false = датум сейчас не имеет смысла (turn_valid и т.п.) — скрыт без
     * изменения channel mask. Канальную видимость решает config владельца.
     */
    readonly visible: boolean;
    readonly datum: DebugGizmoDatum;
};

/**
 * Кадровый снапшот владельца: общий базис + датумы. Заполняется только при
 * включённом debug владельца, в одной точке кадра, и никогда не читается
 * обратно физикой/production-системами.
 */
export type DebugGizmoOwnerSnapshot = {
    readonly ownerId: string;
    /** Позиция anchor owner_origin в WORLD; база для OWNER_LOCAL/OWNER_YAW/скринового стека. */
    readonly origin: DebugGizmoVec3;
    /** Yaw владельца (радианы) для OWNER_YAW-датумов. */
    readonly yaw?: number;
    /** Полная ориентация владельца для OWNER_LOCAL-датумов. */
    readonly orientation?: DebugGizmoQuat;
    /** Нормаль поверхности в точке anchor для SURFACE_TANGENT-датумов. */
    readonly surfaceNormal?: DebugGizmoVec3;
    /** Точка на поверхности (production sampler владельца) для anchor surface_point. */
    readonly surfacePoint?: DebugGizmoVec3;
    /** Базис решётки для CHUNK_LOCAL-датумов; отсутствие = такие датумы скрыты. */
    readonly chunkBasis?: DebugGizmoChunkBasis;
    readonly data: readonly DebugGizmoSnapshot[];
};

// ---------------------------------------------------------------------------
// Coverage ledger
// ---------------------------------------------------------------------------

/**
 * Статус поля в coverage ledger владельца:
 * - active — поле читается runtime-ом и имеет явный debug backend;
 * - dependent — поле влияет через формулу/другое поле и читается через
 *   составное представление (какое именно — в backend/datum/note);
 * - legacy — поле живёт только ради миграции/совместимости save; runtime не читает;
 * - unused — поле нигде не читается: кандидат на удаление, а не на визуализацию.
 */
export type DebugCoverageStatus = "active" | "dependent" | "legacy" | "unused";

/** Где пользователь действительно читает эффект поля. */
export type DebugCoverageBackend =
    | "gizmo"
    | "map"
    | "dense"
    | "monitor"
    | "legend"
    | "info"
    | "none";

/** Одна строка ledger: field → runtime consumer → backend/datum → статус. */
export type DebugCoverageEntry = {
    /** Путь поля в config/state владельца ("motion.glide.enabled", "spd_from"). */
    readonly field: string;
    /** Runtime-потребитель значения (метод/система); null = не читается. */
    readonly consumer: string | null;
    /** key датума (meta.key), который показывает эффект поля; null = не показан. */
    readonly datum: string | null;
    /** Gizmo — не универсальный ответ: dense/map/monitor/info фиксируются явно. */
    readonly backend: DebugCoverageBackend;
    readonly status: DebugCoverageStatus;
    readonly note?: string;
};

/**
 * Coverage ledger владельца. Живёт рядом с GuiMeta, обновляется вместе с
 * изменением config/датумов и служит входом аудита: каждая строка со статусом
 * active/dependent обязана ссылаться на consumer, а gizmo/map/dense — ещё и
 * на существующий datum metadata.
 */
export type DebugCoverageLedger = {
    readonly ownerId: string;
    readonly entries: readonly DebugCoverageEntry[];
};

// ---------------------------------------------------------------------------
// Чистые формулы нормализации (единственное место этих правил)
// ---------------------------------------------------------------------------

export function clampDebug01(value: number) {
    return Math.min(1, Math.max(0, value));
}

/**
 * Единственная нормализация фазы: elapsed + duration → progress 0..1.
 * Некорректная длительность даёт 0, а не NaN/Infinity.
 */
export function computePhaseProgress(elapsed: number, duration: number) {
    if (!Number.isFinite(elapsed) || !Number.isFinite(duration) || duration <= 0) return 0;
    return clampDebug01(elapsed / duration);
}

/** Нормализация значения по диапазону в 0..1; вырожденный диапазон даёт 0. */
export function normalizeToDebugRange(value: number, range: DebugGizmoRange) {
    const span = range.max - range.min;
    if (!Number.isFinite(value) || !Number.isFinite(span) || span <= 0) return 0;
    return clampDebug01((value - range.min) / span);
}
