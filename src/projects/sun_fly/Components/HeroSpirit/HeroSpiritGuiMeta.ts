import type {
    ConfigDescriptionItem,
    DebugLegendItem,
    MonitorListItem,
} from "../../../../base/tweakpane/TweakpaneTools";

const field = (name: string, label: string, desc: string, bullets?: readonly string[]): ConfigDescriptionItem => ({
    name,
    label,
    desc,
    bullets,
    fieldHelp: true,
});

const group = (name: string, desc: string, bullets?: readonly string[]): ConfigDescriptionItem => ({
    name,
    desc,
    bullets,
    fieldHelp: false,
});

type NumberControlMeta = {
    label: string;
    min: number;
    max: number;
    step: number;
};

type IntervalControlMeta = NumberControlMeta & {
    format?: (value: number) => string;
};

export const HERO_SPIRIT_GUI = {
    accent: "#76dfff",
    root: {
        title: "The Spirit",
        mode: {
            label: "Режим эффекта",
            options: { "Legacy Trail": "legacy", "Surface Dissolve": "surface_dissolve" },
        },
    },
    activation: {
        title: "Activation",
        mode: {
            label: "Activation mode (Режим активации)",
            options: {
                "Flight Legacy (Полёт Legacy)": "flight",
                "Flight Smooth (Плавный полёт)": "flight_smooth",
                "Flight + Speed (Полёт + скорость)": "flight_speed",
            },
        },
        speedSource: {
            label: "Speed source (Источник скорости)",
            options: {
                "Self XYZ (Собственная XYZ)": "self",
                "Total XYZ (Итоговая XYZ)": "total",
                "Relative air (Относительно воздуха)": "relative_air",
            },
        },
        speedRange: {
            label: "Activation speed (Скорость активации)",
            min: 0,
            max: 12,
            step: 0.005,
        } as IntervalControlMeta,
        speedMix: { label: "Speed mix (Влияние скорости)", min: 0, max: 1, step: 0.01 } as NumberControlMeta,
        riseTime: { label: "Rise time (Нарастание)", min: 0, max: 3, step: 0.01 } as NumberControlMeta,
        fallTime: { label: "Fall time (Спад)", min: 0, max: 3, step: 0.01 } as NumberControlMeta,
        startDelay: { label: "Start delay (Задержка старта)", min: 0, max: 1, step: 0.005 } as NumberControlMeta,
        finishMode: {
            label: "Finish mode (Завершение)",
            options: {
                "Natural tail (Естественный шлейф)": "natural_tail",
                "At landing (При посадке)": "at_landing",
            },
        },
        curvePreset: "Activation curve (Кривая активации)",
        curve: "Activation ramp (Редактор активации)",
    },
    motionSync: {
        title: "Motion Sync",
        mode: {
            label: "Trail space (Пространство шлейфа)",
            options: {
                "Stylized (Художественный)": "stylized",
                "World locked (Привязан к миру)": "world_locked",
            },
        },
        externalMix: { label: "External mix (Внешние факторы)", min: 0, max: 1, step: 0.01 } as NumberControlMeta,
        movementMix: { label: "Movement mix (Движение птицы)", min: 0, max: 1, step: 0.01 } as NumberControlMeta,
        worldLock: { label: "World lock (Привязка к миру)", min: 0, max: 1, step: 0.01 } as NumberControlMeta,
        releaseInherit: {
            label: "Release inherit (Наследование при отрыве)",
            min: 0,
            max: 1,
            step: 0.01,
        } as NumberControlMeta,
    },
    emitter: { title: "Источник поверхности" },
    generator: {
        title: "Генератор",
        emissionRate: { label: "Поток", min: 0.01, max: 3, step: 0.01 } as NumberControlMeta,
        spawnDelay: { label: "Окно рождения", min: 0, max: 1, step: 0.005 } as IntervalControlMeta,
        lifetime: { label: "Время жизни", min: 0.1, max: 4, step: 0.02 } as IntervalControlMeta,
        startRamp: { label: "Плавный старт Legacy", min: 0, max: 2, step: 0.01 } as NumberControlMeta,
    },
    simulator: { title: "Симуляция" },
    legacy: { title: "Legacy Trail" },
    flow: {
        title: "Legacy release",
        relativeWind: { label: "Обратный поток", min: 0, max: 3, step: 0.01 } as NumberControlMeta,
        spread: { label: "Разлёт", min: 0, max: 3, step: 0.005 } as NumberControlMeta,
    },
    surfaceFlow: {
        title: "Surface Dissolve",
        enabled: "enabled",
        coverageSamples: {
            label: "Покрытие поверхности",
            options: { "512": 512, "1k": 1024, "2k": 2048, "4k": 4096, "8k": 8192 },
        },
        sourceOffset: { label: "Отступ источника", min: -0.05, max: 0.1, step: 0.001 } as NumberControlMeta,
        effectScale: { label: "Масштаб эффекта", min: 0.05, max: 20, step: 0.01 } as NumberControlMeta,
        resetDistance: { label: "Порог телепорта", min: 0.1, max: 100, step: 0.1 } as NumberControlMeta,
        duration: { label: "Время у поверхности", min: 0.02, max: 2, step: 0.01 } as NumberControlMeta,
        coatFraction: { label: "Фаза покрытия", min: 0.05, max: 0.9, step: 0.01 } as NumberControlMeta,
        follow: { label: "Следование перу", min: 0, max: 1, step: 0.01 } as NumberControlMeta,
        tangentWind: { label: "Касательный ветер", min: 0, max: 1, step: 0.002 } as NumberControlMeta,
        slide: { label: "Скольжение по перу", min: 0, max: 0.1, step: 0.0005 } as NumberControlMeta,
        lift: { label: "Подъём от пера", min: 0, max: 0.05, step: 0.0005 } as NumberControlMeta,
        clearance: { label: "Зазор поверхности", min: 0, max: 0.03, step: 0.00025 } as NumberControlMeta,
        jitter: { label: "Неоднородность отделения", min: 0, max: 1, step: 0.005 } as NumberControlMeta,
        curlForce: { label: "Поверхностный Curl", min: 0, max: 1, step: 0.005 } as NumberControlMeta,
        startSize: { label: "Начальный размер", min: 0.02, max: 1, step: 0.01 } as NumberControlMeta,
        trajectory: {
            label: "Траектория",
            options: { "Мягкая": "soft", "Баланс": "balanced", "Физическая": "physical" },
        },
        speedInfluence: { label: "Влияние скорости", min: 0, max: 1.5, step: 0.005 } as NumberControlMeta,
        verticalInfluence: { label: "Вертикальное влияние", min: 0, max: 1, step: 0.01 } as NumberControlMeta,
        flowSmoothing: { label: "Сглаживание потока", min: 0, max: 1, step: 0.005 } as NumberControlMeta,
        trailDrag: { label: "Воздушное сопротивление", min: 0, max: 8, step: 0.02 } as NumberControlMeta,
        windInfluence: { label: "Влияние ветра", min: 0, max: 2, step: 0.005 } as NumberControlMeta,
        trailCurlForce: { label: "Curl после отрыва", min: 0, max: 1, step: 0.005 } as NumberControlMeta,
        guideStrength: { label: "Сила шлейфа", min: 0, max: 1, step: 0.005 } as NumberControlMeta,
        trailSeconds: { label: "История шлейфа", min: 0.1, max: 4, step: 0.02 } as NumberControlMeta,
        laneRetention: { label: "Сохранение полосы", min: 0, max: 1.5, step: 0.01 } as NumberControlMeta,
        guideDelay: { label: "Задержка направляющей", min: 0, max: 2, step: 0.01 } as NumberControlMeta,
        sourceColorMix: { label: "Цвет исходного пера", min: 0, max: 1, step: 0.01 } as NumberControlMeta,
        shellOpacity: { label: "Плотность оболочки", min: 0, max: 1, step: 0.01 } as NumberControlMeta,
        curvePreset: "Плавность отделения",
        curve: "Кривая отделения",
    },
    rendering: {
        title: "Отрисовка",
        style: "Стиль частиц",
        emissiveIntensity: { label: "Светимость", min: 0, max: 6, step: 0.05 } as NumberControlMeta,
        particleSize: { label: "Размер", min: 0.005, max: 5, step: 0.001 } as NumberControlMeta,
        opacity: { label: "Прозрачность", min: 0.01, max: 1, step: 0.01 } as NumberControlMeta,
        color1: "Основной цвет",
        color2: "Цвет затухания",
        backgroundColor: "Цвет дымки при исчезновении",
    },
    birdMaterial: {
        title: "Материал птицы",
        mode: "Материал птицы",
    },
    cloudInteraction: {
        title: "Облака / глубина",
        mode: {
            label: "Нагрузка",
            options: {
                "Выключено / текущий": "off",
                "Малая · Depth Hash": "depth_hash",
                "Умеренная · Depth Composite": "depth_composite",
            },
        },
        hashCoverage: { label: "Покрытие depth", min: 0, max: 1, step: 0.01 } as NumberControlMeta,
        hashAlphaCutoff: { label: "Порог alpha", min: 0, max: 1, step: 0.01 } as NumberControlMeta,
        compositeScale: { label: "Масштаб Spirit RT", min: 0.5, max: 1, step: 0.05 } as NumberControlMeta,
        depthDilate: { label: "Расширение depth", min: 0, max: 2, step: 1 } as NumberControlMeta,
        occlusionStrength: { label: "Перекрытие облаков", min: 0, max: 1, step: 0.01 } as NumberControlMeta,
        depthBias: { label: "Depth bias", min: 0, max: 0.01, step: 0.0001 } as NumberControlMeta,
    },
    post: { title: "Постобработка Spirit" },
} as const;

export const HERO_SPIRIT_CLOUD_INTERACTION_MONITORS: MonitorListItem[] = [
    { key: "active_mode", label: "Активный режим" },
    { key: "rt_size", label: "Spirit / Cloud RT" },
    {
        key: "approx_memory_mib",
        label: "Доп. GPU, MiB",
        format: (value: number) => Number(value || 0).toFixed(2),
    },
];

export const HERO_SPIRIT_ACTIVATION_MONITORS: MonitorListItem[] = [
    { key: "activation_state", label: "State (Состояние)" },
    { key: "activation_mode", label: "Mode (Режим)" },
    {
        key: "activation_speed",
        label: "Speed (Скорость)",
        format: (value: number) => Number(value || 0).toFixed(3),
    },
    {
        key: "activation_speed_k",
        label: "Speed factor (Коэффициент скорости)",
        format: (value: number) => Number(value || 0).toFixed(3),
    },
    {
        key: "activation_speed_mix",
        label: "Speed mix (Влияние скорости)",
        format: (value: number) => `${Math.round(Number(value || 0) * 100)}%`,
    },
    {
        key: "activation_k",
        label: "Emission (Генерация)",
        format: (value: number) => Number(value || 0).toFixed(3),
    },
    { key: "finish_mode", label: "Finish (Завершение)" },
    {
        key: "finish_k",
        label: "Tail visibility (Видимость шлейфа)",
        format: (value: number) => Number(value || 0).toFixed(3),
    },
];

export const HERO_SPIRIT_MOTION_SYNC_MONITORS: MonitorListItem[] = [
    { key: "motion_space", label: "Space (Пространство)" },
    {
        key: "external_speed",
        label: "External speed (Скорость среды)",
        format: (value: number) => Number(value || 0).toFixed(3),
    },
    {
        key: "movement_mix",
        label: "Movement mix (Движение птицы)",
        format: (value: number) => `${Math.round(Number(value || 0) * 100)}%`,
    },
    {
        key: "world_shift",
        label: "World shift (Сдвиг мира)",
        format: (value: number) => Number(value || 0).toFixed(4),
    },
    {
        key: "release_speed",
        label: "Release speed (Скорость отрыва)",
        format: (value: number) => Number(value || 0).toFixed(3),
    },
];

export const HERO_SPIRIT_EMITTER_LEGEND: readonly DebugLegendItem[] = [{
    id: "spirit-emitter",
    label: "Emitter",
    description: "Текущая локальная точка fallback-emitter относительно птицы.",
    color: "#ff2bd6",
    shape: "point",
}];

export const HERO_SPIRIT_SURFACE_FLOW_LEGEND: readonly DebugLegendItem[] = [
    {
        id: "spirit-surface-normal",
        label: "Нормаль",
        description: "Направление наружу от выбранного пера или участка поверхности.",
        color: "#60e8ff",
        shape: "line",
    },
    {
        id: "spirit-surface-tangent",
        label: "Ветер вдоль пера",
        description: "Относительный ветер после проекции на касательную плоскость поверхности.",
        color: "#ffb347",
        shape: "line",
    },
    {
        id: "spirit-surface-release",
        label: "Выход в шлейф",
        description: "Итоговое обратное направление после завершения поверхностной фазы.",
        color: "#ff4fd8",
        shape: "line",
    },
];

export const HERO_SPIRIT_ROOT_INFO: ConfigDescriptionItem[] = [
    group("The Spirit", "GPU-система частиц, рождающихся на анимированной поверхности птицы и уходящих в воздушный шлейф.", [
        "Header Enable создаёт или освобождает тяжёлые GPU-ресурсы обычным component path.",
        "Новые частицы рождаются только во время взлёта и полёта; уже выпущенные частицы доживают после остановки.",
        "Legacy сохраняет прежнее прямое отделение; Surface Dissolve добавляет покрытие, скольжение по перу и мягкий переход в тот же дальний шлейф.",
        "Переключение режима не стирает параметры второго режима и позволяет сравнивать варианты на одной сцене.",
    ]),
    field("enabled", "enabled", "Главный переключатель The Spirit; при выключении освобождает FBO и particle-геометрию."),
    field("mode", "Режим эффекта", "Выбирает взаимоисключающий solver рождения и отделения частиц; Legacy использует старые импульсы, Surface Dissolve удерживает частицы на skinned-поверхности до плавного выхода в шлейф.", [
        "Legacy — прежний эффект и сохранённые настройки старого отделения.",
        "Surface Dissolve — покрытие птицы, движение вдоль перьев, цвет поверхности и мягкое освобождение.",
    ]),
];

export const HERO_SPIRIT_ACTIVATION_INFO: ConfigDescriptionItem[] = [
    group(
        "Activation",
        "Управляет рождением и видимым завершением Spirit: сохраняет прежний бинарный flight-gate либо использует плавную огибающую полёта, MotionCurve и необязательную реакцию на скорость.",
        [
            "Flight сохраняет точный прежний бинарный полётный gate без задержки, response и MotionCurve; это безопасный режим совместимости старого JSON.",
            "Flight Smooth плавно включает полный поток по start_delay, rise/fall и MotionCurve, но не ограничивает его скоростью.",
            "Flight + Speed использует ту же плавную огибающую и смешивает полный поток со speedT по speed_mix.",
            "Огибающая не масштабирует simulation delta, поэтому физика и возраст существующего шлейфа не замирают при снижении генерации.",
        ],
    ),
    field(
        "mode",
        "Режим активации",
        "Выбирает точный Legacy gate, плавный полётный gate без скорости либо плавный gate со смешиваемой реакцией на speed_range; переключение не удаляет сохранённые параметры.",
        [
            "Flight — прежнее мгновенное переключение генерации по взлёту и полёту; speed, timing, Curve и finish_mode не применяются, хвост всегда завершается естественно.",
            "Flight Smooth — плавное появление и спад с целевым потоком 1 независимо от скорости.",
            "Flight + Speed — target = mix(1, speedT, speed_mix), после чего применяются rise/fall и MotionCurve.",
        ],
    ),
    field(
        "speed_source",
        "Источник скорости",
        "Определяет величину XYZ, которую только режим Flight + Speed сравнивает со speed_range; выбор не меняет физику движения Hero.",
        [
            "Self XYZ — собственная скорость птицы без переноса WorldField и без внешнего ветра; рекомендуемый источник для взлёта.",
            "Total XYZ — итоговое движение вместе с carrier/environment, аналогично источнику Sky Speed → Warp.",
            "Relative air — модуль движения птицы относительно внешнего воздушного потока; сильный встречный ветер тоже может увеличить генерацию.",
        ],
    ),
    field(
        "speed_range",
        "Скорость активации",
        "В Flight + Speed задаёт interval start..full для speedT = clamp((speed - start) / (full - start), 0, 1); реальный вклад порога определяется speed_mix.",
    ),
    field(
        "speed_mix",
        "Влияние скорости",
        "Смешивает в Flight + Speed полный полётный поток и speedT: 0 полностью повторяет Flight Smooth, 1 запрещает рождения ниже start и даёт полный поток только выше full.",
    ),
    field(
        "rise_time",
        "Время нарастания",
        "В Flight Smooth и Flight + Speed задаёт время реакции activation envelope при увеличении цели; не является парой min/max с fall_time и настраивается независимо.",
    ),
    field(
        "fall_time",
        "Время спада",
        "В Flight Smooth и Flight + Speed задаёт время уменьшения новых рождений; при finish_mode At landing это же окно используется для предсказанного видимого завершения хвоста перед касанием.",
    ),
    field(
        "start_delay",
        "Задержка старта",
        "В Flight Smooth и Flight + Speed задаёт минимальную паузу после нового flight-gate; при значении 0 первое рождение разрешено уже в кадре начала взлёта.",
    ),
    field(
        "finish_mode",
        "Завершение",
        "В Flight Smooth и Flight + Speed выбирает судьбу уже живого шлейфа после прекращения новых рождений; режим не меняет сохранённый lifetime частиц, а Legacy Flight всегда использует Natural tail.",
        [
            "Natural tail — births прекращаются, но все уже живые частицы остаются видимыми и полностью доживают собственный lifetime.",
            "At landing — при landingPredicted и timeToLanding ≤ fall_time начинается общий плавный fade, а подтверждённый landed гарантирует visibility = 0 и очищает невидимый pool без пересоздания GPU-ресурсов.",
        ],
    ),
    field(
        "curve_preset",
        "Кривая активации",
        "В Flight Smooth и Flight + Speed выбирает preset общей MotionCurve, преобразующей сглаженный activation envelope 0..1 в итоговую силу генерации.",
    ),
    field(
        "curve",
        "Редактор активации",
        "Редактируемая для Flight Smooth и Flight + Speed cubic-bezier функция activation envelope → emission; применяется один раз после rise/fall response и не создаёт двойной ease-in.",
    ),
    group(
        "Runtime",
        "Live monitors показывают активный режим, выбранную скорость, speed factor/mix, фазу активации, способ завершения, видимость хвоста и фактическую силу рождения после delay, response и MotionCurve.",
    ),
];

export const HERO_SPIRIT_MOTION_SYNC_INFO: ConfigDescriptionItem[] = [
    group(
        "Motion Sync",
        "Разделяет художественную направляющую, фактическое движение птицы, перенос свободных частиц вместе с WorldField и внешнюю среду, чтобы каждый источник можно было безопасно смешивать или отключать.",
        [
            "Stylized сохраняет текущую Bezier-задержку и художественно собранный шлейф.",
            "World locked оставляет уже отделившиеся частицы в логическом мире и компенсирует движение WorldField без нового render pass или второго particle pool.",
            "Настройки не меняют Coat/Peel: до отрыва частица продолжает следовать анимированной поверхности птицы.",
        ],
    ),
    field(
        "mode",
        "Пространство шлейфа",
        "Переключает текущий Stylized-перенос и World locked-перенос уже отделившейся частицы; сохранённые значения обоих путей не удаляются.",
        [
            "Stylized — текущая направляющая и визуально сглаженное отставание.",
            "World locked — точная компенсация сдвига мира после Peel с дальнейшим свободным drift.",
        ],
    ),
    field(
        "external_mix",
        "Внешние факторы",
        "Процент влияния внешнего ветра MorphMesh и будущих environmental-факторов на Spirit: 0 полностью исключает их, 1 применяет их в полном объёме. WorldField/world-scroll сюда намеренно не входит и регулируется отдельно через world_lock.",
    ),
    field(
        "movement_mix",
        "Движение птицы",
        "Общий процент обратного потока от фактического движения птицы: 0 убирает только hero-derived перенос, 1 возвращает точную прежнюю реакцию. В Surface масштабируется speed_influence, в Legacy — relative_wind и velocity_inherit; external wind, Curl/guide, WorldField advection, world_lock и явный release_inherit не меняются.",
    ),
    field(
        "world_lock",
        "Привязка к миру",
        "Смешивает точную компенсацию frame-delta WorldField для свободного Trail: 0 оставляет stylized transport, 1 удерживает отделившуюся частицу в логическом мире; это не множитель ветра.",
    ),
    field(
        "release_inherit",
        "Наследование при отрыве",
        "Доля собственной скорости птицы, которую частица получает один раз при переходе Peel → Trail; отделена от постоянного внешнего ветра и от world-lock transport.",
    ),
    group(
        "Runtime",
        "Live monitors показывают активное пространство, долю движения птицы, модуль внешнего потока, сдвиг мира за кадр и итоговую скорость отделения без включения дополнительного debug-render.",
    ),
];

export const HERO_SPIRIT_EMITTER_INFO: ConfigDescriptionItem[] = [
    group("Источник поверхности", "Выбирает реальную анимированную поверхность птицы или диагностический point fallback."),
    field("mode", "Источник", "Surface рождает частицы на перьях, крыльях, корпусе и хвосте; Point использует одну локальную точку.", ["Surface — основной рабочий режим.", "Point — fallback для диагностики ассета."]),
    field("follow", "Следовать за emitter", "Переносит fallback-emitter вместе с героем и сохраняет непрерывность между кадрами."),
    field("offset_right", "Сдвиг вправо", "Сдвигает fallback-emitter вдоль локальной правой оси птицы."),
    field("offset_up", "Сдвиг вверх", "Сдвигает fallback-emitter вдоль локальной вертикальной оси птицы."),
    field("offset_back", "Сдвиг назад", "Сдвигает fallback-emitter против продольного направления птицы."),
    field("scale", "Масштаб эффекта", "Масштабирует локальное пространство Spirit относительно фактического размера текущего персонажа."),
    field("reset_distance", "Порог телепорта", "Сбрасывает историю и GPU-state после большого скачка, чтобы шлейф не пересёк всю сцену."),
    field("surface_anchors", "Surface anchors", "Количество стабильных точек, обновляемых на skinned-поверхности; больше точек дают более равномерное покрытие, но увеличивают CPU upload."),
    field("surface_offset", "Отступ от поверхности", "Смещает место рождения вдоль нормали, предотвращая пересечение точки с пером."),
];

export const HERO_SPIRIT_GENERATOR_INFO: ConfigDescriptionItem[] = [
    group("Генератор", "Управляет индивидуальным циклом рождения и смерти внутри фиксированного GPU-пула."),
    field("emission_rate", "Поток", "Множитель скорости индивидуальных таймеров рождения; не создаёт CPU-генератор и не зависит от FPS."),
    field("spawn_delay", "Окно рождения", "Случайная пауза min–max перед повторным использованием умершей частицы; размывает синхронные полосы."),
    field("lifetime", "Время жизни", "Случайная длительность min–max от рождения на птице до полного затухания в шлейфе."),
    field("start_ramp", "Плавный старт Legacy", "Только в Activation: Flight распределяет первое заполнение particle-пула во времени; в Smooth/Speed плотностью старта целиком управляет Rise time."),
];

export const HERO_SPIRIT_SIMULATOR_INFO: ConfigDescriptionItem[] = [
    group("Симуляция", "Определяет GPU-бюджет, временной масштаб и общий характер вихревого поля."),
    field("amount", "amount", "Размер GPU particle-пула; изменение пересоздаёт FBO, геометрию точек и shadow/motion материалы."),
    field("speed", "Скорость симуляции", "Масштабирует simulation delta; влияет одновременно на движение и старение частиц."),
    field("radius", "Радиус fallback", "Размер облака рождения только для диагностического Point-режима."),
    field("curlSize", "Масштаб Curl Noise", "Пространственная частота вихрей: большее значение создаёт более мелкие завитки."),
    field("attraction", "Притяжение fallback", "Возвращает Point-частицы к emitter; отрицательное значение отталкивает их."),
];

export const HERO_SPIRIT_LEGACY_INFO: ConfigDescriptionItem[] = [
    group("Legacy release", "Старый solver прямого крепления и отделения. Эти параметры применяются только в режиме Legacy и сохраняются отдельно для честного сравнения с Surface Dissolve.", [
        "Legacy не использует стадии покрытия и скольжения по перу.",
        "Переключение на Surface Dissolve скрывает эту группу, но не удаляет её значения.",
    ]),
    field("attach_time", "Время крепления legacy", "Длительность старого прямого удержания у surface anchor; новый режим использует собственное время у поверхности."),
    field("surface_follow", "Следование поверхности legacy", "Сила старого удержания позиции около surface anchor до отделения."),
    field("detach_speed", "Скорость отделения", "Начальный импульс вдоль нормали поверхности в момент рождения."),
    field("spread", "Разлёт", "Случайный боковой импульс после отделения; большое значение разрушает читаемую форму крыльев."),
    field("velocity_inherit", "Наследование назад", "Доля обратной скорости героя, напрямую добавляемая частице."),
    field("air_drag", "Воздушное сопротивление", "Скорость, с которой свободная частица сходится к относительному воздушному потоку."),
    field("wind_influence", "Влияние ветра", "Вес внешнего MorphMesh-ветра и обратного потока в release velocity."),
    field("relative_wind", "Обратный поток", "Добавляет ветер против полного XYZ-вектора движения птицы."),
    field("curl_force", "Сила Curl Noise", "Интенсивность свободных вихрей после отделения от поверхности."),
    field("guide_strength", "Bezier-направляющая", "Притягивает дальний шлейф к истории реальной траектории птицы."),
    field("trail_seconds", "История шлейфа", "Интервал истории позиции героя, из которого строятся четыре Bezier-контрольные точки."),
];

export const HERO_SPIRIT_LEGACY_ROOT_INFO: ConfigDescriptionItem[] = [
    group("Legacy Trail", "Параметры Point fallback, которые не участвуют в Surface Dissolve и скрываются вместе со старым solver."),
    field("radius", "Радиус Point fallback", "Радиус облака вокруг одиночного Legacy emitter; при surface-emitter и в Surface Dissolve не используется."),
    field("attraction", "Притяжение Point fallback", "Притягивает Legacy-частицы к одиночной точке emitter; новый surface solver эту силу не читает."),
];

// Старое имя остаётся экспортом для совместимости с существующим GUI-builder.
export const HERO_SPIRIT_FLOW_INFO = HERO_SPIRIT_LEGACY_INFO;

export const HERO_SPIRIT_SURFACE_FLOW_INFO: ConfigDescriptionItem[] = [
    group("Surface Dissolve", "Трёхфазный solver Coat → Peel → Trail: частица сначала формирует оболочку птицы, затем скользит и поднимается над пером, после чего непрерывно переходит в дальний шлейф.", [
        "Использует тот же GPU particle pool и не создаёт вторую симуляцию частиц.",
        "Surface-параметры действуют только в режиме Surface Dissolve; Legacy-значения при этом сохраняются.",
        "Цвет поверхности берётся из материала в месте рождения и смешивается с палитрой Spirit по source_color_mix.",
    ]),
    field("coverage_samples", "Покрытие поверхности", "Количество устойчивых samples анимированной поверхности, между которыми распределяется GPU-pool; это отдельное значение Surface Dissolve, поэтому старый Legacy surface_anchors не ухудшает новое покрытие."),
    field("source_offset", "Отступ источника", "Начальный сдвиг sampled-точки вдоль нормали до применения clearance; это отдельное значение Surface Dissolve и оно не перезаписывает Legacy surface_offset."),
    field("scale", "Масштаб эффекта", "Масштабирует локальное пространство solver относительно текущего персонажа; изменение пересобирает ресурсы, чтобы surface atlas и движение оставались согласованными."),
    field("reset_distance", "Порог телепорта", "Сбрасывает историю и GPU-state после большого скачка героя; предотвращает длинную соединительную полосу через сцену."),
    field("duration", "Время у поверхности", "Полная длительность стадий Coat и Peel в секундах; она определяет, насколько долго силуэт птицы остаётся читаемым до входа частицы в свободный Trail."),
    field("coat_fraction", "Фаза покрытия", "Доля surface-duration, в течение которой частица почти полностью повторяет skinned anchor; большее значение создаёт плотную оболочку, но откладывает видимый разлёт."),
    field("follow", "Следование перу", "Вес привязки позиции к анимированному anchor во время Coat/Peel; высокое значение удерживает точки на махающих крыльях, низкое разрешает раннее отставание."),
    field("tangent_wind", "Касательный ветер", "Множитель относительного воздушного потока после проекции на плоскость пера; двигает частицу вдоль поверхности, не проталкивая её внутрь модели."),
    field("slide", "Скольжение по перу", "Добавляет направленное движение вдоль сохранённого tangent пера; помогает частице пройти по крылу или хвосту до подъёма, а не сразу растечься вокруг anchor."),
    field("lift", "Подъём от пера", "Скорость наружу по нормали во время Peel; отделяет частицу от поверхности без резкого радиального выброса."),
    field("clearance", "Зазор поверхности", "Минимальная защитная высота над текущей skinned-поверхностью; предотвращает проскакивание частицы внутрь крыла, корпуса или хвоста при анимации."),
    field("jitter", "Неоднородность отделения", "Сдвигает момент и характер Peel отдельно для каждой частицы; небольшое значение убирает синхронные полосы, большое разрушает цельный силуэт."),
    field("curl_force", "Поверхностный Curl", "Сила мелкого вихря, спроецированного в касательную плоскость во время Coat/Peel; добавляет живое движение без проникновения в поверхность."),
    field("start_size", "Начальный размер", "Доля общего particle_size в момент рождения; частица плавно вырастает к размеру дальнего шлейфа по мере освобождения."),
    field("trajectory", "Траектория", "Выбирает, как направление птицы, её XYZ-скорость и ветер формируют поток после Peel.", [
        "Soft — визуально устойчивый поток назад с приглушённой вертикальной реакцией.",
        "Balanced — сочетает направленный шлейф и физическую относительную скорость.",
        "Physical — сильнее сохраняет настоящий ветер минус полную скорость птицы.",
    ]),
    field("speed_influence", "Влияние скорости", "Определяет долю фактической скорости птицы в обратном потоке Surface Dissolve; большее значение удлиняет след при разгоне."),
    field("vertical_influence", "Вертикальное влияние", "Вес вертикальной составляющей движения птицы в release-flow; уменьшение не даёт шлейфу резко уходить вверх при падении и вниз при наборе высоты."),
    field("flow_smoothing", "Сглаживание потока", "Фильтрует изменение release-направления между кадрами; убирает рывки при взмахах и манёврах, но большое значение добавляет визуальное запаздывание."),
    field("trail_drag", "Воздушное сопротивление", "Скорость схождения уже отделившейся частицы к Surface release-flow; хранится отдельно от Legacy air_drag."),
    field("wind_influence", "Влияние ветра", "Вес внешнего ветра MorphMesh в Surface release-flow; Legacy wind_influence не изменяется."),
    field("trail_curl_force", "Curl после отрыва", "Сила свободного Curl только после Peel; отдельна от поверхностного curl_force и от Legacy curl_force."),
    field("guide_strength", "Сила шлейфа", "Вес отложенной Bezier-направляющей Surface Dissolve; собирает дальний след, сохраняя source lane."),
    field("trail_seconds", "История шлейфа", "Длина истории траектории для Surface Bezier; отдельна от Legacy trail_seconds."),
    field("lane_retention", "Сохранение полосы", "Управляет поперечным стягиванием уже released-частицы к Bezier: 0 сводит её к центру, 1 сохраняет текущую боковую полосу и направляет только вдоль Trail, не повторяя новые взмахи skinned-anchor."),
    field("guide_delay", "Задержка направляющей", "Откладывает в реальных секундах влияние центральной Bezier-траектории после Peel; частица успевает выйти за силуэт птицы прежде, чем дальний guide начнёт собирать шлейф, а simulator.speed не меняет эту паузу."),
    field("source_color_mix", "Цвет исходного пера", "Смешивает sampled albedo точки рождения с палитрой Spirit: 0 оставляет цвета эффекта, 1 максимально сохраняет цвет соответствующего пера или участка тела."),
    field("shell_opacity", "Плотность оболочки", "Множитель непрозрачности только близкой Coat/Peel-фазы; позволяет сделать читаемую поверхность птицы, не утяжеляя прозрачность дальнего шлейфа."),
    field("release_curve_preset", "Плавность отделения", "Preset общей MotionCurve для перехода Coat/Peel → Trail; меняет темп потери привязки без повторного easing каждого simulation-step."),
    field("release_curve", "Кривая отделения", "Редактируемая cubic-bezier функция нормализованного surface-age 0..1 → доля освобождения 0..1; обеспечивает непрерывный стык скоростей без скачка."),
];

export const HERO_SPIRIT_RENDER_INFO: ConfigDescriptionItem[] = [
    group("Отрисовка", "Цвет, форма и прозрачность частиц; параметры не меняют физическую траекторию."),
    field("style", "Стиль частиц", "Применяет безопасную цветовую палитру и светимость; Custom сохраняет ручные цвета без скрытого изменения физики.", ["Spirit — холодный исходный образ.", "Fire — яркое тёплое ядро и красное затухание.", "Ice — бело-голубое ядро и синее затухание.", "Custom — ручные значения полей ниже."]),
    field("emissive_intensity", "Светимость", "Умножает итоговый цвет до общего post-processing: значения выше 1 помогают глобальному bloom увидеть огонь без отдельного Spirit bloom-pass."),
    field("shadowDarkness", "Затемнение", "Вес общей shadow mask в цвете частиц."),
    field("useTriangleParticles", "Triangle particles", "Переключает круглые GPU-points на ориентированные по скорости треугольники."),
    field("color1", "Основной цвет", "Цвет новой и плотной частицы возле птицы."),
    field("color2", "Цвет затухания", "Цвет зрелой частицы перед финальным исчезновением."),
    field("bgColor", "Цвет дымки при исчезновении", "Слабый оттенок последних кадров жизни; это не фон сцены и не отдельный прозрачный pass."),
    field("particle_size", "Размер", "Общий экранный размер; поверхностный режим дополнительно уменьшает его около пера."),
    field("opacity", "Прозрачность", "Общая alpha частиц после fade-in и fade-out."),
];

export const HERO_SPIRIT_BIRD_MATERIAL_INFO: ConfigDescriptionItem[] = [
    group("Материал птицы", "Выбирает исходный сложный материал или Flow-owned dither-копию с сохранением карт и UV2."),
    field("mode", "Материал птицы", "Original не меняет материал; Dither создаёт управляемую Spirit-копию материала."),
    field("opacity", "Плотность Dither", "Доля фрагментов исходной птицы, остающихся после dither-discard."),
    field("tint", "Оттенок", "Цвет, подмешиваемый в исходные texture maps материала."),
    field("tint_mix", "Смешивание оттенка", "Вес Spirit tint относительно исходного цвета материала."),
    field("glow", "Свечение материала", "Добавляет цветовую яркость птице; отдельный bloom-pass не создаётся."),
    field("dither_scale", "Масштаб Dither", "Размер пространственного dither-паттерна растворения."),
];

export const HERO_SPIRIT_CLOUD_INTERACTION_INFO: ConfigDescriptionItem[] = [
    group(
        "Сравнение нагрузки",
        "Определяет, как прозрачные Spirit-частицы участвуют в depth-aware композиции экранных CloudField-облаков.",
        [
            "Выключено сохраняет прежний быстрый путь без дополнительных Spirit render target.",
            "Малая нагрузка приближённо превращает прозрачность частиц в стабильное dither-покрытие depth и не создаёт полноцветный Spirit composite RT.",
            "Умеренная нагрузка хранит отдельные цвет и depth Spirit для корректного сочетания ближней части облачного объёма, частиц и облаков за ними.",
            "Режим не меняет физику Coat → Peel → Trail; он влияет только на взаимное перекрытие Spirit и CloudField.",
        ],
    ),
    field(
        "mode",
        "Нагрузка",
        "Выбирает стоимость и точность разрешения глубины между прозрачным Spirit и экранным volumetric CloudField.",
        [
            "Off — прежний композит: облака не получают глубину прозрачного Trail.",
            "Depth Hash — дешёвая бинарная аппроксимация прозрачной глубины по детерминированному hash.",
            "Depth Composite — отдельный масштабируемый Spirit-слой с depth-aware композицией.",
        ],
    ),
    field(
        "hash_coverage",
        "Покрытие depth",
        "Задаёт долю прошедших hash-test фрагментов в режиме Depth Hash: увеличение лучше удерживает ближние частицы перед задними облаками, но делает границу перекрытия более зернистой. Цвет выбранного пикселя остаётся с исходной alpha и не удваивает яркость Trail.",
    ),
    field(
        "hash_alpha_cutoff",
        "Порог alpha",
        "Отбрасывает из Spirit-depth слишком прозрачные края и почти угасшие частицы; повышение порога уменьшает облачные отверстия, но сокращает глубину тонкого хвоста.",
    ),
    field(
        "composite_scale",
        "Масштаб Spirit RT",
        "Масштабирует ширину и высоту отдельного Spirit render target относительно composer: 0.5 использует четверть пикселей, 1.0 сохраняет полноразмерные края и максимальную стоимость памяти.",
    ),
    field(
        "depth_dilate",
        "Расширение depth",
        "Расширяет ближайшую Spirit-depth маску на 0–2 texel её RT перед композицией, закрывая субпиксельные щели между точками. При scale 0.5 один texel занимает два экранных пикселя; большое значение может создать ореол без облаков вокруг шлейфа.",
    ),
    field(
        "occlusion_strength",
        "Перекрытие облаков",
        "Смешивает прежний cloud-over-scene результат с depth-aware перекрытием: 0 оставляет облака без реакции на Spirit, 1 полностью применяет выбранный режим.",
    ),
    field(
        "depth_bias",
        "Depth bias",
        "Сдвигает сравниваемую Spirit-depth немного к камере в нормализованной глубине, устраняя дрожание на границе; завышенное значение вырезает облака перед частицей и создаёт заметный halo.",
    ),
    group(
        "Runtime",
        "Live monitors показывают фактически активный путь после проверки CloudField, размеры Spirit и дополнительного Cloud MRT, а также их суммарный приблизительный объём в MiB.",
    ),
];

export const HERO_SPIRIT_POST_INFO: ConfigDescriptionItem[] = [
    group("Постобработка Spirit", "Legacy локальные screen-pass настройки; для огня предпочтителен общий bloom проекта."),
    field("fxaa", "FXAA", "Включает локальное сглаживание результата Spirit post-pass."),
    field("motionBlur", "Motion blur", "Добавляет экранное размытие; выключено по умолчанию, чтобы точки не превращались в прямые линии."),
    field("motionBlurPause", "Пауза Motion Blur", "Замораживает motion history для диагностики."),
    field("motionMaxDistance", "Дальность Motion Blur", "Ограничивает максимальную длину экранного motion-вектора."),
    field("motionMultiplier", "Сила Motion Blur", "Масштабирует рассчитанное экранное смещение."),
    field("motionBlurQuality", "Качество Motion Blur", "Определяет число samples и стоимость motion-pass."),
    field("bloom", "Локальный Bloom", "Legacy bloom только для Spirit; не нужен для нового огня при рабочем глобальном bloom."),
    field("bloomRadius", "Радиус Bloom", "Радиус legacy Spirit bloom."),
    field("bloomAmount", "Сила Bloom", "Интенсивность legacy Spirit bloom."),
];
