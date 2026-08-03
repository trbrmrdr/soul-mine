import type { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

export const SKY_BOX_GUI = {
    folder: "🌌 SkyBox",
    accent: "#6ee7ff",
} as const;

export const SKY_BOX_ROOT_INFO: ConfigDescriptionItem[] = [
    {
        name: "SkyBox",
        desc: "Глобальный non-chunk владелец фона и звёзд: render-path выбирается здесь, а локальные режимы не создают residency windows или второй streaming lifecycle.",
        bullets: [
            "Original сохраняет прежний procedural streak renderer.",
            "Star Field использует один стабильный instanced volume; Star Morph меняет форму и траекторию тех же звёзд.",
            "Выключение скрывает SkyBox и останавливает его визуальные обновления, но оставляет настройки доступными для редактирования.",
        ],
        fieldHelp: false,
    },
];

export const SKY_BOX_ORIGINAL_INFO: ConfigDescriptionItem[] = [
    {
        name: "Original",
        desc: "Legacy render-path SkyBox со своей формой, движением и реакцией на Hero; его параметры не изменяют Star Field.",
        fieldHelp: false,
    },
];

export const SKY_BOX_STAR_FIELD_INFO: ConfigDescriptionItem[] = [
    {
        name: "Star Field",
        desc: "Единый instanced renderer стабильных звёзд для режимов Star volume и Star morph; переключение профиля не создаёт второй набор instances.",
        bullets: [
            "Изменение seed, count или source перестраивает раскладку; motion, shape и color применяются без второго world lifecycle.",
            "Info показывает runtime и стоимость лениво, только пока панель сведений открыта.",
        ],
        fieldHelp: false,
    },
];

export const SKY_BOX_STAR_MORPH_INFO: ConfigDescriptionItem[] = [
    {
        name: "Star Morph",
        desc: "Настраивает источник и изгиб шлейфа тех же Star Field instances; это визуальный профиль, а не отдельный слой или LOD.",
        fieldHelp: false,
    },
];

export const SKY_BOX_RUNTIME_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает выбранный render-path SkyBox. Выключенный второй path не обновляется и не рисуется.",
    },
    {
        name: "type",
        desc: "Выбор render-path звёздного неба.",
        bullets: [
            "Original — прежняя сфера с procedural streak-полем.",
            "Star volume — random volume-path со стабильными instance-звёздами.",
            "Star morph — владеет всем звёздным полем, выключает legacy Cloud stars и превращает стабильные instances в шлейфы.",
        ],
    },
];

export const SKY_BOX_APPEARANCE_INFO: ConfigDescriptionItem[] = [
    {
        name: "glow",
        label: "Свечение",
        desc: "Масштабирует энергию старых линий original shader.",
    },
    {
        name: "saturation",
        label: "Насыщенность",
        desc: "Регулирует цветовое разделение original shader.",
    },
    {
        name: "count / length / width",
        desc: "Параметры исходного procedural streak-поля. Они сохранены отдельно и не влияют на Star volume.",
    },
];

export const SKY_BOX_MOTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "speed",
        label: "Скорость",
        desc: "Скорость shader-time original streak-поля.",
    },
    {
        name: "angle",
        label: "Угол",
        desc: "Горизонтальный поворот original streak-поля.",
    },
];

export const SKY_BOX_HERO_INFO: ConfigDescriptionItem[] = [
    {
        name: "follow hero",
        label: "Следовать за героем",
        desc: "Старый способ подмешивания движения Hero/WorldField в угол, glow и shader-time original режима.",
    },
    {
        name: "glow delta",
        label: "Дельта свечения",
        desc: "Сила старой реакции яркости на движение. На Star volume не действует.",
    },
    {
        name: "speed delta",
        label: "Дельта скорости",
        desc: "Сила старой реакции shader-time на движение. На Star volume не действует.",
    },
];

export const SKY_BOX_VOLUME_STARS_INFO: ConfigDescriptionItem[] = [
    {
        name: "layout",
        desc: "Схема размещения звёзд вокруг камеры.",
        bullets: [
            "Backdrop — дальние звёзды на сферической оболочке.",
            "Volume — настоящий параллакс в периодическом кубе.",
            "Hybrid — оба слоя в одном instanced draw.",
        ],
    },
    {
        name: "backdrop share",
        label: "Доля дальнего слоя",
        desc: "Доля дальних звёзд в Hybrid. Оставшиеся instances становятся объёмными; отдельный генератор и второй набор случайных позиций не создаются.",
    },
    {
        name: "seed / count",
        desc: "Seed детерминирует позиции. Для Volume random count меняет число активных instances, для Night grid является жёстким лимитом после density-отбора.",
    },
    {
        name: "volume",
        desc: "Размер периодического куба вокруг камеры. Пересечение границы происходит по одной дальней звезде с fade, без общего сброса поля.",
    },
    {
        name: "size / brightness",
        desc: "Interval случайного размера и яркости стабильных звёзд. Ближние звёзды дополнительно увеличиваются перспективой.",
    },
    {
        name: "twinkle",
        label: "Мерцание",
        desc: "Детерминированное мерцание каждой звезды. Не использует покадровый random и не создаёт дрожание всего неба.",
    },
];

export const SKY_BOX_VOLUME_SHAPE_INFO: ConfigDescriptionItem[] = [
    {
        name: "softness",
        label: "Мягкость",
        desc: "Меняет форму аналитического capsule-профиля от плотной линии к широкому мягкому свечению без дополнительного blur-pass.",
    },
    {
        name: "head",
        label: "Яркость ядра",
        desc: "Яркость исходной точки на полной скорости. В покое звезда всегда сохраняет читаемую голову и не заменяется другим слоем.",
    },
    {
        name: "exposure",
        label: "Экспозиция",
        desc: "Финальный множитель энергии Star volume до post effects. Он не меняет скорость, длину или количество звёзд.",
    },
];

export const SKY_BOX_MORPH_INFO: ConfigDescriptionItem[] = [
    {
        name: "star profile",
        label: "Профиль звезды",
        desc: "Общий профиль формы для Star volume и Star morph; позиции и instances при переключении не пересоздаются.",
        bullets: [
            "Classic — сохраняет текущую форму и переход без визуальных изменений.",
            "Points -> laser — смешивает точки, мягкие звёзды и тонкие кресты; при наборе скорости они сжимаются в компактные головы и становятся гладкими линиями.",
        ],
    },
    {
        name: "soft share",
        label: "Доля мягких звёзд",
        desc: "Seed-стабильная доля звёзд с широким рассеянным ореолом. Новые instances и текстуры не создаются.",
    },
    {
        name: "cross share",
        label: "Доля тонких крестов",
        desc: "Seed-стабильная доля более крупных четырёхлучевых звёзд. В новом профиле лучи тоньше и исчезают в начале перехода к шлейфу.",
    },
    {
        name: "idle shimmer",
        label: "Дрожание воздуха",
        desc: "Медленное seed-различное смещение звёзд в пикселях только в покое. По мере появления шлейфа смещение плавно обнуляется.",
    },
    {
        name: "moving share",
        label: "Доля движущихся",
        desc: "Seed-стабильная доля звёзд, которая получает движение и шлейф в Volume и Morph. Остальные звёзды остаются статичными.",
    },
    {
        name: "ray length",
        label: "Длина лучей",
        desc: "Interval длины четырёх аналитических лучей. Это часть того же fragment shader, без texture и дополнительного прохода.",
    },
    {
        name: "ray width",
        label: "Ширина лучей",
        desc: "Относительная ширина аналитических лучей в том же fragment shader.",
    },
    {
        name: "long ray share",
        label: "Доля длинных лучей",
        desc: "Доля звёзд с заметными длинными лучами. Остальные получают короткий мягкий крест, поэтому idle-кадр остаётся естественным и дешёвым по overdraw.",
    },
    {
        name: "ray fade",
        label: "Затухание лучей",
        desc: "Interval effect, внутри которого лучи исчезают и проявляется шлейф той же instance-звезды. Позиция и цвет звезды не пересоздаются.",
    },
    {
        name: "trail / star",
        label: "Шлейф / звезда",
        desc: "Отношение толщины шлейфа к радиусу звезды. Значение меньше единицы оставляет светящуюся голову заметно крупнее линии; линия дополнительно сужается к хвосту.",
    },
    {
        name: "tip light",
        label: "Яркость острия",
        desc: "Яркость компактного ядра на полной скорости. Ядро остаётся на конце своего шлейфа и не растворяется вместе с лучами.",
    },
];

export const SKY_BOX_MORPH_SOURCE_INFO: ConfigDescriptionItem[] = [
    {
        name: "star source",
        label: "Источник звёзд",
        desc: "Откуда берутся стабильные instance-звёзды.",
        bullets: [
            "Night grid — переносит четыре spherical-grid слоя прежнего Cloud shader в стабильные SkyBox instances.",
            "Volume random — сохраняет предыдущий генератор объёма.",
        ],
    },
    {
        name: "grid density",
        label: "Плотность сетки",
        desc: "Hash-threshold существования звезды в Night grid. Перестроение выполняется только при изменении настройки, не каждый кадр.",
    },
    {
        name: "grid scale",
        label: "Масштаб сетки",
        desc: "Число spherical cells Night grid. Влияет только на редкое CPU-перестроение source.",
    },
    {
        name: "grid intensity",
        label: "Интенсивность сетки",
        desc: "Множитель энергии перенесённого Night grid после brightness и twinkle. На скорость, число и форму шлейфов не влияет.",
    },
    {
        name: "night ownership",
        desc: "При активном Star volume/Star morph CloudField не вызывает свой renderSkyStars. Night factor только плавно управляет видимостью Night grid внутри SkyBox.",
    },
];

export const SKY_BOX_MORPH_PATH_INFO: ConfigDescriptionItem[] = [
    {
        name: "trail path",
        label: "Путь шлейфа",
        desc: "Геометрия шлейфа движущейся звезды.",
        bullets: [
            "Straight — прежний один quad/draw.",
            "Motion history — ribbon по истории итогового getSkyMotionVelocity.",
            "Flow — добавляет к той же истории seed-синусоиду.",
        ],
    },
    {
        name: "segments",
        label: "Сегменты",
        desc: "Число ribbon-сегментов на движущуюся звезду: 4/6/8. Стоимость trail triangles растёт линейно; Balanced обычно достаточно для плавного поворота.",
    },
    {
        name: "history time",
        label: "Время истории",
        desc: "Возраст сохранённой общей траектории. История одна на всё небо, а не отдельный буфер на звезду.",
    },
    {
        name: "history mix",
        label: "Смешивание истории",
        desc: "Смешивает прямой шлейф с сохранённой траекторией.",
    },
    {
        name: "wave amplitude",
        label: "Амплитуда волны",
        desc: "Interval seed-вариации Flow. Амплитуда является долей экранной длины шлейфа; синус обнуляется у головы и хвоста, поэтому линия остаётся прикреплённой к звезде.",
    },
    {
        name: "wave frequency",
        label: "Частота волны",
        desc: "Interval частоты seed-синусоиды Flow вдоль шлейфа.",
    },
];

export const SKY_BOX_OPTIMIZATION_INFO: ConfigDescriptionItem[] = [
    {
        name: "draws / triangles",
        desc: "Straight использует один star draw. History/Flow добавляет второй draw только пока effect видим; frame показывает текущую стоимость, budget — максимум выбранных настроек.",
    },
    {
        name: "source cells / generated",
        desc: "Source cells проверяются CPU только при перестроении Night grid. Generated — прошедшие density threshold звёзды, active дополнительно ограничен count.",
    },
    {
        name: "build ms / rebuilds",
        desc: "Build ms — длительность последней CPU-пересборки source, а не расход каждого кадра. Rebuilds растёт только при изменении seed, grid scale, density, count или source.",
    },
    {
        name: "attribute / history KiB",
        desc: "Attribute показывает GPU instance-данные текущего source. History — небольшой общий CPU-буфер с повторным использованием Vector3; per-star история не хранится.",
    },
    {
        name: "что уменьшать первым",
        desc: "Главные рычаги стоимости по убыванию влияния.",
        bullets: [
            "warp share и segments — число движущихся звёзд и треугольников шлейфа.",
            "count / density — общее число instances.",
            "trail length и glow — площадь и overdraw шлейфа.",
            "History time почти не влияет на GPU, grid scale влияет только на редкое CPU-перестроение.",
        ],
    },
];

export const SKY_BOX_VOLUME_WARP_INFO: ConfigDescriptionItem[] = [
    {
        name: "travel speed",
        label: "Скорость прохождения",
        desc: "Interval визуальной скорости прохождения объёма от покоя к полному effect. Позиция интегрируется вперёд и не откатывается при остановке.",
    },
    {
        name: "trail length",
        label: "Длина шлейфа",
        desc: "Interval длины шлейфа той же instance-звезды. При нуле звезда остаётся точкой, а не заменяется другим procedural-слоем.",
    },
    {
        name: "width / glow",
        desc: "Ширина аналитического capsule-профиля и его мягкий ореол. Это один shader pass без render texture.",
    },
    {
        name: "rgb spread",
        label: "Разброс RGB",
        desc: "Interval разделения RGB-каналов вдоль одного шлейфа. Текущее значение интерполируется по effect.",
    },
    {
        name: "color / saturation",
        desc: "Режим окраски звёзд. Доплер считается по 3D-вектору.",
        bullets: [
            "Mix — сохраняет белые, спектральные, тёмные и редкие galaxy-звёзды.",
            "Spectrum — окрашивает обычные звёзды.",
            "Classic — оставляет тёплый белый свет.",
        ],
    },
];

export const SKY_BOX_VOLUME_RESPONSE_INFO: ConfigDescriptionItem[] = [
    {
        name: "follow hero",
        label: "Следовать за героем",
        desc: "Читает итоговую XYZ-скорость Hero или Probe. При выключении сила задаётся вручную, а направление берётся от камеры с yaw/pitch поправкой.",
    },
    {
        name: "manual effect",
        label: "Ручная сила",
        desc: "Сила эффекта в ручном режиме, когда follow hero выключен.",
    },
    {
        name: "manual yaw",
        label: "Ручной курс",
        desc: "Горизонтальная поправка направления к камере в ручном режиме.",
    },
    {
        name: "manual pitch",
        label: "Ручной наклон",
        desc: "Вертикальная поправка направления к камере в ручном режиме.",
    },
    {
        name: "input scale",
        label: "Масштаб входа",
        desc: "Множитель входной скорости до порогов активации: speed_scaled = speed_raw * input scale.",
    },
    {
        name: "current speed",
        label: "Текущая скорость",
        desc: "Monitor: итоговая входная скорость после input scale.",
    },
    {
        name: "Hero cruise",
        label: "Крейсерская скорость",
        desc: "Monitor: ориентир крейсерской скорости из текущего motion-профиля Hero.",
    },
    {
        name: "Hero boost",
        label: "Скорость ускорения",
        desc: "Monitor: ориентир boost-скорости из текущего motion-профиля Hero.",
    },
    {
        name: "warp effect",
        label: "Сила эффекта",
        desc: "Monitor: фактическая сила warp-эффекта после сглаживания и кривой.",
    },
    {
        name: "activation speed",
        label: "Скорость активации",
        desc: "Interval start..full в единицах итоговой XYZ-скорости после input scale: speed_t = clamp((speed - start) / (full - start), 0, 1). Ниже start звёзды статичны, выше full шлейф максимален. Кнопка H ставит start=cruise и full=boost, но не связывает настройки навсегда.",
    },
    {
        name: "rise time",
        label: "Время нарастания",
        desc: "Время набора шлейфа. Независимо от fall time: они не являются min/max и могут быть больше друг друга в любом порядке.",
    },
    {
        name: "fall time",
        label: "Время спада",
        desc: "Время возврата к статичным звёздам после замедления.",
    },
    {
        name: "effect curve",
        label: "Кривая эффекта",
        desc: "Preset кривой, преобразующей сглаженный speed_t в effect.",
    },
    {
        name: "effect ramp",
        label: "Редактор кривой",
        desc: "Ручная настройка той же кривой speed_t -> effect; изменение переводит preset в custom.",
    },
];

export const SKY_BOX_VOLUME_DIRECTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "direction time",
        label: "Время направления",
        desc: "Время реакции полного XYZ-направления. Camera только проецирует поле и не становится источником движения при follow hero.",
    },
    {
        name: "direction curve",
        label: "Кривая направления",
        desc: "Preset усиления реакции по угловой ошибке направления.",
    },
    {
        name: "direction ramp",
        label: "Редактор кривой",
        desc: "Ручная настройка той же кривой направления; изменение переводит preset в custom.",
    },
];

export const SKY_BOX_VOLUME_DEBUG_INFO: ConfigDescriptionItem[] = [
    {
        name: "debug",
        label: "Отладка",
        desc: "Режим изолированного просмотра частей профиля.",
        bullets: [
            "Final — итоговое изображение.",
            "Stars / Trails / Rays — изолируют части профиля.",
            "Doppler — проверяет направление.",
            "Static / Moving — показывают seed-разделение warp share.",
        ],
    },
    {
        name: "runtime",
        desc: "Speed показывает вход, effect — фактическую силу, direction — отфильтрованный world-space вектор, travel и trail — переданные в shader значения.",
    },
];

export const SKY_BOX_VOLUME_MOTION_MONITORS: MonitorListItem[] = [
    { key: "speed_raw", label: "speed", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "speed_scaled", label: "scaled", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "speed_t", label: "speed_t", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "effect_target", label: "target", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "effect", label: "effect", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "travel_speed", label: "travel", format: (v: number) => Number(v || 0).toFixed(1) },
    { key: "trail_length", label: "trail", format: (v: number) => Number(v || 0).toFixed(1) },
    { key: "rgb_spread", label: "rgb", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "active_stars", label: "stars", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "backdrop_stars", label: "backdrop", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "volume_stars", label: "volume", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "speed_t", label: "speed graph", view: "graph", min: 0, max: 1 },
    { key: "effect", label: "effect graph", view: "graph", min: 0, max: 1 },
];

export const SKY_BOX_VOLUME_SPEED_MONITORS: MonitorListItem[] = [
    { key: "speed_raw", label: "speed raw", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "speed_scaled", label: "speed input", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "cruise_speed", label: "Hero cruise", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "boost_speed", label: "Hero boost", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "speed_t", label: "speed_t", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "effect", label: "effect", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "response_time", label: "response t", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "response_mode", label: "response", format: (v: number) => Number(v) > 0.5 ? "rise" : Number(v) < -0.5 ? "fall" : "hold" },
    { key: "speed_t", label: "speed graph", view: "graph", min: 0, max: 1 },
    { key: "effect", label: "effect graph", view: "graph", min: 0, max: 1 },
];

export const SKY_BOX_VOLUME_DIRECTION_MONITORS: MonitorListItem[] = [
    { key: "direction_x", label: "dir x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "direction_y", label: "dir y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "direction_z", label: "dir z", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const SKY_BOX_OPTIMIZATION_MONITORS: MonitorListItem[] = [
    { key: "source_mode", label: "source", format: (v: number) => Number(v) > 0.5 ? "night_grid" : "random" },
    { key: "night_factor", label: "night", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "source_cells", label: "source cells", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "generated_stars", label: "generated", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "source_build_ms", label: "build ms", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "source_builds", label: "rebuilds", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "active_stars", label: "active", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "static_stars", label: "static", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "moving_stars", label: "moving", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "path_mode", label: "path", format: (v: number) => Number(v) > 1.5 ? "flow" : Number(v) > 0.5 ? "history" : "straight" },
    { key: "path_segments", label: "segments", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "history_samples", label: "history samples", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "star_draws", label: "draws frame", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "star_draws_budget", label: "draws budget", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "frame_triangles", label: "tri frame", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "budget_triangles", label: "tri budget", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "attribute_kib", label: "attribute KiB", format: (v: number) => Number(v || 0).toFixed(1) },
    { key: "history_kib", label: "history KiB", format: (v: number) => Number(v || 0).toFixed(1) },
    { key: "frame_triangles", label: "tri graph", view: "graph", min: 0, max: 240000 },
];
