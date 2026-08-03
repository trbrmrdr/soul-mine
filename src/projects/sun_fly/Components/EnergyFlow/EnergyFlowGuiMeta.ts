import type { DebugGizmoSetMeta } from "../../../../base/debug/DebugGizmoContracts";
import { createDebugGizmoLegend } from "../../../../base/debug/DebugGizmoAuto";
import type {
    ConfigDescriptionItem,
    DebugLegendItem,
    MonitorListItem,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

import type { EnergyFlowDebugGroupKey } from "./EnergyFlowConfig";
import { ENERGY_FLOW_GIZMO_META } from "./EnergyFlowDebugGizmo";

export const ENERGY_FLOW_GUI = {
    folder: "Energy Flow",
    accent: "#65e7d4",
    groups: {
        capture: { title: "Capture", accent: "#58d7ff" },
        clusters: { title: "Clusters", accent: "#ffe082" },
        assignment: { title: "Assignment", accent: "#d7a7ff" },
        routes: { title: "Routes", accent: "#8f6cff" },
        blade_transfer: { title: "Blade Transfer", accent: "#7bff9d" },
        particles: { title: "Particle Projection", accent: "#91f6ff" },
        charge: { title: "Charge", accent: "#ff8bd8" },
    },
} as const;

function group(
    name: string,
    desc: string,
    bullets: readonly string[] = [],
): ConfigDescriptionItem {
    return {
        name,
        desc,
        bullets,
        fieldHelp: false,
    };
}

function field(
    name: string,
    label: string | undefined,
    desc: string,
    bullets: readonly string[] = [],
    fieldHelp?: boolean,
): ConfigDescriptionItem {
    return {
        name,
        ...(label ? { label } : {}),
        desc,
        bullets,
        showInInfo: false,
        ...(fieldHelp === undefined ? {} : { fieldHelp }),
    };
}

export const ENERGY_FLOW_ROOT_INFO: ConfigDescriptionItem[] = [
    group(
        "Energy Flow",
        "CPU-владелец 32–128 логических энергетических скоплений связывает production-контакт травы, выбор стабильной травинки, маршрут, передачу по травинке и накопление Flight Energy.",
        [
            "Главный Enable по умолчанию Off; в этом состоянии Grass/contact ports не опрашиваются.",
            "Тысячи светлячков являются одним аналитическим GPU-представлением скоплений, а не игровыми объектами.",
            "Particle Projection можно отключить отдельно: CPU/gameplay и sparse debug продолжат работать без draw call и GPU-pool.",
        ],
    ),
];

export const ENERGY_FLOW_CAPTURE_INFO: ConfigDescriptionItem[] = [
    group(
        "Capture contract",
        "Читает уже разрешённый production-контакт Grass/Hero: world position, radius, фактическую силу stamp и speed. Energy Flow не хранит копию радиуса и не вводит второй threshold.",
        [
            "radius и contact activity являются read-only проекцией canonical Grass Interaction owner.",
            "Strength/speed monitors и графики создаются только пока открыт локальный Info.",
            "D рисует bounds, forward и фактическую stamp strength из того же runtime snapshot.",
        ],
    ),
];

export const ENERGY_FLOW_CLUSTERS_INFO: ConfigDescriptionItem[] = [
    group(
        "Logical clusters",
        "Ограниченный SoA-pool хранит крупные энергетические скопления; wake cadence превращает активный контакт в новые записи без JS-объекта на каждую будущую GPU-частицу.",
        [
            "Изменение capacity пересоздаёт только маленький CPU-store и сбрасывает его текущие фазы.",
            "Active ratio и средний state progress показываются лениво в Info.",
        ],
    ),
    field(
        "capacity",
        undefined,
        "Размер preallocated CPU-pool; ограничивает одновременно активные логические скопления и память состояния.",
        [],
        true,
    ),
    field(
        "wake_interval_s",
        "Интервал пробуждения",
        "Период между wake-событиями при активном Grass-контакте; уменьшение делает поток плотнее.",
    ),
    field(
        "wake_batch",
        "Пакет пробуждения",
        "Количество свободных скоплений, пробуждаемых одним cadence-событием.",
    ),
    field(
        "energy_per_cluster",
        "Энергия скопления",
        "Количество Flight Energy, которое скопление начисляет после видимого возврата света от травинки к птице.",
    ),
    field(
        "waking_s",
        "Время пробуждения",
        "Длительность фазы WAKING перед первым поиском травинки; state progress D/graph читает именно этот таймер.",
    ),
];

export const ENERGY_FLOW_ASSIGNMENT_INFO: ConfigDescriptionItem[] = [
    group(
        "Stable Grass assignment",
        "Поиск выполняется событийно вокруг source-position и возвращает стабильный root handle chunk/candidate/topology, а не хрупкий compact instance index.",
        [
            "Повторный поиск ограничен retry interval и прекращается после assigning timeout.",
            "D показывает только фиксированный sample-budget целей и векторов, не все травинки чанка.",
        ],
    ),
    field(
        "search_radius",
        "Радиус поиска",
        "Радиус bounded-поиска ближайшей подходящей травинки вокруг source; это не радиус касания птицы.",
    ),
    field(
        "nearest_pool_size",
        "Пул ближайших",
        "Число ближайших accepted roots, между которыми stable cluster seed делает детерминированный выбор; 1 означает строгую ближайшую травинку.",
    ),
    field(
        "retry_interval_s",
        "Интервал повтора",
        "Пауза между попытками назначения, когда Grass target provider временно не нашёл стабильную цель.",
    ),
    field(
        "assigning_timeout_s",
        "Лимит назначения",
        "Максимальное время фазы ASSIGNING до перехода скопления в RECOVERY и увеличения failure counter.",
    ),
];

export const ENERGY_FLOW_ROUTES_INFO: ConfigDescriptionItem[] = [
    group(
        "Route timing",
        "Хранит канонический интервал перелёта скопления от contact-source к назначенной Grass-цели; конкретная длительность детерминированно выбирается по stable cluster id.",
        [
            "Это время воздушного маршрута Energy Flow, а не время окрашивания травинки.",
            "По завершении маршрута stable target повторно валидируется по topology revision.",
        ],
    ),
    field(
        "route_duration_s",
        "Время маршрута",
        "Интервал min/max для детерминированной длительности TRANSIT_TO_BLADE; обе границы принадлежат одному canonical interval.",
    ),
];

export const ENERGY_FLOW_BLADE_TRANSFER_INFO: ConfigDescriptionItem[] = [
    group(
        "Grass-owned transfer",
        "Показывает read-only duration, flow и meet_at из canonical Grass Energy Transfer. Energy Flow сохраняет эти resolved-значения в назначенном скоплении, но не дублирует настройки.",
        [
            "tip_to_root, root_to_tip и meet определяют направление будущей анимации окрашивания травинки.",
            "D показывает target/phase только для реально находящихся в BLADE_TRANSFER sample-скоплений.",
            "Ссылка ↗ открывает оригинальную Grass-группу, где редактируются значения.",
        ],
    ),
];

export const ENERGY_FLOW_CHARGE_INFO: ConfigDescriptionItem[] = [
    group(
        "Flight Energy",
        "Начисляет энергию после завершения видимого CREDIT_TO_BIRD, удерживает её в отдельном gameplay-state и проводит скопление через collected/recovery перед возвратом в pool.",
        [
            "capacity ограничивает только накопленный заряд; лишняя энергия не расширяет CPU-pool.",
            "boost_cost списывается атомарно только после принятого Hero boost; при нехватке действие не начинается.",
            "Charge graph является read-only диагностикой и не создаёт второй state для HeroChargeHalo.",
        ],
    ),
    field(
        "capacity",
        undefined,
        "Максимальное значение накопленной Flight Energy; runtime clamp применяется при начислении и изменении config.",
        [],
        true,
    ),
    field(
        "boost_cost",
        "Стоимость Boost",
        "Количество Flight Energy, которое атомарно списывается при принятом boost; 0 сохраняет бесплатный режим.",
    ),
    field(
        "credit_to_bird_s",
        "Передача птице",
        "Время видимого пути от Grass target к движущейся птице; заряд начисляется только в конце этой фазы.",
    ),
    field(
        "collected_s",
        "Удержание сбора",
        "Время состояния COLLECTED перед началом восстановления скопления.",
    ),
    field(
        "recovery_s",
        "Восстановление",
        "Период RECOVERY, после которого слот возвращается в WAITING и может быть пробуждён снова.",
    ),
];

export const ENERGY_FLOW_PARTICLE_INFO: ConfigDescriptionItem[] = [
    group(
        "Shared GPU projection",
        "Один лёгкий аналитический GPU-pool показывает пробуждение, путь к травинке, движение по её оси, возврат к птице, halo заряда и boost-выброс. CPU по-прежнему хранит только логические скопления.",
        [
            "Renderer использует общий base-контракт и не импортирует Grass, Hero или HeroSpirit.",
            "Изменение budget перестраивает только статическую геометрию visual slots; остальные параметры обновляют uniforms.",
            "Выключение освобождает geometry, material и маленькие route textures; gameplay-состояние энергии не сбрасывается.",
        ],
    ),
];

export const ENERGY_FLOW_PARTICLE_APPEARANCE_INFO: ConfigDescriptionItem[] = [
    group(
        "Pool and appearance",
        "Управляет общей статической ёмкостью visual slots и единым point-material всех lanes. Цвета принадлежат проекции и не меняют gameplay energy.",
    ),
    field(
        "budget",
        "GPU-бюджет точек",
        "Общее число visual slots, разделяемых route, collector, halo и boost lanes одного draw path.",
    ),
    field("pointSizePx", "Размер светлячка", "Экранный размер аналитической точки в пикселях."),
    field("opacity", undefined, "Общая прозрачность всех lanes после их фазовых огибающих.", [], true),
    field("routeColor", "Цвет пути", "Цвет пробуждения, ожидания и полёта к Grass target."),
    field("collectorColor", "Цвет сбора", "Цвет видимого возврата от травинки к птице."),
    field("haloColor", "Цвет заряда", "Цвет орбитальной проекции накопленного Flight Energy."),
    field("burstColor", "Цвет Boost", "Цвет расходящегося boost-выброса из того же GPU-pool."),
];

export const ENERGY_FLOW_PARTICLE_MOTION_INFO: ConfigDescriptionItem[] = [
    group(
        "Analytic motion",
        "Формирует все траектории в vertex shader по стабильным seed и фазам логических маршрутов; position/velocity FBO и CPU-объекты частиц отсутствуют.",
    ),
    field("wakeRadius", "Радиус пробуждения", "Радиус мягкого роения вокруг source до назначения травинки."),
    field("routeArc", "Дуга маршрута", "Высота и боковое раскрытие пути source → Grass target."),
    field("routeJitter", "Живое дрожание", "Амплитуда когерентного локального движения без CPU-симуляции каждой точки."),
    field("collectorSpiral", "Спираль сбора", "Радиус спирали во время возврата света от травы к птице."),
    field("haloRadius", "Радиус заряда", "Радиус орбитальных точек, показывающих накопленный запас отдельно от HeroSpirit trail."),
    field("haloSpeed", "Скорость орбиты", "Скорость движения halo-точек вокруг collector anchor."),
    field("burstDistance", "Длина выброса", "Дистанция boost-lane вдоль фактического направления птицы."),
    field("burstSpread", "Ширина выброса", "Поперечный разброс boost-lane; не создаёт новую энергию."),
];

const GROUP_META: Record<EnergyFlowDebugGroupKey, DebugGizmoSetMeta> = {
    capture: filterGizmoMeta("capture"),
    clusters: filterGizmoMeta("clusters"),
    assignment: filterGizmoMeta("assignment"),
    routes: filterGizmoMeta("routes"),
    blade_transfer: filterGizmoMeta("blade_transfer"),
    charge: filterGizmoMeta("charge"),
};

function filterGizmoMeta(channelKey: EnergyFlowDebugGroupKey): DebugGizmoSetMeta {
    return {
        ownerId: ENERGY_FLOW_GIZMO_META.ownerId,
        accent: ENERGY_FLOW_GUI.groups[channelKey].accent,
        items: ENERGY_FLOW_GIZMO_META.items.filter((item) => item.channelKey === channelKey),
    };
}

function createGroupLegend(channelKey: EnergyFlowDebugGroupKey): readonly DebugLegendItem[] {
    return createDebugGizmoLegend({ setMeta: GROUP_META[channelKey] });
}

/** Легенда и renderer выводятся из одной Gizmo metadata; ручной второй список запрещён. */
export const ENERGY_FLOW_DEBUG_LEGENDS: Readonly<
    Record<EnergyFlowDebugGroupKey, readonly DebugLegendItem[]>
> = Object.freeze({
    capture: createGroupLegend("capture"),
    clusters: createGroupLegend("clusters"),
    assignment: createGroupLegend("assignment"),
    routes: createGroupLegend("routes"),
    blade_transfer: createGroupLegend("blade_transfer"),
    charge: createGroupLegend("charge"),
});

const fixed = (digits: number) => (value: unknown) => {
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue.toFixed(digits) : "n/a";
};

const percent = (value: unknown) => {
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? `${Math.round(numberValue * 100)}%` : "n/a";
};

const integer = (value: unknown) => String(Math.max(0, Math.round(Number(value) || 0)));

export const ENERGY_FLOW_PARTICLE_MONITORS: MonitorListItem[] = [
    { key: "particle_status", label: "renderer · read-only" },
    { key: "particle_active_routes", label: "visible routes · read-only", format: integer },
    { key: "particle_active_points", label: "active points · read-only", format: integer },
    { key: "particle_draw_calls", label: "draw calls · read-only", format: integer },
    { key: "particle_upload_kib", label: "route upload, KiB", format: fixed(2) },
    { key: "particle_resource_builds", label: "topology builds", format: integer },
    { key: "particle_burst_event", label: "last boost event", format: integer },
    { key: "particle_burst_progress", label: "boost burst", format: percent },
];

export const ENERGY_FLOW_CAPTURE_MONITORS: MonitorListItem[] = [
    { key: "capture_source", label: "source · read-only" },
    { key: "capture_state", label: "contact · read-only" },
    { key: "capture_radius", label: "radius · read-only", format: fixed(3) },
    { key: "capture_pressure", label: "stamp strength · read-only", format: fixed(3) },
    { key: "capture_speed", label: "speed · read-only", format: fixed(3) },
    { key: "capture_pressure", label: "stamp strength graph", view: "graph", min: 0, max: 1 },
    { key: "capture_speed", label: "speed graph", view: "graph", min: 0, max: 20 },
];

export const ENERGY_FLOW_CLUSTER_MONITORS: MonitorListItem[] = [
    { key: "active_count", label: "active · read-only", format: integer },
    { key: "active_ratio", label: "active ratio", format: percent },
    { key: "dominant_state", label: "dominant state" },
    { key: "state_progress", label: "mean state progress", format: percent },
    { key: "active_ratio", label: "active graph", view: "graph", min: 0, max: 1 },
    { key: "state_progress", label: "state graph", view: "graph", min: 0, max: 1 },
];

export const ENERGY_FLOW_ASSIGNMENT_MONITORS: MonitorListItem[] = [
    { key: "assigning_count", label: "assigning · read-only", format: integer },
    { key: "assignment_failures", label: "failures · read-only", format: integer },
    { key: "dropped_wakes", label: "dropped wakes · read-only", format: integer },
];

export const ENERGY_FLOW_ROUTE_MONITORS: MonitorListItem[] = [
    { key: "route_count", label: "in transit · read-only", format: integer },
];

export const ENERGY_FLOW_BLADE_TRANSFER_MONITORS: MonitorListItem[] = [
    { key: "transfer_source", label: "source · read-only" },
    { key: "transfer_duration", label: "duration · read-only", format: fixed(3) },
    { key: "transfer_flow", label: "flow · read-only" },
    { key: "transfer_meet_at", label: "meet_at · read-only", format: fixed(3) },
    { key: "blade_transfer_count", label: "transferring · read-only", format: integer },
];

export const ENERGY_FLOW_CHARGE_MONITORS: MonitorListItem[] = [
    { key: "stored_energy", label: "stored · read-only", format: fixed(4) },
    { key: "total_credited", label: "total credited", format: fixed(4) },
    { key: "boost_ready", label: "boost energy gate" },
    { key: "charge_progress", label: "charge", format: percent },
    { key: "charge_progress", label: "charge graph", view: "graph", min: 0, max: 1 },
];
